/* One patient's hospital data must never be written into another patient's ICU record. Runs the real
 * icu.js: solo patients, a shared unit patient open on screen, and imports that arrive late. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadIcu, fakeUnit } from "./_icu-harness.mjs";

const NA = (v, date = "2026-12-28 08:00") => ({ test: "Sodium", result: v, units: "mmol/L", date });
const ward = (id, name, labs, extra) => ({ patient: { name }, patientId: id, source: "Ward Sync", labs: labs || [], ...extra });

async function openShared(u, h, pid) {
  h.ICU.open(); await h.tick(10);
  h.ICU.selectUnitByKey("g:g1");
  h.ICU.resumeView({ screen: "patient", ptId: pid }); await h.tick(10);
}
function sharedX(u, extra) {
  const base = loadIcu().ICU._buildWardState(ward("X1", "Xavier", [NA(140)]));
  const st = JSON.parse(JSON.stringify(base)); st.patient._id = "w_X1"; st.patient.weightKg = 60;
  st.infusions = [{ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }];
  Object.assign(st, extra || {}); u.docs.set("w_X1", st); return st;
}

test("a hand-typed patient is kept in Saved patients, and the ward patient starts clean", async () => {
  const h = loadIcu();
  h.ICU.ingestPatient({ name: "Hand Typed", weightKg: 48 });
  h.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.2, unit: "mcg/kg/min", source: "manual" });
  h.ICU.ingestMonitor({ hr: 130 });
  const r = h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(131)]));
  assert.equal(r.ok, true); assert.equal(r.switched, true); assert.match(r.message, /Hand Typed was kept in Saved patients/);
  assert.equal(h.S().patient.name, "Yasmin"); assert.equal(h.S().patient.weightKg, null);
  assert.equal(h.S().infusions.length, 0); assert.equal(h.S().vitals.length, 0);
  const kept = h.roster(); assert.equal(kept.length, 1);
  assert.equal(kept[0].name, "Hand Typed"); assert.equal(kept[0].state.patient.weightKg, 48); assert.equal(kept[0].state.infusions.length, 1);
});

test("a record holding only a weight, an allergy or a goal still counts as someone", () => {
  for (const fill of [(I) => I.ingestPatient({ weightKg: 48 }), (I) => I.ingestPatient({ allergies: "penicillin" }), (I) => { I.state().goals = ["MAP over 65"]; }]) {
    const h = loadIcu(); fill(h.ICU);
    const r = h.ICU.beginPatientImport({ source: "WardSynQ", hospitalId: "H1", patientId: "7", name: "Yasmin" });
    assert.equal(r.ok, true); assert.equal(r.switched, true); assert.equal(h.roster().length, 1);
    assert.equal(h.S().patient.weightKg, null); assert.equal(h.S().patient.allergies, ""); assert.equal(h.S().goals.length, 0);
  }
});

test("empty record: the import fills it. Same patient again: merges, keeping what was charted", () => {
  const h = loadIcu();
  assert.deepEqual({ ...h.ICU.beginPatientImport({ source: "Ward Sync", patientId: "Y1", name: "Yasmin" }) }, { ok: true, switched: false, message: "" });
  h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(131)]));
  h.ICU.ingestPatient({ weightKg: 62 });
  const r = h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(135, "2026-12-28 09:00")]));
  assert.equal(r.switched, false); assert.equal(h.S().patient.weightKg, 62); assert.equal(h.S().labs.recent.na, 135); assert.equal(h.roster().length, 0);
});

test("the same number from another source or another hospital is another patient", () => {
  const h = loadIcu();
  h.ICU.ingestWardHistory(ward("1042", "Asha", [NA(140)])); h.ICU.ingestPatient({ weightKg: 50 });
  let r = h.ICU.ingestWardHistory({ patient: { name: "Bilal" }, patientId: "1042", source: "Connect EMR", hospitalId: "H1", labs: [NA(120)] });
  assert.equal(r.switched, true); assert.equal(h.S().patient.name, "Bilal"); assert.equal(h.S().patient.weightKg, null);
  r = h.ICU.ingestWardHistory({ patient: { name: "Chitra" }, patientId: "1042", source: "Connect EMR", hospitalId: "H2", labs: [NA(150)] });
  assert.equal(r.switched, true); assert.equal(h.S().patient.name, "Chitra");
  assert.deepEqual(Array.from(h.roster(), (e) => e.name).sort(), ["Asha", "Bilal"]);
  assert.equal(new Set(Array.from(h.roster(), (e) => e.id)).size, 2);
});

test("a state saved before sources were recorded still syncs as the same patient", () => {
  const old = loadIcu().ICU._buildWardState(ward("Y1", "Yasmin", [NA(131)]));
  const st = JSON.parse(JSON.stringify(old)); delete st.wardSync.source; delete st.wardSync.hospitalId; st.patient.weightKg = 70;
  const h = loadIcu({ ls: { "stewardmd_icu_state:docA": JSON.stringify(st) } });
  const r = h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(133, "2026-12-28 09:00")]));
  assert.equal(r.switched, false); assert.equal(h.S().patient.weightKg, 70); assert.equal(h.S().wardSync.source, "Ward Sync");
  assert.equal(h.ICU.beginPatientImport({ source: "Connect EMR", hospitalId: "H1", patientId: "Y1", name: "Someone" }).switched, true);
});

test("WardSynQ: beginPatientImport, then ingestWardHistory without repeating the hospital", () => {
  const h = loadIcu();
  assert.equal(h.ICU.beginPatientImport({ source: "WardSynQ", hospitalId: "H1", patientId: "7", name: "Yasmin" }).ok, true);
  const r = h.ICU.ingestWardHistory({ patientId: "7", source: "WardSynQ", labs: [NA(131)] });
  assert.equal(r.ok, true); assert.equal(r.switched, false); assert.equal(h.S().wardSync.hospitalId, "H1"); assert.equal(h.S().labs.recent.na, 131);
});

test("no patient id, or a full saved list, refuses and changes nothing", () => {
  const h = loadIcu();
  assert.equal(h.ICU.beginPatientImport({ source: "WardSynQ", patientId: " " }).reason, "no-patient-id");
  for (let i = 0; i < 10; i++) { h.ICU.ingestPatient({ name: "P" + i, weightKg: 50 }); h.ICU.beginPatientImport({ patientId: "W" + i, name: "W" + i }); h.ICU.reset(); }
  assert.equal(h.roster().length, 10);
  h.ICU.ingestPatient({ name: "Eleventh", weightKg: 51 });
  const r = h.ICU.ingestWardHistory(ward("Z", "Zoya", [NA(120)]));
  assert.equal(r.ok, false); assert.equal(r.reason, "saved-list-full"); assert.match(r.message, /Remove one/);
  assert.equal(h.S().patient.name, "Eleventh"); assert.equal(h.S().labs.recent.na, undefined); assert.equal(h.roster().length, 10);
});

test("shared patient open: importing someone else never writes to it, and the doctor's own waiting edit is not lost", async () => {
  const u = fakeUnit(); sharedX(u); const h = loadIcu({ api: u.api });
  await openShared(u, h, "w_X1");
  assert.equal(h.S().patient.name, "Xavier");
  h.ICU.ingestMonitor({ hr: 99 }); await h.tick(100);          // charted on X, still inside the 1.5 s wait
  const r = h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(118)]));
  assert.equal(r.ok, true); assert.equal(r.switched, true); assert.match(r.message, /unchanged in the shared unit/);
  h.ICU.ingestMonitor({ hr: 55 }); await h.tick(5000);
  assert.equal(h.S().patient.name, "Yasmin"); assert.equal(h.S().patient.weightKg, null); assert.equal(h.S().infusions.length, 0);
  assert.equal(u.writes.length, 1); assert.equal(u.writes[0].pid, "w_X1"); assert.equal(u.writes[0].state.patient.name, "Xavier");
  assert.deepEqual(u.docs.get("w_X1").vitals.map((v) => v.hr), [99]); assert.equal(u.docs.get("w_X1").labs.recent.na, 140);
  assert.equal(h.roster().length, 0, "a shared patient is not copied into this device's saved list");
});

test("shared patient open: a re-sync of that same patient still reaches the unit", async () => {
  const u = fakeUnit(); sharedX(u); const h = loadIcu({ api: u.api });
  await openShared(u, h, "w_X1");
  const r = h.ICU.ingestWardHistory(ward("X1", "Xavier", [NA(144, "2026-12-28 09:00")])); await h.tick(3000);
  assert.equal(r.switched, false); assert.equal(u.docs.get("w_X1").labs.recent.na, 144); assert.equal(u.docs.get("w_X1").infusions.length, 1);
});

test("newly admitted blank shared patient is filled by the ward import and saved to the unit", async () => {
  const u = fakeUnit(); const h = loadIcu({ api: u.api });
  h.ICU.open(); await h.tick(10); h.ICU.selectUnitByKey("g:g1"); h.ICU._grpAdmit(); await h.tick(10);
  const r = h.ICU.ingestWardHistory(ward("Y1", "Yasmin", [NA(131)])); await h.tick(3000);
  assert.equal(r.ok, true); assert.equal(u.writes.length, 1); assert.equal(u.writes[0].state.patient.name, "Yasmin"); assert.equal(u.writes[0].state.patient._id, u.writes[0].pid);
});

test("the mirror refuses when what is on screen is no longer the shared patient, whatever replaced it", async () => {
  const swaps = {
    "a saved patient": (h) => h.ICU.loadPatient("p_saved"),
    "a reset": (h) => { h.ICU.reset(); h.ICU.ingestMonitor({ hr: 40 }); },
    "a raw state overwrite": (h) => h.ICU.update({ patient: { name: "Other", _id: "p_other" }, labs: { recent: { na: 100 }, trends: [] } }),
    "another hospital identity": (h) => { h.S().wardSync.patientId = "Q9"; h.S().labs.recent.na = 100; },
  };
  for (const [what, swap] of Object.entries(swaps)) {
    const u = fakeUnit(); const x = JSON.stringify(sharedX(u));
    const saved = { id: "p_saved", name: "Saved", savedAt: 1, state: { patient: { name: "Saved", _id: "p_saved" }, labs: { recent: { na: 111 }, trends: [] } } };
    const h = loadIcu({ api: u.api, ls: { "stewardmd_icu_patients:docA:icu-micu": JSON.stringify([saved]) } });
    await openShared(u, h, "w_X1"); swap(h); await h.tick(5000);
    assert.equal(u.writes.length, 0, what); assert.equal(JSON.stringify(u.docs.get("w_X1")), x, what);
  }
});

test("before the shared record has arrived, the previous patient on screen is not saved over it; locked records are never overwritten", async () => {
  let u = fakeUnit(); sharedX(u); u.held = true; let h = loadIcu({ api: u.api });
  h.ICU.ingestPatient({ name: "Solo", weightKg: 80 });
  await openShared(u, h, "w_X1"); h.ICU.ingestMonitor({ hr: 1 }); await h.tick(5000);
  assert.equal(u.writes.length, 0);
  assert.equal(h.ICU.ingestWardHistory(ward("X1", "Xavier", [NA(1)])).reason, "patient-loading");
  u = fakeUnit(); sharedX(u); u.locked = true; h = loadIcu({ api: u.api });
  await openShared(u, h, "w_X1"); h.ICU.ingestMonitor({ hr: 1 }); await h.tick(5000);
  assert.equal(u.writes.length, 0);
});

test("late arrivals: refused once another patient is open; a background refresh never opens anyone", async () => {
  const h = loadIcu();
  h.ICU.ingestWardHistory(ward("A", "Asha", [NA(140)]));
  const token = h.ICU.importToken();                            // fetch for B starts here ...
  h.ICU.beginPatientImport({ patientId: "C", name: "Chitra" }); // ... the doctor opens C ...
  let r = h.ICU.ingestWardHistory(ward("B", "Bilal", [NA(101)], { expect: token }));   // ... B's labs land
  assert.equal(r.ok, false); assert.equal(r.reason, "patient-changed"); assert.equal(h.S().patient.name, ""); assert.equal(h.S().labs.recent.na, undefined);
  r = h.ICU.ingestWardImaging({ patientId: "A", source: "Ward Sync", expect: "same", imaging: [{ reportId: 1, studyName: "CT", report: "ICH" }] });
  assert.equal(r.ok, false); assert.equal(h.S().imaging.length, 0); assert.equal(h.S().wardSync.patientId, "C");
  r = h.ICU.ingestFromWard({ source: "ICU Snapshot", mapped: { k: 6.9 }, expect: token });   // a photo read on A
  assert.equal(r.ok, false); assert.equal(h.S().labs.recent.k, undefined);
  assert.equal(h.ICU.ingestWardHistory(ward("C", "Chitra", [NA(139)], { expect: token })).ok, true, "right patient open: fine");
});

test("adding to a board: equal numbers from two hospitals stay two records, and re-adding does not duplicate", async () => {
  const h = loadIcu();
  await h.ICU.addWardPatientToRoster(ward("1042", "Asha", [NA(140)]));
  await h.ICU.addWardPatientToRoster({ patient: { name: "Bilal" }, patientId: "1042", source: "Connect EMR", hospitalId: "H1", labs: [NA(120)] });
  await h.ICU.addWardPatientToRoster(ward("1042", "Asha", [NA(141, "2026-12-28 09:00")]));
  assert.deepEqual(Array.from(h.roster(), (e) => [e.id, e.name]), [["pw_1042", "Asha"], ["pw_connectemr_H1_1042", "Bilal"]]);
  await h.ICU.removeWardPatientFromRoster("1042");
  assert.deepEqual(Array.from(h.roster(), (e) => e.name), ["Bilal"]);
});
