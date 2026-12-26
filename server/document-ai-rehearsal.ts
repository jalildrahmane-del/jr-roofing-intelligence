/**
 * In-memory, fictional-data rehearsal of explicit synthetic proposal adoption.
 * Never imported by the HTTP app; no credentials, network provider or file-backed
 * database permitted. This is not a live AI draft persistence implementation.
 */
import { createHash, randomUUID } from "node:crypto";
import type { User } from "../src/model.ts";
import { documentSourceText } from "../src/document-source.ts";
import { previewBudgetedSyntheticDocument, type SyntheticAdapter, type SyntheticBudgetPreviewSettings } from "./document-ai-preview.ts";
import type { Store } from "./store.ts";

type Preview = Awaited<ReturnType<typeof previewBudgetedSyntheticDocument>>;
type RehearsalSettings = SyntheticBudgetPreviewSettings & { allowSyntheticRehearsal: true };

function requireMemory(store: Store) {
  if (store.db.location("main") !== null)
    throw Error("Synthetic adoption rehearsal requires an isolated in-memory database");
}

/**
 * Confirm receives a detached copy of the verified preview, never the trusted
 * result object that will be appended. Only an explicit true can adopt.
 * The fixture charge remains settled even if the author declines adoption.
 */
export async function rehearseSyntheticDraft(
  store: Store, user: User, pid: string, input: unknown, idempotencyKey: string,
  settings: RehearsalSettings, adapter: SyntheticAdapter,
  confirm: (preview: Preview) => boolean | Promise<boolean>,
) {
  requireMemory(store);
  if (settings?.allowSyntheticRehearsal !== true || typeof confirm !== "function")
    throw Error("Synthetic adoption rehearsal disabled");
  if (!input || typeof input !== "object" || !["RAMS", "CPP"].includes(String((input as {type?: unknown}).type)))
    throw Error("Synthetic rehearsal supports RAMS and CPP only");

  const preview = await previewBudgetedSyntheticDocument(store, user, pid, input, idempotencyKey, settings, adapter);
  if (await confirm(structuredClone(preview)) !== true)
    return { adopted: false as const, reason: "Synthetic adoption declined; no draft saved" };

  return store.transaction(() => {
    // Never hold an open transaction during a mock call or confirmation.
    // Revalidate the current authenticated editor and exact prepared source
    // provenance together with the draft append under one SQLite write lock.
    requireMemory(store);
    if (store.db.prepare("SELECT role FROM users WHERE id=?").get(user.id)?.role !== user.role ||
        !["manager", "engineer", "supervisor"].includes(user.role))
      throw Error("Forbidden: authenticated document editor required");
    store.requireProject(user, pid, true);
    const records = store.snapshot(user).records.filter(r => r.pid === pid);
    const sources = preview.sourceStatements.map(s => {
      const current = records.find(r => r.id === s.recordId && r.kind === "intelligence.source");
      if (!current || records.filter(r => r.kind === current.kind && r.data.entityId === current.data.entityId).at(-1)?.id !== current.id ||
          createHash("sha256").update(JSON.stringify(current)).digest("hex") !== s.hash ||
          !documentSourceText(current).includes(s.excerpt))
        throw Error("Synthetic source changed before adoption; no draft saved");
      return { ...s, snapshot: current };
    });
    const receipt = preview.syntheticBudget;
    const journal = store.db.prepare(
      "SELECT author,data FROM records WHERE pid=? AND kind='internal.ai-budget' AND (id=? OR json_extract(data,'$.reservationId')=?) ORDER BY seq"
    ).all(pid, receipt.reservationId, receipt.reservationId);
    const reserved = JSON.parse(String(journal[0]?.data ?? "null"));
    const settled = JSON.parse(String(journal.at(-1)?.data ?? "null"));
    if (!reserved || reserved.status !== "reserved" || reserved.syntheticOnly !== true ||
        journal[0].author !== user.id || reserved.reserved !== receipt.simulatedMicroGbp ||
        settled?.status !== "settled" || settled.syntheticOnly !== true || settled.actual !== receipt.simulatedMicroGbp ||
        records.some(r => r.kind === "intelligence.draft" && r.data.syntheticReservationId === receipt.reservationId))
      throw Error("Synthetic settlement missing or already adopted; no draft saved");
    const doc = store.append(user, pid, "intelligence.draft", {
      entityId: randomUUID(), version: 1, replaces: null,
      type: preview.type, title: preview.title, sources,
      sourceStatements: sources.map(s => ({ text: s.excerpt, sourceId: s.recordId })),
      mockCitationIds: preview.citations.map(c => c.recordId),
      proposals: preview.proposals, limitations: preview.limitations,
      syntheticRehearsal: true, syntheticReservationId: receipt.reservationId,
      simulatedMicroGbp: receipt.simulatedMicroGbp,
      origin: "Synthetic mock rehearsal — not AI-generated; never for issue",
      factNotice: preview.factNotice,
    });
    return { adopted: true as const, document: doc };
  });
}
