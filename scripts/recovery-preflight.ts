import { lstatSync, type Stats } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { readBackupKey, verifyEncryptedBackupArchive } from "./encrypted-backup.ts";

// This command verifies a synthetic archive in place, not a live database or
// deployment. Reasons are fixed codes; never echo file paths, key material or
// caught OS errors (which may contain private filesystem paths).
type Status = "pass" | "blocked" | "not-verified";
type Gate = { status: Status; reason: string };
export type RecoveryPreflight = {
  mode: "synthetic-archive-only";
  syntheticScope: Gate;
  keyFile: Gate;
  archiveAuthentication: Gate;
  filePermissions: Gate;
  keyCustody: Gate;
  retention: Gate;
  restoreDrill: Gate;
  protectedVolume: Gate;
  realUse: Gate;
  syntheticArchiveCheck: "pass" | "blocked";
};

function gate(status: Status, reason: string): Gate { return { status, reason }; }

function privateFile(path: string | undefined, type: "key" | "archive"): Stats {
  if (!path || !isAbsolute(path)) throw Error("absolute-path-required");
  // Reject symlinks, directories, FIFOs and devices before opening. This
  // assumes the caller controls the directory and is not racing file changes.
  const info = lstatSync(path);
  if (!info.isFile()) throw Error("regular-file-required");
  if (type === "key" && info.size !== 32) throw Error("key-size-invalid");
  if (process.platform !== "win32" && (info.mode & 0o077) !== 0)
    throw Error("owner-only-permissions-required");
  return info;
}

export function inspectSyntheticRecovery(input: {
  syntheticConfirmed: boolean;
  keyPath?: string;
  archivePath?: string;
}): RecoveryPreflight {
  const report: RecoveryPreflight = {
    mode: "synthetic-archive-only",
    syntheticScope: input.syntheticConfirmed ? gate("pass", "operator-confirmed-synthetic-only") : gate("blocked", "synthetic-only-flag-required"),
    keyFile: gate("blocked", "not-checked"),
    archiveAuthentication: gate("blocked", "not-checked"),
    filePermissions: gate("not-verified", "not-checked"),
    keyCustody: gate("not-verified", "separate-operator-review-required"),
    retention: gate("not-verified", "owner-approved-retention-policy-required"),
    restoreDrill: gate("not-verified", "new-destination-restore-and-session-revocation-required"),
    protectedVolume: gate("not-verified", "volume-encryption-and-stale-staging-review-required"),
    realUse: gate("blocked", "real-person-processing-and-production-not-authorised"),
    syntheticArchiveCheck: "blocked",
  };
  if (!input.syntheticConfirmed) return report;

  let key: Buffer | undefined;
  try {
    let keyInfo: Stats;
    try {
      keyInfo = privateFile(input.keyPath, "key");
      key = readBackupKey(input.keyPath!);
      report.keyFile = gate("pass", "32-byte-external-key-readable");
    } catch {
      report.keyFile = gate("blocked", "key-missing-invalid-or-insecure");
      return report;
    }
    try {
      const archiveInfo = privateFile(input.archivePath, "archive");
      if (input.keyPath === input.archivePath ||
          (keyInfo.dev === archiveInfo.dev && keyInfo.ino === archiveInfo.ino))
        throw Error("distinct-files-required");
      report.filePermissions = process.platform === "win32"
        ? gate("not-verified", "windows-acl-review-required")
        : gate("pass", "owner-only-key-and-archive-file-mode-bits");
      verifyEncryptedBackupArchive(input.archivePath!, key);
      report.archiveAuthentication = gate("pass", "whole-archive-authenticated-with-key");
      report.syntheticArchiveCheck = "pass";
    } catch {
      report.archiveAuthentication = gate("blocked", "archive-missing-invalid-insecure-or-authentication-failed");
    }
    return report;
  } finally {
    key?.fill(0);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const report = inspectSyntheticRecovery({
    syntheticConfirmed: process.argv.length === 3 && process.argv[2] === "--synthetic-only",
    keyPath: process.env.JR_BACKUP_KEY_FILE,
    archivePath: process.env.JR_RECOVERY_ARCHIVE_FILE,
  });
  console.log(JSON.stringify(report, null, 2));
  // This exit code covers the synthetic archive check only. Real use and
  // operational acceptance remain blocked regardless of archive authentication.
  if (report.syntheticArchiveCheck !== "pass") process.exitCode = 1;
}
