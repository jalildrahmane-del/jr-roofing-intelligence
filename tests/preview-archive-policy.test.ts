import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyPreviewTree, inspectPreviewTree } from "../scripts/preview-archive-policy.ts";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";

const required = ["OWNER-PREVIEW-WINDOWS.cmd", "package.json", "package-lock.json", "scripts/owner-preview-setup.ps1", "server/index.ts"];
const line = (path: string, mode = "100644", type = "blob") => `${mode} ${type} ${"a".repeat(40)}\t${path}\0`;
const tree = (...extra: string[]) => Buffer.from([...required.map(p => line(p)), ...extra].join(""));

test("preview archive allows required source, ordinary docs and executable scripts", () => {
  assert.deepEqual(verifyPreviewTree(tree(line("src/main.ts"), line("docs/evidence/fixture.pdf"), line("scripts/start.sh", "100755"))), { trackedFiles: 8 });
});
test("preview archive blocks sensitive paths including hidden DB, case variants and key stores", () => {
  for (const path of [".data/records", "DATA/example", "nested/.ENV.local", ".envrc", "backups/archive.zip", "foo.sqlite-wal", "foo.db-journal", "private.pem", "keys/owner.pfx", "credentials.json", "dist/index.html"]) {
    assert.throws(() => verifyPreviewTree(tree(line(path))), /^Error: PREVIEW_SENSITIVE_PATH$/);
  }
});
test("preview archive blocks Windows extraction collisions and unsafe names", () => {
  for (const paths of [["Folder/a", "folder/b"], ["readme", "README"], ["foo", "foo/file"], ["café/a", "cafe\u0301/b"]]) {
    assert.throws(() => verifyPreviewTree(tree(...paths.map(p => line(p)))), /PREVIEW_WINDOWS_COLLISION/);
  }
  for (const path of ["AUX.txt", "CONIN$", "sub/conout$", "sub/NUL", "foo.", "bad:name", "bad\\name", "../oops", "bad\nname"]) {
    assert.throws(() => verifyPreviewTree(tree(line(path))), /PREVIEW_WINDOWS_UNSAFE_PATH/);
  }
});
test("preview archive rejects symlinks, submodules, malformed or missing tree", () => {
  assert.throws(() => verifyPreviewTree(tree(line("alias", "120000"))), /PREVIEW_TREE_INVALID_TYPE/);
  assert.throws(() => verifyPreviewTree(tree(line("other", "160000", "commit"))), /PREVIEW_TREE_INVALID_TYPE/);
  assert.throws(() => verifyPreviewTree(Buffer.from("malformed")), /PREVIEW_TREE_INVALID/);
  assert.throws(() => verifyPreviewTree(Buffer.from(line("src/a"))), /PREVIEW_REQUIRED_FILES_MISSING/);
});
test("actual Git tree checks tracked HEAD only, not local untracked secrets", () => {
  const cwd = mkdtempSync(join(tmpdir(), "jr-preview-tree-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: "ignore" });
  try {
    git("init"); git("config", "user.email", "test@example.invalid"); git("config", "user.name", "Synthetic");
    for (const path of required) { const file = join(cwd, path); mkdirSync(dirname(file), {recursive:true}); writeFileSync(file, "synthetic"); }
    git("add", "."); git("commit", "-m", "synthetic source");
    const approved = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).trim();
    writeFileSync(join(cwd, ".env.local"), "synthetic");
    assert.equal(inspectPreviewTree(cwd).trackedFiles, required.length);
    git("add", ".env.local"); git("commit", "-m", "synthetic unsafe path");
    assert.throws(() => inspectPreviewTree(cwd), /PREVIEW_SENSITIVE_PATH/);
    assert.equal(inspectPreviewTree(cwd, approved).trackedFiles, required.length);
    assert.throws(() => inspectPreviewTree(cwd, "--help"), /PREVIEW_TREE_INVALID/);
  } finally { rmSync(cwd, { recursive:true, force:true }); }
});
