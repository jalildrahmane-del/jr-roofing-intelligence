import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const blockedDirs = new Set([".git", ".data", "data", "node_modules", "dist", "artifacts", "backups", "secrets", "credentials"]);
const required = ["OWNER-PREVIEW-WINDOWS.cmd", "package.json", "package-lock.json", "scripts/owner-preview-setup.ps1", "server/index.ts"];
const reject = (code: string): never => { throw new Error(code); };

/** Validate tracked tree names and types, not their contents. Never report rejected names.
 * Windows extraction is case-insensitive and has additional reserved path rules.
 */
export function verifyPreviewTree(raw: Uint8Array) {
  const contents = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  if (!contents.endsWith("\0")) reject("PREVIEW_TREE_INVALID");
  const seen = new Map<string, { prefix: string; file: boolean }>(), files = new Set<string>();
  for (const entry of contents.slice(0, -1).split("\0")) {
    const tab = entry.indexOf("\t");
    if (tab < 0 || !/^100(?:644|755) blob [a-f0-9]{40,64}$/.test(entry.slice(0, tab))) reject("PREVIEW_TREE_INVALID_TYPE");
    const path = entry.slice(tab + 1), parts = path.split("/");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], folded = part.toLowerCase();
      if (!part || part === "." || part === ".." || /[\x00-\x1f\x7f<>:"\\|?*]/.test(part) || /[. ]$/.test(part) ||
        /^(con|conin\$|conout\$|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)) reject("PREVIEW_WINDOWS_UNSAFE_PATH");
      if (blockedDirs.has(folded) || folded.startsWith(".env") ||
        /(?:\.sqlite(?:3)?(?:$|[-.])|\.db(?:$|[-.])|\.(?:pem|key|pfx|p12|jks|kdbx)$)/.test(folded) ||
        /^(?:id_rsa|id_ed25519|credentials\.json|secrets\.json)(?:$|\.)/.test(folded)) reject("PREVIEW_SENSITIVE_PATH");
      const prefix = parts.slice(0, i + 1).join("/"), key = prefix.normalize("NFC").toLowerCase();
      const last = i === parts.length - 1;
      const existing = seen.get(key);
      if (existing && (existing.prefix !== prefix || existing.file !== last || last)) reject("PREVIEW_WINDOWS_COLLISION");
      seen.set(key, { prefix, file: last });
    }
    files.add(path);
  }
  if (required.some(path => !files.has(path))) reject("PREVIEW_REQUIRED_FILES_MISSING");
  return { trackedFiles: files.size };
}

export function inspectPreviewTree(cwd = process.cwd(), commit = "HEAD") {
  if (commit !== "HEAD" && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) reject("PREVIEW_TREE_INVALID");
  return verifyPreviewTree(execFileSync("git", ["ls-tree", "-rz", "--full-tree", commit], { cwd, maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = inspectPreviewTree(process.cwd(), process.argv[2]);
    console.log(`Preview archive path/type checks passed (${result.trackedFiles} tracked files); manual content review remains required.`);
  } catch (error) {
    const message = error instanceof Error && /^PREVIEW_[A-Z_]+$/.test(error.message) ? error.message : "PREVIEW_TREE_READ_FAILED";
    console.error(message);
    process.exitCode = 1;
  }
}
