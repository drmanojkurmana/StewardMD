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
test("setting zero with one person makes that person 0 dB and finds a patient's loss on the same headphones", () => {
  const sens = { 250: -52, 500: -61, 1000: -66, 2000: -63, 4000: -65, 8000: -55 }; // dBFS a normal ear just hears
  const cal = run(C.session({ ears: ["R"], ...C.CAL, rnd: rng(7) }), (t) => t.level >= sens[t.f]);
  const p = Object.fromEntries(C.F.map((f) => [f, cal.points["R:" + f]])); assert.equal(C.calCheck(p), "ok");
  const z = C.zero([p]), max = C.limits(z), loss = { 250: 10, 500: 15, 1000: 20, 2000: 35, 4000: 50, 8000: 45 };
  const db = (t) => 20 * Math.log10(C.gain(z, t.f, t.level));
  const s = run(C.session({ ears: ["R", "L"], min: -10, start: 40, max, rnd: rng(11) }), (t) => db(t) >= sens[t.f] + (t.ear === "R" ? loss[t.f] : 0));
  for (const f of C.F) { assert.ok(Math.abs(s.points["R:" + f] - loss[f]) <= 5, `R ${f} ${s.points["R:" + f]}`); assert.ok(Math.abs(s.points["L:" + f]) <= 5, `L ${f}`); }
  assert.deepEqual(C.reliable(s), []); assert.ok(s.silent >= 6);
});
test("volume set too low or too high is caught before a patient is tested", () => {
  assert.equal(C.calCheck({ ...flat(-60), 250: null }), "quiet"); assert.equal(C.calCheck({ ...flat(-60), 1000: -80 }), "loud");
});
test("loudness never passes 80 dB HL or 3 dB below full scale, even if the zero is wrong", () => {
  for (const z of [-85, -60, -25]) { const m = C.limits(flat(z)); for (const f of C.F) { assert.ok(m[f] <= 80 && z + m[f] <= -3); assert.ok(C.gain(flat(z), f, 500) <= Math.pow(10, -3 / 20) + 1e-9); } }
});
test("a patient who taps without a tone, or whose repeat differs, is marked unreliable", () => {
  const s = C.session({ ears: ["R", "L"], min: -10, start: 40, max: 80, rnd: rng(3) }); let t; while ((t = C.next(s))) C.reply(s, t.silent || t.level >= 20);
  assert.ok(C.reliable(s).includes("taps"));
  const d = C.session({ ears: ["R"], min: -10, start: 40, max: 80, rnd: rng(5) }); while ((t = C.next(d))) C.reply(d, !t.silent && t.level >= (d.q[d.i].again ? 40 : 20));
  assert.ok(C.reliable(d).includes("repeat")); assert.equal(d.points["R:1000"], 20);
});
test("a careless listener (15% misses) is still within 10 dB at most tones", () => {
  let ok = 0, n = 0; for (let k = 1; k <= 60; k++) { const r = rng(k * 97), s = run(C.session({ ears: ["R"], min: -10, start: 40, max: 80, rnd: r }), (t) => t.level >= 30 && r() > 0.15); for (const f of C.F) { n++; if (s.points["R:" + f] != null && Math.abs(s.points["R:" + f] - 30) <= 10) ok++; } }
  assert.ok(ok / n > 0.95, String(ok / n));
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
test("a setup that cannot go loud enough is refused; 20 dB is a loss; not-heard points make no false shape; both ears can be warned about", () => {
  assert.equal(C.calCheck(flat(-40)), "weak"); assert.equal(C.calCheck(flat(-60)), "ok");
  const r20 = C.read(both(20, 20)); assert.equal(r20.ears.R.grade, "mild"); assert.equal(r20.loss, true);
  const none = Object.fromEntries(C.F.flatMap((f) => [["R:" + f, null], ["L:" + f, null]]));
  assert.equal(C.read(none, { ...flat(60), 4000: 80, 8000: 65 }).ears.R.shape, "flat"); assert.equal(C.read(none, { ...flat(75), 4000: 45, 8000: 45 }).ears.R.shape, "flat");
  assert.deepEqual([...new Set(C.read(both({ ...flat(10), 500: 60 }, { ...flat(10), 4000: 60 })).cross.map((x) => x.ear))].sort(), ["L", "R"]);
});
