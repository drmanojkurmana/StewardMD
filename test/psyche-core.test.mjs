// Psychē rules (psyche-core.js): doses, deadlines, blood test schedules, switching, and the scoring of every task.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const C = createRequire(import.meta.url)("../psyche-core.js"), J = (f) => JSON.parse(readFileSync(f, "utf8"));

test("clozapine: India 2025, EU, UK and US schedules give the interval for the week of treatment", () => {
  const at = (r, d) => C.clzStep(r, d);
  for (const r of ["india", "eu", "uk", "us"]) assert.equal(at(r, 20).days, 7, r + " starts weekly");
  assert.ok(at("india", 18 * 7 + 10).days >= 28 && at("india", 900).days >= 365); assert.equal(at("uk", 18 * 7 + 10).days, 14); assert.equal(at("us", 150).days, 7); assert.equal(at("us", 220).days, 14);
});
test("digit, tower and trail tasks are fair", () => {
  for (let s = 1; s < 60; s++) {
    const r = C.rng(s), d = C.digits(9, r); assert.equal(d.length, 9); for (let i = 1; i < 9; i++) assert.notEqual(d[i], d[i - 1]);
    const from = "RG|B|"; for (const n of [2, 3, 4, 5]) assert.equal(C.towerDistance(from, C.towerGoal(from, n, r)), n);
    const p = C.trail(25, r, 340, 460, 52); assert.equal(p.length, 25);
    for (let i = 0; i < 25; i++) { assert.ok(p[i][0] >= 18 && p[i][0] <= 322 && p[i][1] >= 18 && p[i][1] <= 442, "on the screen"); for (let j = 0; j < i; j++) assert.ok(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]) >= 38, `seed ${s} circles ${i} and ${j} overlap`); }
  }
  assert.deepEqual(C.trailLabels(6, true), ["1", "A", "2", "B", "3", "C"]);
});
test("block positions never overlap (58 px squares)", () => { for (let s = 1; s < 60; s++) { const p = C.trail(9, C.rng(s), 340, 380, 92); for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) assert.ok(Math.max(Math.abs(p[i][0] - p[j][0]), Math.abs(p[i][1] - p[j][1])) >= 60, `seed ${s}`); } });
test("n-back has the matches it promises", () => { for (const n of [1, 2]) for (let s = 1; s < 30; s++) { const L = C.nback(n, 32, 6, C.rng(s)), m = L.filter((x, i) => i >= n && x === L[i - n]).length; assert.equal(L.length, 32); assert.equal(m, 10, n + " back"); } });
test("a picture pattern has one right answer among six different options", () => {
  for (let lv = 0; lv < 4; lv++) for (let s = 1; s < 60; s++) { const q = C.pattern(lv, C.rng(s)); assert.equal(q.cells.length, 8); assert.equal(new Set(q.options.map(String)).size, 6); assert.ok(q.answer >= 0 && q.answer < 6); }
});
test("card sorting: six rules by colour, shape, number; an old rule kept is counted", () => {
  let q = C.sorter(), n = 0; const rule = [0, 1, 2, 0, 1, 2], card = [0, 1, 2], piles = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]];
  while (!q.done && n++ < 200) q.answer(card, piles[card[rule[q.found]]]);
  assert.equal(q.found, 6); assert.equal(q.stuck, 0); assert.equal(q.right, q.n);
  q = C.sorter(); n = 0; while (!q.done && n++ < 200) q.answer(card, piles[card[0]]); assert.equal(q.found, 1); assert.ok(q.stuck > 40);
});
test("Big Five: 10 to 50 each, reversed items reversed, careless answers flagged", () => {
  const B = J("psyche/tests.json").big5, k = Object.keys(B.factors); assert.equal(B.items.length, 50); for (const f of k) assert.equal(B.items.filter((x) => String(x[1]) === f).length, 10, f);
  const best = C.bigFive(B.items.map((x) => x[2] > 0 ? 5 : 1), B.items), mid = C.bigFive(B.items.map(() => 3), B.items); for (const f of k) { assert.equal(best[f].score, 50); assert.equal(mid[f].score, 30); }
  assert.ok(C.careless(B.items.map(() => 3), 20000).flag); assert.ok(!C.careless(B.items.map((x, i) => 1 + (i * 7) % 5), 300000).flag);
});
test("tapping and tremor read a known signal", () => {
  const ts = []; for (let i = 0; i < 50; i++) ts.push(i * 200); const r = C.taps(ts, 0, 10000); assert.equal(r.n, 50); assert.equal(Math.round(r.gap), 200); assert.equal(r.stops, 0);
  const xs = Array.from({ length: 750 }, (_, i) => Math.sin(2 * Math.PI * 6 * i / 50)), t = C.tremor(xs, 50); assert.ok(t.clear); assert.ok(Math.abs(t.hz - 6) <= 0.3, t.hz);
  const rn = C.rng(5), noise = Array.from({ length: 750 }, () => rn() - 0.5); assert.ok(!C.tremor(noise, 50).clear, "noise has no rhythm");
});
