/* calculators-how.js is generated from each calculator's compute code (scripts/gen-calc-how.mjs). These tests prove
 * the instrumented copy returns exactly what compute returns, so the How? steps are the real working. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

globalThis.window = globalThis.window || {};
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
globalThis.document = globalThis.document || {
  addEventListener() {}, getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; },
  createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
  head: { appendChild() {} }, body: { appendChild() {}, classList: { add() {}, remove() {}, contains() { return false; } } },
};
const req = createRequire(import.meta.url);
req("../calculators.js"); req("../calculators-ext.js"); req("../calculators-how.js");
const M = window.MEDCALC, HOW = window.MEDCALC_HOW;

let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
function inputs(c) {
  const lits = (String(c.compute).match(/\d+(\.\d+)?/g) || []).map(Number).filter((x) => x > 0);
  const v = {};
  for (const f of c.inputs) {
    if (f.type === "check") v[f.id] = rnd() < 0.5;
    else if (f.type === "select") { const o = (f.opts || []).filter((x) => x.v !== ""); v[f.id] = o.length ? o[Math.floor(rnd() * o.length)].v : ""; }
    else if (f.type === "number") v[f.id] = lits.length ? +(lits[Math.floor(rnd() * lits.length)] * (0.6 + rnd() * 0.8)).toFixed(2) : +(rnd() * 100).toFixed(1);
    else v[f.id] = "2026-0" + (1 + Math.floor(rnd() * 9)) + "-1" + Math.floor(rnd() * 9);
  }
  return v;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

test("every calculator has generated steps", () => {
  const missing = M._calcs.filter((c) => !HOW[c.id]).map((c) => c.id);
  assert.deepEqual(missing, [], "run: node scripts/gen-calc-how.mjs");
});

test("instrumented code returns exactly what compute returns (regenerate if this fails)", () => {
  const bad = [];
  for (const c of M._calcs) {
    const h = HOW[c.id]; if (!h) continue;
    for (let k = 0; k < 40; k++) {
      const v = inputs(c);
      let want, got;
      try { want = c.compute(JSON.parse(JSON.stringify(v))); } catch (e) { want = "throw"; }
      try { got = h.f(M._h, () => {}, (id, r, x) => x, (id, r, x) => x, [])(JSON.parse(JSON.stringify(v))); } catch (e) { got = "throw:" + e.message; }
      if (!same(want, got)) { bad.push(c.id + " " + JSON.stringify(v).slice(0, 80) + " -> " + String(got).slice(0, 60)); break; }
    }
  }
  assert.deepEqual(bad, []);
});

test("How? renders for every calculator without errors or leftover placeholders", () => {
  const V = M._v2, bad = [], empty = [];
  for (const c of M._calcs) {
    let any = false;
    for (let k = 0; k < 15; k++) {
      const v = inputs(c);
      let out; try { out = c.compute(v); } catch (e) { continue; }
      if (!out || out.err || out.html) continue;
      const tr = V.howTrace(c, v);
      if (!tr) { bad.push(c.id + ": no trace"); break; }
      const h = V.stepsHTML(c, v, out, tr);
      const txt = h.replace(/<[^>]+>/g, " ");
      { const m = txt.match(/.{0,50}(\bundefined\b|\bNaN\b|\[object|\{[a-z_0-9]+\}).{0,20}/); if (m) { bad.push(c.id + ": " + m[0]); break; } }
      if (h) any = true;
    }
    if (!any) empty.push(c.id);
  }
  assert.deepEqual(bad, []);
  assert.ok(empty.length < 120, "too many calculators with no working: " + empty.length);
});
