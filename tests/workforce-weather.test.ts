import test from "node:test";
import assert from "node:assert/strict";
import { projectWeather, forecastRisk, weatherTransferAllowed } from "../server/weather.ts";
import { ukPostcode } from "../src/workforce-weather.ts";

test("UK project postcode extraction does not guess a location", () => {
  assert.equal(ukPostcode("Fictional site, XY1 2XY"), "XY12XY");
  assert.equal(ukPostcode("No known postcode"), null);
  assert.equal(ukPostcode("Fictional second site, QQ2 3QQ"), "QQ23QQ");
});
test("weather is project-specific, bounded, cached and includes site planning prompts", async () => {
  const calls: string[] = [];
  const fetcher = (async (input: string | URL | Request, options?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    assert.equal(options?.redirect, "error", "Approved service calls must not follow external redirects");
    if (url.startsWith("https://api.postcodes.io/"))
      return { ok: true, json: async () => ({ status: 200, result: { latitude: 51.87, longitude: -0.36 } }) } as Response;
    if (url.startsWith("https://api.open-meteo.com/"))
      return { ok: true, json: async () => ({
        daily: { time: ["2026-10-31"], temperature_2m_max: [13], temperature_2m_min: [6], precipitation_sum: [4], precipitation_probability_max: [75], wind_speed_10m_max: [19], wind_gusts_10m_max: [32], weather_code: [61] },
        hourly: { time: ["2026-10-31T05:00", "2026-10-31T08:00", "2026-10-31T20:00"], temperature_2m: [6, 8, 9], precipitation_probability: [30, 60, 70], precipitation: [0, 1, 1], wind_speed_10m: [9, 12, 15], wind_gusts_10m: [15, 25, 30] }
      }) } as Response;
    throw Error("Unexpected external host");
  }) as typeof fetch;
  const now = Date.parse("2026-10-31T10:00:00Z");
  const forecast: any = await projectWeather("Synthetic site XY1 2XY", fetcher, now);
  assert.equal(forecast.postcode, "XY12XY");
  assert.equal(forecast.date, "2026-10-31");
  assert.equal(forecast.gustMaxMph, 32);
  assert.equal(forecast.hourly.length, 1);
  assert.equal(forecast.hourly[0].time, "2026-10-31T08:00");
  assert.equal(forecast.advisory.length, 2);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /wind_speed_unit=mph/);
  await projectWeather("Another synthetic site, XY1 2XY", fetcher, now + 1000);
  assert.equal(calls.length, 2, "cache prevents repeated external requests");
  assert.equal(forecastRisk(null, null).length, 0);
});
test("missing postcode and invalid external location fail closed", async () => {
  await assert.rejects(projectWeather("Somewhere without a postcode"), /valid UK postcode/);
  const invalid = (async () => ({ ok: true, json: async () => ({ status: 404, result: null }) } as Response)) as typeof fetch;
  await assert.rejects(projectWeather("Test XY2 3XY", invalid), /could not be located/);
});

test("external weather transfer is blocked unless the server operator explicitly confirms it", () => {
  assert.equal(weatherTransferAllowed({}), false);
  for (const value of ["", "0", "true", "yes", "01", "1 "])
    assert.equal(weatherTransferAllowed({ JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED: value }), false);
  assert.equal(weatherTransferAllowed({ JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED: "1" }), true);
});

test("HTTP preview blocks transfer by default and requires explicit authorized same-origin POST even if operator enabled", async t => {
  const { Store } = await import("../server/store.ts");
  const { createApp } = await import("../server/index.ts");
  const previous = process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED;
  delete process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED;
  const localFetch = globalThis.fetch;
  const calls: string[] = [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const mock = t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.href);
    assert.equal(options?.redirect, "error");
    if (url.href === "https://api.postcodes.io/postcodes/ZZ11ZZ")
      return { ok: true, json: async () => ({ status: 200, result: { latitude: 51, longitude: 0 } }) } as Response;
    if (url.origin === "https://api.open-meteo.com" && url.pathname === "/v1/forecast") {
      assert.equal(url.searchParams.get("latitude"), "51");
      assert.equal(url.searchParams.get("longitude"), "0");
      assert.doesNotMatch(url.href, /postcode|ZZ11ZZ|Synthetic/i);
      return { ok: true, json: async () => ({
        daily: { time: [today], temperature_2m_max: [10], wind_gusts_10m_max: [20] },
        hourly: { time: [] }
      }) } as Response;
    }
    throw Error("Unexpected external network request");
  });
  const store = new Store(":memory:");
  let server: ReturnType<typeof createApp> | undefined;
  try {
    const ownerId = store.addUser("weather-owner", "synthetic-weather-password", "manager");
    store.addUser("weather-viewer", "synthetic-weather-password", "viewer");
    const token = store.login("weather-owner", "synthetic-weather-password")!;
    const viewerToken = store.login("weather-viewer", "synthetic-weather-password")!;
    const owner = store.user(token)!;
    assert.equal(owner.id, ownerId);
    const project = store.project(owner, { name: "Fictional weather project", address: "Synthetic test site ZZ1 1ZZ" });
    server = createApp(store);
    await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
    const base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const target = base + "/api/workforce-weather?JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED=1";
    const request = (session = token, acknowledged: unknown = true, origin = base) =>
      localFetch(target, {
        method: "POST",
        headers: { Cookie: "jr_session=" + session, Origin: origin, "Content-Type": "application/json", "JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED": "1" },
        body: JSON.stringify({ pid: project.id, transferAcknowledged: acknowledged, JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED: "1" })
      });
    const denied = await request();
    assert.equal(denied.status, 403);
    assert.match((await denied.json() as { error: string }).error, /External weather transfer is disabled/);
    const unauthorized = await request(viewerToken);
    assert.equal(unauthorized.status, 403);
    assert.match((await unauthorized.json() as { error: string }).error, /project access required/);
    assert.equal(calls.length, 0, "No third-party transport was called");

    // This flag is set ONLY in an isolated unit test whose fetch has been mocked;
    // no external connection is made, even for the simulated success path.
    process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED = "1";
    const legacyGet = await localFetch(target + "&pid=" + project.id, { headers: { Cookie: "jr_session=" + token } });
    assert.equal(legacyGet.status, 405);
    const crossOrigin = await request(token, true, "https://example.invalid");
    assert.equal(crossOrigin.status, 403);
    const unacknowledged = await request(token, false);
    assert.equal(unacknowledged.status, 400);
    const forgedAck = await request(token, "true");
    assert.equal(forgedAck.status, 400);
    assert.equal((await request(viewerToken)).status, 403);
    assert.equal(calls.length, 0, "Invalid requests cannot cause transfer even with the operator flag");

    const approved = await request();
    assert.equal(approved.status, 200);
    assert.equal((await approved.json() as { postcode: string }).postcode, "ZZ11ZZ");
    assert.equal(calls.length, 2, "Only approved request calls the two mocked services");
    assert.equal((await request()).status, 200);
    assert.equal(calls.length, 2, "Approved request may use cached data");
    delete process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED;
    assert.equal((await request()).status, 403, "Disabled preview does not serve cached external data");
    assert.equal(calls.length, 2, "No further transfer occurs after operator flag is disabled");
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    store.close();
    mock.mock.restore();
    if (previous === undefined) delete process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED;
    else process.env.JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED = previous;
  }
});
