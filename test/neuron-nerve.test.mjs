// Neûron Nerve Lab: speed comes from distance and time, and each case shows the pattern it is meant to teach.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../neuron-models/nerve.js"), J = (f) => JSON.parse(readFileSync(f, "utf8"));
const motor = { kind: "motor", nerve: "median", distMm: 220, dml: 3.5, proxLat: 7.5, ampDist: 10, ampProx: 9.5, durDist: 5, durProx: 5.3, f: 27 }, sens = { kind: "sensory", nerve: "median", distMm: 140, onset: 2.5, peak: 3.2, uv: 40 };
const norms = { motor: { median: { dmlMax: 4.4, ampMin: 4, cvMin: 49, fMax: null } }, sensory: { median: { ampMin: 20, cvMin: 50, peakMax: null } } }; // made-up limits for this test only

test("speed: distance over the time between the two sites", () => { assert.equal(M.cv(motor), 55); assert.equal(M.cv(sens), 56); assert.equal(M.cv({ ...motor, ampProx: 0, proxLat: null }), null); assert.equal(M.cv({ ...sens, uv: 0, onset: null }), null); });
test("the wave starts at its latency, reaches its size and lasts its duration", () => {
  const w = M.wave(motor, "dist", 20, 2001), first = w.find((p) => p.v > 0.05), top = Math.max(...w.map((p) => p.v)), back = w.find((p) => p.v < 0);
  assert.ok(Math.abs(first.t - 3.5) < 0.2); assert.ok(Math.abs(top - 10) < 0.05); assert.ok(Math.abs(back.t - 8.5) < 0.05); assert.ok(M.wave({ ...motor, ampDist: 0, dml: null }, "dist", 20, 50).every((p) => p.v === 0));
});
test("block and dispersion are told apart", () => { assert.deepEqual(M.drop({ ...motor, ampProx: 4, durProx: 5.2 }), { amp: 60, area: 58, spread: 4 }); const d = M.drop({ ...motor, ampProx: 5, durProx: 9 }); assert.equal(d.amp, 50); assert.equal(d.area, 10); assert.equal(d.spread, 80); });
test("junction tests", () => { assert.equal(M.decrement([10, 9, 8, 7.5, 7.6]), 25); assert.equal(M.increment(1, [2.5, 2.2]), 150); });
test("only values outside a known limit are flagged", () => { assert.deepEqual(M.flags(motor, norms), []); assert.deepEqual(M.flags({ ...motor, dml: 6, proxLat: 12, ampDist: 2, f: 60 }, norms), ["dml", "amp", "cv"]); assert.deepEqual(M.flags({ ...motor, nerve: "tibial" }, norms), []); });
test("the 16 cases", { skip: !existsSync("neuron/nerve/cases.json") && "content not written yet" }, () => {
  const C = J("neuron/nerve/cases.json").cases, N = J("neuron/nerve/norms.json"); assert.equal(C.length, 16); assert.equal(new Set(C.map((c) => c.id)).size, 16); assert.match(N.source.url, /^https:\/\//);
  for (const c of C) {
    const p = c.ask.pattern, S = c.studies, fl = S.flatMap((s) => M.flags(s, N)), rns = S.filter((s) => s.kind === "rns"); assert.equal(c.ask.options.filter((o) => o.correct === true).length, 1, c.id);
    if (p === "normal") assert.deepEqual(fl, [], c.id); if (p === "axonal") assert.ok(fl.includes("amp"), c.id); if (p === "demyelinating") assert.ok(fl.includes("cv"), c.id); if (p === "block") assert.ok(S.some((s) => s.kind === "motor" && M.drop(s).area >= 50), c.id);
    if (p === "nmj-post") assert.ok(rns.some((s) => M.decrement(s.amps) > 10), c.id); if (p === "nmj-pre") assert.ok(rns.some((s) => s.after && M.increment(s.amps[0], s.after) >= 100), c.id);
    assert.equal(c.review, "ai_drafted"); assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(c)), c.id + " dash");
  }
});
