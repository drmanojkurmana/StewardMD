/* Otós ear: what grows, lies or runs in the ear canal and on the drum. Bony lumps, blisters and discharge are the canal's own
   skin raised and recoloured (canalSkin), so they have no edge; wax and fungus are sheets that fill the canal (sheet); the
   rest are rough little masses (blob). Used by earView in otos-3d.mjs; localStorage smd_otos_ear = "0" brings the older lumps back.
   Lengths in mm; the drum is at z = 0, the opening at z = 25; a = 0 is 3 o'clock, a = PI / 2 is 12 o'clock. */
import * as THREE from './vendor/three/three.module.min.js';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rng = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }, lin = (h) => new THREE.Color(h).toArray(), blend = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), gap = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const on = () => { try { return localStorage.getItem('smd_otos_ear') !== '0'; } catch (e) { return true; } };

/* ---------- noise ---------- */
const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function vn(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), c = (a, b, d) => hash(i + a, j + b, k + d); return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v), lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w); }
const fbm = (x, y, z) => 0.54 * vn(x, y, z) + 0.29 * vn(x * 2.1 + 7, y * 2.1, z * 2.1) + 0.17 * vn(x * 4.3, y * 4.3 + 3, z * 4.3);
// Rounded lobes with clefts between them: distance to the nearest of scattered points. 1 on a crown, 0 in a cleft.
function lobes(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const X = i + p, Y = j + q, Z = k + r, d = (X + hash(X, Y, Z) - x) ** 2 + (Y + hash(X + 31, Y, Z) - y) ** 2 + (Z + hash(X, Y + 57, Z) - z) ** 2; if (d < a) { b = a; a = d; } else if (d < b) b = d; } return clamp((Math.sqrt(b) - Math.sqrt(a)) * 1.7, 0, 1); }
// Soft round bumps that run into one another, 0 to 1.
function bumps(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let s = 0; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) { const X = i + p, Y = j + q, Z = k + r, d = (X + hash(X, Y, Z) - x) ** 2 + (Y + hash(X + 31, Y, Z) - y) ** 2 + (Z + hash(X, Y + 57, Z) - z) ** 2; s += Math.exp(-7 * d); } return clamp(s, 0, 1.25) / 1.25; }

/* ---------- a material whose colour can be painted over, vertex by vertex: attribute tint = colour and how much of it ---------- */
export function painted(mat) {
  mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tint; varying vec4 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTint;').replace('#include <color_fragment>', '#include <color_fragment>\n{ float t = clamp(vTint.a, 0.0, 1.0), g = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb * (0.72 + 0.9 * g), t); }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.30, 0.8 * clamp(vTint.a, 0.0, 1.0));'); };
  mat.customProgramCacheKey = () => 'otos-canal'; return mat;
}

/* ---------- the skin of the canal ---------- */
// Returns (z, a) -> [how far the skin stands in, colour r, g, b, how much of that colour], or null when the canal is plain.
export function canalSkin(d) {
  const kind = d.canal, m = d.mass, k = m && m.kind, hurt = d.vessels > 0.6, none = [0, 0, 0, 0, 0];
  if (k === 'exostosis') {                    // broad, smooth mounds of bone under thin pale skin, close to the drum
    const bone = lin('#f0dccb'), M = [[9.1, 4.9, 2.55, 0.62, 2.7], [2.7, 6.0, 2.3, 0.56, 2.9], [6.1, 7.4, 1.75, 0.50, 2.5]].map(([c, z, h, w, l]) => ({ a: Math.PI / 2 - c / 12 * TAU, z, h, w, l }));
    return (z, a) => { let h = 0; for (const q of M) { const e = (gap(a, q.a) / q.w) ** 2 + ((z - q.z) / q.l) ** 2; h = Math.max(h, 0) + q.h * Math.exp(-Math.pow(e, 1.25)) * (1 - 0.25 * clamp(h / 3, 0, 1)); } h *= 1 + 0.07 * (fbm(z * 0.5, a * 1.5, 3) - 0.5); return [h, ...bone, 0.62 * smooth(0.25, 1.7, h)]; };
  }
  if (k === 'vesicles') {                     // crops of small tense blisters on red skin
    const Q = rng(6), fluid = lin('#eebf96'), dark = lin('#9c3a30'), red = lin('#c2382f'), B = []; for (const [a0, z0, n, sp] of [[-1.15, 6.4, 13, 1.6], [-2.05, 9.4, 11, 1.4], [-0.35, 9.8, 7, 1.1], [-1.5, 12.8, 9, 1.7]]) for (let i = 0, t = 0; i < n && t < 200; t++) { const b = { a: a0 + (Q() - 0.5) * sp * 0.62, z: z0 + (Q() - 0.5) * sp * 1.9, r: 0.20 + Q() * 0.22, dark: Q() < 0.2 }; if (B.every((c) => Math.hypot(gap(b.a, c.a) * 3.1, b.z - c.z) > (b.r + c.r) * 0.93)) { B.push(b); i++; } }
    return (z, a) => { let best = none, halo = 0; for (const b of B) { const q = Math.hypot(gap(a, b.a) * 3.1, z - b.z) / b.r; if (q < 1) { const h = b.r * 0.62 * Math.pow(1 - q * q, 0.7); best = [h, ...blend(b.dark ? dark : fluid, red, 0.30 + 0.60 * smooth(0.45, 1, q)), 0.85]; } else halo = Math.max(halo, 1 - smooth(1, 2.6, q)); } return best[0] ? best : [0.05 * halo, ...red, 0.55 * halo]; };
  }
  if (kind === 'debris' || kind === 'swollen') {      // discharge lying along the floor, thicker in the hollows
    const pus = lin(kind === 'swollen' ? '#dfcf9d' : hurt ? '#c9a868' : '#d6bd92'), wetc = lin(kind === 'swollen' ? '#b9a468' : '#a97f4c'), z0 = kind === 'swollen' ? 3 : 0.4, z1 = kind === 'swollen' ? 12.5 : 6.2;
    return (z, a) => { const f = 1 - smooth(0.55, 1.45, Math.abs(gap(a, -Math.PI / 2 + 0.12 * Math.sin(z)))), l = smooth(z0 - 0.6, z0 + 1.4, z) * (1 - smooth(z1 - 3.2, z1, z)), n = fbm(z * 0.62 + 4, Math.cos(a) * 2.6, Math.sin(a) * 2.6), t = f * l * 1.35 + (n - 0.5) * 1.9 - 0.62; if (t < 0) return none; const w = smooth(0, 0.12, t), c = fbm(z * 1.9, Math.cos(a) * 7, Math.sin(a) * 7); return [w * (0.10 + 0.42 * smooth(0, 0.7, t) + 0.30 * (c - 0.4)), ...blend(wetc, pus, smooth(0.3, 0.62, c)), 0.95 * w]; };
  }
  return null;
}

/* ---------- sheets that fill the canal ---------- */
// A disc across the canal at depth z0 with a rough face; hole(x, y) below 0 leaves it out. R: radius of the canal there.
function sheet(R, z0, height, colour, hole, mat, NR = 84, NA = 190) {
  const P = [], C = [], I = [], keep = []; for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) { const r = i / NR * R * 1.05, a = j / NA * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r, h = height(x, y, r / R); P.push(x, y, z0 + h); C.push(...colour(x, y, h), 1); keep.push(!hole || hole(x, y) >= 0); }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; if (keep[a] && keep[b] && keep[b + 1]) I.push(a, b, b + 1); if (keep[a] && keep[b + 1] && keep[a + 1]) I.push(a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}
export function wax(R) {
  const lo = lin('#2c1204'), mid = lin('#7a4212'), hi = lin('#c98a3a'), H = (x, y, q) => { const u = x + 0.8 * fbm(x * 0.6, y * 0.6, 1), w = y + 0.8 * fbm(x * 0.6 + 9, y * 0.6, 2); return 2.1 * bumps(u * 0.36 + 5, w * 0.36, 1.3) + 0.75 * bumps(u * 0.95, w * 0.95 + 9, 2.7) + 0.55 * fbm(x * 1.7, y * 1.7, 8) + 0.14 * vn(x * 6, y * 6, 3) - 0.6 * q * q; };
  const g = new THREE.Group(), body = sheet(R, 5.2, H, (x, y, h) => { const n = fbm(x * 0.9 + 2, y * 0.9, 5), c = blend(lo, mid, smooth(0.5, 2.0, h)); return blend(c, hi, 0.62 * smooth(0.46, 0.70, n) * smooth(1.0, 2.2, h)); }, null, painted(new THREE.MeshPhysicalMaterial({ color: 0x777777, roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.45, side: THREE.DoubleSide }))); g.add(body);
  const crumb = (x, y, z, r, s) => { const b = blob(r, 0.55, 1.5, s, '#4a240a', '#b87a34', 0.5); b.position.set(x, y, z); b.scale.set(1.25, 0.8, 1); g.add(b); }; crumb(-3.6, -2.4, 8.6, 0.75, 3); crumb(-2.1, -3.7, 9.6, 0.5, 5); crumb(3.4, -2.9, 8.2, 0.6, 7); crumb(1.4, -4.1, 10.6, 0.38, 9); return g;
}
export function fungus(R, black) {           // wet blotting paper over the drum, with its threads and spore heads
  const lo = lin(black ? '#6f695b' : '#b3a683'), hi = lin(black ? '#cfc9b6' : '#f3eedd'), soot = lin('#211e1c'), dirty = (x, y) => black ? smooth(0.50, 0.66, fbm(x * 0.55 + 11, y * 0.55 + 3, 4)) : 0, H = (x, y, q) => 1.15 * fbm(x * 0.55, y * 0.55, 2) + 0.85 * bumps(x * 0.75 + 3, y * 0.75, 6.1) + 0.34 * vn(x * 5, y * 5, 1) + 0.16 * vn(x * 11, y * 11, 5) + 1.7 * smooth(0.62, 1.03, q) * (0.6 + 0.4 * smooth(2, -3, y));
  const hole = (x, y) => (Math.hypot((x - 0.9) / 1.5, (y - 1.9) / 1.15) - 1) + 0.9 * (fbm(x * 0.9, y * 0.9 + 6, 3) - 0.5), g = new THREE.Group();
  g.add(sheet(R, 0.5, H, (x, y, h) => blend(blend(lo, hi, smooth(0.8, 1.9, h)), soot, 0.82 * dirty(x, y)), hole, painted(new THREE.MeshPhysicalMaterial({ color: 0x8a8a8a, roughness: 0.75, clearcoat: 0.25, side: THREE.DoubleSide }))));
  const Q = rng(21), L = [], heads = [], N = black ? 620 : 520; for (let i = 0; i < N; i++) { const a = Q() * TAU, r = Math.sqrt(Q()) * R * 0.98, x = Math.cos(a) * r, y = Math.sin(a) * r; if (hole(x, y) < 0.05 || (black && Q() > 0.25 + dirty(x, y))) continue; const z = 0.5 + H(x, y, r / R), l = 0.3 + Q() * 0.55, dx = (Q() - 0.5) * 0.5 - x * 0.04, dy = (Q() - 0.5) * 0.5 - y * 0.04; L.push(x, y, z - 0.05, x + dx * 0.4, y + dy * 0.4, z + l * 0.6, x + dx * 0.4, y + dy * 0.4, z + l * 0.6, x + dx, y + dy, z + l); heads.push([x + dx, y + dy, z + l, 0.035 + Q() * 0.045]); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: black ? 0xb9b3a4 : 0xfbf7ea, transparent: true, opacity: black ? 0.55 : 0.75 })));
  if (black) { const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.9 }), heads.length), M = new THREE.Matrix4(); heads.forEach(([x, y, z, r], i) => im.setMatrixAt(i, M.makeScale(r, r, r).setPosition(x, y, z))); g.add(im); }
  return g;
}

/* ---------- rough little masses ---------- */
export function blob(r, rough, freq, seed, dark, pale, gloss = 0.9, detail = 24) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, T = [], a = lin(dark), b = lin(pale), seen = new Map(), I = [], P = []; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 4096)).join(); if (!seen.has(k)) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = bumps(x * freq + seed, y * freq, z * freq), n = fbm(x * 1.3 + seed, y * 1.3, z * 1.3), d = r * (1 + rough * (0.55 * (l - 0.6) + 0.9 * (n - 0.5))); seen.set(k, P.length / 3); P.push(x * d, y * d, z * d); T.push(...blend(a, b, clamp(l * 0.8 + (n - 0.5) * 0.8, 0, 1)), 1); } I.push(seen.get(k)); }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('tint', new THREE.Float32BufferAttribute(T, 4)); q.setIndex(I); q.computeVertexNormals(); g.dispose();
  return new THREE.Mesh(q, painted(new THREE.MeshPhysicalMaterial({ color: 0x909090, roughness: 0.4, clearcoat: gloss, clearcoatRoughness: 0.2 })));
}
export function bead(r) { const t = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 40 }, (_, i) => { const a = lerp(-1.36, 1.36, clamp(i / 36, 0, 1)); return i < 37 ? new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)) : new THREE.Vector2(r * 0.19, r * (0.9 - (i - 36) * 0.62)); }), 56), new THREE.MeshPhysicalMaterial({ color: '#2f7fb8', roughness: 0.14, clearcoat: 1, side: THREE.DoubleSide })); t.rotation.set(1.0, 0.0, -0.45); return t; }

/* ---------- on the drum: how it is raised and painted there ---------- */
const BULLA = [{ x: null, y: null, r: 0.37, h: 1.9, c: ['#f0c39c', '#d98a6c', '#b2402f'] }, { x: 0.42, y: 0.26, r: 0.21, h: 1.15, c: ['#c4525a', '#9b2430', '#7c1a22'] }];
const place = (m) => { const a = m.clockR / 12 * TAU; return [Math.sin(a) * m.r, Math.cos(a) * m.r]; };
const sacs = (m) => { const [x, y] = place(m); return BULLA.map((b) => (b.x == null ? { ...b, x, y } : b)); };
export function raise(d) {                   // extra height of the drum at (x, y), in mm
  const m = d.mass; if (!m) return null; const [mx, my] = place(m);
  if (m.kind === 'bulla') { const B = sacs(m); return (x, y) => { let h = 0; for (const b of B) { const q = Math.hypot(x - b.x, (y - b.y) * 1.08) / b.r; if (q < 1) h = Math.max(h, b.h * Math.pow(1 - q * q * q, 0.8)); } return h; }; }
  if (m.kind === 'vascular') return (x, y) => 0.28 * Math.exp(-(((x - mx) ** 2 + (y - my) ** 2) / (0.62 * m.size * m.size)));
  return null;
}
export function paintMass(g, S, d) {         // over the painted drum (paintDrum), in the same square
  const m = d.mass; if (!m) return; const c = S / 2, R = S * 0.49, put = (x, y) => [c + x * R, c - y * R], [mx, my] = place(m);
  if (m.kind === 'bulla') for (const b of sacs(m)) { const [x, y] = put(b.x, b.y), r = b.r * R * 1.02, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, b.c[0]); q.addColorStop(0.6, b.c[1]); q.addColorStop(0.94, b.c[2]); q.addColorStop(1, b.c[2] + '00'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    const N = rng(4); g.strokeStyle = 'rgba(150,24,24,.34)'; g.lineCap = 'round'; for (let i = 0; i < 16; i++) { let a = N() * TAU, X = x + Math.cos(a) * r * 0.95, Y = y + Math.sin(a) * r * 0.95; a += Math.PI; g.lineWidth = S * (0.0015 + N() * 0.002); g.beginPath(); g.moveTo(X, Y); for (let k = 0; k < 6; k++) { a += (N() - 0.5) * 0.9; X += Math.cos(a) * r * 0.11; Y += Math.sin(a) * r * 0.11; g.lineTo(X, Y); } g.stroke(); } }
  if (m.kind === 'vascular') { const [x, y] = put(mx, my), r = m.size * R, N = rng(31); g.save(); g.beginPath(); g.arc(c, c, R * 0.955, 0, TAU); g.clip(); g.filter = `blur(${S * 0.017}px)`;   // a red mass seen through the drum, its edge fading into it
    g.fillStyle = 'rgba(178,34,42,.86)'; g.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, k = r * (0.86 + 0.10 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5)); i ? g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k) : g.moveTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } g.fill();
    for (let i = 0; i < 60; i++) { const a = N() * TAU, k = Math.sqrt(N()) * r * 0.8, q = r * (0.05 + N() * 0.14); g.fillStyle = N() < 0.5 ? 'rgba(120,10,20,.34)' : 'rgba(226,88,84,.30)'; g.beginPath(); g.arc(x + Math.cos(a) * k, y + Math.sin(a) * k, q, 0, TAU); g.fill(); } g.filter = 'none'; g.restore();
    const lp = put(Math.sin(1 / 12 * TAU) * 0.64, Math.cos(1 / 12 * TAU) * 0.64), um = put(-0.02, -0.04); g.lineCap = 'round'; g.strokeStyle = 'rgba(246,230,206,.62)'; g.lineWidth = S * 0.03; g.beginPath(); g.moveTo(...lp); g.lineTo(...um); g.stroke(); }   // the handle of the malleus lies in front of it
}
