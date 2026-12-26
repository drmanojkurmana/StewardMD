/* head-pose.js and head-gesture.js on made-up AirPods signals. A real head is still to be tested. */
import { test } from "node:test"; import assert from "node:assert/strict"; import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const req = createRequire(import.meta.url), HP = req("../head-pose.js"), HG = req("../head-gesture.js"), V = req("../otos-models/vertigo.js");
const MAN = JSON.parse(readFileSync(new URL("../otos/vertigo/manoeuvres.json", import.meta.url), "utf8")).manoeuvres;
const D = Math.PI / 180, mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0))), app = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]), tr = (A) => A[0].map((_, j) => A.map((r) => r[j]));
const rx = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]], ry = (a) => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]], rz = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const BUDS = [[0, 0, 0], [40, -25, 110], [-70, 15, -160], [12, 80, 35]].map(([a, b, c]) => mul(rz(c * D), mul(ry(b * D), rx(a * D)))); // head to bud, any fit
const cal = (B) => HP.calibrate(app(B, HP.target({ yaw: 0, pitch: 0, body: "sitting" })), app(B, HP.target({ yaw: 0, pitch: -35, body: "sitting" })));

test("the target direction is the one the crystal model uses", () => { for (const m of MAN) for (const s of ["R", "L"]) for (const st of m.steps[s]) HP.target(st).forEach((x, i) => assert.ok(Math.abs(x - V.gravity(st)[i]) < 1e-9)); });
test("two poses find the head whatever the fit of the bud, left and right not swapped", () => {
  for (const B of BUDS) { const c = cal(B); assert.ok(!c.error);
    for (const m of MAN) for (const s of ["R", "L"]) for (const st of m.steps[s]) { const g = HP.toHead(c, app(B, HP.target(st))); assert.ok(HP.angle(g, HP.target(st)) < 0.01); }
    const right = HP.toHead(c, app(B, HP.target({ yaw: 45, pitch: 20, body: "supine" }))), cmp = HP.compare({ yaw: 45, pitch: 20, body: "supine" }, { g: right, yaw: 0 });
    assert.ok(right[0] > 0, "right ear down"); assert.ok(Math.abs(cmp.turnNow - 45) < 0.01 && Math.abs(cmp.tiltNow - 20) < 8, JSON.stringify(cmp)); }
});
test("a short chin movement is refused", () => { assert.equal(HP.calibrate([0, 0, -1], [0, Math.sin(8 * D), -Math.cos(8 * D)]).error, "chin-more"); assert.equal(HP.calibrate([0, 0, 0], [0, 0, 1]).error, "no-signal"); });
test("a position 30 degrees short is reported as 30 degrees, not as done", () => {
  const st = { yaw: -45, pitch: 25, body: "supine" }, g = HP.target({ yaw: -15, pitch: 25, body: "supine" }), c = HP.compare(st, { g, yaw: 0 }); assert.ok(c.off > 25 && c.off < 32, c.off);
});
test("sitting turn comes from the gyroscope with the right sign", () => {
  for (const B of BUDS) { const T = HP.tracker(cal(B)); let r; for (let i = 0; i <= 50; i++) r = T.add({ t: i / 50, g: app(B, [0, 0, -1]), w: app(B, [0, 0, -45 * D]) }); assert.ok(Math.abs(r.yaw - 45) < 0.01, "45 to the right " + r.yaw); assert.ok(!r.lying);
    assert.ok(T.add({ t: 3, g: app(B, [0, 0, -1]), w: [0, 0, 0] }).lost, "a gap in the data is noticed"); }
});
test("the 3D ear gets a proper upright head", () => { const r = HP.room([0, 0, -1]); assert.deepEqual(r.crown.map((x) => Math.round(x * 1e6) / 1e6 + 0), [0, 1, 0]); const s = HP.room([0, -1, 0]); assert.ok(s.nose[1] > 0.999); });

/* Gestures: angle curves for nod (about x) and shake (about z) turned into gyro and gravity at 50 Hz in bud axes. */
function play(ang, sec, B = BUDS[1], hz = 50) {
  const out = [], det = HG.detector((g) => out.push(g)); let R0 = null;
  for (let i = 0; i <= sec * hz; i++) { const t = i / hz, a = ang(t), R = mul(rz(a.z * D), rx(a.x * D)); if (R0) { const dR = mul(tr(R0), R), w = [(dR[2][1] - dR[1][2]) / 2 * hz, (dR[0][2] - dR[2][0]) / 2 * hz, (dR[1][0] - dR[0][1]) / 2 * hz]; det.add({ t, g: app(B, app(tr(R), [0, 0, -1])), w: app(B, w) }); } R0 = R; }
  return out;
}
const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const bump = (t, t0, d) => (t < t0 || t > t0 + d ? 0 : (1 - Math.cos(2 * Math.PI * (t - t0) / d)) / 2);
test("20 double nods and 20 double shakes: at least 19 of each, never the wrong one", () => {
  const r = rnd(11); let nod = 0, shake = 0, wrong = 0;
  for (let i = 0; i < 20; i++) {
    const A = 14 + r() * 14, d = 0.42 + r() * 0.2, gap = r() * 0.06, w = 2 + r() * 2, f = (t) => A * (bump(t, 1, d) + bump(t, 1 + d + gap, d)), sway = (t) => w * Math.sin(t * 1.7 + i);
    const n = play((t) => ({ x: -f(t), z: sway(t) }), 4, BUDS[i % 4]), s = play((t) => ({ x: sway(t), z: 1.2 * f(t) }), 4, BUDS[i % 4]);
    if (n.join() === "nod") nod++; if (s.join() === "shake") shake++; wrong += n.filter((x) => x !== "nod").length + s.filter((x) => x !== "shake").length;
  }
  assert.ok(nod >= 19, "nods " + nod); assert.ok(shake >= 19, "shakes " + shake); assert.equal(wrong, 0);
});
test("30 minutes of made-up talking and looking around gives at most one action", () => {
  const r = rnd(5), N = 1800, looks = [], nods = [], waves = Array.from({ length: 14 }, () => ({ f: 0.08 + r() * 0.9, p: r() * 6.3, x: (r() - 0.5) * 7, z: (r() - 0.5) * 10 }));
  for (let t = 3; t < N; t += 3 + r() * 9) looks.push({ t, d: 0.5 + r() * 1.2, h: 0.4 + r() * 3, a: (r() - 0.5) * 100 }); for (let t = 5; t < N; t += 8 + r() * 25) nods.push({ t, d: 0.5 + r() * 0.5, a: 6 + r() * 16 });
  const near = (arr, t, s) => arr.filter((q) => t >= q.t && t <= q.t + s), ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const ang = (t) => { let x = 0, z = 0; for (const w of waves) { const s = Math.sin(6.283 * w.f * t + w.p); x += w.x * s; z += w.z * s; } for (const l of near(looks, t, 6)) z += l.a * (ease((t - l.t) / l.d) - ease((t - l.t - l.d - l.h) / l.d)); for (const n of near(nods, t, 1.2)) x -= n.a * bump(t, n.t, n.d); return { x, z }; };
  const got = play(ang, N); assert.ok(got.length <= 1, "false actions " + got.length);
});
