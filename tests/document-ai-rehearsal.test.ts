import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../server/store.ts";
import { documentCommand, documentState, documentPdf, documentStatus } from "../server/documents.ts";
import { rehearseSyntheticDraft } from "../server/document-ai-rehearsal.ts";
import { verifyIntegrity } from "../server/integrity.ts";
import type { User } from "../src/model.ts";
import type { SyntheticAdapter } from "../server/document-ai-preview.ts";

function setup(s = new Store(":memory:")) {
  const add = (name: string, role: User["role"]): User => ({
    id: s.addUser(name, "fictional-password", role), name, role, company: "Fictional"
  });
  const manager = add("manager", "manager"), author = add("author", "supervisor");
  const pid = s.project(manager, { name: "Fictional project" }).id;
  const grant = s.setProjectAccess(manager, pid, { userId: author.id, permission: "edit", reason: "Fictional" });
  const source = documentCommand(s, author, pid, "source", {
    title: "Fictional drawing", reference: "SYNTH-A", content: "Fictional restriction. Unselected source text."
  });
  const input = { type: "RAMS", title: "Mock RAMS", sources: [{ recordId: source.id, excerpt: "Fictional restriction." }] };
  const valid = { proposals: "Synthetic proposal", limitations: "Synthetic only", citations: [{ sourceIndex: 0, excerpt: input.sources[0].excerpt }] };
  return { s, manager, author, pid, grant, source, input, valid };
}
const settings = {
  allowSyntheticMock: true as const, allowSyntheticRehearsal: true as const, mockCostMicroGbp: 100,
  budget: { syntheticOnly: true as const, maxRequestMicroGbp: 100, projectDailyMicroGbp: 300, projectMonthlyMicroGbp: 300, globalDailyMicroGbp: 300, globalMonthlyMicroGbp: 300 }
};
const key = "synthetic-rehearsal-request-1";
const journalStatuses = (s: Store) =>
  s.db.prepare("SELECT data FROM records WHERE kind='internal.ai-budget' ORDER BY seq").all().map(r => JSON.parse(String(r.data)).status);

test("adoption needs explicit confirmation; a declined proposal settles the fictional charge only", async () => {
  const a = setup();
  try {
    let calls = 0;
    const adapter: SyntheticAdapter = async () => { calls++; return a.valid; };
    await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, { ...settings, allowSyntheticRehearsal: false } as any, adapter, () => true), /disabled/);
    await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, { ...a.input, type: "survey" }, key, settings, adapter, () => true), /RAMS and CPP only/);
    assert.equal(calls, 0);
    assert.deepEqual(journalStatuses(a.s), []);
    const result = await rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, adapter, () => false);
    assert.equal(result.adopted, false);
    assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
    assert.deepEqual(journalStatuses(a.s), ["reserved", "submitted", "settled"]);
    await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, adapter, () => true), /already used/);
    assert.equal(calls, 1);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});

test("accepted RAMS or CPP rehearsal saves exact provenance; never reviewable, revisable or exportable", async () => {
  for (const type of ["RAMS", "CPP"]) {
    const a = setup();
    try {
      const result = await rehearseSyntheticDraft(a.s, a.author, a.pid, { ...a.input, type }, key, settings, async () => a.valid, preview => {
        assert.equal(preview.syntheticBudget.status, "settled");
        // Callback cannot mutate the trusted object about to be appended.
        preview.proposals = "Fabricated replacement";
        preview.sourceStatements[0].excerpt = "Fabricated excerpt";
        return true;
      });
      assert.equal(result.adopted, true);
      if (!result.adopted) throw Error("Fixture not adopted");
      const doc = result.document;
      assert.equal(doc.data.proposals, a.valid.proposals);
      assert.equal(doc.data.sources[0].excerpt, a.input.sources[0].excerpt);
      assert.equal(doc.data.sources[0].snapshot.id, a.source.id);
      assert.equal(doc.data.syntheticRehearsal, true);
      assert.equal(doc.data.type, type);
      assert.equal(doc.data.simulatedMicroGbp, 100);
      assert.deepEqual(journalStatuses(a.s), ["reserved", "submitted", "settled"]);
      const state = documentState(a.s, a.manager, a.pid);
      assert.equal(state.documents.length, 1);
      assert.equal(state.documents[0].canReview, false);
      assert.match(state.documents[0].status, /never for issue/);
      assert.equal(state.ai.enabled, false);
      assert.throws(() => documentCommand(a.s, a.manager, a.pid, "review", { documentId: doc.id, decision: "accepted", attest: true }), /cannot be reviewed/);
      assert.throws(() => documentCommand(a.s, a.author, a.pid, "draft", { ...a.input, replaces: doc.id, proposals: "Human method", limitations: "Limitations" }), /cannot become an issueable revision/);
      await assert.rejects(documentPdf(a.s, a.manager, a.pid, doc.id), /cannot be exported/);
      assert.match(documentStatus([...state.records, { ...doc, kind: "intelligence.review", data: { documentId: doc.id, decision: "accepted" } }], doc), /never for issue/);
      await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, { ...a.input, type }, key, settings, async () => a.valid, () => true), /already used/);
      assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 1);
      verifyIntegrity(a.s.db);
    } finally { a.s.close(); }
  }
});

test("source supersession after preview and author access revocation during confirmation block adoption", async () => {
  for (const scenario of ["stale", "revoked"]) {
    const a = setup();
    try {
      await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, async () => a.valid, () => {
        if (scenario === "stale") documentCommand(a.s, a.author, a.pid, "source", { replaces: a.source.id, title: "Revised drawing", reference: "SYNTH-B", content: a.input.sources[0].excerpt });
        else a.s.setProjectAccess(a.manager, a.pid, { userId: a.author.id, permission: "read", previousId: a.grant.id, reason: "Fictional access revoked" });
        return true;
      }), scenario === "stale" ? /source changed/ : /Forbidden/);
      assert.deepEqual(journalStatuses(a.s), ["reserved", "submitted", "settled"]);
      assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
      verifyIntegrity(a.s.db);
    } finally { a.s.close(); }
  }
});

test("file-backed fixtures fail before budget reservation, adapter or draft append", async () => {
  const folder = mkdtempSync(join(tmpdir(), "jr-ai-rehearsal-"));
  const a = setup(new Store(join(folder, "fictional.db")));
  try {
    let calls = 0;
    await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, async () => { calls++; return a.valid; }, () => true), /in-memory/);
    assert.equal(calls, 0);
    assert.deepEqual(journalStatuses(a.s), []);
    assert.throws(() => a.s.append(a.author, a.pid, "intelligence.draft", { syntheticRehearsal: true }), /file-backed/);
    assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); rmSync(folder, {recursive: true, force: true}); }
});

test("confirmation or append failure preserves settled receipt without saving a draft or retrying", async () => {
  for (const scenario of ["confirmation", "append"]) {
    const a = setup();
    try {
      await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, async () => a.valid, () => {
        if (scenario === "confirmation") throw Error("Fictional confirmation cancelled");
        a.s.db.exec("CREATE TRIGGER reject_synthetic_adoption BEFORE INSERT ON audit WHEN NEW.action='intelligence.draft' BEGIN SELECT RAISE(ABORT,'Fictional append failure'); END");
        return true;
      }), /Fictional/);
      assert.deepEqual(journalStatuses(a.s), ["reserved", "submitted", "settled"]);
      assert.equal(documentState(a.s, a.manager, a.pid).documents.length, 0);
      await assert.rejects(rehearseSyntheticDraft(a.s, a.author, a.pid, a.input, key, settings, async () => a.valid, () => true), /already used/);
      verifyIntegrity(a.s.db);
    } finally { a.s.close(); }
  }
});
