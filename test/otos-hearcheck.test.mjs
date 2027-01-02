// Otós hearing test logic: the threshold search finds the true level, a listener's own hearing sets zero, silent checks
// catch false taps, loudness is capped, and the reading follows WHO 2021 and NICE NG98.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const C = createRequire(import.meta.url)("../otos-models/hearcheck.js");
const rng = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const run = (s, hears) => { let t, n = 0; while ((t = C.next(s))) { C.reply(s, t.silent ? false : hears(t)); assert.ok(++n < 900); } return s; };
const flat = (v) => Object.fromEntries(C.F.map((f) => [f, v]));
const both = (r, l) => Object.fromEntries(C.F.flatMap((f) => [["R:" + f, typeof r === "number" ? r : r[f]], ["L:" + f, typeof l === "number" ? l : l[f]]]));

test("the search returns the exact level for every steady listener, from any start", () => {
  for (let th = -10; th <= 80; th += 5) for (const start of [0, 20, 40, 60]) {
    const s = C.stair({ min: -10, max: 80, start }); while (!s.done) C.answer(s, s.level >= th);
    assert.equal(s.result, th, `${th} from ${start}`); assert.ok(s.n <= 25);
  }
  const deaf = C.stair({ min: -10, max: 80, start: 40 }); while (!deaf.done) C.answer(deaf, false);
  assert.equal(deaf.result, null);
});
const sens = { 500: -61, 1000: -66, 2000: -63, 4000: -65, 8000: -55 }; // dBFS a normal ear just hears
const cal = (hears, seed) => { const s = run(C.session({ ears: ["R"], ...C.CAL, rnd: rng(seed || 7) }), hears); return Object.fromEntries(C.TONES.map((f) => [f, s.points["R:" + f]])); };
const patient = (o) => C.session({ ears: ["R", "L"], min: C.FLOOR, start: 40, mean: 30, max: 75, rnd: rng(11), ...o });
test("Apple headphones: zero at half volume follows ResearchKit's sum, worked by hand", () => {
  // AirPods Pro 2 at 1000 Hz: 9.27 dB SPL is 0 dB HL. A full-volume tone at -30 dBFS gives 83.67, half volume takes 29 off.
  assert.ok(Math.abs(C.apple("pro2")[1000] - (9.27 - (83.67 - 29 + 30))) < 1e-9); assert.ok(Math.abs(C.apple("pro2")[1000] + 75.4) < 1e-9);
  assert.ok(Math.abs(C.apple("max")[4000] - (8.79 - (82.7 - 27 + 30))) < 1e-9); assert.equal(C.apple("p3"), null);
  for (const k of ["pro1", "pro2", "pro3", "ap1", "ap3", "ap4", "max", "wire"]) { const z = C.apple(k), m = C.limits(z); for (const f of C.TONES) { assert.ok(z[f] < -65 && z[f] > -82, k + f); assert.ok(m[f] >= 60 && z[f] + m[f] <= -3, k + f + " " + m[f]); } }
});
test("setting zero with one person makes that person 0 dB and finds a patient's loss on the same headphones", () => {
  const p = cal((t) => t.level >= sens[t.f]); assert.equal(C.calCheck(p), "ok");
  const z = C.zero([p]), max = C.limits(z), loss = { 500: 15, 1000: 20, 2000: 35, 4000: 50, 8000: 45 }, db = (t) => 20 * Math.log10(C.gain(z, t.f, t.level));
  const s = run(patient({ max }), (t) => db(t) >= sens[t.f] + (t.ear === "R" ? loss[t.f] : 0));
  for (const f of C.TONES) assert.ok(Math.abs(s.points["R:" + f] - loss[f]) <= 5, `R ${f} ${s.points["R:" + f]}`);
  for (const f of C.TONES) assert.equal(s.points["L:" + f], C.FLOOR);
  assert.deepEqual(C.reliable(s), []);
});
test("steady listeners from 0 to 70 dB: within 5 dB at every tone, not heard only past the limit, and at most 100 presentations", () => {
  for (let th = 0; th <= 90; th += 5) for (let k = 1; k < 9; k++) {
    let n = 0; const s = run(patient({ rnd: rng(k * 131) }), (t) => (n++, t.level >= th)); assert.ok(n <= 100, `${th}: ${n}`);
    for (const q in s.points) { const v = s.points[q]; if (th > 75) assert.equal(v, null, `${th} ${q}`); else assert.ok(v !== null && Math.abs(v - Math.max(C.FLOOR, th)) <= 5, `${th} ${q} ${v}`); }
  }
});
test("no tone jumps more than 20 dB above the one before it at the same pitch", () => {
  const s = patient({}); let was = null, key = ""; run(s, (t) => { const k = t.ear + t.f + s.i; if (k === key) assert.ok(t.level - was <= 20, `${was} to ${t.level}`); key = k; was = t.level; return false; });
});
test("one dead ear: the other ear opens at the start level at most and is still read right, both ways round", () => {
  for (const dead of ["R", "L"]) for (const th of [10, 30, 50]) for (let k = 1; k < 6; k++) {
    const open = {}, s = run(patient({ rnd: rng(k * 71) }), (t) => { if (!(t.ear in open)) open[t.ear] = t.level; return t.ear !== dead && t.level >= th; });
    assert.ok(open.R <= 40 && open.L <= 40, JSON.stringify(open)); const good = dead === "R" ? "L" : "R";
    for (const f of C.TONES) { assert.equal(s.points[dead + ":" + f], null); assert.ok(Math.abs(s.points[good + ":" + f] - th) <= 5, `${good}${f} ${s.points[good + ":" + f]} for ${th}`); }
  }
});
test("average listeners (blurred threshold, 5% slips): 9 in 10 points within 5 dB, 98 in 100 within 10, about 4 minutes", () => {
  let n5 = 0, n10 = 0, n = 0, tones = 0, tests = 0, sum = 0;
  for (let k = 1; k <= 300; k++) { const r = rng(k * 97), th = 15 + r() * 50, s = run(patient({ rnd: r }), (t) => (tones++, r() < 0.05 + 0.9 / (1 + Math.exp(-(t.level - th) / 2.5)))); tests++; for (const q in s.points) { n++; const d = s.points[q] == null ? 99 : Math.abs(s.points[q] - Math.ceil(th / 5) * 5); sum += d === 99 ? 0 : s.points[q] - Math.ceil(th / 5) * 5; if (d <= 5) n5++; if (d <= 10) n10++; } }
  assert.ok(n5 / n > 0.86 && n10 / n > 0.98, `${n5 / n} ${n10 / n}`); assert.ok(Math.abs(sum / n) < 1.5, "bias " + sum / n); assert.ok(tones / tests < 95, String(tones / tests));
});
test("volume: one change is enough for any phone, whichever way it was wrong", () => {
  for (let off = -45; off <= 30; off += 5) for (const step of [3, 4, 5]) { // off: how wrong the volume is; step: dB a press
    const p = cal((t) => t.level >= sens[t.f] + off); if (C.calCheck(p) === "ok") continue;
    const v = C.presses(p, 8); assert.ok(v >= 2 && v <= 15 && v !== 8);
    const q = cal((t) => t.level >= sens[t.f] + off - (v - 8) * step); assert.notEqual(C.calCheck(q), "quiet", `${off} ${step}`);
  }
  const f5 = (v) => Object.fromEntries(C.TONES.map((f) => [f, v])); assert.equal(C.calCheck({ ...f5(-60), 8000: null }), "quiet"); assert.equal(C.calCheck(f5(-95)), "loud"); assert.equal(C.calCheck(f5(-90)), "ok"); assert.equal(C.calCheck(f5(-40)), "weak");
});
test("loudness never passes 80 dB HL or 3 dB below full scale, even if the zero is wrong", () => {
  for (const z of [-95, -60, -25]) { const m = C.limits(flat(z)); for (const f of C.TONES) { assert.ok(m[f] <= 80 && z + m[f] <= -3); assert.ok(C.gain(flat(z), f, 500) <= Math.pow(10, -3 / 20) + 1e-9); } }
});
test("a patient who taps without a tone, or whose repeat differs, is marked unreliable", () => {
  const s = patient({ rnd: rng(3) }); let t; while ((t = C.next(s))) C.reply(s, t.silent || t.level >= 20); assert.ok(C.reliable(s).includes("taps"));
  const d = patient({ rnd: rng(5) }); while ((t = C.next(d))) C.reply(d, !t.silent && t.level >= (d.q[d.i].again ? 40 : 20)); assert.ok(C.reliable(d).includes("repeat")); assert.equal(d.points["R:1000"], 20);
});
test("the progress bar never goes back and ends full; the minutes left are at least 1", () => {
  let was = 0; const s = patient({}); run(s, (t) => { const p = C.progress(s); assert.equal(p, s.i / s.q.length); assert.ok(p >= was && C.minutes(s) >= 1); was = p; return t.level >= 55; }); assert.equal(C.progress(s), 1);
});
test("reading: WHO 2021 bands per ear, shapes, and the limits of air conduction", () => {
  const g = (v) => C.read(both(v, v)).ears.R.grade;
  assert.deepEqual([15, 20, 35, 50, 65, 80, 95].map(g), ["normal", "mild", "moderate", "modsevere", "severe", "profound", "complete"]);
  assert.equal(C.read(both(10, 10)).loss, false);
  assert.equal(C.read(both({ ...flat(10), 4000: 45, 8000: 20 }, 10)).ears.R.shape, "dip4");
  assert.equal(C.read(both({ ...flat(15), 4000: 50, 8000: 60 }, 10)).ears.R.shape, "high");
  assert.equal(C.read(both({ 250: 50, 500: 45, 1000: 40, 2000: 20, 4000: 15, 8000: 15 }, 10)).ears.R.shape, "low");
  assert.equal(C.read(both(30, 10)).asym, true); assert.equal(C.read(both({ ...flat(10), 2000: 30 }, 10)).asym, false);
  assert.equal(C.read(both(60, 10)).cross.length, 6); assert.equal(C.read(both(60, 10)).cross[0].ear, "R");
  const lim = C.read({ ...both(10, 10), "R:4000": null }, flat(70)).ears.R; assert.ok(lim.atLeast); assert.equal(lim.avg, (30 + 75) / 4);
});
test("a level heard less than half the time on the way up is not the threshold", () => {
  const s = C.stair({ min: -10, max: 80, start: 40 }); let up = 0; // sure at 35, hears 30 on 1 climb in 3
  while (!s.done) { const l = s.level, asc = s.up && s.any; C.answer(s, l >= 35 || (l === 30 && asc && ++up % 3 === 0)); }
  assert.equal(s.result, 35);
});
test("20 dB is a loss; not-heard points make no false shape; both ears can be warned about", () => {
  const r20 = C.read(both(20, 20)); assert.equal(r20.ears.R.grade, "mild"); assert.equal(r20.loss, true);
  const none = Object.fromEntries(C.F.flatMap((f) => [["R:" + f, null], ["L:" + f, null]]));
  assert.equal(C.read(none, { ...flat(60), 4000: 80, 8000: 65 }).ears.R.shape, "flat"); assert.equal(C.read(none, { ...flat(75), 4000: 45, 8000: 45 }).ears.R.shape, "flat");
  assert.deepEqual([...new Set(C.read(both({ ...flat(10), 500: 60 }, { ...flat(10), 4000: 60 })).cross.map((x) => x.ear))].sort(), ["L", "R"]);
});
