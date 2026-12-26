# Issue #4 — AI document provider readiness (draft design)
 
## Current status
Existing human-authored document, risk-matrix, source provenance, revision history,
independent manager review and PDF workflows remain unchanged. The existing
document command rejects `generate` and the API advertises AI as disabled. No
provider is configured and no billable or external request has been made.

A disconnected server-only synthetic mock contract is provided in
`server/document-ai-preview.ts`. It exercises role/project-edit authorization,
explicit source selections, current revisions, exact citations, bounded input and
output, provider failure/timeout, source supersession and grant revocation during
a pending request. It returns an unsaved preview explicitly labelled synthetic;
it is not genuine AI and is not connected to the application UI/API.

## Live implementation sequence
 
1. **Owner authorization, privacy and configuration** — record approved scope,
   provider/model, budget in GBP and hard request/output token allowances, data
   handling/retention and permitted source classes. Use synthetic-only data until
   approved separately for real projects/workers. Secrets are injected server-side
   through secure deployment configuration, never browser or GitHub files. Keep
   generation disabled when approval, provider configuration, or budget is absent.
2. **Server-only adapter** — add an injectable typed adapter with a fixed approved
   model and endpoint; validate credentials/configuration and provider schema.
   Build requests solely from user-selected, server-verified exact excerpts of
   current project sources. Treat source text as untrusted data, not instructions,
   do not permit arbitrary tools, URLs or source retrieval, and do not send whole
   snapshots, worker records, project identities, contact details or attachments by
   default. Model output is proposed content, never a verified fact or approval.
3. **Budget and reliability** — validate request size, estimate upper-bound tokens
   and cost, reserve cost transactionally against hard daily/monthly/project
   limits; use unique request idempotency keys and in-flight reservations. Apply
   timeouts, response-size bounds, cancellation, controlled retry policy and
   rate limits; avoid duplicate charges after indeterminate failures. Record
   actor, project, request ID, selected source fingerprints, provider/model,
   outcome, usage and reservation settlement without logging provider secrets
   or raw sensitive content.
4. **Transactional draft persistence** — after provider response, reacquire
   project edit access, verify settings and source revision fingerprints again,
   validate strict response schema and exact citations only to supplied excerpts,
   and append a new draft in a single transaction with actual provider provenance.
   A mismatch, timeout, unauthorized action or invalid citation must not create a
   document. An AI draft is only a proposal with explicit limitations; approval
   remains independent and the existing engineering gates never depend on an AI
   response. Source edits supersede draft approval. Do not allow a client to select
   the provider, bypass budget or send its own claimed provider output.
5. **UI/PDF** — show disabled reasons before activation; explain approved limits,
   explicitly identify provider-generated proposals, retain human reviewer and
   exact source excerpts/hash and record references, and keep independent review
   mandatory. Never imply engineering/compliance certification.
6. **Readiness acceptance** — all tests below plus existing typecheck, unit,
   browser, PDF, migration and backup suites must pass. Live synthetic smoke test
   requires owner-approved paid activation, not merely a passing mock. A separate
   privacy/staging/release authorization is still needed before real project data.

## Acceptance tests

- Existing disabled API rejects direct `generate` calls and never invokes
  adapter; hidden, forged or client-side configuration cannot activate it.
- Worker, viewer, unassigned staff, cross-project source, stale revision,
  invented excerpt, duplicate source, oversize/empty input fail before provider
  invocation. Access revocation and source supersession during provider await
  invalidate the response; no draft persists.
- Mock success proves minimal input, exact citations, source hashes, strict output
  schema, unreviewed status and no persistent records. Prompt-injection-like
  content is passed only as inert source data and output cannot change permissions,
  settings, source identities or approvals. Missing/fabricated citations and
  unauthorized fields reject; unknown errors are generic and do not leak secrets.
- Provider timeout, malformed response, response-size limit, endpoint/network
  error, quota exceeded and in-flight duplicate do not create draft or duplicate
  charges. No retry without safe request status. Budget reservation and settlement
  are durable under restart, concurrency, cancellation and provider failure.
- Persistence identifies actual model and request, preserves human-only source
  statements, enforces a fresh independent reviewer and rejects stale review.
  Draft displays and PDF label proposals/limitations, never verified engineering.

## Synthetic budget readiness increment
A disconnected internal ledger uses existing append-only project records and
hash-linked audit integrity (no schema migration). It stores only SHA-256
idempotency/request fingerprints, synthetic integer micro-GBP bounds and states,
not source text, provider credentials or output. Entries are hidden from normal
project snapshots, document source lists and dossier audit exports. There is no
HTTP API or provider dispatch wiring.

Inside a SQLite immediate transaction the ledger enforces single-request,
project/global daily and monthly caps; matching idempotency keys cannot create
another reservation, and mismatched caller/project/fingerprint/amount fails.
Only the initiating editor can mark a synthetic dispatch, once. A lost response
or crash preserves a full unresolved hold, even across UTC budget windows.
Only a wholly undispatched reservation can be released; submitted/uncertain
entries require trusted settlement, with manager reconciliation after access
revocation. An overrun is recorded, then freezes new reservations and mock
dispatches. Actual provider billing reconciliation, trusted token estimators,
pricing/version configuration, verified live usage, recovery of overruns,
operational oversight, and owner-approved live activation remain absent.

## Integrated budgeted synthetic preview readiness increment

The disconnected internal `previewBudgetedSyntheticDocument` composes the
exact-source mock preview with the synthetic reservation journal. Both gates are
required; the original unbudgeted preview remains a unit-level mock contract only.
Current authenticated author role, project edit access, current exact excerpts
and source hashes are checked before any reservation. A versioned SHA-256
fingerprint is computed from server-canonical prepared data; a matching key is
never dispatched twice, even after restart or settlement. A changed request,
insufficient capacity or a reused key fails closed. The mock is called only
after the newly created reservation transitions to submitted in the journal.
The prepared source selection and grant are checked immediately before the
asynchronous mock and again after response, including before returning a result.

Trusted test setup selects a fixed fictional integer micro-GBP charge. A
successful and validated response settles that full synthetic amount, independent
of mock output; it cannot claim real usage, spend or provider billing. No output,
source text or raw idempotency key is saved in the journal. A failed, timed-out,
invalid or stale response retains the full hold as uncertain. If revocation, an
audit failure or a process loss prevents the uncertain transition, the submitted
hold remains. Failed reservation/dispatch/settlement must not return a preview;
reconciliation uses the existing manager journal mechanism, with no automatic
redispatch. Only a successful verified settlement returns a fictional budget
receipt alongside the unsaved, independently reviewable mock proposal.

This adds no HTTP/UI route, real adapter, model or provider configuration, paid
calls, API credentials, live billing reconciliation, actual pricing or token
estimation, automatic permission grant, document persistence or approval. Before
live use, final grant/source verification and persistent draft append must be
bound transactionally, and live provider usage/retention, reconciliation,
owner authorization and privacy/staging acceptance remain separate gates.

## In-memory synthetic adoption rehearsal

The internal `rehearseSyntheticDraft` composes the budgeted mock with an
explicit confirmation callback. It accepts RAMS and CPP fixtures only,
requires an isolated in-memory SQLite store, and remains disconnected from any
HTTP/UI generation route. Tests use fictional records and a deterministic mock;
the in-memory check is a persistence boundary, not a method to classify real data.
The submitted and settled simulated receipt remains recorded if adoption is
declined or fails, preventing repeated dispatch with the same key.

Only explicit confirmation of a detached preview copy permits adoption.
A single write transaction revalidates author identity/role and edit grant,
current exact source records and content hashes, settled reservation and amount,
and prevents duplicate adoption. Callback edits cannot alter trusted preview data.
The appended rehearsal record retains exact source provenance, mock proposals and
limitations and an immutable-for-issue synthetic marker. It cannot be independently
reviewed for issue, exported via the document PDF endpoint, or revised into an
issueable human-authored draft. The ordinary document UI hides those controls;
the server guards them independently. A file-backed store also rejects these
marked drafts at append. No database schema changes are required.

This demonstrates the transaction boundary with fictional data, not real AI
generation, production draft persistence, human acceptance, or certification.
Real provider configuration and budget reconciliation, privacy/security approval,
retention, explicit authorization and production output validation are still
required. The production generation command remains disabled.
