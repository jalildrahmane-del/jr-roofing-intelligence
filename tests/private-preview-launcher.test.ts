import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = fileURLToPath(new URL("../scripts/start-private-preview.sh", import.meta.url));

test("private preview stops before install without confirmation and stops on database inspection failure", { skip: process.platform === "win32" }, () => {
  const bin = mkdtempSync(join(tmpdir(), "jr-preview-gate-"));
  const calls = join(bin, "calls");
  try {
    writeFileSync(join(bin, "node"), '#!/bin/sh\nif [ "$1" = "-p" ]; then echo 24; exit 0; fi\nprintf "node %s\\n" "$*" >> "$JR_TEST_CALLS"\nexit 2\n', { mode: 0o700 });
    writeFileSync(join(bin, "npm"), '#!/bin/sh\nprintf "npm %s\\n" "$*" >> "$JR_TEST_CALLS"\n', { mode: 0o700 });
    const env = { PATH: bin + delimiter + process.env.PATH, CODESPACE_NAME: "synthetic-preview", JR_TEST_CALLS: calls };
    const run = (input: string) => spawnSync("bash", [launcher], { input, env, encoding: "utf8", timeout: 5000 });
    writeFileSync(calls, "");
    const denied = run("Public\n");
    assert.equal(denied.status, 1);
    assert.match(denied.stderr, /Private port visibility not confirmed/);
    assert.equal(readFileSync(calls, "utf8"), "");
    const invalidDb = run("PRIVATE\n");
    assert.equal(invalidDb.status, 2);
    assert.match(invalidDb.stderr, /Database inspection failed/);
    assert.equal(readFileSync(calls, "utf8"), "npm ci\nnpm run build\nnode scripts/check-owner-account.ts\n");
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});
