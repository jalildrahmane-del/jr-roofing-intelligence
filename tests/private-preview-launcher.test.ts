import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = fileURLToPath(new URL("../scripts/start-private-preview.sh", import.meta.url));

test("private preview stops before install without confirmation and stops on database inspection failure", { skip: process.platform === "win32" }, () => {
  const bin = mkdtempSync(join(tmpdir(), "jr-preview-gate-"));
  const calls = join(bin, "calls");
  const workdir = join(bin, "workdir");
  try {
    mkdirSync(workdir);
    writeFileSync(join(bin, "node"), '#!/bin/sh\nif [ "$1" = "-p" ]; then echo 24; exit 0; fi\nprintf "node %s\\n" "$*" >> "$JR_TEST_CALLS"\nexit 2\n', { mode: 0o700 });
    writeFileSync(join(bin, "npm"), '#!/bin/sh\nprintf "npm %s from %s\\n" "$*" "$PWD" >> "$JR_TEST_CALLS"\n', { mode: 0o700 });
    const env = { PATH: bin + delimiter + process.env.PATH, CODESPACE_NAME: "synthetic-preview", JR_TEST_CALLS: calls };
    const run = (input: string) => spawnSync("bash", [launcher], { input, cwd: workdir, env, encoding: "utf8", timeout: 5000 });
    writeFileSync(calls, "");
    const denied = run("Public\n");
    assert.equal(denied.status, 1);
    assert.match(denied.stderr, /Private port visibility not confirmed/);
    assert.equal(readFileSync(calls, "utf8"), "");
    const invalidDb = run("PRIVATE\n");
    assert.equal(invalidDb.status, 2);
    assert.match(invalidDb.stderr, /Database inspection failed/);
    const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
    assert.equal(readFileSync(calls, "utf8"), `npm ci from ${root}\nnpm run build from ${root}\nnode scripts/check-owner-account.ts\n`);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});
