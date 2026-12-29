/* The creatinine that fills the carboplatin calculator, and lab reads that failed. Real ghis-ward.js. */
import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadWard, json, settle } from "./helpers/ghis-ward-vm.mjs";

// orders: [date, tests | null (the report fails), extra detail fields]
function ward(orders, more = {}) {
  return loadWard({ ...more, storage: { "ghis_token:u1": "g1" }, fetch: (u) => {
    if (/\/lab\?/.test(u)) return orders === null ? json({ error: "parse" }) : json({ orders: orders.map((o, i) => ({ renderId: "r" + i, episodeId: "E", orderDate: o[0], serviceName: (o[2] && o[2].service) || "RFT" })) });
    const m = /lab-detail\?renderId=r(\d+)/.exec(u); if (!m) return json({}, 404);
    const o = orders[+m[1]];
    return o[1] === null ? Promise.reject(new Error("net")) : json({ tests: o[1], ...(o[2] || {}) });
  } });
}
const cr = (result, units = "mg/dL", test = "Serum Creatinine", x = {}) => ({ test, result, units, ...x });
const pick = async (orders) => (await ward(orders).w.GHIS.latestLabsFor("MR1")).labs;

test("newest by date, not by text", async () => {
  const l = await pick([["31-JAN-2026 09:00", [cr("0.8")]], ["03-JUL-2026 08:30", [cr("2.4")]], ["28-JUN-2026 08:30", [cr("1.1")]]]);
  assert.equal(l.creatinine, 2.4); assert.equal(l.creatinineDate, "03-JUL-2026 08:30"); assert.equal(l.creatinineUnit, "mg/dL");
});

test("urine, ratio, clearance, 24 h and fluid creatinine are never used", async () => {
  const bad = ["Urine Creatinine", "Creatinine, Urine (Spot)", "Albumin/Creatinine Ratio", "Protein : Creatinine", "Creatinine Clearance", "24 Hrs Creatinine", "Creatinine - Ascitic Fluid", "BUN/Creatinine", "eGFR (Creatinine)", "Creatine Kinase"];
  for (const t of bad) assert.deepEqual([(await pick([["03-JUL-2026 08:30", [cr("9.9", "mg/dL", t)]]])).creatinine, t], [undefined, t]);
  const l = await pick([["02-JUL-2026 08:30", [cr("1.2")]], ["03-JUL-2026 08:30", bad.map((t) => cr("9.9", "mg/dL", t))]]);
  assert.equal(l.creatinine, 1.2);
  assert.equal((await pick([["03-JUL-2026 08:30", [cr("80", "mg/dL", "Creatinine")], { sampleType: "Urine" }]])).creatinine, undefined, "the specimen says urine");
  assert.equal((await pick([["03-JUL-2026 08:30", [cr("20", "mg/dL", "Creatinine")], { service: "24 HR URINE PROTEIN" }]])).creatinine, undefined, "the order says urine");
  for (const t of ["CREATININE", "S.Creatinine", "Creatinine (Jaffe)", "Creatinine, Serum:"]) assert.equal((await pick([["03-JUL-2026 08:30", [cr("1.3", "mg/dl", t)]]])).creatinine, 1.3, t);
});

test("umol/L is converted, an unclear unit gives nothing", async () => {
  for (const u of ["umol/L", "µmol/L", "μmol/l", "micromol/L"]) assert.equal((await pick([["03-JUL-2026", [cr("88.4", u)]]])).creatinine, 1, u);
  for (const [v, u, x] of [["88", ""], ["1.0", ""], ["1.0", "mmol/L"], ["1.0", "g/L"], ["106", "mg/dL"], ["<0.5", "mg/dL"], ["1,2", "mg/dL"], ["1.0", "", { high: 115 }]]) {
    const l = await pick([["01-JUL-2026", [cr("0.7")]], ["03-JUL-2026", [cr(v, u, undefined, x)]]]);
    assert.equal(l.creatinine, undefined, v + " " + u + ": must not fall back to the older 0.7"); assert.equal(l.creatinineReason, "unit");
  }
  assert.equal((await pick([["03-JUL-2026", [cr("1.0", "", undefined, { high: 1.3 })]]])).creatinine, 1, "the lab's own range is a mg/dL range");
});

test("an undated or ambiguous date, or two results at one time, gives nothing", async () => {
  for (const d of ["", "n/a", "03/07/2026", "31-FEB-2026", "03-JUL-2999"]) assert.equal((await pick([["01-JUL-2026", [cr("0.7")]], [d, [cr("1.9")]]])).creatinineReason, "undated", d);
  assert.equal((await pick([["25/07/2026 08:00", [cr("1.9")]], ["2026-07-24T08:00:00Z", [cr("0.7")]]])).creatinine, 1.9);
  assert.equal((await pick([["03-JUL-2026 08:30", [cr("0.7")]], ["03-JUL-2026 08:30", [cr("1.9")]]])).creatinineReason, "conflict");
  assert.equal((await pick([["03-JUL-2026 01:30 PM", [cr("1.5")]], ["03-JUL-2026 11:30 AM", [cr("0.7")]]])).creatinine, 1.5);
});

test("a newer report that did not load blocks the older creatinine; an older one does not", async () => {
  assert.equal((await pick([["04-JUL-2026", null], ["03-JUL-2026", [cr("0.7")]]])).creatinineReason, "unread");
  assert.equal((await pick([["03-JUL-2026", [cr("0.7")]], ["01-JUN-2026", null]])).creatinine, 0.7);
});

test("a failed list is a failure, never an empty list", async () => {
  await assert.rejects(ward(null).w.GHIS.fetchLabTests("MR1"));
  await assert.rejects(ward(null).w.GHIS.latestLabsFor("MR1"));
});

test("the patient screen says how many reports failed, with a retry", async () => {
  const h = ward([["04-JUL-2026", null], ["03-JUL-2026", [{ test: "Sodium", result: "140", units: "mEq/L" }]], ["02-JUL-2026", null]]);
  h.w.GHIS.openLab("E", "MR1", "Pt"); await settle();
  assert.match(h.html("ghisTrendSection"), /2 of 3 lab reports could not be loaded/);
  assert.match(h.html("ghisTrendSection"), /Retry/); assert.match(h.html("ghisTrendSection"), /Sodium/);
  const g = ward(null); g.w.GHIS.openLab("E", "MR1", "Pt"); await settle();
  assert.match(g.html("ghisTrendSection"), /could not be loaded/); assert.doesNotMatch(g.html("ghisLabSection"), /No lab orders/);
});

test("adding to a unit and syncing to ICU report the labs that failed", async () => {
  const ICU = { addWardPatientToRoster: () => Promise.resolve({}), currentUnitLabel: () => "ICU 1", ingestFromWard: () => ({ mappedLabs: 1 }), open() {}, imagingOn: () => false };
  const orders = [["04-JUL-2026", null], ["03-JUL-2026", [cr("1.0")]]];
  let h = ward(orders, { ICU }); await h.w.GHIS.addToDashboard("E", "MR1", "Pt");
  assert.match(h.toasts.join("|"), /1 of 2 lab reports could not be loaded/);
  h = ward(orders, { ICU }); h.w.GHIS.loadIntoICU("MR1"); await settle();
  assert.match(h.toasts.join("|"), /ICU synced.*1 of 2 lab reports could not be loaded/);
  h = ward(null, { ICU }); h.w.GHIS.loadIntoICU("MR1"); await settle();
  assert.match(h.toasts.join("|"), /Labs could not be loaded/);
});

test("more than 25 orders that cannot be put in date order: an unread one may be the newest, so no value", async () => {
  const old = Array.from({ length: 25 }, (_, i) => ["01-JUN-2026", [cr("0.7")]]);
  assert.equal((await pick([...old, ["03-JUL-2026", [cr("2.9")]]])).creatinine, 2.9, "sortable: the newest is read");
  const l = await pick([["", []], ...old, ["03-JUL-2026", [cr("2.9")]]]);
  assert.equal(l.creatinine, undefined); assert.equal(l.creatinineReason, "unread");
});

test("the Calvert form is emptied, not left with the last patient's creatinine", () => {
  const src = readFileSync(new URL("../oncotree.js", import.meta.url), "utf8");
  const from = src.indexOf("G.GHIS.latestLabsFor(pk.patientId).then(function (res) {"), body = src.slice(src.indexOf("{", from) + 1, src.indexOf("}).catch(", from));
  const inputs = { scr: { value: "0.6" }, age: { value: "" }, sex: { value: "" }, weight: { value: "92" } }, toasts = [], st = { calcFetchSeq: 3, ctx: { serumCreatinine: 0.6 } };
  const run = new Function("res", "D", "st", "pk", "G", "updateCalvertCalc", "mySeq", body);
  run({ patient: { age: 20 }, labs: { creatinine: 0.5 } }, { querySelector: () => { throw new Error("a late answer for an earlier patient was used"); } }, st, { name: "A", patientId: "1" }, {}, () => {}, 2);
  run({ patient: { age: 70 }, labs: { creatinineReason: "unit" } },
    { querySelector: (q) => inputs[(/='(\w+)'/.exec(q) || [])[1]] || null }, st, { name: "B", patientId: "2" }, { toast: (m) => toasts.push(m) }, () => {}, 3);
  assert.equal(inputs.weight.value, "", "the last patient's weight is not this patient's"); assert.match(toasts[0], /Enter the weight/);
  assert.equal(inputs.scr.value, ""); assert.equal("serumCreatinine" in st.ctx, false); assert.match(toasts[0], /unit is unclear\. Enter it manually/);
});

test("a blank creatinine, weight or age gives no carboplatin dose, never one from an example value", () => {
  const src = readFileSync(new URL("../oncotree.js", import.meta.url), "utf8");
  const code = src.slice(src.indexOf("  var CALC_MISSING ="), src.indexOf("  // ---- shell + paint"));
  const G = { SMD_ONCO_ORGAN_DOSE: createRequire(import.meta.url)("../onco-organ-dose.js") };
  const make = (D) => new Function("G", "D", "ms", "esc", "round2", code + "; return { html: calvertCalcHtml, update: updateCalvertCalc };")(
    G, D, () => "", (v) => String(v), (v) => (v == null || isNaN(v) ? "-" : Math.round(v * 100) / 100));
  const doseIn = (h) => /id="otCalcDoseVal">([^ ]+) /.exec(h)[1];
  assert.equal(doseIn(make(null).html({ patient: { patientId: "2", age: 60, sex: "female", weightKg: 60 } })), "-", "opened again for a patient with no creatinine");
  assert.ok(Number(doseIn(make(null).html({ patient: { patientId: "2", age: 60, sex: "female", weightKg: 60, creatinine: 1 } }))) > 0);
  assert.ok(Number(doseIn(make(null).html({}))) > 0, "the empty example calculator still shows its example");
  const inputs = { age: "60", sex: "male", weight: "70", scr: "", auc: "5" }, out = {};
  const D = { querySelector: () => ({ querySelector: (q) => ({ value: inputs[/='(\w+)'/.exec(q)[1]] }) }), getElementById: (id) => (out[id] ||= {}) };
  make(D).update();
  assert.match(out.otCalcDoseVal.innerHTML, /^- /); assert.match(out.otCalcCrclVal.innerHTML, /^- /);
  assert.match(out.otCalcAlerts.innerHTML, /Enter age, weight, creatinine/); assert.doesNotMatch(out.otCalcAlerts.innerHTML, /Contraindicated|Normal Renal/);
  inputs.scr = "1"; make(D).update();
  assert.match(out.otCalcDoseVal.innerHTML, /^\d/);
});
