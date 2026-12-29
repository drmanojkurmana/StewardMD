/* A child's critical result is judged with the child's limits as well as the adult ones, and a patient whose age is not
 * known with all of them. Through the real router: register, admit, order, collect, release.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/wardsynq-critical-children.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
const { as, seedHospital, releasePotassium, ORG, DOCTOR, WARD } = await import("./_wardsynq-alert-harness.mjs");
const { classifyFor, limitsFor, PAEDIATRIC_CRITICAL_LIMITS, DEFAULT_CRITICAL_LIMITS } = await import("../functions/_wardsynq/critical-results.js");

const NOW = "2026-12-28T10:00:00Z", T = limitsFor(null);
const Na = (value, x) => ({ code: "2951-2", value, unit: "mmol/L", ...x });
const K = (value) => ({ code: "2823-3", value, unit: "mmol/L" });
const child = { ageYears: 6 }, adult = { ageYears: 60 }, neonate = { ageDays: 5, gestationalAgeWeeks: 39 };

test("a child is judged by the child's limits, an adult is not", () => {
  const h = classifyFor(Na(157), T, child, NOW);
  assert.equal(h.critical, true); assert.equal(h.limitBand, "child"); assert.deepEqual(h.bound, { side: "high", limit: 156 });
  assert.equal(classifyFor(Na(157), T, adult, NOW), null);
  assert.equal(classifyFor(Na(140), T, child, NOW), null, "a normal result opens nothing");
  assert.equal(classifyFor({ code: "718-7", value: 9.5, unit: "g/dL" }, T, neonate, NOW).limitBand, "neonate");
  assert.equal(classifyFor({ code: "718-7", value: 9.5, unit: "g/dL" }, T, child, NOW), null, "a neonatal row is for neonates only");
});

test("an unsigned child's limit adds an alert and never removes one", () => {
  // Neonatal potassium is published as 7.8; the ward is still told at the adult 6.2 until a laboratory signs.
  const h = classifyFor(K(6.5), T, neonate, NOW);
  assert.equal(h.critical, true); assert.equal(h.limitBand, "adult");
  // The hospital's own limit is kept too.
  assert.equal(classifyFor(K(5.6), limitsFor({ "2823-3": { unit: "mmol/L", low: 3, high: 5.5 } }), child, NOW).critical, true);
});

test("age not known: critical under any limits, and it says so", () => {
  for (const p of [null, {}, { ageYears: 0 }, { dob: "0000-00-00" }]) {
    const h = classifyFor(Na(157), T, p, NOW);
    assert.equal(h.critical, true, JSON.stringify(p)); assert.equal(h.ageUnknown, true);
  }
  assert.equal(classifyFor(Na(140), T, null, NOW), null);
});

test("the laboratory's own flag and an uncomparable unit work at every age", () => {
  for (const p of [child, adult, neonate, null]) {
    assert.equal(classifyFor(Na(140, { sourceCritical: true }), T, p, NOW).basis, "lab");
    assert.equal(classifyFor(Na(140, { unit: "g/dL" }), T, p, NOW).uncomparable, true);
  }
});

test("every child's row is in the unit of the adult row it stands beside", () => {
  for (const [code, rows] of Object.entries(PAEDIATRIC_CRITICAL_LIMITS)) for (const r of rows) assert.equal(r.unit, DEFAULT_CRITICAL_LIMITS[code].unit, code);
});

test("released on the ward: the child's sodium opens a loop, the same value in an adult does not", async () => {
  seedHospital();
  let bed = 30;
  const admit = async (ageYears) => {
    const reg = await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Crit Test", mobile: "98765044" + (++bed), gender: "female", ageYears });
    const adm = await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG, mrn: reg.mrn, ward: WARD, bed: String(bed) });
    return { patientId: adm.patientId, encounterId: adm.encounterId };
  };
  const c = await releasePotassium(await admit(6), 157, 0, "Sodium"), a = await releasePotassium(await admit(60), 157, 0, "Sodium");
  assert.equal(c.criticalCheck.opened, 1, JSON.stringify(c.criticalCheck));
  assert.equal(c.criticalCheck.loops[0].limitBand, "child");
  assert.equal(a.criticalCheck.checked, true); assert.equal(a.criticalCheck.opened, 0, JSON.stringify(a.criticalCheck));
});
