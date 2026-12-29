/* High-alert medicines: a starter list is in force while the hospital has set none, brands and combinations are read as
 * their generics, and a nurse who is alone is not stopped by a list nobody at the hospital chose.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/wardsynq-high-alert.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const { as, seedHospital, admittedPatient, H, ORG, DOCTOR, NURSE, ADMIN } = await import("./_wardsynq-alert-harness.mjs");
const { highAlertFor, HIGH_ALERT_STARTER } = await import("../functions/_wardsynq/high-alert.js");
const { getRulePack } = await import("../functions/_wardsynq/rulepack.js");
const { evaluateSignals } = await import("../functions/_wardsynq/surveillance.js");

const P = getRulePack();
const flagged = (cfg, drug, route) => highAlertFor(cfg, P).matches({ drug, route });

test("blank, absent and empty all mean the starter list; the hospital's own list replaces it", () => {
  for (const cfg of [undefined, {}, { highAlertDrugs: [] }, { highAlertDrugs: ["  "] }]) {
    assert.equal(highAlertFor(cfg, P).source, "starter");
    assert.equal(flagged(cfg, "Insulin"), true);
  }
  assert.equal(highAlertFor({ highAlertDrugs: ["Heparin"] }, P).source, "hospital");
  assert.equal(flagged({ highAlertDrugs: ["Heparin"] }, "Morphine", "IV"), false);
});

test("brands, salts, combinations and Indian names", () => {
  for (const d of ["Lantus", "Mixtard 30", "NovoRapid FlexPen", "Humulin 70/30", "Human Actrapid 40IU", "Huminsulin N", "Insulin glargine 100 IU/mL", "Tresiba", "Clexane 60mg", "Eliquis",
    "Nicoumalone", "Ultracet", "Glycomet GP 1", "Morphine sulphate", "Fentanyl citrate", "Methotrexate"]) assert.equal(flagged({}, d, "PO"), true, d);
  for (const d of ["Paracetamol", "Metformin", "Amoxicillin", "Phytomenadione", "Loperamide", "Pantoprazole"]) assert.equal(flagged({}, d, "IV"), false, d);
});

test("injection-only entries follow the route, and a missing route counts as an injection", () => {
  for (const d of ["Metoprolol", "Digoxin", "Potassium chloride", "Promethazine", "Lignocaine"]) {
    assert.equal(flagged({}, d, "IV"), true, d); assert.equal(flagged({}, d), true, d); assert.equal(flagged({}, d, "PO"), false, d); assert.equal(flagged({}, d, "Oral"), false, d);
  }
  assert.equal(flagged({}, "Dextrose 25%", "IV"), true); assert.equal(flagged({}, "D50", "IV"), true); assert.equal(flagged({}, "Dextrose 5%", "IV"), false);
  assert.equal(flagged({}, "Sodium chloride 3%", "IV"), true); assert.equal(flagged({}, "Hypertonic saline", "IV"), true); assert.equal(flagged({}, "Sodium chloride 0.9%", "IV"), false);
});

test("the hospital's entry reaches the brand and the combination, and still matches as text", () => {
  assert.equal(flagged({ highAlertDrugs: ["Insulin"] }, "Lantus"), true);
  assert.equal(flagged({ highAlertDrugs: ["Tramadol"] }, "Ultracet"), true);
  assert.equal(flagged({ highAlertDrugs: ["Opioids"] }, "Fentanyl", "TD"), true);
  assert.equal(flagged({ highAlertDrugs: ["POTCHLOR"] }, "Potchlor syrup"), true);
  assert.equal(flagged({ highAlertDrugs: ["Heparin"] }, "Warfarin"), false);
});

const ready = async (drug, unit, route) => {
  const p = await admittedPatient();
  const o = await as(DOCTOR, "/ward/medication-order", "POST", { orgId: ORG, order: { patientId: p.patientId, encounterId: p.encounterId, drug, dose: { value: 10, unit }, route, frequency: "PRN" }, overrideReason: "test" });
  assert.equal(o.written, 1, JSON.stringify(o));
  const now = new Date(); now.setSeconds(0, 0);
  const dueAt = now.toISOString();   // an as-needed order: the dose starts now
  const step = (action, extra) => as(NURSE, "/ward/mar", "POST", { orgId: ORG, action, orderId: o.orderId, dueAt, patient: { id: p.patientId }, ...(extra || {}) });
  for (const a of ["verify", "dispense"]) { const r = await step(a); assert.equal(r.written, 1, a + JSON.stringify(r)); }
  const sc = await step("scan", { scan: { patientBarcode: p.mrn, drugBarcode: drug, dose: { value: 10, unit }, route } });
  assert.equal(sc.written, 1, "scan " + JSON.stringify(sc));
  return step;
};

test("starter list at the bedside: asked for a second person, and one nurse alone goes on with a reason kept on the record", async () => {
  seedHospital();
  const step = await ready("Lantus", "IU", "SC");
  const no = await step("administer");
  assert.equal(no.__status, 409); assert.equal(no.reasons[0].code, "WITNESS_REQUIRED"); assert.equal(no.reasons[0].aloneAllowed, true);
  const blank = await step("administer", { aloneReason: "   " });
  assert.equal(blank.__status, 409, "a blank reason is not a reason");
  const yes = await step("administer", { aloneReason: "Only nurse on night duty" });
  assert.equal(yes.written, 1, JSON.stringify(yes));
  const rec = await H.RECORD.latest("tenant-wsq", "MedicationAdministration", yes.administrationId);
  assert.equal(rec.status, "administered"); assert.equal(rec.witnessedBy, null);
  assert.equal(rec.givenWithoutWitness.reason, "Only nurse on night duty"); assert.equal(rec.givenWithoutWitness.by, yes.administeredBy);
  assert.match(rec.audit[rec.audit.length - 1].reason, /without a second person/);
});

test("the hospital's own list: the witness is absolute, whatever reason is sent", async () => {
  seedHospital({ highAlertDrugs: ["Insulin"] });
  const step = await ready("Lantus", "IU", "SC");
  const r = await step("administer", { aloneReason: "Only nurse on night duty" });
  assert.equal(r.__status, 409); assert.equal(r.reasons[0].code, "WITNESS_REQUIRED"); assert.equal(r.reasons[0].aloneAllowed, undefined);
});

test("an ordinary medicine needs nobody", async () => {
  seedHospital();
  const step = await ready("Amoxicillin", "mg", "PO");
  const r = await step("administer");
  assert.equal(r.written, 1, JSON.stringify(r)); assert.equal(r.givenWithoutWitness, undefined);
});

test("surveillance: an overdue insulin dose is a signal with no hospital list", () => {
  const schedule = { due: [{ orderId: "o1", dueAt: "2026-12-28T04:00:00.000Z", drug: "Lantus", overdue: true, status: null }] };
  const r = evaluateSignals({ patientId: "p", observations: [], schedule, orders: [], verifications: [], nowMs: Date.parse("2026-12-28T10:00:00Z"), tasks: [], cfg: {}, rulePack: P });
  assert.equal(r.signals.filter((s) => s.ruleId === "high-alert-dose-overdue").length, 1);
});

test("Admin is told what a blank list does", async () => {
  seedHospital();
  const r = await as(ADMIN, `/org/clinical-settings?orgId=${ORG}`);
  assert.equal(r.__status, 200, JSON.stringify(r));
  assert.deepEqual(r.settings.highAlertDrugs, []);
  assert.match(r.whenBlank.highAlertDrugs, /starter list.*not yet signed off/);
  assert.ok(HIGH_ALERT_STARTER.items.every((i) => r.whenBlank.highAlertDrugs.includes(i.label.toLowerCase())));
});

test("the ward screen: the refusal becomes one question, and the reason goes back with the same dose", async () => {
  const sent = [], answers = [{ ok: false, error: "refused", action: "administer", reasons: [{ code: "WITNESS_REQUIRED", aloneAllowed: true, message: "High-alert medicine: check." }] }, { ok: true, written: 1, to: "administered" }];
  const node = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, focus() {}, addEventListener() {}, contains: () => false, querySelector: () => null, querySelectorAll: () => [], innerHTML: "" });
  const nodes = {};
  const sb = { navigator: { onLine: true }, location: { hash: "" }, localStorage: { getItem: () => "", setItem() {} }, setTimeout, clearTimeout, console, Promise, crypto: globalThis.crypto,
    fetch: async (u, o) => { if (/\/ward\/mar$/.test(u) && o.method === "POST") { sent.push(JSON.parse(o.body)); return { json: async () => answers.shift() }; } return { json: async () => ({ ok: false }) }; },
    document: { getElementById: (id) => (/^wW/.test(id) ? null : (nodes[id] ||= node())), createElement: node, addEventListener() {}, body: node(), documentElement: {}, querySelector: () => null, querySelectorAll: () => [], activeElement: null } };
  sb.window = sb; vm.createContext(sb);
  vm.runInContext(readFileSync(new URL("../ward.js", import.meta.url), "utf8"), sb);
  const W = sb.WARD, wait = () => new Promise((r) => setTimeout(r, 20));
  Object.assign(W._st, { orgId: "o", view: "chart", sel: { patientId: "p1", encounterId: "e1" }, due: [{ orderId: "ord", drug: "Lantus", dueAt: "2026-12-28T10:00:00.000Z", status: "scanned" }] });
  W._dispatch("mar:administer|0"); await wait();
  assert.equal(sent.length, 1); assert.ok(W._st.ask, "asked, not dead-ended");
  assert.match(W._render(W._st), /Lantus[\s\S]*High-alert medicine: check\./);
  W._st.ask.values.reason = "Only nurse on duty";
  W._dispatch("askok"); await wait();
  assert.equal(sent[1].aloneReason, "Only nurse on duty"); assert.equal(sent[1].dueAt, sent[0].dueAt); assert.equal(sent[1].orderId, "ord");
});
