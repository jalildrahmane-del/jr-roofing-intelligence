import { test } from "node:test";
import assert from "node:assert/strict";
import { request, type IncomingHttpHeaders } from "node:http";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { previewPolicy, previewOrigin } from "../server/preview-policy.ts";
import { createApp } from "../server/index.ts";
import { Store } from "../server/store.ts";

test("preview policy defaults to loopback even if a Codespaces hostname is present", () => {
  const policy = previewPolicy({ CODESPACE_NAME: "demo-space", PORT: "4321" });
  assert.deepEqual(policy, { port: 4321, bindHost: "127.0.0.1", forwardedHost: null });
  assert.equal(previewOrigin(policy, "demo-space-4321.app.github.dev", "127.0.0.1"), null);
  assert.equal(previewOrigin(policy, "localhost:4321", "10.0.0.2"), null);
  assert.equal(previewOrigin(policy, "localhost:4321", "::ffff:127.0.0.1"), "http://localhost:4321");
  assert.equal(previewOrigin(policy, "127.0.0.1:4321", "127.0.0.1"), "http://127.0.0.1:4321");
  assert.equal(previewOrigin(policy, "localhost.evil.test", "127.0.0.1"), null);
});

test("network preview requires explicit mode, private-port confirmation and a safe exact hostname", () => {
  assert.throws(() => previewPolicy({ JR_PREVIEW_MODE: "production" }), /Unsupported deployment mode/);
  assert.throws(() => previewPolicy({ JR_PREVIEW_MODE: "staging" }), /Unsupported deployment mode/);
  for (const PORT of ["0", "01", "65536", "3.1", "3000 ", "abc"])
    assert.throws(() => previewPolicy({ PORT }), /Invalid preview PORT/);
  const base = { JR_PREVIEW_MODE: "private-codespaces", CODESPACE_NAME: "demo-space" };
  assert.throws(() => previewPolicy(base), /explicit confirmation/);
  for (const CODESPACE_NAME of ["", "--", "invalid.test", "a".repeat(64)])
    assert.throws(() => previewPolicy({ ...base, CODESPACE_NAME, JR_PRIVATE_PORT_CONFIRMED: "1" }), /valid Codespaces name/);
  const policy = previewPolicy({ ...base, JR_PRIVATE_PORT_CONFIRMED: "1" });
  assert.equal(policy.bindHost, "0.0.0.0");
  assert.equal(policy.forwardedHost, "demo-space-3000.app.github.dev");
  assert.equal(previewOrigin(policy, policy.forwardedHost!, "10.0.0.2"), "https://demo-space-3000.app.github.dev");
  assert.equal(previewOrigin(policy, "demo-space-3000.app.github.dev.evil.test", "10.0.0.2"), null);
  assert.equal(previewOrigin(policy, "localhost", "10.0.0.2"), null);
});

test("HTTP preview enforces the configured HTTPS origin and Secure cookie lifecycle", async () => {
  const store = new Store(":memory:");
  store.addUser("owner", "test-password", "manager");
  const root = mkdtempSync(join(tmpdir(), "jr-preview-policy-"));
  writeFileSync(join(root, "index.html"), "<h1>Test preview</h1>");
  const config = previewPolicy({
    JR_PREVIEW_MODE: "private-codespaces",
    CODESPACE_NAME: "demo-space",
    JR_PRIVATE_PORT_CONFIRMED: "1",
  });
  const server = createApp(store, root, config);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const host = config.forwardedHost!;
  function send(path: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; headers: IncomingHttpHeaders }> {
    return new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path, method: body === undefined ? "GET" : "POST", headers }, res => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  try {
    const creds = { name: "owner", password: "test-password" };
    const json = { Host: host, "Content-Type": "application/json" };
    assert.equal((await send("/", { Host: "attacker.example", "X-Forwarded-Host": host, "X-Forwarded-Proto": "https" })).status, 403);
    assert.equal((await send("/api/login", { ...json, Origin: `http://${host}`, "X-Forwarded-Proto": "https" }, creds)).status, 403);
    assert.equal((await send("/api/login", { ...json, Origin: "https://attacker.example" }, creds)).status, 403);
    assert.equal((await send("/api/login", json, creds)).status, 403);
    const login = await send("/api/login", { ...json, Origin: `https://${host}` }, creds);
    assert.equal(login.status, 200);
    assert.match(login.headers["set-cookie"]![0], /HttpOnly; SameSite=Strict; Secure;/);
    const cookie = login.headers["set-cookie"]![0].split(";")[0];
    const logout = await send("/api/logout", { ...json, Origin: `https://${host}`, Cookie: cookie }, {});
    assert.equal(logout.status, 200);
    assert.match(logout.headers["set-cookie"]![0], /Secure; Path=\/; Max-Age=0/);
    assert.equal((await send("/api/me", { Host: host, Cookie: cookie })).status, 401);
    const local = await send("/api/login", { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, "Content-Type": "application/json" }, creds);
    assert.equal(local.status, 200);
    assert.doesNotMatch(local.headers["set-cookie"]![0], /Secure/);
  } finally {
    await new Promise<void>(r => server.close(() => r()));
    store.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("unsupported deployment startup fails before creating or opening its database", () => {
  const root = mkdtempSync(join(tmpdir(), "jr-invalid-deployment-"));
  const path = join(root, "must-not-exist.sqlite");
  try {
    const run = spawnSync(process.execPath, ["server/index.ts"], {
      env: { ...process.env, JR_DB: path, JR_PREVIEW_MODE: "production" },
      encoding: "utf8", timeout: 5000,
    });
    assert.equal(run.status, 1, run.stderr || run.error?.message);
    assert.match(run.stderr, /Unsupported deployment mode/);
    assert.equal(existsSync(path), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
