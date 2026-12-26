// KardiQ X: a real heart (BodyParts3D, see bake-heart.mjs). It beats at the rate of the open example, atria first, then ventricles. Once you have set a rate the front lifts away along one flat cut and the four valves show.
import { T, mk, live, sin, clamp, ease, PI, GOLD } from './kit.js'; import { mount } from './tools3.js'; import { hap } from './touch.js';
import { HEART, HGRID, LEFT, MIDY, MIDZ, CUT, RUNS, LINE, MARKS } from './heart-mesh.js'; import { triangles, points, normals } from './mesh.js';
const MM = .0104, UP = .17 + 66 * MM, MT = { m: 'metal' }, FRONT = 62; // FRONT: the cut plane when the heart is closed, just ahead of the ventricles
// in the fold, in the light: ventricles, left atrium, right atrium, aorta, pulmonary artery, caval veins, pulmonary veins, valve leaflets x2, papillary muscles, red lumen, blue lumen, coronary arteries, cardiac veins
const TONE = [['#7a2524', '#b84c46'], ['#7d3a36', '#c98679'], ['#6e333c', '#ab6872'], ['#c03a32', '#cf443b'], ['#2f4d8a', '#5a83c4'], ['#3a4688', '#6874b8'], ['#a03a32', '#d9625a'], ['#9a7452', '#fff0d6'], ['#9a7452', '#fff0d6'], ['#4d1216', '#a53a34'], ['#4c0a0d', '#6d1013'], ['#101a3c', '#1c2c5c'], ['#a5160f', '#ee3322'], ['#24367f', '#4562c0']];
function geometry() {
  const D = HEART.map((d, k) => { const q = points(d.v, HGRID), t = triangles(d.i, d.t); for (let i = 0; i < q.p.length; i += 3) { q.p[i] += LEFT; q.p[i + 1] += MIDY; q.p[i + 2] += MIDZ; } return { ...q, t, k, n: normals(q.p, t, q.l.length) }; });
  // coronaries: a six-sided tube along each stored centre line, closed at both ends
  const L = points(LINE, HGRID), S = 6, V = new T.Vector3(), A = new T.Vector3(), B = new T.Vector3(), at = i => new T.Vector3(L.p[i * 3] + LEFT, L.p[i * 3 + 1] + MIDY, L.p[i * 3 + 2] + MIDZ); let o = 0;
  for (const c of RUNS) { const n = Math.abs(c), P = [...Array(n)].map((_, i) => at(o + i)), p = [], N = [], t = [], l = []; P.forEach((q, i) => { V.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); if (!i) A.set(V.y, V.z, V.x); A.addScaledVector(V, -A.dot(V)).normalize(); B.crossVectors(V, A); const r = (.4 + Math.sqrt(L.l[o + i]) * 1.75) * (i && i < n - 1 ? 1 : .35); for (let j = 0; j < S; j++) { const a = j / S * PI * 2, x = Math.cos(a), y = Math.sin(a), d = [0, 1, 2].map(k => A.getComponent(k) * x + B.getComponent(k) * y); N.push(...d); p.push(q.x + d[0] * r, q.y + d[1] * r, q.z + d[2] * r); l.push(1); if (i < n - 1) { const u = i * S + j, v = i * S + (j + 1) % S; t.push(u, v, u + S, v, v + S, u + S); } } }); D.push({ p, n: N, t, l, k: c < 0 ? 13 : 12 }); o += n; }
  const n = D.reduce((a, d) => a + d.l.length, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 4), I = new Uint32Array(D.reduce((a, d) => a + d.t.length, 0)), c = new T.Color(); let v = 0, k = 0;
  for (const d of D) { const X = new T.Color(TONE[d.k][0]), Y = new T.Color(TONE[d.k][1]); P.set(d.p, v * 3); N.set(d.n, v * 3); d.l.forEach((l, i) => { c.copy(X).lerp(Y, ease(clamp((l - .04) / .7))); C.set([c.r, c.g, c.b, d.k], (v + i) * 4); }); for (let i = 0; i < d.t.length; i++) I[k + i] = d.t[i] + v; v += d.l.length; k += d.t.length; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('tone', new T.BufferAttribute(C, 4)); g.setIndex(new T.BufferAttribute(I, 1)); return g;
}
export function heart() {
  const g = new T.Group(), Q = new T.Group(), W = new T.Group(), U = { uCut: { value: FRONT }, uA: { value: 0 }, uV: { value: 0 } }; Q.position.set(6 * MM, UP, -.02); Q.scale.setScalar(MM); W.add(Q); g.add(W);
  // the beat: each ventricle narrows towards its long axis and shortens towards the valves; the atria draw in while the ventricles fill
  const beat = `#include <begin_vertex>
    { vec3 b = vec3(-7., -10., 0.), x = vec3(.722, -.558, .406); float s = dot(position - b, x), v = smoothstep(-4., 34., s) * uV; transformed += (b + x * s - position) * v * .12 - x * max(s, 0.) * v * .05;
      if (tone.w > .5 && tone.w < 2.5) transformed += (vec3(tone.w > 1.5 ? -40. : 0., 2., tone.w > 1.5 ? 14. : -8.) - position) * .075 * uA * (1. - smoothstep(18., 42., abs(position.y))) * smoothstep(6., -10., s); } vMm = transformed; vTone = tone;`;
  // chamber walls, papillary muscles and coronaries end at the cut; leaflets and great vessels stay whole
  const lift = 'bool part = vTone.w < 2.5 || vTone.w > 11.5 || abs(vTone.w - 9.) < .5; if (part && vMm.z > uCut) discard;', decl = 'attribute vec4 tone; varying vec4 vTone; varying vec3 vMm; uniform float uA, uV;\n', frag = 'varying vec4 vTone; varying vec3 vMm; uniform float uCut;\n';
  const m = new T.MeshPhysicalMaterial({ roughness: .46, clearcoat: .5, clearcoatRoughness: .3, side: T.DoubleSide }); m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = decl + 'varying vec3 vFace;\n' + s.vertexShader.replace('#include <begin_vertex>', beat + ' vFace = normalMatrix * vec3(0., 0., 1.);');
    // in the atlas the left atrium's wall shows through the septum: there it takes the colour of the right atrium it lines. The walls are closed solids, so the inside of a wall seen through the cut is the cut face itself: painted flat and turned to the viewer
    s.fragmentShader = frag + 'varying vec3 vFace;\n' + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', lift + ' bool face = part && !gl_FrontFacing;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = !face ? mix(vTone.rgb, vec3(.27, .09, .1), step(.5, vTone.w) * step(vTone.w, 1.5) * step(uCut, 60.) * smoothstep(-10., -16., vMm.x)) : vTone.w < 3. ? vec3(.5, .13, .11) : vec3(.3, .045, .04);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (face) normal = normalize(vFace);').replace('#include <clearcoat_normal_fragment_maps>', 'if (face) clearcoatNormal = normal;'); };
  const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); d.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = decl + s.vertexShader.replace('#include <begin_vertex>', beat); s.fragmentShader = frag + s.fragmentShader.replace('#include <clipping_planes_fragment>', lift); };
  const o = new T.Mesh(geometry(), m); o.castShadow = true; o.customDepthMaterial = d; Q.add(o);
  // the stand: one rod into the inferior vena cava, one pad under the ventricles
  W.add(mk(b => { mount(b); const x = -34 * MM, y = UP - 58 * MM; b.tube([[-.05, .1, 0], [x * .7, .115, 0], [x, .15, -.02], [x, y - .02, -.02]], .022, GOLD, { ...MT, n: 24 }); b.tube([[.05, .1, 0], [.2, .12, .02], [.27, .17, .06], [.27, UP - 56 * MM, .08]], .022, GOLD, { ...MT, n: 24 }); b.sph(.075, GOLD, .27, UP - 55 * MM, .08, { ...MT, s: [1, .3, 1], n: 24 }); }));
  let on = 0, ph = 0, was = 0, rate = 0, felt = 0, up = 0; const v3 = new T.Vector3(), f3 = new T.Vector3(), c3 = new T.Vector3();
  return { g, view: { lo: .07, pit: .1, w: 2.5, up: .02 }, u(t, p) {
    const dt = clamp(t - was, 0, .1); was = t; on += ((live.open ? 1 : 0) - on) * (1 - Math.exp(-dt * 4.2)); if (Math.abs(on - (live.open ? 1 : 0)) < .002) on = live.open ? 1 : 0;
    const cut = Math.max(ease(clamp(on)), p); U.uCut.value = cut ? FRONT + (CUT - FRONT) * cut : 1e3;
    const T1 = 60 / (live.bpm || 72), k = Math.min(1, Math.sqrt(T1)); ph = (ph + dt / T1) % 1; const s = ph * T1 / k; U.uA.value = Math.exp(-(((s - .07) / .04) ** 2)); U.uV.value = sin(clamp((s - .16) / .34) * PI); // seconds after the P wave begins; a fast heart shortens both
    // you feel the first beats at every rate you set: the ventricles, then the soft second sound
    if (live.bpm !== rate) { rate = live.bpm; felt = live.open ? 6 : 0; } if (U.uV.value > .1 && !up) { up = 1; if (felt > 0) { felt--; hap('heavy'); setTimeout(() => hap('selection'), 190 * k); } } else if (U.uV.value < .02) up = 0;
    W.rotation.y = sin(t * .45) * (.2 - .08 * cut);
  }, notes: Object.entries(MARKS).flatMap(([state, list]) => list.map(([text, side, ...q]) => ({ text, side, at(cam) { if ((state === 'open') !== (on > .85) || state === 'shut' && on > .15 || live.bpm == null) return null; Q.localToWorld(v3.set(...q)); f3.set(0, 0, 1).transformDirection(Q.matrixWorld); Q.getWorldPosition(c3); return f3.dot(c3.subVectors(cam.position, c3).normalize()) > .94 ? v3 : null; } }))) };
}
