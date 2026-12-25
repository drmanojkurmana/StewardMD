// Otós Scope and Ear Lab: left, right, front and back on every view, cord movement in each palsy, and clean content.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const S = createRequire(import.meta.url)("../otos-models/scope.js");
const J = (f) => JSON.parse(readFileSync(f, "utf8"));
const C = J("otos/scope/content.json"), E = J("otos/ear/findings.json"), lx = (id) => C.larynx.find((f) => f.id === id).draw;

test("a camera never mirrors: derived from looking down with the camera's own up direction", () => {
  // right = forward x up, with x to the patient's right, y to the front, z up; the scope looks down (forward = -z).
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const [view, up] of [["theatre", [0, 1, 0]], ["camera", [0, -1, 0]]]) {
    const right = cross([0, 0, -1], up);
    assert.equal(S.toScreen(view, 1, 0).x, right[0], view); assert.equal(S.toScreen(view, 0, 1).y, up[1], view); assert.equal(S.mirrored(view), false);
  }
  // A scope that enters looking backwards with the head up keeps "backwards" at the top once its tip bends down 90 degrees.
  assert.equal(S.toScreen("camera", 0, 1).y, -1); assert.equal(S.mirrored("mirror"), true);
});
test("in both clinic views the patient's right cord is on the examiner's left; in theatre it is on the right", () => {
  assert.equal(S.toScreen("camera", 1, 0).x, -1); assert.equal(S.toScreen("mirror", 1, 0).x, -1); assert.equal(S.toScreen("theatre", 1, 0).x, 1);
});
test("normal cords open to breathe and close to speak", () => {
  const n = lx("normal_larynx"); let lo = 99; for (let t = 0; t < 4; t += 0.1) lo = Math.min(lo, S.cords(n, "breathe", t).gap);
  assert.ok(lo > 8); assert.ok(S.cords(n, "say", 1).gap < 0.5); assert.equal(S.narrow(n), false);
});
test("one-sided palsy: only the named cord stays still, and the other crosses to meet it", () => {
  for (const [id, bad, good] of [["left_rln_palsy", "L", "R"], ["right_rln_palsy", "R", "L"]]) {
    const a = S.cords(lx(id), "breathe", 0), b = S.cords(lx(id), "breathe", 0.9), c = S.cords(lx(id), "say", 1);
    assert.equal(a[bad], b[bad]); assert.equal(b[bad], c[bad]); assert.notEqual(a[good], b[good]); assert.ok(c[good] < 0);
  }
});
test("both cords fixed near the midline: narrow airway, marked as a red flag", () => {
  assert.equal(S.narrow(lx("bilateral_abductor_palsy")), true);
  assert.equal(C.larynx.find((f) => f.id === "bilateral_abductor_palsy").redFlag, true); assert.equal(C.larynx.find((f) => f.id === "supraglottitis").redFlag, true);
});
test("ear drum: cone of light at 5 o'clock on the right and 7 on the left; positions mirror", () => {
  assert.equal(S.clock("R", 5), 5); assert.equal(S.clock("L", 5), 7); assert.equal(S.clock("L", 12), 12);
  const r = S.drumXY("R", 5, 0.5), l = S.drumXY("L", 5, 0.5); assert.ok(r.x > 0 && r.y < 0); assert.equal(l.x, -r.x); assert.equal(l.y, r.y);
  assert.equal(E.landmarks.find((x) => x.id === "cone_of_light").clockR, 5);
  assert.equal(S.pull(1), "down"); assert.equal(S.pull(30), "up");
});
test("content: ids resolve, Hindi in Devanagari, no long dashes, every finding has a next step and a source", () => {
  for (const [list, key] of [[E.findings, "ear"], [C.nose, "nose"], [C.larynx, "larynx"]]) {
    const ids = new Set(list.map((f) => f.id)); assert.equal(ids.size, list.length, key);
    for (const f of list) { for (const x of f.confusedWith) assert.ok(ids.has(x), f.id + " " + x); for (const k of ["label", "look", "why", "next", "story"]) assert.ok(/[\u0900-\u097F]/.test(f[k].hi), f.id + " " + k); assert.ok(f.sources.length, f.id); }
  }
  assert.ok(!/[\u2013\u2014]/.test(JSON.stringify([E, C])));
});

/* ---------- the sculpted larynx (otos-larynx.mjs) ---------- */
const glb = (p) => { const b = readFileSync(new URL('../' + p, import.meta.url)); assert.equal(b.toString('latin1', 0, 4), 'glTF'); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))); };
test('every larynx finding with a growth has its sculpted shape in the bundle, and its paint', () => {
  const src = readFileSync(new URL('../otos-larynx.mjs', import.meta.url), 'utf8'), have = new Set(glb('otos/scope/larynx-growths-1.glb').nodes.map((n) => n.name)), c = JSON.parse(readFileSync(new URL('../otos/scope/content.json', import.meta.url), 'utf8'));
  const whole = { omega_collapse: 'malacia', swollen_epiglottis: 'swollen' }, other = { diffuse_oedema: 'reinke' };
  for (const f of c.larynx) { const l = f.draw && f.draw.lesion; if (!l) continue; const name = whole[l.kind] || other[l.kind] || l.kind; assert.ok(have.has(name), `${f.id}: no shape "${name}"`); assert.ok(whole[l.kind] ? src.includes(l.kind + ':') : new RegExp(`\\b${name}: \\[`).test(src), `${f.id}: no paint for "${name}"`); }
  assert.equal(glb('otos/scope/larynx-1.glb').meshes.length, 1);
});

/* ---------- the sculpted nose (otos-nose.mjs) ---------- */
test('every nose finding has its sculpted shape in the bundle, and its paint; every stop of the walk has a place', async () => {
  const src = readFileSync(new URL('../otos-nose.mjs', import.meta.url), 'utf8'), view = readFileSync(new URL('../otos-3d.mjs', import.meta.url), 'utf8'), have = new Set(glb('otos/scope/nose-1.glb').nodes.map((n) => n.name)), c = JSON.parse(readFileSync(new URL('../otos/scope/content.json', import.meta.url), 'utf8'));
  assert.ok(have.has('nose'));
  for (const f of c.nose) { const l = f.draw.lesion; if (f.draw.septum > 0.4) assert.ok(have.has('deviation'), f.id); if (!l) continue; assert.ok(have.has(l.kind), `${f.id}: no shape "${l.kind}"`); if (l.kind !== 'perforation') assert.ok(new RegExp(`\\b${l.kind}: \\[`).test(src), `${f.id}: no paint for "${l.kind}"`); }
  // The page sets a stop before the model has arrived (STOPS), the model then flies there (MARKS): both must name the same places.
  const table = (t, name) => new Function('return ' + t.match(new RegExp('const ' + name + ' = (\\{[\\s\\S]*?\\});'))[1])(), marks = table(src, 'MARKS'), stops = table(view, 'STOPS');
  for (const r of c.routes) if (r.id !== 'larynx') for (const s of r.steps) { const m = marks[s.id], p = stops[s.id]; assert.ok(m && p, s.id); assert.deepEqual([p[0], p[1], p[2]], [m[2], m[1], m[5]], s.id); }
});
