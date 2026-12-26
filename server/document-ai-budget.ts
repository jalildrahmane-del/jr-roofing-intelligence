/**
 * Offline synthetic provider budget/idempotency readiness only.
 * No provider, HTTP route, credential access, scheduled job or real-data activation.
 * Monetary limits/amounts represent fictional integer micro-GBP (1 GBP = 1,000,000),
 * never provider invoices or actual spend. Settings and request bounds must come
 * from trusted server code, not a client; live pricing/token estimates are not implemented.
 */
import { createHash } from "node:crypto";
import type { User, RecordItem } from "../src/model.ts";
import type { Store } from "./store.ts";

const KIND = "internal.ai-budget";
const LIMIT = 1_000_000_000_000;
export type SyntheticBudgetSettings = {
  syntheticOnly: true;
  maxRequestMicroGbp: number;
  projectDailyMicroGbp: number;
  projectMonthlyMicroGbp: number;
  globalDailyMicroGbp: number;
  globalMonthlyMicroGbp: number;
};
type Request = {
  idempotencyKey: string;
  requestFingerprint: string; // hash of server-canonical request, never raw content
  reservedMicroGbp: number;
};
type Status = "reserved" | "submitted" | "uncertain" | "released" | "settled" | "overrun";
type Entry = {
  requestHash: string; fingerprint: string; reservationId: string; author: string;
  pid: string; budgetDate: string; reserved: number; status: Status; lastId: string;
  actual?: number;
};

function amount(value: unknown, allowZero = false): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value > LIMIT || value < (allowZero ? 0 : 1))
    throw Error("Invalid synthetic budget amount");
  return value;
}
function requireEnabled(settings: { syntheticOnly?: boolean }) {
  if (settings?.syntheticOnly !== true) throw Error("Synthetic budget ledger disabled");
}
function authorised(store: Store, user: User, pid: string) {
  if (!["manager", "engineer", "supervisor"].includes(user.role)) throw Error("Forbidden: document editor required");
  const actual = store.db.prepare("SELECT role FROM users WHERE id=?").get(user.id);
  if (actual?.role !== user.role) throw Error("Forbidden: authenticated editor required");
  store.requireProject(user, pid, true);
}
function keyHash(key: unknown) {
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(key))
    throw Error("Invalid synthetic idempotency key");
  return createHash("sha256").update(key).digest("hex");
}
function hashValid(value: unknown): value is string { return typeof value === "string" && /^[a-f0-9]{64}$/.test(value); }
function limits(settings: SyntheticBudgetSettings) {
  for (const value of [settings.maxRequestMicroGbp, settings.projectDailyMicroGbp, settings.projectMonthlyMicroGbp,
    settings.globalDailyMicroGbp, settings.globalMonthlyMicroGbp]) amount(value);
}
const validTransition = (from: Status, to: Status) =>
  (from === "reserved" && (to === "submitted" || to === "released")) ||
  (from === "submitted" && (to === "uncertain" || to === "settled" || to === "overrun")) ||
  (from === "uncertain" && (to === "settled" || to === "overrun"));

/** Replay append-only, hash-audited journal. Unknown/malformed rows fail closed. */
function ledger(store: Store) {
  const entries = new Map<string, Entry>();
  const rows = store.db.prepare("SELECT id,pid,author,data,created_at FROM records WHERE kind=? ORDER BY seq").all(KIND);
  for (const row of rows) {
    const d = JSON.parse(String(row.data));
    if (!hashValid(d.requestHash) || d.syntheticOnly !== true) throw Error("Invalid synthetic budget record");
    const current = entries.get(d.requestHash);
    if (d.status === "reserved") {
      if (current || !hashValid(d.fingerprint) || typeof d.budgetDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.budgetDate))
        throw Error("Invalid synthetic reservation");
      entries.set(d.requestHash, {
        requestHash: d.requestHash, fingerprint: d.fingerprint, reservationId: String(row.id), author: String(row.author),
        pid: String(row.pid), budgetDate: d.budgetDate, reserved: amount(d.reserved), status: "reserved", lastId: String(row.id),
      });
      continue;
    }
    if (!current || current.pid !== row.pid || d.reservationId !== current.reservationId || d.previousId !== current.lastId ||
        !validTransition(current.status, d.status)) throw Error("Invalid synthetic budget transition");
    if (d.status === "settled" || d.status === "overrun") {
      current.actual = amount(d.actual, true);
      if ((current.actual > current.reserved) !== (d.status === "overrun")) throw Error("Invalid synthetic budget settlement");
    }
    current.status = d.status;
    current.lastId = String(row.id);
  }
  return entries;
}
function visible(entry: Entry) {
  return { reservationId: entry.reservationId, status: entry.status, reservedMicroGbp: entry.reserved,
    actualMicroGbp: entry.actual, syntheticOnly: true as const };
}
function activeCost(entry: Entry) {
  if (entry.status === "released") return 0;
  return entry.actual ?? entry.reserved;
}
function checkCaps(entries: Iterable<Entry>, pid: string, date: string, requested: number, settings: SyntheticBudgetSettings) {
  let projectDaily = 0n, projectMonthly = 0n, globalDaily = 0n, globalMonthly = 0n;
  for (const e of entries) {
    if (e.status === "overrun") throw Error("Synthetic budget blocked by a recorded overrun; reconciliation required");
    // Unresolved holds are charged conservatively against all current windows,
    // even after midnight/month rollover. Settled usage belongs to reservation date.
    const held = ["reserved", "submitted", "uncertain"].includes(e.status);
    const daily = held || e.budgetDate === date, monthly = held || e.budgetDate.slice(0, 7) === date.slice(0, 7);
    const cost = BigInt(activeCost(e));
    if (daily) { globalDaily += cost; if (e.pid === pid) projectDaily += cost; }
    if (monthly) { globalMonthly += cost; if (e.pid === pid) projectMonthly += cost; }
  }
  const r = BigInt(requested);
  if (requested > settings.maxRequestMicroGbp ||
      projectDaily + r > BigInt(settings.projectDailyMicroGbp) ||
      projectMonthly + r > BigInt(settings.projectMonthlyMicroGbp) ||
      globalDaily + r > BigInt(settings.globalDailyMicroGbp) ||
      globalMonthly + r > BigInt(settings.globalMonthlyMicroGbp))
    throw Error("Synthetic budget limit exceeded");
}

/** Reserve before dispatch. Matching duplicate keys never reserve twice. */
export function reserveSyntheticBudget(store: Store, user: User, pid: string, request: Request, settings: SyntheticBudgetSettings) {
  requireEnabled(settings); limits(settings);
  const requestHash = keyHash(request.idempotencyKey);
  if (!hashValid(request.requestFingerprint)) throw Error("Invalid request fingerprint");
  const reserved = amount(request.reservedMicroGbp);
  return store.transaction(() => {
    authorised(store, user, pid);
    const entries = ledger(store), prior = entries.get(requestHash);
    if (prior) {
      if (prior.pid !== pid || prior.author !== user.id || prior.fingerprint !== request.requestFingerprint || prior.reserved !== reserved)
        throw Error("Synthetic idempotency conflict");
      return { ...visible(prior), created: false as const };
    }
    const budgetDate = new Date().toISOString().slice(0, 10);
    checkCaps(entries.values(), pid, budgetDate, reserved, settings);
    const rec = store.append(user, pid, KIND, {
      syntheticOnly: true, status: "reserved", requestHash, fingerprint: request.requestFingerprint, reserved, budgetDate,
    });
    return { reservationId: rec.id, status: "reserved" as const, reservedMicroGbp: reserved, syntheticOnly: true as const, created: true as const };
  });
}

/** Mark dispatch in a transaction BEFORE any hypothetical call. Only the winning
 * transition returns dispatchMock=true. A crash leaves an unresolved hold, never a retry. */
export function transitionSyntheticBudget(
  store: Store, user: User, pid: string, rawKey: string,
  action: "submit" | "mark-uncertain" | "release-undispatched" | "settle",
  settings: { syntheticOnly?: boolean }, actualMicroGbp?: number,
) {
  requireEnabled(settings);
  const requestHash = keyHash(rawKey);
  return store.transaction(() => {
    authorised(store, user, pid);
    const entries = ledger(store), e = entries.get(requestHash);
    if (!e || e.pid !== pid || (e.author !== user.id && user.role !== "manager"))
      throw Error("Synthetic reservation not available");
    if (action === "submit" && e.author !== user.id) throw Error("Forbidden: only the initiating editor may submit");
    if (action === "submit" && e.status === "reserved" && [...entries.values()].some(entry => entry.status === "overrun"))
      throw Error("Synthetic budget blocked by a recorded overrun; reconciliation required");
    const actual = action === "settle" ? amount(actualMicroGbp, true) : undefined;
    if (action !== "settle" && actualMicroGbp !== undefined) throw Error("Unexpected synthetic amount");
    const target: Status = action === "submit" ? "submitted" : action === "mark-uncertain" ? "uncertain" :
      action === "release-undispatched" ? "released" : action === "settle" ? (actual! > e.reserved ? "overrun" : "settled") :
      (() => { throw Error("Invalid synthetic budget action"); })();
    if (e.status === target) {
      if (actual !== e.actual) throw Error("Synthetic settlement conflict");
      return { ...visible(e), changed: false, dispatchMock: false };
    }
    // Retried submit after a subsequent state change must never authorize another call.
    if (action === "submit" && e.status !== "reserved")
      return { ...visible(e), changed: false, dispatchMock: false };
    if (!validTransition(e.status, target)) throw Error("Invalid synthetic budget transition");
    const rec: RecordItem = store.append(user, pid, KIND, {
      syntheticOnly: true, status: target, requestHash, reservationId: e.reservationId, previousId: e.lastId,
      ...(actual === undefined ? {} : { actual }),
    });
    const next: Entry = { ...e, status: target, actual, lastId: rec.id };
    return { ...visible(next), changed: true, dispatchMock: action === "submit" };
  });
}
