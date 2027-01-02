// The state sent to the shared 3D patient, against the clinical codes of the model: every one of the 32 places, both sides,
// early and late, and the 20 stroke cases. The expected side is read from findings(), never from neuron-patient.js.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url), P = req("../neuron-patient.js"), M = req("../neuron-models/lesion.js"), K = req("../neuron-models/stroke.js"), J = (f) => JSON.parse(readFileSync(f, "utf8"));
const all = Object.keys(M.SPOTS).flatMap((id) => ["R", "L"].flatMap((s) => ["early", "late"].map((st) => { const X = M.lesion(id, s, st); return { n: `${id} ${s} ${st}`, X, F: new Set(M.findings(X)), other: M.opp }; })));
const sides = ["R", "L"], out = (s) => (s === "R" ? 1 : -1);

test("32 places, both sides, both stages", () => { assert.equal(Object.keys(M.SPOTS).length, 32); assert.equal(all.length, 128); });
test("face, tongue and lids: the weak side is the side of the finding", () => {
  for (const { n, X, F } of all) { const f = P.face(X, "teeth"); for (const s of sides) {
    assert.equal(f.weak[s].lower, F.has("face-lower-" + s) || F.has("face-whole-" + s) ? 1 : 0, n); assert.equal(f.weak[s].upper, F.has("face-whole-" + s) ? 1 : 0, n);
    assert.equal(f.tongue[s], F.has("tongue-" + s) ? 1 : 0, n + ": the tip goes to the weak side");
    assert.equal(f.lid[s], F.has("third-" + s) ? 1 : F.has("horner-" + s) ? 0.38 : 0, n); assert.equal(P.face(X, "rest", true).lid[s], F.has("horner-" + s) ? 0.38 : 0, n + " lifted");
  } }
});
test("eyes: direction, palsies and pupils", () => {
  for (const { n, X, F } of all) for (const to of ["C", "R", "L", "U", "D"]) {
    const g = M.eyes(X, to), e = P.eyes(X, g), want = { C: 0, U: 0, D: 0, R: 1, L: -1 }[to], quiet = !["third-", "sixth-", "gaze-", "ino-"].some((k) => F.has(k + "R") || F.has(k + "L")) && !["R", "L"].some((s) => F.has("eyes-turned-" + s));
    for (const s of sides) {
      assert.equal(Math.sign(e[s].x), Math.sign(g[s].h), n); if (quiet) assert.equal(Math.sign(e[s].x), want, n + " " + to);
      if (F.has("third-" + s)) assert.ok(e[s].x * out(s) > 0 && e[s].y < 0 && e[s].pupil === 7, n + ": out and down, wide");
      if (F.has("sixth-" + s) && to === s) assert.ok(e[s].x * out(s) <= 0, n + ": does not turn out");
      if (F.has("gaze-" + s) && to === s) assert.ok(e.R.x * out(s) <= 0 && e.L.x * out(s) <= 0, n);
      if (F.has("ino-" + s) && to === M.opp(s)) { assert.equal(e[s].x, 0, n); const b = P.beats(X, g, to); if (e[M.opp(s)].x) assert.ok(b && b[M.opp(s)] === out(M.opp(s)) && !b[s], n + ": the other eye beats outwards"); }
      if (F.has("eyes-turned-" + s) && to === "C") assert.ok(e.R.x * out(s) > 0 && e.L.x * out(s) > 0, n);
      if (F.has("horner-" + s)) assert.ok(e[s].pupil < e[M.opp(s)].pupil, n);
    }
    if (F.has("nystagmus")) { const b = P.beats(X, g, to); if (want) assert.ok(b && b.R === want && b.L === want, n + ": beats the way it looks"); else assert.equal(b, null); }
  }
});
test("torch: both pupils answer together, and not when a blind eye is lit; a third nerve pupil never answers", () => {
  for (const { n, X, F } of all) for (const lit of sides) { const p = P.pupils(X, lit), blind = F.has("rapd-" + lit); for (const s of sides) {
    if (F.has("third-" + s)) assert.equal(p[s], 7, n); else if (F.has("horner-" + s)) assert.ok(p[s] < 3, n); else assert.equal(p[s], blind ? 5 : 2.2, n + " lit " + lit); } }
});
test("strength: each limb and hand falls on its own weak side, by the grade", () => {
  const map = { arms: ["arms", "drop", "shoulderAbd"], wrist: ["hands", "wristDrop", "wristExt"], legs: ["legs", "drop", "hipFlex"], feet: ["feet", "footDrop", "ankleDorsi"], spread: ["hands", "fingerSpread", "fingerAbd"], thumb: ["hands", "thumbLift", "thumbAbd"] };
  for (const { n, X, F } of all) for (const t of P.TESTS) { const [part, key, m] = map[t], st = P.power(X, t), limb = M.MUSCLES[m].limb; for (const s of sides) {
    const weak = F.has(`weak-${m}-${s}`) || F.has(`weak-${limb}-${s}`), v = st[part][key][s]; assert.equal(/spread|thumb/.test(t) ? v < 1 : v > 0, weak, `${n} ${t} ${s}`);
    if (st[part].out) assert.equal(st[part].out[s], /arms|legs/.test(t) ? X.power[s][m] > 1 : true, n + " " + t); } }
});
test("jerks and the big toe: side, size and direction", () => {
  const z = M.normal(); for (const { n, X, F } of all) for (const s of sides) {
    for (const j of Object.keys(M.JERKS)) { const a = Math.abs(P.jerk(X, j, s).deg), b = Math.abs(P.jerk(z, j, s).deg); assert.ok(P.jerk(X, j, s).bone.endsWith(s)); assert.ok(F.has(`jerk-absent-${j}-${s}`) ? a === 0 : F.has(`jerk-reduced-${j}-${s}`) ? a > 0 && a < b : F.has(`jerk-brisk-${j}-${s}`) ? a > b : a === b, `${n} ${j}`); }
    const d = P.jerk(X, "plantar", s).deg; assert.ok(F.has("plantar-up-" + s) ? d > 0 : F.has("plantar-silent-" + s) ? d === 0 : d < 0, n);
  }
});
test("skin: the levels and patches of the finding, on its own side", () => {
  for (const { n, X, F } of all) for (const mode of ["pin", "vib"]) { const k = P.skin(X, mode); for (const s of sides) {
    const want = new Set(); for (const x of F) { const m = new RegExp(`^${mode}-(.+)@${s}$`).exec(x); if (!m) continue; if (m[1] === "V") want.add("V"); else { const [a, b] = m[1].split("-"); M.SEG.slice(M.SEG.indexOf(a), M.SEG.indexOf(b || a) + 1).forEach((q) => want.add(q)); } }
    for (const q of ["V", ...M.SEG]) assert.equal(k[s][q] > 0, want.has(q), `${n} ${mode} ${s} ${q}`);
    for (const id of ["radial", "ulnar", "median", "peroneal", "feet"]) assert.equal(k.patches[s][id] === 2, F.has(`patch-${id}-${s}`), n + " " + id);
  } }
});
test("balance: falls to the ataxic side with vertigo, sways only with the eyes shut in Romberg, sits when a leg cannot carry", () => {
  for (const { n, X, F } of all) { const o = P.balance(X, false), c = P.balance(X, true), v = F.has("vertigo"); assert.equal(o.sway, false, n); assert.equal(c.sway, c.stand && F.has("romberg"), n); assert.equal(o.fall, o.stand && v ? (F.has("ataxia-R") ? "R" : "L") : null, n); for (const s of sides) if (F.has("weak-leg-" + s) && X.power[s].hipFlex < 3) assert.equal(o.stand, false, n); }
});
test("the person: sex and nearest age, the same through a case", () => {
  assert.deepEqual([["m", 24], ["m", 47], ["m", 52], ["m", 76], ["f", 22], ["f", 76]].map(([sex, age]) => P.who({ sex, age })), ["man2", "man2", "man", "man", "woman", "woman"]); assert.equal(P.who({ sex: "f", age: 30 }, true), "woman-exam"); assert.equal(P.who(null), "man"); assert.equal(P.who(undefined, true), "man-exam");
});
test("the 20 stroke cases: limbs, gaze, face, lids, pupils and stump on the right side", () => {
  for (const c of J("neuron/stroke/cases.json").cases) {
    const n = c.nihss, p = K.pose(n, c.gazeTo), side = p.weak || (c.side === "R" || c.side === "L" ? (n.ataxia ? c.side : M.opp(c.side)) : "L"), stump = c.id === "s-11" ? "L" : null, f = { n, p, side, coma: n.loc === 3, slack: c.id === "s-16", stiff: c.id === "s-16", pin: c.id === "s-16", amp: stump };
    for (const [id, s, part, end] of [["larm", "L", "arms", 10], ["rarm", "R", "arms", 10], ["lleg", "L", "legs", 5], ["rleg", "R", "legs", 5]]) for (const t of [0, end / 2, end]) {
      const r = P.limb(f, id, t), q = r[part], hold = K.hold(n[id], t, part === "legs"); assert.equal(r[part === "legs" ? "arms" : "legs"], null); if (f.stiff) { assert.equal(q, null); continue; }
      assert.ok(q.out[s] && !q.out[M.opp(s)], c.id + " " + id); assert.ok(Math.abs(1 - q.drop[s] - hold) <= (n[id] === 3 ? 0.051 : 1e-9), c.id + " " + id + " " + t); if (part === "arms") assert.equal(q.palm, "down");
    }
    const e = P.sEyes(f); for (const s of sides) assert.equal(Math.sign(e[s].x), n.gaze && c.gazeTo ? out(c.gazeTo) : 0, c.id); assert.equal(e.R.pupil, c.id === "s-16" ? 1 : 3.5);
    const w = P.sFace(f, "teeth").weak; if (c.id === "s-16") assert.ok(w.R.upper && w.L.upper); else { assert.equal(w[side].lower, [0, 0.4, 1, 1][n.face], c.id); assert.equal(w[M.opp(side)].lower, 0, c.id); assert.equal(w[side].upper, n.face === 3 ? 1 : 0); }
    assert.ok(Math.abs(P.sFace(f, "rest", true).lid.R - (1 - [1, 0.55, 0.2, 0][n.loc])) < 1e-9); assert.equal(P.sFace(f).lid.L, n.loc === 3 ? 1 : 0); assert.deepEqual(P.lying(f).amputee, stump ? { side: "L", level: "below-knee" } : null); assert.equal(P.lying(f).pose, f.stiff ? "extension" : "supine");
  }
});
test("every state says everything, so nothing is left over from the view before", () => { for (const st of [P.full({}), P.power(M.normal(), "wrist"), P.balance(M.normal()).st]) for (const k of ["pose", "head", "face", "eyes", "arms", "legs", "hands", "feet", "amputee"]) assert.ok(k in st, k); });
test("the file is ES5, has no dash, names no model file, and says everything in both languages", () => {
  for (const f of ["neuron-patient.js", "neuron-lesion.js", "neuron-stroke.js"]) { const s = readFileSync(f, "utf8"), code = s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1").replace(/"(\\.|[^"\\])*"/g, '""');
    assert.ok(!/=>|`|\b(let|const) /.test(code), f); assert.ok(!/[\u2013\u2014]/.test(s), f); assert.ok(!/\.glb|patient\/(man|woman|derm)/.test(s), f); for (const m of s.matchAll(/\bT\("((?:\\.|[^"\\])*)", "((?:\\.|[^"\\])*)"\)/g)) assert.ok(m[1] && m[2], f); }
  const css = readFileSync("neuron-patient.css", "utf8"); assert.ok(!/gradient|box-shadow|#[0-9a-f]{3,6}\b/i.test(css) && !/[\u2013\u2014]/.test(css)); const L = readFileSync("neuron-loader.js", "utf8"); assert.ok(L.indexOf('"neuron-patient.js"') > L.indexOf('"neuron-labs.js"') && L.indexOf('"neuron-patient.js"') < L.indexOf('"neuron-lesion.js"'));
});
