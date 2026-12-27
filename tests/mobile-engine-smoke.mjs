import { chromium, webkit, devices } from "playwright";
import assert from "node:assert/strict";
import { Store } from "../server/store.ts";
import { createApp, saveRecord } from "../server/index.ts";
import { roofData } from "./tender-fixture.ts";
import { routes, titles } from "../src/model.ts";

// Default is actual Playwright WebKit. Chromium is an explicit local
// diagnostic only, never a fallback after a WebKit failure.
const engine = process.env.JR_SMOKE_ENGINE || "webkit";
assert.ok(["webkit", "chromium"].includes(engine), "Unknown browser engine");
const store = new Store(":memory:");
const manager = { id: store.addUser("fixture-manager", "synthetic-preview-password", "manager"), name: "fixture-manager", role: "manager", company: "Synthetic" };
const project = store.project(manager, { name: "Fictional mobile acceptance", area: 96 });
const roof = saveRecord(store, manager, project.id, "roof", {
  ...roofData, name: "Fictional touch test roof",
  geographicOutline: JSON.stringify({
    type: "Polygon",
    coordinates: [[[-0.4, 51.8], [-0.399, 51.8], [-0.399, 51.801], [-0.4, 51.801], [-0.4, 51.8]]],
  }),
});
assert.ok(roof.data.geographicOutline, "Synthetic outline must be saved before the browser test");
const server = createApp(store);
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = engine === "webkit" ? await webkit.launch({ headless: true })
    : await chromium.launch({ headless: true, executablePath: process.env.JR_CHROMIUM_PATH,
      args: ["--no-sandbox", "--disable-gpu", "--no-zygote", "--single-process"] });
  const { defaultBrowserType, ...phone } = devices["iPhone 13"];
  const context = await browser.newContext(phone), page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const nav = page.getByRole("navigation", { name: "Workspace" });
  const fit = async label => {
    const dimensions = await page.evaluate(() => ({
      available: document.documentElement.clientWidth, content: document.documentElement.scrollWidth
    }));
    assert.ok(dimensions.content <= dimensions.available + 1, `${label} overflows mobile viewport: ${JSON.stringify(dimensions)}`);
  };
  const login = async () => {
    await page.getByLabel("Username", { exact: true }).fill("fixture-manager");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-preview-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).tap();
    await nav.waitFor();
  };
  await page.goto(`${base}/?site=${encodeURIComponent(project.id)}#workforce`);
  await login();
  await page.getByRole("heading", { name: "Printable project sign-in QR", exact: true }).waitFor();
  await page.locator(".site-qr-print").getByRole("heading", { name: project.name, exact: true }).waitFor();
  assert.equal(await page.getByRole("combobox", { name: "Active project" }).inputValue(), project.id);
  // Route selection uses touch, not desktop click emulation.
  for (const route of routes) {
    await nav.getByRole("link", { name: titles[route], exact: true }).tap();
    await page.getByRole("heading", { name: titles[route], exact: true }).first().waitFor();
    assert.equal(new URL(page.url()).hash, "#" + route);
    await fit(route);
  }
  await nav.getByRole("link", { name: titles.survey, exact: true }).tap();
  await page.getByRole("button", { name: /^Fictional touch test roof ·/ }).tap();
  await page.locator(".roof-plan-drawing").getByText("Preview georeferenced roof outline", { exact: true }).tap();
  const map = page.getByRole("group", { name: "Imported roof outline in longitude and latitude", exact: true });
  const polygon = map.locator("polygon");
  const before = await polygon.getAttribute("points");
  assert.equal(before.split(" ").length, 4);
  await page.getByRole("button", { name: "Insert corner on map after selected", exact: true }).tap();
  await map.scrollIntoViewIfNeeded();
  const getTarget = () => map.evaluate(svg => {
    const [[ax, ay], [bx, by]] = svg.querySelector("polygon").getAttribute("points").split(" ").map(pair => pair.split(",").map(Number));
    const { x, y } = new DOMPoint((ax + bx) / 2, (ay + by) / 2 - 5).matrixTransform(svg.getScreenCTM());
    return { x, y };
  });
  const tapCandidate = async () => {
    await map.scrollIntoViewIfNeeded();
    const target = await getTarget();
    await page.touchscreen.tap(target.x, target.y);
  };
  await tapCandidate();
  const confirm = page.getByRole("button", { name: "Confirm touch placement", exact: true });
  await confirm.waitFor();
  assert.equal(await polygon.getAttribute("points"), before, "Touch staging must leave geometry unchanged");
  await page.getByRole("button", { name: "Discard touch preview", exact: true }).tap();
  await confirm.waitFor({ state: "hidden" });
  assert.equal(await polygon.getAttribute("points"), before, "Discard must leave geometry unchanged");
  await tapCandidate();
  await confirm.waitFor();
  await confirm.tap();
  assert.equal((await polygon.getAttribute("points")).split(" ").length, 5, "Confirmation must insert one corner");
  await page.getByRole("button", { name: "Undo geographic edit", exact: true }).tap();
  assert.equal(await polygon.getAttribute("points"), before, "Undo must restore the original outline");
  await fit("survey after touch edit and undo");
  await nav.getByRole("link", { name: titles.projects, exact: true }).tap();
  await page.getByRole("heading", { name: "Fictional mobile acceptance — saved project details" }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Fictional mobile acceptance — saved project details" }).waitFor();
  await fit("reloaded project");
  await page.getByRole("button", { name: "Sign out", exact: true }).tap();
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  assert.equal(await nav.count(), 0, "Authenticated workspace must not remain after sign-out");
  assert.deepEqual(errors, [], "Uncaught page errors");
  console.log(`PASS: ${engine} iPhone viewport/touch emulation — 14 routes, sign-in/out, protected route, saved project reload, aerial touch staging/discard/confirmation/undo, zero page errors. Physical iPhone acceptance remains required.`);
} finally {
  try { await browser?.close(); }
  finally {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    store.close();
  }
}
