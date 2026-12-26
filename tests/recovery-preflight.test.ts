import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../server/store.ts";
import { encryptedBackupDatabase } from "../scripts/encrypted-backup.ts";
import { inspectSyntheticRecovery } from "../scripts/recovery-preflight.ts";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "jr-synthetic-preflight-"));
  const live = join(dir, "fictional.sqlite"), archive = join(dir, "private-archive.jrenc"), keyPath = join(dir, "private-key.bin");
  const key = randomBytes(32);
  try {
    new Store(live).close();
    writeFileSync(keyPath, key, { mode: 0o600 });
    encryptedBackupDatabase(live, archive, key);
    return { dir, archive, keyPath, clean: () => rmSync(dir, { recursive: true, force: true }) };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  } finally {
    key.fill(0);
  }
}

test("synthetic preflight authenticates full archive without writes or claiming operational approval", () => {
  const f = fixture();
  try {
    const names = readdirSync(f.dir);
    const key = readFileSync(f.keyPath), archive = readFileSync(f.archive);
    const report = inspectSyntheticRecovery({ syntheticConfirmed: true, keyPath: f.keyPath, archivePath: f.archive });
    assert.equal(report.syntheticArchiveCheck, "pass");
    assert.equal(report.keyFile.status, "pass");
    assert.equal(report.archiveAuthentication.status, "pass");
    assert.equal(report.filePermissions.status, process.platform === "win32" ? "not-verified" : "pass");
    for (const item of [report.keyCustody, report.retention, report.restoreDrill, report.protectedVolume])
      assert.equal(item.status, "not-verified");
    assert.equal(report.realUse.status, "blocked");
    assert.deepEqual(readdirSync(f.dir), names);
    assert.deepEqual(readFileSync(f.keyPath), key);
    assert.deepEqual(readFileSync(f.archive), archive);
    key.fill(0);
  } finally { f.clean(); }
});

test("synthetic confirmation is mandatory before checking any files", () => {
  const report = inspectSyntheticRecovery({ syntheticConfirmed: false, keyPath: "/invalid/secret", archivePath: "/invalid/backup" });
  assert.equal(report.syntheticArchiveCheck, "blocked");
  assert.equal(report.syntheticScope.status, "blocked");
  assert.equal(report.keyFile.reason, "not-checked");
  assert.equal(report.archiveAuthentication.reason, "not-checked");
  assert.equal(report.realUse.status, "blocked");
});

test("wrong key and archive tampering fail closed without restoring anything", () => {
  const f = fixture();
  try {
    const key = readFileSync(f.keyPath), oldArchive = readFileSync(f.archive);
    writeFileSync(f.keyPath, randomBytes(32));
    const check = () => inspectSyntheticRecovery({ syntheticConfirmed: true, keyPath: f.keyPath, archivePath: f.archive });
    assert.equal(check().archiveAuthentication.status, "blocked");
    writeFileSync(f.keyPath, key);
    const changed = Buffer.from(oldArchive); changed[changed.length - 1] ^= 1; writeFileSync(f.archive, changed);
    assert.equal(check().syntheticArchiveCheck, "blocked");
    assert.equal(check().realUse.status, "blocked");
    assert.equal(readdirSync(f.dir).some(name => name.startsWith(".jr-")), false);
    key.fill(0);
  } finally { f.clean(); }
});

test("missing, relative, non-regular and insecure files are rejected", () => {
  const f = fixture();
  try {
    const check = (keyPath: string, archivePath: string) => inspectSyntheticRecovery({ syntheticConfirmed: true, keyPath, archivePath });
    for (const bad of ["relative-key-file", join(f.dir, "missing"), f.dir])
      assert.equal(check(bad, f.archive).keyFile.status, "blocked");
    assert.equal(check(f.keyPath, f.dir).archiveAuthentication.status, "blocked");
    assert.equal(check(f.keyPath, f.keyPath).archiveAuthentication.status, "blocked");
    if (process.platform !== "win32") {
      const link = join(f.dir, "alias");
      symlinkSync(f.keyPath, link);
      assert.equal(check(link, f.archive).keyFile.status, "blocked");
      chmodSync(f.keyPath, 0o644);
      assert.equal(check(f.keyPath, f.archive).keyFile.status, "blocked");
      chmodSync(f.keyPath, 0o600);
      chmodSync(f.archive, 0o644);
      assert.equal(check(f.keyPath, f.archive).syntheticArchiveCheck, "blocked");
    }
  } finally { f.clean(); }
});

test("CLI reports stable gate codes and never leaks private paths or key material", () => {
  const f = fixture();
  try {
    const run = (args: string[], keyPath = f.keyPath) => spawnSync(process.execPath, ["scripts/recovery-preflight.ts", ...args], {
      env: { ...process.env, JR_BACKUP_KEY_FILE: keyPath, JR_RECOVERY_ARCHIVE_FILE: f.archive },
      encoding: "utf8", timeout: 5000,
    });
    const pass = run(["--synthetic-only"]);
    assert.equal(pass.status, 0, pass.stderr);
    assert.equal(JSON.parse(pass.stdout).realUse.status, "blocked");
    const fail = run(["--synthetic-only"], join(f.dir, "missing-key"));
    assert.equal(fail.status, 1);
    assert.equal(JSON.parse(fail.stdout).syntheticArchiveCheck, "blocked");
    for (const output of [pass.stdout, pass.stderr, fail.stdout, fail.stderr])
      assert.ok(!output.includes(f.dir), "private directory must not enter output");
    for (const args of [[], ["--production"], ["--synthetic-only", "--production"]]) {
      const invalid = run(args);
      assert.equal(invalid.status, 1);
      assert.equal(JSON.parse(invalid.stdout).keyFile.reason, "not-checked");
    }
  } finally { f.clean(); }
});
