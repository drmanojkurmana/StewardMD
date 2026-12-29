/* Two doctors charting on one shared ICU patient. Each device runs the real icu.js + icu-collab.js +
 * icu-crypto.js against one fake Firestore with real transaction conflicts. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { loadIcu, fakeFirestore, device } from "./_icu-harness.mjs";

const PATH = "icuGroups/g1/patients/w_X1", plain = (o) => JSON.parse(JSON.stringify(o));
const seedState = (extra) => { const s = plain(loadIcu().ICU._buildWardState({ patient: { name: "Xavier" }, patientId: "X1", source: "Ward Sync", labs: [{ test: "Potassium", result: 4.0, units: "mmol/L", date: "28-Dec-2026 07:00" }] })); s.patient._id = "w_X1"; return Object.assign(s, extra || {}); };
async function two(extra) {
  const fsdb = fakeFirestore(), key = randomBytes(32).toString("base64");
  const A = device(fsdb, { uid: "a", name: "Dr Asha", key }), B = device(fsdb, { uid: "b", name: "Dr Bilal", key });
  await A.win.SMD_ICU_GROUPS.upsertPatient("g1", "w_X1", seedState(extra), "seed");
  await A.open("g1", "w_X1"); await B.open("g1", "w_X1");
  assert.equal(A.S().patient.name, "Xavier"); assert.equal(B.S().patient.name, "Xavier");
  const read = async (h = A) => h.win.SMD_ICU_CRYPTO.decObj("g1", fsdb.docs.get(PATH).enc).then((x) => plain(x.state));
  return { fsdb, key, A, B, read };
}
const names = (s) => plain(s.infusions).map((i) => i.drug).sort();

test("both chart within the same 1.5 s: every addition from both is kept, on both screens and in the unit", async () => {
  const { A, B, read, fsdb } = await two();
  A.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }); A.ICU.ingestMonitor({ hr: 110 }); A.S().goals.push("MAP over 65");
  B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 }); B.ICU.ingestMonitor({ hr: 111, spo2: 90 }); B.ICU.ingestPatient({ weightKg: 70 });
  await A.wait(10); await B.wait(10); await A.wait(2000); await B.wait(2000); await A.wait(2000); await B.wait(2000);
  for (const s of [await read(), A.S(), B.S()]) {
    assert.deepEqual(names(s), ["Insulin", "Noradrenaline"]); assert.equal(plain(s.vitals).length, 2);
    assert.deepEqual(plain(s.goals), ["MAP over 65"]); assert.equal(s.patient.weightKg, 70); assert.equal(plain(s.conflicts).length, 0);
  }
  assert.equal(JSON.stringify(fsdb.docs.get(PATH)).includes("Noradrenaline"), false, "still encrypted at rest");
});

test("a save that slips in between read and write is not overwritten (transaction runs again)", async () => {
  const { A, B, read, fsdb } = await two();
  A.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }); B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 });
  await A.wait(10); await B.wait(10);
  let once = true; fsdb.state.onTxRead = async () => { if (!once) return; once = false; await B.tick(1600); await new Promise((r) => setTimeout(r, 30)); };
  const runs = fsdb.state.txRuns; await A.wait(1600); await new Promise((r) => setTimeout(r, 60));
  assert.ok(fsdb.state.txRuns - runs >= 3, "A had to run again");
  assert.deepEqual(names(await read()), ["Insulin", "Noradrenaline"]);
});

test("same field, two values: the saved one shows, both are on a card, and the choice reaches both", async () => {
  const { A, B, read } = await two({ ventilator: { mode: "VC", peep: 5, fio2: 50 } });
  A.S().ventilator.peep = 8; B.S().ventilator.peep = 12; B.S().ventilator.fio2 = 60;
  await A.wait(10); await B.wait(10); await A.wait(1600); await B.wait(2000); await A.wait(2000); await B.wait(2000);
  let s = await read();
  assert.equal(s.ventilator.peep, 8); assert.equal(s.ventilator.fio2, 60); assert.equal(s.conflicts.length, 1);
  const c = s.conflicts[0]; assert.equal(c.kind, "team"); assert.equal(c.label, "Ventilator: PEEP"); assert.deepEqual([c.manual, c.ward], [8, 12]); assert.equal(c.wardBy, "Dr Bilal"); assert.equal(c.manualBy, "Dr Asha");
  assert.equal(plain(A.S().conflicts).length, 1); assert.ok(B.toasts.some((t) => /same value: Ventilator: PEEP/.test(t)));
  A.ICU.resolveConflict(c.key, "ward"); await A.wait(2000); await B.wait(2000);
  s = await read(); assert.equal(s.ventilator.peep, 12); assert.equal(s.conflicts.length, 0); assert.equal(B.S().ventilator.peep, 12); assert.equal(plain(B.S().conflicts).length, 0);
});

test("one infusion changed by both: never a dose from one with a rate from the other", async () => {
  const nor = { drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min", rateMlHr: 5 };
  const { A, B, read } = await two({ infusions: [nor] });
  A.S().infusions[0] = { ...nor, dose: 0.2, rateMlHr: 10 }; B.S().infusions[0] = { ...nor, rateMlHr: 7 };
  await A.wait(10); await B.wait(10); await A.wait(1600); await B.wait(2000);
  const s = await read(); assert.equal(s.infusions.length, 1); assert.deepEqual([s.infusions[0].dose, s.infusions[0].rateMlHr], [0.2, 10]);
  assert.equal(s.conflicts.length, 1); assert.equal(s.conflicts[0].label, "Infusion Noradrenaline"); assert.equal(s.conflicts[0].ward.rateMlHr, 7);
  B.ICU.resolveConflict(s.conflicts[0].key, "ward"); await B.wait(2000);
  const e = await read(); assert.deepEqual([e.infusions[0].dose, e.infusions[0].rateMlHr], [0.1, 7]);
});

test("stopped by one, changed by the other: stays visible and is asked; stopped by one only: stops", async () => {
  const inf = [{ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }, { drug: "Insulin", rateMlHr: 2 }];
  const { A, B, read } = await two({ infusions: inf });
  A.S().infusions[0] = { ...inf[0], dose: 0.3 }; B.S().infusions = [];
  await A.wait(10); await B.wait(10); await A.wait(1600); await B.wait(2000);
  const s = await read(); assert.deepEqual(names(s), ["Noradrenaline"]); assert.equal(s.infusions[0].dose, 0.3); assert.equal(s.conflicts.length, 1); assert.equal(s.conflicts[0].ward, null);
});

test("a colleague's save appears while a local edit is still waiting, and the edit stays", async () => {
  const { A, B, read } = await two();
  A.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }); await A.wait(1300);
  B.ICU.addTreatmentItems(null, [{ name: "Meropenem", dose: "1 g" }]); await B.wait(100);
  await A.wait(300); await B.wait(20);
  assert.deepEqual(names(B.S()), ["Noradrenaline"]); assert.equal(plain(B.S().treatment).length, 1);
  await B.wait(2000); const s = await read(); assert.equal(s.treatment.length, 1); assert.equal(s.infusions.length, 1);
});

test("offline: the change is kept, sent when back online and merged with what the team did meanwhile", async () => {
  const { A, B, read, fsdb } = await two();
  B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 }); await B.wait(10); fsdb.state.offline = true; await B.wait(1600);
  assert.ok(B.store["stewardmd_icu_outbox:b"], "kept on this device"); B.ICU.close();
  fsdb.state.offline = false; A.ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.1, unit: "mcg/kg/min" }); await A.wait(10); await A.wait(1600);
  await B.fire("online"); await B.wait(100);
  assert.deepEqual(names(await read()), ["Insulin", "Noradrenaline"]); assert.equal(B.store["stewardmd_icu_outbox:b"], undefined);
});

test("offline and the app closed: opening the patient again puts the unsent change back", async () => {
  const { A, B, read, fsdb, key } = await two();
  B.ICU.ingestInfusion({ drug: "Insulin", rateMlHr: 2 }); await B.wait(10); fsdb.state.offline = true; await B.wait(1600); fsdb.state.offline = false;
  A.ICU.ingestMonitor({ hr: 88 }); await A.wait(10); await A.wait(1600);
  const C = device(fsdb, { uid: "b", name: "Dr Bilal", key, ls: B.store }); await C.open("g1", "w_X1");
  assert.deepEqual(names(C.S()), ["Insulin"]); assert.equal(plain(C.S().vitals).length, 1);
  await C.wait(5000); assert.deepEqual(names(await read()), ["Insulin"]);
});

test("a patient removed from the unit is not brought back by a colleague's waiting edit", async () => {
  const { B, fsdb } = await two();
  B.ICU.ingestMonitor({ hr: 99 }); await B.wait(10); await fsdb.db.collection("icuGroups").doc("g1").collection("patients").doc("w_X1").delete(); await B.wait(5000); await B.wait(20000);
  assert.equal(fsdb.docs.has(PATH), false); assert.ok(B.toasts.some((t) => /removed from the unit/.test(t)), B.toasts.join());
});

test("a record that now belongs to someone else is not written to", async () => {
  const { A, B, read } = await two();
  B.ICU.ingestMonitor({ hr: 99 }); await B.wait(1000);
  const other = seedState(); other.patient.name = "Yasmin"; other.wardSync.patientId = "Y9";
  await A.win.SMD_ICU_GROUPS.upsertPatient("g1", "w_X1", other, "x"); await B.wait(5000);
  const s = await read(); assert.equal(s.patient.name, "Yasmin"); assert.equal(s.vitals.length, 0);
});

test("labs: the later hospital result wins on both sides; a typed value is kept with a card", async () => {
  const K = (v, date) => ({ patientId: "X1", source: "Ward Sync", labs: [{ test: "Potassium", result: v, units: "mmol/L", date }] });
  const { A, B, read } = await two();
  A.ICU.ingestWardHistory(K(6.1, "28-Dec-2026 09:30")); B.ICU.ingestWardHistory(K(5.0, "28-Dec-2026 08:30"));
  await A.wait(10); await B.wait(10); await A.wait(1600); await B.wait(2000);
  let s = await read(); assert.equal(s.labs.recent.k, 6.1); assert.deepEqual(s.labs.trends.map((t) => t.k), [4, 5, 6.1]); assert.equal(s.conflicts.length, 0);
  const t = await two();
  t.A.ICU.ingestWardHistory(K(6.1, "28-Dec-2026 09:30")); t.B.ICU.ingestFromWard({ source: "Manual", mapped: { k: 3.2 } });
  await t.A.wait(10); await t.B.wait(10); await t.A.wait(1600); await t.B.wait(2000);
  s = await t.read(); assert.equal(s.labs.recent.k, 3.2); assert.equal(s.src.k.source, "Manual"); assert.equal(s.conflicts.length, 1); assert.equal(s.conflicts[0].ward, 6.1);
});

test("two blood gases are never blended into one", () => {
  const M = loadIcu().ICU._mergeStates, a = { ts: 10, ph: 7.1, paco2: 60 }, b = { ts: 20, ph: 7.4, paco2: 35 };
  const r = M({ abg: {} }, { abg: a, history: { abg: [a] } }, { abg: b, history: { abg: [b] } });
  assert.deepEqual(plain(r.state.abg), b); assert.equal(r.state.history.abg.length, 2);
});

test("nothing changes hands twice: idle devices do not keep writing", async () => {
  const { A, B, fsdb } = await two();
  A.ICU.ingestMonitor({ hr: 88 }); for (let i = 0; i < 4; i++) { await A.wait(2000); await B.wait(2000); }
  const rev = fsdb.docs.get(PATH).rev; for (let i = 0; i < 6; i++) { await A.wait(20000); await B.wait(20000); }
  assert.equal(fsdb.docs.get(PATH).rev, rev); assert.equal(rev, 1);
});

test("adding a ward patient who is already on the shared board keeps the team's charting", async () => {
  const { A, B, read } = await two({ infusions: [{ drug: "Insulin", rateMlHr: 2 }] });
  B.ICU.close(); await B.ICU.addWardPatientToRoster({ patient: { name: "Xavier", bed: "9" }, patientId: "X1", source: "Ward Sync", labs: [] }); await A.wait(50);
  const s = await read(); assert.deepEqual(names(s), ["Insulin"]); assert.equal(s.patient.bed, "9"); assert.equal(A.S().patient.bed, "9");
});

test("notes, handovers and the what-changed line are sealed at rest, readable by the unit, and old plain ones still show", async () => {
  const { A, B, fsdb } = await two();
  const api = A.win.SMD_ICU_GROUPS, tl = [];
  await fsdb.db.collection("icuGroups").doc("g1").collection("patients").doc("w_X1").collection("timeline").add({ type: "note", title: "Old plain note", detail: "from before", ts: 5 });
  await api.addTimelineEvent("g1", "w_X1", { type: "handover", title: "Shift handover", detail: "Secret: Xavier on noradrenaline" });
  A.ICU.ingestInfusion({ drug: "Vasopressin", rateMlHr: 2 }); await A.wait(10); await A.wait(2000);
  const raw = JSON.stringify([...fsdb.docs]); for (const w of ["Secret", "noradrenaline", "Vasopressin", "Xavier"]) assert.equal(raw.includes(w), false, w);
  assert.ok(raw.includes("Update the app to read this entry"));
  let vm = null; const off = B.win.SMD_ICU_GROUPS.subscribePatient("g1", "w_X1", (v) => { vm = v; }); await B.wait(20);
  const seen = plain(vm.timeline).map((e) => e.title + "|" + e.detail);
  assert.ok(seen.includes("Shift handover|Secret: Xavier on noradrenaline")); assert.ok(seen.includes("Old plain note|from before")); assert.ok(seen.some((x) => x.startsWith("Vasopressin started")));
  assert.equal(vm.patient.lastUpdate.text, "Vasopressin started"); off();
  A.win.SMD_ICU_CRYPTO.clearKeys(); A.win.fetch = async () => ({ ok: false, status: 403, json: async () => ({}) });
  const n = fsdb.docs.size; await assert.rejects(api.addTimelineEvent("g1", "w_X1", { title: "x", detail: "y" })); assert.equal(fsdb.docs.size, n, "no key: nothing written in the clear");
});
