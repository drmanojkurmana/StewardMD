// Neûron EEG Lab: the drawn trace is measured back, so each pattern has the rate, place and shape its recipe asks for.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../neuron-models/eeg.js"), quiet = { pdrHz: null, pdrUv: 0, betaUv: 1, thetaUv: 1, deltaUv: 1 };
const rec = (events, bg = quiet, sec = 20) => M.make({ seed: 7, sec, bg, events }), ch = (r, m, l) => M.montage(r, m).find((x) => x.label === l).data;
const near = (a, b, p, w) => assert.ok(Math.abs(a - b) <= b * p, `${w}: ${a} for ${b}`), at = (d, t) => d[Math.round(t * M.FS)], minAt = (d, a, b) => { let k = Math.round(a * M.FS); for (let i = k; i < b * M.FS; i++) if (d[i] < d[k]) k = i; return k / M.FS; };

test("the same recipe gives the same trace, and it is all numbers", () => {
  const e = M.TYPES.map((type, i) => ({ type, t: i, dur: 3, focus: type === "pop" ? "T3" : "gen", uv: 60 })), a = rec(e, undefined, 30), b = rec(e, undefined, 30);
  for (const k of M.EL) { assert.equal(a.ch[k].length, 6000); assert.deepEqual(a.ch[k], b.ch[k]); assert.ok(a.ch[k].every(Number.isFinite), k); }
  assert.throws(() => rec([{ type: "nonsense", t: 1, dur: 1 }]));
});
test("alpha: at the back, at its own rate, and it fades when the eyes open", () => {
  const r = rec([{ type: "eyesclosed", t: 0, dur: 10 }], { pdrHz: 10, pdrUv: 40, betaUv: 3, thetaUv: 3, deltaUv: 3 });
  near(M.dominantHz(r.ch.O1, 200, 1, 9), 10, 0.08, "alpha"); assert.ok(["O1", "O2"].includes(M.largest(r, 1, 9)[0])); assert.ok(M.rms(r.ch.O1, 200, 1, 9) > 3 * M.rms(r.ch.O1, 200, 11, 19));
});
test("repeating patterns keep their rate", () => {
  for (const [type, hz] of [["spikewave", 3], ["triphasic", 1.8], ["lpd", 1], ["gpd", 1.5]]) {
    const r = rec([{ type, t: 2, dur: 16, focus: type === "lpd" ? "T4" : "gen", hz, uv: 120 }]), d = r.ch[type === "lpd" ? "T4" : "Fz"], n = d.length, m = 200 / hz; let best = 0, lag = 0;
    for (let L = Math.round(m * 0.7); L < m * 1.35; L++) { let s = 0; for (let i = 500; i < n - 700; i++) s += d[i] * d[i + L]; if (s > best) { best = s; lag = L; } }
    near(200 / lag, hz, 0.15, type);
  }
});
test("fields: spike and wave is largest at the front, a focus is largest at its electrode", () => {
  assert.ok(["F3", "Fz", "F4"].includes(M.largest(rec([{ type: "spikewave", t: 2, dur: 10, focus: "gen", hz: 3, uv: 200 }]), 3, 11)[0]));
  for (const f of ["T3", "C4", "F7"]) assert.equal(M.largest(rec([{ type: "sharp", t: 5, dur: 0.4, focus: f, uv: 120 }]), 5, 5.4)[0], f);
});
test("a left temporal sharp wave reverses phase at T3 in the banana montage", () => {
  const r = rec([{ type: "sharp", t: 5, dur: 0.4, focus: "T3", uv: 150 }]), t = minAt(r.ch.T3, 5, 5.4);
  assert.ok(at(ch(r, "banana", "F7-T3"), t) > 30); assert.ok(at(ch(r, "banana", "T3-T5"), t) < -30); assert.ok(Math.abs(at(ch(r, "banana", "F8-T4"), t)) < 12);
});
test("a blink is positive at the front and nearly absent behind", () => { const r = rec([{ type: "blink", t: 5, dur: 0.4, uv: 150 }]); assert.ok(at(r.ch.Fp1, 5.15) > 120); assert.ok(Math.abs(at(r.ch.O1, 5.15)) < 12); assert.ok(at(ch(r, "banana", "Fp1-F3"), 5.15) > 70); });
test("triphasic waves reach the back later", () => { const r = rec([{ type: "triphasic", t: 5, dur: 0.3, focus: "gen", hz: 1.8, uv: 200 }]), pk = (d) => minAt(d.map((x) => -x), 4.9, 5.5); assert.ok(pk(r.ch.O1) - pk(r.ch.Fp1) > 0.05); });
test("burst suppression has real silence, and a flat stretch is flat", () => {
  const r = rec([{ type: "burstsup", t: 0, dur: 20, focus: "gen", gapSec: 5, uv: 120 }], { ...quiet, thetaUv: 15 }); assert.ok(M.rms(r.ch.Cz, 200, 3, 6) < 2); assert.ok(M.rms(r.ch.Cz, 200, 6.8, 7.7) > 25);
  assert.ok(M.rms(rec([{ type: "flat", t: 0, dur: 20 }], { ...quiet, thetaUv: 20 }).ch.Cz, 200, 2, 18) < 2);
});
test("a seizure slows, grows and spreads from its focus", () => {
  const r = rec([{ type: "seizure", t: 3, dur: 15, focus: "T4", hz: 7, hz2: 3, uv: 120 }]); assert.equal(M.largest(r, 5, 8)[0], "T4");
  assert.ok(M.dominantHz(r.ch.T4, 200, 4, 7) > M.dominantHz(r.ch.T4, 200, 14, 17) + 2); assert.ok(M.rms(r.ch.T4, 200, 14, 17) > 1.5 * M.rms(r.ch.T4, 200, 4, 6)); assert.ok(M.rms(r.ch.C4, 200, 14, 17) / M.rms(r.ch.T4, 200, 14, 17) > M.rms(r.ch.C4, 200, 4, 6) / M.rms(r.ch.T4, 200, 4, 6));
});
test("filters: drift goes, muscle goes, 50 Hz goes, alpha stays", () => {
  const sine = (hz) => Float32Array.from({ length: 4000 }, (_, i) => Math.sin(2 * Math.PI * hz * i / 200)), left = (hz, f) => M.rms(M.filter(sine(hz), 200, f), 200, 5, 19) / M.rms(sine(hz), 200, 5, 19);
  assert.ok(left(0.3, { lf: 1 }) < 0.35); assert.ok(left(60, { hf: 15 }) < 0.1); assert.ok(left(50, { notch: true }) < 0.05); assert.ok(left(10, { lf: 1, hf: 70, notch: true }) > 0.95);
});
test("a generalised or one-sided wave survives the subtraction of every montage", () => {
  for (const type of ["spikewave", "seizure", "gpd", "triphasic", "burstsup", "alphacoma", "slow", "beta", "hyperventilation"]) { const r = rec([{ type, t: 0, dur: 20, focus: "gen", gapSec: 3, uv: 100 }]); for (const m of ["banana", "transverse", "average"]) assert.ok(Math.max(...M.montage(r, m).map((c) => M.rms(c.data, 200, 2, 18))) > 8, type + " " + m); }
  const r = rec([{ type: "lpd", t: 0, dur: 20, focus: "L", hz: 1, uv: 120 }]), pk = (l) => M.rms(ch(r, "banana", l), 200, 1, 19); assert.ok(pk("F7-T3") + pk("F3-C3") > 2.5 * (pk("F8-T4") + pk("F4-C4")));
});
test("absence: the 3 Hz wave, not the alpha, is what the banana montage shows", () => {
  const r = rec([{ type: "eyesclosed", t: 0, dur: 20 }, { type: "spikewave", t: 5, dur: 10, focus: "gen", hz: 3, uv: 200 }], { pdrHz: 9.5, pdrUv: 40, betaUv: 5, thetaUv: 5, deltaUv: 5 }), hz = M.dominantHz(ch(r, "banana", "Fz-Cz"), 200, 6, 14); assert.ok(Math.abs(hz - 3) < 0.4 || Math.abs(hz - 6) < 0.6, "Fz-Cz " + hz);
});
test("marking: time and place one by one", () => {
  const m = { t0: 10, t1: 20, focus: "T3" }; assert.deepEqual(M.judgeMark(m, { t0: 11, focus: "T5" }), { time: true, place: true, right: true }); assert.equal(M.judgeMark(m, { t0: 11, focus: "T4" }).place, false);
  assert.equal(M.judgeMark(m, { t0: 5, focus: "T3" }).time, false); assert.equal(M.judgeMark(m, null).right, false); assert.ok(M.judgeMark({ ...m, focus: "gen" }, { t0: 10, focus: "gen" }).right); assert.ok(M.judgeMark({ ...m, focus: "gen" }, { t0: 10, focus: "O2" }).right);
});
test("the 24 cases", { skip: !existsSync("neuron/eeg/cases.json") && "content not written yet" }, () => {
  const C = JSON.parse(readFileSync("neuron/eeg/cases.json", "utf8")).cases; assert.equal(C.length, 24); assert.equal(new Set(C.map((c) => c.id)).size, 24);
  for (const c of C) {
    const r = M.make(c.trace); assert.ok(M.EL.every((e) => r.ch[e].every(Number.isFinite)), c.id); assert.ok(M.MONT[c.montage], c.id); assert.equal(c.ask.options.filter((o) => o.correct === true).length, 1, c.id);
    const m = c.ask.mark; if (m) { assert.ok(m.t0 >= 0 && m.t1 <= c.trace.sec, c.id); assert.ok(M.judgeMark(m, m).right, c.id); if (!c.trace.events.some((e) => e.type === "flat")) { const big = Math.max(...M.montage(r, c.montage).map((x) => { let v = 0; for (let i = Math.round(m.t0 * 200); i < Math.min(x.data.length, m.t1 * 200); i++) v = Math.max(v, Math.abs(x.data[i])); return v; })); assert.ok(big > 25, c.id + " only " + big.toFixed(0) + " uV on screen"); } }
    assert.equal(c.review, "ai_drafted"); assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(c)), c.id + " dash"); assert.ok(!/\d\s?(mg|mcg|ml)\b/i.test(JSON.stringify(c)), c.id + " dose");
  }
});
