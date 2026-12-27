// onboard-demos.js: the numbers each demo teaches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const P = require("../onboard-demos.js");

test("predicted body weight (ARDSNet)", () => {
  assert.equal(P.pbw(175, true), 70.6);
  assert.equal(P.pbw(160, false), 52.4);
});
test("ventilator: 6 mL/kg is safe, 10 mL/kg is not", () => {
  const lo = P.vent(420), hi = P.vent(700);
  assert.deepEqual([lo.plateau, lo.driving, lo.safe], [24, 14, true]);
  assert.equal(hi.safe, false);
  assert.ok(hi.plateau > 30 && hi.driving > 15);
  assert.equal(P.vent(560).safe, false, "8 mL/kg: driving pressure 18.7 is over 15 in this lung");
});
test("paracetamol: dose, volume per syrup, daily limit", () => {
  assert.equal(P.paraDose(14), 210);
  assert.equal(P.syrupMl(210, 250), 4.2);
  assert.equal(P.syrupMl(210, 120), 8.75);
  assert.equal(P.dayMax(14), 840);
  assert.equal(P.paraDose(14) * 4, P.dayMax(14));
});
test("vancomycin loading dose: never faster than 10 mg/min, never under 60 minutes (FDA label)", () => {
  for (let w = 40; w <= 140; w++) {
    const mg = P.vancLoad(w), h = P.vancHours(mg);
    assert.ok(mg <= 3000 && h >= 1 && mg / (h * 60) <= 10, w + " kg: " + mg + " mg over " + h + " h");
  }
  assert.deepEqual([P.vancLoad(95), P.vancHours(2500)], [2500, 4.5]);
  assert.deepEqual([P.vancLoad(140), P.vancHours(3000)], [3000, 5]);
  assert.equal(P.vancHours(250), 1);
});
test("the CTG has late decelerations: the lowest point follows each contraction peak", () => {
  for (const c of P.CTG.contractions) {
    let lowT = 0, low = 999;
    for (let t = c - 1; t <= c + 1.5; t += 0.01) { const f = P.ctgAt(t).fhr; if (f < low) { low = f; lowT = t; } }
    assert.ok(lowT > c + 0.4, "nadir after the peak at " + c);
    assert.ok(P.CTG.baseline - low >= 20);
  }
  assert.ok(Math.abs(P.ctgAt(0.5).fhr - P.CTG.baseline) <= P.CTG.wiggle + 0.5, "variability is reduced");
});
test("grading and order helpers", () => {
  assert.deepEqual(P.grade(["ma", "h", "nv"], ["ma", "h", "ex"]), { hit: ["ma", "h"], miss: ["ex"], extra: ["nv"], perfect: false });
  assert.equal(P.inOrder([0, 1, 3], [0, 1, 2, 3]), 2);
  assert.equal(P.followDate(14, Date.UTC(2026, 11, 4, 6)), "18 Dec");
});
test("intern: the antibiotic is never the intern's task; SBAR has four parts", () => {
  assert.ok(P.IDS.includes("intern"));
  const abx = P.INT_TASKS.find((t) => t[0] === "abx"); assert.equal(abx[2], 0);
  assert.deepEqual(P.INT_RIGHT, ["cx", "line", "fl"]);
  assert.deepEqual(P.SBAR.map((x) => x[0]), ["S", "B", "A", "R"]);
});
test("no em-dash in the demos", () => {
  assert.ok(!/—/.test(readFileSync(new URL("../onboard-demos.js", import.meta.url), "utf8")));
});
