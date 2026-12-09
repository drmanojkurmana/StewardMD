import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

globalThis.window = globalThis.window || {};
globalThis.localStorage = { _m: {}, getItem(k) { return k in this._m ? this._m[k] : null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } };
globalThis.document = globalThis.document || {
  addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
  head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {}, contains() { return false; } } },
};
createRequire(import.meta.url)("../calculators.js");
const V2 = window.MEDCALC._v2;
const oak = window.MEDCALC._calcs.find((c) => c.id === "chadsvasc");
const ipssR = window.MEDCALC._calcs.find((c) => c.id === "ipss_r");

test("calc v2 flag defaults on and turns off with 0", () => {
  localStorage.removeItem("smd_calc_v2");
  assert.equal(V2.on(), true);
  localStorage.setItem("smd_calc_v2", "0");
  assert.equal(V2.on(), false);
  localStorage.removeItem("smd_calc_v2");
});

test("scale draws only with an exact max and cut-off from the result", () => {
  const withCut = V2.scaleFor(oak, { v: 22, u: "/35", i: "Admit (score above 8). Higher risk." });
  assert.equal(withCut.max, 35);
  assert.deepEqual(withCut.cuts, [8]);
  const noCut = V2.scaleFor(oak, { v: 5, u: "points", i: "Some verdict." });
  assert.equal(noCut, null);
});

test("missing count ignores checks and counts blank numbers and selects", () => {
  const fake = { id: "x", inputs: [
    { id: "a", type: "number" }, { id: "s", type: "select", opts: [{ v: "m", t: "Male" }] }, { id: "c", type: "check" },
  ] };
  assert.equal(V2.missingCount(fake), 2);
});

test("Ask MaiK question carries inputs and result, never a patient name", () => {
  globalThis.window.ICU_STATE = { patient: { name: "Secret Name", age: 72, sex: "m" }, vitals: [{ ts: 1, hr: 95, sbp: 115 }], labs: { recent: {} }, src: {} };
  const q = V2.maikQuestion(oak);
  assert.match(q, /CHA/);
  assert.doesNotMatch(q, /Secret Name/);
  delete globalThis.window.ICU_STATE;
});

test("IPSS-R exposes full cytogenetic criteria with point values", () => {
  assert.ok(ipssR);
  assert.deepEqual(ipssR.inputs[0].opts.map((o) => o.v), ["0", "1", "2", "3", "4"]);
  assert.match(ipssR.inputs[0].opts[0].t, /del\(11q\)/);
  assert.match(ipssR.inputs[0].opts[1].t, /normal karyotype.*del\(5q\).*del\(12p\).*del\(20q\)/);
  assert.match(ipssR.inputs[0].opts[4].t, /complex >3 abnormalities/);
});

test("IPSS-R sums all five domains and assigns the published risk bands", () => {
  const score = (cyto, blasts, hb, plt, anc) =>
    ipssR.compute({ cyto, blasts, hb, plt, anc });
  assert.match(score("0", "0", "0", "0", "0").i, /^Very low risk/);
  assert.equal(score("0", "0", "0", "0", "0").v, 0);
  assert.equal(score("1", "1", "1", "0.5", "0.5").v, 4);
  assert.match(score("4", "3", "1.5", "1", "0.5").i, /^Very high risk/);
  assert.equal(score("4", "3", "1.5", "1", "0.5").v, 10);
});

test("result text keeps a bare < and decodes entities, so esc() never shows &lt;", () => {
  const st = V2.stripTags;
  assert.equal(st("<b>High risk</b> (&lt;21) - IV antibiotics &amp; admission."), "High risk (<21) - IV antibiotics & admission.");
  assert.equal(st("In hyperkalaemia TTKG <7 suggests X (expected >7); valid"), "In hyperkalaemia TTKG <7 suggests X (expected >7); valid");
});

test("How? itemises MASCC points and they add up to the total", () => {
  const c = window.MEDCALC._calcs.find((x) => x.id === "mascc");
  const v = { burden: "none", hypo: true, copd: true, tumor: true, dehyd: true, inpt: true, age: 50 };
  const out = c.compute(v);
  assert.equal(out.v, 11);
  const h = V2.howPoints(c, v, out);
  assert.ok(h);
  const pts = Object.fromEntries(h.rows.map((r) => [r.f.id, r.pts]));
  assert.deepEqual(pts, { burden: 5, hypo: 0, copd: 0, tumor: 4, dehyd: 0, inpt: 0, age: 2 });
  assert.equal(h.floor, 0);
});

test("How? never itemises formulas or interacting criteria", () => {
  const C = window.MEDCALC._calcs;
  const sirs = C.find((x) => x.id === "sirs");
  const sv = { temp: 38.5, hr: 80, rr: 25, paco2: 28, wbc: 8, bands: false };
  assert.equal(V2.howPoints(sirs, sv, sirs.compute(sv)), null);
  const crcl = C.find((x) => x.id === "crcl");
  const cv = { age: 60, wt: 70, scr: 1.2, sex: "m" };
  assert.equal(V2.howPoints(crcl, cv, crcl.compute(cv)), null);
});

test("MELD-Na mortality follows the MELD-Na score, not plain MELD (audit 2026-12-09)", () => {
  const c = window.MEDCALC._calcs.find((x) => x.id === "meld");
  const out = c.compute({ bili: 2.0, inr: 1.5, cr: 1.8, na: 130, dial: false });
  assert.equal(out.v, 24);
  assert.match(out.i, /~19\.6%/);
});
