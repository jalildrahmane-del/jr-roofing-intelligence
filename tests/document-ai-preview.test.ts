import test from "node:test";
import assert from "node:assert/strict";
import { Store } from "../server/store.ts";
import { documentCommand, documentState } from "../server/documents.ts";
import { previewSyntheticDocument, type SyntheticAdapter } from "../server/document-ai-preview.ts";
import type { User } from "../src/model.ts";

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
