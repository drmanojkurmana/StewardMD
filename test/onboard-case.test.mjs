// onboard-case.js: the playable example case in onboarding v2. Pure helpers + honesty rules on the source.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../onboard-case.js");
const OB = require("../onboard-v2.js");
const SRC = fs.readFileSync(new URL("../onboard-case.js", import.meta.url), "utf8");

test("qSOFA is computed from the published criteria: RR 24 and SBP 92 score 2, alert scores 0", () => {
  assert.equal(C.qsofa(), 2);
  assert.equal(C.qsofa({ rr: 20, sbp: 120, alert: true }), 0);
  assert.equal(C.qsofa({ rr: 22, sbp: 100, alert: false }), 3);
});

test("grading the taps: exact, missed and extra signs", () => {
  assert.equal(C.gradeSigns(["rr", "sbp"]).perfect, true);
  const g = C.gradeSigns(["rr", "temp"]);
  assert.deepEqual(g.hit, ["rr"]); assert.deepEqual(g.miss, ["sbp"]); assert.deepEqual(g.extra, ["temp"]); assert.equal(g.perfect, false);
});

test("Cockcroft-Gault: 68 F, 60 kg, creatinine 2.1 gives 24 mL/min, severe impairment", () => {
  assert.equal(C.crcl(68, 60, 2.1, true), 24);
  assert.equal(C.crcl(68, 60, 2.1, false), 29);
  assert.equal(C.band(24), "Severe impairment");
  assert.equal(C.band(45), "Moderate impairment");
  assert.equal(C.crcl(68, 60, 0, true), null);
});

const row = (state, region, drug, s, n, id) => ({ src: { id, state, region, year: 2024 }, spec: "urine", set: "all", org: "ecoli", n, cells: { [drug]: { s, act: "keep", nt: n } } });
const pool = (rows, d) => OB.poolRows(rows, d);
const regionOf = (s) => OB.STATE_REGION[s] || null;

test("bars: one scope for all four options, real pooled numbers, never a number under the isolate floor", () => {
  const rows = [
    row("Kerala", "south", "ceftriaxone", 40, 200, "a"), row("Kerala", "south", "piptazo", 70, 200, "a"),
    row("Kerala", "south", "meropenem", 90, 200, "b"), row("Kerala", "south", "nitrofurantoin", 85, 10, "c"),
  ];
  const b = C.bars(pool, rows, "Kerala", regionOf, (r) => OB.REGION_NAME[r]);
  assert.equal(b.scope, "state"); assert.equal(b.label, "Kerala");
  const by = Object.fromEntries(b.bars.map((x) => [x.id, x]));
  assert.equal(by.ceftriaxone.pct, 40); assert.equal(by.piptaz.pct, 70); assert.equal(by.meropenem.pct, 90);
  assert.equal(by.nitrofurantoin.pct, null, "10 isolates is under the floor: no number");
  assert.equal(C.tone(90), "hi"); assert.equal(C.tone(70), "mid"); assert.equal(C.tone(40), "lo"); assert.equal(C.tone(null), "none");
});

test("bars: falls back to the region, then India, and says which", () => {
  const rows = [row("Tamil Nadu", "south", "meropenem", 88, 120, "x")];
  const b = C.bars(pool, rows, "Kerala", regionOf, (r) => OB.REGION_NAME[r]);
  assert.equal(b.scope, "region"); assert.match(b.label, /South India, pooled/);
  assert.equal(C.bars(pool, [], "Kerala", regionOf).scope, "none");
});

test("the note uses only the user's own choices; trainees get no 'started'", () => {
  const n = C.noteText({ drug: "meropenem", crcl: 24, pct: 90, dose: null });
  assert.match(n, /Example patient/); assert.match(n, /qSOFA 2/); assert.match(n, /Meropenem started/); assert.match(n, /CrCl 24 mL\/min/);
  assert.doesNotMatch(C.noteText({ drug: "meropenem", crcl: 24, trainee: true }), /started/);
});

test("honesty rules in the source", () => {
  assert.doesNotMatch(SRC, /—/, "no em-dash");
  assert.ok((SRC.match(/Example patient, not a real person/g) || []).length >= 4, "every beat says it is an example");
  assert.match(SRC, /if \(!r \|\| r\.draft\) return null;/, "never shows a draft dose");
  assert.match(SRC, /Local data, not a verdict/);
  assert.doesNotMatch(SRC, /\bcorrect answer\b|\bwrong answer\b/i);
  assert.doesNotMatch(SRC, /localStorage|fetch\(/, "the case saves nothing and calls nothing");
  assert.match(SRC, /prefers-reduced-motion/);
  assert.match(SRC, /trainee\(\)/, "students and interns get the no-dose variant");
});
