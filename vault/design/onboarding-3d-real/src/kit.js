// Shared 3D kit: materials, a merging builder, trees, people, signs, live screens.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { T };
export const PI = Math.PI, sin = Math.sin, cos = Math.cos;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
export const back = t => { t = clamp(t); const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
let seed = 7;
export const srand = s => { seed = s; };
export const rnd = (a = 0, b = 1) => { seed = seed * 16807 % 2147483647; return a + (b - a) * seed / 2147483647; };
export const live = {}; // what the open example is doing, read by its 3D object
export const uni = { time: { value: 0 }, night: { value: 0 } };

const perVertexGlow = (m, own = true) => {
  m.onBeforeCompile = s => {
    s.uniforms.uNight = uni.night;
    s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= ' + (own ? 'vColor.rgb * uNight;' : 'uNight * (.7 + .3 * step(.3, vColor.r));'));
  };
  return m;
};
// real wood and stone, worked out from the place of each dot, so there is no picture to load and no seam
const grain = (m, body) => { m.onBeforeCompile = s => {
  s.vertexShader = 'varying vec3 vQ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = position;');
  s.fragmentShader = `varying vec3 vQ; float gR;
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 p){ return vn(p) * .6 + vn(p * 2.6 + 3.1) * .34; }
` + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + body).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gR, .05, 1.);');
}; m.customProgramCacheKey = () => body; return m; };
export const M = {
  plank: grain(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .46, clearcoat: .22, clearcoatRoughness: .35 }), 'vec3 q = vQ; float w = fb(vec3(q.x * .7, q.y * 2., q.z * 2.2)); float r = (q.z + .22 * w + .05 * q.x * q.x + .06 * vn(vec3(q.x * 2., 3., q.z * 6.))) * 13.; float g = fract(r); g = smoothstep(0., .8, g) * (1. - smoothstep(.88, 1., g)); float f = vn(vec3(q.x * 9., q.y * 60., q.z * 120.)), po = smoothstep(.72, .95, vn(vec3(q.x * 14., 7., q.z * 150.))); float far = clamp(1.4 - fwidth(r) * 1.6, 0., 1.); diffuseColor.rgb *= mix(1., mix(.86, 1.08, g), far) * mix(.93, 1.05, f) * (1. - .16 * po) * mix(.9, 1.1, w); gR = (f - .5) * .12 + .1 * po;'),
  wood: grain(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .35, clearcoatRoughness: .3 }), 'vec3 q = vQ * vec3(1., 1.9, 1.); float w = fb(q * 1.1) * 1.5, r = length(vec2(q.y + 6.5 + w * .5, q.z * .55 + w * .35)) * 7.; float g = fract(r); g = smoothstep(0., .75, g) * (1. - smoothstep(.86, 1., g)); float f = vn(vec3(q.x * 5., q.y * 95., q.z * 95.)); diffuseColor.rgb *= mix(.62, 1.2, g) * mix(.80, 1.08, f) * mix(.85, 1.15, w); gR = (f - .5) * .2;'),
  stone: grain(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .34, clearcoat: .25, clearcoatRoughness: .3 }), 'float a = fb(vQ * 1.6), b = fb(vQ * 2.4 + a * 3.), v = pow(1. - abs(b - .47) * 2.4, 14.); diffuseColor.rgb *= mix(.86, 1.06, a); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .37, .31), clamp(v, 0., 1.) * .42); gR = v * .12;'),
  matte: new T.MeshStandardMaterial({ vertexColors: true, roughness: .84 }),
  gloss: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .7, clearcoatRoughness: .22 }),
  metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: .27, metalness: .92 }),
  glass: new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .06, metalness: 0, transparent: true, opacity: .2, depthWrite: false, clearcoat: 1 }),
  win: perVertexGlow(new T.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .35, emissive: '#ffb54d', emissiveIntensity: 1.35 }), false),
  lamp: perVertexGlow(new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, emissive: '#ffffff', emissiveIntensity: 3.2 })),
  glow: new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(1.9, 1.9, 1.9) }),
  leaf: new T.MeshStandardMaterial({ vertexColors: true, roughness: .78, flatShading: true })
};
M.leaf.onBeforeCompile = s => {
  s.uniforms.uTime = uni.time;
  s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
    'vec3 transformed = vec3(position); float sw = max(position.y,0.)*.018; transformed.x += sin(uTime*1.3+position.x*1.7+position.z)*sw; transformed.z += cos(uTime*1.1+position.x)*sw*.7;');
};
export const GOLD = '#d9a55b', IVORY = '#fbf3e4', INK = '#123c39', WOOD = '#a9744a', WHITE = '#fffdf8', TEAL = '#0d6b63', RED = '#c8402f', MOUNT = '#173b3a';

const tmp = new T.Matrix4(), q = new T.Quaternion(), eu = new T.Euler(), C = new T.Color();
export class B {
  constructor() { this.k = {}; this.st = [new T.Matrix4()]; }
  at(x, y, z, ry = 0, s = 1, fn, rx = 0, rz = 0) {
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), Array.isArray(s) ? new T.Vector3(...s) : new T.Vector3(s, s, s));
    this.st.push(this.st[this.st.length - 1].clone().multiply(m)); fn(this); this.st.pop(); return this;
  }
  add(g, c, x = 0, y = 0, z = 0, o = {}) {
    g = g.index ? g.toNonIndexed() : g.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    const s = o.s || 1;
    tmp.compose(new T.Vector3(x, y, z), q.setFromEuler(eu.set(o.rx || 0, o.ry || 0, o.rz || 0)), Array.isArray(s) ? new T.Vector3(...s) : new T.Vector3(s, s, s));
    g.applyMatrix4(tmp).applyMatrix4(this.st[this.st.length - 1]);
    const n = g.attributes.position.count, a = new Float32Array(n * 3), j = 1 + (o.j ?? .05) * (rnd() - .5);
    const c1 = new T.Color(c), c2 = o.c2 && new T.Color(o.c2); let y0 = 0, y1 = 1;
    if (c2) { g.computeBoundingBox(); y0 = g.boundingBox.min.y; y1 = g.boundingBox.max.y; }
    for (let i = 0; i < n; i++) {
      C.copy(c1); if (c2) C.lerp(c2, (g.attributes.position.getY(i) - y0) / (y1 - y0 || 1));
      a[i * 3] = C.r * j; a[i * 3 + 1] = C.g * j; a[i * 3 + 2] = C.b * j;
    }
    g.setAttribute('color', new T.BufferAttribute(a, 3)); g.morphAttributes = {};
    (this.k[o.m || 'matte'] ||= []).push(g); return this;
  }
  // y is the BOTTOM of boxes and cylinders, the centre of spheres and rings.
  box(w, h, d, c, x = 0, y = 0, z = 0, o = {}) {
    const mn = Math.min(w, h, d), r = o.r ?? Math.min(.035, mn * .28);
    return this.add(r > .004 ? new RoundedBoxGeometry(w, h, d, o.seg || (r > .05 ? 4 : 1), Math.min(r, mn * .49)) : new T.BoxGeometry(w, h, d), c, x, y + h / 2, z, o);
  }
  cyl(r, h, c, x = 0, y = 0, z = 0, o = {}) { return this.add(new T.CylinderGeometry(o.r2 ?? r, r, h, o.n || 28, 1, !!o.open), c, x, y + h / 2, z, o); }
  sph(r, c, x = 0, y = 0, z = 0, o = {}) { return this.add(new T.SphereGeometry(r, o.n || 28, o.n2 || Math.ceil((o.n || 28) * .7), 0, PI * 2, o.a || 0, o.b || PI), c, x, y, z, o); }
  cap(r, l, c, x = 0, y = 0, z = 0, o = {}) { return this.add(new T.CapsuleGeometry(r, l, 6, o.n || 14), c, x, y, z, o); }
  tor(R, r, c, x = 0, y = 0, z = 0, o = {}) { return this.add(new T.TorusGeometry(R, r, o.n2 || 10, o.n || 56, o.arc || PI * 2), c, x, y, z, { rx: PI / 2, ...o }); }
  lat(p, c, x = 0, y = 0, z = 0, o = {}) { return this.add(new T.LatheGeometry(p.map(a => new T.Vector2(a[0], a[1])), o.n || 40), c, x, y, z, o); }
  tube(p, r, c, o = {}) { return this.add(new T.TubeGeometry(new T.CatmullRomCurve3(p.map(a => new T.Vector3(...a)), !!o.closed), o.n || 48, r, o.n2 || 9, !!o.closed), c, 0, 0, 0, o); }
  bar(a, b, r, c, o = {}) {
    const v = new T.Vector3(...a), w = new T.Vector3(...b), d = w.clone().sub(v), l = d.length();
    const g = new T.CapsuleGeometry(r, l, 4, 10); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
    return this.add(g, c, (v.x + w.x) / 2, (v.y + w.y) / 2, (v.z + w.z) / 2, o);
  }
  ext(shape, d, c, x, y, z, o = {}) {
    const bv = o.bv ?? .01;
    return this.add(new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bv > 0, bevelSize: bv, bevelThickness: bv, bevelSegments: o.bs || 1, curveSegments: o.cs || 10 }), c, x, y, z, o);
  }
  done(opt = {}) {
    const g = new T.Group();
    for (const k in this.k) {
      const mg = mergeGeometries(this.k[k]);
      if (opt.ao && (k === 'matte' || k === 'gloss' || k === 'leaf')) {
        const p = mg.attributes.position, c = mg.attributes.color;
        for (let i = 0; i < p.count; i++) { const f = .74 + .26 * ease(p.getY(i) / opt.ao); c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f); }
      }
      const m = new T.Mesh(mg, (opt.mats && opt.mats[k]) || M[k]);
      m.castShadow = k !== 'glass' && k !== 'glow'; m.receiveShadow = k !== 'glow' && k !== 'glass'; if (k === 'glass') m.renderOrder = 5;
      m.userData.k = k; g.add(m);
    }
    this.k = {}; return g;
  }
}
export const mk = (fn, opt) => { const b = new B(); fn(b); return b.done(opt); };

export function arch(w, h, r = w / 2) { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - r); s.absarc(0, h - r, w / 2, 0, PI, false); s.lineTo(-w / 2, 0); return s; }
export function rr(w, h, r) { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5); return s; }
export function arcade(b, n, W, H, d, c, x, y, z, o = {}) {
  const s = new T.Shape(); s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(W / 2, H); s.lineTo(-W / 2, H); s.lineTo(-W / 2, 0);
  const p = W / n, w = p * (o.f || .66), h = H * (o.hf || .8);
  for (let i = 0; i < n; i++) {
    const cx = -W / 2 + p * (i + .5), hole = new T.Path();
    hole.moveTo(cx - w / 2, .001); hole.lineTo(cx - w / 2, h - w / 2); hole.absarc(cx, h - w / 2, w / 2, PI, 0, true); hole.lineTo(cx + w / 2, .001); hole.lineTo(cx - w / 2, .001); s.holes.push(hole);
  }
  b.ext(s, d, c, x, y, z, { bv: .006, cs: 8, ...o });
}

const leafG = new T.IcosahedronGeometry(1, 1);
export function tree(b, x, z, h = 1, o = {}) {
  const c = o.c || ['#4f7c4a', '#7ba35a'], y = o.y || 0;
  b.at(x, y, z, rnd(0, 6), h, b => {
    b.cyl(.055, .62, '#7a5638', 0, 0, 0, { r2: .035, n: 9 });
    b.bar([0, .45, 0], [.16, .72, .05], .022, '#7a5638'); b.bar([0, .48, 0], [-.15, .74, -.06], .02, '#7a5638');
    const N = (o.n || 30) * 2;
    for (let i = 0; i < N; i++) {
      const u = Math.acos(1 - 1.7 * (i + .5) / N), v = i * 2.4, r = .35 + rnd(-.07, .07);
      const px = sin(u) * cos(v) * r, py = cos(u) * r * .86, pz = sin(u) * sin(v) * r;
      b.add(leafG, c[0], px, .92 + py, pz, { c2: c[1], s: [rnd(.075, .15), rnd(.06, .11), rnd(.075, .15)], ry: rnd(0, 6), rz: rnd(-.4, .4), m: 'leaf', j: .3 });
    }
    b.add(leafG, c[0], 0, .92, 0, { s: .31, m: 'leaf' });
  });
}
export function palm(b, x, z, h = 1.6, o = {}) {
  b.at(x, o.y || 0, z, rnd(0, 6), 1, b => {
    b.tube([[0, 0, 0], [.02, h * .5, .02], [.08, h, .02]], .034, '#8b6a48', { n: 14 });
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * PI * 2, g = new T.PlaneGeometry(.13, .62, 1, 7); g.translate(0, .31, 0); const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const t = p.getY(k) / .62, w = p.getX(k) * sin(PI * clamp(t * .9 + .1)) * 1.2; p.setXYZ(k, w, .16 * sin(t * PI * .8) - .34 * t * t - Math.abs(w) * .5, t * .56); }
      g.computeVertexNormals(); const g2 = g.clone(); g2.scale(-1, 1, 1);
      b.add(g, '#5d8a4c', .08, h, .02, { ry: a, m: 'leaf', j: .25 }); b.add(g2, '#6d9a55', .08, h - .004, .02, { ry: a, m: 'leaf', j: .25 });
    }
  });
}
export function hedge(b, x0, z0, x1, z1, y = 0) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / .13);
  for (let i = 0; i <= n; i++) b.add(leafG, '#4d7a48', mix(x0, x1, i / n), y + .08, mix(z0, z1, i / n), { c2: '#86ab62', s: [.095, .1, .095], ry: i, m: 'leaf', j: .25 });
}
export function pot(b, x, z, s = 1, y = 0, c = WHITE) {
  b.at(x, y, z, rnd(0, 6), s, b => {
    b.cyl(.075, .16, c, 0, 0, 0, { r2: .1, m: 'gloss', n: 18 });
    for (let i = 0; i < 9; i++) { const a = i * 2.4; b.add(leafG, '#3f7347', cos(a) * .06, .26 + (i % 3) * .05, sin(a) * .06, { c2: '#7fae5e', s: [.03, .12, .055], rz: cos(a) * -.6, rx: sin(a) * .6, m: 'leaf', j: .3 }); }
  });
}
export function lampPost(b, x, z, h = 1, y = 0) {
  b.cyl(.045, .05, '#2c3b3a', x, y, z, { n: 14 }); b.cyl(.014, h, '#2c3b3a', x, y, z, { n: 10 }); b.sph(.06, '#ffd79a', x, y + h + .04, z, { m: 'lamp', n: 16 }); b.cyl(.045, .02, '#2c3b3a', x, y + h + .085, z, { n: 14 });
}
export const SKIN = ['#8d5a3b', '#a86f49', '#c08a60', '#74472e', '#b57d54', '#d0a079', '#c9966c'];
// A wooden-toy figure about .5 tall, facing +z.
export function person(o = {}) {
  const b = new B(), sk = o.skin || SKIN[Math.floor(rnd(0, 7))], coat = o.coat, top = o.top || '#6f8fa3', low = o.low || '#33414a', hair = o.hairC || '#241a16', sit = o.sit;
  b.at(0, 0, 0, 0, [.84, 1.08, .84], b => {
    if (o.saree) b.lat([[0, 0], [.088, 0], [.08, .1], [.058, .23], [.068, .3], [.046, .345], [0, .352]], o.saree, 0, 0, 0, { n: 24 }), b.bar([-.055, .33, .03], [.07, .13, .066], .016, o.sareeB || GOLD);
    else {
      if (sit) for (const s of [-1, 1]) { b.bar([s * .032, .15, 0], [s * .032, .15, .12], .026, low); b.bar([s * .032, .13, .13], [s * .032, .02, .13], .019, low); }
      else for (const s of [-1, 1]) b.lat([[0, 0], [.016, .002], [.027, .15], [0, .16]], low, s * .03, 0, 0, { n: 12 });
      if (coat) { b.lat([[0, .085], [.074, .085], [.07, .16], [.062, .24], [.068, .3], [.044, .345], [0, .352]], WHITE, 0, 0, 0, { n: 26, s: [1, 1, .82], j: 0 }); b.box(.022, .21, .016, top, 0, .125, .05, { r: .004 }); }
      else b.lat([[0, .12], [.06, .12], [.057, .2], [.066, .3], [.044, .345], [0, .352]], top, 0, 0, 0, { n: 24, s: [1, 1, .82] });
    }
    const armC = coat ? '#f6f0e3' : (o.saree ? sk : top), arm = (s, p) => { b.bar([s * .068, .312, 0], p[0], .0165, armC); b.bar(p[0], p[1], .014, armC); b.sph(.0145, sk, ...p[1], { n: 10 }); };
    arm(-1, o.la || [[-.092, .22, .005], [-.084, .14, .03]]); arm(1, o.ra || [[.092, .22, .005], [.084, .14, .03]]);
    if (o.steth) { b.tor(.041, .0065, '#17302f', 0, .338, .012, { rx: PI / 2 - .55, n: 28 }); b.bar([.026, .318, .046], [.03, .235, .058], .005, '#17302f'); b.cyl(.012, .01, GOLD, .03, .222, .058, { rx: PI / 2, m: 'metal', n: 12 }); }
    if (o.bag) b.box(.09, .12, .05, o.bag, 0, .2, -.078, { r: .02 }); if (o.book) b.box(.075, .1, .022, o.book, .096, .13, .045, { ry: .5 });
  });
  b.at(0, .118, 0, 0, .78, b => {
    b.cyl(.019, .08, sk, 0, .318, 0, { n: 12 }); b.sph(.06, sk, 0, .43, 0, { n: 24, s: [.88, 1.12, .95] });
    if (o.turban) { b.sph(.071, o.turban, 0, .468, -.006, { n: 22, s: [1, .78, 1] }); b.tor(.05, .018, o.turban, 0, .455, 0, { n: 24 }); }
    else if (o.scarf) { b.sph(.072, o.scarf, 0, .435, -.012, { n: 22, s: [.96, 1.14, 1], b: PI * .62, rx: -.5 }); b.lat([[.03, .32], [.072, .315], [.056, .38], [.04, .4]], o.scarf, 0, 0, 0, { n: 20 }); }
    else { b.sph(.0645, hair, 0, .439, -.006, { n: 22, s: [.94, 1.12, 1], b: PI * .53, rx: -.5 }); if (o.bun) b.sph(.03, hair, 0, .46, -.066, { n: 16 }); if (o.braid) b.bar([0, .42, -.06], [.012, .25, -.066], .014, hair); if (o.long) b.sph(.062, hair, 0, .405, -.02, { n: 18, s: [.95, 1.25, .8] }); }
    if (o.otcap) b.sph(.066, '#4c9a92', 0, .447, -.004, { n: 18, b: PI * .5, s: [1, 1.05, 1] });
  });
  const g = b.done(); g.scale.setScalar(o.s || 1.12); return g;
}
export function walker(g, pts, speed = .25, ph = 0) {
  const c = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1] || 0, p[2])), true, 'catmullrom', .3), L = c.getLength(), v = new T.Vector3();
  return t => { const u = (t * speed / L + ph) % 1; c.getPointAt(u, g.position); c.getTangentAt(u, v); g.rotation.y = Math.atan2(v.x, v.z); const s = t * speed * 26; g.position.y += Math.abs(sin(s)) * .014; g.rotation.z = sin(s) * .045; };
}
export const canv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
export const FONT = '"Atkinson Hyperlegible Next",-apple-system,Arial,sans-serif';
export function sign(text, w, h, bg, fg, o = {}) {
  const k = 512 / w, t = canv(512, Math.round(h * k), (c, W, H) => {
    c.fillStyle = bg; c.fillRect(0, 0, W, H); if (o.line) { c.strokeStyle = o.line; c.lineWidth = 6; c.strokeRect(10, 10, W - 20, H - 20); }
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let s = H * (o.f || .56); c.font = `700 ${s}px ${FONT}`; const m = c.measureText(text).width; if (m > W * .88) c.font = `700 ${s * W * .88 / m}px ${FONT}`; c.fillText(text, W / 2, H * .53);
  });
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: .6, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0 }));
  m.userData.sign = o.glow ?? 1; return m;
}
export const decal = (tex, w, h, o = {}) => new T.Mesh(new T.PlaneGeometry(w, h), new (o.lit ? T.MeshStandardMaterial : T.MeshBasicMaterial)({ map: tex, transparent: !!o.tr, ...(o.lit ? { roughness: o.ro || .7 } : {}), side: o.side || T.FrontSide }));

// Live monitor: shape only, never a number, so nobody can read it as a patient's value.
// ten minutes of a practice CTG at minute t: heart rate and strength of contraction (0 to 1). Every dip is lowest 45 seconds after the contraction peak
export const ctgAt = t => { let v = 150 + sin(t * 19) * 1.2 + sin(t * 7.3) * .8, u = 0; for (const c of [2, 5, 8]) { u += Math.exp(-(((t - c) / .42) ** 2)); v -= 28 * Math.exp(-(((t - c - .75) / .5) ** 2)); } return [v, Math.min(1, u)]; };
export const ecg = x => { x = ((x % 1) + 1) % 1; const g = (m, s, a) => a * Math.exp(-((x - m) ** 2) / (2 * s * s)); return g(.18, .025, .12) - g(.285, .008, .14) + g(.31, .011, 1) - g(.34, .01, .26) + g(.54, .042, .24); };
const scr = document.createElement('canvas'); scr.width = 256; scr.height = 160; const sx = scr.getContext('2d');
export const screenTex = new T.CanvasTexture(scr); screenTex.colorSpace = T.SRGBColorSpace;
let last = -1;
export function tickScreen(t) {
  if (t - last < .07) return; last = t; sx.fillStyle = '#071f24'; sx.fillRect(0, 0, 256, 160); sx.fillStyle = '#d9ece6'; sx.font = `600 19px ${FONT}`; sx.fillText('Sample', 12, 21); sx.lineWidth = 4; sx.lineJoin = 'round';
  [['#79f2b5', 62, x => -ecg(x) * 34], ['#7fd6ff', 96, x => -(Math.max(0, sin(x * 6.28)) ** 2) * 18 - (Math.max(0, sin(x * 6.28 - 1.2)) ** 4) * 8], ['#ffc37a', 138, x => -sin(x * 3.1) * 11]].forEach(([c, y, f]) => {
    sx.strokeStyle = c; sx.beginPath(); const head = (t * 90) % 256;
    for (let x = 0; x < 256; x += 2) { if (x > head && x < head + 14) { sx.moveTo(x, y); continue; } sx.lineTo(x, y + f((x < head ? x : x - 256) / 86 + Math.floor(t * 90 / 256) * 256 / 86)); } sx.stroke();
  }); screenTex.needsUpdate = true;
}
export const screen = (w, h) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: screenTex, color: new T.Color(1.35, 1.35, 1.35) }));
export function put(g, m, x, y, z, ry = 0, rx = 0) { m.position.set(x, y, z); m.rotation.set(rx, ry, 0); g.add(m); return m; }
// Hospital bed, head at -z, about 1 long.
export function bed(b, c = '#5f9c95', o = {}) {
  for (const x of [-.2, .2]) for (const z of [-.4, .4]) { b.cyl(.012, .16, '#b9c3c1', x, .03, z, { m: 'metal', n: 8 }); b.sph(.03, '#2c3b3a', x, .03, z, { n: 12 }); }
  b.box(.48, .05, 1, '#e9e4d8', 0, .17, 0, { r: .02 }); b.box(.46, .085, .97, WHITE, 0, .215, 0, { r: .035, seg: 3 });
  b.box(.5, .28, .035, '#f3ecde', 0, .17, -.51, { r: .015 }); b.box(.5, .19, .035, '#f3ecde', 0, .17, .51, { r: .015 }); b.box(.34, .05, .008, c, 0, .24, .53, { r: .002 });
  b.box(.34, .07, .19, '#ffffff', 0, .29, -.36, { r: .033, seg: 3, rx: .18 });
  if (o.pt) { b.sph(.062, o.pt, 0, .385, -.35, { n: 18 }); b.sph(.066, '#1d1613', 0, .39, -.362, { n: 16, b: PI * .5, rx: -.9 }); b.cap(.105, .5, c, 0, .32, .1, { rx: PI / 2, s: [1.45, 1, .72] }); b.box(.44, .03, .16, WHITE, 0, .345, -.2, { r: .014 }); }
  else b.box(.47, .035, .6, c, 0, .285, .16, { r: .016 });
  for (const s of [-1, 1]) { b.bar([s * .245, .36, -.18], [s * .245, .36, .18], .009, '#cfd6d3', { m: 'metal' }); b.bar([s * .245, .22, -.18], [s * .245, .36, -.18], .008, '#cfd6d3', { m: 'metal' }); b.bar([s * .245, .22, .18], [s * .245, .36, .18], .008, '#cfd6d3', { m: 'metal' }); }
}
export function drip(b, x, z, h = .95) { b.cyl(.09, .02, '#cfd6d3', x, 0, z, { m: 'metal', n: 16 }); b.cyl(.009, h, '#cfd6d3', x, 0, z, { m: 'metal', n: 8 }); b.bar([x - .07, h, z], [x + .07, h, z], .007, '#cfd6d3', { m: 'metal' }); b.box(.075, .13, .03, '#e8f4ee', x - .06, h - .16, z, { r: .014, m: 'gloss' }); }
export function ambulance() {
  const b = new B();
  b.box(.52, .38, .78, WHITE, 0, .1, -.12, { r: .05, seg: 3, m: 'gloss' }); b.box(.5, .27, .36, WHITE, 0, .1, .38, { r: .06, seg: 3, m: 'gloss' });
  b.box(.44, .13, .03, '#24434a', 0, .29, .425, { rx: -.55, m: 'gloss' }); b.box(.53, .065, 1.02, '#c8402f', 0, .2, .02, { r: .01, m: 'gloss' });
  for (const s of [-1, 1]) { b.box(.01, .12, .2, '#24434a', s * .254, .31, .28, { r: .003, m: 'gloss' }); b.box(.012, .15, .05, '#2f8f5b', s * .262, .295, -.14, { r: .003 }); b.box(.012, .05, .15, '#2f8f5b', s * .262, .345, -.14, { r: .003 }); for (const z of [-.32, .34]) { b.cyl(.09, .07, '#20201f', s * .235, .055, z, { rz: PI / 2, n: 20 }); b.cyl(.045, .075, '#c9cfcc', s * .237, .052, z, { rz: PI / 2, m: 'metal', n: 14 }); } b.sph(.028, '#fff1cf', s * .16, .2, .56, { m: 'lamp', n: 10 }); }
  b.box(.4, .03, .1, '#e7dfd0', 0, .48, .1); const g = b.done();
  const mk1 = c => new T.Mesh(new T.BoxGeometry(.13, .05, .07), new T.MeshBasicMaterial({ color: c })); const l = mk1('#ff3b2a'), r = mk1('#3f7dff'); l.position.set(-.1, .53, .1); r.position.set(.1, .53, .1); g.add(l, r);
  g.userData.blink = t => { const k = sin(t * 7) > 0; l.material.color.setRGB(k ? 4 : .35, .12, .08); r.material.color.setRGB(.08, .16, k ? .35 : 4); };
  return g;
}

// Round-room wall: angles from the back centre, facing the middle. at(b, a, r, y, fn) stands things against it.
export function cwall(b, r, half, h, y, th, c, o = {}) { const s = new T.Shape(), a0 = PI / 2 - half, a1 = PI / 2 + half; s.absarc(0, 0, r + th, a0, a1, false); s.absarc(0, 0, r, a1, a0, true); const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 48 }); g.rotateX(-PI / 2); b.add(g, c, 0, y, 0, { j: 0, ...o }); }
export const onArc = (b, a, r, y, fn, s = 1) => b.at(sin(a) * r, y, -cos(a) * r, -a, s, fn);
