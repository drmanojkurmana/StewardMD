/* test/scribe-drugfix-not-drugs.test.mjs - classes, diseases and tests in the app's own drug table are never turned into one drug. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k === "style" || k === "dataset" ? {} : k === "classList" ? { add() {}, remove() {}, toggle() {}, contains: () => false } : k === "querySelectorAll" ? () => [] : el()), set: () => true, apply: () => el() });
global.window = { localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, matchMedia: () => ({ matches: false }) };
global.document = { readyState: "complete", addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: el, head: el(), body: el(), documentElement: el() };
const require = createRequire(import.meta.url), FIX = require("../scribe-drugfix.js");
require("../drugs.js");
const drugs = global.window.MEDDRUGS._list, fix = (t) => FIX.correct(t, { drugs }).text;

test("classes, diseases and tests are left as they were said", () => {
  for (const t of [
    "PCV 38 %, platelets normal", "Capsule used to treat pancreatic enzyme deficiency", "many cold and flu remedies",
    "on a beta blocker and an ARB", "continue insulin 10 units", "past history of typhoid", "herpes zoster on the chest",
    "KRAS positive", "HPV positive, hep B negative", "BCG scar present", "start LMWH", "on ICS and SABA", "started a CCB daily", "give Tdap",
  ]) assert.equal(fix(t), t);
});

test("real brands and clear short names still resolve", () => {
  assert.equal(fix("tab dolo 650"), "tab Paracetamol 650");
  assert.equal(fix("PCM 500 mg"), "Paracetamol 500 mg");
  assert.equal(fix("tab omez 20 mg"), "tab Omeprazole 20 mg");
  assert.equal(fix("tab atorvastain 10 mg"), "tab Atorvastatin 10 mg");
});
