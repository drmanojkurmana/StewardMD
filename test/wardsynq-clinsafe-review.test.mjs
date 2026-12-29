/* Gaps found in review of the alert and high-alert changes: observations charted in a consultation, or resent after the
 * first request was cut off, are checked like any others; a high-alert dose given with no connection is not lost; and the
 * starter list reads common Indian brands without calling ordinary dextrose saline hypertonic.
 *
 * node --test --import ./test/_appcheck-standin.mjs --experimental-test-module-mocks --experimental-sqlite test/wardsynq-clinsafe-review.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { H, sent, seedHospital as seedRaw, as, admittedPatient, registerDevice, ORG, DOCTOR, NURSE } from "./_wardsynq-alert-harness.mjs";
const { resetRateMemory } = await import("../functions/_wardsynq/rate-limit.js");
const { highAlertFor } = await import("../functions/_wardsynq/high-alert.js");
const { getRulePack } = await import("../functions/_wardsynq/rulepack.js");

const T = "tenant-wsq";
const seedHospital = (w) => { resetRateMemory(); return seedRaw({ alerts: { push: { enabled: true } }, ...(w || {}) }); };
const apns = () => sent.filter((s) => s.kind === "apns");
const HIGH = { rr: "22", spo2: "92", o2: true, sbp: "108", pulse: "112", temp: "35.5", tempUnit: "C", acvpu: "A" };

test("a high NEWS2 charted in a consultation pages, once, and the saved consultation says so", async () => {
  seedHospital();
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "a".repeat(64));
  const body = { orgId: ORG, encounterId: p.encounterId, patientId: p.patientId, vitals: [HIGH], recordedAt: new Date().toISOString(), idempotencyKey: "consult-1" };
  const r = await as(DOCTOR, "/ward/consultation", "POST", body);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.deterioration.paging.news2.state, "sent", JSON.stringify(r.deterioration));
  assert.equal(apns().length, 1);
  await as(DOCTOR, "/ward/consultation", "POST", body);
  assert.equal(apns().length, 1, "the same consultation sent twice pages once");
});

test("a consultation that charts no observations is not checked, and says nothing about paging", async () => {
  seedHospital();
  const p = await admittedPatient();
  const r = await as(DOCTOR, "/ward/consultation", "POST", { orgId: ORG, encounterId: p.encounterId, patientId: p.patientId, problems: [{ patientId: p.patientId, encounterId: p.encounterId, display: "Cough" }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.deterioration, undefined);
});

test("observations resent after the first request was cut off before the check still page", async () => {
  seedHospital();
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "b".repeat(64));
  const body = { orgId: ORG, encounterId: p.encounterId, patientId: p.patientId, vitals: HIGH, recordedAt: new Date().toISOString(), idempotencyKey: "vit-1" };
  // The write landed; the request ended before the check (its read of the loops never came back).
  const real = H.RECORD.byPatient;
  H.RECORD.byPatient = async function (t, type, id) { if (type === "CriticalResultLoop") throw new Error("cut off"); return real.call(H.RECORD, t, type, id); };
  let first;
  try { first = await as(NURSE, "/ward/vitals", "POST", body); } finally { H.RECORD.byPatient = real; }
  assert.equal(first.__status, 200, "a check that fails never fails the save");
  assert.ok(first.written > 0);
  assert.equal(first.deterioration.checked, false);
  assert.match(first.deterioration.say, /Nobody has been paged/);
  assert.equal(apns().length, 0);
  const again = await as(NURSE, "/ward/vitals", "POST", body);
  assert.equal(again.written, 0);
  assert.equal(again.deterioration.paging.news2.state, "sent", JSON.stringify(again));
  assert.equal(apns().length, 1);
  await as(NURSE, "/ward/vitals", "POST", body);
  assert.equal(apns().length, 1, "and once only");
});

test("starter list: Indian brands are matched, dextrose saline is not hypertonic saline, an oral route in words is oral", () => {
  const h = highAlertFor({}, getRulePack()), is = (drug, route) => h.matches({ drug, route });
  for (const d of ["Wosulin R", "Insugen N", "Ryzodeg", "Human Mixtard 30", "Lantus", "Fragmin", "LMWH", "Acitrom", "Morcontin 10", "Syntocinon"]) assert.equal(is(d, "SC"), true, d);
  for (const d of ["3% NaCl", "Sodium chloride 3%", "Hypertonic saline", "Dextrose 25%", "50% Dextrose", "D25"]) assert.equal(is(d, "IV"), true, d);
  for (const d of ["Dextrose 5% and Sodium chloride 0.9%", "Dextrose 5% Sodium chloride 0.45%", "5% Dextrose in 0.9% normal saline", "Sodium chloride 0.9%", "Dextrose 10%", "Human albumin 20%"]) assert.equal(is(d, "IV"), false, d);
  assert.equal(is("Labetalol", "Oral route"), false);
  assert.equal(is("Labetalol", "by mouth"), false);
  assert.equal(is("Labetalol", ""), true, "a route left blank still counts as an injection");
});

/* A dose charted with no connection. */
async function scanned(drug) {
  const p = await admittedPatient();
  const o = await as(DOCTOR, "/ward/medication-order", "POST", { orgId: ORG, order: { patientId: p.patientId, encounterId: p.encounterId, drug, dose: { value: 10, unit: "IU" }, route: "SC", frequency: "PRN" }, overrideReason: "test" });
  const now = new Date(); now.setSeconds(0, 0);
  const step = (action, extra, headers) => as(NURSE, "/ward/mar", "POST", { orgId: ORG, action, orderId: o.orderId, dueAt: now.toISOString(), patient: { id: p.patientId }, ...(extra || {}) }, headers);
  for (const a of ["verify", "dispense"]) assert.equal((await step(a)).written, 1, a);
  assert.equal((await step("scan", { scan: { patientBarcode: p.mrn, drugBarcode: drug, dose: { value: 10, unit: "IU" }, route: "SC" } })).written, 1, "scan");
  return step;
}
const OFFLINE = { "X-Offline-Created-At": new Date().toISOString() };

test("insulin given and charted with no connection is recorded, as given without a second person", async () => {
  seedHospital();
  const step = await scanned("Lantus");
  assert.equal((await step("administer")).__status, 409, "with a connection the nurse is still asked");
  const r = await step("administer", {}, OFFLINE);
  assert.equal(r.written, 1, JSON.stringify(r));
  const rec = await H.RECORD.latest(T, "MedicationAdministration", r.administrationId);
  assert.equal(rec.status, "administered");
  assert.match(rec.givenWithoutWitness.reason, /without a connection/);
});

test("the hospital's own list still refuses it offline", async () => {
  seedHospital({ highAlertDrugs: ["Insulin"] });
  const step = await scanned("Lantus");
  const r = await step("administer", {}, OFFLINE);
  assert.equal(r.__status, 409, JSON.stringify(r));
});

/* The consultation's saved panel, from the real ward.js. */
test("the saved consultation shows that nobody was paged", () => {
  const src = readFileSync(new URL("../ward.js", import.meta.url), "utf8");
  const from = src.indexOf("function pagingLines("), to = src.indexOf("function consultationResultView(");
  const ctx = vm.createContext({ ms: () => "", esc: (x) => String(x) });
  vm.runInContext(src.slice(from, to) + ";this.h=function(d){return pagingHtml(pagingLines(d));};", ctx);
  assert.match(ctx.h({ checked: true, paging: { news2: { paged: false, say: "Nobody has been paged." }, sepsis: { paged: null, say: "" } } }), /w-hint warn.*Nobody has been paged\./);
  assert.match(ctx.h({ checked: false, say: "Could not be checked." }), /warn.*Could not be checked\./);
  assert.equal(ctx.h(undefined), "");
});
