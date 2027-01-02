// Otós Hearing Lab model: every test comes from one ear state, masking behaves as it does on a real audiometer, and the
// engine agrees with the clinical reading written independently for each case (otos/hearing/cases.json, expect).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const H = createRequire(import.meta.url)("../otos-models/hearing.js");
const D = JSON.parse(readFileSync("otos/hearing/cases.json", "utf8"));
const by = (id) => D.cases.find((c) => c.id === id);
const flat = (bc, ac) => ({ bc: { 250: bc, 500: bc, 1000: bc, 2000: bc, 4000: bc }, ac: { 250: ac, 500: ac, 1000: ac, 2000: ac, 4000: ac, 8000: ac } });

test("24 cases; Rinne and Weber from the engine match the independent clinical reading", () => {
  assert.equal(D.cases.length, 24);
  for (const c of D.cases) {
    assert.equal(H.rinne(c, "R"), c.expect.rinneR, c.id + " Rinne R");
    assert.equal(H.rinne(c, "L"), c.expect.rinneL, c.id + " Rinne L");
    assert.equal(H.weber(c), c.expect.weber, c.id + " Weber");
  }
});
test("tympanogram type read from the numbers matches the stated type; Type B canal volume agrees with the cause", () => {
  for (const c of D.cases) for (const e of ["R", "L"]) assert.equal(H.tympType(c[e].tymp, c.age), c[e].tymp.type, c.id + " " + e);
  assert.equal(H.ecvRead(by("impacted-wax").R.tymp, 34), "low");
  assert.equal(H.ecvRead(by("ome-child").R.tymp, 5), "normal");
  assert.equal(H.ecvRead(by("dry-central-perforation").L.tymp, 29), "high");
});
test("bone conduction is never worse than air conduction by more than 5 dB; levels in 5 dB steps", () => {
  for (const c of D.cases) for (const e of ["R", "L"]) for (const f of H.BC_F) {
    assert.ok(c[e].ac[f] >= c[e].bc[f] - 5, `${c.id} ${e} ${f}`);
    assert.ok(!(c[e].ac[f] % 5) && !(c[e].bc[f] % 5), `${c.id} ${e} ${f} step`);
  }
});
test("dead ear: unmasked air gives a shadow curve about 40 dB below the good cochlea, unmasked bone copies the good ear", () => {
  const c = by("mumps-dead-ear");
  const a = H.response(c, { ear: "L", route: "ac", f: 1000, phone: "supra", mask: null });
  assert.equal(a.by, "other"); assert.equal(a.level, c.R.bc[1000] + 40);
  const b = H.response(c, { ear: "L", route: "bc", f: 1000, mask: null });
  assert.equal(b.by, "other"); assert.equal(b.level, c.R.bc[1000]);
  const m = H.plateau(c, "L", "ac", 1000, "supra");
  assert.ok(m.points[m.points.length - 1].level === null || m.points[m.points.length - 1].level > a.level, "masking removes the shadow");
});
test("masking a one-sided conductive loss finds the true bone level on a plateau", () => {
  const c = { R: flat(5, 5), L: flat(30, 65) };
  assert.equal(H.response(c, { ear: "L", route: "bc", f: 2000, mask: null }).level, 5, "unmasked bone shows the good ear");
  const p = H.plateau(c, "L", "bc", 2000, "supra");
  assert.ok(p.plateau); assert.equal(p.plateau.level, 30);
});
test("overmasking raises the test ear threshold above the truth", () => {
  const c = { R: flat(5, 5), L: flat(10, 40) };
  assert.ok(H.response(c, { ear: "L", route: "bc", f: 2000, phone: "supra", mask: 80 }).level > 10);
});
test("masking dilemma: large gaps on both sides have no plateau with supra-aural phones; inserts widen the window", () => {
  const c = by("bilateral-conductive-masking-dilemma");
  const s = H.plateau(c, "R", "bc", 500, "supra"), i = H.plateau(c, "R", "bc", 500, "insert");
  assert.equal(s.dilemma, true);
  const ok = (x) => x.points.filter((p) => p.level === c.R.bc[500]).length;
  assert.ok(ok(i) > ok(s), `${ok(i)} > ${ok(s)}`);
});
test("BSA masking rules 1, 2 and 3", () => {
  assert.equal(H.maskNeeded({ ac: { R: 10, L: 50 }, bc: 10 }, "L", "ac", "supra"), 1);
  assert.equal(H.maskNeeded({ ac: { R: 10, L: 50 }, bc: 10 }, "L", "ac", "insert"), 0);
  assert.equal(H.maskNeeded({ ac: { R: 10, L: 20 }, bc: 10 }, "L", "bc", "supra"), 2);
  assert.equal(H.maskNeeded({ ac: { R: 50, L: 60 }, bc: 10 }, "L", "ac", "supra"), 3);
  assert.equal(H.maskNeeded({ ac: { R: 10, L: 15 }, bc: 10 }, "L", "bc", "supra"), 0);
});
test("swapping the ears swaps every answer", () => {
  for (const c of D.cases) {
    const s = { R: c.L, L: c.R };
    assert.equal(H.rinne(s, "L"), H.rinne(c, "R"));
    const w = H.weber(c); assert.equal(H.weber(s), w === "centre" ? w : H.other(w));
    assert.deepEqual(H.response(s, { ear: "L", route: "ac", f: 500, mask: null }), H.response(c, { ear: "R", route: "ac", f: 500, mask: null }));
  }
});
test("WHO 2021 grades and type of loss", () => {
  assert.equal(H.grade(19), "normal"); assert.equal(H.grade(20), "mild"); assert.equal(H.grade(50), "moderately-severe"); assert.equal(H.grade(95), "complete");
  assert.equal(H.type(flat(5, 45)), "conductive"); assert.equal(H.type(flat(45, 45)), "sensorineural"); assert.equal(H.type(flat(35, 70)), "mixed"); assert.equal(H.type(flat(5, 10)), "normal");
  assert.equal(H.type(by("otosclerosis").R), "conductive"); assert.equal(H.type(by("noise-induced-hl").R), "sensorineural");
});
test("scoring: true points count, an unmasked shadow is named, a masked point past the limit is right for a dead ear", () => {
  const c = by("mumps-dead-ear");
  const s = H.score(c, { "R:ac:1000": { level: c.R.ac[1000] }, "L:ac:1000": { level: 45 }, "L:ac:2000": { level: null, masked: true } }, "supra");
  assert.equal(s.right, 2); assert.deepEqual(s.shadow, ["L:ac:1000"]);
});
test("text: every pair has Devanagari Hindi, no long dashes, every wrong option is explained", () => {
  const raw = JSON.stringify(D); assert.ok(!/[\u2013\u2014]/.test(raw));
  for (const c of D.cases) {
    assert.ok(c.options.some((o) => o.id === c.dx), c.id);
    for (const o of c.options) if (o.id !== c.dx) assert.ok(c.whyNot[o.id] && c.whyNot[o.id].hi, c.id + " " + o.id);
    assert.ok(/[\u0900-\u097F]/.test(c.story.hi), c.id); assert.ok(c.sources.length);
  }
});
