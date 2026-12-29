/* The dose table holds limits for a handful of drugs. An order for any other drug came back with no dose finding, which
 * reads as a dose within limits. It now says "No dose limit held for <drug>: dose not checked", on the check, on the order
 * and on the screen, without blocking the order or asking for a reason.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/wardsynq-dose-not-checked.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const { as, seedHospital, admittedPatient, H, ORG, DOCTOR } = await import("./_wardsynq-alert-harness.mjs");
const { getRulePack } = await import("../functions/_wardsynq/rulepack.js");
const { doseLimitsNotHeld } = await import("../wardsynq/wardsynq-safety.js");

test("which drugs have no limit, by name; a drug with one is not named", () => {
  const said = (drug) => doseLimitsNotHeld(getRulePack(), { drug }).map((f) => f.message);
  for (const drug of ["Morphine", "Insulin glargine", "Human Actrapid", "Zzz unknown"]) assert.deepEqual(said(drug), [`No dose limit held for ${drug}: dose not checked.`]);
  for (const drug of ["Paracetamol", "Digoxin", "Ibuprofen"]) assert.deepEqual(said(drug), []);
  assert.match(said("Morphine + Paracetamol")[0], /^No dose limit held for .*morphine.* in Morphine \+ Paracetamol/);
  assert.equal(said("Paracetamol + Zzz")[0], "No dose limit held for every ingredient in Paracetamol + Zzz: that part of the dose was not checked.");
});

test("ordering morphine: said on the check, not blocked, no reason asked, kept on the order", async () => {
  seedHospital();
  const p = await admittedPatient();
  const order = { patientId: p.patientId, encounterId: p.encounterId, drug: "Morphine", dose: { value: 500, unit: "mg" }, route: "IV", frequency: "OD" };
  const c = await as(DOCTOR, "/ward/medication-order", "POST", { orgId: ORG, order, checkOnly: true });
  assert.equal(c.__status, 200, JSON.stringify(c));
  assert.equal(c.safety.coverage[0].message, "No dose limit held for Morphine: dose not checked.");
  assert.ok(![...c.safety.blocks, ...c.safety.overridables].some((f) => /DOSE_LIMIT_NOT_HELD/.test(f.code)), "not a finding that needs a reason");
  const r = await as(DOCTOR, "/ward/medication-order", "POST", { orgId: ORG, order, overrideReason: "test" });
  assert.equal(r.written, 1, JSON.stringify(r));
  const saved = await H.RECORD.latest("tenant-wsq", "MedicationOrder", r.orderId);
  assert.ok(saved.safetyAtOrder.coverage.some((f) => f.code === "DOSE_LIMIT_NOT_HELD"));
  const q = await as(DOCTOR, "/ward/medication-order", "POST", { orgId: ORG, order: { ...order, drug: "Paracetamol", route: "PO" }, checkOnly: true });
  assert.ok(!q.safety.coverage.some((f) => f.code === "DOSE_LIMIT_NOT_HELD"));
});

test("the prescriber's screens show it as Not checked", () => {
  const sb = { navigator: {}, location: { hash: "" }, localStorage: { getItem: () => "", setItem() {} }, setTimeout, clearTimeout, console, Promise, fetch: async () => ({ json: async () => ({}) }),
    document: { getElementById: () => null, createElement: () => ({ style: {}, classList: { add() {} }, appendChild() {}, setAttribute() {} }), addEventListener() {}, body: { appendChild() {} }, querySelector: () => null, querySelectorAll: () => [] } };
  sb.window = sb; vm.createContext(sb);
  vm.runInContext(readFileSync(new URL("../ward.js", import.meta.url), "utf8"), sb);
  const W = sb.WARD, msg = "No dose limit held for Morphine: dose not checked.";
  const sel = { patientId: "p1", encounterId: "e1", name: "T", ward: "A" };
  const safety = { checked: true, blocks: [], overridables: [], warnings: [], findings: [], coverage: [{ code: "DOSE_LIMIT_NOT_HELD", message: msg }] };
  const con = W._render({ ...W._st, view: "consultation", sel, templates: [], consultationResult: { ok: true, written: 1, results: [{ piece: "medications", ok: true, safety }] } });
  assert.match(con, /Not checked<\/b> <span lang="en">No dose limit held for Morphine/);
});
