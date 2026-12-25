/* Otós larynx: the inside of the larynx as a scope sees it. One sculpted surface (otos/scope/larynx-1.glb, made by
   tools/otos-larynx.py from the 3D Builds design "Larynx and vocal cords"), moved by the cord positions of
   otos-models/scope.js. Growths (otos/scope/larynx-growths-1.glb, tools/otos-larynx-growths.py) are melted into the same
   surface before it is cut up, so each one rises from the cord it grows on and moves with it.
   Frame: r to the patient's right, a to the front of the neck, z up towards the scope; mm; the cords' upper surface is z = 0.
   In the file both cords stand open REST mm from the midline at the vocal process (a = -3). */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';

const REST = 5, FRONT = 9.4, BINS = 33, B0 = -12, B1 = 12, FILE = '/otos/scope/larynx-1.glb', GROWTHS = '/otos/scope/larynx-growths-1.glb';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2)); };

/* ---------- the surfaces, each loaded once ---------- */
const files = {}; export const read = (url) => (files[url] = files[url] || new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then((g) => {
  const out = {}; g.scene.updateMatrixWorld(true); g.scene.traverse((m) => { if (!m.isMesh) return;
    const s = m.geometry, n = s.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(s.attributes.position, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3); v.fromBufferAttribute(s.attributes.normal, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); }
    const c = s.attributes.color, bake = new Float32Array(n * 4); for (let i = 0; i < n; i++) { bake[i * 4] = c.getX(i); bake[i * 4 + 1] = c.getY(i); bake[i * 4 + 2] = c.getZ(i); bake[i * 4 + 3] = c.itemSize > 3 ? c.getW(i) : 0; }
    out[m.name || 'larynx'] = { pos, nor, bake, index: s.index.array.slice(), n };
  }); return out;
}).catch((e) => { delete files[url]; throw e; }));
function load() {
  return read(FILE).then((all) => {
    const S = Object.values(all)[0], { pos, n } = S; if (S.edge) return S;
    // Where the free edge of the cord stands in the file, front to back.
    const edge = new Float32Array(BINS).fill(99); for (let i = 0; i < n; i++) { const z = pos[i * 3 + 2]; if (z > 0.4 || z < -1.6) continue; const b = (pos[i * 3 + 1] - B0) / (B1 - B0) * (BINS - 1), k = Math.round(b); if (k >= 0 && k < BINS && Math.abs(b - k) < 0.42) edge[k] = Math.min(edge[k], Math.abs(pos[i * 3])); }
    const A = (k) => B0 + k / (BINS - 1) * (B1 - B0); for (let k = 0; k < BINS; k++) if (A(k) > FRONT - 0.2) edge[k] = 0; else if (edge[k] > 9) edge[k] = k ? Math.min(edge[k - 1], 9) : 0;
    let back = 0; for (let k = 0; k < BINS; k++) if (A(k) < -3) { if (edge[k] < 1.2) edge[k] = 0; else if (!back) back = k; } for (let k = 0; k < back; k++) edge[k] = edge[back];
    S.edge = edge; return S;
  });
}
// How far a growth stands out past the edge of its own cord.
function reach(g, edge) { let q = 0; for (let i = 0; i < g.pos.length; i += 3) { const b = clamp((g.pos[i + 1] - B0) / (B1 - B0) * (BINS - 1), 0, BINS - 1.001), k = Math.floor(b); q = Math.max(q, lerp(edge[k], edge[k + 1], b - k) - g.pos[i]); } return q; }
// The left cord's growth is the right one's mirror image.
function growth(g, left) { if (!left) return g; const pos = g.pos.slice(), nor = g.nor.slice(), index = g.index.slice(); for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nor[i] = -nor[i]; } for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; } return { pos, nor, index, bake: g.bake }; }

/* ---------- one tile of detail: red = vessels, green = mottling, blue = tiny relief ---------- */
export function detailTile() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); let sd = 77; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgb(0,128,128)'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter';
  const wrap = (x, y, r, f) => { for (const i of [-N, 0, N]) for (const j of [-N, 0, N]) if (x + i > -r && x + i < N + r && y + j > -r && y + j < N + r) f(x + i, y + j); };
  const spot = (x, y, r, col, a) => wrap(x, y, r, (X, Y) => { const q = g.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(X - r, Y - r, 2 * r, 2 * r); });
  for (let i = 0; i < 260; i++) spot(R() * N, R() * N, 14 + R() * 60, '0,90,0', 0.16); for (let i = 0; i < 2600; i++) spot(R() * N, R() * N, 3 + R() * 7, '0,0,120', 0.22);
  g.globalCompositeOperation = 'difference'; for (let i = 0; i < 160; i++) spot(R() * N, R() * N, 14 + R() * 50, '0,60,0', 0.2); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  const grow = (x, y, a, len, w) => { if (len < 7 || w < 0.4) return; const p = [[x, y]]; for (let i = 0; i < 7; i++) { a += (R() - 0.5) * 0.6; x += Math.cos(a) * len / 7; y += Math.sin(a) * len / 7; p.push([x, y]); }
    for (const i of [-N, 0, N]) for (const j of [-N, 0, N]) { g.beginPath(); p.forEach((q, k) => (k ? g.lineTo(q[0] + i, q[1] + j) : g.moveTo(q[0] + i, q[1] + j))); g.lineWidth = w * 2.6; g.strokeStyle = 'rgba(60,0,0,.35)'; g.stroke(); g.lineWidth = w; g.strokeStyle = `rgba(${Math.round(120 + 50 * w)},0,0,.8)`; g.stroke(); }
    grow(x, y, a + 0.35 + R() * 0.5, len * 0.74, w * 0.7); if (R() < 0.8) grow(x, y, a - 0.35 - R() * 0.5, len * 0.66, w * 0.62); };
  for (let i = 0; i < 20; i++) grow(R() * N, R() * N, R() * 6.28, 42 + R() * 46, 1.3 + R() * 1.5);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

/* ---------- how the surface moves (vertex shader) ---------- */
const MOVE = /* glsl */`
uniform vec2 uV; uniform float uLean; uniform float uEdge[${BINS}]; uniform float uT, uWaveR, uWaveL, uOed, uSlack, uSuck, uAll, uSide, uBoth, uReach;
attribute vec4 bake;
varying vec3 vRest, vRestN; varying vec4 vBake; varying vec2 vLes;
float restEdge(float a) { float b = clamp((a - ${B0.toFixed(1)}) / ${(B1 - B0).toFixed(1)}, 0.0, 1.0) * ${(BINS - 1).toFixed(1)}; int i = int(min(floor(b), ${(BINS - 2).toFixed(1)})); return mix(uEdge[i], uEdge[i + 1], b - float(i)); }
vec3 move(vec3 p, vec3 n, vec4 bk, out vec2 lw) {
  float s = uSide != 0.0 ? uSide : p.x >= 0.0 ? 1.0 : -1.0, x = p.x * s, a = p.y, z = p.z, vp = s > 0.0 ? uV.x : uV.y, vo = s > 0.0 ? uV.y : uV.x, cord = bk.z, leaf = uSide != 0.0 ? 0.0 : bk.w * smoothstep(-0.1, 0.75, (a + 1.5) / max(1.0, length(vec2(x, a + 1.5)))), grown = uSide != 0.0 ? bk.w : 0.0; vec3 q = p, m = vec3(p.x * s, p.y, p.z), nn = vec3(n.x * s, n.y, n.z);
  float f = clamp((${FRONT.toFixed(1)} - a) / 12.4, 0.0, 1.0), belly = sin(3.14159 * f), e0 = restEdge(a); lw = vec2(grown, bk.y);
  // swelling: loose tissue above the cords fills first
  float loose = smoothstep(1.2, 5.0, z) * (1.0 - cord) * (1.0 - leaf) * smoothstep(-15.0, -11.0, a) * smoothstep(17.5, 13.5, x); m += nn * uOed * 1.5 * loose;
  // the mucosal wave: the lower lip opens first, the crest then runs outwards over the top
  float wv = s > 0.0 ? uWaveR : uWaveL; if (wv > 0.0) { float out1 = clamp((x - e0) / 4.0, 0.0, 1.0), ph = uT * 5.2 + z * 1.1 - out1 * 3.4, c = smoothstep(0.0, 0.4, cord) * belly; m.x += wv * c * (1.0 - out1) * (0.5 + 0.5 * sin(ph)); m.z += 0.55 * wv * c * sin(ph + 0.9) * (0.35 + 0.65 * out1) * (1.0 - out1 * out1); }
  // open and close
  float t = e0 * vp / ${REST.toFixed(1)}; if (uSlack == s) t += 0.8 * belly * step(-3.0, a); float dx = t - e0, zw = smoothstep(-10.0, -1.6, z) * mix(1.0, 0.3, smoothstep(4.0, 15.0, z));
  float nx = m.x < e0 ? mix(m.x * (e0 > 0.01 ? t / e0 : 1.0), m.x + dx, smoothstep(0.0, 0.4, grown)) : m.x + dx * (1.0 - smoothstep(e0, 15.5, m.x)); m.x = mix(m.x, nx, zw);
  if (uSlack == s) m.z -= 0.9 * smoothstep(0.0, 0.4, cord) * belly;
  // cords that meet just touch; growths on both sides flatten against each other; a growth on one side rides up over the other cord
  if (uBoth > 0.0) { if (m.x < 0.02) m.x = 0.02 - 0.04 * (1.0 - exp((m.x - 0.02) * 2.0)); } else if (grown > 0.0) m.z += grown * 0.55 * smoothstep(0.0, uReach + 0.3, uReach - e0 * (vp + vo) / 5.0) * uReach; else if (uSide == 0.0 && vp < 2.0 && vp >= 0.0 && z < 3.5 && x > 0.02) m.x = max(m.x, -0.02);
  // a soft larynx: the arytenoids and folds are drawn in with each breath
  if (uSuck > 0.0) { float w = smoothstep(2.5, 8.0, z) * smoothstep(-15.0, -10.0, a) * smoothstep(13.0, -3.0, a) * smoothstep(16.0, 8.0, x); m.x = mix(m.x, m.x * 0.62, uSuck * w); m.y += 3.0 * uSuck * w * smoothstep(1.0, -8.0, a); m.z -= 1.6 * uSuck * w; }
  // the leaf of the epiglottis leans back as the scope sees it
  { float w = smoothstep(4.0, 11.0, a) * smoothstep(21.0, 17.0, a) * smoothstep(5.0, 14.0, z); m.y -= uLean * w * max(0.0, z - 7.0) * 0.16; }
  q = vec3(m.x * s, m.y, m.z); q.x += uAll * smoothstep(0.0, -9.0, a) * zw * 1.0; return q;
}`;
const DO_NORMAL = /* glsl */`
vec2 lw0, lwt; vec3 P0 = move(position, normal, bake, lw0), tA = normalize(abs(normal.z) < 0.8 ? cross(normal, vec3(0.0, 0.0, 1.0)) : cross(normal, vec3(1.0, 0.0, 0.0))), tB = cross(normal, tA);
vec3 dA = move(position + tA * 0.12, normal, bake, lwt) - move(position - tA * 0.12, normal, bake, lwt), dB = move(position + tB * 0.12, normal, bake, lwt) - move(position - tB * 0.12, normal, bake, lwt), nm = cross(dA, dB);
vec3 objectNormal = dot(nm, nm) > 1e-12 ? normalize(nm) : normal; vRest = position; vRestN = normal; vBake = bake; vLes = lw0;`;

/* ---------- how it is coloured (fragment shader) ---------- */
export const TRI = /* glsl */`
vec3 tri(vec3 p, vec3 n, float k) { vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; return texture2D(uTile, p.yz * k).rgb * w.x + texture2D(uTile, p.xz * k + 0.37).rgb * w.y + texture2D(uTile, p.xy * k + 0.71).rgb * w.z; }`;
const PAINT_HEAD = /* glsl */`
uniform sampler2D uTile; uniform float uRed, uOedF, uKind, uT; uniform vec3 uLA, uLB; uniform vec2 uCordRed;
varying vec3 vRest, vRestN; varying vec4 vBake; varying vec2 vLes; float gRough, gRelief, gBlood;
${TRI}`;
const PAINT = /* glsl */`
{ vec3 p = vRest, n = normalize(vRestN), d = tri(p, n, 0.045), fine = tri(p, n, 0.13); float ao = vBake.x, curve = (vBake.y - 0.5) * 2.0 * (1.0 - vLes.x), cord = smoothstep(0.25, 0.75, vBake.z), leaf = vBake.w * (1.0 - step(0.5, uKind)) * smoothstep(0.35, 0.8, (p.y + 1.5) / max(1.0, length(p.xy + vec2(0.0, 1.5)))), side = p.x >= 0.0 ? uCordRed.x : uCordRed.y, deep = smoothstep(-2.0, -9.0, p.z);
  vec3 pink = mix(vec3(0.58, 0.130, 0.120), vec3(0.76, 0.285, 0.240), smoothstep(0.3, 0.7, d.g)); // mucosa over loose tissue
  pink = mix(pink, vec3(0.84, 0.43, 0.36), 0.7 * smoothstep(0.05, 0.6, curve)); pink = mix(pink, vec3(0.36, 0.055, 0.05), 0.75 * smoothstep(0.05, 0.6, -curve)); // stretched ridges pale, hollows redder
  pink = mix(pink, vec3(0.80, 0.42, 0.29), 0.45 * leaf); // cartilage shines through the leaf
  pink = mix(pink, mix(vec3(0.70, 0.27, 0.20), vec3(1.0, 0.80, 0.64), smoothstep(-0.15, 0.22, curve)), deep); ao = mix(ao, max(ao, 0.93), deep); // rings of the windpipe
  float red = clamp(uRed - 0.1, 0.0, 0.85); pink = mix(pink, vec3(0.52, 0.032, 0.035), red * (0.85 + 0.5 * (d.g - 0.5)));
  pink *= 1.0 - 0.22 * smoothstep(0.6, 0.85, red); vec3 pearl = mix(vec3(0.80, 0.70, 0.58), vec3(0.90, 0.83, 0.73), smoothstep(0.35, 0.65, fine.g)); float silk = texture2D(uTile, vec2(abs(p.x) * 0.42 + p.z * 0.2, p.y * 0.035)).g; pearl *= mix(vec3(0.86, 0.80, 0.77), vec3(1.03, 1.01, 0.99), smoothstep(0.32, 0.62, silk)); pearl = mix(pearl, vec3(0.62, 0.095, 0.075), clamp((side - 0.12) * 1.15, 0.0, 0.8));
  pearl = mix(vec3(0.80, 0.50, 0.40), pearl, smoothstep(0.35, 1.0, vBake.z)); vec3 c = mix(pink, pearl, cord);
  float vs = d.r * (0.5 + 0.5 * smoothstep(0.35, 0.65, d.g)) + fine.r * 0.35, lines = texture2D(uTile, vec2(abs(p.x) * 0.10 + (p.x > 0.0 ? 0.0 : 0.4), p.y * 0.022)).r * 0.55; gBlood = mix(vs * (0.75 + uRed), lines, cord) * (1.0 - 0.8 * deep);
  c = mix(c, vec3(0.42, 0.025, 0.03), clamp(gBlood, 0.0, 0.8) * (cord > 0.5 ? 0.45 : 0.62)); c = mix(c, vec3(0.86, 0.55, 0.42), uOedF * 0.3 * (1.0 - cord) * (1.0 - red)); gRough = mix(0.34, 0.27, cord) - 0.08 * uOedF; gRelief = mix(0.55, 0.12, cord);
  if (uKind > 0.5) { float w = vLes.x, k = vLes.y, m2 = smoothstep(0.35, 0.65, fine.g), bl = clamp(fine.r + d.r * 0.6, 0.0, 1.0); vec3 l = mix(uLA, uLB, clamp(smoothstep(0.10, 0.62, k) + 0.35 * (m2 - 0.5), 0.0, 1.0)); float ves = 0.22;
    if (uKind < 1.5) ves = 0.40; else if (uKind < 2.5) ves = 0.80; else if (uKind < 3.5) ves = 0.0; else if (uKind < 4.5) { ves = 0.15; l = mix(l, vec3(0.62, 0.07, 0.07), 0.55 * smoothstep(0.60, 0.80, k)); } // each frond has a red core
    else if (uKind < 5.5) { ves = 0.75; l = mix(l, vec3(0.80, 0.64, 0.46), 0.70 * smoothstep(0.55, 0.95, m2 * 0.5 + 0.5 * smoothstep(1.2, 2.6, p.z))); l = mix(l, vec3(0.30, 0.015, 0.02), smoothstep(0.40, 0.12, k) * 0.7); } else ves = 0.55;
    l = mix(l, vec3(0.42, 0.02, 0.03), ves * bl); c = mix(c, l, w); gRelief = mix(gRelief, uKind > 2.5 && uKind < 3.5 ? 1.3 : uKind > 4.5 && uKind < 5.5 ? 0.9 : 0.12, w); gRough = mix(gRough, uKind > 2.5 && uKind < 3.5 ? 0.62 : 0.25, w); gBlood *= 1.0 - w; }
  if (uKind > 2.5 && uKind < 3.5) ao = mix(ao, max(ao, 0.94), 0.85); c *= mix(1.0, 1.7, deep) * (1.0 - 0.94 * smoothstep(-32.0, -62.0, p.z)); float shade = mix(1.0, ao, 0.92); diffuseColor.rgb = c * mix(vec3(shade * shade * 0.9 + 0.1 * shade, shade * shade * shade, shade * shade * shade), vec3(1.0), smoothstep(0.6, 1.0, shade)); gRelief *= 0.35 + 0.65 * ao; }`;
export const PAINT_NORMAL = /* glsl */`
{ float px = length(fwidth(vRest)), hgt = (tri(vRest, normalize(vRestN), 0.021).b * 0.55 + tri(vRest, normalize(vRestN), 0.055).b * 0.20 * smoothstep(0.12, 0.03, px)) + gBlood * 0.010; float amp = gRelief * (1.0 - smoothstep(0.18, 0.55, px)); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec2 dh = vec2(dFdx(hgt), dFdy(hgt)) * amp; vec3 g = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - g * 1.1); }`;
export const GLOW = /* glsl */`
{ float nv = saturate(dot(normal, normalize(vViewPosition))); reflectedLight.directDiffuse *= mix(vec3(1.10, 0.80, 0.74), vec3(1.0), smoothstep(0.0, 0.75, nv)); }`; // light that has passed through tissue comes back red

/* ---------- the growths: how each is painted (kind of surface, clefts, crowns) ---------- */
const PAINTS = { nodules: [1, '#e9c9b8', '#f3e4d6'], cyst: [1, '#e8d2a0', '#f4e9c8'], polyp: [2, '#b8453f', '#dc7a70'], granuloma: [2, '#a93a35', '#d9746a'], plaque: [3, '#e6dccb', '#fbf8f0'], papilloma: [4, '#b04a45', '#eab4aa'], mass: [5, '#8e2523', '#cf6a5f'], reinke: [6, '#e2a593', '#f3d6c6'] };
const SHAPE = { diffuse_oedema: 'reinke' };

/* ---------- the view: the same calls as the older drawing in otos-3d.mjs ---------- */
export async function sculptedLarynx(S, model) {
  const [G, GROWN] = await Promise.all([load(), read(GROWTHS)]); if (S.dead) return null; for (const k of Object.keys(PAINTS).concat('malacia', 'swollen')) if (!GROWN[k]) throw new Error('larynx: no ' + k); // without the growths a sick cord would look healthy, so both or neither
  const f1 = (v) => ({ value: v }), v3 = () => f1(new THREE.Vector3()), tile = detailTile();
  const U = { uV: f1(new THREE.Vector2(REST, REST)), uLean: f1(0), uEdge: f1(Array.from(G.edge)), uT: f1(0), uWaveR: f1(0), uWaveL: f1(0), uOed: f1(0), uSlack: f1(0), uSuck: f1(0), uAll: f1(0), uSide: f1(0), uBoth: f1(0), uReach: f1(0), uTile: f1(tile), uRed: f1(0.1), uOedF: f1(0), uKind: f1(0), uLA: v3(), uLB: v3(), uCordRed: f1(new THREE.Vector2()) };
  const root = new THREE.Group(); S.scene.add(root);
  const shape = (g) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); q.setAttribute('normal', new THREE.BufferAttribute(g.nor, 3)); q.setAttribute('bake', new THREE.BufferAttribute(g.bake, 4)); q.setIndex(new THREE.BufferAttribute(g.index, 1)); return q; };
  function skin(g, own) {
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, clearcoat: 0.9, clearcoatRoughness: 0.16, specularIntensity: 0.6, side: THREE.DoubleSide }), all = Object.assign({}, U, own); if (own) { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; }
    mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, all);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + MOVE).replace('#include <beginnormal_vertex>', DO_NORMAL).replace('#include <begin_vertex>', 'vec3 transformed = P0;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PAINT_HEAD).replace('#include <color_fragment>', PAINT).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', PAINT_NORMAL).replace('#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normalize(mix(normal, nonPerturbedNormal, 0.82));').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLOW); };
    const m = new THREE.Mesh(shape(g), mat); m.frustumCulled = false; root.add(m); return m;
  }
  const whole = { usual: skin(G), omega_collapse: skin(GROWN.malacia), swollen_epiglottis: skin(GROWN.swollen) }; let grown = []; // two findings change the whole larynx, so each has its own
  function plant(L) {                        // the growth of this finding, on one cord or both
    const name = L && (SHAPE[L.kind] || L.kind); grown.forEach((m) => { root.remove(m); m.geometry.dispose(); m.material.dispose(); }); grown = []; if (!PAINTS[name]) return; const [kind, a, b] = PAINTS[name];
    for (const side of ['R', 'L']) if (L.side === 'both' || L.side === side) grown.push(skin(growth(side === 'L' && GROWN[name + 'L'] || GROWN[name], side === 'L'), { uSide: f1(side === 'R' ? 1 : -1), uBoth: f1(L.side === 'both' ? 1 : 0), uReach: f1(reach(GROWN[name], G.edge)), uKind: f1(kind), uLA: f1(new THREE.Vector3(...rgb(a))), uLB: f1(new THREE.Vector3(...rgb(b))) }));
  }
  const lamp = new THREE.PointLight(0xfff4e4, 400, 260, 1.6), amb = new THREE.AmbientLight(0xffe2d6, 0.10); lamp.position.set(1.2, 0.8, 0); S.camera.add(lamp); S.scene.add(S.camera, amb); S.camera.near = 0.5; S.camera.far = 220; S.camera.fov = 52; S.camera.updateProjectionMatrix();
  const was = S.dispose; S.dispose = () => { tile.dispose(); was(); };
  let draw = null, mode = 'breathe', view = 'camera', strobe = false, still = false, depth = 0.5, depthTo = 0.5, look = [0, 0], lookTo = [0, 0], tm = 0, now = null;
  // Height of the surface at a place, for the marks.
  const top = (r, a) => { let z = -40, best = 1e9; for (let i = 0; i < G.n; i++) { const d = (G.pos[i * 3] - r) ** 2 + (G.pos[i * 3 + 1] - a) ** 2; if (d < 1.2 && G.pos[i * 3 + 2] > z) z = G.pos[i * 3 + 2]; best = Math.min(best, d); } return best < 1.2 ? z : 0; };
  function pose(t, dt) {
    const c = model.cords(draw, mode, t), k = still || !now ? 1 : 1 - Math.exp(-dt * 11); now = now ? { R: lerp(now.R, c.R, k), L: lerp(now.L, c.L, k) } : { R: c.R, L: c.L }; U.uV.value.set(now.R, now.L); U.uT.value = t;
    const L = draw.lesion, hit = (s) => L && (L.side === 'both' || L.side === s), say = mode === 'say', wave = (s) => (!strobe || !say || draw['cord' + s].phon === 'fixed' && draw.mucosalWave === 'absent' ? 0 : draw.mucosalWave === 'absent' && hit(s) ? 0 : draw.mucosalWave === 'reduced' && (hit(s) || !L) ? 0.32 : 0.85); U.uWaveR.value = wave('R'); U.uWaveL.value = wave('L');
    const sln = say && draw.gap === 'incomplete' && !L && draw.cordR.phon === 'adducts' && draw.cordL.phon === 'adducts'; U.uSlack.value = sln ? -1 : 0; U.uAll.value = sln ? 1.1 : 0;
    U.uSuck.value = L && L.kind === 'omega_collapse' ? (mode === 'breathe' ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 3.6)) : 0.3) : 0;
  }
  S.tick = (n, dt) => {
    if (!draw) return false; if (!still) tm += dt; pose(tm, dt); const k = 1 - Math.exp(-dt * 8); depth = lerp(depth, depthTo, k); look = [lerp(look[0], lookTo[0], k), lerp(look[1], lookTo[1], k)];
    const v = model.VIEWS[view], m = v.x * v.y < 0 ? -1 : 1, up = v.y, right = v.x * m; root.scale.x = m; // one reflection, only for the mirror
    // The scope comes down behind the epiglottis: from far it looks forward over it, near the cords it looks straight down.
    const e = depth * depth * (3 - 2 * depth), h = lerp(66, 15, Math.pow(depth, 0.8)), back = lerp(-9, -1.5, e), aim = lerp(4.5, 0.6, e); S.camera.up.set(0, up, 0);
    const X = look[0] * right * lerp(15, 8, e), Y = look[1] * up * lerp(15, 9, e); S.camera.position.set(X * 0.35, back + Y * 0.35, h); S.camera.lookAt(X, aim + Y, 0); const far = Math.hypot(h, back - aim); lamp.intensity = 2.15 * Math.pow(far, 1.6) * 1.0;
    return !still || Math.abs(depth - depthTo) > 0.003 || Math.hypot(look[0] - lookTo[0], look[1] - lookTo[1]) > 0.003;
  };
  return {
    set(d, o) {
      const first = draw !== d; draw = d; mode = o.mode; view = o.view; strobe = !!o.strobe; still = !!o.still; U.uLean.value = { camera: 0.9, mirror: 0.45, theatre: 0 }[view]; if (still) tm = 0.9; if (first) now = null; const L = d.lesion, k = L && L.kind;
      U.uRed.value = d.redness; U.uOed.value = k === 'swollen_epiglottis' ? 0.35 : d.oedema * (k === 'diffuse_oedema' ? 0.3 : 1); U.uOedF.value = d.oedema; if (first) plant(L); for (const n in whole) whole[n].visible = n === (whole[k] ? k : 'usual'); const cr = (s) => clamp(d.redness, 0, 0.8) * (k === 'mass' && L.side !== s ? 0.45 : 1); U.uCordRed.value.set(cr('R'), cr('L'));
      S.live = !still; S.resize(); S.draw();
    },
    depth(x) { depthTo = clamp(x, 0, 1); S.draw(); }, steer(x, y) { lookTo = [clamp(x, -1, 1), clamp(y, -1, 1)]; S.draw(); }, snap() { depth = depthTo; look = lookTo.slice(); S.draw(); },
    where(r, a, up) { const z = up == null ? top(r, a) : up, st = THREE.MathUtils.smoothstep, w = st(a, 4, 11) * (1 - st(a, 17, 21)) * st(z, 5, 14), v = new THREE.Vector3(r * root.scale.x, a - U.uLean.value * w * Math.max(0, z - 7) * 0.16, z); // the leaf leans, as in the shader
      S.camera.updateMatrixWorld(); v.project(S.camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; },
    resize: S.resize, dispose: () => S.dispose()
  };
}
