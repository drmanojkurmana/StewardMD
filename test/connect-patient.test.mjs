// test/connect-patient.test.mjs — Connect patient pull mappers (window.CONNECTPT), P2 increment 2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../connect-patient.js", import.meta.url), "utf8");

// Load the browser IIFE with stubbed globals; only the pure mappers are exercised (no DOM).
function load({ ICU, MEDLIST, SMD_CONNECT } = {}) {
  const win = { ICU, MEDLIST, SMD_CONNECT };
  const loc = { search: "" };
  const ls = { getItem: () => null };
  const doc = { getElementById: () => null };
  new Function("window", "location", "localStorage", "document", SRC)(win, loc, ls, doc);
  return win.CONNECTPT;
}

test("_age computes age from birthDate (TZ-safe boundaries)", () => {
  const now = Date.UTC(2026, 6, 2, 12);                 // 2026-07-02 noon UTC
  const CPT = load();
  assert.equal(CPT._age("1985-03-10", now), 41);        // birthday already passed
  assert.equal(CPT._age("1985-11-20", now), 40);        // birthday later this year
  assert.equal(CPT._age("garbage"), "");
});

test("_demographics maps SCCM patient + conditions", () => {
  const CPT = load();
  const b = { patient: { name: { text: "Asha Rao" }, gender: "female", birthDate: "1980-01-01", identifiers: [{ value: "MRN9" }] }, conditions: [{ code: { text: "Sepsis" } }, { code: { text: "AKI" } }] };
  const d = CPT._demographics(b);
  assert.equal(d.name, "Asha Rao");
  assert.equal(d.sex, "female");
  assert.equal(d.mrn, "MRN9");
  assert.equal(d.diagnosis, "Sepsis; AKI");
});

test("_demographics falls back to given+family; blanks unknown gender + missing MRN", () => {
  const CPT = load();
  const d = CPT._demographics({ patient: { name: { given: ["Ravi"], family: "Kumar" }, gender: "unknown", identifiers: [] } });
  assert.equal(d.name, "Ravi Kumar");
  assert.equal(d.sex, "");
  assert.equal(d.mrn, "");
});

test("_labRows maps Quantity + string observations, drops value-less / name-less", () => {
  const CPT = load();
  const b = { observations: [
    { code: { text: "Sodium" }, value: { value: 138, unit: "mmol/L" }, referenceRange: { low: { value: 135 }, high: { value: 145 } }, effectiveDateTime: "2026-08-01" },
    { code: { text: "Blood group" }, value: { text: "O+" } },
    { code: { text: "Empty" }, value: null },
    { code: { text: "" }, value: { value: 1 } },
  ] };
  const rows = CPT._labRows(b);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { test: "Sodium", result: 138, units: "mmol/L", low: 135, high: 145, date: "2026-08-01" });
  assert.equal(rows[1].test, "Blood group");
  assert.equal(rows[1].result, "O+");
});

test("_medText joins medication.text + dosage.text", () => {
  const CPT = load();
  assert.equal(CPT._medText({ medication: { text: "Aspirin" }, dosage: { text: "75 mg OD" } }), "Aspirin 75 mg OD");
  assert.equal(CPT._medText({ medication: { text: "Metformin" } }), "Metformin");
});

test("_pushToICU calls ICU.ingestPatient + ingestWardHistory with mapped labs (source=Connect EMR)", () => {
  let pt = null, ward = null;
  const order = [];
  const CPT = load({ ICU: { beginPatientImport: (o) => { order.push("begin"); assert.equal(o.patientId, "P1"); assert.equal(o.hospitalId, "T1"); assert.equal(o.source, "Connect EMR"); return { ok: true }; }, ingestPatient: (o) => { order.push("patient"); pt = o; }, ingestWardHistory: (o) => { order.push("labs"); ward = o; } } });
  const b = { patient: { id: "P1", name: { text: "X" }, gender: "male", birthDate: "2000-01-01" }, conditions: [{ code: { text: "DKA" } }], observations: [{ code: { text: "Na" }, value: { value: 140, unit: "mmol/L" } }] };
  const out = CPT._pushToICU(b, { hospitalId: "T1" });
  assert.deepEqual(order, ["begin", "patient", "labs"], "whose record it is gets decided before the name or anything else is written");
  assert.equal(ward.hospitalId, "T1");
  assert.equal(out.labs, 1);
  assert.equal(pt.name, "X");
  assert.equal(pt.diagnosis, "DKA");
  assert.equal(ward.source, "Connect EMR");
  assert.equal(ward.labs.length, 1);
  assert.equal(ward.labs[0].test, "Na");
});

test("_pushToICU writes nothing when ICU refuses the import, and says why", () => {
  let wrote = 0; const w = () => { wrote++; };
  const CPT = load({ ICU: { beginPatientImport: () => ({ ok: false, reason: "patient-changed", message: "Another patient was opened." }), ingestPatient: w, ingestWardHistory: w, ingestWardImaging: w } });
  const out = CPT._pushToICU({ patient: { id: "P1", name: { text: "X" } }, observations: [{ code: { text: "Na" }, value: { value: 140 } }] }, { hospitalId: "T1" });
  assert.equal(wrote, 0); assert.equal(out.error, "Another patient was opened."); assert.equal(out.labs, 0);
});

test("the real ICU: a Connect patient never lands on a hand-typed one", async () => {
  const { loadIcu } = await import("./_icu-harness.mjs");
  const h = loadIcu(); h.ICU.ingestPatient({ name: "Hand Typed", weightKg: 48 });
  const CPT = load({ ICU: h.ICU });
  const out = CPT._pushToICU({ patient: { id: "P1", name: { text: "Xavier" } }, observations: [{ code: { text: "Sodium" }, value: { value: 140, unit: "mmol/L" }, effectiveDateTime: "2026-12-28T08:00:00Z" }] }, { hospitalId: "T1" });
  assert.equal(out.error, undefined); assert.match(out.note, /Hand Typed was kept/);
  assert.equal(h.S().patient.name, "Xavier"); assert.equal(h.S().patient.weightKg, null); assert.equal(h.S().wardSync.hospitalId, "T1");
  assert.equal(h.roster()[0].name, "Hand Typed");
});

test("_sendMeds pushes each med through MEDLIST.parseEntry + add(_, 'connect')", () => {
  const added = [];
  const CPT = load({ MEDLIST: { parseEntry: (t) => ({ raw: t }), add: (e, src) => { added.push([e.raw, src]); } } });
  const n = CPT._sendMeds({ medications: [{ medication: { text: "Aspirin" }, dosage: { text: "75mg" } }, { medication: { text: "" } }] });
  assert.equal(n, 1);
  assert.deepEqual(added[0], ["Aspirin 75mg", "connect"]);
});
