# Encrypted offline database recovery (implementation draft)

This optional CLI complements, rather than replaces, the existing create-only
plain SQLite backup and restore commands. It is not an operational backup
schedule, key-management service, retention policy or deployment approval.
Exercise recovery with synthetic data before operator adoption.

## Key custody

Use a cryptographically random **32-byte binary key** generated and held by an
authorised operator or organisation-controlled secret manager. Do not use a
password as the raw key. Keep the key separately from the backup, outside this
repository, CI, logs and chat. On POSIX the key file must be owner-only (0600);
on Windows ensure the file and staging volume are restricted by ACLs. Back up
the key separately with controlled access and document recovery/rotation
procedures. Losing it means the encrypted archives cannot be recovered.

The CLI accepts only a key-file path in `JR_BACKUP_KEY_FILE`. It does not accept
secrets on the command line, commit secrets, create a default key, or store one
with the archive. A distinct random nonce is generated for every archive.
Rotate keys using new archives; retain the appropriate historical keys for
approved retention periods.

## Commands

Use a trusted, private directory on an encrypted local filesystem with hard-link
support. Supply an absolute path to the key file using the operating system
environment. Stop the app before switching databases.

```sh
export JR_BACKUP_KEY_FILE=/private/keys/jr-backup.key
node scripts/encrypted-backup.ts backup /private/live.sqlite /private/backup.jrenc
node scripts/encrypted-backup.ts restore /private/backup.jrenc /private/recovered.sqlite
```

The destination must not already exist. The restore command authenticates the
entire archive, then applies the established SQLite/schema, audit-chain and
attachment verification, and revokes copied sessions before publishing a new
database. Inspect the recovered data and sign in afresh before explicitly
switching the app to the restored file. A failed or wrong-key recovery creates
no destination; never overwrite the live database.

## Format and limits

Format v1 is AES-256-GCM: an authenticated magic/version header plus random
96-bit nonce, ciphertext, and a 128-bit authentication tag. Data is processed
in bounded chunks and total message size is capped at the GCM limit.
The staged encrypted archive is read back and authenticated in full before
publication. Only the encrypted archive is published by the backup command, with
owner-only permissions on POSIX. A plaintext snapshot is necessary for SQLite
verification and exists temporarily inside private staging; on recoverable
failure or success normal cleanup removes it. This is **not secure erasure**:
filesystem snapshots, swap, abrupt process termination and compromised host
access can retain/reveal plaintext. Use an encrypted and access-controlled
volume, and include stale staging directories in an approved recovery
runbook. The restored SQLite database is intentionally plaintext on that
protected volume, just like the application database. Windows ACLs, physical
Windows and iPhone acceptance, key custody, retention and actual disaster
recovery procedures remain owner/operations responsibilities.

## Synthetic archive preflight (read-only)

After creating a **fictional-data-only** encrypted archive, check its
authentication in place:

```sh
export JR_BACKUP_KEY_FILE=/private/keys/jr-backup.key
export JR_RECOVERY_ARCHIVE_FILE=/private/synthetic-backup.jrenc
node scripts/recovery-preflight.ts --synthetic-only
```

The operator's explicit `--synthetic-only` confirmation is required; the
command cannot independently determine whether an archive contains real data.
Provide absolute paths to two distinct regular files in a trusted directory
(control the directory, and do not change its files concurrently). The command
checks the key's 32-byte size and POSIX owner-only file mode, the archive's
POSIX owner-only mode and full cryptographic authentication. Windows ACLs are
not verified by this tool. It reads the key and archive only; it does not open
a live database, create a plaintext staging file, restore, overwrite, delete,
or alter any application records. It does not print paths, secrets, or raw OS
errors. File reads can update normal filesystem access-time metadata.

Exit code 0 means **the synthetic archive authenticated**, not that a release
or even a complete recovery drill passed. Exit code 1 indicates blocked
synthetic inspection. Key custody/rotation, retention decision, protected
volumes, restore drill (SQLite/evidence integrity and session revocation), and
Windows ACL evidence are separate gates. The JSON report always marks
real-person use and production blocked, and cannot change that state. It does
not enable a paid service, network access, automatic retention or deployment.

## Self-contained synthetic recovery rehearsal

The separate opt-in rehearsal generates **all** test data (accounts, projects,
a restricted project, preliminary record, random attachment bytes and a random
one-use key) in a newly created private child directory. It does not accept an
existing database, backup, key, restore destination or any real information.
Choose an existing dedicated private directory on the intended test volume,
under your sole control. Its ancestors must also be trusted; do not allow
concurrent filesystem changes. On POSIX its group/other permission bits must
be zero and it must be owned by the current user. Windows requires an
independently restricted ACL; this script does not verify it.

```sh
export JR_RECOVERY_DRILL_DIR=/private/operator-controlled-synthetic-staging
node scripts/synthetic-recovery-drill.ts --synthetic-only
```

The fixed-code JSON result reports 12 checks, including fixture creation, whole
archive authentication, wrong-key and tampering rejection without publication,
create-only restoration (including a no-overwrite challenge), recovered
attachment and audit/data integrity, copied-session revocation and fresh
login, preservation of project permissions, non-modification of source project
and sessions, and cleanup of the generated child directory. It does not
print credentials, private paths, attachment contents or OS error messages.
Exit code 0 means every synthetic drill check passed; exit code 1 means the
drill was blocked. A failed or interrupted run can leave synthetic staging
behind; review the selected parent directory. Cleanup is ordinary removal,
not secure erasure.

Record the date, Git commit, platform and JSON result in an approved private
operational log if using it for rehearsals. A pass demonstrates a small
generated fixture on that test filesystem; it is **not** proof of actual
backup recoverability, real-data restore, key custody/rotation, retention,
encrypted-volume protection, Windows ACLs, scale, recovery time objectives, or
owner/production acceptance. Those gates remain independently unverified and
real use always blocked. Do not run with production data or any live database
path; this does not enable an automatic recovery schedule or deployment.
