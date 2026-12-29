/* Which patient a Ward Sync import belongs to when two hospitals use the same number, and where a change goes
 * that could not reach the shared unit. Real icu.js (+ icu-collab.js + icu-crypto.js). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { loadIcu, fakeUnit, fakeFirestore, device } from "./_icu-harness.mjs";

const plain = (o) => JSON.parse(JSON.stringify(o)), PATH = "icuGroups/g1/patients/w_X1";
const NA = (v, date = "2026-12-28 07:00") => ({ test: "Sodium", result: v, units: "mmol/L", date });
// As ghis-ward.js sends it: hospitalId "" is GHIS itself, and the MRN is the patient id.
const ward = (hospitalId, name, labs, extra) => ({ patient: { name, mrn: "1042" }, patientId: "1042", hospitalId, source: "Ward Sync", labs, ...extra });

test("Ward Sync: number 1042 of a connected hospital and number 1042 of GHIS are two people", async () => {
  const h = loadIcu();
  h.ICU.ingestWardHistory(ward("hospA", "Asha", [NA(140)])); h.ICU.ingestPatient({ weightKg: 50 });
  // background refresh and Fetch Imaging after the ward list was switched to GHIS
  assert.equal(h.ICU.ingestWardHistory(ward("", "Bilal", [NA(120, "2026-12-28 09:00")], { expect: "same" })).ok, false);
  assert.equal(h.ICU.ingestWardImaging({ patientId: "1042", hospitalId: "", source: "Ward Sync", expect: "same", imaging: [{ reportId: 1, studyName: "CT head", report: "ICH" }] }).ok, false);
  assert.equal(h.S().patient.name, "Asha"); assert.equal(h.S().labs.recent.na, 140); assert.equal(h.S().imaging.length, 0);
  const r = h.ICU.ingestWardHistory(ward("", "Bilal", [NA(120)]));
  assert.equal(r.switched, true); assert.equal(h.S().patient.name, "Bilal"); assert.equal(h.S().patient.weightKg, null); assert.equal(h.roster()[0].name, "Asha");

  const b = loadIcu();
  await b.ICU.addWardPatientToRoster(ward("", "Bilal", [NA(120)])); await b.ICU.addWardPatientToRoster(ward("hospA", "Asha", [NA(140)]));
  assert.deepEqual(Array.from(b.roster(), (e) => [e.name, e.state.labs.recent.na]), [["Bilal", 120], ["Asha", 140]]);
});

test("a saved record from before hospitals were stored still syncs by name; a different name does not", () => {
  for (const [name, same] of [["Asha", true], ["Bilal", false]]) {
    const st = plain(loadIcu().ICU._buildWardState(ward("", "Asha", [NA(140)]))); delete st.wardSync.source; delete st.wardSync.hospitalId;
    const h = loadIcu({ ls: { "stewardmd_icu_state:docA": JSON.stringify(st) } });
    assert.equal(h.ICU.ingestWardHistory(ward("hospA", name, [NA(141, "2026-12-28 09:00")])).switched, !same);
  }
});

test("coming back to a ward patient says that the earlier charting was reopened", () => {
  const h = loadIcu(), W = (id, name) => ({ patient: { name }, patientId: id, source: "Ward Sync", labs: [NA(140)] });
  h.ICU.ingestWardHistory(W("A", "Asha")); h.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.2, unit: "mcg/kg/min" });
  h.ICU.ingestWardHistory(W("B", "Bilal"));
  const r = h.ICU.ingestWardHistory(W("A", "Asha"));
  assert.equal(h.S().infusions.length, 1); assert.match(r.message, /was reopened\. Check that it is still current/);
});

test("a two-digit year is read day first too", () => {
  const P = loadIcu().ICU.parseWardDate;
  assert.equal(P("03/07/26 10:00"), new Date(2026, 6, 3, 10).getTime()); assert.equal(P("28-12-26"), new Date(2026, 11, 28, 8).getTime());
});

async function one() {
  const fsdb = fakeFirestore(), key = randomBytes(32).toString("base64"), B = device(fsdb, { uid: "b", name: "Dr B", key });
  const s = plain(loadIcu().ICU._buildWardState({ patient: { name: "Xavier" }, patientId: "X1", source: "Ward Sync", labs: [] })); s.patient._id = "w_X1";
  await B.win.SMD_ICU_GROUPS.upsertPatient("g1", "w_X1", s, "seed"); await B.open("g1", "w_X1");
  const real = fsdb.db.runTransaction, hang = [];
  return { B, fsdb, hang, stall: () => { fsdb.db.runTransaction = () => new Promise((_, no) => hang.push(no)); },
    fail: async () => { hang.splice(0).forEach((no) => no(Object.assign(new Error("client is offline"), { code: "unavailable" }))); await B.wait(50); }, online: () => { fsdb.db.runTransaction = real; },
    read: () => B.win.SMD_ICU_CRYPTO.decObj("g1", fsdb.docs.get(PATH).enc).then((x) => plain(x.state)) };
}

test("bad network: leave the patient, open them again before the save has failed, chart more: the first change is not lost", async () => {
  const x = await one(), { B } = x; x.stall();
  B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 }); await B.wait(10);
  B.ICU._grpUse({ id: "g2", name: "Other", kind: "icu", unitType: "MICU", myRole: "head" }); await B.wait(10);
  assert.equal(x.hang.length, 1, "the save was on its way");
  await B.open("g1", "w_X1"); assert.equal(plain(B.S().infusions).length, 1, "still on the screen");
  await x.fail(); x.online(); B.ICU.ingestMonitor({ hr: 90 }); await B.wait(3000); await B.wait(20000);
  const s = await x.read(); assert.equal(s.infusions.length, 1); assert.equal(s.vitals.length, 1); assert.equal(B.store["stewardmd_icu_outbox:b"], undefined);
});

test("a save that fails after another account signed in is kept for its author, never handed to the new account", async () => {
  const x = await one(), { B } = x; x.stall();
  B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 }); await B.wait(1700); assert.equal(x.hang.length, 1);
  B.win.SMD_AUTH.currentUser = { uid: "c", displayName: "Dr C" }; B.ICU._reconcileOwner(); await x.fail();
  assert.equal(B.store["stewardmd_icu_outbox:c"], undefined); assert.ok(B.store["stewardmd_icu_outbox:b"]);
});

test("WardSynQ link on a shared patient: two refreshes never raise a question, typed values from both stay", () => {
  const M = loadIcu().ICU._mergeStates, L = (asOf, charted) => ({ orgId: "o", patientId: "p", encounterId: "e", asOf, left: { undated: asOf }, charted });
  const c = (id, st) => ({ id, key: "k" + id, k: "hr", v: 90, st }), base = { wsq: L(1, [c("1", "ready")]) };
  const r = M(base, { wsq: L(2, [c("1", "ready"), c("2", "ready")]) }, { wsq: L(3, [c("1", "saved"), c("3", "ready")]) });
  assert.equal(r.conflicts.length, 0); assert.equal(r.state.wsq.asOf, 3);
  assert.deepEqual(plain(r.state.wsq.charted).map((x) => x.id + x.st), ["1saved", "3ready", "2ready"]);
});

test("a shared patient's notes arriving before the record: the previous patient is not shown under the new one", async () => {
  const u = fakeUnit(), els = []; u.held = true; u.docs.set("w_X1", { patient: { name: "Xavier" }, labs: { recent: { na: 140 }, trends: [] }, wardSync: { patientId: "X1", source: "Ward Sync" } });
  let send = null; u.api.subscribePatient = (g, pid, cb) => { send = cb; return () => {}; };
  const h = loadIcu({ before: (win) => { win.SMD_ICU_GROUPS = u.api; const mk = win.document.createElement; win.document.createElement = (t) => { const e = mk(t); els.push(e); return e; }; } });
  const shown = () => els.map((e) => e.innerHTML).join("");
  h.ICU.ingestPatient({ name: "Previous Person", weightKg: 80 });
  h.ICU.open(); await h.tick(10); h.ICU._grpUse({ id: "g1", name: "MICU", kind: "icu", unitType: "MICU", myRole: "head" }); h.ICU.ingestPatient({ name: "Previous Person" }); await h.tick(10);
  h.ICU.resumeView({ screen: "patient", ptId: "w_X1" }); h.ICU.open("overview"); await h.tick(10); assert.match(shown(), /Loading patient/);
  send({ patient: null, timeline: [{ id: "t", title: "note" }], tasks: [] }); await h.tick(500);
  assert.equal(h.S().patient.name, "Previous Person"); assert.equal(shown().includes("Previous Person"), false);
  send({ patient: { id: "w_X1", state: JSON.parse(JSON.stringify(u.docs.get("w_X1"))) }, timeline: [], tasks: [] }); await h.tick(500);
  assert.equal(shown().includes("Xavier"), true);
});
