/* Outpatient prescribing uses the ward's order check (dose, route, frequency, allergies, renal, current medicines). A
 * serious finding, or a check that could not run, needs a recorded reason, on the screen and again on the server. Nothing
 * found needs nothing.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/wardsynq-opd-rx-check.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { as, seedHospital, H, ORG, DOCTOR } = await import("./_wardsynq-alert-harness.mjs");
const { doseFromText, shapeOpdVerdict, opdRefusal } = await import("../functions/_wardsynq/opd-rx-check.js");

let n = 0;
async function visit(allergy) {
  n++;
  const reg = await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Opd Test", mobile: "98765055" + String(n).padStart(2, "0"), gender: "male", ageYears: 40 });
  const sid = (await as(DOCTOR, "/session?hospitalId=" + ORG)).session.id;
  const tid = (await as(DOCTOR, "/ticket", "POST", { sessionId: sid, name: "Opd Test", mobile: "98765055" + String(n).padStart(2, "0"), mrn: reg.mrn, visitType: "new" })).ticket.id;
  if (allergy) await as(DOCTOR, "/timeline", "POST", { sessionId: sid, ticketId: tid, kind: "assessment", text: "A", vals: { provisional_diagnosis: "URTI", Known_allergies_details: allergy } });
  const rx = (name, x) => ({ drugId: "D-" + name.replace(/\W+/g, "-"), name, generic: name, drugCodeSystem: "wardsynq-tariff", route: "oral", frequency: "TDS", duration: "3 days", qty: "9", ...(x || {}) });
  return { rx, check: (r) => as(DOCTOR, "/rx-safety", "POST", { sessionId: sid, ticketId: tid, rx: r }),
    save: (r, overrideReason) => as(DOCTOR, "/timeline", "POST", { sessionId: sid, ticketId: tid, kind: "medication", text: "Rx", rx: r, overrideReason }),
    orders: async () => (await H.RECORD.byPatient("tenant-wsq", "MedicationOrder", reg.wardsynq.patientId)) || [] };
}

test("nothing found: no reason, written, with what was checked kept on the order", async () => {
  seedHospital(); const v = await visit(), r = v.rx("Paracetamol 500mg", { doseText: "500 mg" });
  const c = await v.check(r);
  assert.equal(c.safety.needsReason, false, JSON.stringify(c.safety)); assert.equal(c.safety.hardStop, false);
  const s = await v.save(r);
  assert.equal(s.__status, 200, JSON.stringify(s));
  const o = (await v.orders())[0];
  assert.deepEqual(o.dose, { value: 500, unit: "mg" }); assert.equal(o.safetyAtOrder.checked, true); assert.equal(o.safetyAtOrder.reason, undefined);
});

test("no dose typed: said as not checked, and no reason asked; a tablet count is not a dose", async () => {
  seedHospital(); const v = await visit();
  for (const doseText of ["", "1 tab"]) {
    const c = await v.check(v.rx("Paracetamol 500mg", { doseText }));
    assert.equal(c.safety.needsReason, false, JSON.stringify(c.safety));
    assert.match(c.safety.coverage[0].message, /not compared with any dose limit/);
  }
  assert.equal(doseFromText("1 tab"), null); assert.equal(doseFromText("500"), null); assert.equal(doseFromText("500-1000 mg"), null); assert.deepEqual(doseFromText("0.5 g"), { value: 0.5, unit: "g" });
});

test("an allergy: refused by the server without a reason, whatever the screen did; the reason is kept with the name", async () => {
  seedHospital(); const v = await visit("Penicillin - rash"), r = v.rx("Amoxicillin", { doseText: "500 mg" });
  assert.equal((await v.check(r)).safety.needsReason, true);
  const no = await v.save(r);
  assert.equal(no.__status, 409); assert.equal(no.wardsynq.error, "safety_reason_required"); assert.equal((await v.orders()).length, 0);
  assert.equal((await v.save(r, "   ")).__status, 409, "blank is not a reason");
  const yes = await v.save(r, "Tolerated amoxicillin last year");
  assert.equal(yes.__status, 200, JSON.stringify(yes));
  const o = (await v.orders())[0];
  assert.equal(o.safetyAtOrder.reason, "Tolerated amoxicillin last year"); assert.equal(o.safetyAtOrder.acknowledgedBy, o.prescriberId);
  assert.ok(o.safetyAtOrder.findings.some((f) => /ALLERGY/.test(f.code)));
});

test("dose and frequency are checked now, and a dose above an absolute ceiling is refused with any reason", async () => {
  seedHospital(); const v = await visit(), r = v.rx("Paracetamol", { doseText: "4 g" });
  const c = await v.check(r);
  assert.equal(c.safety.hardStop, true, JSON.stringify(c.safety.findings));
  const s = await v.save(r, "because");
  assert.equal(s.__status, 409); assert.equal(s.wardsynq.error, "safety_hard_stop"); assert.equal((await v.orders()).length, 0);
  assert.equal((await v.check(v.rx("Paracetamol", { doseText: "1 g", frequency: "Q4H" }))).safety.hardStop, true, "6 g a day");
});

test("a drug with no dose limit says so and needs nothing; a medicine it does not know needs a reason", async () => {
  seedHospital(); const v = await visit();
  const c = await v.check(v.rx("Cetirizine", { doseText: "10 mg", frequency: "OD" }));
  assert.equal(c.safety.needsReason, false); assert.ok(c.safety.coverage.some((f) => f.message === "No dose limit held for Cetirizine: dose not checked."));
  const u = v.rx("Zzqx unknown");
  assert.equal((await v.check(u)).safety.needsReason, true);
  assert.equal((await v.save(u)).__status, 409); assert.equal((await v.save(u, "Herbal, patient's own")).__status, 200);
});

test("a repeat of last month's prescription is said, not stopped", async () => {
  seedHospital(); const v = await visit(), r = v.rx("Metformin", { doseText: "500 mg", frequency: "BD" });
  assert.equal((await v.save(r)).__status, 200);
  const again = await v.check({ ...r, drugId: "OTHER-PACK" });
  assert.equal(again.safety.needsReason, false, JSON.stringify(again.safety.findings));
  assert.ok(again.safety.findings.some((f) => f.code === "SAME_DRUG_ACTIVE" && f.disposition === "warn"));
});

test("allergies that could not be read: refused without a reason, recorded as not checked with one", async () => {
  seedHospital(); const v = await visit(), r = v.rx("Paracetamol", { doseText: "500 mg" });
  const real = H.RECORD.byPatient.bind(H.RECORD);
  H.RECORD.byPatient = (t, type, ...x) => (type === "AllergyIntolerance" ? Promise.reject(new Error("down")) : real(t, type, ...x));
  const no = await v.save(r);
  assert.equal(no.__status, 409); assert.equal(no.wardsynq.error, "safety_check_not_run");
  assert.equal((await v.save(r, "Record down, asked the patient: none")).__status, 200);
  H.RECORD.byPatient = real;
  const o = (await v.orders())[0];
  assert.equal(o.safetyAtOrder.checked, false); assert.equal(o.safetyAtOrder.continuedWithoutCheck.reason, "Record down, asked the patient: none");
});

test("pure: a missing verdict is a check that did not run", () => {
  assert.equal(opdRefusal(null, "").error, "safety_check_not_run");
  assert.equal(shapeOpdVerdict({ blocks: [], overridables: [], warnings: [], hardStops: [], coverage: [] }).needsReason, false);
});

/* ---- the screen ---- */
function screen(safety, typed) {
  const log = { posts: [], confirms: 0, prompts: [], checks: [] }, win = {};
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {} });
  const doc = { getElementById: () => null, createElement: el, body: { appendChild() {} }, documentElement: el(), addEventListener() {}, head: { appendChild() {} }, querySelectorAll: () => [] };
  const ls = { getItem: () => null, setItem() {}, removeItem() {} };
  win.confirm = () => { log.confirms++; return true; };
  win.prompt = (m) => { log.prompts.push(m); return typed; };
  win.SMD_AUTH = { currentUser: { getIdToken: async () => "t" } };
  win.fetch = async (u, o) => {
    if (/rx-safety/.test(u)) { log.checks.push([u, JSON.parse(o.body)]); if (!safety) throw new Error("offline"); return { ok: true, status: 200, json: async () => ({ ok: true, safety }) }; }
    if (/\/api\/queue\/timeline$/.test(u)) log.posts.push(JSON.parse(o.body));
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  new Function("window", "document", "location", "localStorage", "fetch", "confirm", readFileSync(new URL("../opd-emr.js", import.meta.url), "utf8"))(win, doc, { hostname: "example.test", search: "" }, ls, win.fetch, win.confirm);
  const s = win.OPDEMR._state();
  Object.assign(s, { source: "wardsynq", ticketId: "T1", sessionId: "S1", patient: { name: "A", mrn: "MR1" }, medDraft: { drug: { id: "D1", name: "Amoxicillin" }, dose: "500 mg", route: "Oral", qty: "15", frequency: "TDS" } });
  return { log, go: () => new Promise((r) => win.OPDEMR._submitPrescribe((ok, why) => r({ ok, why }))) };
}
const V = (x) => ({ unapproved: true, unresolvedDrug: false, findings: [], coverage: [], ...x });

test("the screen sends the whole draft in the body, and asks nothing more when nothing is found", async () => {
  const s = screen(V());
  assert.equal((await s.go()).ok, true);
  assert.equal(s.log.checks[0][0].includes("Amoxicillin"), false, "no drug or visit in the address");
  assert.equal(s.log.checks[0][1].rx.doseText, "500 mg"); assert.equal(s.log.checks[0][1].rx.frequency, "TDS");
  assert.equal(s.log.prompts.length, 0); assert.equal(s.log.confirms, 1); assert.equal(s.log.posts[0].rx.doseText, "500 mg"); assert.equal(s.log.posts[0].overrideReason, undefined);
});

test("the screen: a serious finding or a check that did not run needs a typed reason, which is sent", async () => {
  const finding = V({ needsReason: true, findings: [{ code: "ALLERGY_CLASS", disposition: "block", message: "Amoxicillin belongs to penicillins" }] });
  for (const safety of [finding, V({ degraded: true }), V({ unresolvedDrug: true }), null]) {
    const no = screen(safety, "  ");
    assert.equal((await no.go()).ok, false); assert.equal(no.log.posts.length, 0); assert.equal(no.log.prompts.length, 1);
    const yes = screen(safety, "Benefit outweighs risk");
    assert.equal((await yes.go()).ok, true); assert.equal(yes.log.posts[0].overrideReason, "Benefit outweighs risk");
  }
  const stop = screen(V({ hardStop: true, findings: [{ code: "DOSE_ABSOLUTE_CEILING", disposition: "block", message: "Too much." }] }), "x");
  assert.match((await stop.go()).why, /Not prescribed\. Too much\./); assert.equal(stop.log.posts.length, 0);
});
