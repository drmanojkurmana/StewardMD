// The opening: a real two-part capsule. A clear glass half holds the place, a glossy amber half slides over it and carries the StewardMD mark as its imprint.
import { T, canv, ease, clamp, sin, cos, PI } from './kit.js';
import { MARK } from './logo.js';
export const TILT = .23; // how far the capsule leans; the gold dust inside uses it too
const R = 1.24, END = 1.56, SEAM = -.86, OUT = 1.3; // glass radius, where the round ends begin, the join, amber radius (it slides over the glass)
const dome = (r, y, s, n = 26) => [...Array(n + 1)].map((_, i) => { const a = i / n * PI / 2; return [Math.max(.0001, r * cos(a)), y + s * r * sin(a)]; });
const lathe = p => new T.LatheGeometry(p.map(a => new T.Vector2(...a)), 96);
export function makePill() {
  const g = new T.Group(), axis = new T.Group(), up = new T.Group(), low = new T.Group(); axis.rotation.z = TILT; g.add(axis); axis.add(up, low);
  // glass: clear when you look straight through it, bright where it curves away, with two long window reflections
  const U = { a: { value: 1 } }, glass = side => new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side, vertexShader: 'varying vec3 n, e; varying float y; void main(){ y = position.y; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 n, e; varying float y; uniform float a; float strip(float x, float at, float w){ return smoothstep(w, w * .45, abs(x - at)); }
      void main(){ vec3 N = normalize(n) * (gl_FrontFacing ? 1. : -1.), E = normalize(e); float f = pow(1. - clamp(dot(N, E), 0., 1.), 2.4), x = dot(N.xy, vec2(${cos(TILT).toFixed(4)}, ${sin(TILT).toFixed(4)})), ends = smoothstep(-.3, .1, y) * smoothstep(1.95, 1.45, y);
        float hi = strip(x, -.66, .075) * ends * .8 + strip(x, -.5, .018) * ends * .5 + strip(x, .8, .035) * ends * .4 + smoothstep(.965, .995, dot(N, normalize(vec3(-.42, .72, .55)))) * .9; ${side === T.BackSide ? 'hi = 0.; f *= .55;' : ''}
        gl_FragColor = vec4(mix(vec3(.62, .86, .82), vec3(.95, 1., .98), clamp(f + hi, 0., 1.)), clamp(.05 + f * .8 + hi, 0., .94) * a); }` });
  const shell = lathe([[R, SEAM - .5], [R, END], ...dome(R, END, 1).slice(1)]); for (const [s, o] of [[T.BackSide, 8], [T.FrontSide, 10]]) { const m = new T.Mesh(shell, glass(s)); m.renderOrder = o; up.add(m); }
  // the amber half: rolled lip, the shallow locking ring every hard capsule has, round end
  const amber = new T.MeshPhysicalMaterial({ color: '#e08a1a', roughness: .24, clearcoat: 1, clearcoatRoughness: .08, side: T.DoubleSide, emissive: '#8a3d00', emissiveIntensity: .24 }), G = .03, ring = [];
  for (let i = 0; i <= 10; i++) { const k = i / 10; ring.push([OUT - G * sin(k * PI) ** 2, SEAM - .2 - k * .17]); }
  const body = new T.Mesh(lathe([[OUT - .05, SEAM - .1], [OUT - .05, SEAM + .005], [OUT - .025, SEAM + .03], [OUT, SEAM + .005], [OUT, SEAM - .12], ...ring, [OUT, -END], ...dome(OUT, -END, -1).slice(1)]), amber); low.add(body); // no shadows either way: a thin shell seen from both sides breaks them into patches
  // the imprint: the logo outline, printed round the curve
  const all = [...MARK.M, ...MARK.S, ...MARK.D], h = Math.max(...all.map(p => Math.abs(p[1]))), N = 512, k = N / 2 / h * .97, H = 1.04, map = canv(N, N, c => { c.fillStyle = '#fffaf0'; for (const o of [MARK.M, MARK.S, MARK.D]) { c.beginPath(); o.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](N / 2 + p[0] * k, N / 2 - p[1] * k)); c.closePath(); c.fill(); } });
  // it follows the wall and then the round end, measured along the surface, so the mark is neither stretched nor floating
  const ge = new T.PlaneGeometry(H, H, 40, 40), at = ge.attributes.position, r0 = OUT + .004; for (let i = 0; i < at.count; i++) { const d = Math.max(0, H / 2 - at.getY(i) - (END + SEAM - .43)), y = at.getY(i) + SEAM - .43 - H / 2 + d, e = d / r0, r = r0 * cos(e), f = at.getX(i) / r; at.setXYZ(i, r * sin(f), y - r0 * sin(e), r * cos(f)); }
  const print = new T.Mesh(ge, new T.MeshBasicMaterial({ map, transparent: true, color: '#f6ead6', depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); print.renderOrder = 2; low.add(print);
  return { g, print, u(o, spin) { // o: 0 closed, 1 gone. A twist, a small pop, then the two halves slide apart along their own length
    const turn = ease(clamp(o / .3)), part = ease(clamp((o - .14) / .62)), pop = sin(clamp(o / .22) * PI) * .05; g.visible = o < .985;
    low.rotation.y = spin + turn * PI * .5; up.rotation.y = -turn * .6; up.position.y = pop + part * 7.2; low.position.y = -pop - part * 6.4; up.rotation.z = part * -.18; low.rotation.z = part * -.14; U.a.value = 1 - part * .75; } };
}
