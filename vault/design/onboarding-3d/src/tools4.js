// Two sculpted anatomy pieces: a working arm (here) and living skin (skin.js).
import { skin } from './skin.js';
import { ward } from './ward.js';
import { T, B, mk, live, PI, sin, cos, clamp, mix, rnd, srand, canv, GOLD, IVORY, MOUNT } from './kit.js';
const G = { m: 'gloss' }, MT = { m: 'metal' }, V = (x, y, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1);

/* ---- AnatoMotion: every muscle is tied to two points, so it shortens and swells as the elbow bends ---- */
function arm() {
  srand(77);
  const tex = canv(512, 256, (c, w, h) => { // fibres run end to end and fade into pale tendon
    const g = c.createLinearGradient(0, 0, 0, h); [[0, '#f1e2c8'], [.07, '#eed3b8'], [.2, '#c4463c'], [.5, '#b5352f'], [.8, '#c4463c'], [.93, '#eed3b8'], [1, '#f1e2c8']].forEach(([a, b]) => g.addColorStop(a, b)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) { const x = rnd(0, w), d = i % 3; c.strokeStyle = d ? `rgba(92,18,20,${rnd(.1, .34)})` : `rgba(255,196,170,${rnd(.08, .24)})`; c.lineWidth = rnd(.8, 2.6); c.beginPath(); const a = rnd(8, 60), b = h - rnd(8, 60), k = rnd(-7, 7); c.moveTo(x, a); c.quadraticCurveTo(x + k, h / 2, x, b); c.stroke(); }
  });
  const mat = new T.MeshPhysicalMaterial({ map: tex, roughness: .42, clearcoat: .55, clearcoatRoughness: .35 });
  const belly = (r, peak = .5, flat = 1, tip = .022) => { const n = 34, k = Math.log(.5) / Math.log(peak), P = []; for (let i = 0; i <= n; i++) { const v = i / n; P.push(new T.Vector2(tip + (r - tip) * Math.pow(sin(PI * Math.pow(v, k)), 1.35), v - .5)); } const m = new T.Mesh(new T.LatheGeometry(P, 44), mat); m.castShadow = m.receiveShadow = true; m.userData.f = flat; return m; };
  const d = V(0, 0), tie = (m, a, b, L0) => { d.subVectors(b, a); const L = d.length(), s = Math.pow(L0 / L, .8); m.position.addVectors(a, b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.scale.set(s, L, s * m.userData.f); };
  const g = new T.Group(), Q = new T.Group(), F = new T.Group(); Q.position.set(.1, .74, 0); Q.rotation.z = .1; g.add(Q); Q.add(F); g.rotation.y = -.3;
  g.add(mk(b => { b.box(2.0, .09, .86, MOUNT, 0, 0, 0, { ...G, r: .04, seg: 3 }); b.box(1.86, .012, .02, GOLD, 0, .085, .41, { ...MT, r: 0 }); for (const [x, h] of [[-.98, .5], [-.38, .4]]) { b.lat([[.09, .09], [.05, .13], [.032, .2], [.032, h + .09]], GOLD, x, 0, 0, MT); } b.tor(.21, .034, GOLD, -.38, .7, 0, { rx: 0, ry: PI / 2, arc: PI, rz: PI, ...MT }); }));
  Q.add(mk(b => { b.lat([[0, -.07], [.2, -.07], [.24, -.04], [.24, .04], [.2, .07], [0, .07]], GOLD, -1.1, -.02, 0, { ...MT, rz: PI / 2, n: 56 }); b.bar([-1.02, 0, 0], [-.04, 0, 0], .06, IVORY, G); b.sph(.105, IVORY, 0, 0, 0, { ...G, s: [1, .95, 1.15] }); }));
  const fixed = [[belly(.2, .42, 1.1), V(-1.1, .06), V(-.42, .05, .02)], [belly(.13, .45, .9), V(-1.08, .0, .13), V(-.5, .02, .1)]]; fixed.forEach(([m, a, b]) => { tie(m, a, b, a.distanceTo(b)); Q.add(m); });
  // [mesh, start, end, end moves with the forearm, resting length]
  const M = [[belly(.165, .55, 1.0), V(-.98, .13, .05), V(.17, .07, .02), 1, 1.12], [belly(.135, .52, .9), V(-.98, .12, -.08), V(.17, .06, -.02), 1, 1.12], [belly(.11, .5, 1.35), V(-.6, .0, .03), V(.13, .03, .0), 1, .74], [belly(.17, .42, 1.05), V(-1.02, -.09, -.02), V(-.11, -.03, 0), 1, .86], [belly(.115, .45, .9), V(-.8, -.06, .13), V(-.1, -.02, .04), 1, .68]]; M.forEach(x => Q.add(x[0]));
  [[belly(.12, .27, 1.0), V(-.06, -.05, .04), V(.98, -.02, .02)], [belly(.105, .26, .9), V(-.12, .06, .07), V(1.0, .03, .05)], [belly(.1, .28, 1), V(-.05, .0, -.08), V(.98, .02, -.05)], [belly(.085, .3, .8), V(.02, .02, .11), V(.96, .0, .06)]].forEach(([m, a, b]) => { tie(m, a, b, a.distanceTo(b)); F.add(m); });
  F.add(mk(b => { // open hand, palm up
    b.lat([[.05, 0], [.066, .06], [.07, .14], [.085, .2]], IVORY, .84, .0, 0, { ...G, rz: -PI / 2, s: [.8, 1, 1.15], n: 32 }); b.sph(.13, IVORY, 1.12, .0, 0, { ...G, s: [1.0, .42, 1.08], n: 36 }); b.sph(.06, IVORY, 1.06, .02, .1, { ...G, s: [1.3, .8, .9] });
    const L = [.2, .235, .22, .165]; for (let i = 0; i < 4; i++) { const z = .098 - i * .064, x = 1.215 - Math.abs(i - 1.3) * .012, a = .1 + i * .05, l = L[i], x1 = x + l * .52, y1 = .01 + l * .1, x2 = x1 + l * .42 * cos(a + .45), y2 = y1 + l * .42 * sin(a + .45); b.bar([x - .05, .0, z * .92], [x1, y1, z * 1.08], .03, IVORY, G); b.bar([x1, y1, z * 1.08], [x2, y2, z * 1.1], .026, IVORY, G); }
    b.bar([1.05, .02, .12], [1.15, .05, .2], .034, IVORY, G); b.bar([1.15, .05, .2], [1.24, .085, .215], .028, IVORY, G); }));
  const e = V(0, 0), zz = V(0, 0, 1); let k = .3;
  return { g, u(t, p) { k += ((live.v != null ? live.v : .18 + .5 * (.5 - .5 * cos(t * 1.3)) + p * .3) - k) * .16; const a = k * 140 / 180 * PI; F.rotation.z = a; M.forEach(([m, s, q, , L0]) => { e.copy(q).applyAxisAngle(zz, a); tie(m, s, e, L0); }); } };
}

export const TOOLS_D = { 'AnatoMotion': arm, 'SknX AI': skin, 'Ward Sync': ward };
