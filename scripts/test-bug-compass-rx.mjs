/**
 * Unit & integration verification for BugCompass "Start war" prescription (bug-compass-rx.js).
 * Run: node scripts/test-bug-compass-rx.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function makeVmContext(searchStr = "") {
  const lsWrites = [];
  const noopEl = () => ({
    id: "",
    className: "",
    innerHTML: "",
    textContent: "",
    style: {},
    hidden: false,
    open: false,
    attributes: {},
    dataset: {},
    children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k] || null; },
    hasAttribute(k) { return k in this.attributes; },
    removeAttribute(k) { delete this.attributes[k]; },
    addEventListener() {},
    appendChild() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {},
    scrollIntoView() {}
  });

  const doc = {
    head: { appendChild() {} },
    body: { classList: { add() {}, remove() {} }, appendChild() {} },
    documentElement: { style: {} },
    activeElement: null,
    createElement: noopEl,
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}
  };

  const lsStore = new Map();
  const ctx = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    document: doc,
    location: { search: searchStr, href: "http://localhost/" + searchStr },
    navigator: { userAgent: "node" },
    requestAnimationFrame: (fn) => fn(),
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem(k) { return lsStore.has(k) ? lsStore.get(k) : null; },
      setItem(k, v) { lsWrites.push([k, v]); lsStore.set(k, String(v)); },
      removeItem(k) { lsStore.delete(k); }
    },
    __lsWrites: lsWrites
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  return ctx;
}

const g = makeVmContext();
function load(rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
  vm.runInContext(code, g, { filename: rel });
}

load("rxchoice-core.js");
load("dose-calc.js");
load("renal-dose.js");
load("antibiogram-rules.js");
load("antibiogram-store.js");
load("antibiogram-flags.js");
load("antibiogram.js");
load("bug-compass-safety.js");
load("bug-compass-engine.js");
load("bug-compass-art.js");
load("bug-compass-ui.js");
load("bug-compass-rx.js");

const abgJson = JSON.parse(fs.readFileSync(path.join(ROOT, "kb/antibiogram/antibiogram.json"), "utf8"));
g.ABG_STORE._set(abgJson);

const doseRules = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "data/dose-rules.json.gz"))));
g.BC_RX._setRulesCache(doseRules);

const RX = g.BC_RX;
const S = g.BC_SAFETY;
const U = g.BC_UI;
const rulesByName = new Map(doseRules.drugs.map((d) => [d.n.toLowerCase(), d]));

let fails = 0;
function test(name, fn) {
  try {
    fn();
    console.log("PASS " + name);
  } catch (err) {
    fails++;
    console.error("FAIL " + name + ": " + (err && err.stack ? err.stack : err));
  }
}

test("1. ES5 purity + zero em-dash in bug-compass-rx.js", () => {
  const src = fs.readFileSync(path.join(ROOT, "bug-compass-rx.js"), "utf8");
  assert.equal(src.indexOf("\u2014"), -1, "no em-dash allowed in bug-compass-rx.js");
  assert.ok(!/\b(?:let|const)\s+[a-zA-Z_$]/.test(src), "no let/const allowed (ES5 only)");
  assert.ok(!/=>/.test(src), "no arrow functions allowed (ES5 only)");
  assert.ok(!/`/.test(src), "no template literals allowed (ES5 only)");
  assert.ok(!/\?\./.test(src), "no optional chaining allowed");
  assert.ok(!/\?\?/.test(src), "no nullish coalescing allowed");
});

test("2. Flag smd_bc_rx default ON and ?bcrx=0 turns off", () => {
  assert.equal(RX.on(), true, "smd_bc_rx defaults to ON");
  const gOff = makeVmContext("?bcrx=0");
  ["antibiogram-flags.js", "bug-compass-rx.js"].forEach((rel) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), gOff, { filename: rel });
  });
  assert.equal(gOff.BC_RX.on(), false, "?bcrx=0 disables BC_RX");
  assert.equal(gOff.BC_RX.open({ drugs: ["ceftriaxone"] }), false, "open returns false when flag off");
});

test("3. Canonical DRUG_MAP covers all 47 META drugs and all 30 EVERYDAY drugs", () => {
  const allIds = Object.keys(S.BY_ID);
  assert.equal(allIds.length, 47, "47 BugCompass drug ids");
  for (const id of allIds) {
    assert.ok(RX.DRUG_MAP[id], "DRUG_MAP covers " + id);
    const cfg = RX.DRUG_MAP[id];
    if (cfg.doseCalc) {
      assert.ok(rulesByName.has(cfg.doseCalc.toLowerCase()), "doseCalc target exists in dose-rules.json.gz: " + cfg.doseCalc);
    }
  }
  const everydayIds = Object.keys(S.EVERYDAY);
  assert.equal(everydayIds.length, 30, "30 EVERYDAY drugs");
  for (const eid of everydayIds) {
    assert.ok(RX.DRUG_MAP[eid], "EVERYDAY drug covered in DRUG_MAP: " + eid);
    const r = RX.resolveDrugDose(eid, { age: 40, weight: 60, sex: "M", scr: "" }, 7);
    assert.ok(r.doseSummary && r.doseSummary.length > 0, "EVERYDAY drug resolves to dose or Check dose: " + eid);
    /* Every everyday drug now has a labelled book adult regimen (owner 2026-12-13), so no Check dose. */
    assert.ok(/Standard adult hospital dose \(/.test(r.monographText), eid + " labels its book source: " + r.monographText);
    if (eid === "penicillin") {
      assert.ok(/million units/i.test(r.doseSummary), "penicillin shows million units: " + r.doseSummary);
    }
    {
      assert.equal(r.checkDose, false, eid + " resolves numeric dose without Check dose fallback");
    }
  }
});

test("4. Ceftriaxone 60 kg 40 y normal kidneys -> 1-2 g IV every 24 hours from monograph + days 7->10 scaling", () => {
  const r7 = RX.resolveDrugDose("ceftriaxone", { age: 40, weight: 60, sex: "M", scr: "" }, 7);
  assert.equal(r7.checkDose, false);
  assert.equal(r7.route, "IV");
  assert.ok(/Ceftriaxone 2 g IV every 24 hours/.test(r7.doseSummary), "Ceftriaxone book adult dose 2 g daily: " + r7.doseSummary);
  assert.ok(/every 24 hours/.test(r7.doseSummary), "Ceftriaxone frequency is q24h / every 24 hours: " + r7.doseSummary);
  assert.equal(r7.perDay, 1);
  assert.equal(r7.totalDoses, 7);

  const r10 = RX.resolveDrugDose("ceftriaxone", { age: 40, weight: 60, sex: "M", scr: "" }, 10);
  assert.equal(r10.totalDoses, 10);

  const mockBrands = [
    { id: 1, brand: "Monocef 1g", manufacturer: "Aristo", composition: "Ceftriaxone", form: "Injection", pack: "vial of 1 gm Injection", mrp: 60 },
    { id: 2, brand: "Taxim-O 200", manufacturer: "Alkem", composition: "Ceftriaxone", form: "Tablet", pack: "strip of 10 tablets", mrp: 110 }, // wrong route - must be excluded
    { id: 3, brand: "Zocef 1g", manufacturer: "Alkem", composition: "Ceftriaxone", form: "Injection", pack: "vial of 1 gm Injection", mrp: 90 },
    { id: 4, brand: "Rocephin 1g", manufacturer: "Roche", composition: "Ceftriaxone", form: "Injection", pack: "vial of 1 gm Injection", mrp: 200 }
  ];
  const p7 = RX.priceBrandsForDrug(r7, mockBrands);
  const p10 = RX.priceBrandsForDrug(r10, mockBrands);
  assert.equal(p7.available, true);
  assert.equal(p7.cheapest.brand, "Monocef 1g");
  assert.equal(p7.options.length, 3, "oral tablet excluded when pricing IV ceftriaxone");
  assert.equal(p7.cheapest.totalUnits, 14, "7 days x 2 g/dose using 1 g vials = 14 vials");
  assert.equal(p7.cheapest.courseCost, 14 * 60);
  assert.equal(p7.typicalCost, 14 * 90, "median brand cost is 14 x Rs 90 = Rs 1260");

  assert.equal(p10.cheapest.totalUnits, 20, "10 days scales units 14 -> 20");
  assert.equal(p10.cheapest.courseCost, 20 * 60, "10 days scales cheapest cost 840 -> 1200");
  assert.equal(p10.typicalCost, 20 * 90, "10 days scales typical cost 1260 -> 1800");
});

test("5. Meropenem with creatinine 3 mg/dL (CrCl ~ 28 mL/min) -> renal-adjusted dose q12h", () => {
  const norm = RX.resolveDrugDose("meropenem", { age: 40, weight: 60, sex: "M", scr: "" }, 7);
  const ren = RX.resolveDrugDose("meropenem", { age: 40, weight: 60, sex: "M", scr: "3" }, 7);
  assert.equal(norm.freqLabel, "every 8 hours");
  assert.equal(norm.totalDoses, 21);

  assert.ok(ren.crcl >= 26 && ren.crcl <= 30, "CrCl computed for 40y/60kg/M/SCr 3 ~ 28: got " + ren.crcl);
  assert.equal(ren.freqLabel, "every 12 hours", "Meropenem q8h shifts to q12h at CrCl 26-50");
  assert.equal(ren.totalDoses, 14, "q12h x 7 days = 14 doses instead of 21");
  assert.ok(/CrCl 26-50|every 12 h/i.test(ren.adjustmentText), "Renal adjustment rationale shown: " + ren.adjustmentText);
});

test("6. Vancomycin per-kg scales cleanly with weight 60 kg -> 90 kg", () => {
  const v60 = RX.resolveDrugDose("vancomycin", { age: 40, weight: 60, sex: "M", scr: "" }, 7);
  const v90 = RX.resolveDrugDose("vancomycin", { age: 40, weight: 90, sex: "M", scr: "" }, 7);
  assert.ok(/Vancomycin 900 mg IV every 12 hours/.test(v60.doseSummary), "Vancomycin 60 kg = 15 mg/kg = 900 mg q12h: " + v60.doseSummary);
  assert.ok(/Vancomycin 1\.35 g IV every 12 hours/.test(v90.doseSummary), "Vancomycin 90 kg = 1.35 g q12h: " + v90.doseSummary);
  assert.ok(v90.unitDoseMg > v60.unitDoseMg, "per-kg unitDoseMg scales strictly 60 -> 90");

  const vancoBrands = [
    { id: 10, brand: "Vancocin 500mg", manufacturer: "Eli Lilly", composition: "Vancomycin", form: "Injection", pack: "vial of 500 mg Injection", mrp: 250 }
  ];
  const pv60 = RX.priceBrandsForDrug(v60, vancoBrands);
  const pv90 = RX.priceBrandsForDrug(v90, vancoBrands);
  assert.ok(pv90.cheapest.totalUnits > pv60.cheapest.totalUnits, "vials needed scale 60 kg -> 90 kg");
  assert.ok(pv90.cheapest.courseCost > pv60.cheapest.courseCost, "course cost scales 60 kg -> 90 kg");
});

test("6b. Vancomycin at CrCl ~28: kidney rule replaces the usual-dose headline; no vial count from the usual dose", () => {
  const v = RX.resolveDrugDose("vancomycin", { age: 40, weight: 60, sex: "M", scr: "3" }, 7);
  assert.ok(v.adjustmentText, "kidney adjustment present: " + v.adjustmentText);
  assert.ok(/kidney-adjusted dose below/.test(v.doseSummary), "headline points to the kidney dose: " + v.doseSummary);
  assert.ok(!/every 8-12 hours for 7 days/.test(v.doseSummary), "usual regimen is not the headline");
  assert.equal(v.unitDoseMg, null, "no unit dose from the usual regimen");
  const m = RX.resolveDrugDose("meropenem", { age: 40, weight: 60, sex: "M", scr: "3" }, 7);
  assert.ok(/1 g IV every 12 hours/.test(m.doseSummary), "a quantified band still shows the adjusted numbers: " + m.doseSummary);
  const norm = (d) => RX.resolveDrugDose(d, { age: 40, weight: 60, sex: "M", scr: "" }, 7).doseSummary;
  assert.ok(/Pip-Taz 4\.5 g IV every 6 hours/.test(norm("piptazo")), "pip-taz book dose: " + norm("piptazo"));
  assert.ok(/Ampicillin 2 g IV every 6 hours/.test(norm("ampicillin")), "ampicillin not the 3.5 g gonorrhoea row: " + norm("ampicillin"));
  assert.ok(/Azithromycin 500 mg IV every 24 hours/.test(norm("azithromycin")), "azithromycin not the 1 g STI row: " + norm("azithromycin"));
  assert.ok(/Metronidazole 500 mg IV every 8 hours/.test(norm("metronidazole")), "metronidazole 500 mg q8h: " + norm("metronidazole"));
  const pt = RX.resolveDrugDose("piptazo", { age: 40, weight: 60, sex: "M", scr: "3" }, 7);
  assert.ok(/3\.375 g IV every 6 hours/.test(pt.doseSummary), "pip-taz kidney step shows grams: " + pt.doseSummary);
  assert.ok(RX.resolveDrugDose("nitrofurantoin", { age: 40, weight: 60, sex: "M", scr: "3" }, 5).avoid, "nitrofurantoin avoided at CrCl 28");
  /* FDA label kidney steps (owner 2026-12-13: our database is FDA labels; use them where doubtful) */
  const at = (d, scr, age) => RX.resolveDrugDose(d, { age: age || 40, weight: 60, sex: "M", scr: scr }, 7);
  assert.ok(at("nitrofurantoin", "1.6", 40).avoid, "nitrofurantoin contraindicated below CrCl 60 (label)");
  assert.ok(/Cefixime 260 mg PO every 24 hours/.test(at("cefixime", "1.6").doseSummary), "cefixime 21-59: 260 mg daily: " + at("cefixime", "1.6").doseSummary);
  assert.ok(/every 24 hours/.test(at("ciprofloxacin", "2").doseSummary), "cipro below CrCl 50 every 18-24 h: " + at("ciprofloxacin", "2").doseSummary);
  assert.ok(/kidney-adjusted dose below/.test(at("penicillin", "3").doseSummary), "penicillin: no invented factor, points to pharmacy");
});

test("7. Missing price database returns Price unavailable without inventing values", () => {
  const c = RX.resolveDrugDose("ceftriaxone", { age: 40, weight: 60, sex: "M", scr: "" }, 7);
  const emptyP = RX.priceBrandsForDrug(c, []);
  assert.equal(emptyP.available, false);
  assert.equal(emptyP.reason, "Price unavailable");
  const badP = RX.priceBrandsForDrug(c, [{ id: 9, brand: "NoPrice", pack: "vial of 1 gm Injection", mrp: null }]);
  assert.equal(badP.available, false);
});

test("8. Zero PHI written to localStorage across patient header operations", () => {
  g.__lsWrites.length = 0;
  RX.setPatient({ age: 52, weight: 74, sex: "F", scr: "2.1", childPugh: "B", dialysis: "HD", sourceLabel: "Amina Begum" });
  const chip = RX.formatSummaryChipsText(RX._state.patient, 7);
  assert.ok(chip.indexOf("52 y") !== -1 && chip.indexOf("74 kg") !== -1 && chip.indexOf("Female") !== -1 && chip.indexOf("CP-B") !== -1 && chip.indexOf("Dialysis: HD") !== -1);
  RX.resolveDrugDose("meropenem", RX._state.patient, 7);
  RX._state.drugIds = ["meropenem"];
  const copy = RX.buildCopyText();
  assert.ok(copy.indexOf(RX.SAFETY_LINE) !== -1);
  RX.clearPatientMemory();
  assert.equal(g.__lsWrites.length, 0, "no localStorage writes performed by BC_RX patient state");
});

test("9. BugCompass UI renders Start war button on Battle and after Army Add to cart", () => {
  U._state.cart = ["ceftriaxone"];
  U._state.screen = "battle";
  const battleHtml = U.render({});
  assert.ok(battleHtml.indexOf('data-bc="start-war"') !== -1, "Start war CTA shown on Battle screen");
  assert.ok(battleHtml.indexOf("Doses, cost and add to patient") !== -1, "Start war subtitle shown");
  assert.equal(battleHtml.indexOf("\u2014"), -1, "no em-dash in battle HTML");

  U._state.wanted = [{ id: "ecoli", must: true }];
  U._state.screen = "army";
  const armyHtml1 = U.render({});
  const m = armyHtml1.match(/data-bc="army-add-cart" data-drugs="([^"]+)"/);
  assert.ok(m && m[1], "Army card renders Add to cart");
  const mockApi = { root: g.document.createElement("div"), render() {}, toast() {} };
  const addBtn = { getAttribute: (k) => (k === "data-bc" ? "army-add-cart" : k === "data-drugs" ? m[1] : null) };
  U.click({ target: { closest: () => addBtn } }, mockApi);
  const armyHtml2 = U.render({});
  assert.ok(armyHtml2.indexOf('data-bc="start-war-drugs" data-drugs="' + m[1] + '"') !== -1, "After Army Add to cart, Start war is one tap away on that card");
});

if (fails > 0) {
  console.error("\n" + fails + " test(s) FAILED");
  process.exit(1);
}
console.log("\nAll BugCompass Rx unit tests PASSED");
