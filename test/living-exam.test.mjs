// The living patient: rules (living-exam-model.js), wiring and files. Run: node test/living-exam.test.mjs
import test from "node:test"; import assert from "node:assert"; import { readFileSync, statSync, readdirSync, existsSync } from "node:fs"; import { createRequire } from "node:module"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), read = (f) => readFileSync(join(ROOT, f), "utf8"), M = createRequire(import.meta.url)("../living-exam-model.js"), N = M.N, S = ["R", "L"], opp = (s) => (s === "R" ? "L" : "R");
const settled = (pt, ex) => M.moment(pt, ex), inward = (s, x) => (s === "R" ? -x : x); // plus: towards the nose

test("every sign has a name, words in English and Hindi, and a place in at least one module", () => {
  for (const q of M.SIGNS) for (const s of S) { const n = M.name(q.id, s), w = M.words(q.id, s); for (const x of [n, w.look, w.site, w.pearl]) { assert.ok(x.en && x.hi, q.id); assert.ok(!/[{}]|undefined|\u2014|\u2013/.test(x.en + x.hi), q.id + " " + x.en); } assert.match(q.mods, /^[nop]+$/); }
  const count = eval("(" + /function count\(k\) \{ return (\{[^}]*\})/.exec(read("living-exam.js"))[1] + ")"); for (const k of ["n", "o", "p"]) assert.equal(count[k], M.list(k).length - 1, "number of signs shown for " + k);
});
test("third nerve palsy: lid shut, eye out and down, large pupil that ignores light; the lifted lid shows it", () => {
  for (const s of S) { const pt = M.patient("cn3", s), r = settled(pt, {}), up = settled(pt, { lift: s }), o = opp(s); assert.ok(r.w["eyeBlink_" + s] > 0.9); assert.ok((up.w["eyeBlink_" + s] || 0) < 0.1); assert.ok(inward(s, r.eyes[s].x) < -10 && r.eyes[s].y < 0); assert.ok(r.eyes[s].pupil > 6.5 && r.eyes[o].pupil < 4.5); assert.ok(settled(pt, { light: s, room: "dark" }).eyes[s].pupil > 6.5); assert.ok((r.w["eyeBlink_" + o] || 0) < 0.1); }
});
test("sixth nerve palsy, ophthalmoplegia and esotropia fail in the right direction", () => {
  for (const s of S) { const out = s === "R" ? 30 : -30;
    let e = settled(M.patient("cn6", s), { h: out }).eyes; assert.ok(Math.abs(e[s].x) < 12, "the weak eye stays behind when looking to its own side"); assert.ok(Math.abs(e[opp(s)].x) > 25);
    e = settled(M.patient("ino", s), { h: -out }).eyes; assert.ok(Math.abs(e[s].x) < 12, "the eye on the side of the lesion does not turn in"); const near = settled(M.patient("ino", s), { near: true }).eyes; assert.ok(inward(s, near[s].x) > 4, "but it converges"); assert.ok(M.beating(M.patient("ino", s), { h: -out }, M.aim(M.patient("ino", s), { h: -out })));
    const sq = M.patient("eso", s), a = settled(sq, {}).eyes, b = settled(sq, { cover: opp(s) }).eyes; assert.ok(inward(s, a[s].x) > 8); assert.ok(Math.abs(b[s].x) < 1, "covering the straight eye makes the squinting one look"); assert.equal(N.limits(sq.P, s).length, 0); }
});
test("relative afferent defect: both pupils widen when the light reaches the bad eye", () => {
  for (const s of S) { const pt = M.patient("rapd", s), g = settled(pt, { room: "dark", light: opp(s) }).eyes, b = settled(pt, { room: "dark", light: s }).eyes; for (const k of S) assert.ok(b[k].pupil > g[k].pupil + 1); assert.ok(Math.abs(b.R.pupil - b.L.pupil) < 0.1); }
});
test("facial weakness: upper motor neurone spares the forehead and the lid, lower motor neurone does not", () => {
  for (const s of S) { const o = opp(s), u = M.patient("umn", s, "mod"), l = M.patient("lmn", s, "full"), f = (p, act) => settled(p, { act });
    let r = f(u, "brows"); assert.ok(r.w["browOuterUp_" + s] > 0.8 * r.w["browOuterUp_" + o]); r = f(u, "shut"); assert.equal(r.w["eyeBlink_" + s], 1); r = f(u, "teeth"); assert.ok(r.w["mouthSmile_" + s] < 0.5 * r.w["mouthSmile_" + o]);
    r = f(l, "brows"); assert.ok(!(r.w["browOuterUp_" + s] > 0.05) && r.w["browOuterUp_" + o] > 0.8); r = f(l, "shut"); assert.ok(r.w["eyeBlink_" + s] < 0.5 && r.w["eyeBlink_" + o] === 1); assert.ok(r.eyes[s].y > 15, "Bell phenomenon"); r = f(l, "teeth"); assert.ok(!(r.w["mouthSmile_" + s] > 0.1)); assert.ok(r.w[s === "R" ? "mouthLeft" : "mouthRight"] > 0.2, "pulled to the strong side"); }
});
test("nystagmus: the fast phase goes the right way", () => {
  const fast = (pt, h, v, k) => { let best = 0; for (let t = 0; t < 2; t += 0.004) { const d = M.nystagmus(pt, h, v, t + 0.004).R[k] - M.nystagmus(pt, h, v, t).R[k]; if (Math.abs(d) > Math.abs(best)) best = d; } return Math.sign(best); };
  for (const s of S) { const pt = M.patient("vest", s), away = s === "R" ? -1 : 1; for (const h of [-25, 0, 25]) assert.equal(fast(pt, h, 0, "x"), away, "always away from the " + s + " ear"); const amp = (h) => { let m = 0; for (let t = 0; t < 1; t += 0.01) m = Math.max(m, Math.abs(M.nystagmus(pt, h, 0, t).R.x)); return m; }; assert.ok(amp(25 * away) > amp(0) && amp(0) > amp(-25 * away), "Alexander's law"); assert.ok(M.impulse(pt, s, 0.2).bad && !M.impulse(pt, opp(s), 0.2).bad); }
  const g = M.patient("gaze-nys", "R"); assert.equal(fast(g, 28, 0, "x"), 1); assert.equal(fast(g, -28, 0, "x"), -1); assert.equal(fast(g, 0, 0, "x"), 0); assert.equal(fast(M.patient("down-nys", "R"), 0, 0, "y"), -1);
});
test("lids: Horner droops a little with a small pupil, myasthenia tires, thyroid lids stand high", () => {
  for (const s of S) { const h = settled(M.patient("horner", s), { room: "dark" }), b = h.w["eyeBlink_" + s] || 0; assert.ok(b > 0.1 && b < 0.4); assert.ok(h.eyes[s].pupil < h.eyes[opp(s)].pupil - 0.5); const mg = M.patient("mg", s); assert.ok(M.lids(mg, { up: 14 })[s] > M.lids(mg, { up: 0 })[s] + 0.25); }
  const t = M.lids(M.patient("ted", "R"), {}); assert.ok(t.R < -0.1 && t.L < -0.1);
});
test("the ordered examination says what the picture shows", () => {
  for (const q of M.SIGNS) for (const mod of q.mods) for (const s of S) { const st = M.steps(M.patient(q.id, s, q.sev ? "mod" : null), mod); assert.ok(st.length >= 6); for (const x of st) assert.ok(x.see.en && x.see.hi && !/undefined|NaN|\u2014/.test(x.see.en + x.see.hi), q.id + " " + x.id); if (q.id !== "normal") { const n = M.steps(M.patient("normal", s), mod); assert.ok(st.some((x) => { const y = n.find((z) => z.id === x.id); return !y || y.see.en !== x.see.en; }), q.id + " in " + mod + " can be told from a healthy face"); } }
});
test("quiz: four different answers, one of them right, never one from another module", () => { for (const mod of "nop") for (const q of M.list(mod)) for (const s of S) for (let i = 0; i < 6; i++) { const c = M.choices(q.id, s, mod), names = c.map((x) => M.name(x.id, x.side).en); assert.equal(c.length, 4); assert.equal(new Set(names).size, 4, names.join()); assert.equal(c.filter((x) => x.id === q.id && (x.side === s || M.bilateral(q.id))).length, 1); for (const x of c) assert.ok(M.BY[x.id].mods.includes(mod)); } });
test("the older patient's state is understood", () => { const st = { face: { act: "teeth", weak: { R: { upper: 1, lower: 1 }, L: {} }, lid: { R: 0, L: 1 } }, eyes: { R: { x: 20, y: 0, pupil: 7 }, L: { x: 0, y: 0, pupil: 2 } } }, m = M.fromPatient(st); assert.ok(!(m.w.mouthSmile_R > 0.1) && m.w.mouthSmile_L > 0.6); assert.ok(m.w.eyeBlink_L > 0.9); assert.equal(m.eyes.R.pupil, 7); assert.equal(M.fromPatient({ face: { act: "tongue" } }), null); });
test("files: old syntax, no long dashes, Reference wording, credits, size, and every place that must load them", () => {
  for (const f of ["living-exam.js", "living-exam-model.js"]) { const t = read(f).replace(/\/\*[\s\S]*?\*\//g, ""); assert.ok(!/=>|\b(let|const)\s|`/.test(t), f + " is ES5"); assert.ok(!/[\u2013\u2014]/.test(t), f); }
  assert.ok(!/["'>]Sources?\b/.test(read("living-exam.js"))); assert.ok(/USC Institute for Creative Technologies/.test(read("living-face/CREDITS.md")) && /Permission is hereby granted/.test(read("living-face/CREDITS.md")));
  let sum = 0; for (const f of readdirSync(join(ROOT, "living-face"))) sum += statSync(join(ROOT, "living-face", f)).size; assert.ok(sum < 7.5e6, "living-face is " + sum); for (const w of ["arjun", "meera", "raghav"]) for (const x of ["-1.bin", "-ao.bin", "-face.webp", "-face-h.webp", "-head.webp", "-head-h.webp", "-mask.webp", "-crease.webp"]) assert.ok(existsSync(join(ROOT, "living-face", w + x)), w + x);
  assert.ok(read("neuron-loader.js").includes('"living-exam.js"') && read("otos-loader.js").includes('"living-exam.js"') && /eye-exam-hub\.js\?v=[^"]+","\/living-exam\.js/.test(read("index.html"))); assert.ok(read("scripts/build-www.sh").includes("living-face")); const v = /V = "(\w+)"/.exec(read("living-exam.js"))[1]; assert.equal((read("living-face.mjs").match(new RegExp("\\?v=" + v, "g")) || []).length, 3, "one version everywhere");
});
