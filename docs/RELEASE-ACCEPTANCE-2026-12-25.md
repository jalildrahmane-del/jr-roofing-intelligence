# Release acceptance ledger — 25 December 2026

**Scope:** synthetic-data owner pilot. Not a production sign-off, real workforce processing, payroll, surveyed quantities, engineering certification or permission to incur costs.

Original fixed acceptance scope: [A01–A12](PRODUCT-ACCEPTANCE-BASELINE.md). Programme: [Issue #234](https://github.com/jalildrahmane-del/jr-roofing-intelligence/issues/234). An implemented subset and a passing test are not equivalent to a fully accepted requirement.

## Integration evidence

- #233: Vite 8.4.5, audit gate, 227/227 tests, 9 browser suites, development/PDF checks passed on branch and main (runs 51815009909 and 51815392020).
- #235: encrypted backup and restore, 235/235 tests and full validation passed (run 51815493152).
- #236: disconnected synthetic document-preview contract, 234/234 tests and full validation passed (run 51815502996). No external provider or application route enabled.
- #237: GPS exceptions and disputed overlap reconciliation, 228/228 tests and full validation passed (run 51815505708). Supersedes #70/#79; synthetic-only.
- Integrated main checkpoint: e08c068dae43f368beb3560dd581f67ab70b0fa0; post-integration run 51816041881. Verify the actual result and the latest main commit before authorising a pilot. Individual passing runs alone do not establish combined validation.

## Requirement-to-test evidence and exit criteria

| ID | Implementation/test evidence to locate | Remaining exit criterion (not signed off) |
| --- | --- | --- |
| A01 | `reference-image-record.test.ts`, `geographic-record.test.ts`, `tender-browser.mjs` | End-to-end roof selection with legally usable imagery, provenance, calibration and owner review. Never infer accuracy from a visual overlay. |
| A02 | `roof-geojson.test.ts`, `roof-plan-geometry.test.ts`, `measurement-range.test.ts`, `roof-measurement-csv.test.ts` | Independently reconcile geospatial/raster footprint, pitch, openings, and estimate source quantities against a known fictional/authorised benchmark; no automatic certification. |
| A03 | `geographic-record.test.ts`, `roof-plan-record.test.ts`, `roof-plan-image-roundtrip.test.ts`, `tender-browser.mjs` | Actual touch/keyboard editing, save/reload and export comparison on owner's devices; preserve revision history and recover from invalid edits. |
| A04 | `survey-intelligence.test.ts`, `site-photo.test.ts`, `tender-browser.mjs` | Owner performs a fictional multi-roof field survey with photo/GPS permissions, annotations, revisions, gaps and evidence linkage. |
| A05 | `tender.test.ts`, `tender-xlsx.test.ts`, `roof-pack-price.test.ts`, `roof-pack-coverage.test.ts`, `pdf.mjs` | Independently reconcile fictional quantities, source revisions, allowances, option totals, PDF and XLSX; no stale source approval. |
| A06 | `workforce-flow.test.ts`, `workforce-geofence.test.ts`, `workforce-qr-ledger.test.ts`, `workforce-owner-scope.test.ts`, `workforce-comparison-browser.mjs` | Supervisor test with QR/location denial/overlap/correction and renewed approval; relevant-interval match invalidation is implemented for the synthetic pilot in [#241](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/241). Before real-worker release, review the conservative fallback above 256 append records per worker/project and residual timing risk; define active overlap, lawful processing/retention and operational acceptance. |
| A07 | `construction-intelligence.test.ts`, `daily-report-draft.test.ts`, `daily-report-revisions.test.ts`, `material-fulfilment.test.ts`, `commercial-server.test.ts`, `gates-browser.mjs` | Owner completes fictional daily report, materials lifecycle, commercial control, programme and delay evidence with proper role boundaries. |
| A08 | `documents.test.ts`, `document-review.test.ts`, `risk-authoring.test.ts`, `document-ai-preview.test.ts`, `documents-browser.mjs` | Human drafted RAMS/CPP reviewed with provenance; live AI provider remains disabled pending explicit approved configuration, budget, safety and external-data controls. Mock preview is not AI generation. |
| A09 | `gates.test.ts`, `quality-intelligence.test.ts`, `gates-browser.mjs` | Independent engineering responses and releases, QA, O&M and client acceptance on fictional project; no application-generated certification. |
| A10 | `security.test.ts`, `project-access.test.ts`, `project-access-browser.mjs`, npm audit | Complete documented deployment threat model and fail-closed access tests, operational role review and security acceptance. No internet-facing production launch. |
| A11 | `recovery.test.ts`, `encrypted-recovery.test.ts`, [encrypted recovery](ENCRYPTED-RECOVERY.md) | Operational key custody, protected volumes/staging, retention, recovery drill with new destination and revoked sessions. Temporary SQLite staging is not secure erasure. |
| A12 | `browser.mjs`, `owner-preview-launcher.test.ts`, `owner-preview-account.test.ts`, `dev.mjs`, `pdf.mjs` | Actual iPhone Safari and Windows owner acceptance of latest commit, private access, legacy compatibility, all routes and synthetic user journeys. |

No row is marked fully accepted merely because tests exist. The 12-row baseline remains authoritative; no percentage based on PR count.

## Owner acceptance record (synthetic data only)

Use the latest successful **main** workflow run, not a branch preview. Record commit SHA, run link, device and OS/browser versions, date, tester, PASS/FAIL/BLOCKED and defect reference for each item. Never include real customers, staff, locations, passwords, credentials or payment data in screenshots/logs.

| Check | Expected outcome | Outcome/evidence |
| --- | --- | --- |
| Windows private preview start | Node 24+, extract the locally packaged, reviewed main source ZIP, open local launcher, private account and successful login; no reset of existing data | NOT RUN |
| iPhone Safari private preview | Log in on actual iPhone, navigate all routes, keyboard/scroll/zoom, no cutoff or console/runtime issue | NOT RUN |
| Fictional project survey | Two roofs, revisions, defect/photos, preliminary measurement and evidence limitations survive reload | NOT RUN |
| Estimate and PDF/XLSX | Compare material source and quantities/totals; stale source cannot silently become approved | NOT RUN |
| RAMS/CPP | Sources, risk matrix, independent review, supersession and PDF evidence; AI explicitly disabled | NOT RUN |
| Attendance | Fictional QR plus allowed/denied GPS, offline queue, independent review; disputed overlapping shifts not verified, corrections require review | NOT RUN |
| Site operations | Programme, diary/photos, materials states, inspections, snags and separate approvals | NOT RUN |
| Engineering/handover | Required evidence and human release gates; no automatic certification | NOT RUN |
| Recovery drill | Synthetic database → authenticated encrypted copy → restore to **new** destination; wrong key or altered archive rejected; old sessions revoked | NOT RUN |
| Role isolation | Worker/supervisor/engineer/viewer restrictions, cross-project access blocked, revoked grants rechecked | NOT RUN |

## Release decision

- [ ] Latest main full CI including dependency audit passes.
- [ ] Required corrective gaps resolved, including historical PR requirements retained under #58.
- [ ] Owner records actual Windows and iPhone acceptance; any defects resolved and retested.
- [ ] Independent engineering review of evidence and workflow boundaries completed.
- [ ] Separate review of deployment security, retention/privacy, controller duties, key custody and operational backup.
- [ ] Paid AI and production/live staff processing explicitly approved separately, if in release scope. Until then disabled.
- [ ] Controlled synthetic pilot signed off before production readiness is considered.

A private Codespace preview is not a production deployment. Keep the preview port private. See [private preview](PRIVATE-BROWSER-PREVIEW.md) and [owner preview gate](OWNER-PREVIEW-RELEASE-GATE.md).

## 26 December integration and owner-pilot freeze

Verified main `605a1189730ff2d1d024450042d2b43389486b42`: full GitHub CI [51930326377](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51930326377) passed. Local combined validation matched all 251 tracked blobs and passed 283 tests, all nine Chromium browser suites, build, typecheck, dev proxy, all three PDF checks and npm audit (zero findings at that run). This is a regression baseline, not formal acceptance.

- A01/A02/A05: #240 and #248 added captured preliminary evidence and explicit draft-only geographic footprint takeoff. Preliminary quantities cannot compete for lowest-price indicators or receive quotation approval; an independent measurement benchmark and permitted imagery remain necessary.
- A06: #241 and #243 address relevant-interval reconciliation and simultaneous online check-ins; actual-device permissions, retention, lawful processing and field acceptance remain outstanding.
- A08: #244 and #247 connect synthetic reservations with mock document previews. No real provider or paid activation.
- A10: #239 and #245 harden private preview and archive path/type checks. Actual deployment access controls, tracked-content inspection and operational privacy review remain outstanding.
- A11: #242 and #246 automate a generated-fixture recovery preflight and twelve-check rehearsal. Actual protected storage, key custody, retention, recovery objectives and owner recovery acceptance are still unverified.
- A12: `tests/mobile-engine-smoke.mjs` adds a WebKit iPhone-profile browser compatibility gate in CI, including touch route selection, loading all 14 workspaces, sign-in/out and saved project reload. Chromium diagnostic runs are not WebKit passes; neither engine emulation is a physical iPhone test. The result must be observed in CI before claiming it.

### Pilot sequencing

1. Use a locally packaged source ZIP from the latest successful main commit after reviewing tracked content. CI tests the ZIP but does not publish it. Record commit, workflow run, physical device/OS/browser and tester.
2. Use fictional project data only. Establish a local Windows account, confirm no database reset, and test the owner journey.
3. Use an explicitly private HTTPS preview for iPhone testing. Confirm port visibility before signing in. Test camera and location allow/deny, offline queue and corrections with fictional worker records.
4. Record independent measurement and commercial reconciliation, document review, engineering/QA/handover, role isolation and recovery evidence against A01–A12. A failed or untested item remains open.
5. Obtain independent and owner sign-off before a controlled pilot. Real data, public access, paid AI and production deployment stay blocked pending separate operational approval.

No formal acceptance row is closed by the automated checks above. Feature freeze: fix demonstrated gaps rather than add scope.

Windows CI compatibility gate: the Windows runner packages the tracked source using the actual PowerShell script, extracts to a path containing spaces, installs locked dependencies, builds and runs account/archive/launcher checks. It also creates a disposable synthetic manager using stdin, checks the read-only account detection and cleans the fixture. The test does not drive the interactive secure prompt, open the user's browser or test their actual Windows device. Record the Windows job result before claiming this gate passed; physical acceptance stays open.

## 26 December — release freeze evidence

The following checks passed on the merged PR heads. They support synthetic pilot preparation and do not sign off the field checks above.

| Gate | Merged change | Passing GitHub validation | What remains |
| --- | --- | --- | --- |
| A12 | [#250](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/250), `43ac184d` | [51965128035](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51965128035) | Owner tests the launcher, interactive account prompt, browser and existing data on physical Windows. Hosted CI is compatibility evidence only. |
| A02/A05 | [#251](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/251), `1020da77` | [51977028890](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51977028890) | Synthetic geometry, draft-only takeoff, PDF and XLSX now have benchmark coverage. Independently reconcile the pilot's actual measurements and lawful imagery before sign-off. |
| A07 | [#252](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/252), `99c55bc` | [51977124785](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51977124785) | Invalid workforce calendar dates no longer enter weekly totals. The owner still needs to run the fictional progress and reporting journey. |
| A08 | [#253](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/253), `4285ebf` | [51977335144](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51977335144) | In-memory adoption rehearsal verifies provenance and blocks issue/export. Human RAMS/CPP review remains a pilot check; live AI stays disabled. |
| A10 | [#254](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/254), `8d93105` | [51977359986](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51977359986) | Weather transfer is disabled by default and no longer automatic. Keep it off for the pilot unless the owner separately clears privacy and provider terms. |

Use the [combined main validation for `8d93105`](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/51978198504) to check integration; individual PR results do not substitute for that run. Record the exact tested main commit and CI link beside each new pilot result, and record whether testing used a hosted runner, browser emulation, or an actual owner device. Leave every untested physical-device and independent sign-off item open.

## 27 December — verified integration and preview distribution

| Gate | Merged change | Passing GitHub validation | What remains |
| --- | --- | --- | --- |
| A10/A12 | [#256](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/256), `d039cd1d` | [Main CI 52014975314](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52014975314) | Packaging still runs in CI; preview ZIP upload was removed from the workflows. This does not remove historical artifacts or change repository visibility. Inspect tracked content before distributing any local ZIP. |
| A03/A12 | [#257](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/257), `b5d372f1` | [PR CI 52021706087](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52021706087) · [Main CI 52022179665](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52022179665) | Hosted WebKit staged, confirmed and undid a synthetic touch edit. Physical iPhone Safari and owner Windows acceptance remain open. |
| A03/A12 | [#262](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/262), `3c0fabab` | [Main CI 52091120310](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52091120310) | Hosted WebKit verified that discarding a staged touch edit preserves the outline and permits a new placement. On physical iPhone Safari, repeat discard, retap, confirm and undo, then compare a saved revision after reload. |

The integrated run tested `b5d372f15a92909f0b0c5028962249d6166b59ea`. Record physical-device outcomes separately from hosted CI, with the exact tested commit, device, browser and tester. No formal pilot gate is closed by this evidence.

### A12 — Windows preview: verified source and physical handoff

- [#259](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/259) rejects Windows console device names in archive paths. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52053171569) passed on `34291262eccd7fd3392a184785cd8378f5f21309`.
- [#260](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/260) pins the same commit for archive preflight, naming and contents. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52065270567) passed on `223585bf27b3f9d6cd8968073ccd22b86cd1f9be`, including hosted Windows packaging.
- [#274](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/274) stops packaging if Git cannot verify a clean checkout. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52281110122) passed on `1a6703301c53793d4d2c4d275f29c388ebe1d004`: hosted Windows verified that a disposable invalid Git index left no ZIP and that normal packaging still worked. If local packaging cannot verify the checkout, investigate the Git error before retrying; do not distribute a ZIP from a failed run. Physical acceptance remains open.

For physical acceptance, use a clean checkout of a current main commit with passing full CI. Review its tracked content before packaging locally. On the owner’s Windows device, extract to a path with spaces and use a disposable synthetic preview: verify initial account creation, restart without resetting saved fictional data, local-only browser access, and PDF export. Record the commit, CI run, Windows and browser versions, and each outcome. Keep this gate open until those checks are recorded.

### A06 — Offline attendance queue integrity

- [#264](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/264) distinguishes missing storage from a corrupt empty value. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52118734384) passed on `c8c15871404be9c4a0a05fcc01c9aec5f1c8110f`.
- [#265](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/265) rejects retry IDs with surrounding whitespace before sync so separate entries cannot collapse into the same server ID. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52133589934) passed on `67f9bb4eaee8b372871892e26008dd4a8ec7c140`. Both fixes preserve the stored queue when it cannot be read.
- [#267](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/267) checks the existing server timestamp length limit before sync. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52163225422) passed on `458fb954ef28e170c89c11eaa2617da3fdfc91b6`.
- [#268](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/268) verifies after browser reload that empty storage, whitespace-padded retry IDs and oversized timestamps show an error, disable sync and preserve the original stored value. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52177749324) passed on `d0f25804c9ed39aa00eb7cd406ff7607706757d7`. This was a hosted browser test with fictional records; the physical-device acceptance below remains open.
- [#270](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/270) verifies that a GPS accuracy circle touching the geofence from outside remains uncertain, and that timestamps one millisecond beyond either freshness limit are rejected. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52205898555) passed on `b43a38deec42fabc5a67a55d4c3129d443b9b44b`. These synthetic checks do not exercise the device’s GPS permission prompt or sensor. On the owner’s phone, record GPS permission grant and denial, QR scan and independent supervisor review as separate outcomes.

For device acceptance, use a fictional worker and project. Queue attendance offline, reload, restore connectivity and retry; verify that each event arrives once and remains pending until independently verified. In a disposable profile, verify unreadable storage blocks sync and remains intact. Record the device, browser, commit and outcomes. The pending/incomplete overlap policy remains an owner decision; these checks do not change it or approve real-worker use.

### A11/A12 — Recovery from the Windows preview package

[PR #272](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/272) ran the synthetic preflight and recovery rehearsal from the extracted ZIP on hosted Windows. The [PR run](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52227840996) passed 10 recovery tests with one POSIX-only permissions test skipped; [full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52235087519) passed on `447e1d35b2024a2d09733cc12729ee60a49f22d3`. The rehearsal checks restoration to a new destination, preservation of the source and revocation of restored sessions using only generated fixtures.

This verifies packaged recovery on a hosted runner. Physical Windows acceptance and operational review of Windows file permissions, key custody, protected staging and retention remain open. Record the commit, Windows version and results of a generated-fixture rehearsal on the owner’s device separately. Do not use existing databases or operational keys for this check.

### A10/A12 — Private Codespaces preview launcher

[PR #276](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/276) verifies that the launcher stops before installation without the privacy acknowledgement and stops before account creation or server startup when database inspection fails. [Full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52319874149) passed on `b003112eda196ac8a685bb074a93ab7f2752c4c5`. The regression uses simulated commands: it creates no account, starts no server and cannot inspect actual GitHub port visibility.

[PR #278](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/278) fixes invocation from outside the checkout: after privacy confirmation, the launcher installs, builds and checks the database from its own checkout. [Full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52363263641) passed on `579e58bfb2a9318ec290f3f77a4da8d97fce01d6`. The command-double regression reproduced the wrong working directory before the fix and did not start a preview or touch a database. For the physical handoff, use the launcher from the checkout whose commit you record and verify it opens only the intended disposable synthetic workspace.

For any separately authorised synthetic iPhone preview, confirm that port 3000 is **Private** in the owner’s existing Codespace before signing in. Record the tested commit and observed port visibility alongside the physical device results. An acknowledgement in the launcher is not proof of the GitHub setting. No public preview or real data is authorised.

### A04/A07 — Site photo encoding and retry

[#281](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/281) reports failed JPEG encoding before attaching the photo and releases the decoded image. [Post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52436608619) passed on `41d7128ba8d36c889c6f860168d9acfffde2a55e`. [#282](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/282) simulates the failure in the daily report browser flow and verifies that the attachment is rejected, draft text is preserved and a valid retry survives save and reload. [Full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52452903474) passed on `9aaf9e3736fb18c92913f98a580f594b82f7a3c6`.

Physical-device acceptance remains open. In a fictional project, try the photo picker with permission allowed and denied, attach and caption a supported image, then save and reload the draft. Record the device, browser, commit and outcomes. The hosted regression uses generated images and does not exercise a physical camera or permission prompt.

### A09 — Overdue snag reporting dates

[#284](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/284) rejects impossible reporting dates before calculating overdue snags and preserves valid leap dates. [Full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52506079850) passed on `66c5a718f061503d58b0a21d5eedb0b9c468a77e`. This verifies calendar validation only. [#286](https://github.com/jalildrahmane-del/jr-roofing-intelligence/pull/286) verifies the due-date cutoff and that acceptance clears overdue status only for the reviewed revision. [Full post-merge CI](https://github.com/jalildrahmane-del/jr-roofing-intelligence/actions/runs/52557880309) passed on `a8c5c311678c3b4ad91e59c20d13c44c37974310`. For the fictional handover exercise, check an open snag before, on and after its due date, then have an independent reviewer accept the exact revision and verify that a later revision is still open. Record the observed outcomes separately; no engineering or handover acceptance is implied.
