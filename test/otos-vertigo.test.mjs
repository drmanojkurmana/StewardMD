// Otós Vertigo Lab model. Directions come from canal physiology in the model and from an independent clinical table in
// otos/vertigo/truth.json; the two must agree on every row. Left and right are the likeliest serious bug, so mirror and
// screen tests cover both sides. Repositioning is tested on a particle in the canal under gravity.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const V = createRequire(import.meta.url)("../otos-models/vertigo.js");
const J = (f) => JSON.parse(readFileSync("otos/vertigo/" + f, "utf8"));
const T = J("truth.json").rows, M = J("manoeuvres.json").manoeuvres, C = J("cases.json").cases;
const dir = (x, r, l) => (x > 0 ? r : x < 0 ? l : "none");
const steps = (id, side) => M.find((m) => m.id === id).steps[side];

test("198 rows: the physiology model agrees with the independent clinical table", () => {
  assert.equal(T.length, 198);
  for (const r of T) {
    const n = V.nystagmus(r.condition, r.side, r.test), w = r.nystagmus;
    assert.equal(n.present, w.present, r.id);
    assert.equal(dir(n.h, "patientRight", "patientLeft"), w.horizontal, r.id + " horizontal");
    assert.equal(dir(n.v, "up", "down"), w.vertical, r.id + " vertical");
    assert.equal(dir(n.t, "patientRight", "patientLeft"), w.torsionUpperPole, r.id + " torsion");
    assert.deepEqual(n.latency, w.latencySec, r.id + " latency"); assert.deepEqual(n.duration, w.durationSec, r.id + " duration");
    assert.equal(n.stronger, w.stronger, r.id + " stronger");
    const im = /^impulse-(R|L)$/.exec(r.test);
    if (im) assert.equal(V.impulse(r.condition, r.side, im[1]), r.impulse, r.id);
    if (r.test === "skew") assert.equal(V.skew(r.condition), r.skew, r.id);
  }
});
test("mirror: a left-sided lesion is the right-sided one with left and right swapped", () => {
  const swap = (t) => t.replace(/-(R|L)$/, (m, s) => "-" + V.opp(s));
  for (const c of ["pc-canal", "pc-cupula", "hc-geo", "hc-apo", "ac-canal", "neuritis", "central-pica", "central-aica"]) for (const t of V.TESTS) {
    const r = V.nystagmus(c, "R", t), l = V.nystagmus(c, "L", swap(t));
    assert.deepEqual([l.h + r.h, l.v - r.v, l.t + r.t, l.stronger, l.present], [0, 0, 0, r.stronger, r.present], c + " " + t);
  }
});
test("examiner's view: right posterior canal BPPV beats up with the upper pole to the examiner's LEFT", () => {
  const s = V.toScreen(V.nystagmus("pc-canal", "R", "dixhallpike-R"));
  assert.deepEqual(s, { x: 0, y: -1, rot: -1 });
  assert.equal(V.toScreen(V.nystagmus("hc-geo", "R", "roll-R")).x, -1, "beats to the patient's right, the examiner's left");
  assert.equal(V.toScreen(V.nystagmus("neuritis", "R", "gaze-centre")).x, 1);
});
test("geotropic beats to the lower ear on both sides, apogeotropic to the upper ear", () => {
  for (const s of ["R", "L"]) for (const to of ["R", "L"]) {
    const down = to === "R" ? 1 : -1;
    assert.equal(V.nystagmus("hc-geo", s, "roll-" + to).h, down); assert.equal(V.nystagmus("hc-apo", s, "roll-" + to).h, -down);
  }
});
test("the eye drifts slowly and resets quickly in the named direction; latency and fatigue show", () => {
  const n = V.nystagmus("hc-geo", "R", "roll-R"); let up = 0, down = 0;
  for (let t = 6; t < 8; t += 0.01) { const d = V.eyeAt(n, t + 0.01).h - V.eyeAt(n, t).h; if (d > 0) up = Math.max(up, d); else down = Math.max(down, -d); }
  assert.ok(up > down * 3, "fast phase to the patient's right");
  assert.equal(V.eyeAt(V.nystagmus("pc-canal", "R", "dixhallpike-R"), 0.5).amp, 0, "latency");
  assert.equal(V.eyeAt(V.nystagmus("pc-canal", "R", "dixhallpike-R"), 60).amp, 0, "gone within a minute");
  assert.ok(V.eyeAt(V.nystagmus("pc-cupula", "R", "dixhallpike-R"), 90).amp > 0.9, "cupulolithiasis persists");
});
test("HINTS: neuritis is peripheral, PICA and AICA strokes are central, brief positional vertigo is not tested", () => {
  for (const s of ["R", "L"]) {
    assert.deepEqual(V.hints("neuritis", s), { valid: true, normalImpulse: false, directionChanges: false, skew: false, central: false });
    assert.equal(V.hints("central-pica", s).normalImpulse, true); assert.equal(V.hints("central-pica", s).central, true);
    assert.equal(V.hints("central-aica", s).normalImpulse, false); assert.equal(V.hints("central-aica", s).central, true);
    assert.equal(V.hints("pc-canal", s).valid, false);
  }
  for (const c of C) if (c.hintsValid) assert.equal(c.timing, "acute-continuous", c.id);
});
test("Dix-Hallpike moves right-sided debris away from the cupula, which excites the posterior canal", () => {
  const p = V.runSteps("p", "R", steps("dixhallpike", "R").slice(0, 2));
  assert.ok(p.path[1].a > p.path[0].a + 60); assert.equal(p.cleared, false);
});
test("Epley clears the posterior canal on its own side only", () => {
  for (const s of ["R", "L"]) {
    assert.equal(V.runSteps("p", s, steps("epley", s)).cleared, true, s);
    assert.equal(V.runSteps("p", V.opp(s), steps("epley", s)).cleared, false, "wrong side " + s);
  }
});
test("barbecue roll and Gufoni clear the horizontal canal on their own side; the wrong Gufoni does not", () => {
  for (const s of ["R", "L"]) {
    assert.equal(V.runSteps("h", s, steps("bbq", s)).cleared, true, "bbq " + s);
    assert.equal(V.runSteps("h", s, steps("gufoni-geo", s)).cleared, true, "gufoni " + s);
    assert.equal(V.runSteps("h", V.opp(s), steps("gufoni-geo", s)).cleared, false, "wrong side " + s);
  }
});
test("Gufoni for apogeotropic BPPV moves front-arm debris to the back arm", () => {
  for (const s of ["R", "L"]) {
    const p = V.runSteps("h-front", s, steps("gufoni-apo", s));
    assert.ok(p.path[2].a < 0 || p.cleared, s + " " + p.path.map((x) => Math.round(x.a)).join(","));
  }
});
test("cases: conditions the model knows, one right treatment, an explanation for each wrong option", () => {
  assert.equal(C.length, 20);
  for (const c of C) {
    assert.equal(c.treat.filter((t) => t.correct).length, 1, c.id);
    assert.ok(c.options.some((o) => o.id === c.dx), c.id);
    for (const o of c.options) if (o.id !== c.dx) assert.ok(c.whyNot[o.id] && /[\u0900-\u097F]/.test(c.whyNot[o.id].hi), c.id + " " + o.id);
  }
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify([C, M])));
});
