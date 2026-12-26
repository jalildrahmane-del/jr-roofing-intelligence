import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Store } from "../server/store.ts";
import {
  workforceCommand,
  workforceState,
  attendanceReport,
} from "../server/workforce.ts";
import { createApp } from "../server/index.ts";
import type { User, RecordItem } from "../src/model.ts";
import { attendanceCsv } from "../src/workforce-csv.ts";
function setup() {
  const store = new Store(":memory:"),
    key = randomBytes(32);
  const users = ["manager", "supervisor", "worker", "viewer"].map((role) => ({
    id: store.addUser(role, "fictional-password", role as any),
    name: role,
    company: "Fictional",
    role,
  })) as User[];
  const [manager, supervisor, worker, viewer] = users;
  const pid = store.project(manager, { name: "Fictional" }).id;
  const cmd = (u: User, a: string, d: any) =>
    workforceCommand(store, u, pid, a, d, key) as any;
  cmd(manager, "config", {
    latitude: 51,
    longitude: 0,
    radiusMetres: 100,
    supervisors: [supervisor.id],
    syntheticOnly: true,
  });
  cmd(manager, "allocation", {
    workerId: worker.id,
    active: true,
    shift: "Day",
    rate: 20,
  });
  return { store, key, manager, supervisor, worker, viewer, pid, cmd };
}
test("attendance lifecycle: bound QR, independent review, privacy, replay and allocation revocation", () => {
  const { store, manager, supervisor, worker, viewer, pid, cmd } = setup();
  try {
    assert.throws(() => workforceState(store, viewer, pid), /Forbidden/);
    const token = cmd(supervisor, "challenge", {
      workerId: worker.id,
      event: "in",
    }).token;
    const now = new Date().toISOString(),
      d = {
        event: "in",
        token,
        fix: {
          latitude: 51,
          longitude: 0,
          accuracyMetres: 10,
          capturedAt: now,
        },
        capturedAt: now,
        offline: false,
        requestId: "request-1",
      };
    assert.throws(() => cmd(supervisor, "event", d), /workers submit/);
    const e = cmd(worker, "event", d);
    assert.equal(e.data.status, "pending");
    assert.equal(cmd(worker, "event", d).id, e.id);
    assert.throws(
      () =>
        cmd(worker, "review", {
          eventId: e.id,
          decision: "accepted",
          reason: "self",
        }),
      /Forbidden/,
    );
    cmd(supervisor, "review", {
      eventId: e.id,
      decision: "accepted",
      reason: "Observed arrival",
    });
    assert.throws(
      () =>
        cmd(worker, "event", { ...d, event: "out", requestId: "request-2" }),
      /QR/,
    );
    assert.equal(workforceState(store, worker, pid).report[0].verifiedHours, 0);
    const out = cmd(worker, "event", {
      ...d,
      event: "out",
      offline: true,
      requestId: "request-3",
    });
    assert.throws(
      () =>
        cmd(supervisor, "review", {
          eventId: out.id,
          decision: "accepted",
          reason: "Observed",
        }),
      /timestamp/,
    );
    cmd(supervisor, "review", {
      eventId: out.id,
      decision: "accepted",
      reason: "Observed exit",
      correctedAt: new Date().toISOString(),
    });
    assert.equal(
      store
        .snapshot(viewer)
        .records.some((r) => r.kind.startsWith("workforce.")),
      false,
    );
    cmd(manager, "allocation", {
      workerId: worker.id,
      active: false,
      shift: "Removed",
      rate: 20,
    });
    assert.throws(() => workforceState(store, worker, pid), /Forbidden/);
    assert.equal(store.snapshot(worker).projects.length, 0);
  } finally {
    store.close();
  }
});
test("outside, uncertain and denied GPS stay pending; failed validation does not consume QR", () => {
  const { store, supervisor, worker, cmd } = setup();
  try {
    const issueQr = (event: string) => cmd(supervisor, "challenge", { workerId: worker.id, event }).token;
    const now = new Date().toISOString();
    const d = {
      event: "in",
      token: issueQr("in"),
      fix: { latitude: 52, longitude: 0, accuracyMetres: 10, capturedAt: now },
      capturedAt: now,
      offline: false,
      requestId: "a",
    };
    assert.throws(() => cmd(worker, "event", { ...d, locationFailure: "permission-denied" }), /either a GPS fix/);
    assert.throws(() => cmd(worker, "event", { ...d, fix: null, locationFailure: "invented" }), /valid location failure/);
    assert.equal(
      store.db.prepare("SELECT count(*) n FROM workforce_qr_redemptions").get()
        ?.n,
      0,
    );
    const outside = cmd(worker, "event", d);
    assert.equal(outside.data.gps.status, "outside");
    assert.equal(outside.data.status, "pending");
    const uncertain = cmd(worker, "event", {
      ...d,
      event: "break-start",
      token: issueQr("break-start"),
      requestId: "b",
      fix: { ...d.fix, latitude: 51, accuracyMetres: 110 },
    });
    assert.equal(uncertain.data.gps.status, "uncertain");
    assert.equal(uncertain.data.status, "pending");
    const deniedData = { ...d, event: "break-end", requestId: "c", fix: null, locationFailure: "permission-denied" };
    assert.throws(() => cmd(worker, "event", deniedData), /QR/);
    const denied = cmd(worker, "event", { ...deniedData, token: issueQr("break-end") });
    assert.equal(denied.data.gps.status, "unavailable");
    assert.match(denied.data.gps.reason, /permission denied/);
    assert.equal(denied.data.fix, null);
    assert.equal(denied.data.qrVerified, true);
    assert.equal(denied.data.status, "pending");
    assert.equal(workforceState(store, worker, denied.pid).report[0].verifiedHours, 0);
    for (const evidence of [outside, uncertain, denied]) {
      assert.throws(() => cmd(supervisor, "review", {
        eventId:evidence.id, decision:"accepted", reason:"Synthetic corroboration",
      }), /GPS exception acceptance requires an independently verified timestamp/);
      assert.throws(() => cmd(worker, "review", {
        eventId:evidence.id, decision:"accepted", reason:"Synthetic self-approval", correctedAt:now,
      }), /Forbidden/);
    }
    cmd(supervisor,"review",{eventId:outside.id,decision:"accepted",reason:"Synthetic corroboration",correctedAt:now});
    assert.equal(workforceState(store,worker,denied.pid).report[0].verifiedHours,0);
  } finally {
    store.close();
  }
});
test("cross-project overlaps withhold only conflicting reviewed shifts until correction", () => {
  const { store, key, manager, supervisor, worker, pid, cmd } = setup();
  try {
    const otherPid = store.project(manager, { name: "Separate synthetic project" }).id;
    const otherSupervisor = {
      ...supervisor,
      name: "other-supervisor",
      id: store.addUser("other-supervisor", "fictional-password", "supervisor"),
    };
    const otherCmd = (u: User, action: string, data: unknown) => workforceCommand(store, u, otherPid, action, data, key);
    otherCmd(manager, "config", {
      latitude: 51,
      longitude: 0,
      radiusMetres: 100,
      supervisors: [otherSupervisor.id],
      syntheticOnly: true,
    });
    otherCmd(manager, "allocation", { workerId: worker.id, active: true, shift: "Day", rate: 20 });

    const workDate = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const stamp = (hour: string) => `${workDate}T${hour}:00:00.000Z`;
    function recordShift(send: typeof cmd, reviewer: User, start: string, end: string, unpaidBreak?: [string, string]) {
      const events: Array<[string,string]> = [["in",start]];
      if (unpaidBreak) events.push(["break-start",unpaidBreak[0]],["break-end",unpaidBreak[1]]);
      events.push(["out",end]);
      return events.map(([event, hour]) => {
        const capturedAt = stamp(hour);
        const record = send(worker, "event", { event, offline: true, capturedAt, requestId: `${event}-${capturedAt}` });
        send(reviewer, "review", { eventId: record.id, decision: "accepted", reason: "Synthetic record verified", correctedAt: capturedAt });
        return record.id as string;
      });
    }
    const firstShift = recordShift(cmd, supervisor, "09", "13", ["12","13"]);
    const adjacentShift = recordShift(cmd, supervisor, "16", "18");
    const plan = cmd(supervisor, "shift", { workerId: worker.id, start: stamp("09"), end: stamp("13"), breakMinutes: 60, reason: "Synthetic plan" });
    const candidate = workforceState(store, supervisor, pid).comparison.rows[0];
    const matchRequest = { planRevisionId: plan.id, inputFingerprint: candidate.inputFingerprint, decision: "confirmed", attest: true, reason: "Synthetic confirmation" };
    cmd(supervisor, "match", matchRequest);
    assert.equal(workforceState(store, supervisor, pid).comparison.rows[0].matchStatus, "Confirmed");
    // Other-project activity with no verified gross overlap cannot invalidate
    // the approved shift or expose a changed fingerprint to its supervisor.
    const unrelatedShift = recordShift(otherCmd, otherSupervisor, "06", "08");
    const afterUnrelated = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.equal(afterUnrelated.matchStatus, "Confirmed");
    assert.equal(afterUnrelated.inputFingerprint, candidate.inputFingerprint);
    // Even a gross-interval overlap confined to an unpaid break is quarantined.
    const overlappingShift = recordShift(otherCmd, otherSupervisor, "12", "16");

    const scoped = workforceState(store, supervisor, pid);
    assert.equal(scoped.report[0].verifiedHours, 2);
    assert.equal(scoped.report[0].amount, 40);
    assert.deepEqual(scoped.report[0].shifts[0].eventIds, adjacentShift);
    assert.match(scoped.report[0].exceptions[0], /overlapping attendance on another project/);
    assert.match(attendanceCsv(scoped.report), /T16:00:00/);
    assert.doesNotMatch(attendanceCsv(scoped.report), /T09:00:00/);
    assert.equal(scoped.comparison.rows[0].matchStatus, "Stale — recheck required");
    assert.throws(() => cmd(supervisor, "match", matchRequest), /current unique verified overlap/);
    assert.ok(scoped.records.some(record => record.id === firstShift[0]));
    assert.ok(!JSON.stringify(scoped).includes(otherPid));
    assert.ok(!JSON.stringify(scoped).includes(overlappingShift[0]));
    assert.throws(() => workforceState(store, supervisor, otherPid), /Forbidden/);
    assert.equal(workforceState(store, otherSupervisor, otherPid).report[0].verifiedHours, 2);
    assert.equal(workforceState(store, otherSupervisor, otherPid).report[0].amount, 40);

    const reconciliation = cmd(manager, "reconcile", { workerId: worker.id, claimedAmount: 120, note: "Synthetic claim" });
    assert.equal(reconciliation.data.report.verifiedHours, 2);
    assert.equal(reconciliation.data.variance, 80);

    otherCmd(otherSupervisor, "review", {
      eventId: overlappingShift[0],
      decision: "accepted",
      reason: "Confirmed handoff at the first project's checkout time",
      correctedAt: stamp("13"),
    });
    assert.equal(workforceState(store, supervisor, pid).report[0].verifiedHours, 5);
    assert.equal(workforceState(store, otherSupervisor, otherPid).report[0].verifiedHours, 5);
    assert.deepEqual(workforceState(store, supervisor, pid).report[0].exceptions, []);
    // The original local shift and its review IDs have not changed. The
    // intervening cross-project evidence must nevertheless invalidate the
    // previously confirmed match permanently until a fresh attestation.
    const recovered = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.equal(recovered.matchStatus, "Stale — recheck required");
    assert.notEqual(recovered.inputFingerprint, candidate.inputFingerprint);
    assert.throws(() => cmd(supervisor, "match", matchRequest), /Plan or attendance changed/);
    assert.equal(workforceState(store, supervisor, pid).comparison.totals.confirmedVerifiedHours, 0);
    assert.ok(recovered.latestMatch);
    cmd(supervisor, "match", {
      ...matchRequest, inputFingerprint: recovered.inputFingerprint,
      previousMatchId: recovered.latestMatch.id,
      reason:"Fresh review after corrected overlap",
    });
    assert.equal(workforceState(store, supervisor, pid).comparison.rows[0].matchStatus, "Confirmed");
    // A subsequent unrelated verified shift and unrelated re-review must not
    // invalidate that fresh confirmation, either.
    recordShift(otherCmd, otherSupervisor, "18", "20");
    otherCmd(otherSupervisor, "review", {
      eventId: unrelatedShift[1], decision: "accepted",
      reason: "Independent corroboration of unrelated early shift", correctedAt: stamp("08"),
    });
    const afterLater = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.equal(afterLater.matchStatus, "Confirmed");
    assert.equal(afterLater.inputFingerprint, recovered.inputFingerprint);
    // A genuinely conflicting correction must invalidate the confirmation even
    // when the original evidence is subsequently restored to its old time.
    otherCmd(otherSupervisor, "review", {
      eventId: overlappingShift[0], decision: "accepted",
      reason: "Conflict found during correction", correctedAt: stamp("12"),
    });
    assert.equal(workforceState(store, supervisor, pid).comparison.rows[0].matchStatus, "Stale — recheck required");
    otherCmd(otherSupervisor, "review", {
      eventId: overlappingShift[0], decision: "accepted",
      reason: "Conflict corrected independently", correctedAt: stamp("13"),
    });
    const resolvedAgain = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.equal(resolvedAgain.matchStatus, "Stale — recheck required");
    assert.notEqual(resolvedAgain.inputFingerprint, recovered.inputFingerprint);
    assert.ok(!JSON.stringify(workforceState(store, supervisor, pid)).includes(otherPid));

    // A correction on an earlier event can make a later conflicting shift
    // invalid under the chronology rules without changing the later shift's
    // own review IDs. Re-entering and leaving that historical state must
    // still invalidate any confirmation recorded in-between.
    otherCmd(otherSupervisor, "review", {
      eventId: overlappingShift[0], decision: "accepted",
      reason: "Overlapping interval restored by audit", correctedAt: stamp("12"),
    });
    const earlierCorrection = (hour: string) => otherCmd(otherSupervisor, "review", {
      eventId: unrelatedShift[0], decision: "accepted",
      reason: "Independent chronology correction", correctedAt: stamp(hour),
    });
    earlierCorrection("14");
    const chronologyRecovered = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.ok(chronologyRecovered.actual);
    assert.ok(chronologyRecovered.latestMatch, "Previous match must exist before re-confirmation");
    cmd(supervisor, "match", {
      ...matchRequest, inputFingerprint: chronologyRecovered.inputFingerprint,
      previousMatchId: chronologyRecovered.latestMatch.id,
      reason: "Fresh synthetic confirmation after chronology correction",
    });
    assert.equal(workforceState(store, supervisor, pid).comparison.rows[0].matchStatus, "Confirmed");
    earlierCorrection("06");
    assert.equal(workforceState(store, supervisor, pid).comparison.rows[0].actual, null);
    earlierCorrection("14");
    const chronologyResolvedAgain = workforceState(store, supervisor, pid).comparison.rows[0];
    assert.ok(chronologyResolvedAgain.actual);
    assert.equal(chronologyResolvedAgain.matchStatus, "Stale — recheck required");
    assert.notEqual(chronologyResolvedAgain.inputFingerprint, chronologyRecovered.inputFingerprint);

    const history = workforceState(store, manager, otherPid).records;
    assert.equal(history.filter(record => record.kind === "workforce.review" && record.data.eventId === overlappingShift[0]).length, 5);
    assert.equal(workforceState(store, manager, pid).records.find(record => record.id === reconciliation.id)?.data.report.verifiedHours, 2);
  } finally {
    store.close();
  }
});

test("reconciliation deducts breaks and excludes incomplete or rejected sequences", () => {
  const records: RecordItem[] = [];
  for (const [i, event] of [
    "in",
    "break-start",
    "break-end",
    "out",
  ].entries()) {
    const e = {
      id: "e" + i,
      pid: "p",
      author: "worker",
      kind: "workforce.event",
      createdAt: `2026-10-19T${["08", "12", "13", "17"][i]}:00:00Z`,
      data: { workerId: "w", event },
    };
    records.push(e, {
      ...e,
      id: "r" + i,
      author: "supervisor",
      kind: "workforce.review",
      data: { workerId: "w", eventId: e.id, decision: "accepted" },
    });
  }
  assert.equal(attendanceReport(records)[0].verifiedHours, 8);
  records.pop();
  assert.equal(attendanceReport(records)[0].verifiedHours, 0);
});
test("progress records reject impossible work dates before weekly reporting", () => {
  const { store, worker, pid, cmd } = setup();
  try {
    const progress = {
      quantity: 12, unit: "m²", description: "Synthetic roof progress",
      evidence: "SYNTHETIC-TEST",
    };
    for (const day of ["2026-02-29", "2026-02-30", "2026-04-31", "2026-13-01"]) {
      assert.throws(() => cmd(worker, "progress", { ...progress, day }), /Invalid work date/);
    }
    const before = workforceState(store, worker, pid);
    assert.equal(before.records.filter(r => r.kind === "workforce.progress").length, 0);
    assert.deepEqual(before.weekly, []);
    const record = cmd(worker, "progress", { ...progress, day: "2024-02-29" });
    const state = workforceState(store, worker, pid);
    assert.equal(record.data.day, "2024-02-29");
    assert.equal(state.weekly.length, 1);
    assert.equal(state.weekly[0].week, "2024-02-26");
    assert.equal(state.weekly[0].quantity, 12);
  } finally {
    store.close();
  }
});

test("workforce HTTP rejects anonymous, unallocated and malformed requests", async () => {
  const { store, manager, pid } = setup();
  const server = createApp(store);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    assert.equal((await fetch(base + "/api/workforce?pid=" + pid)).status, 401);
    const token = store.login(manager.name, "fictional-password")!;
    const headers = {
      Cookie: "jr_session=" + token,
      Origin: base,
      "Content-Type": "application/json",
    };
    assert.equal(
      (await fetch(base + "/api/workforce?pid=" + pid, { headers })).status,
      200,
    );
    assert.equal(
      (
        await fetch(base + "/api/workforce", {
          method: "POST",
          headers,
          body: JSON.stringify({ pid, action: "event", data: null }),
        })
      ).status,
      400,
    );
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    store.close();
  }
});
