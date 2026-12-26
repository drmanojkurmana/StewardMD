/* shift-core.js: tap counters against a metronome, timers, pulse practice, hand hygiene, duty card. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const S = req("../shift-core.js"), ECG = req("../codeblue-ecg.js");

test("every counter is within 2 per minute of a metronome at 20, 60, 120 and 180", () => {
  for (const use of ["rr", "nhr", "drip"]) for (const bpm of [20, 60, 120, 180]) {
    if (use === "nhr" && bpm === 20) continue; // a 3 s gap starts a new count: no newborn rate is read at 20
    const c = S.tapRate(use), gap = 60000 / bpm; let seed = 7;
    const jit = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 60; // +-30 ms finger jitter
    for (let i = 0; i <= Math.max(20, bpm); i++) c.tap(1000 + i * gap + jit());
    assert.ok(Math.abs(c.rate() - bpm) <= 2, use + " at " + bpm + " reads " + c.rate());
  }
});
test("no number until there are enough taps, double taps ignored, undo takes one back", () => {
  const c = S.tapRate("rr"); c.tap(0); c.tap(100); c.tap(3000); c.tap(6000);
  assert.equal(c.count(), 3); assert.equal(c.dropped(), 1); assert.equal(c.rate(), null); assert.equal(c.need(), 1);
  c.tap(9000); assert.equal(c.rate(), 20); c.undo(); assert.equal(c.rate(), null);
});
test("newborn counter follows a change and starts again after a gap", () => {
  const c = S.tapRate("nhr"); let t = 0; for (let i = 0; i < 40; i++) c.tap(t += 1200); for (let i = 0; i < 16; i++) c.tap(t += 500);
  assert.ok(Math.abs(c.rate() - 120) <= 2); c.tap(t += 5000); assert.equal(c.count(), 1); assert.equal(c.rate(), null);
});
test("newborn bands sit on 60 and 100", () => {
  assert.deepEqual([59.9, 60, 99.9, 100, null].map(S.newbornBand), ["below60", "below100", "below100", "atLeast100", null]);
});
test("drip: mL per hour needs the drop factor", () => {
  assert.equal(S.dripMlh(20, 20), 60); assert.equal(S.dripMlh(60, 60), 60); assert.equal(S.dripMlh(20, null), null); assert.equal(S.dripMlh(null, 20), null);
});
test("timers: up to 8, numbers reused, survive a restart by end time, and a notice never holds the label", () => {
  const t = S.timers(null); for (let i = 0; i < 8; i++) assert.ok(t.add("Bed " + i, 60, 0)); assert.equal(t.add("ninth", 60, 0), null);
  t.remove(3); assert.equal(t.add("again", 30, 0).n, 3); const back = S.timers(JSON.parse(JSON.stringify(t.dump())));
  assert.equal(back.all().length, 8); assert.deepEqual(back.due(30000).map((x) => x.n), [3]); assert.equal(back.due(60000).length, 8);
  assert.equal(S.noteText(2), "Timer 2 is due"); assert.ok(!/again|Bed/.test(S.noteText(3) + S.noteText(3, true)));
});
test("pulse practice beats are the beats of the strip that is shown", () => {
  for (const p of S.PULSES) { const b = S.beats(ECG, p.id), d = ECG.describe(p.ecg); assert.equal(b.length, d.qrsTimes.length); assert.equal(b[0], 0); assert.ok(b.length >= 4, p.id); }
  const gaps = (id) => { const b = S.beats(ECG, id); return b.slice(1).map((x, i) => x - b[i]); }, spread = (a) => Math.max(...a) - Math.min(...a);
  for (const id of ["normal", "slow", "fast"]) assert.ok(spread(gaps(id)) < 60, id); for (const id of ["irregular", "ectopic", "grouped"]) assert.ok(spread(gaps(id)) > 150, id);
});
test("hand hygiene follows the WHO order and times", () => {
  assert.equal(S.handSteps("rub").length, 8); assert.equal(S.handSteps("wash").length, 10);
  assert.equal(S.handScore("rub", 19, 8).inTime, false); assert.equal(S.handScore("wash", 41, 9).inTime, true);
});
test("duty card holds only the doctor's own numbers", () => {
  const d = S.duty({ start: 1, end: 1 + 12 * 3600e3, steps: 14210.4, floors: 22, maxHr: 141, hospital: "X", patients: 30 });
  assert.deepEqual(Object.keys(d).sort(), ["end", "floors", "hours", "maxHr", "start", "steps"]); assert.equal(d.hours, 12); assert.equal(S.duty({ start: 5, end: 5 }), null);
});
test("app text: Reference only, no em-dash", async () => {
  const fs = await import("node:fs"); for (const f of ["shift-core.js", "shift-tools.js", "accessory-shell.js"]) { const s = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8"); assert.ok(!/\u2014/.test(s), f); assert.ok(!/["'>][^"'<]*\bsource\b/i.test(s), f); }
});
