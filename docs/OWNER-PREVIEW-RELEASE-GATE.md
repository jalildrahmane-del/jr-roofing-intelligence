# Owner preview release gate — Expansion PR #15

**Current state (31 October 2026): Step 5 merged PR #19 at `e6d5801` and created the source-based Windows owner preview.** Manual acceptance on the owner's actual Windows machine remains unverified. The merge is not a production deployment. Step 6 is a separate review branch; see [current sequence](INTEGRATION-PROGRESS.md) and [document review validation](STEP-6-DOCUMENT-REVIEW.md). The older PR #15 checks below remain the acceptance checklist, not the current branch status.

## Verified by source inspection
- App routes include commercial, construction, quality, handover, documents and workforce.
- New modules have imports and user-facing integrations in main/ApprovalWorkflow/Workforce/Documents.
- Commercial changes are server-side manager-only and stored as auditable project records.
- V3.6 is preserved as a separate legacy workspace; no migration or silent data merge.
- The original drone video and poster returned HTTP 200 and non-empty bodies in automated browser tests; visual playback on the owner's actual devices is not yet verified.
- No paid AI provider, hosting service or deployment was enabled.

## Local Windows owner preview

On a Windows laptop with Node.js 24+, obtain the source of main and double-click `OWNER-PREVIEW-WINDOWS.cmd` from the extracted project folder. It installs locked dependencies when missing, builds the UI and opens the local browser at `http://127.0.0.1:3000`. On first launch, if the local database has no manager account, it performs a read-only account check and securely prompts for a private manager password and creates the username **owner**. The password is passed to the account creation script via standard input, not command-line arguments or a password file. Existing databases are never reset or overwritten. If an existing manager account has an unknown password, account recovery still requires an authorised administrator; the launcher will not overwrite it. An existing username is never silently replaced. It does **not** disable authentication, seed production data, deploy to the internet or install Node.js. Do not use real project data during the preview.

## Packaging a private ZIP

On a checked-out clean main branch, run `powershell -NoProfile -File scripts/package-owner-preview.ps1` to produce `JR-Roofing-Owner-Preview-<commit>.zip`. The script uses Git's tracked files only and refuses an existing output archive. This is a **source-based Windows preview**, not a precompiled installer: the recipient needs Node.js 24+ and internet access for the first `npm ci`. Both CI and the local packaging command run the same tracked-tree path/type preflight before creating a ZIP. It rejects common secret/data locations, database and private-key extensions, non-regular tracked entries and unsafe or colliding Windows paths. This is a filename/type safeguard, not content-level secret scanning; manually inspect tracked content and test extraction on the actual Windows device before distribution. CI tests packaging and extraction without uploading the ZIP for distribution. After reviewing the tracked content, create the owner ZIP locally from the exact main commit that passed CI. Do not send the archive before manual verification.

## Mandatory no-cost local validation
On an already available local development machine (do not provision a paid runner or new hosted environment):

```sh
git switch main
npm ci
npm run typecheck
npm test
npm run build
npm run test:browser
npm run test:dev
npm run test:pdf
```

Record exact failures, stack traces, commands and successful retests before moving the PR out of draft. Never mark tests passed based on merely adding test files.

## Manual acceptance checks
1. Login as manager; create a fictional project; refresh and verify persistence.
2. Visit the dashboard and verify legacy drone poster/video playback and fallback.
3. Create and revise roofs, defects and linked photos; ensure gaps update.
4. Create estimates with stale sources and compare correctly without false pricing confidence.
5. Register source, draft RAMS/CPP with exact excerpt, verify PDF and separate manager review; reject self-approval.
6. Add programme tasks, site diary, hold points and snags; verify latest revision and overdue status.
7. Register commercial budget, costs and variations; reject invalid amounts, stale revisions and non-manager writes.
8. Record synthetic workforce attendance and independently review it; ensure unverified hours are not counted.
9. Review handover gaps, superseded engineering approval, release blockers and client acceptance; no automatic safety certification.
10. Check mobile viewport, keyboard access, authentication, CSRF, project separation and restart/backup recovery.

## Release criteria
- All build, typecheck, unit, browser, PDF and dev checks pass on the actual branch.
- No critical defects; manual owner journey passes.
- Security and safety approval gates remain intact.
- Owner explicitly approves merge and any deployment/cost.
