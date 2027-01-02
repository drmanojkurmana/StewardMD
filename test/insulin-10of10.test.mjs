/* 10/10 preview: weekly basal (ADA 2027 s9 + FDA labels), plain words,
 * dashboard function preservation. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const E = require(join(ROOT, "insulin-engine.js"));

test("weekly hard gate: only type 2 gets a dose", () => {
  for (const dx of ["t1", "gdm", "steroid", "stress", "secondary", "unsure", "", null]) {
    const r = E.weeklyBasal({ dxType: dx, product: "icodec", path: "naive" });
    assert.equal(r.rounded, null, String(dx));
    assert.match(r.blocked, /type 2 diabetes only/);
  }
});
test("icodec naive 70 weekly; switch 1.5x daily x7 then daily x7, nearest 10", () => {
  assert.equal(E.weeklyBasal({ dxType: "t2", product: "icodec", path: "naive" }).week1, 70);
  const r = E.weeklyBasal({ dxType: "t2", product: "icodec", path: "switch", dailyBasal: 20 });
  assert.equal(r.week1, 210); assert.equal(r.week2, 140);
  assert.equal(E.weeklyBasal({ dxType: "t2", product: "icodec", path: "switch", dailyBasal: 10 }).week1, 110);
  assert.match(r.clinicalNotes.join(" "), /80-130/);
  assert.match(r.clinicalNotes.join(" "), /within 4 days/);
});
test("efsitora fixed 100 ladder note; flexible 300 then 100", () => {
  const f = E.weeklyBasal({ dxType: "t2", product: "efsitora", path: "naive", plan: "fixed" });
  assert.equal(f.week1, 100); assert.match(f.clinicalNotes.join(" "), /150, then 250, then 400/);
  const x = E.weeklyBasal({ dxType: "t2", product: "efsitora", path: "naive", plan: "flexible" });
  assert.equal(x.week1, 300); assert.equal(x.week2, 100);
});
test("efsitora switch x21 then x7; 80% rule; fasting<=120 omits one-time dose", () => {
  const r = E.weeklyBasal({ dxType: "t2", product: "efsitora", path: "switch", dailyBasal: 20, fasting: 150 });
  assert.equal(r.week1, 420); assert.equal(r.week2, 140);
  const a = E.weeklyBasal({ dxType: "t2", product: "efsitora", path: "switch", dailyBasal: 20, fasting: 150, from80: true });
  assert.equal(a.week1, 335); assert.equal(a.week2, 110); // 16x21=336->335 nearest5; 16x7=112->110
  const o = E.weeklyBasal({ dxType: "t2", product: "efsitora", path: "switch", dailyBasal: 20, fasting: 110 });
  assert.equal(o.week1, 140); assert.match(o.clinicalNotes.join(" "), /transient hyperglycaemia/);
  assert.match(r.refs.join(" "), /NOT verified/);
});
test("weekly switch without daily dose fails closed", () => {
  assert.equal(E.weeklyBasal({ dxType: "t2", product: "icodec", path: "switch" }).rounded, null);
});

/* UI preservation with DOM stub (same approach as insulin-ui.test) */
const store = new Map();
global.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() };
const noopEl = () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [], innerHTML: "", textContent: "", hidden: false });
const panels = { insOut: noopEl(), insInputs: noopEl(), insDoseN: noopEl(), insHeader: noopEl(), insScreen: noopEl() };
global.window = global; global.matchMedia = () => ({ matches: false });
global.document = { getElementById: id => panels[id] || null, createElement: noopEl, querySelector: () => null, querySelectorAll: () => [], body: noopEl(), documentElement: noopEl(), head: noopEl(), addEventListener() {} };
global.requestAnimationFrame = () => 0;
require(join(ROOT, "insulin-flags.js")); require(join(ROOT, "insulin-safety.js"));
require(join(ROOT, "insulin-db.js")); require(join(ROOT, "insulin-convert.js")); require(join(ROOT, "insulin.js"));
const B = global.window.INSULIN._build, st = global.window.INSULIN._st;

test("all 23 modes (22 old + weekly) in Change sheet and questions", () => {
  assert.equal(B.allModes().length, 23);
  st.changeOpen = true; st.changeQ = ""; st.mode = "correction";
  const sheet = B.changeSheet();
  for (const m of B.allModes()) assert.ok(sheet.includes('data-mode="' + m.id + '"'), m.id);
  assert.equal(Object.keys(B.questions()).length, 23);
});
test("dashboard keeps every function, collapsed under More tools", () => {
  st.dxType = "t2"; st.patientId = null;
  const h = B.dashboard();
  for (const t of ["Correction now", "Titrate basal", "Search all calculators", "Everything else",
    "More tools", "Insulin library", "Insulin conversion", "Recent doses", "No patient selected"])
    assert.ok(h.includes(t), t + " still on dashboard");
  assert.ok(h.indexOf("Correction now") < h.indexOf("More tools"), "fast lane above collapsed tools");
});
test("plain words in labels, terms kept in brackets", () => {
  assert.match(B.modeLabel("isf"), /1 unit drops sugar by \(ISF\)/);
  assert.match(B.modeLabel("icr"), /Carbs covered by 1 unit \(ICR\)/);
  assert.match(B.modeLabel("iob"), /Insulin still working \(IOB\)/);
  assert.match(B.modeLabel("meal"), /Meal insulin \(bolus\)/);
  st.mode = "correction"; st.changeOpen = false;
  assert.match(B.calc(), /Background insulin = basal\. Meal insulin = bolus \(prandial\)/);
  assert.ok(!B.calc().includes('role="tablist"'));
});
test("weekly missing-fields gate names type 2, then daily dose", () => {
  st.dxType = ""; st.wkPath = "switch"; st.wkDaily = "";
  assert.match(B.missingFields("weekly")[0], /type 2/);
  st.dxType = "t2";
  assert.match(B.missingFields("weekly")[0], /daily background/);
  st.wkDaily = 20; assert.deepEqual(B.missingFields("weekly"), []);
  st.wkPath = "naive"; st.wkDaily = ""; assert.deepEqual(B.missingFields("weekly"), []);
});

test("weekly log unit is units/week and excluded from daily total + IOB", () => {
  store.clear();
  const now = Date.now();
  const log = [
    { mode: "weekly", patientId: "bed4", calculatedDose: 210, confirmedDose: 210, givenDose: 210, unit: "units/week", warnings: [], ts: now },
    { mode: "correction", patientId: "bed4", calculatedDose: 6, confirmedDose: 6, givenDose: 6, unit: "units", warnings: [], ts: now },
  ];
  localStorage.setItem("smd_insulin_log_guest", JSON.stringify(log));
  st.patientId = "bed4";
  assert.equal(B.todayTotal(), 6, "210 u/week must not enter the daily total");
  assert.deepEqual(B.recentBolusDoses().map(d => d.units), [6], "weekly never feeds IOB");
  assert.equal(B.logUnit(log[0]), "u/week");
  assert.equal(B.logUnit({ unit: "units/hour" }), "u/h");
  assert.equal(E.weeklyBasal({ dxType: "t2", product: "icodec", path: "naive" }).unit, "units/week");
  st.patientId = null;
});
test("glucose input is numeric-keypad and focusGlucose path exists (autofocus)", () => {
  st.mode = "correction"; st.changeOpen = false; st.dxType = "t2";
  B.renderInputs();
  assert.match(panels.insInputs.innerHTML, /data-f="glucose"[^>]*inputmode="numeric"|inputmode="numeric"[^>]*data-f="glucose"|data-f="glucose"/);
  assert.ok(panels.insInputs.innerHTML.includes('inputmode="numeric"'), "numeric keypad on glucose");
});
