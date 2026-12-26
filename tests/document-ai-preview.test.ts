import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../server/store.ts";
import { documentCommand, documentState } from "../server/documents.ts";
import { previewSyntheticDocument, previewBudgetedSyntheticDocument, type SyntheticAdapter, type SyntheticBudgetPreviewSettings } from "../server/document-ai-preview.ts";
import type { User } from "../src/model.ts";
import { verifyIntegrity } from "../server/integrity.ts";
import { transitionSyntheticBudget } from "../server/document-ai-budget.ts";

function setup() {
  const s = new Store(":memory:");
  const add = (name: string, role: User["role"]): User => ({
    id: s.addUser(name, "fictional-password", role), name, role, company: "Fictional"
  });
  const manager = add("manager", "manager"), author = add("author", "supervisor"), worker = add("worker", "worker");
  const pid = s.project(manager, { name: "Fictional project" }).id;
  const other = s.project(manager, { name: "Other fictional project" }).id;
  const grant = s.setProjectAccess(manager, pid, { userId: author.id, permission: "edit", reason: "Fictional" });
  const source = documentCommand(s, author, pid, "source", {
    title: "Fictional drawing", reference: "SYNTH-A", content: "Synthetic work restriction. Unselected private note."
  });
  const cross = documentCommand(s, manager, other, "source", {
    title: "Other drawing", reference: "SYNTH-B", content: "Other fictional restriction."
  });
  const input = { type: "RAMS", title: "Mock RAMS", sources: [{ recordId: source.id, excerpt: "Synthetic work restriction." }] };
  const settings = { allowSyntheticMock: true };
  const valid = { proposals: "A proposal for review", limitations: "Synthetic only", citations: [{ sourceIndex: 0, excerpt: input.sources[0].excerpt }] };
  return { s, manager, author, worker, pid, other, source, cross, input, settings, valid, grant };
}
test("default gate and existing document API remain disabled; never call adapter", async () => {
  const a = setup();
  try {
    let calls = 0;
    const fake: SyntheticAdapter = async () => { calls++; return a.valid; };
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, a.input, {}, fake), /disabled/);
    assert.throws(() => documentCommand(a.s, a.author, a.pid, "generate", a.input), /disabled/);
    assert.equal(documentState(a.s, a.author, a.pid).ai.enabled, false);
    assert.equal(calls, 0);
  } finally { a.s.db.close(); }
});
test("valid mock is not saved, minimises source payload, preserves exact provenance and review gate", async () => {
  const a = setup();
  try {
    const result = await previewSyntheticDocument(a.s, a.author, a.pid, a.input, a.settings, async req => {
      assert.equal(req.sources[0].excerpt, a.input.sources[0].excerpt);
      assert.equal(req.sources[0].reference, "SYNTH-A");
      assert.equal(JSON.stringify(req).includes("Unselected private note"), false);
      assert.equal(JSON.stringify(req).includes(a.pid), false);
      return a.valid;
    });
    assert.equal(result.reviewRequired, true);
    assert.equal(result.persisted, false);
    assert.match(result.origin, /not AI-generated/);
    assert.equal(result.citations[0].recordId, a.source.id);
    assert.match(result.citations[0].hash, /^[0-9a-f]{64}$/);
    assert.equal(documentState(a.s, a.author, a.pid).documents.length, 0);
  } finally { a.s.db.close(); }
});
test("worker, cross-project, invented and duplicate sources fail before adapter call", async () => {
  const a = setup();
  try {
    let calls = 0;
    const fake: SyntheticAdapter = async () => { calls++; return a.valid; };
    await assert.rejects(previewSyntheticDocument(a.s, a.worker, a.pid, a.input, a.settings, fake), /Forbidden/);
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, { ...a.input, sources: [{ recordId: a.cross.id, excerpt: "Other fictional restriction." }] }, a.settings, fake), /Current project/);
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, { ...a.input, sources: [{ recordId: a.source.id, excerpt: "Invented statement" }] }, a.settings, fake), /Excerpt/);
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, { ...a.input, sources: [...a.input.sources, ...a.input.sources] }, a.settings, fake), /Duplicate/);
    assert.equal(calls, 0);
  } finally { a.s.db.close(); }
});
test("reject malformed or hallucinated provider output and redact adapter errors", async () => {
  const a = setup();
  try {
    const invalid = [null, { ...a.valid, approved: true }, { ...a.valid, citations: [] }, { ...a.valid, citations: [{ sourceIndex: 9, excerpt: "Synthetic work restriction." }] }, { ...a.valid, citations: [{ sourceIndex: 0, excerpt: "Fabricated" }] }, { ...a.valid, proposals: "x".repeat(10001) }];
    for (const value of invalid)
      await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, a.input, a.settings, async () => value));
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, a.input, a.settings, async () => { throw Error("private adapter detail"); }), err => {
      assert.match(String(err), /adapter failed/);
      assert.doesNotMatch(String(err), /private adapter detail/);
      return true;
    });
    assert.equal(documentState(a.s, a.author, a.pid).documents.length, 0);
  } finally { a.s.db.close(); }
});
test("source supersession and access revocation while adapter runs reject the preview", async () => {
  const a = setup();
  try {
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, a.input, a.settings, async () => {
      documentCommand(a.s, a.author, a.pid, "source", { replaces: a.source.id, title: "Revised", reference: "SYNTH-R", content: "Synthetic work restriction." });
      return a.valid;
    }), /Current project source required/);
    const current = documentCommand(a.s, a.manager, a.pid, "source", { title: "Current", reference: "SYNTH-C", content: "Synthetic work restriction." });
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, { ...a.input, sources: [{ recordId: current.id, excerpt: a.input.sources[0].excerpt }] }, a.settings, async () => {
      a.s.setProjectAccess(a.manager, a.pid, { userId: a.author.id, permission: "read", previousId: a.grant.id, reason: "Synthetic access revoked" });
      return a.valid;
    }), /Forbidden/);
  } finally { a.s.db.close(); }
});
test("aggregate input limit is enforced before adapter call", async () => {
  const a = setup();
  try {
    const sources = [0, 1, 2].map(i => {
      const excerpt = "Synthetic ".repeat(700);
      const source = documentCommand(a.s, a.author, a.pid, "source", { title: "Long source " + i, reference: "SYNTH-L" + i, content: excerpt });
      return { recordId: source.id, excerpt: excerpt.trim() };
    });
    let calls = 0;
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, {...a.input, sources}, a.settings, async () => { calls++; return a.valid; }), /input exceeds/);
    assert.equal(calls, 0);
  } finally { a.s.db.close(); }
});
test("mock timeout aborts and never persists a draft", async () => {
  const a = setup();
  try {
    let aborted = false;
    await assert.rejects(previewSyntheticDocument(a.s, a.author, a.pid, a.input, a.settings, async (_req, signal) => {
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => { aborted = true; reject(Error("abort")); }, {once: true}));
    }), /timed out/);
    assert.equal(aborted, true);
    assert.equal(documentState(a.s, a.author, a.pid).documents.length, 0);
  } finally { a.s.db.close(); }
});

const budgetSettings: SyntheticBudgetPreviewSettings = {
  allowSyntheticMock: true, mockCostMicroGbp: 100, budget: {
    syntheticOnly: true, maxRequestMicroGbp: 100, projectDailyMicroGbp: 100,
    projectMonthlyMicroGbp: 300, globalDailyMicroGbp: 200, globalMonthlyMicroGbp: 600,
  }
};
const key = (n: number) => "synthetic-preview-request-" + n;
function entries(s: Store) {
  return s.db.prepare("SELECT data FROM records WHERE kind='internal.ai-budget' ORDER BY seq").all()
    .map(r => JSON.parse(String(r.data)));
}
test("budgeted preview disabled and invalid input fail before reservation and mock dispatch", async () => {
  const a = setup();
  try {
    let calls = 0;
    const fake = async () => { calls++; return a.valid; };
    const attempt = (input: unknown, settings = budgetSettings, user = a.author) =>
      previewBudgetedSyntheticDocument(a.s, user, a.pid, input, key(1), settings, fake);
    await assert.rejects(previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(1), undefined, fake), /disabled/);
    await assert.rejects(attempt(a.input, {...budgetSettings, budget: {...budgetSettings.budget, syntheticOnly: false} as any}), /disabled/);
    await assert.rejects(attempt({...a.input, sources: []}), /source references/);
    await assert.rejects(attempt(a.input, {...budgetSettings, mockCostMicroGbp: 101}), /limit/);
    await assert.rejects(attempt(a.input, budgetSettings, {...a.worker, role: "manager"}), /Forbidden/);
    await assert.rejects(previewSyntheticDocument(a.s, {...a.worker, role: "manager"}, a.pid, a.input, a.settings, fake), /Forbidden/);
    assert.deepEqual(entries(a.s), []);
    assert.equal(calls, 0);
    assert.equal(documentState(a.s, a.manager, a.pid).ai.enabled, false);
  } finally { a.s.close(); }
});
test("budget reservation precedes unique dispatch, concurrent duplicate rejects, success settles full fictional charge", async () => {
  const a = setup();
  try {
    let calls = 0, release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const adapter: SyntheticAdapter = async req => {
      calls++;
      assert.deepEqual(entries(a.s).map(r => r.status), ["reserved", "submitted"]);
      assert.equal(req.sources[0].excerpt, a.input.sources[0].excerpt);
      assert.ok(!JSON.stringify(req).includes("Unselected private note"));
      await gate;
      return a.valid;
    };
    const attempt = (k: number, input = a.input) =>
      previewBudgetedSyntheticDocument(a.s, a.author, a.pid, input, key(k), budgetSettings, adapter);
    const pending = attempt(1);
    await assert.rejects(attempt(1), /key already used/);
    await assert.rejects(attempt(1, {...a.input, title: "Changed mock"}), /idempotency conflict/);
    await assert.rejects(attempt(2), /limit/);
    release();
    const preview = await pending;
    assert.equal(preview.persisted, false);
    assert.equal(preview.reviewRequired, true);
    assert.equal(preview.syntheticBudget.status, "settled");
    assert.equal(preview.syntheticBudget.simulatedMicroGbp, 100);
    assert.equal(preview.syntheticBudget.syntheticOnly, true);
    assert.equal(preview.citations[0].recordId, a.source.id);
    assert.equal(calls, 1);
    await assert.rejects(attempt(1), /already used/);
    await assert.rejects(attempt(3), /limit/);
    assert.equal(calls, 1);
    assert.deepEqual(entries(a.s).map(r => r.status), ["reserved", "submitted", "settled"]);
    const journal = JSON.stringify(entries(a.s));
    for (const privateData of [key(1), a.source.id, a.input.title, a.input.sources[0].excerpt, a.valid.proposals])
      assert.ok(!journal.includes(privateData));
    assert.ok(!a.s.snapshot(a.manager).records.some(r => r.kind === "internal.ai-budget"));
    assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
    assert.throws(() => documentCommand(a.s, a.author, a.pid, "generate", a.input), /disabled/);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("failed adapter, invalid citation and timeout retain full uncertain synthetic holds", async () => {
  for (const adapter of [
    async () => { throw Error("PRIVATE DETAIL"); },
    async () => ({ proposals: "Proposal", limitations: "Synthetic", citations: [] }),
    async (_req: unknown, signal: AbortSignal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(Error("aborted")), {once:true});
    }),
  ] as SyntheticAdapter[]) {
    const a = setup();
    try {
      const attempt = (k: number) => previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(k), budgetSettings, adapter);
      await assert.rejects(attempt(1), error => {
        assert.doesNotMatch(String(error), /PRIVATE DETAIL/);
        return true;
      });
      assert.deepEqual(entries(a.s).map(r => r.status), ["reserved", "submitted", "uncertain"]);
      await assert.rejects(attempt(1), /already used/);
      await assert.rejects(attempt(2), /limit/);
      assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
      verifyIntegrity(a.s.db);
    } finally { a.s.close(); }
  }
});
test("source supersession or revocation suppresses preview; no reusable idempotency key", async () => {
  const a = setup();
  try {
    await assert.rejects(previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(1), budgetSettings, async () => {
      documentCommand(a.s, a.author, a.pid, "source", { replaces: a.source.id, title: "Revised", reference: "SYNTH-R", content: "Synthetic work restriction." });
      return a.valid;
    }), /Current project source required/);
    assert.deepEqual(entries(a.s).map(r => r.status), ["reserved", "submitted", "uncertain"]);
    const reconciled = transitionSyntheticBudget(a.s,a.manager,a.pid,key(1),"settle",budgetSettings.budget,0);
    assert.equal(reconciled.status, "settled");
    const current = documentCommand(a.s, a.manager, a.pid, "source", { title: "Current", reference: "SYNTH-C", content: "Synthetic work restriction." });
    const input = {...a.input, sources: [{recordId: current.id, excerpt: a.input.sources[0].excerpt}]};
    await assert.rejects(previewBudgetedSyntheticDocument(a.s, a.author, a.pid, input, key(2), budgetSettings, async () => {
      a.s.setProjectAccess(a.manager, a.pid, { userId: a.author.id, permission: "read", previousId: a.grant.id, reason: "Synthetic revoke" });
      return a.valid;
    }), /Forbidden/);
    assert.equal(entries(a.s).at(-1)?.status, "submitted"); // revocation prevents transition; full hold retained
    assert.equal(documentState(a.s,a.manager,a.pid).documents.length, 0);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("revocation immediately before async dispatch blocks adapter and leaves submitted hold", async () => {
  const a = setup();
  try {
    let calls = 0;
    const pending = previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(1), budgetSettings,
      async () => { calls++; return a.valid; });
    a.s.setProjectAccess(a.manager, a.pid, { userId: a.author.id, permission: "read", previousId: a.grant.id, reason: "Synthetic revoke" });
    await assert.rejects(pending, /adapter failed/);
    assert.equal(calls, 0);
    assert.equal(entries(a.s).at(-1)?.status, "submitted");
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("settlement audit failure does not expose a preview or release the held amount", async () => {
  const a = setup();
  try {
    const adapter = async () => {
      a.s.db.exec("CREATE TRIGGER reject_settlement BEFORE INSERT ON audit WHEN NEW.action='internal.ai-budget' AND json_extract(NEW.detail,'$.data.status')='settled' BEGIN SELECT RAISE(ABORT,'private audit detail'); END");
      return a.valid;
    };
    await assert.rejects(previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(1), budgetSettings, adapter), err => {
      assert.match(String(err), /settlement unavailable/);
      assert.doesNotMatch(String(err), /private audit detail/);
      return true;
    });
    assert.deepEqual(entries(a.s).map(r => r.status), ["reserved", "submitted", "uncertain"]);
    await assert.rejects(previewBudgetedSyntheticDocument(a.s, a.author, a.pid, a.input, key(2), budgetSettings, adapter), /limit/);
    assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
