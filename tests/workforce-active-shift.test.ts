import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Store } from "../server/store.ts";
import { workforceCommand, workforceState } from "../server/workforce.ts";
import type { User } from "../src/model.ts";

test("online cross-project check-in guard preserves QR, replay, offline evidence and closure", () => {
  const store = new Store(":memory:"), key = randomBytes(32);
  try {
    function user(role: User["role"], name: string): User {
      return { id: store.addUser(name, "fictional-password", role), name, company:"Fictional", role };
    }
    const manager = user("manager", "manager"), worker = user("worker", "worker");
    const supervisorA = user("supervisor", "supervisor-a"), supervisorB = user("supervisor", "supervisor-b");
    const projectA = store.project(manager, { name:"Synthetic site Alpha" }).id;
    const projectB = store.project(manager, { name:"Synthetic site Beta" }).id;
    const command = (pid:string, u:User, action:string, data:any) => workforceCommand(store,u,pid,action,data,key) as any;
    for (const [pid, supervisor] of [[projectA,supervisorA], [projectB,supervisorB]] as const) {
      command(pid,manager,"config",{ latitude:51,longitude:0,radiusMetres:100,supervisors:[supervisor.id],syntheticOnly:true });
      command(pid,manager,"allocation",{ workerId:worker.id,active:true,shift:"Day",rate:20 });
    }
    const token = (pid:string, supervisor:User, event:string) => command(pid,supervisor,"challenge",{ workerId:worker.id,event }).token;
    const online = (event:string, requestId:string, challenge:string) => {
      const now = new Date().toISOString();
      return { event,requestId,token:challenge,offline:false,capturedAt:now,
        fix:{ latitude:51,longitude:0,accuracyMetres:10,capturedAt:now } };
    };
    const day = new Date(Date.now()-86400000).toISOString().slice(0,10);
    const stamp = (hour:string) => `${day}T${hour}:00:00.000Z`;
    const accept = (pid:string, reviewer:User, eventId:string, hour:string) =>
      command(pid,reviewer,"review",{ eventId,decision:"accepted",reason:"Synthetic independent review",correctedAt:stamp(hour) });
    const countQr = () => store.db.prepare("SELECT count(*) AS n FROM workforce_qr_redemptions").get()?.n;
    const countEvents = (pid:string) => workforceState(store,manager,pid).records.filter(r=>r.kind==="workforce.event").length;

    const first = online("in","first-a",token(projectA,supervisorA,"in"));
    const firstEvent = command(projectA,worker,"event",first);
    const secondChallenge = token(projectB,supervisorB,"in");
    const expectBlocked = (pid:string, submission:any, hiddenPid:string, hiddenName:string) =>
      assert.throws(()=>command(pid,worker,"event",submission),(error:any)=>{
        assert.match(error.message,/earlier attendance sequence is still open/);
        assert.ok(!error.message.includes(hiddenPid));
        assert.ok(!error.message.includes(hiddenName));
        return true;
      });
    expectBlocked(projectB,online("in","second-b",secondChallenge),projectA,"Synthetic site Alpha");
    assert.equal(countEvents(projectB),0);
    assert.equal(countQr(),1);

    // Offline capture is not discarded, even if two raw sequences are open.
    // Existing online requests are idempotent even after that conflict appears.
    const offlineIn = command(projectB,worker,"event",{
      event:"in",requestId:"offline-b-in",offline:true,capturedAt:stamp("10")
    });
    assert.equal(offlineIn.data.status,"pending");
    assert.equal(offlineIn.data.qrVerified,false);
    assert.equal(command(projectA,worker,"event",first).id,firstEvent.id);
    assert.equal(countEvents(projectA),1);
    assert.equal(countQr(),1);

    // Closing the earlier shift is allowed while another project is open.
    const firstOut = command(projectA,worker,"event",online("out","first-a-out",token(projectA,supervisorA,"out")));
    const nextA = token(projectA,supervisorA,"in");
    expectBlocked(projectA,online("in","second-a",nextA),projectB,"Synthetic site Beta");
    const offlineOut = command(projectB,worker,"event",{
      event:"out",requestId:"offline-b-out",offline:true,capturedAt:stamp("11")
    });
    accept(projectA,supervisorA,firstEvent.id,"08");accept(projectA,supervisorA,firstOut.id,"12");
    accept(projectB,supervisorB,offlineIn.id,"10");accept(projectB,supervisorB,offlineOut.id,"11");
    assert.equal(workforceState(store,manager,projectA).report[0].verifiedHours,0);
    assert.equal(workforceState(store,manager,projectB).report[0].verifiedHours,0);
    assert.equal(countEvents(projectA),2);
    assert.equal(countEvents(projectB),2);
    assert.equal(countQr(),2);

    // The QR rejected by the guard can be used after both raw sequences close.
    const secondEvent = command(projectB,worker,"event",online("in","second-b",secondChallenge));
    assert.equal(secondEvent.data.qrVerified,true);
    expectBlocked(projectA,online("in","second-a",nextA),projectB,"Synthetic site Beta");
    const secondOut = command(projectB,worker,"event",online("out","second-b-out",token(projectB,supervisorB,"out")));
    for (const eventId of [secondEvent.id,secondOut.id]) command(projectB,supervisorB,"review",{
      eventId,decision:"rejected",reason:"Synthetic historical sequence rejected"
    });
    // A closed raw sequence clears the guard regardless of review rejection;
    // review statuses cannot create a hidden permanent historical lockout.
    const thirdEvent = command(projectA,worker,"event",online("in","second-a",nextA));
    assert.equal(thirdEvent.data.qrVerified,true);
    assert.equal(countQr(),5);
    assert.equal(countEvents(projectA),3);
    assert.equal(countEvents(projectB),4);
  } finally {
    store.close();
  }
});

test("raw break states and rejected open checks are guarded only for the affected worker", () => {
  const store = new Store(":memory:"), key = randomBytes(32);
  try {
    function user(role: User["role"], name: string): User {
      return { id: store.addUser(name,"fictional-password",role),name,company:"Fictional",role };
    }
    const manager=user("manager","manager"), supervisor=user("supervisor","supervisor");
    const worker=user("worker","worker"), otherWorker=user("worker","other-worker");
    const a=store.project(manager,{name:"Synthetic A"}).id,b=store.project(manager,{name:"Synthetic B"}).id;
    const command=(pid:string,u:User,action:string,data:any)=>workforceCommand(store,u,pid,action,data,key) as any;
    for (const pid of [a,b]) {
      command(pid,manager,"config",{latitude:51,longitude:0,radiusMetres:100,supervisors:[supervisor.id],syntheticOnly:true});
      for (const w of [worker,otherWorker]) command(pid,manager,"allocation",{workerId:w.id,active:true,shift:"Day",rate:20});
    }
    let seq=0;
    function submit(pid:string,w:User,event:string) {
      const now=new Date().toISOString(),challenge=command(pid,supervisor,"challenge",{workerId:w.id,event}).token;
      return command(pid,w,"event",{event,offline:false,requestId:"event-"+(++seq),token:challenge,capturedAt:now,
        fix:{latitude:51,longitude:0,accuracyMetres:10,capturedAt:now}});
    }
    const checkIn=submit(a,worker,"in");
    command(a,supervisor,"review",{eventId:checkIn.id,decision:"rejected",reason:"Independent synthetic review"});
    assert.throws(()=>submit(b,worker,"in"),/earlier attendance sequence is still open/);
    assert.ok(submit(b,otherWorker,"in").id); // no lockout of a different worker
    assert.ok(submit(a,worker,"break-start").id);
    assert.throws(()=>submit(b,worker,"in"),/earlier attendance sequence is still open/);
    assert.ok(submit(a,worker,"break-end").id);
    assert.throws(()=>submit(b,worker,"in"),/earlier attendance sequence is still open/);
    assert.ok(submit(a,worker,"out").id);
    assert.ok(submit(b,worker,"in").id); // closure releases raw-sequence guard
  } finally {
    store.close();
  }
});
