// Six places, one per role. Each returns { g, u(t, dt), tap(), lamp } and stands on half a capsule shell.
import { T, B, M, mk, PI, sin, cos, clamp, mix, ease, back, rnd, srand, arcade, arch, rr, tree, palm, hedge, pot, lampPost, person, walker, sign, screen, put, bed, drip, ambulance, canv, cwall, onArc, FONT, GOLD, IVORY, INK, WOOD, WHITE, TEAL, RED } from './kit.js';
import { realPlace } from './real.js';
export const R = 3;
export const SHELL = { student: '#9a5a34', intern: '#6b4630', resident: '#7d4a2c', consultant: '#8a6442', mo: '#b07a45', clinic: '#5e3a28', cancer: '#a8765a' };

export function shell(color, logo) {
  const b = new B(), p = [];
  for (let i = 0; i <= 26; i++) { const a = i / 26 * PI / 2; p.push([Math.max(.001, sin(a) * 3.12), -.14 - cos(a) * 2.3]); }
  b.lat(p, color, 0, 0, 0, { m: 'wood', n: 96, j: 0 });
  b.cyl(3.12, .1, '#c9a77a', 0, -.14, 0, { n: 96, m: 'wood' }); b.tor(3.125, .04, GOLD, 0, -.05, 0, { m: 'metal', n: 120 }); b.tor(3.125, .022, GOLD, 0, -.15, 0, { m: 'metal', n: 120 });
  const g = b.done();
  if (logo) { const w = 1.15, m = new T.Mesh(new T.SphereGeometry(3.15, 24, 24, PI / 2 - .2, .4, PI / 2 + .1, .5), new T.MeshBasicMaterial({ map: logo, transparent: true, opacity: .92 })); m.scale.set(1, 2.3 / 3.12, 1); m.position.y = -.14; m.renderOrder = 2; g.add(m); }
  return g;
}
const disc = (b, c, o = {}) => b.cyl(R, .04, c, 0, -.04, 0, { n: 96, j: 0, ...o });
// a road or path cut to the round edge
const strip = (b, z0, z1, c, y = .012) => { const s = new T.Shape(), n = 10, r = 2.985, f = z => Math.sqrt(r * r - z * z); for (let i = 0; i <= n; i++) { const z = mix(z0, z1, i / n); i ? s.lineTo(f(z), -z) : s.moveTo(f(z), -z); } for (let i = n; i >= 0; i--) { const z = mix(z0, z1, i / n); s.lineTo(-f(z), -z); } const g = new T.ShapeGeometry(s); g.rotateX(-PI / 2); b.add(g, c, 0, y, 0, { j: 0 }); };
const paveRing = (b, r0, r1, c, y = .004) => { const g = new T.RingGeometry(r0, r1, 64); g.rotateX(-PI / 2); b.add(g, c, 0, y, 0, { j: 0 }); };
const grassTufts = (b, n, ok) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), r = Math.sqrt(rnd()) * 2.85, x = cos(a) * r, z = sin(a) * r; if (!ok(x, z)) continue; const g = new T.ConeGeometry(.012, rnd(.04, .085), 3); g.translate(0, .03, 0); b.add(g, '#6f9a55', x, 0, z, { rz: rnd(-.3, .3), c2: '#a6c477', m: 'leaf' }); } };
const hop = (list, t0, t, gap = .12, h = .28) => list.forEach((g, i) => { const k = (t - t0 - i * gap) / .55; g.userData.hop = k > 0 && k < 1 ? sin(k * PI) * h : 0; });

/* 1. Medical college: red sandstone, white dome, lawns, students in white coats */
const student = realPlace('college', R / 15, 2.55, () => studentFirst());
function studentFirst() {
  srand(11); const g = new T.Group(), b = new B(), S = '#b9593c', S2 = '#a34a31', CR = '#f0dfc0';
  disc(b, '#7fa35c');
  b.box(.92, .02, 3.1, '#e2cda6', 0, -.004, 1.25, { r: .006 }); b.box(4.9, .02, .62, '#e2cda6', 0, -.003, -.12, { r: .006 });
  for (let i = 0; i < 9; i++) b.box(.8, .006, .012, '#c9ac7d', 0, .017, .3 + i * .27, { r: 0 });
  const wing = s => b.at(s * 1.62, 0, -1.15, 0, 1, b => {
    b.box(1.75, .1, .95, CR, 0, 0, 0); b.box(1.62, 1.16, .5, S2, 0, .1, -.16, { r: .01 });
    for (const y of [.1, .68]) {
      arcade(b, 5, 1.7, .56, .07, S, 0, y, .28); b.box(1.76, .045, .82, CR, 0, y + .555, .02, { r: .008 });
      for (let i = 0; i < 5; i++) { const x = -.68 + i * .34; b.box(.15, .3, .02, '#34565c', x, y + .06, .1, { m: 'win', r: .004 }); if (y > .5) b.box(.3, .1, .012, CR, x, y + .01, .325, { r: .003 }); }
    }
    b.box(1.8, .1, .86, S, 0, 1.28, .02, { r: .01 }); for (let i = 0; i < 13; i++) b.box(.06, .05, .05, CR, -.84 + i * .14, 1.38, .42, { r: .008 });
    b.at(s * .66, 1.38, .2, 0, 1, b => { for (const x of [-.13, .13]) for (const z of [-.13, .13]) b.cyl(.018, .26, CR, x, 0, z, { n: 8 }); b.box(.38, .03, .38, CR, 0, .26, 0); b.sph(.16, S, 0, .29, 0, { b: PI / 2, n: 22 }); b.cyl(.012, .1, GOLD, 0, .43, 0, { m: 'metal', n: 8 }); });
  });
  wing(-1); wing(1);
  b.at(0, 0, -1.05, 0, 1, b => {
    b.box(1.55, .1, 1.5, CR, 0, 0, .02); for (let i = 0; i < 4; i++) b.box(1.05 + i * .1, .03, .12, CR, 0, .075 - i * .025, .8 + i * .09, { r: .006 });
    b.box(1.4, 1.5, .8, S, 0, .1, -.2, { r: .012 }); b.box(1.5, .06, 1.38, CR, 0, 1.18, .05, { r: .01 }); b.box(1.5, .16, 1.36, S, 0, 1.24, .05, { r: .012 }); b.box(1.56, .05, 1.42, CR, 0, 1.4, .05, { r: .01 });
    for (let i = 0; i < 6; i++) { const x = -.62 + i * .248; b.cyl(.05, 1, CR, x, .15, .62, { r2: .042, n: 18 }); b.cyl(.066, .05, CR, x, .1, .62, { n: 18 }); b.box(.13, .05, .13, CR, x, 1.13, .62); }
    b.ext(arch(.34, .78), .03, '#5b2f1f', 0, .1, .2, { bv: .012 }); b.ext(arch(.25, .68), .03, '#ffc27a', 0, .1, .235, { bv: 0, m: 'win' });
    for (const x of [-.46, .46]) b.ext(arch(.2, .5), .03, '#34565c', x, .28, .205, { bv: 0, m: 'win' });
    b.cyl(.56, .12, S, 0, 1.45, -.05, { n: 48 }); b.cyl(.5, .3, CR, 0, 1.55, -.05, { n: 48 });
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; b.at(sin(a) * .5, 1.6, cos(a) * .5 - .05, a, 1, b => { b.ext(arch(.09, .19), .012, '#34565c', 0, 0, 0, { bv: 0, m: 'win', cs: 5 }); b.box(.02, .24, .03, S, .098, -.02, 0, { r: .004 }); }); }
    b.tor(.52, .03, S, 0, 1.86, -.05, { n: 48 });
    const d = []; for (let i = 0; i <= 22; i++) { const a = i / 22; d.push([.53 * Math.pow(cos(a * PI / 2), .72) * (1 + .05 * sin(a * PI)), a * .66]); } b.lat(d, WHITE, 0, 1.87, -.05, { m: 'gloss', n: 56, j: 0 });
    for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2, pp = d.filter((_, k) => k % 3 === 0).map(q => [sin(a) * q[0], q[1] + 1.875, cos(a) * q[0] - .05]); b.tube(pp, .007, '#e9d9b9', { n: 14, n2: 5 }); }
    b.sph(.06, GOLD, 0, 2.57, -.05, { m: 'metal' }); b.cyl(.03, .2, GOLD, 0, 2.6, -.05, { r2: .004, m: 'metal', n: 12 });
  });
  hedge(b, -.62, .42, -.62, 2.5); hedge(b, .62, .42, .62, 2.5); hedge(b, -2.35, .36, -.75, .36); hedge(b, .75, .36, 2.35, .36);
  tree(b, -2.32, .85, 1.18); tree(b, 2.42, .7, 1.05); tree(b, -2.55, -.35, .95); tree(b, 2.6, -.42, 1.1, { c: ['#5c8748', '#9dbb62'] }); palm(b, -1.52, 1.95, 1.45); palm(b, 1.62, 1.85, 1.3);
  tree(b, -1.2, -2.35, 1.2); tree(b, 1.3, -2.3, 1.3); tree(b, 0, -2.6, 1.1);
  lampPost(b, -.8, 1.35, .62); lampPost(b, .8, 1.35, .62);
  b.at(1.35, 0, 1.08, -.35, 1, b => { b.box(.62, .035, .17, WOOD, 0, .14, 0); b.box(.62, .13, .03, WOOD, 0, .2, -.085, { rx: -.15 }); for (const x of [-.24, .24]) b.box(.03, .14, .15, '#2c3b3a', x, 0, 0); });
  for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), s = i % 2 ? 1 : -1; b.sph(.022, ['#f6c04f', '#e8684f', '#fff3dd'][i % 3], s * rnd(.76, .9), .05, .5 + i * .07, { n: 7 }); }
  for (const [x, c] of [[-2.0, '#2f6f78'], [-1.8, '#c8402f'], [-1.62, '#d9a55b']]) b.at(x, .1, .62, 1.35, .9, b => { for (const z of [-.13, .13]) b.tor(.085, .009, '#26302f', 0, 0, z, { ry: PI / 2, rx: 0, n: 22, n2: 5 }); b.bar([0, 0, -.13], [0, .13, -.03], .009, c); b.bar([0, .13, -.03], [0, .12, .1], .009, c); b.bar([0, 0, -.02], [0, .12, .1], .009, c); b.bar([0, 0, .13], [0, .18, .1], .009, c); b.bar([-.05, .19, .1], [.05, .19, .1], .007, '#26302f'); b.box(.04, .015, .08, '#26302f', 0, .15, -.05); });
  grassTufts(b, 260, (x, z) => z > .45 && Math.abs(x) > .74 || z < -1.8);
  g.add(b.done({ ao: .5 }));
  put(g, sign('MEDICAL COLLEGE', 1.12, .13, '#a34a31', '#ffeccb'), 0, 1.325, .322);
  const folk = [];
  const P = (o, x, z, ry) => { const p = person({ coat: 1, steth: 1, ...o }); p.position.set(x, 0, z); p.rotation.y = ry; g.add(p); folk.push(p); return p; };
  P({ book: '#0d6b63', low: '#40506b', braid: 1 }, -.24, 1.72, .7); P({ book: '#c8402f', bag: '#d9a55b' }, .16, 1.62, -.5); P({ long: 1, low: '#6b4252', top: '#d9a55b' }, .06, 2.02, -2.8);
  P({ sit: 1, book: '#f3e4c4', top: '#7ea172' }, 1.25, 1.12, -.35).position.y = .04; P({ sit: 1, scarf: '#c98f3e', low: '#5b4a63' }, 1.5, 1.03, -.7).position.y = .04;
  P({ turban: '#2f6f78', book: '#d9a55b' }, -1.05, 1.42, .9); P({ bun: 1, top: '#c8402f' }, -.86, 1.78, -2.2).position.x = -1.0;
  const w1 = P({ bag: '#2f6f78' }, 0, 0, 0), w2 = P({ long: 1, bag: '#c8402f', low: '#3f4a55' }, 0, 0, 0);
  const W = [walker(w1, [[-2, 0, -.05], [0, 0, 0], [2, 0, -.05], [2, 0, -.25], [0, 0, -.2], [-2, 0, -.25]], .3), walker(w2, [[.25, 0, 2.6], [.28, 0, 1], [.2, 0, .1], [-.2, 0, .1], [-.3, 0, 1], [-.3, 0, 2.6]], .26, .4)];
  const capB = mk(b => { b.cyl(.055, .035, '#1c2b38', 0, -.03, 0, { n: 16 }); b.box(.17, .012, .17, '#1c2b38', 0, 0, 0, { r: .003 }); b.bar([0, .012, 0], [.08, .01, .08], .004, GOLD); b.sph(.014, GOLD, .085, -.01, .085, { n: 8 }); });
  const caps = folk.map(() => { const c = capB.clone(); c.visible = false; g.add(c); return c; });
  const birds = [0, 1, 2, 3, 4].map(() => { const m = new T.Group(); for (const s of [-1, 1]) { const w = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, .03, s * .13, 0, 0, 0, 0, -.03], 3)), new T.MeshBasicMaterial({ color: '#3c4a4a', side: 2 })); m.add(w); } g.add(m); return m; });
  let t0 = -9;
  return { g, top: 3.0, lamp: [0, 1.0, .9, '#ffb469', 5], tap: t => { t0 = t; }, u(t) {
    W.forEach(f => f(t)); hop(folk, t0, t, .06, .2);
    folk.forEach((p, i) => { if (i < 7) p.position.y = (i === 3 || i === 4 ? .04 : 0) + (p.userData.hop || 0); const k = t - t0 - i * .06, c = caps[i]; c.visible = k > 0 && k < 1.7; if (c.visible) { c.position.set(p.position.x + sin(i * 3) * k * .16, .56 + 3.1 * k - 1.95 * k * k, p.position.z + cos(i) * k * .1); c.rotation.set(k * 5 + i, k * 4, k * 3); c.scale.setScalar(1.12); } });
    birds.forEach((m, i) => { const a = t * .28 + i * .22; m.position.set(cos(a) * (2.1 + i * .1), 2.9 + sin(i * 2) * .18 + sin(t + i) * .05, sin(a) * 1.6 - .6); m.rotation.y = -a; const f = sin(t * 9 + i) * .6; m.children[0].rotation.z = -f; m.children[1].rotation.z = f; });
  } };
}

/* 2. Night ward: a round room, five beds in a fan, the nurses' station in the middle */
function internFirst() {
  srand(23); const g = new T.Group(), b = new B(), W = '#d3e3e4', W2 = '#4f8fa8', H = 1.38;
  disc(b, '#dbe3e2'); for (const r of [.95, 1.75, 2.55]) b.tor(r, .006, '#a4afa6', 0, .001, 0, { n: 90, n2: 4 }); for (let i = 0; i < 20; i++) { const a = i / 20 * PI * 2; b.bar([sin(a) * .95, 0, cos(a) * .95], [sin(a) * 2.95, 0, cos(a) * 2.95], .005, '#a4afa6'); }
  cwall(b, 2.72, H, .62, 0, .12, W2); cwall(b, 2.69, H, .05, .62, .18, WHITE); cwall(b, 2.72, H, 1.36, .66, .12, W); cwall(b, 2.67, H + .012, .08, 2.0, .22, WHITE);
  for (const a of [-1.12, -.56, 0, .56, 1.12]) onArc(b, a, 2.7, 0, b => { b.box(.66, .82, .05, '#f4efe2', 0, .96, 0); b.box(.56, .72, .04, '#16304f', 0, 1.01, .012, { r: 0, m: 'gloss' }); b.box(.024, .72, .05, '#f4efe2', 0, 1.01, .016, { r: 0 }); b.box(.56, .024, .05, '#f4efe2', 0, 1.4, .016, { r: 0 }); for (let k = 0; k < 9; k++) b.box(.022, .032, .01, '#ffc27a', rnd(-.24, .24), 1.04 + rnd(0, .24), .034, { m: 'win', r: 0 }); b.box(.74, .04, .14, WHITE, 0, .93, .05); });
  const lights = [], beds = [[-1.12, '#7d93b5', '#c08a60'], [-.56, '#5f9c95', '#a86f49'], [0, '#d99a5b', '#74472e'], [.56, '#5f9c95', '#8d5a3b'], [1.12, '#7d93b5', null]];
  for (const a of [-.84, -.28, .28, .84]) onArc(b, a, 2.05, 0, b => { for (let i = 0; i < 15; i++) b.box(.03 + .02 * (i % 2), 1.3, .045, i % 2 ? '#d7e6dc' : '#c2d8cd', 0, .24, -.55 + i * .044, { r: .014 }); b.bar([0, 1.57, -.62], [0, 1.57, .1], .011, '#cfd6d3', { m: 'metal' }); b.bar([0, 1.57, .1], [0, 0, .1], .011, '#cfd6d3', { m: 'metal' }); });
  g.add(b.done({ ao: .4 }));
  beds.forEach(([a, c, pt]) => {
    const e = new B(); bed(e, c, { pt }); drip(e, .37, -.36, .98); e.box(.2, .3, .2, '#e8dcc6', -.38, 0, -.4); e.cyl(.03, .06, '#7fb7ae', -.42, .3, -.42, { n: 12, m: 'gloss' }); e.bar([-.36, .3, -.5], [-.36, .84, -.5], .011, '#cfd6d3', { m: 'metal' }); e.box(.32, .22, .05, '#22343a', -.34, .8, -.46, { rx: .1 }); e.bar([0, 1.08, -.6], [0, 1.12, -.34], .01, '#cfd6d3', { m: 'metal' });
    const q = e.done({ ao: .3 }); q.position.set(sin(a) * 2.02, 0, -cos(a) * 2.02); q.rotation.y = -a; g.add(q); put(q, screen(.29, .18), -.34, .91, -.432, 0, .1);
    const m = new T.MeshBasicMaterial({ color: '#000' }), l = new T.Mesh(new T.SphereGeometry(.05, 14, 10, 0, PI * 2, 0, PI / 2), m); l.position.set(0, 1.08, -.32); q.add(l); const cone = new T.Mesh(new T.ConeGeometry(.42, .78, 28, 1, true), new T.MeshBasicMaterial({ color: '#ffd08a', transparent: true, opacity: 0, depthWrite: false, side: 2, blending: T.AdditiveBlending })); cone.position.set(0, .71, -.3); cone.renderOrder = 6; q.add(cone); lights.push([m, cone]);
  });
  const c = new B();
  c.at(0, 0, .95, 0, 1, b => {
    b.box(1.7, .56, .44, '#efe5d1', 0, 0, 0, { r: .05, seg: 3 }); for (let i = 0; i < 25; i++) b.box(.035, .46, .02, i % 2 ? WOOD : '#8f5f3c', -.78 + i * .065, .05, .225, { r: .004 }); b.box(1.82, .05, .58, WHITE, 0, .56, 0, { r: .022, m: 'gloss' });
    b.box(.34, .012, .24, '#2c3b3a', 0, .61, -.04); b.box(.34, .22, .014, '#2c3b3a', 0, .615, .08, { rx: .3 }); for (const s of [-1, 1]) { b.cyl(.075, .02, GOLD, s * .62, .61, 0, { m: 'metal', n: 20 }); b.bar([s * .62, .62, 0], [s * .62, .86, 0], .009, GOLD, { m: 'metal' }); b.cyl(.12, .11, '#ffcf8c', s * .62, .84, 0, { r2: .07, m: 'glow', n: 24, open: 1 }); }
    b.box(.2, .03, .26, '#0d6b63', .32, .61, -.02, { ry: .1 }); b.box(.19, .03, .25, '#d9a55b', .32, .64, -.02, { ry: -.1 }); b.cyl(.034, .06, WHITE, -.32, .61, .08, { r2: .04, n: 16, m: 'gloss' });
  });
  for (const s of [-1, 1]) { pot(c, s * 2.55, .62, 1.5); pot(c, s * 1.75, 1.95, 1.5); c.at(s * 1.32, 0, .35, s * -.4, 1, b => { b.box(.42, .025, .28, '#dfe6e2', 0, .42, 0, { m: 'metal' }); b.box(.42, .025, .28, '#dfe6e2', 0, .14, 0, { m: 'metal' }); for (const x of [-.19, .19]) for (const z of [-.12, .12]) { b.cyl(.009, .42, '#cfd6d3', x, .03, z, { m: 'metal', n: 8 }); b.sph(.022, '#26302f', x, .02, z, { n: 10 }); } b.cyl(.03, .1, '#b9743d', -.1, .445, 0, { m: 'gloss', n: 12 }); b.cyl(.025, .08, '#0d6b63', -.02, .445, .05, { m: 'gloss', n: 12 }); b.box(.13, .04, .1, WHITE, .11, .445, 0); }); }
  g.add(c.done({ ao: .4 }));
  const clock = new T.Group(); clock.add(mk(b => { b.cyl(.19, .04, WHITE, 0, 0, 0, { rx: PI / 2, n: 40 }); b.tor(.19, .018, GOLD, 0, .02, .02, { rx: 0, m: 'metal' }); for (let i = 0; i < 12; i++) b.box(.008, .03, .008, INK, sin(i * PI / 6) * .148, .005 + cos(i * PI / 6) * .148, .024, { r: 0, rz: -i * PI / 6 }); })); const hh = mk(b => b.box(.016, .095, .006, INK, 0, 0, 0, { r: 0 })), mh = mk(b => b.box(.01, .14, .006, RED, 0, 0, 0, { r: 0 })); hh.position.set(0, .02, .03); mh.position.set(0, .02, .036); clock.add(hh, mh); clock.position.set(0, 2.12, -2.6); g.add(clock);
  const add = (o, x, z, r) => { const p = person(o); p.position.set(x, 0, z); p.rotation.y = r; g.add(p); return p; };
  add({ top: '#e9f1ee', low: '#e9f1ee', bun: 1, s: 1.3 }, 0, .52, 0); const dr = add({ coat: 1, steth: 1, top: '#5d8790', s: 1.3 }, 0, 0, 0), dr2 = add({ coat: 1, steth: 1, long: 1, book: '#d9a55b', s: 1.3 }, -.62, -.62, -2.6), dr3 = add({ coat: 1, steth: 1, s: 1.3 }, .62, -.62, 2.6);
  const wk = walker(dr, [[-1.2, 0, 1.75], [0, 0, 1.95], [1.2, 0, 1.75], [0, 0, 2.2]], .28);
  let t0 = -9, tgt = 1; const on = [1, 0, 1, 0, 1].map(v => ({ v, to: v }));
  return { g, top: 3.0, lamp: [0, 1.7, .6, '#ffc582', 17], tap: t => { t0 = t; tgt = on.every(o => o.to) ? 0 : 1; }, u(t, dt, h) {
    wk(t); dr2.rotation.y = -2.6 + sin(t * .6) * .12; dr3.rotation.y = 2.6 + sin(t * .5) * .12;
    on.forEach((o, i) => { if (t - t0 > i * .14 && t0 > 0) o.to = tgt; o.v += (o.to - o.v) * Math.min(1, dt * 9); lights[i][0].color.setRGB(.25 + 2.6 * o.v, .22 + 1.8 * o.v, .18 + .85 * o.v); lights[i][1].material.opacity = .2 * o.v; });
    hh.rotation.z = -h / 12 * PI * 2; mh.rotation.z = -(h % 1) * PI * 2;
  } };
}
const intern = realPlace('hospnight', R / 15, 11.3 * R / 15, () => internFirst());

/* 3. Duty room: a round library at dusk, desk in the centre of the window */
const resident = realPlace('hospital', R / 15, 11.3 * R / 15, () => residentFirst());
function residentFirst() {
  srand(37); const g = new T.Group(), b = new B(), W = '#c9cdb6', cols = ['#b5563b', '#0d6b63', '#d9a55b', '#27476b', '#e9dcc0', '#7c4a35', '#7c9a72', '#8b3f4a'], H = 1.4;
  disc(b, '#c39160'); for (let i = -9; i <= 9; i++) { const L = Math.sqrt(R * R - (i * .31) ** 2) * 1.98; b.box(L, .004, .01, '#9c6d43', 0, 0, i * .31, { r: 0 }); for (let k = 0; k < 4; k++) b.box(.01, .004, .31, '#9c6d43', rnd(-L / 2, L / 2) * .95, 0, i * .31 + .155, { r: 0 }); }
  b.cyl(1.5, .018, '#7d3f55', 0, 0, .75, { n: 64 }); b.tor(1.38, .012, GOLD, 0, .018, .75, { n: 80 }); b.tor(1.12, .008, '#e9dcc0', 0, .018, .75, { n: 80 });
  cwall(b, 2.74, H, 2.3, 0, .12, W); cwall(b, 2.69, H + .012, .08, 2.28, .22, '#f4e6cb'); cwall(b, 2.71, H, .12, 0, .1, '#8f5f3c');
  // two curved bookcases
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) onArc(b, s * (.62 + k * .215), 2.52, 0, b => {
    b.box(.57, 2.1, .03, '#1f453e', 0, 0, -.15); for (const x of [-.285, .285]) b.box(.035, 2.12, .32, '#2f6558', x, 0, 0); for (let r = 0; r < 6; r++) b.box(.57, .04, .32, '#2f6558', 0, r * .415, 0);
    for (let r = 0; r < 5; r++) { let x = -.265; const gap = rnd() > .72; while (x < (gap ? .08 : .225)) { const w = rnd(.036, .07), h = rnd(.24, .34); b.box(w * .94, h, .2, cols[Math.floor(rnd(0, 8))], x + w / 2, r * .415 + .04, .03, { r: .006 }); x += w; } if (gap) b.sph(.065, GOLD, .16, r * .415 + .105, .04, { m: 'metal', n: 16 }); }
  });
  b.box(2.0, 1.5, .06, '#f4e6cb', 0, .7, -2.63); b.box(2.16, .06, .26, '#f4e6cb', 0, .66, -2.56);
  const city = canv(640, 460, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#46507d'); gr.addColorStop(.5, '#c97a72'); gr.addColorStop(.8, '#ffc27d'); c.fillStyle = gr; c.fillRect(0, 0, w, h); for (let l = 0; l < 2; l++) for (let x = 0; x < w;) { const W = rnd(26, 60), H = rnd(70, l ? 170 : 250); c.fillStyle = l ? '#2b2b45' : '#6b4f67'; c.fillRect(x, h - H, W, H); if (l) { c.fillStyle = '#ffd48c'; for (let y = h - H + 10; y < h - 8; y += 13) for (let q = x + 5; q < x + W - 6; q += 10) if (rnd() > .55) c.fillRect(q, y, 4, 6); } x += W + rnd(0, 6); } });
  g.add(b.done({ ao: .4 })); put(g, decal2(city, 1.84, 1.34), 0, 1.45, -2.595);
  const c = new B(); for (const x of [-.46, 0, .46]) c.box(.035, 1.36, .05, '#f4e6cb', x, .78, -2.575); c.box(1.84, .035, .05, '#f4e6cb', 0, 1.6, -2.575);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) c.box(.05, 1.56, .05 + .03 * (i % 2), i % 2 ? '#c56a4a' : '#b5563b', s * (.98 + i * .042), .64, -2.48 + i * .012, { r: .02 }); c.bar([-1.24, 2.24, -2.47], [1.24, 2.24, -2.47], .014, GOLD, { m: 'metal' });
  c.at(0, 0, -1.35, 0, 1, b => {
    b.box(2.0, .06, .78, WOOD, 0, .66, 0, { r: .02, m: 'gloss' }); for (const s of [-1, 1]) { b.box(.46, .6, .66, '#8f5f3c', s * .72, .06, 0); for (const y of [.12, .32, .5]) { b.box(.4, .14, .02, WOOD, s * .72, y, .34); b.sph(.018, GOLD, s * .72, y + .07, .36, { m: 'metal', n: 10 }); } }
    b.box(.46, .018, .3, '#c9cfcc', 0, .72, .08, { m: 'metal' }); b.box(.46, .3, .016, '#c9cfcc', 0, .735, -.08, { rx: -.22, m: 'metal' }); b.box(.3, .07, .38, '#0d6b63', -.44, .72, .06, { ry: .1 }); b.box(.29, .06, .37, '#8b3f4a', -.43, .79, .05, { ry: -.08 }); b.box(.3, .08, .38, '#1c2b38', -.44, .85, .06, { ry: .1 }); b.box(.18, .004, .05, GOLD, -.44, .93, .08, { ry: .1, r: 0, m: 'metal' });
    b.box(.34, .02, .24, IVORY, .44, .72, .1, { ry: -.12 }); b.bar([.36, .75, .14], [.52, .75, .06], .008, '#27476b'); b.cyl(.04, .08, WHITE, .3, .72, -.14, { n: 18, m: 'gloss' });
    for (const s of [-1, 1]) { b.cyl(.09, .025, '#123c39', s * .84, .72, -.12, { n: 24, m: 'gloss' }); b.bar([s * .84, .74, -.12], [s * .84, 1.12, -.12], .013, GOLD, { m: 'metal' }); b.cyl(.16, .13, '#1f5a55', s * .84, 1.06, -.12, { r2: .08, m: 'gloss', n: 30 }); b.cyl(.13, .02, '#ffd9a0', s * .84, 1.045, -.12, { m: 'glow', n: 24 }); }
  });
  c.at(0, 0, -.62, PI, .98, b => { b.cyl(.2, .03, '#26302f', 0, .02, 0, { n: 24 }); b.cyl(.02, .26, '#c9cfcc', 0, .04, 0, { m: 'metal' }); b.box(.36, .06, .34, '#1f5a55', 0, .29, 0, { r: .028, seg: 3 }); b.box(.35, .3, .05, '#1f5a55', 0, .4, -.17, { r: .024, seg: 3 }); });
  for (const s of [-1, 1]) { c.at(s * 1.75, 0, 1.35, s * .5, 1, b => { b.cyl(.045, .02, GOLD, 0, 0, 0); for (let i = 0; i < 6; i++) b.box(.36 - i * .02, .06, .28, cols[(i * 3 + (s > 0 ? 1 : 4)) % 8], 0, i * .06, 0, { ry: rnd(-.25, .25) }); }); pot(c, s * 2.3, .72, 2); }
  c.at(1.42, 0, -1.5, 0, 1, b => { b.cyl(.16, .025, '#8f5f3c', 0, 0, 0); b.cyl(.02, 1.62, '#8f5f3c', 0, 0, 0, { n: 10 }); b.bar([-.12, 1.5, 0], [.12, 1.5, 0], .013, '#8f5f3c'); b.lat([[.1, 1.36], [.12, .8], [.15, .56], [.17, .56], [.15, .8], [.13, 1.4], [.05, 1.46]], WHITE, 0, 0, .02, { n: 24, s: [1, 1, .55] }); }); g.add(c.done({ ao: .4 }));
  put(g, new T.Mesh(new T.PlaneGeometry(.42, .26), new T.MeshBasicMaterial({ map: canv(256, 160, (c, w, h) => { c.fillStyle = '#eef3ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#0d6b63'; c.fillRect(0, 0, w, 26); c.fillStyle = '#b9c7bd'; for (let i = 0; i < 6; i++) c.fillRect(18, 42 + i * 18, i % 3 === 2 ? 90 : 150, 8); c.fillStyle = '#d9a55b'; c.fillRect(186, 44, 52, 70); }), color: new T.Color(1.2, 1.2, 1.2) })), 0, .885, -1.418, 0, -.22);
  const sk = mk(b => {
    const K = '#f2e6cc'; b.cyl(.2, .025, '#26302f', 0, 0, -.05, { n: 20 }); b.cyl(.012, 1.62, '#c9cfcc', 0, 0, -.09, { m: 'metal', n: 8 }); b.sph(.115, K, 0, 1.52, 0, { s: [.88, 1, 1], n: 22 }); b.box(.1, .08, .1, K, 0, 1.36, .045, { r: .03 }); for (const s of [-1, 1]) b.sph(.03, '#4a3a2c', s * .04, 1.51, .092, { n: 12 }); b.sph(.013, '#4a3a2c', 0, 1.465, .108, { n: 8 }); b.box(.07, .008, .01, '#4a3a2c', 0, 1.415, .095, { r: 0 });
    for (let i = 0; i < 13; i++) b.sph(.026, K, 0, .86 + i * .042, -.01, { n: 8, s: [1.2, .7, 1] }); for (let i = 0; i < 7; i++) { const w = .12 + .055 * sin((i + 1) / 7 * PI * .8); b.tor(w, .011, K, 0, 1.28 - i * .047, .035, { s: [1, .62, 1], rx: PI / 2 + .22, n: 28, n2: 6 }); } b.box(.03, .24, .015, K, 0, 1.04, .115); b.bar([-.18, 1.31, .02], [.18, 1.31, .02], .012, K); b.sph(.1, K, 0, .83, 0, { s: [1.25, .6, .7], n: 18 });
    b.bar([-.19, 1.3, .01], [-.23, 1.02, 0], .015, K); b.bar([-.23, 1.0, 0], [-.22, .77, .06], .012, K); b.box(.04, .09, .02, K, -.22, .67, .07); for (const s of [-1, 1]) { b.bar([s * .08, .8, 0], [s * .09, .47, .01], .019, K); b.sph(.03, K, s * .09, .45, .02, { n: 10 }); b.bar([s * .09, .43, 0], [s * .09, .12, -.01], .015, K); b.box(.055, .03, .14, K, s * .09, .08, .03); }
  }); sk.position.set(-1.42, 0, -1.5); sk.rotation.y = .4; g.add(sk);
  const arm = mk(b => { b.bar([0, 0, 0], [.1, .24, .02], .015, '#f2e6cc'); b.bar([.1, .24, .02], [.02, .46, .04], .012, '#f2e6cc'); b.box(.05, .1, .02, '#f2e6cc', .02, .46, .04); }); arm.position.set(.19, 1.3, .02); sk.add(arm);
  const me = person({ coat: 1, steth: 1, sit: 1, top: '#c98f3e', la: [[-.1, .25, .06], [-.05, .25, .16]], ra: [[.1, .25, .06], [.05, .25, .16]] }); me.position.set(0, .16, -.66); me.rotation.y = PI; me.scale.setScalar(1.5); g.add(me);
  const pal = person({ coat: 1, steth: 1, bun: 1, top: '#8b3f4a', book: '#0d6b63' }), pal2 = person({ coat: 1, steth: 1, top: '#27476b' }); pal.position.set(-.82, 0, .35); pal.rotation.y = .9; pal2.position.set(.82, 0, .35); pal2.rotation.y = -.9; pal.scale.setScalar(1.5); pal2.scale.setScalar(1.5); g.add(pal, pal2);
  const books = [[-.62, 1.28, .3], [0, 1.52, 0], [.62, 1.28, -.3]].map(([x, z, r], i) => { const q = new T.Group(), hing = [-1, 1].map(s => { const k = mk(b => { b.box(.2, .018, .28, cols[i], s * .1, 0, 0, { r: .005 }); b.box(.185, .03, .26, IVORY, s * .095, .016, 0, { r: .006 }); }); q.add(k); return k; }); q.position.set(x, .02, z); q.rotation.y = r; g.add(q); q.userData.h = hing; return q; });
  let t0 = -9;
  return { g, top: 2.95, lamp: [0, 1.5, -.7, '#ffb45f', 9], tap: t => { t0 = t; }, u(t) {
    const k = t - t0, on = k < 3.2, e = on ? ease(k / .5) * ease((3.2 - k) / .6) : 0;
    books.forEach((q, i) => { q.position.y = .02 + e * (1.0 + (i === 1 ? .4 : 0) + sin(t * 2 + i) * .06); q.rotation.z = e * sin(t * 1.5 + i) * .2; q.rotation.x = e * .5; const f = on ? e * (.75 + .55 * sin(t * 11 + i * 2)) : 0; q.userData.h[0].rotation.z = -f; q.userData.h[1].rotation.z = f; });
    arm.rotation.z = mix(-2.95, -.2 + sin(t * 8) * .22, e); sk.rotation.y = .4 + sin(t * .7) * .05; me.rotation.x = sin(t * 1.4) * .012;
  } };
}
function decal2(t, w, h) { return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t })); }

/* 4. Superspeciality hospital: four departments that slide out like drawers */
const consultant = realPlace('tower', R / 24, 32 * R / 24, () => consultantFirst());
function consultantFirst() {
  srand(51); const g = new T.Group(), b = new B(), F = .68, Y0 = .1, Wd = 2.7;
  disc(b, '#8ca873'); strip(b, .6, 2.1, '#5b6663'); paveRing(b, 2.72, 2.98, '#d9ccb0', .006); for (let i = 0; i < 7; i++) b.box(.3, .006, .035, '#f5ead2', -1.9 + i * .64, .017, 1.72, { r: 0 });
  b.box(3.6, .1, 2.0, '#d9ccb0', 0, 0, -.62, { r: .02 });
  // core, columns, slabs
  b.box(Wd + .1, F * 4 + .06, .42, '#e9dcc4', 0, Y0, -1.38, { r: .02 }); for (const s of [-1, 1]) { b.box(.3, F * 4 + .5, 1.44, '#2f7f78', s * (Wd / 2 + .14), Y0, -.78, { r: .05, seg: 3 }); for (let k = 0; k < 12; k++) b.box(.32, .02, 1.46, '#1f625d', s * (Wd / 2 + .14), Y0 + .22 + k * .23, -.78, { r: 0 }); } 
  b.box(Wd + .62, .1, 1.72, WHITE, 0, Y0 + F * 4 + .03, -.7, { r: .03, m: 'gloss' }); b.box(.2, .5, .2, '#d9ccb0', -1.2, Y0 + F * 4 + .1, -1.2); b.box(.5, .24, .4, '#d9ccb0', .95, Y0 + F * 4 + .1, -1.15); b.cyl(.62, .05, '#50605d', -.3, Y0 + F * 4 + .13, -.68, { n: 48 }); b.tor(.54, .016, GOLD, -.3, Y0 + F * 4 + .185, -.68, { m: 'metal' });
  for (const x of [-.12, .12]) b.box(.05, .008, .34, WHITE, -.3 + x, Y0 + F * 4 + .18, -.68, { r: 0 }); b.box(.24, .008, .05, WHITE, -.3, Y0 + F * 4 + .18, -.68, { r: 0 });
  // emergency canopy
  for (const x of [.52, 1.48]) b.cyl(.03, .52, WHITE, x, .08, .92, { n: 12 }); b.box(1.16, .06, .92, RED, 1.0, .6, .52, { r: .02, m: 'gloss' }); b.box(1.2, .15, .05, RED, 1.0, .56, .97, { r: .015, m: 'gloss' });
  tree(b, -2.35, .25, 1.15); tree(b, 2.45, .1, 1.05); tree(b, -2.3, -1.1, 1.3); tree(b, 2.3, -1.25, 1.25); palm(b, -1.55, 2.25, 1.15); palm(b, 1.7, 2.25, 1.05); hedge(b, -2.2, .5, -.6, .5); hedge(b, -1.2, 2.32, 1.3, 2.32); lampPost(b, -.35, .72, .6); lampPost(b, -2.05, .72, .6);
  for (const x of [-1.55, -1.15, -.75]) pot(b, x, .3, 1, .1);
  g.add(b.done({ ao: .5 }));
  put(g, sign('EMERGENCY', 1.05, .12, '#c8402f', '#fffaf0', { glow: 1.5 }), 1.0, .635, .998);
  const names = ['Emergency', 'Orthopaedics', 'Neurology', 'Cardiology'], cc = ['#c8402f', '#c98f3e', '#5a6f9e', '#a8434f'], fl = [];
  names.forEach((n, i) => {
    const q = new T.Group(), e = new B(), y = 0;
    e.box(Wd, .06, 1.34, '#f4ead6', 0, 0, 0, { r: .015 }); e.box(Wd + .03, .075, .03, WHITE, 0, -.006, .67, { r: .01, m: 'gloss' }); e.box(Wd - .02, F - .1, .03, ['#d98f7c', '#dcb46f', '#8fa5c4', '#cf8f92'][i], 0, .06, -.64, { r: 0 }); for (let k = 0; k < 7; k++) e.box(.16, .02, .05, '#ffcf96', -1.1 + k * .37, F - .1, -.58, { m: 'lamp', r: .004 });
    e.box(Wd - .04, F - .14, .012, '#bfe0dc', 0, .07, .655, { r: 0, m: 'glass' }); for (let k = 0; k < 6; k++) e.box(.022, F - .1, .03, WHITE, -Wd / 2 + .02 + k * (Wd - .04) / 5, .06, .655, { r: .004 });
    if (i === 0) { e.at(-.85, .06, 0, .5, .72, b => bed(b, '#c8402f', { pt: '#a86f49' })); e.at(.0, .06, -.1, .3, .72, b => bed(b, '#5f9c95')); drip(e, -.45, -.3, .5); e.box(.7, .26, .2, '#c8402f', .85, .06, .1, { r: .03 }); e.box(.76, .03, .26, WHITE, .85, .32, .1); }
    if (i === 1) { e.at(-.8, .06, 0, PI / 2 - .3, .72, b => bed(b, '#c98f3e', { pt: '#c08a60' })); e.bar([.1, .1, -.2], [.1, .42, -.2], .035, '#f5ecd8'); for (const s of [-1, 1]) { e.sph(.05, '#f5ecd8', .1 + s * .035, .44, -.2, { n: 14 }); e.sph(.045, '#f5ecd8', .1 + s * .03, .1, -.2, { n: 14 }); } e.box(.5, .3, .03, '#1d3138', .85, .2, -.55, { m: 'gloss' }); for (const s of [-1, 1]) e.bar([.75, .1, .1 + s * .1], [1.05, .4, .1 + s * .1], .012, '#cfd6d3', { m: 'metal' }); }
    if (i === 2) { e.at(.45, .06, -.12, 0, 1, b => { b.tor(.19, .085, WHITE, 0, .24, 0, { rx: 0, m: 'gloss', n: 40, n2: 18, s: [1, 1, 2] }); b.box(.16, .05, .7, '#dfe6e2', 0, .16, .3, { r: .02 }); b.box(.12, .16, .3, '#dfe6e2', 0, 0, .42); b.cap(.05, .28, '#5a6f9e', 0, .24, .3, { rx: PI / 2 }); }); e.sph(.13, '#e39a92', -.75, .34, .05, { n: 22, s: [1, .85, 1.15] }); e.cyl(.1, .16, WHITE, -.75, .06, .05, { r2: .06, m: 'gloss' }); }
    if (i === 3) { e.at(-.85, .06, 0, .35, .72, b => bed(b, '#a8434f', { pt: '#8d5a3b' })); e.box(.7, .05, .35, WOOD, .7, .24, .1); e.box(.6, .2, .25, '#8f5f3c', .7, .06, .1); e.sph(.1, '#c8402f', .05, .36, -.1, { n: 20, s: [1, 1.15, .85], rz: .4 }); e.cyl(.07, .18, WHITE, .05, .06, -.1, { r2: .05, m: 'gloss' }); }
    q.add(e.done()); if (i === 3) put(q, screen(.42, .26), .72, .42, -.6); if (i === 1) put(q, decalBone(), .85, .35, -.53); if (i === 0) put(q, screen(.36, .22), .1, .42, -.6);
    const d = person({ coat: 1, steth: 1, s: .98, long: i === 2, bun: i === 1, turban: i === 3 ? '#27476b' : null }); d.position.set([.45, .45, -.4, .3][i], .06, .28); d.rotation.y = rnd(-.5, .5); q.add(d);
    const sg = put(q, sign(n, 1.24, .15, cc[i], '#fffaf0', { glow: 1, f: .74 }), -.68, F - .09, .695); if (i === 0) sg.position.y = F - .085; q.position.set(0, Y0 + .02 + i * F, -.55); q.userData.i = i; g.add(q); fl.push(q);
  });
  const am = ambulance(); g.add(am);
  const heli = mk(b => { b.sph(.17, WHITE, 0, .2, .05, { s: [1, .95, 1.35], m: 'gloss' }); b.sph(.15, '#24434a', 0, .22, .13, { s: [.96, .85, 1.1], m: 'gloss' }); b.bar([0, .24, -.12], [0, .27, -.5], .035, WHITE, { m: 'gloss' }); b.box(.02, .16, .1, RED, 0, .25, -.52); b.box(.07, .015, .24, RED, 0, .35, .02); for (const s of [-1, 1]) { b.bar([s * .12, .02, -.15], [s * .12, .02, .24], .012, '#50605d'); b.bar([s * .12, .02, .08], [s * .08, .1, .08], .008, '#50605d'); } b.cyl(.012, .07, '#50605d', 0, .36, .02); });
  const rot = mk(b => { b.box(1.05, .008, .045, '#50605d', 0, 0, 0, { r: 0 }); b.box(.045, .008, 1.05, '#50605d', 0, 0, 0, { r: 0 }); }); rot.position.set(0, .43, .02); heli.add(rot); g.add(heli);
  const p1 = person({ coat: 1, steth: 1 }), p2 = person({ saree: '#8b3f4a', long: 1 }), p3 = person({ top: '#7c9a72' }); g.add(p1, p2, p3);
  const W = [walker(p1, [[-2.1, 0, .75], [-.3, 0, .62], [.2, 0, .72], [-.6, 0, .9], [-2, 0, .92]], .25), walker(p2, [[-1.9, 0, 2.1], [0, 0, 2.12], [1.6, 0, 1.95], [0, 0, 2.02]], .16, .3)]; p3.position.set(.2, 0, .55); p3.rotation.y = .8;
  let t0 = -9; const pull = [0, 0, 0, 0];
  return { g, top: 4.05, floors: fl, lamp: [1, .9, 1.3, '#ff9a70', 4], tap: t => { if (t - t0 > 1) t0 = t; }, focusFloor: null, u(t, dt) {
    W.forEach(f => f(t)); am.userData.blink(t);
    const c = (t % 14) / 14, ax = c < .35 ? mix(-3.6, 1.0, ease(c / .35)) : c < .75 ? 1.0 : mix(1.0, 3.9, ease((c - .75) / .25)); am.position.set(ax, .02, 1.36); am.rotation.y = PI / 2; const rim = clamp((3.05 - Math.hypot(ax, 1.36)) / .5); am.scale.setScalar(Math.max(.001, ease(rim))); 
    const k = t - t0; fl.forEach((q, i) => { const w = this.focusFloor === i ? 1 : (k < 4 ? back((k - i * .16) / .5) * ease((4 - i * .1 - k) / .6) : 0); pull[i] += (w - pull[i]) * Math.min(1, dt * 14); q.position.z = -.55 + clamp(pull[i], 0, 1.1) * (.98 - i * .05); });
    const h = t * .24 % 1, lift = h < .5 ? 0 : sin((h - .5) * 2 * PI); heli.position.set(-.3 + lift * .25, Y0 + F * 4 + .18 + lift * .42, -.68); heli.rotation.y = .7 + lift * .5; rot.rotation.y = t * 21;
  } };
}
function decalBone() { return decal2(canv(200, 120, (c, w, h) => { c.fillStyle = '#0c1d22'; c.fillRect(0, 0, w, h); c.strokeStyle = c.fillStyle = '#d7ebec'; c.lineWidth = 15; c.lineCap = 'round'; c.beginPath(); c.moveTo(40, 80); c.lineTo(94, 58); c.moveTo(108, 62); c.lineTo(160, 38); c.stroke(); for (const [x, y] of [[32, 74], [38, 92], [162, 28], [170, 46]]) { c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); } }), .46, .27); }

/* 5. Primary health centre: tiled roof, verandah, neem tree, auto-rickshaw */
const mo = realPlace('phc', R / 10.5, 8.2 * R / 10.5, () => moFirst());
function moFirst() {
  srand(67); const g = new T.Group(), b = new B(), CRM = '#f6e7c4', BL = '#5b93a6';
  disc(b, '#93ab63'); strip(b, 1.22, 2.02, '#d8b783'); b.box(.7, .02, 1.5, '#d8b783', .1, -.003, .7, { r: .006 });
  b.at(.1, 0, -.95, 0, 1, b => {
    b.box(3.9, .14, 1.75, '#cdb48b', 0, 0, .05, { r: .02 }); b.box(3.5, .42, 1.05, BL, 0, .14, -.22, { r: .012 }); b.box(3.5, .66, 1.05, CRM, 0, .56, -.22, { r: .012 }); b.box(3.54, .035, 1.09, WHITE, 0, .55, -.22, { r: .006 });
    for (const x of [-1.35, -.72, .78, 1.38]) { b.box(.36, .42, .04, WHITE, x, .6, .3); b.box(.3, .36, .03, '#35575c', x, .63, .315, { m: 'win', r: 0 }); for (let k = 0; k < 4; k++) b.box(.012, .36, .02, WHITE, x - .1 + k * .066, .63, .335, { r: 0 }); }
    b.box(.46, .82, .05, WHITE, 0, .14, .3); b.box(.38, .76, .04, '#3f7480', 0, .14, .32); b.sph(.016, GOLD, .14, .5, .35, { m: 'metal', n: 8 });
    for (let i = 0; i < 7; i++) b.cyl(.038, .92, WHITE, -1.77 + i * .59, .14, .8, { n: 14 }); b.box(3.72, .06, .07, WHITE, 0, 1.03, .8);
    // tiled roofs
    const roof = (w, d, y, z, a, dir) => b.at(0, y, z, 0, 1, b => { b.box(w, .04, d, '#9d4530', 0, 0, 0, { rx: a, r: .006 }); const n = Math.round(w / .1); for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const u = (k / 4 - .5) * d * .84; b.cyl(.05, d / 4.6, ['#c05a3c', '#b04c32', '#cc6a48'][(i * 7 + k * 3) % 3], -w / 2 + (i + .5) * w / n, .032 - u * sin(a), u * cos(a), { rx: PI / 2 + a, n: 7, j: .16 }); } }, a * 0);
    roof(3.95, .92, 1.2, .62, .3); roof(3.95, .92, 1.52, .16 - .26, .5); roof(3.95, .92, 1.52, -.88 + .02, -.5); b.bar([-1.98, 1.75, -.48], [1.98, 1.75, -.48], .055, '#9d4530');
    for (const s of [-1, 1]) { const t = new T.Shape(); t.moveTo(-.55, 0); t.lineTo(.55, 0); t.lineTo(0, .56); t.lineTo(-.55, 0); b.ext(t, .04, CRM, s * 1.73 - .02, 1.2, -.26, { ry: PI / 2 }); }
     
    b.box(.95, .03, .22, WOOD, -1.2, .3, .6); for (const x of [-1.6, -.8]) b.box(.03, .16, .2, '#2c3b3a', x, .14, .6);
    b.cyl(.24, .34, '#26302f', 1.45, 1.66, -.9, { n: 24 }); 
  });
  // neem with a round platform
  b.cyl(.5, .17, '#d9c39c', -2.12, 0, .95, { n: 40 }); b.cyl(.52, .04, WHITE, -2.12, .16, .95, { n: 40 }); tree(b, -2.12, .95, 1.4, { y: .16, n: 40, c: ['#47783f', '#7c9f58'] });
  tree(b, 2.55, -.7, 1.2); tree(b, -2.5, -.7, 1.2); tree(b, -1.1, -2.35, 1.5); tree(b, 1.4, -2.4, 1.35); b.cyl(.5, .17, '#d9c39c', 2.12, 0, .95, { n: 40 }); b.cyl(.52, .04, WHITE, 2.12, .16, .95, { n: 40 }); tree(b, 2.12, .95, 1.4, { y: .16, n: 40, c: ['#47783f', '#7c9f58'] });
  // hand pump, tyres, flowers
  b.at(1.0, 0, .62, .4, 1, b => { b.cyl(.2, .03, '#cdb48b', 0, 0, 0); b.cyl(.035, .36, '#3f7480', 0, .03, 0, { n: 14 }); b.box(.08, .1, .08, '#3f7480', 0, .38, 0); b.bar([0, .43, 0], [-.2, .33, 0], .012, '#26302f'); b.bar([0, .32, 0], [.12, .28, 0], .016, '#3f7480'); b.cyl(.06, .1, '#c8402f', .14, .03, 0, { r2: .075, n: 16 }); });
  for (let i = 0; i < 30; i++) b.sph(.024, ['#f6b73f', '#ee7a3c', '#fff3dd'][i % 3], (i > 14 ? .55 : -.35), .05 + rnd(0, .03), .1 + (i % 15) * .075 + rnd(-.03, .03), { n: 7 });
  for (let r = 0; r < 4; r++) for (let i = 0; i < 16; i++) { const x = .8 + i * .1, z = 2.18 + r * .15; if (Math.hypot(x, z) < 2.85) { const cg = new T.ConeGeometry(.02, .15, 4); b.add(cg, '#86ab4f', x, .07, z, { c2: '#cfd873', m: 'leaf' }); } }
  grassTufts(b, 240, (x, z) => (z > 2.1 && x < .7) || (z > .5 && z < 1.15 && Math.abs(x - .1) > .5) || z < -2);
  g.add(b.done({ ao: .5 }));
  put(g, sign('PRIMARY HEALTH CENTRE', 1.5, .19, '#fffaf0', '#2f6f86', { line: '#5b93a6', glow: .5, f: .5 }), .1, 1.42, .108, 0, 0).position.z = .11; const bk = mk(b => b.box(1.56, .24, .04, WHITE, 0, 0, 0)); bk.position.set(.1, 1.3, .085); g.add(bk);
  put(g, mk(b => { b.box(.15, .045, .02, '#fffaf0', 0, 0, 0, { r: .004 }); b.box(.045, .15, .02, '#fffaf0', 0, -.052, 0, { r: .004 }); }), 0.1, 1.68, .09);
  const P = (o, x, y, z, r) => { const p = person(o); p.position.set(x, y, z); p.rotation.y = r; g.add(p); return p; };
  const q = [P({ saree: '#c8402f', bun: 1 }, -.98, .14, -.3, .1), P({ top: '#f4ead6', low: '#f4ead6', turban: '#d9a55b', sit: 1 }, -1.25, .18, -.33, 0), P({ sit: 1, top: '#5a6f9e', s: .82 }, -1.5, .18, -.33, .2)];
  const doc = P({ coat: 1, steth: 1, top: '#5b93a6' }, .32, 0, .75, -.4), pt = P({ saree: '#c98f3e', bun: 1, sareeB: '#8b3f4a' }, .02, 0, .92, 1.6), kid = P({ top: '#ee7a3c', s: .72 }, -.14, 0, .78, 1.3), old = P({ top: WHITE, low: '#e9dcc0', sit: 1, turban: '#b5563b' }, -1.86, .16, 1.32, .5);
  const auto = mk(b => { b.box(.44, .2, .6, '#3f7f4c', 0, .1, -.06, { r: .05, seg: 3, m: 'gloss' }); b.box(.34, .2, .24, '#3f7f4c', 0, .1, .32, { r: .08, seg: 3, m: 'gloss' }); b.box(.3, .2, .02, '#cfe5df', 0, .34, .3, { rx: -.3, m: 'glass', r: 0 }); b.box(.47, .055, .72, '#f2b632', 0, .56, -.02, { r: .025, seg: 3 }); for (const s of [-1, 1]) { b.bar([s * .2, .3, -.32], [s * .2, .57, -.32], .012, '#26302f'); b.bar([s * .17, .3, .34], [s * .2, .57, .24], .012, '#26302f'); b.cyl(.07, .05, '#20201f', s * .19, .045, -.22, { rz: PI / 2, n: 18 }); } b.box(.4, .28, .03, '#f2b632', 0, .29, -.35); b.cyl(.07, .05, '#20201f', .025, .045, .36, { rz: PI / 2, n: 18 }); b.box(.38, .06, .16, '#26302f', 0, .28, -.18); b.sph(.03, '#fff1cf', 0, .24, .45, { m: 'lamp', n: 10 }); }); g.add(auto); const drv = person({ top: '#b08a55', sit: 1, s: .9 }); drv.position.set(0, .16, .1); auto.add(drv);
  const tag = walker(kid, [[-.14, 0, .85], [-.7, 0, 1.0], [-.9, 0, 1.3], [-.4, 0, 1.32], [.2, 0, 1.2]], .34);
  let t0 = -9, ph = 0;
  return { g, top: 2.95, lamp: [.1, 1.0, .2, '#ffc27a', 5], tap: t => { t0 = t; }, u(t, dt) {
    tag(t); const k = t - t0, on = k < 2.6; ph += dt * (on ? 2.4 : 1); const c = (ph % 13) / 13, x = c < .3 ? mix(3.6, -.55, ease(c / .3)) : c < .7 ? -.55 : mix(-.55, -3.8, ease((c - .7) / .3)); auto.position.set(x, .02 + Math.abs(sin(t * 16)) * .008, 1.62); auto.rotation.y = -PI / 2; auto.scale.setScalar(Math.max(.001, ease((3.02 - Math.hypot(x, 1.62)) / .5)));
    hop([...q, doc, pt, old], t0, t, .1, .14); [...q, doc, pt, old].forEach((p, i) => { p.position.y = [.14, .18, .18, 0, 0, .16][i] + (p.userData.hop || 0); }); doc.rotation.z = sin(t * 2) * .02;
  } };
}

/* 6. Own clinic: lit shopfront on an evening street, live token board */
const clinic = realPlace('clinic', R / 7.4, 8.6 * R / 7.4, () => clinicFirst());
function clinicFirst() {
  srand(83); const g = new T.Group(), b = new B(), W = '#f3dfb9', D = '#0d6b63';
  disc(b, '#7a7f78'); b.box(5.4, .07, 1.0, '#cfc0a2', 0, 0, .62, { r: .02 }); for (let i = 0; i < 18; i++) b.box(.01, .004, 1, '#ab9c7e', -2.6 + i * .3, .07, .62, { r: 0 }); for (let i = 0; i < 7; i++) b.box(.34, .006, .05, '#f5ead2', -1.9 + i * .66, .002, 1.95, { r: 0 });
  b.at(-.35, .07, -.95, 0, 1, b => {
    b.box(3.0, .06, 2.0, '#e7d6b4', 0, 0, 0); b.box(3, 1.25, .1, W, 0, .05, -.95); b.box(.12, 1.25, 1.95, W, -1.46, .05, 0); b.box(.12, 1.25, 1.95, W, 1.46, .05, 0); b.box(3.1, .1, 2.08, WHITE, 0, 1.28, 0, { r: .02 });
    b.box(2.95, .92, 1.75, W, 0, 1.38, -.08, { r: .015 }); b.box(3.12, .09, 1.95, WHITE, 0, 2.3, -.08, { r: .02 }); b.box(3.0, .16, .06, W, 0, 2.36, .8);
    for (const x of [-1.0, 0, 1.0]) { b.box(.5, .62, .04, '#8f5f3c', x, 1.5, .8); b.box(.42, .54, .03, '#ffc27a', x, 1.54, .815, { m: 'win', r: 0 }); b.box(.02, .54, .02, '#8f5f3c', x, 1.54, .835, { r: 0 }); for (const s of [-1, 1]) b.box(.16, .6, .025, D, x + s * .34, 1.51, .82); }
    b.box(1.5, .05, .34, WHITE, .5, 1.42, .98); for (let i = 0; i < 16; i++) b.bar([-.22 + i * .096, 1.47, 1.13], [-.22 + i * .096, 1.68, 1.13], .007, '#26302f'); b.bar([-.25, 1.7, 1.13], [1.25, 1.7, 1.13], .011, '#26302f'); for (const x of [-.1, .4, .9]) pot(b, x, 1.02, .85, 1.47, '#b5563b');
    // inside
    b.box(2.8, 1.18, .02, '#ffe6bd', 0, .08, -.88, { r: 0, m: 'win' }); b.box(1.0, .05, .42, WOOD, -.55, .42, .42, { m: 'gloss' }); b.box(.9, .38, .34, '#8f5f3c', -.55, .05, .42); b.box(.06, .16, .12, D, -.9, .47, .42); b.box(.16, .01, .12, WHITE, -.3, .47, .47);
    b.at(.85, .05, -.35, 0, .86, b => bed(b, '#5f9c95')); b.box(.7, .5, .12, '#8f5f3c', -.6, .7, -.8); for (let i = 0; i < 10; i++) b.cyl(.025, .1, ['#c98f3e', D, '#c8402f', WHITE][i % 4], -.87 + i * .06, .76 + (i % 2) * .22, -.74, { n: 10, m: 'gloss' });
    // awning
    for (let i = 0; i < 14; i++) { const x = -1.43 + i * .22; b.box(.215, .025, .42, i % 2 ? WHITE : D, x, 1.12, 1.12, { rx: .3, r: .004 }); b.box(.215, .09, .02, i % 2 ? WHITE : D, x, .98, 1.32, { r: .008 }); } for (const x of [-1.4, 1.4]) b.bar([x, 1.16, .96], [x, 1.06, 1.3], .012, '#26302f');
  });
  b.at(1.95, .07, -.75, 0, 1, b => { b.box(1.35, .92, 1.4, '#c56a4a', 0, 0, 0, { r: .015 }); b.box(1.42, .07, 1.5, WHITE, 0, .92, 0, { r: .015 }); b.box(1.05, .56, .04, '#ffc27a', 0, .2, .7, { m: 'win', r: 0 }); for (let i = 0; i < 4; i++) for (let k = 0; k < 9; k++) b.box(.055, .1, .05, [WHITE, D, '#c98f3e', '#8b3f4a'][(i + k) % 4], -.44 + k * .11, .22 + i * .135, .71); b.box(1.2, .07, .3, WOOD, 0, .14, .82); b.cyl(.2, .3, '#26302f', .25, 1, -.2, { n: 22 }); });
  tree(b, 2.55, .62, 1.0); tree(b, -2.55, .15, 1.25); tree(b, -2.25, -1.45, 1.4); tree(b, 1.9, -2.1, 1.4); lampPost(b, -1.95, 1.02, 1.35, .07); lampPost(b, 1.55, 1.02, 1.35, .07); pot(b, -1.7, .2, 1.4, .07, '#b5563b'); pot(b, 1.0, .2, 1.4, .07, '#b5563b');
  for (let i = 0; i < 3; i++) b.at(-1.42 + i * .36, .07, .72, 0, 1, b => { b.box(.27, .03, .24, '#d99a3c', 0, .19, 0, { r: .012 }); b.box(.27, .22, .03, '#d99a3c', 0, .22, -.12, { r: .012 }); for (const x of [-.1, .1]) for (const z of [-.09, .09]) b.cyl(.009, .19, '#26302f', x, 0, z, { n: 6 }); });
  // scooter
  b.at(1.95, .02, 1.5, 1.15, 1.1, b => { for (const z of [-.2, .24]) { b.cyl(.075, .05, '#20201f', .025, .05, z, { rz: PI / 2, n: 20 }); b.cyl(.035, .055, '#cfd6d3', .027, .05, z, { rz: PI / 2, m: 'metal', n: 12 }); } b.box(.13, .16, .3, '#c8402f', 0, .1, -.16, { r: .05, seg: 3, m: 'gloss' }); b.box(.11, .04, .28, '#c8402f', 0, .1, .06, { r: .015, m: 'gloss' }); b.box(.12, .26, .05, '#c8402f', 0, .1, .19, { r: .022, seg: 3, rx: -.2, m: 'gloss' }); b.box(.11, .045, .28, '#26302f', 0, .27, -.14, { r: .02 }); b.bar([0, .3, .17], [0, .43, .13], .012, '#26302f'); b.bar([-.1, .44, .13], [.1, .44, .13], .011, '#26302f'); b.sph(.03, '#fff1cf', 0, .36, .2, { m: 'lamp', n: 10 }); });
  for (let i = 0; i <= 22; i++) { const u = i / 22; b.sph(.022, ['#ffd08a', '#ffb05c'][i % 2], mix(-1.93, 1.57, u), 1.52 - sin(u * PI) * .22, 1.02, { m: 'glow', n: 8 }); } b.tube([...Array(9)].map((_, i) => [mix(-1.93, 1.57, i / 8), 1.54 - sin(i / 8 * PI) * .22, 1.02]), .004, '#26302f', { n: 30, n2: 4 });
  g.add(b.done({ ao: .5 }));
  put(g, mk(b => b.box(2.5, .28, .06, D, 0, 0, 0, { m: 'gloss' })), -.35, 1.2, .16); put(g, sign('CLINIC', 1.3, .22, '#0d6b63', '#fff4dc', { glow: 2.4, f: .8 }), -.2, 1.345, .195);
  put(g, mk(b => { b.box(.17, .055, .03, '#ffe3b0', 0, .057, 0, { m: 'glow', r: .005 }); b.box(.055, .17, .03, '#ffe3b0', 0, 0, 0, { m: 'glow', r: .005 }); }), -1.12, 1.255, .2); put(g, sign('PHARMACY', 1.0, .14, '#fff4dc', '#a34a31', { glow: 1.2 }), 1.95, .9, -.025);
  // token board: the number rolls on when you tap
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 160; const tx = tc.getContext('2d'), tt = new T.CanvasTexture(tc); tt.colorSpace = T.SRGBColorSpace;
  const drawTok = (n, f) => { tx.fillStyle = '#10201f'; tx.fillRect(0, 0, 256, 160); tx.fillStyle = '#ffc56e'; tx.textAlign = 'center'; tx.font = `600 26px ${FONT}`; tx.fillText('Sample token', 128, 36); tx.save(); tx.beginPath(); tx.rect(0, 46, 256, 104); tx.clip(); tx.font = `700 104px ${FONT}`; tx.fillText(n, 128, 138 - f * 110); tx.fillText(n + 1, 128, 248 - f * 110); tx.restore(); tt.needsUpdate = true; };
  let n = 24; drawTok(n, 0); put(g, mk(b => { b.box(.58, .38, .05, '#26302f', 0, 0, 0); b.cyl(.014, .3, '#26302f', 0, -.62, 0); b.cyl(.12, .02, '#26302f', 0, -.62, 0); }), 1.02, .7, .78); put(g, new T.Mesh(new T.PlaneGeometry(.52, .325), new T.MeshBasicMaterial({ map: tt, color: new T.Color(1.5, 1.5, 1.5) })), 1.02, .89, .81); document.fonts?.ready.then(() => drawTok(n, 0));
  const P = (o, x, y, z, r) => { const p = person(o); p.position.set(x, y, z); p.rotation.y = r; g.add(p); return p; };
  P({ coat: 1, steth: 1, s: 1.2 }, -.12, .13, -.28, .5); P({ top: '#7ea172', sit: 1 }, -1.42, .13, .72, 0); P({ saree: '#8b3f4a', bun: 1 }, -1.02, .07, 1.0, .4); const nx = P({ top: '#5a6f9e' }, -.62, .07, .98, 0); P({ top: '#7c9a72', s: 1.1 }, 1.95, .07, .42, .2); const pw = P({ top: '#c8402f', long: 1, low: '#27476b' }, 0, 0, 0, 0);
  const wk = walker(pw, [[-2.3, .0, 1.4], [0, .0, 1.5], [1.3, .0, 1.45], [1.2, 0, 1.75], [0, 0, 1.8], [-2.2, .0, 1.7]], .26);
  let t0 = -9, done = true;
  return { g, top: 3.05, lamp: [-.3, 1.0, .1, '#ffb25c', 9], tap: t => { if (t - t0 > 2.4) { t0 = t; done = false; } }, u(t) {
    wk(t); const k = t - t0; if (!done) { drawTok(n, ease(k / .5)); if (k > .5) { n++; done = true; drawTok(n, 0); } }
    const m = k < 1.1 ? ease(k / 1.1) : k < 1.6 ? 1 : k < 2.4 ? 1 - ease((k - 1.6) / .8) : 0; nx.position.set(mix(-.62, .34, m), .07 + Math.abs(sin(k * 9)) * .02 * (k < 2.4 ? 1 : 0), mix(.98, -.3, m)); nx.rotation.y = k < 2.4 ? PI - .6 : .1;
  } };
}
/* 7. Cancer centre: a treatment hall in a healing garden, early light */
const cancer = realPlace('cancer', R / 24, 19 * R / 24, () => cancerFirst());
function cancerFirst() {
  srand(97); const g = new T.Group(), b = new B(), LV = '#a98fb8', CR = '#fbf3e6', PK = ['#d79aa8', '#f3cdd0'];
  disc(b, '#93ab78'); b.cyl(1.12, .02, '#e9dcc6', 0, 0, 1.25, { n: 64 }); b.box(.7, .02, 1.0, '#e9dcc6', 0, .001, .2, { r: 0 });
  // round pool with the ribbon
  b.cyl(.72, .09, WHITE, 0, .01, 1.25, { n: 64, m: 'gloss' }); b.cyl(.64, .02, '#8fbfc4', 0, .085, 1.25, { n: 64, m: 'gloss', j: 0 }); b.cyl(.2, .12, WHITE, 0, .06, 1.25, { n: 36, m: 'gloss' });
  // hall: glass front, white vault, two wings
  b.box(4.5, .1, 1.7, '#e2d5bf', 0, 0, -1.0, { r: .03 }); b.box(1.9, 1.35, .1, '#cdb9d6', 0, .1, -1.72); for (const s of [-1, 1]) b.box(.12, 1.35, 1.3, CR, s * .98, .1, -1.05, { r: .03 });
  const vault = new T.CylinderGeometry(1.08, 1.08, 1.45, 48, 1, true, -PI / 2, PI); vault.rotateX(-PI / 2); vault.scale(1, .52, 1); b.add(vault, CR, 0, 1.45, -1.02, { m: 'gloss' }); const v2 = vault.clone(); v2.scale(.97, .95, 1); const ix = v2.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } v2.computeVertexNormals(); b.add(v2, '#efe4f0', 0, 1.45, -1.02);
  b.tor(1.06, .045, GOLD, 0, 1.45, -.3, { rx: 0, arc: PI, m: 'metal', n: 60, s: [1, .52, 1] }); b.box(2.16, .06, .08, GOLD, 0, 1.42, -.3, { m: 'metal' }); for (const x of [-.98, -.33, .33, .98]) b.box(.04, 1.33, .05, WHITE, x, .1, -.32); b.box(1.9, 1.3, .015, '#cfe6e4', 0, .1, -.32, { r: 0, m: 'glass' });
  for (let i = 0; i < 9; i++) b.sph(.028, '#ffdca8', -.72 + i * .18, 1.4, -.9, { m: 'lamp', n: 10 });
  for (const s of [-1, 1]) b.at(s * 1.65, .1, -1.0, s * -.16, 1, b => { b.box(1.2, 1.0, 1.15, CR, 0, 0, 0, { r: .05, seg: 3 }); b.box(1.32, .08, 1.3, WHITE, 0, 1.0, 0, { r: .03, m: 'gloss' }); for (let i = 0; i < 4; i++) { b.box(.2, .66, .04, '#4b6c74', -.42 + i * .28, .17, .57, { m: 'win', r: 0 }); b.box(.035, .92, .1, LV, -.56 + i * .28, .04, .6, { r: .01 }); } b.box(.035, .92, .1, LV, .56, .04, .6, { r: .01 }); for (let i = 0; i < 9; i++) b.sph(.09, i % 2 ? '#86ab62' : '#6d9a55', -.5 + i * .125, 1.1, rnd(-.3, .3), { n: 8, m: 'leaf' }); });
  for (const s of [-1, 1]) { tree(b, s * 2.35, .55, 1.35, { c: PK }); tree(b, s * 1.9, 1.75, .8, { c: PK }); tree(b, s * 1.2, -2.3, 1.35, { c: ['#5c8748', '#8dab62'] }); hedge(b, s * .52, .1, s * .52, .5); b.at(s * 1.42, 0, 1.0, s * -.9, 1, b => { b.box(.62, .035, .17, WOOD, 0, .14, 0); for (const x of [-.24, .24]) b.box(.03, .14, .15, WHITE, x, 0, 0); }); lampPost(b, s * .95, .35, .6); }
  for (let i = 0; i < 40; i++) { const a = i / 40 * PI * 2; if (Math.abs(a - PI) > .5) b.sph(.024, ['#b79cc6', '#f3cdd0', '#fff3dd'][i % 3], sin(a) * 1.2, .05, 1.25 + cos(a) * 1.2, { n: 7 }); }
  grassTufts(b, 200, (x, z) => z > .5 && Math.hypot(x, z - 1.25) > 1.25); g.add(b.done({ ao: .5 }));
  put(g, sign('CANCER CENTRE', 1.5, .15, '#6f5a7d', '#fff6e6', { glow: 1.2, f: .62 }), 0, 1.35, -.255);
  // linear accelerator: the arm turns round the couch
  const lin = mk(b => { b.box(.52, 1.0, .3, WHITE, 0, .1, -1.55, { r: .08, seg: 4, m: 'gloss' }); b.box(.22, .09, .95, '#e6ecea', 0, .42, -.92, { r: .03, m: 'gloss' }); b.box(.12, .3, .3, '#dfe6e2', 0, .1, -.62, { r: .03 }); }); g.add(lin); const gan = mk(b => { b.cyl(.3, .16, WHITE, 0, -.08, 0, { rx: PI / 2, m: 'gloss', n: 48 }); b.box(.26, .62, .16, WHITE, 0, .1, .1, { r: .06, seg: 3, m: 'gloss' }); b.box(.28, .2, .5, WHITE, 0, .5, .34, { r: .07, seg: 4, m: 'gloss' }); b.cyl(.09, .1, LV, 0, .42, .46, { m: 'gloss', n: 28 }); b.tor(.3, .02, LV, 0, 0, .09, { rx: 0 }); }); gan.position.set(0, .66, -1.36); gan.scale.setScalar(.92); g.add(gan);
  const beam = new T.Mesh(new T.CylinderGeometry(.03, .07, .3, 20, 1, true), new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.1, 2), transparent: true, opacity: .5, depthWrite: false })); beam.position.set(0, .26, .46); gan.add(beam);
  const rib = ribbon3(LV); rib.scale.setScalar(.62); rib.position.set(0, .16, 1.25); g.add(rib);
  const P = (o, x, z, r) => { const p = person(o); p.position.set(x, 0, z); p.rotation.y = r; g.add(p); return p; }; P({ coat: 1, steth: 1, top: LV, s: 1.25 }, -.92, .85, .8); P({ saree: '#8b5f7a', scarf: '#d9b7c4', s: 1.25 }, -.66, .98, -1.9); P({ sit: 1, top: '#7ea172', s: 1.25 }, 1.42, 1.02, -.9).position.y = -.04; const n = P({ coat: 1, long: 1, s: 1.25 }, 0, 0, 0), wk = walker(n, [[1.2, 0, 2.2], [0, 0, 2.55], [-1.2, 0, 2.2], [0, 0, 2.4]], .2);
  const petal = new T.InstancedMesh(new T.CircleGeometry(.032, 6), new T.MeshStandardMaterial({ color: '#f0b9c4', side: 2 }), 60), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), pp = [...Array(60)].map(() => [rnd(-2.6, 2.6), rnd(0, 1), rnd(-.4, 2.4), rnd(0, 6)]); petal.frustumCulled = false; g.add(petal); let t0 = -9, ang = 0;
  return { g, top: 2.35, lamp: [0, 1.2, -.7, '#ffcf96', 5], tap: t => { t0 = t; }, u(t, dt) {
    wk(t); const k = t - t0, on = k < 2.6 ? ease(k / .5) * ease((2.6 - k) / .7) : 0; ang += dt * (.22 + on * 2.2); gan.rotation.z = sin(ang) * 1.9; beam.material.opacity = .25 + on * .6; rib.rotation.y = sin(t * .5) * .5;
    pp.forEach(([x, y, z, a], i) => { const f = (y - t * (.05 + on * .05) + 9) % 1, h = f * 1.7; const s = i < 26 + on * 34 && Math.hypot(x, z) < 2.8 ? 1 : .001; m4.compose(new T.Vector3(x + sin(t + a) * .15, h + .03, z + cos(t * .8 + a) * .1), q.setFromEuler(e.set(t + a, a, t * 1.3)), new T.Vector3(s, s, s)); petal.setMatrixAt(i, m4); }); petal.instanceMatrix.needsUpdate = true;
  } };
}
// The awareness ribbon as a sculpture, about 1.7 tall.
export function ribbon3(c = '#a98fb8') { // solid, softly rounded, gold edged
  const pts = [[-.46, 0, .12], [-.2, .42, .09], [.12, .86, .05], [.33, 1.24, 0], [.24, 1.6, -.03], [0, 1.72, -.03], [-.24, 1.6, -.03], [-.33, 1.24, -.04], [-.12, .86, -.09], [.2, .42, -.12], [.46, 0, -.13]].map(p => new T.Vector3(...p)), cv = new T.CatmullRomCurve3(pts), n = 120, m = 18, pos = [], idx = [], v = new T.Vector3(), t = new T.Vector3(), q = new T.Group(), L = [], Rr = [];
  for (let i = 0; i <= n; i++) { cv.getPointAt(i / n, v); cv.getTangentAt(i / n, t); const l = Math.hypot(t.x, t.y) || 1, nx = -t.y / l, ny = t.x / l; L.push([v.x + nx * .125, v.y + ny * .125, v.z]); Rr.push([v.x - nx * .125, v.y - ny * .125, v.z]); for (let k = 0; k < m; k++) { const a = k / m * PI * 2, w = cos(a) * .125, d = sin(a) * .045; pos.push(v.x + nx * w, v.y + ny * w, v.z + d); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const a = i * m + k, b = i * m + (k + 1) % m; idx.push(a, b, a + m, b, b + m, a + m); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const M2 = new T.Mesh(g, new T.MeshPhysicalMaterial({ color: c, roughness: .35, clearcoat: .7, side: 2 })); M2.castShadow = true; q.add(M2, mk(b => { b.tube(L.filter((_, i) => i % 6 === 0), .014, GOLD, { m: 'metal', n: 90, n2: 6 }); b.tube(Rr.filter((_, i) => i % 6 === 0), .014, GOLD, { m: 'metal', n: 90, n2: 6 }); })); return q;
}
export const WORLDS = { student, intern, resident, consultant, mo, clinic, cancer };
