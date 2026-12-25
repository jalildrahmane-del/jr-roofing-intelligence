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
| A06 | `workforce-flow.test.ts`, `workforce-geofence.test.ts`, `workforce-qr-ledger.test.ts`, `workforce-owner-scope.test.ts`, `workforce-comparison-browser.mjs` | Supervisor test with QR/location denial/overlap/correction and renewed approval; narrow unrelated-event match invalidation before real-worker release; define active overlap, lawful processing/retention and operational acceptance. |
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
| Windows private preview start | Node 24+, extract main artifact, open local launcher, private account and successful login; no reset of existing data | NOT RUN |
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
