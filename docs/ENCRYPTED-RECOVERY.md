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
