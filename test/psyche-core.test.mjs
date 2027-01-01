// Psychē rules (psyche-core.js): doses, deadlines, blood test schedules, switching, and the scoring of every task.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const C = createRequire(import.meta.url)("../psyche-core.js"), J = (f) => JSON.parse(readFileSync(f, "utf8"));

test("clozapine: India (product label), EU, UK and US schedules give the interval for the week of treatment", () => {
  const at = (r, d) => C.clzStep(r, d);
  for (const r of ["india", "eu", "uk", "us"]) assert.equal(at(r, 20).days, 7, r + " starts weekly");
  assert.ok(at("india", 18 * 7 + 10).days === 28 && at("india", 900).days === 28); assert.equal(at("uk", 18 * 7 + 10).days, 14); assert.equal(at("us", 150).days, 7); assert.equal(at("us", 220).days, 14);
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
test("violent patient: what fits, and what is ruled out", () => {
  const f = (c) => { const o = Object.fromEntries(C.rapid(c).map((x) => [x.id, x])); return { o, first: (Object.values(o).find((x) => x.first) || {}).id }; };
  assert.equal(f({ naive: 1 }).first, "lor"); assert.equal(f({ heart: 1 }).first, "lor"); assert.equal(f({ heart: 1 }).o.halpro.state, "no");
  for (const k of ["nms", "lewy"]) for (const d of ["halpro", "olz"]) assert.equal(f({ [k]: 1 }).o[d].state, "no", k + d);
  assert.equal(f({ olz: 1 }).o.lor.state, "no"); assert.equal(f({ olz: 1, naive: 1 }).first, undefined); assert.equal(f({ bzd: 1 }).o.olz.state, "no");
  assert.equal(f({ withdraw: 1, delirium: 1 }).first, "lor"); assert.equal(f({ delirium: 1 }).first, undefined); assert.equal(f({ delirium: 1, naive: 1 }).first, undefined);
  assert.equal(f({ drink: 1 }).o.olz.state, "no"); assert.equal(f({ drink: 1 }).o.mdz.state, "no");
  const w = J("psyche/duty.json").agitated.why; for (let i = 0; i < 4096; i++) { const c = {}; ["naive", "heart", "drink", "withdraw", "delirium", "old", "lewy", "breath", "nms", "olz", "bzd", "preg"].forEach((k, j) => { if (i >> j & 1) c[k] = 1; }); for (const x of C.rapid(c)) { x.why.forEach((k) => assert.ok(w[k], k)); assert.ok(!(x.first && x.state === "no")); } }
});
test("observation: hourly, or every 15 minutes for a named reason, and values that need a look now", () => {
  assert.equal(C.nextCheck({ start: 0, flags: {} }), 3600000); assert.equal(C.nextCheck({ start: 0, flags: { asleep: 1 } }), 900000); assert.equal(C.nextCheck({ start: 0, flags: {}, checks: [{ t: 1000 }] }), 3601000);
  assert.deepEqual(C.alarm({ rr: 8, spo2: 91, sbp: 90, temp: 38.1, hr: 131 }), ["rr", "spo2", "sbp", "temp", "hr"]); assert.deepEqual(C.alarm({ rr: 16, spo2: 97, sbp: 120, temp: 37, hr: 80 }), []);
  assert.deepEqual(C.readObs({ hr: "800", rr: "16" }), { obs: { rr: 16 }, bad: ["hr"] });
});
test("Mental Healthcare Act: section and dated deadlines", () => {
  assert.equal(C.section({ where: "other" }), "s94"); assert.equal(C.section({ where: "mhe", minor: true }), "s87"); assert.equal(C.section({ capacity: true, willing: true }), "s86"); assert.equal(C.section({ capacity: true, willing: false }), "none"); assert.equal(C.section({ capacity: false, need: true }), "s89"); assert.equal(C.section({ capacity: false, need: true, repeat: true }), "s90");
  const d = (s, o) => Object.fromEntries(C.deadlines(s, 0, o).map((x) => [x.k, x.at / 86400000])); assert.equal(d("s89").s89board, 7); assert.equal(d("s89", { woman: true }).s89board, 3); assert.equal(d("s89").s89end, 30); assert.equal(d("s90").s90board, 7); assert.equal(d("s90").s90end, 90); assert.equal(d("s94").s94end, 3); assert.equal(d("s87").minorBoard, 3);
});
test("clozapine counts and missed doses, lithium bands, late paliperidone", () => {
  assert.equal(C.clzAnc("uk", 1490), "ukStop"); assert.equal(C.clzAnc("uk", 1800), "ukAmber"); assert.equal(C.clzAnc("eu", 1200), "euMild"); assert.equal(C.clzAnc("eu", 900), "euStop"); assert.equal(C.clzAnc("us", 499), "usStop"); assert.equal(C.clzAnc("india", 1200), "ukStop"); assert.equal(C.clzAnc("india", 1700), "ukAmber"); assert.equal(C.clzStep("india", 125).words, "weekly"); assert.equal(C.clzStep("india", 900).days, 28); assert.equal(C.clzAnc("uk", 1.8 * 1000000), null);
  assert.equal(C.clzMissed("uk", 47), "resume"); assert.equal(C.clzMissed("uk", 49), "restart"); assert.equal(C.clzMissed("us", 40), "us1"); assert.equal(C.clzMissed("us", 60), "us2"); assert.equal(C.clzMissed("us", 80), "restart");
  assert.equal(C.liLevel(1.5), "toxic"); assert.equal(C.liLevel(1.3), "high"); assert.equal(C.liLevel(0.8), "in"); assert.equal(C.liLevel(0.9, true), "above"); assert.equal(C.liLevel(0.5, true), "inOld"); assert.equal(C.liLevel(0.5), "low");
  assert.equal(C.paliLate(42), "onTime"); assert.equal(C.paliLate(43), "twoDoses"); assert.equal(C.paliLate(183), "restart");
});
test("due dates: the next blood test or injection, and how late it is", () => {
  const T = C.dayNum("2026-12-25"), one = (m) => C.due(m, T)[0]; assert.equal(C.dayStr(one({ kind: "clozapine", region: "india", start: "2026-12-01", last: "2026-12-15" }).day), "2026-12-22"); assert.equal(one({ kind: "clozapine", region: "india", start: "2026-12-01", last: "2026-12-15" }).late, 3);
  assert.equal(C.dayStr(one({ kind: "depot", drug: "aripiprazole", start: "2026-11-01", last: "2026-12-01" }).day), "2026-12-29"); assert.equal(C.dayNum("2026-02-30"), null); assert.equal(C.dayStr(C.addMonths(C.dayNum("2026-08-31"), 6)), "2027-02-28");
});
test("switching: an irreversible MAOI is never started or stopped straight into another antidepressant", () => {
  for (const x of ["ssri", "flx", "snri", "mirt", "bup", "tca", "clo", "moc", "vor", "ago"]) { assert.ok(/Maoi|mocOut/.test(C.adSwitch(x, "maoi")), x); assert.equal(C.adSwitch("maoi", x), "fromMaoi"); } assert.equal(C.adSwitch("flx", "maoi"), "flxMaoi");
  assert.equal(C.apSwitch("clz", "sed"), "fromClz"); assert.equal(C.apSwitch("sed", "clz"), "toClz");
});
