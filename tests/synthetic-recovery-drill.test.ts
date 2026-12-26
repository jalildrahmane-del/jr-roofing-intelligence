import assert from "node:assert/strict";
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { runSyntheticRecoveryDrill } from "../scripts/synthetic-recovery-drill.ts";

function privateParent() { return mkdtempSync(join(tmpdir(), "jr-drill-test-")); }

test("generated recovery rehearsal verifies all checks, removes only its own fixture and never grants real-use approval", () => {
  const dir = privateParent();
  try {
    const sentinel = join(dir, "unrelated-file.sqlite");
    writeFileSync(sentinel, "must remain unchanged");
    const report = runSyntheticRecoveryDrill({ syntheticConfirmed: true, privateParent: dir });
    assert.equal(report.syntheticDrill, "pass");
    assert.equal(Object.keys(report.steps).length, 12);
    assert.ok(Object.values(report.steps).every(status => status === "pass"));
    assert.equal(report.realUse, "blocked");
    assert.ok(Object.values(report.operationalGates).every(status => status === "not-verified"));
    assert.deepEqual(readdirSync(dir), ["unrelated-file.sqlite"]);
    assert.equal(readFileSync(sentinel, "utf8"), "must remain unchanged");
    assert.equal(JSON.stringify(report).includes(dir), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("no implicit synthetic confirmation, implicit default path or relative parent path", () => {
  const dir = privateParent();
  try {
    for (const [input, step] of [
      [{ syntheticConfirmed: false, privateParent: dir }, "scope"],
      [{ syntheticConfirmed: true }, "privateWorkspace"],
      [{ syntheticConfirmed: true, privateParent: "." }, "privateWorkspace"],
      [{ syntheticConfirmed: true, privateParent: join(dir, "missing") }, "privateWorkspace"],
    ] as const) {
      const report = runSyntheticRecoveryDrill(input);
      assert.equal(report.syntheticDrill, "blocked");
      assert.equal(report.steps[step], "blocked");
      assert.equal(report.steps.fixture, "not-checked");
      assert.equal(report.realUse, "blocked");
    }
    assert.deepEqual(readdirSync(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("rejects ordinary files and symlink parents without touching their targets", () => {
  const dir = privateParent();
  try {
    const regular = join(dir, "file"); writeFileSync(regular, "sentinel");
    const fileReport = runSyntheticRecoveryDrill({ syntheticConfirmed: true, privateParent: regular });
    assert.equal(fileReport.steps.privateWorkspace, "blocked");
    assert.equal(readFileSync(regular, "utf8"), "sentinel");
    if (process.platform !== "win32") {
      const target = join(dir, "target"), link = join(dir, "link");
      mkdirSync(target, { mode: 0o700 }); symlinkSync(target, link, "dir");
      const linkReport = runSyntheticRecoveryDrill({ syntheticConfirmed: true, privateParent: link });
      assert.equal(linkReport.steps.privateWorkspace, "blocked");
      assert.deepEqual(readdirSync(target), []);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("POSIX shared directory is refused", { skip: process.platform === "win32" }, () => {
  const dir = privateParent();
  try {
    chmodSync(dir, 0o750);
    const report = runSyntheticRecoveryDrill({ syntheticConfirmed: true, privateParent: dir });
    assert.equal(report.steps.privateWorkspace, "blocked");
    assert.deepEqual(readdirSync(dir), []);
  } finally { chmodSync(dir, 0o700); rmSync(dir, { recursive: true, force: true }); }
});

test("fixture write failure is masked and partial synthetic workspace is cleaned", t => {
  const dir = privateParent();
  const write = fs.writeFileSync;
  const mocked = t.mock.method(fs, "writeFileSync", (...args: Parameters<typeof fs.writeFileSync>) => {
    if (String(args[0]).endsWith("fixture.key")) throw Error("sensitive-path-should-not-be-reported");
    return write(...args);
  });
  syncBuiltinESMExports();
  try {
    const report = runSyntheticRecoveryDrill({ syntheticConfirmed: true, privateParent: dir });
    assert.equal(report.syntheticDrill, "blocked");
    assert.equal(report.steps.fixture, "blocked");
    assert.equal(report.steps.archiveAuthentication, "not-checked");
    assert.equal(report.steps.cleanup, "pass");
    assert.equal(JSON.stringify(report).includes("sensitive-path"), false);
    assert.deepEqual(readdirSync(dir), []);
  } finally { mocked.mock.restore(); syncBuiltinESMExports(); rmSync(dir, { recursive: true, force: true }); }
});

test("CLI requires exact opt-in, emits fixed JSON, ignores existing database and key paths", () => {
  const dir = privateParent();
  try {
    const sentinel = join(dir, "existing.sqlite");
    writeFileSync(sentinel, "sentinel");
    const cli = resolve("scripts/synthetic-recovery-drill.ts");
    const env = { ...process.env, JR_RECOVERY_DRILL_DIR: dir, JR_DB: sentinel, JR_BACKUP_KEY_FILE: sentinel };
    for (const args of [[], ["--synthetic-only", sentinel]]) {
      const result = spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
      assert.equal(result.status, 1);
      assert.equal(JSON.parse(result.stdout).steps.scope, "blocked");
      assert.equal(result.stdout.includes(dir), false);
    }
    const result = spawnSync(process.execPath, [cli, "--synthetic-only"], { env, encoding: "utf8" });
    assert.equal(result.status, 0);
    const report = JSON.parse(result.stdout);
    assert.equal(report.syntheticDrill, "pass");
    assert.equal(report.realUse, "blocked");
    assert.equal(result.stdout.includes(dir), false);
    assert.ok(existsSync(sentinel));
    assert.equal(readFileSync(sentinel, "utf8"), "sentinel");
    assert.deepEqual(readdirSync(dir), ["existing.sqlite"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
