/* The current lab value drives alerts, scores and doses. A result that merely arrives last must not
 * replace a newer one. Real icu.js; clock fixed at 2026-12-28 10:00 UTC. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadIcu } from "./_icu-harness.mjs";

const row = (test_, v, date, units = "mmol/L") => ({ test: test_, result: v, units, date });
const K = (v, date) => row("Potassium", v, date);
const send = (h, labs, extra) => h.ICU.ingestWardHistory({ patientId: "A", source: "Ward Sync", labs, ...extra });
const plain = (o) => JSON.parse(JSON.stringify(o));
const trend = (h, k = "k") => plain(h.S().labs.trends).filter((r) => r[k] != null).map((r) => r[k]);

test("a late older result joins the trend in time order and does not become current", () => {
  for (const route of ["ingestWardHistory", "ingestFromWard"]) {
    const h = loadIcu(), go = (labs) => h.ICU[route]({ patientId: "A", source: "Ward Sync", labs });
    go([K(6.8, "27-Dec-2026 18:30")]); go([K(4.1, "26-Dec-2026 09:10")]);
    assert.equal(h.S().labs.recent.k, 6.8, route); assert.deepEqual(trend(h), [4.1, 6.8], route);
    assert.equal((h.S().conflicts || []).length, 0, route);
    go([K(5.0, "28-Dec-2026 06:00")]);
    assert.equal(h.S().labs.recent.k, 5.0, route); assert.deepEqual(trend(h), [4.1, 6.8, 5.0], route);
  }
});

test("a corrected result with the same report time replaces the first", () => {
  const h = loadIcu(); send(h, [K(6.8, "27-Dec-2026 18:30")]); send(h, [K(4.8, "27-Dec-2026 18:30")]);
  assert.equal(h.S().labs.recent.k, 4.8);
});

test("a feed result with no date never replaces a dated one: the clinician is asked, once", () => {
  const h = loadIcu(); send(h, [K(6.8, "28-Dec-2026 08:20")]);
  const r = send(h, [K(4.0, "")]);
  assert.equal(h.S().labs.recent.k, 6.8); assert.equal(r.conflicts, 1); assert.deepEqual(trend(h), [6.8], "an unknown time is not drawn on the trend");
  assert.equal(h.S().conflicts[0].kind, "time");
  h.ICU.resolveConflict("k", "manual");
  assert.equal(h.S().labs.recent.k, 6.8); assert.equal(h.S().src.k.source, "Ward Sync"); assert.equal(h.S().conflicts.length, 0);
  assert.equal(send(h, [K(4.0, "")]).conflicts, 0, "same answer is remembered");
  assert.equal(send(h, [K(3.9, "")]).conflicts, 1, "a different value is a new question");
  h.ICU.resolveConflict("k", "ward"); assert.equal(h.S().labs.recent.k, 3.9);
});

test("dated and undated rows in one bundle, on a new patient and on the add-to-board route", () => {
  const labs = [K(4.0, ""), K(6.8, "28-Dec-2026 08:20"), K(5.5, "27-Dec-2026 08:20")];
  const h = loadIcu(); send(h, labs); assert.equal(h.S().labs.recent.k, 6.8);
  assert.equal(loadIcu().ICU._buildWardState({ patientId: "A", labs }).labs.recent.k, 6.8);
});

test("an undated value fills an empty field, and a later dated one takes over without leaving a false trend point", () => {
  const h = loadIcu(); send(h, [K(4.0, "")]);
  assert.equal(h.S().labs.recent.k, 4.0); assert.equal(h.S().src.k.undated, true);
  send(h, [K(5.9, "26-Dec-2026 09:00")]);
  assert.equal(h.S().labs.recent.k, 4.0, "which is newer cannot be known"); assert.equal(h.S().conflicts.length, 1);
  h.ICU.resolveConflict("k", "ward");
  assert.equal(h.S().labs.recent.k, 5.9); assert.deepEqual(trend(h), [5.9]);
});

test("a date in the future is a wrong date, not the newest result", () => {
  const h = loadIcu(); send(h, [K(6.8, "28-Dec-2026 08:20")]); send(h, [K(4.0, "28-Dec-2027 08:20")]);
  assert.equal(h.S().labs.recent.k, 6.8);
  send(h, [K(5.1, "28-Dec-2026 09:20")]); assert.equal(h.S().labs.recent.k, 5.1);
});

test("two results of one day without a time: order unknown, so the clinician chooses", () => {
  const h = loadIcu(); send(h, [K(6.8, "27-Dec-2026")]);
  const r = send(h, [K(4.0, "27-Dec-2026")]);
  assert.equal(h.S().labs.recent.k, 6.8); assert.equal(r.conflicts, 1); assert.equal(send(h, [K(4.0, "27-Dec-2026")]).conflicts, 0);
  send(h, [K(5.0, "28-Dec-2026")]); assert.equal(h.S().labs.recent.k, 5.0); assert.equal(h.S().conflicts.length, 0, "a later day settles it");
});

test("a value typed by hand is never replaced by a feed, and a second typed value replaces the first", () => {
  const h = loadIcu(); send(h, []);
  h.ICU.ingestFromWard({ source: "Manual", mapped: { k: 3.0 } });
  const r = send(h, [K(4.4, "28-Dec-2026 09:00"), K(4.2, "27-Dec-2026 09:00")]);
  assert.equal(h.S().labs.recent.k, 3.0); assert.equal(r.conflicts, 1); assert.equal(h.S().conflicts[0].ward, 4.4);
  h.ICU.ingestFromWard({ source: "Manual", mapped: { k: 3.4 } });
  assert.equal(h.S().labs.recent.k, 3.4); assert.equal(h.S().conflicts.length, 0);
});

test("a photo the clinician just confirmed is current; an older report the same day asks, older days do not", () => {
  const h = loadIcu(); send(h, [K(4.0, "26-Dec-2026 09:00")]);
  h.ICU.ingestFromWard({ source: "ICU Snapshot", mapped: { k: 6.9 } }); assert.equal(h.S().labs.recent.k, 6.9);
  assert.equal(send(h, [K(4.6, "25-Dec-2026 09:00")]).conflicts, 0);
  assert.equal(send(h, [K(4.7, "28-Dec-2026 08:00")]).conflicts, 1); assert.equal(h.S().labs.recent.k, 6.9);
});

test("hospital dates: day first, with AM and PM", () => {
  const { ICU } = loadIcu(), t = (...a) => new Date(...a).getTime();
  assert.equal(ICU.parseWardDate("03/07/2026 14:05"), t(2026, 6, 3, 14, 5));
  assert.equal(ICU.parseWardDate("05-Sep-2026 02:30 PM"), t(2026, 8, 5, 14, 30));
  assert.equal(ICU.parseWardDate("05-Sep-2026 12:10 AM"), t(2026, 8, 5, 0, 10));
  assert.equal(ICU.parseWardDate("03-JUL-2026"), t(2026, 6, 3, 8, 0));
  assert.equal(ICU.parseWardDate("2026-07-03T08:15:00Z"), Date.parse("2026-07-03T08:15:00Z"));
  assert.equal(ICU.parseWardDate("nonsense"), null);
});

test("re-adding a patient to the board keeps what was charted and does not bring an old value back", async () => {
  const h = loadIcu(), add = (labs, bed) => h.ICU.addWardPatientToRoster({ patient: { name: "Asha", bed }, patientId: "A", source: "Ward Sync", labs });
  await add([K(6.8, "27-Dec-2026 18:30")], "4");
  const list = plain(h.roster()); list[0].state.infusions = [{ drug: "Insulin", dose: 2, unit: "U/h" }]; list[0].state.patient.weightKg = 55;
  h.store["stewardmd_icu_patients:docA"] = JSON.stringify(list);
  await add([K(4.1, "26-Dec-2026 09:10")], "7");
  const s = h.roster()[0].state;
  assert.equal(s.infusions.length, 1); assert.equal(s.patient.weightKg, 55); assert.equal(s.patient.bed, "7"); assert.equal(s.labs.recent.k, 6.8);
});
