import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);

// Clean global stubs so UMD bundles can load safely in Node.
globalThis.window = globalThis.window || globalThis;
globalThis.localStorage = globalThis.localStorage || {
  _m: Object.create(null),
  getItem(k) { return k in this._m ? this._m[k] : null; },
  setItem(k, v) { this._m[k] = String(v); },
  removeItem(k) { delete this._m[k]; }
};
globalThis.document = globalThis.document || {
  addEventListener() {},
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
  head: { appendChild() {} },
  body: { appendChild() {}, classList: { add() {}, remove() {}, contains() { return false; } } }
};

const LA_SHARED = req("../la-doses.js");
globalThis.window.SMD_LA_DOSES = LA_SHARED;
const K = req("../specialty-kits.js");
const BUNDLE = JSON.parse(readFileSync(new URL("../kb/specialty-kits/kits.json", import.meta.url), "utf8"));
const SRC_DATA = JSON.parse(readFileSync(new URL("../kb/specialty-kits/src/data-la-doses.json", import.meta.url), "utf8"));
const LAST = JSON.parse(readFileSync(new URL("../kb/clinical-protocols/local-anaesthetic-systemic-toxicity.json", import.meta.url), "utf8"));
K._setBundle(BUNDLE);
const NARKE_LA = req("../narke-models/tool-la-maxdose.js");
req("../calculators.js");
req("../calculators-ext.js");
const CALC_LA = globalThis.window.MEDCALC._calcs.find((c) => c.id === "la_maxdose");

const MATRIX = [
  // [narkeKey, kitDrugLabel, kitAdr, strengthPct, expected50, expected70, expected90]
  ["lido",     "Lidocaine (lignocaine)", "Plain",           1,    [150, 15],   [200, 20],   [200, 20]],
  ["lido",     "Lidocaine (lignocaine)", "Plain",           2,    [150, 7.5],  [200, 10],   [200, 10]],
  ["lidoadr",  "Lidocaine (lignocaine)", "With adrenaline", 1,    [350, 35],   [490, 49],   [500, 50]],
  ["lidoadr",  "Lidocaine (lignocaine)", "With adrenaline", 2,    [350, 17.5], [490, 24.5], [500, 25]],
  ["bupi",     "Bupivacaine",            "Plain",           0.25, [100, 40],   [140, 56],   [150, 60]],
  ["bupi",     "Bupivacaine",            "Plain",           0.5,  [100, 20],   [140, 28],   [150, 30]],
  ["bupiadr",  "Bupivacaine",            "With adrenaline", 0.25, [100, 40],   [140, 56],   [150, 60]],
  ["bupiadr",  "Bupivacaine",            "With adrenaline", 0.5,  [100, 20],   [140, 28],   [150, 30]],
  ["levo",     "Levobupivacaine",        "Plain",           0.25, [100, 40],   [140, 56],   [150, 60]],
  ["levo",     "Levobupivacaine",        "Plain",           0.5,  [100, 20],   [140, 28],   [150, 30]],
  ["levo",     "Levobupivacaine",        "Plain",           0.75, [100, 13.3], [140, 18.7], [150, 20]],
  ["ropi",     "Ropivacaine",            "Plain",           0.2,  [150, 75],   [200, 100],  [200, 100]],
  ["ropi",     "Ropivacaine",            "Plain",           0.5,  [150, 30],   [200, 40],   [200, 40]],
  ["ropi",     "Ropivacaine",            "Plain",           0.75, [150, 20],   [200, 26.7], [200, 26.7]],
  ["ropiadr",  "Ropivacaine",            "With adrenaline", 0.2,  [150, 75],   [200, 100],  [200, 100]],
  ["ropiadr",  "Ropivacaine",            "With adrenaline", 0.5,  [150, 30],   [200, 40],   [200, 40]],
  ["ropiadr",  "Ropivacaine",            "With adrenaline", 0.75, [150, 20],   [200, 26.7], [200, 26.7]],
  ["prilo",    "Prilocaine",             "Plain",           1,    [300, 30],   [400, 40],   [400, 40]],
  ["prilo",    "Prilocaine",             "Plain",           2,    [300, 15],   [400, 20],   [400, 20]],
  ["priloadr", "Prilocaine",             "With adrenaline", 1,    [400, 40],   [560, 56],   [600, 60]],
  ["priloadr", "Prilocaine",             "With adrenaline", 2,    [400, 20],   [560, 28],   [600, 30]]
];

test("shared LA table, schema metadata, and weight-cap rule", () => {
  assert.deepEqual(LA_SHARED.table, SRC_DATA, "la-doses.js embeds exact data-la-doses.json");
  assert.deepEqual(BUNDLE.data["la-doses"], SRC_DATA, "kits.json embeds exact data-la-doses.json");
  assert.equal(SRC_DATA.review.status, "pending_owner_review");
  assert.equal(NARKE_LA.review, "pending_owner_review");
  assert.equal(LAST.review.status, "pending_owner_review");
  assert.equal(SRC_DATA.weightRule.weightCapKg, null, "no separate 70 kg weight truncation");
  assert.equal(SRC_DATA.weightRule.basis, "lean_body_weight");
  assert.ok(/SmPC|product label/i.test(JSON.stringify(SRC_DATA.source)), "explicitly cites product labels");
  assert.ok(/BJA Educ/i.test(JSON.stringify(SRC_DATA.source)), "explicitly cites BJA Education formulary/table");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const laIdx = html.indexOf('/la-doses.js?v=');
  const extIdx = html.indexOf('/calculators-ext.js?v=');
  const kitIdx = html.indexOf('/specialty-kits.js?v=');
  assert.ok(laIdx > 0 && laIdx < extIdx && laIdx < kitIdx, "la-doses.js loads before calculators-ext.js and specialty-kits.js");
  for (const file of ["../kb/specialty-kits/src/data-la-doses.json", "../la-doses.js", "../narke-models/tool-la-maxdose.js", "../kb/clinical-protocols/local-anaesthetic-systemic-toxicity.json"]) {
    const raw = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.ok(!/[\u2013\u2014]/.test(raw), `${file} has no em/en dashes`);
  }
});

test("Specialty Kits la-dose, Narke la-maxdose, and Calculators la_maxdose return identical mg and mL at 50, 70, and 90 kg for every agent", () => {
  for (const [narkeKey, kitLabel, kitAdr, pct, ex50, ex70, ex90] of MATRIX) {
    for (const [wt, [expMg, expMl]] of [[50, ex50], [70, ex70], [90, ex90]]) {
      const k = K._laCalc({ drug: kitLabel, adr: kitAdr, weight: String(wt), strength: pct + "%" });
      const n = NARKE_LA.compute({ drug: narkeKey, weight: wt, conc: pct });
      const c = CALC_LA.compute({ drug: narkeKey, weight: wt, conc: pct });
      assert.ok(k && n.ok && c && typeof c.v === "number", `${narkeKey} ${wt}kg ${pct}%`);
      assert.equal(k.mg, expMg, `kit mg ${narkeKey} ${wt}kg`);
      assert.equal(n.value, expMg, `narke mg ${narkeKey} ${wt}kg`);
      assert.equal(c.v, expMg, `calc mg ${narkeKey} ${wt}kg`);
      assert.equal(k.ml, expMl, `kit ml ${narkeKey} ${wt}kg ${pct}%`);
      assert.equal(n.ml, expMl, `narke ml ${narkeKey} ${wt}kg ${pct}%`);
      assert.ok(c.i.includes(`at most ${expMl} mL`), `calc ml ${narkeKey} ${wt}kg ${pct}% in "${c.i}"`);
      assert.equal(k.w, wt, `no 70 kg weight cap on ${kitLabel} at ${wt}kg`);
    }
  }
});

test("LAST protocol text and drug entries match the shared LA dose limits", () => {
  const txt = JSON.stringify(LAST);
  for (const needle of [
    "lidocaine plain 3 mg/kg, max 200 mg",
    "lidocaine with adrenaline 7 mg/kg (max 500 mg)",
    "bupivacaine plain or with adrenaline 2 mg/kg (max 150 mg",
    "levobupivacaine 2 mg/kg (max 150 mg)",
    "ropivacaine 3 mg/kg (max 200 mg",
    "prilocaine plain 6 mg/kg (max 400 mg)",
    "with adrenaline 8 mg/kg (max 600 mg",
    "do not apply a separate 70 kg weight cutoff"
  ]) {
    assert.ok(txt.toLowerCase().includes(needle.toLowerCase()), `LAST protocol includes "${needle}"`);
  }
});
