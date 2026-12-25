// The StewardMD mark as a real pill: the M half, the D half, and the S across the middle that turns like a lock.
import { T, WHITE, ease, clamp, sin, cos, PI } from './kit.js';
import { MARK } from './logo.js';
const solid = (pts, d, mat) => { const s = new T.Shape(pts.map(p => new T.Vector2(...p))), g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .035, bevelThickness: .06, bevelOffset: -.035, bevelSegments: 5 }); g.translate(0, 0, -d / 2); const m = new T.Mesh(g, mat); m.castShadow = true; return m; };
export function makePill() {
  const g = new T.Group(), gm = new T.MeshPhysicalMaterial({ color: '#d9f3ec', transparent: true, opacity: .15, roughness: .04, clearcoat: 1, depthWrite: false, side: T.DoubleSide }), white = new T.MeshPhysicalMaterial({ color: '#fffdf6', roughness: .3, clearcoat: 1, clearcoatRoughness: .14 }), gold = new T.MeshPhysicalMaterial({ color: '#f0b04a', metalness: .3, roughness: .3, clearcoat: 1, clearcoatRoughness: .16, emissive: '#a8630c', emissiveIntensity: .22 });
  const half = (pts, sgn) => { // glass cap that fills this half of the mark; its arms run at 45 degrees
    const q = new T.Group(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), R = 1.42, cx = sgn < 0 ? Math.min(...xs) + R : Math.max(...xs) - R, cy = sgn < 0 ? Math.max(...ys) - R : Math.min(...ys) + R, r = 1.2, prof = [[r, -1.75]]; for (let i = 0; i <= 22; i++) prof.push([Math.max(.001, r * cos(i / 22 * PI / 2)), r * sin(i / 22 * PI / 2)]);
    const c = new T.Mesh(new T.LatheGeometry(prof.map(a => new T.Vector2(...a)), 64), gm); c.rotation.z = sgn < 0 ? PI / 4 : PI / 4 + PI; c.position.set(cx, cy, 0); c.renderOrder = 9; q.add(c, solid(pts, .62, white)); g.add(q); return q; };
  const mm = half(MARK.M, -1), dd = half(MARK.D, 1), ss = new T.Group(), sb = solid(MARK.S, .3, gold); sb.position.z = 1.05; sb.scale.setScalar(.955); ss.add(sb); g.add(ss); // the S lies across the front, dead centre
  return { g, u(o, spin) { // o: 0 closed, 1 gone
    const turn = ease(clamp(o / .34)), part = ease(clamp((o - .26) / .74)); g.visible = o < .985; g.rotation.y = spin;
    ss.rotation.z = -turn * PI; ss.rotation.y = part * 2.2; ss.position.set(0, part * part * 7.5, part * 4.5); ss.scale.setScalar(1 + sin(turn * PI) * .1 - part * .5);
    for (const [q, s] of [[mm, -1], [dd, 1]]) { const k = part * 6.2 + sin(turn * PI) * .04; q.position.set(s * k, -s * k, 0); q.rotation.z = part * .5 * s; } gm.opacity = .15 * (1 - part); } };
}
