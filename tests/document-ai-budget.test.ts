import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { Store } from "../server/store.ts";
import { reserveSyntheticBudget, transitionSyntheticBudget, type SyntheticBudgetSettings } from "../server/document-ai-budget.ts";
import { documentCommand, documentState } from "../server/documents.ts";
import { saveRecord } from "../server/index.ts";
import { verifyIntegrity } from "../server/integrity.ts";
import type { User } from "../src/model.ts";

const settings: SyntheticBudgetSettings = {
  syntheticOnly: true, maxRequestMicroGbp: 200, projectDailyMicroGbp: 200, projectMonthlyMicroGbp: 400,
  globalDailyMicroGbp: 300, globalMonthlyMicroGbp: 600,
};
const request = (n: number, reservedMicroGbp = 100) => ({
  idempotencyKey: "synthetic-request-" + n, requestFingerprint: createHash("sha256").update("synthetic " + n).digest("hex"),
  reservedMicroGbp,
});
function setup(path = ":memory:") {
  const s = new Store(path);
  const add = (name: string, role: User["role"]): User => ({id: s.addUser(name, "fictional-password", role), name, role, company: "JR Roofing"});
  const m = add("manager", "manager"), a = add("editor", "supervisor"), w = add("worker", "worker");
  const pid = s.project(m, { name: "Fictional" }).id, other = s.project(m, { name: "Other fictional" }).id;
  const grant = s.setProjectAccess(m, pid, { userId: a.id, permission: "edit", reason: "Synthetic"});
  const count = () => Number(s.db.prepare("SELECT COUNT(*) n FROM records WHERE kind='internal.ai-budget'").get()?.n);
  return { s,m,a,w,pid,other,grant,count };
}
test("disabled gate, invalid cost, role, scope and client generation fail closed", () => {
  const a = setup();
  try {
    assert.throws(() => reserveSyntheticBudget(a.s,a.m,a.pid,request(1),{...settings,syntheticOnly:false} as any), /disabled/);
    assert.throws(() => reserveSyntheticBudget(a.s,a.a,a.other,request(1),settings), /Forbidden/);
    assert.throws(() => reserveSyntheticBudget(a.s,a.w,a.pid,request(1),settings), /Forbidden/);
    assert.throws(() => reserveSyntheticBudget(a.s,{...a.w,role:"manager"},a.pid,request(1),settings), /Forbidden/);
    assert.throws(() => reserveSyntheticBudget(a.s,a.m,a.pid,request(1,1.5),settings), /amount/);
    assert.throws(() => reserveSyntheticBudget(a.s,a.m,a.pid,request(1),{...settings,globalMonthlyMicroGbp:NaN}), /amount/);
    assert.throws(() => documentCommand(a.s,a.m,a.pid,"generate",{}), /disabled/);
    assert.throws(() => saveRecord(a.s,a.m,a.pid,"internal.ai-budget",{}));
    assert.equal(a.count(),0);
  } finally { a.s.close(); }
});
test("durable idempotency, same-key conflict, private records and one synthetic dispatch", () => {
  const d = mkdtempSync(join(tmpdir(),"jr-budget-")), path=join(d,"db.sqlite");
  let a: ReturnType<typeof setup> | undefined;
  try {
    a=setup(path); const r=request(1);
    const first = reserveSyntheticBudget(a.s,a.a,a.pid,r,settings);
    assert.equal(first.created,true);
    assert.equal(reserveSyntheticBudget(a.s,a.a,a.pid,r,settings).created,false);
    assert.throws(()=>reserveSyntheticBudget(a!.s,a!.m,a!.other,r,settings), /conflict/);
    assert.throws(()=>reserveSyntheticBudget(a!.s,a!.a,a!.pid,{...r,reservedMicroGbp:99},settings), /conflict/);
    assert.ok(!a.s.snapshot(a.m).records.some(x=>x.kind==="internal.ai-budget"));
    assert.ok(!documentState(a.s,a.m,a.pid).sources.some(x=>x.kind==="internal.ai-budget"));
    const raw=a.s.db.prepare("SELECT data FROM records WHERE kind='internal.ai-budget'").get();
    assert.ok(!String(raw?.data).includes(r.idempotencyKey));
    assert.equal(transitionSyntheticBudget(a.s,a.a,a.pid,r.idempotencyKey,"submit",settings).dispatchMock,true);
    a.s.close();
    const s = new Store(path);
    try {
      assert.equal(reserveSyntheticBudget(s,a.a,a.pid,r,settings).reservationId,first.reservationId);
      assert.equal(transitionSyntheticBudget(s,a.a,a.pid,r.idempotencyKey,"submit",settings).dispatchMock,false);
      assert.throws(()=>transitionSyntheticBudget(s,a!.a,a!.pid,r.idempotencyKey,"release-undispatched",settings),/transition/);
      assert.equal(transitionSyntheticBudget(s,a.a,a.pid,r.idempotencyKey,"mark-uncertain",settings).status,"uncertain");
      assert.equal(transitionSyntheticBudget(s,a.a,a.pid,r.idempotencyKey,"submit",settings).dispatchMock,false);
      verifyIntegrity(s.db);
    } finally {s.close();}
  } finally { rmSync(d,{recursive:true,force:true}); }
});
test("project/global caps, unresolved holds, release only before submit and settlement idempotency", () => {
  const a=setup();
  try {
    reserveSyntheticBudget(a.s,a.a,a.pid,request(1,150),settings);
    assert.throws(()=>reserveSyntheticBudget(a.s,a.a,a.pid,request(2,100),settings),/limit/);
    reserveSyntheticBudget(a.s,a.m,a.other,request(3,150),settings);
    assert.throws(()=>reserveSyntheticBudget(a.s,a.m,a.other,request(4,1),settings),/limit/);
    assert.equal(transitionSyntheticBudget(a.s,a.m,a.other,request(3).idempotencyKey,"release-undispatched",settings).changed,true);
    assert.equal(transitionSyntheticBudget(a.s,a.m,a.other,request(3).idempotencyKey,"submit",settings).dispatchMock,false);
    transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"submit",settings);
    transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"mark-uncertain",settings);
    assert.throws(()=>reserveSyntheticBudget(a.s,a.a,a.pid,request(2,100),settings),/limit/);
    const done=transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"settle",settings,60);
    assert.equal(done.actualMicroGbp,60);
    assert.equal(transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"settle",settings,60).changed,false);
    assert.throws(()=>transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"settle",settings,61),/conflict/);
    reserveSyntheticBudget(a.s,a.a,a.pid,request(2,100),settings);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("uncertain usage remains held; overrun is recorded and freezes new reservations", () => {
  const a=setup();
  try {
    reserveSyntheticBudget(a.s,a.a,a.pid,request(1),settings);
    transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"submit",settings);
    transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"mark-uncertain",settings);
    assert.throws(()=>transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"release-undispatched",settings),/transition/);
    reserveSyntheticBudget(a.s,a.m,a.other,request(3),settings);
    const done=transitionSyntheticBudget(a.s,a.m,a.pid,request(1).idempotencyKey,"settle",settings,101);
    assert.equal(done.status,"overrun");
    assert.equal(done.actualMicroGbp,101);
    assert.throws(()=>reserveSyntheticBudget(a.s,a.m,a.other,request(2),settings),/overrun/);
    assert.throws(()=>transitionSyntheticBudget(a.s,a.m,a.other,request(3).idempotencyKey,"submit",settings),/overrun/);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("audit insert failure rolls back reservation atomically and allows safe retry", () => {
  const a=setup();
  try {
    a.s.db.exec("CREATE TRIGGER reject_budget_audit BEFORE INSERT ON audit WHEN NEW.action='internal.ai-budget' BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END");
    assert.throws(()=>reserveSyntheticBudget(a.s,a.a,a.pid,request(1),settings),/audit failure/);
    assert.equal(a.count(),0);
    a.s.db.exec("DROP TRIGGER reject_budget_audit");
    assert.equal(reserveSyntheticBudget(a.s,a.a,a.pid,request(1),settings).created,true);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); }
});
test("revocation prevents initiator dispatch; manager can reconcile without activating AI", () => {
  const a=setup();
  try {
    reserveSyntheticBudget(a.s,a.a,a.pid,request(1),settings);
    a.s.setProjectAccess(a.m,a.pid,{userId:a.a.id,permission:"read",previousId:a.grant.id,reason:"Revoke edit"});
    assert.throws(()=>transitionSyntheticBudget(a.s,a.a,a.pid,request(1).idempotencyKey,"submit",settings), /Forbidden/);
    assert.throws(()=>transitionSyntheticBudget(a.s,a.m,a.pid,request(1).idempotencyKey,"submit",settings), /initiating editor/);
    assert.equal(transitionSyntheticBudget(a.s,a.m,a.pid,request(1).idempotencyKey,"release-undispatched",settings).status,"released");
    assert.equal(documentState(a.s,a.m,a.pid).ai.enabled,false);
  } finally { a.s.close(); }
});
function competingWorker(path: string, user: User, pid: string, r: ReturnType<typeof request>, gate: SharedArrayBuffer) {
  return new Promise<{created?: boolean; error?: string}>((resolve,reject)=>{
    const worker=new Worker(`
const {workerData,parentPort}=require('node:worker_threads');
(async()=>{
const {Store}=await import(workerData.storeUrl);
const {reserveSyntheticBudget}=await import(workerData.ledgerUrl);
const s=new Store(workerData.path), lock=new Int32Array(workerData.gate);
Atomics.add(lock,0,1); Atomics.notify(lock,0);
while(Atomics.load(lock,0)<2) Atomics.wait(lock,0,1,10000);
try{parentPort.postMessage(reserveSyntheticBudget(s,workerData.user,workerData.pid,workerData.r,workerData.settings));}
catch(e){parentPort.postMessage({error:e.message})} finally{s.close()}
})().catch(e=>{throw e});
`,{eval:true,workerData:{path,user,pid,r,settings,gate,storeUrl:new URL("../server/store.ts",import.meta.url).href,ledgerUrl:new URL("../server/document-ai-budget.ts",import.meta.url).href}});
    worker.once("message",resolve);
    worker.once("error",reject);
    worker.once("exit",code=>{if(code)reject(Error("Worker exited "+code))});
  });
}
test("two separate SQLite connections race on the same key and on capacity", async () => {
  const d=mkdtempSync(join(tmpdir(),"jr-budget-race-")), path=join(d,"db.sqlite");
  const a=setup(path);
  try {
    const gate=new SharedArrayBuffer(4);
    const same=await Promise.all([competingWorker(path,a.a,a.pid,request(1,150),gate),competingWorker(path,a.a,a.pid,request(1,150),gate)]);
    assert.equal(same.filter(r=>r.created===true).length,1);
    assert.equal(same.filter(r=>r.created===false).length,1);
    const gate2=new SharedArrayBuffer(4);
    const different=await Promise.all([competingWorker(path,a.a,a.pid,request(2,40),gate2),competingWorker(path,a.a,a.pid,request(3,40),gate2)]);
    assert.equal(different.filter(r=>r.created===true).length,1);
    assert.equal(different.filter(r=>r.error?.includes("limit")).length,1);
    assert.equal(a.count(),2);
    verifyIntegrity(a.s.db);
  } finally { a.s.close(); rmSync(d,{recursive:true,force:true}); }
});
