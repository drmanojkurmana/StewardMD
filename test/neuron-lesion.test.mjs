// Neûron Lesion Lab model. The model works out signs from cut pathways; neuron/lesion/truth.json lists the clinical picture
// of each lesion, written separately. They must agree finding by finding, and anything the table does not list must be
// normal. Wrong side and wrong level are the most harmful mistakes a lesion trainer can teach, so mirror tests cover both.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const M = createRequire(import.meta.url)("../neuron-models/lesion.js");
const T = JSON.parse(readFileSync("neuron/lesion/truth.json", "utf8")).rows;
const JOF = { arm: ["biceps", "supinator", "triceps"], leg: ["knee", "ankle"] };
// Turn a clinical row into the full list of findings an examiner would write down.
function expected(r) {
  const f = new Set(r.other || []), early = r.stage === "early", jerks = {};
  for (const [b, limbs] of Object.entries(r.umn || {})) for (const l of limbs) {
    f.add(`weak-${l}-${b}`); f.add(`tone-${early ? "low" : "high"}-${l}-${b}`);
    for (const j of JOF[l]) jerks[j + "-" + b] = early ? (r.cord ? "absent" : "reduced") : "brisk";
    if (l === "leg") f.add(`plantar-${early && r.cord ? "silent" : "up"}-${b}`);
  }
  for (const [b, limbs] of Object.entries(r.stiff || {})) for (const l of limbs) { f.add(`tone-high-${l}-${b}`); f.add(`plantar-up-${b}`); for (const j of JOF[l]) jerks[j + "-" + b] = "brisk"; }
  for (const [b, limbs] of Object.entries(r.low || {})) for (const l of limbs) f.add(`tone-low-${l}-${b}`);
  for (const [b, o] of Object.entries(r.jerk || {})) for (const [j, v] of Object.entries(o)) jerks[j + "-" + b] = v;
  for (const [k, v] of Object.entries(jerks)) f.add(`jerk-${v}-${k}`);
  for (const [b, list] of Object.entries(r.weak || {})) for (const m of list) f.add(`weak-${m}-${b}`);
  for (const k of ["pin", "vib"]) for (const [b, list] of Object.entries(r[k] || {})) for (const x of list) f.add(`${k}-${x}@${b}`);
  for (const [b, v] of Object.entries(r.plantar || {})) f.add(`plantar-${v}-${b}`);
  for (const [e, q] of Object.entries(r.field || {})) f.add(`field-${e}:${q.slice().sort().join("+")}`);
  for (const [b, p] of Object.entries(r.patch || {})) f.add(`patch-${p}-${b}`);
  return [...f].sort();
}
const swap = (x) => x.replace(/(^|[-@:+])(R|L)(?=$|[-@:+])/g, (m, a, s) => a + M.opp(s));

test("every row of the clinical table matches the model, and nothing extra appears", () => {
  let n = 0;
  for (const r of T) { const e = expected(r); assert.deepEqual(M.findings(M.lesion(r.spot, r.side, r.stage)), e, `${r.spot} ${r.side} ${r.stage}`); n += e.length; }
  assert.ok(n > 350, n + " findings compared");
});
test("every place a learner can cut has a row, in both stages when the first days differ", () => {
  for (const [id, p] of Object.entries(M.SPOTS)) {
    const st = new Set(T.filter((r) => r.spot === id).map((r) => r.stage));
    assert.ok(st.has("late"), id); if (p.staged) assert.ok(st.has("early"), id + " early");
  }
});
test("mirror: a left lesion is the right one with left and right swapped, except language and neglect", () => {
  const one = /^(broca|wernicke|neglect-.)$/;
  for (const [id, p] of Object.entries(M.SPOTS)) for (const st of ["early", "late"]) {
    const R = M.findings(M.lesion(id, "R", st)).filter((x) => !one.test(x)), L = M.findings(M.lesion(id, "L", st)).filter((x) => !one.test(x));
    if (p.mid) assert.deepEqual(R, L, id); else assert.notDeepEqual(R, L, id);
    const flip = R.map(swap).map((x) => { const m = /^(field-.:)(.*)$/.exec(x); return m ? m[1] + m[2].split("+").sort().join("+") : x; }).sort();
    assert.deepEqual(flip, L, id + " " + st);
  }
});
test("crossing: brain and brainstem weakness is opposite, cord weakness is on the same side, pain is opposite in both", () => {
  const w = (id, s) => M.findings(M.lesion(id, s, "late")).filter((x) => /^weak-/.test(x)).map((x) => x.slice(-1));
  for (const s of ["R", "L"]) {
    for (const id of ["mca-sup", "aca", "capsule", "weber", "pons-ventral", "medulla-medial"]) assert.ok(w(id, s).length && w(id, s).every((x) => x === M.opp(s)), id);
    for (const id of ["cord-hemi", "root-c7", "root-l5", "root-s1", "plexus-upper", "plexus-lower", "radial", "ulnar", "median", "peroneal"]) assert.ok(w(id, s).length && w(id, s).every((x) => x === s), id);
    const h = M.lesion("cord-hemi", s, "late"), m = M.lesion("medulla-lateral", s, "late");
    assert.equal(h.pin[M.opp(s)].L3, 2); assert.equal(h.pin[s].L3, 0); assert.equal(h.vib[s].L3, 2); assert.equal(m.pin[M.opp(s)].L3, 2); assert.equal(m.pin[s].V, 2); assert.equal(m.pin[M.opp(s)].V, 0);
  }
});
test("forehead: spared above the facial nucleus, weak at or below it", () => {
  for (const s of ["R", "L"]) { assert.equal(M.lesion("capsule", s, "late").face[M.opp(s)], "lower"); for (const id of ["facial", "pons-ventral"]) assert.equal(M.lesion(id, s, "late").face[s], "whole"); }
});
test("arm more than leg in the middle cerebral territory; the same in the capsule; leg alone in the anterior cerebral", () => {
  const p = (id, m) => M.lesion(id, "L", "late").power.R[m];
  assert.ok(p("mca-sup", "wristExt") < p("mca-sup", "ankleDorsi")); assert.equal(p("capsule", "wristExt"), p("capsule", "ankleDorsi")); assert.equal(p("aca", "wristExt"), 5);
});
test("foot drop: inversion and hip abduction separate the L5 root from the peroneal nerve", () => {
  const r = M.lesion("root-l5", "L", "late").power.L, n = M.lesion("peroneal", "L", "late").power.L;
  assert.ok(r.ankleInvert < 5 && r.hipAbd < 5 && n.ankleInvert === 5 && n.hipAbd === 5);
});
test("eyes: one and a half leaves only the other eye turning out; the third nerve leaves its eye out and down", () => {
  const S = M.lesion("one-half", "R", "late");
  assert.deepEqual([M.eyes(S, "R").R.h, M.eyes(S, "R").L.h], [0, 0]);
  assert.deepEqual([M.eyes(S, "L").R.h, M.eyes(S, "L").L.h], [0, -1]);
  assert.equal(M.eyes(S, "L").L.beats, true);
  for (const s of ["R", "L"]) { const e = M.eyes(M.lesion("weber", s, "late"), "C")[s]; assert.ok(e.h * (s === "R" ? 1 : -1) > 0 && e.v < 0, "out and down " + s); }
  for (const s of ["R", "L"]) { const k = s === "R" ? 1 : -1, e = (g) => M.eyes(M.lesion("pons-ventral", s, "late"), g)[s].h * k; assert.ok(e("C") < 0); assert.ok(e(s) <= 0, "sixth: does not pass the midline outwards"); assert.equal(e(M.opp(s)), -1); }
  assert.ok(M.eyes(M.lesion("mca-sup", "L", "early"), "C").R.h < 0, "looks at the lesion, to the left");
});
test("judge marks side, level and structure one by one", () => {
  const j = M.judge({ spot: "capsule", side: "R" }, { spot: "capsule", side: "L" });
  assert.deepEqual([j.level, j.side, j.spot, j.right], [true, false, true, false]);
  assert.equal(M.judge({ spot: "root-l5", side: "L" }, { spot: "peroneal", side: "L" }).level, false);
  assert.equal(M.judge({ spot: "cauda", side: "R" }, { spot: "cauda", side: "L" }).right, true);
});
