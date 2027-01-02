/* Otós 3D views (three.js from vendor/three): ear canal and drum, nose, larynx, and the patient on the couch.
   Loaded by the first lab that needs one (otos-labs.js view3d). Everything is drawn from numbers in the finding files;
   no photographs. Anatomy is described for the RIGHT side as the examiner sees it; a left side is the mirror image.
   Each view returns {set..., resize, dispose} and draws only when something changes, except where anatomy moves. */
import * as THREE from './vendor/three/three.module.min.js';
import * as X from './otos-canal.mjs';

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const col = (h) => new THREE.Color(h), rng = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;

/* ---------- one canvas, one renderer ---------- */
function stage(canvas, fov, bg) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(); scene.background = col(bg);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 400);
  const S = { renderer, scene, camera, live: false, dead: false, tick: null };
  let queued = 0, last = 0;
  const frame = (now) => {
    queued = 0; if (S.dead || !canvas.isConnected) return S.dispose();
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const more = S.tick ? S.tick(now / 1000, dt) : false;
    renderer.render(scene, camera);
    if (S.live || more) S.draw();
  };
  S.draw = () => { if (!queued && !S.dead) queued = requestAnimationFrame(frame); };
  S.resize = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); S.draw(); };
  S.dispose = () => {
    if (S.dead) return; S.dead = true; if (queued) cancelAnimationFrame(queued); if (S.ro) S.ro.disconnect();
    clear(scene); renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) { /* already gone */ }
  };
  if (window.ResizeObserver) { S.ro = new ResizeObserver(S.resize); S.ro.observe(canvas); }
  S.resize();
  return S;
}
function clear(o) { o.traverse((m) => { if (m.geometry) m.geometry.dispose(); (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []).forEach((x) => { if (x.map) x.map.dispose(); x.dispose(); }); }); while (o.children.length) o.remove(o.children[0]); }
function canvasTex(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const wet = (o) => new THREE.MeshPhysicalMaterial(Object.assign({ roughness: 0.42, clearcoat: 0.75, clearcoatRoughness: 0.28, side: THREE.DoubleSide }, o));
// A lens light: bright near the tip and falling off, as at the end of a scope.
function lensLight(S, power, range) { const l = new THREE.PointLight(0xfff1dc, power, range, 1.35); S.camera.add(l); S.scene.add(S.camera); S.scene.add(new THREE.AmbientLight(0xffe6da, 0.32)); return l; }

/* ---------- mucosa: mottled base with branching vessels ---------- */
function vessels(g, w, h, n, colour, alpha, seed, from) {
  const R = rng(seed); g.lineCap = 'round';
  const grow = (x, y, a, len, wd) => {
    if (len < 4 || wd < 0.35) return; g.lineWidth = wd; g.strokeStyle = rgba(colour, alpha * clamp(wd / 2.4, 0.35, 1)); g.beginPath(); g.moveTo(x, y);
    const k = 6; for (let i = 0; i < k; i++) { a += (R() - 0.5) * 0.55; x += Math.cos(a) * len / k; y += Math.sin(a) * len / k; g.lineTo(x, y); } g.stroke();
    grow(x, y, a + 0.35 + R() * 0.4, len * 0.7, wd * 0.68); if (R() < 0.75) grow(x, y, a - 0.35 - R() * 0.4, len * 0.62, wd * 0.6);
  };
  for (let i = 0; i < n; i++) { const p = from ? from(R, i) : [R() * w, R() * h, R() * TAU]; grow(p[0], p[1], p[2], w * (0.06 + R() * 0.09), 1.4 + R() * 1.6); }
}
function mucosa(base, dark, vessel, amount, seed, rx = 1, ry = 1) {
  const t = canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed); g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const x = R() * w, y = R() * h, r = 12 + R() * 58, q = g.createRadialGradient(x, y, 0, x, y, r), c = R() < 0.5 ? dark : mix(base, '#fff2ea', 0.5); q.addColorStop(0, rgba(c, 0.16)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    vessels(g, w, h, Math.round(26 * amount), vessel, 0.34, seed + 7);
  });
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(rx, ry); return t;
}
// A lump: a sphere pushed about by noise, for polyps, wax and masses.
function lump(r, rough, seed, seg = 28, lobes = 0) {
  const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), p = geo.attributes.position, R = rng(seed), k = Array.from({ length: 6 }, () => [R() * 4 - 2, R() * 4 - 2, R() * 4 - 2, R() * TAU]), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let n = 0; k.forEach((q, j) => { n += Math.sin(v.x * q[0] * (1 + j * 0.5) + v.y * q[1] * (1 + j * 0.5) + v.z * q[2] * (1 + j * 0.5) + q[3]) / (1 + j * 0.6); }); let d = 1 + rough * n * 0.35; if (lobes) d += 0.13 * Math.abs(Math.sin(v.x * lobes + 1) * Math.sin(v.y * lobes) * Math.cos(v.z * lobes)); p.setXYZ(i, v.x * d * r, v.y * d * r, v.z * d * r); }
  geo.computeVertexNormals(); return geo;
}

/* =====================================================================================================
   Ear drum, painted flat (right ear). Also the whole view when WebGL is missing.
   ===================================================================================================== */
export function paintDrum(g, S, d) {
  const c = S / 2, R = S * 0.49, at = (clock, r) => { const a = clock / 12 * TAU; return [c + Math.sin(a) * r * R, c - Math.cos(a) * r * R]; };
  const seeThrough = d.translucency, handle = clamp(seeThrough * 1.5 + 0.12, 0.12, 1) * (d.bulge > 0.6 ? 0.18 : 1);
  g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip();
  const q = g.createRadialGradient(c - R * 0.1, c + R * 0.05, R * 0.08, c, c, R);
  q.addColorStop(0, mix(d.colour, '#ffffff', 0.1)); q.addColorStop(0.62, d.colour); q.addColorStop(1, mix(d.colour, '#5b3a2f', 0.32)); g.fillStyle = q; g.fillRect(0, 0, S, S);
  const N = rng(91); for (let i = 0; i < 150; i++) { const [x, y] = [N() * S, N() * S], r = S * (0.02 + N() * 0.09), w = g.createRadialGradient(x, y, 0, x, y, r), t = N() < 0.5 ? '#ffffff' : '#6b4636'; w.addColorStop(0, rgba(t, 0.07)); w.addColorStop(1, rgba(t, 0)); g.fillStyle = w; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  // what shows through: the long process of the incus, the shadow of the round window
  if (seeThrough > 0.4 && d.bulge < 0.3) { g.lineCap = 'round'; g.strokeStyle = `rgba(247,236,214,${0.42 * seeThrough})`; g.lineWidth = S * 0.026; let a = at(11, 0.66), b = at(10.1, 0.38); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); const e = at(9.3, 0.4); g.lineWidth = S * 0.018; g.beginPath(); g.moveTo(...b); g.lineTo(...e); g.stroke();
    const w = at(8, 0.5), s = g.createRadialGradient(...w, 0, ...w, S * 0.07); s.addColorStop(0, `rgba(70,45,40,${0.3 * seeThrough})`); s.addColorStop(1, 'rgba(70,45,40,0)'); g.fillStyle = s; g.fillRect(w[0] - S * 0.07, w[1] - S * 0.07, S * 0.14, S * 0.14); }
  // fluid: amber below a hair line, with bubbles
  if (d.fluidLevel) { const y = c + R * (d.bubbles ? 0.02 : -0.22); g.fillStyle = 'rgba(176,118,38,.38)'; g.beginPath(); g.moveTo(0, y + S * 0.03); g.quadraticCurveTo(c, y - S * 0.035, S, y + S * 0.03); g.lineTo(S, S); g.lineTo(0, S); g.fill(); g.strokeStyle = 'rgba(60,34,14,.6)'; g.lineWidth = S * 0.005; g.beginPath(); g.moveTo(0, y + S * 0.03); g.quadraticCurveTo(c, y - S * 0.035, S, y + S * 0.03); g.stroke(); }
  if (d.bubbles) [[3.6, 0.42, 0.075], [4.4, 0.55, 0.05], [7.2, 0.5, 0.085], [6.3, 0.42, 0.045], [8, 0.62, 0.05], [5.2, 0.7, 0.04]].forEach(([k, r, s]) => { const [x, y] = at(k, r); g.lineWidth = S * 0.007; g.strokeStyle = 'rgba(70,42,16,.62)'; g.beginPath(); g.arc(x, y, s * R, 0, TAU); g.stroke(); g.fillStyle = 'rgba(255,240,205,.26)'; g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(x - s * R * 0.4, y - s * R * 0.4, s * R * 0.16, 0, TAU); g.fill(); });
  if (d.vessels > 0.05) { vessels(g, S, S, Math.round(d.vessels * 34), d.vessels > 0.6 ? '#8f1216' : '#b01f22', 0.26 + d.vessels * 0.5, 33, (F, i) => { const a = F() * TAU; return i % 3 === 0 ? [...at(1 + F() * 0.3, 0.6 - F() * 0.5), 1.9 + F()] : [c + Math.cos(a) * R, c + Math.sin(a) * R, a + Math.PI + F() - 0.5]; }); }
  // malleus: lateral process at 1 o'clock, handle down and back to the umbo
  const lp = at(1, 0.64), um = [c - R * 0.02, c + R * 0.04]; if (d.bulge > -0.95) {
    const fs = d.bulge < -0.3 ? 0.72 : 1, tip = [lerp(lp[0], um[0], fs), lerp(lp[1], um[1], fs)];
    g.lineCap = 'round'; g.strokeStyle = `rgba(92,60,44,${0.35 * handle})`; g.lineWidth = S * 0.05; g.beginPath(); g.moveTo(lp[0] + 3, lp[1] + 4); g.lineTo(tip[0] + 3, tip[1] + 4); g.stroke();
    g.strokeStyle = `rgba(246,234,208,${0.9 * handle})`; g.lineWidth = S * 0.034; g.beginPath(); g.moveTo(...lp); g.lineTo(...tip); g.stroke();
    g.fillStyle = `rgba(253,246,228,${0.95 * handle})`; g.beginPath(); g.arc(lp[0], lp[1], S * 0.026, 0, TAU); g.fill(); g.beginPath(); g.ellipse(tip[0], tip[1], S * 0.03, S * 0.023, 0, 0, TAU); g.fill();
    g.strokeStyle = `rgba(250,238,216,${0.42 * handle})`; g.lineWidth = S * 0.009; [[2.1, 0.93], [10.9, 0.93]].forEach(([k, r]) => { const e = at(k, r); g.beginPath(); g.moveTo(...lp); g.quadraticCurveTo((lp[0] + e[0]) / 2, (lp[1] + e[1]) / 2 - S * 0.012, ...e); g.stroke(); });
  }
  // pars flaccida: pinker, slack, above the folds
  { const p = at(12, 0.88), w = g.createRadialGradient(...p, 0, ...p, R * 0.3); w.addColorStop(0, d.bulge > 0.5 ? 'rgba(196,58,48,.5)' : 'rgba(205,132,112,.42)'); w.addColorStop(1, 'rgba(205,132,112,0)'); g.fillStyle = w; g.fillRect(p[0] - R * 0.3, p[1] - R * 0.3, R * 0.6, R * 0.6); }
  // chalk plaques, pink blush, candida
  if (d.plaque) { const [x, y] = at(d.plaque.clockR, d.plaque.r), r = d.plaque.size * R, blush = rgb(d.plaque.colour)[1] < 190; if (blush) { const w = g.createRadialGradient(x, y, 0, x, y, r * 1.2); w.addColorStop(0, rgba(d.plaque.colour, 0.85)); w.addColorStop(1, rgba(d.plaque.colour, 0)); g.fillStyle = w; g.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4); }
    else { g.fillStyle = rgba(d.plaque.colour, 0.94); const P = rng(12); g.beginPath(); for (let i = 0; i <= 26; i++) { const a = i / 26 * TAU, k = r * (0.72 + 0.3 * Math.sin(a * 3 + 1) * 0.6 + 0.14 * P()); const X = x + Math.cos(a) * k * 0.72, Y = y + Math.sin(a) * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.closePath(); g.shadowColor = 'rgba(80,60,50,.5)'; g.shadowBlur = S * 0.012; g.fill(); g.shadowBlur = 0; } }
  // cone of light, front lower quadrant
  if (d.lightReflex !== 'absent') { const full = d.lightReflex === 'normal', a = at(4.55, 0.92), b = at(5.45, 0.92), w = g.createLinearGradient(...um, ...at(5, 0.92)); w.addColorStop(0, `rgba(255,255,255,${full ? 0.95 : 0.4})`); w.addColorStop(1, 'rgba(255,255,255,0.05)'); g.fillStyle = w; g.filter = `blur(${S * 0.004}px)`; if (full) { g.beginPath(); g.moveTo(...um); g.lineTo(...a); g.lineTo(...b); g.fill(); } else [[4.9, 0.3, 0.05], [5.3, 0.62, 0.035]].forEach(([k, r, s]) => { const e = at(k, r); g.beginPath(); g.ellipse(e[0], e[1], s * S, s * S * 0.4, 0.9, 0, TAU); g.fill(); }); g.filter = 'none'; }
  g.lineWidth = S * 0.028; g.strokeStyle = 'rgba(244,232,210,.72)'; g.beginPath(); g.arc(c, c, R * 0.972, -Math.PI / 2 + 0.42, Math.PI * 1.5 - 0.42); g.stroke(); g.restore();
  // holes: cut out so the middle ear behind shows
  if (d.perforation) { const p = d.perforation, [x, y] = at(p.clockR, p.r), r = p.size * R, P = rng(5), edge = (k) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, w = r * k * (1 + (p.size > 0.6 ? 0.07 : 0.1) * Math.sin(a * 3 + 0.6) + 0.02 * P()); const X = x + Math.cos(a) * w * (p.size > 0.6 ? 1.02 : 0.9), Y = y + Math.sin(a) * w; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.closePath(); };
    edge(1.09); g.fillStyle = mix(d.colour, d.vessels > 0.4 ? '#a02420' : '#7d4a3a', 0.55); g.fill(); g.globalCompositeOperation = 'destination-out'; edge(1); g.fill(); g.globalCompositeOperation = 'source-over'; }
}

/* =====================================================================================================
   Ear view
   ===================================================================================================== */
export function earView(canvas) {
  const S = stage(canvas, 50, '#080303'), root = new THREE.Group(), RAD = 4.7; S.scene.add(root); const lamp = lensLight(S, 95, 70);
  const fresh = X.on(); let up = null, cur = null, bend = 1, bendTo = 1, depth = 0.25, depthTo = 0.25, look = [0, 0], lookTo = [0, 0], drum, canal, side = 'R', puff = null;
  const cy = (z) => bend * 4.4 * Math.sin(Math.PI * clamp((z + 1) / 25, 0, 1)), cx = (z) => bend * 1.5 * Math.sin(Math.PI * clamp((z + 1) / 25, 0, 1));
  const drumZ = (x, y, d) => { // height of the drum over its rim, towards the examiner
    const r = Math.min(1, Math.hypot(x, y)), cone = -1.5 * Math.pow(1 - r, 1.35), t = clamp((x * 0.32 + y * 0.555) / 0.41, 0, 1), dx = x - 0.32 * t, dy = y - 0.555 * t, ridge = Math.exp(-(dx * dx + dy * dy) * 160);
    let z = d.bulge > 0 ? lerp(cone, 2.3 * (1 - r * r), d.bulge) : cone * (1 - d.bulge * 0.55); z += ridge * (d.bulge > 0.5 ? -0.5 : 0.24) + Math.exp(-((x - 0.32) ** 2 + (y - 0.555) ** 2) * 110) * 0.42;
    if (d.bulge < -0.3) z -= Math.exp(-(x * x + (y - 0.86) ** 2) * 22) * 0.9; return up ? z + up(x, y) : z;
  };
  function mesh(geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); root.add(m); return m; }
  function build() {
    clear(root); const d = cur, kind = d.canal, swollen = kind === 'swollen', fine = fresh && d.mass; up = fine ? X.raise(d) : null;
    // drum
    const geo = new THREE.BufferGeometry(), pos = [], uv = [], ix = [], NR = up ? 96 : 40, NA = up ? 200 : 96;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) { const r = i / NR, a = j / NA * TAU, x = Math.cos(a) * r, y = Math.sin(a) * r; pos.push(x * RAD, y * RAD, drumZ(x, y, d)); uv.push(0.5 + x * 0.485, 0.5 + y * 0.485); }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals();
    drum = new THREE.Mesh(geo, wet({ map: canvasTex(1024, 1024, (g, w) => { paintDrum(g, w, d); if (fresh) X.paintMass(g, w, d); }), roughness: 0.4, clearcoat: d.lightReflex === 'absent' ? 0.35 : 0.8, alphaTest: 0.5, emissive: col(d.colour).multiplyScalar(0.05) }));
    const tilt = new THREE.Group(); tilt.rotation.set(0.33, 0.13, 0); tilt.add(drum); root.add(tilt);
    // middle ear behind it
    const me = new THREE.Mesh(new THREE.SphereGeometry(RAD * 1.12, 40, 24, 0, TAU, 0, Math.PI / 2), wet({ map: mucosa(d.vessels > 0.4 ? '#c4695a' : '#d59a86', '#8f4a3f', '#a3302c', 0.8, 5), side: THREE.BackSide })); me.rotation.x = -Math.PI / 2; me.scale.set(1, 0.95, 1); me.position.z = -0.6; tilt.add(me);
    const prom = new THREE.Mesh(lump(2.9, 0.1, 3), wet({ map: mucosa('#dba491', '#a35a4c', '#a3302c', 1, 8) })); prom.position.set(-0.4, -0.5, -5.7); tilt.add(prom);
    // canal, from the drum to the opening
    const skin = fresh ? X.canalSkin(d) : null, tint = [], cp = [], cu = [], ci = [], NZ = skin ? 190 : 60, NT = skin ? 200 : 72, N = rng(17), ph = [N() * 6, N() * 6, N() * 6];
    for (let i = 0; i <= NZ; i++) { const z = -3.6 + 29.4 * i / NZ; for (let j = 0; j <= NT; j++) { const a = j / NT * TAU; let r = RAD * (1.03 - 0.1 * smooth(1, 9, z) + 0.2 * smooth(12, 25, z)); r += 0.1 * Math.sin(a * 3 + z * 0.4 + ph[0]) + 0.07 * Math.sin(a * 5 - z * 0.7 + ph[1]) + 0.05 * Math.sin(z * 1.9 + ph[2]); if (swollen) r *= 1 - 0.42 * smooth(2, 9, z) * (0.82 + 0.18 * Math.sin(a * 2 + 1)); if (skin) { const q = skin(z, a); r -= q[0]; tint.push(q[1], q[2], q[3], q[4]); } cp.push(cx(z) + Math.cos(a) * r, cy(z) + Math.sin(a) * r, z); cu.push(j / NT * 3, z / 9); } }
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + NT + 1; ci.push(a, a + 1, b, b, a + 1, b + 1); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2)); cg.setIndex(ci); if (skin) cg.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4)); cg.computeVertexNormals();
    canal = new THREE.Mesh(cg, new THREE.MeshPhysicalMaterial({ map: mucosa(swollen ? '#cf6d5e' : '#e0ab91', swollen ? '#a23a33' : '#c07f66', '#b23a34', swollen ? 1.5 : 0.7, 21), roughness: swollen ? 0.4 : 0.62, clearcoat: swollen ? 0.6 : 0.15, side: THREE.DoubleSide })); if (skin) X.painted(canal.material); root.add(canal);
    // hairs in the outer third
    const hp = []; for (let i = 0; i < 90; i++) { const z = 17 + N() * 7, a = N() * TAU, r = RAD * 1.13; let x = cx(z) + Math.cos(a) * r, y = cy(z) + Math.sin(a) * r, h = 0.8 + N() * 1.3; hp.push(x, y, z, x - Math.cos(a + 0.4) * h, y - Math.sin(a + 0.4) * h, z + 0.8 + N()); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); root.add(new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0x4a2f22, transparent: true, opacity: 0.7 })));
    // things in the canal and on the drum
    const m = d.mass, P = (k, r) => { const a = k / 12 * TAU; return [Math.sin(a) * r * RAD, Math.cos(a) * r * RAD]; }, on = (x, y, up) => { const v = new THREE.Vector3(x, y, drumZ(x / RAD, y / RAD, d) + up).applyEuler(tilt.rotation); return v; };
    const crumbs = (n, colour, z0, z1, size, seed) => { const Q = rng(seed); for (let i = 0; i < n; i++) { const z = lerp(z0, z1, Q()), a = -Math.PI / 2 + (Q() - 0.5) * 2.4, r = RAD * (0.86 - 0.1 * Q()) * (swollen ? 0.66 : 1); mesh(lump(size * (0.35 + Q()), 0.9, 40 + i, 16), wet({ color: col(colour).offsetHSL(0, 0, (Q() - 0.5) * 0.12), roughness: 0.3, transparent: true, opacity: 0.88 }), cx(z) + Math.cos(a) * r * 1.08, cy(z) + Math.sin(a) * r * 1.08, z, 1.5, 0.55, 1.3); } };
    if (fresh) things(); else older(); root.scale.x = side === 'L' ? -1 : 1;
    function things() {
      if (kind === 'fungal') { const f = X.fungus(RAD * 1.03, m && m.kind === 'fungus_black'); f.position.set(cx(1.2), cy(1.2), 0.2); root.add(f); }
      if (!m) return; const [x, y] = P(m.clockR, m.r), r = m.size * RAD, at = (o, p, e) => { o.position.copy(p); if (e) o.scale.set(...e); root.add(o); return o; };
      if (m.kind === 'wax') { const w = X.wax(RAD * 1.02); w.position.set(cx(6.5), cy(6.5), 0); root.add(w); }
      else if (m.kind === 'bead') at(X.bead(r * 0.86), new THREE.Vector3(0.5, -1.1, 6));
      else if (m.kind === 'grommet') grommet(x, y);
      else if (m.kind === 'keratin') { const p = on(x, y - 0.5, 0.25); at(X.blob(r * 0.92, 0.46, 2.0, 3, '#a98e62', '#f8f4ea', 0.5), p, [1.2, 0.78, 0.8]); const Q = rng(12); for (let i = 0; i < 9; i++) at(X.blob(0.22 + Q() * 0.34, 0.9, 1.7, 20 + i, '#c9b284', '#fbf8ef', 0.4, 8), on(x + (Q() - 0.5) * r * 2.3, y - 0.9 - Q() * 1.7, 0.2 + Q() * 0.25), [1.4, 0.8, 0.5]); }
      else if (m.kind === 'polyp') { at(X.blob(r * 0.92, 0.27, 1.5, 6, '#8f2128', '#e08184', 1), on(x, y, 0.95), [1, 1.05, 0.95]); at(X.blob(r * 0.46, 0.27, 1.3, 9, '#8f2128', '#db7478', 1, 14), on(x + r * 0.85, y - r * 0.6, 0.6)); }
    }
    function grommet(x, y) { const p = on(x, y, 0.25), t = new THREE.Group(); t.position.copy(p); t.rotation.copy(tilt.rotation); t.add(new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.3, 16, 36), new THREE.MeshPhysicalMaterial({ color: '#2e7ab8', roughness: 0.25, clearcoat: 1 }))); const hole = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x120706 })); hole.position.z = -0.05; t.add(hole); root.add(t); }
    function older() {
    if (kind === 'debris') crumbs(20, d.vessels > 0.6 ? '#c9a45e' : '#cdb088', 0.2, 5, 0.38, 3);
    if (swollen && !(m && m.kind === 'vesicles')) crumbs(26, '#dccb96', 2.5, 11, 0.36, 4);
    if (kind === 'fungal') { const black = m && m.kind === 'fungus_black', Q = rng(8); for (let i = 0; i < 95; i++) { const a = Q() * TAU, r = Math.sqrt(Q()) * RAD * 0.92, z = 0.8 + Q() * 1.7; mesh(lump(0.35 + Q() * 0.62, 0.9, 60 + i, 14), new THREE.MeshStandardMaterial({ color: col(black ? '#b9b19a' : '#e9e2cd').offsetHSL(0, 0, (Q() - 0.5) * 0.12), roughness: 1 }), Math.cos(a) * r, Math.sin(a) * r * 0.9 - 0.4, z); } if (black) for (let i = 0; i < 240; i++) { const a = Q() * TAU, r = Math.sqrt(Q()) * RAD * 0.88; mesh(new THREE.SphereGeometry(0.05 + Q() * 0.06, 6, 5), new THREE.MeshStandardMaterial({ color: 0x151313, roughness: 0.8 }), Math.cos(a) * r, Math.sin(a) * r * 0.9 - 0.4, 2.1 + Q() * 1.1); } }
    if (m) { const [x, y] = P(m.clockR, m.r), r = m.size * RAD;
      if (m.kind === 'wax') { const w = wet({ map: mucosa('#4a2a10', '#1c0d03', '#6e4319', 1.2, 9), roughness: 0.78, clearcoat: 0.12 }); mesh(lump(RAD * 0.98, 0.42, 11, 56, 3.5), w, 0.3, -0.7, 6.5, 1, 0.93, 0.62); mesh(lump(RAD * 0.42, 0.45, 12, 26), w, -1.9, 1.9, 8, 1, 0.8, 0.6); mesh(lump(RAD * 0.34, 0.45, 13, 24), w, 2.3, -2.2, 8.9, 1, 0.8, 0.6); }
      else if (m.kind === 'bead') { mesh(new THREE.SphereGeometry(r * 0.88, 40, 28), new THREE.MeshPhysicalMaterial({ color: '#2f7fb8', roughness: 0.12, clearcoat: 1 }), 0.5, -1, 6); }
      else if (m.kind === 'exostosis') { [[9, 0.95, 4.6], [2.6, 0.97, 5.8], [6.2, 1, 7]].forEach(([k, q, z], i) => { const e = P(k, q); mesh(lump(2.1 - i * 0.2, 0.08, 14 + i), new THREE.MeshPhysicalMaterial({ map: mucosa('#ead0bd', '#d3a78f', '#c0675c', 0.4, 23), roughness: 0.5, clearcoat: 0.25 }), cx(z) + e[0], cy(z) + e[1], z, 1, 1, 1.35); }); }
      else if (m.kind === 'vesicles') { const Q = rng(6); for (let i = 0; i < 22; i++) { const z = 2.5 + Q() * 9, a = -Math.PI * (0.3 + 0.55 * Q()), R2 = RAD * 0.62; mesh(new THREE.SphereGeometry(0.2 + Q() * 0.26, 18, 14), new THREE.MeshPhysicalMaterial({ color: '#efc9a4', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.9 }), cx(z) + Math.cos(a) * R2, cy(z) + Math.sin(a) * R2, z); } }
      else if (m.kind === 'grommet') grommet(x, y);
      else if (m.kind === 'bulla') { const p = on(x, y, 0.35); mesh(lump(r * 0.92, 0.06, 15), new THREE.MeshPhysicalMaterial({ color: '#d98a7c', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.93 }), p.x, p.y, p.z, 1, 1, 0.75); const p2 = on(-x * 0.6 + 1.4, y * 0.3 + 1.6, 0.3); mesh(lump(r * 0.5, 0.06, 16), new THREE.MeshPhysicalMaterial({ color: '#c45f52', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.93 }), p2.x, p2.y, p2.z, 1, 1, 0.75); }
      else if (m.kind === 'vascular') { const p = on(x, y, -1.15); mesh(lump(r, 0.14, 17), wet({ map: mucosa('#a81f28', '#6d0f16', '#e0474a', 1.2, 24) }), p.x, p.y, p.z, 1, 1, 0.8); drum.material.transparent = true; drum.material.opacity = 0.62; drum.material.alphaTest = 0.05; }
      else if (m.kind === 'keratin') { const p = on(x, y - 0.3, 0.1), Q = rng(2); for (let i = 0; i < 9; i++) mesh(lump(0.45 + Q() * 0.6, 0.35, 70 + i, 14), new THREE.MeshPhysicalMaterial({ color: '#f1ecdd', roughness: 0.38, clearcoat: 0.4 }), p.x + (Q() - 0.5) * r * 1.5, p.y + (Q() - 0.5) * r * 0.8, p.z + Q() * 0.5); }
      else if (m.kind === 'polyp') { const p = on(x, y, 1.1); mesh(lump(r * 0.95, 0.18, 18, 34, 3), wet({ map: mucosa('#cf5358', '#8c2329', '#f08a86', 1.2, 25), clearcoat: 1 }), p.x, p.y, p.z); }
    }
    }
  }
  S.tick = (t, dt) => {
    const k = 1 - Math.exp(-dt * 9); let busy = false; const near = (a, b) => { if (Math.abs(a - b) > 0.002) { busy = true; return lerp(a, b, k); } return b; };
    const b0 = bend; bend = near(bend, bendTo); if (bend !== b0 && canal) reshape(); depth = near(depth, depthTo); look = [near(look[0], lookTo[0]), near(look[1], lookTo[1])];
    if (puff) { puff.t += dt; const w = Math.sin(puff.t * 7) * Math.exp(-puff.t * 1.1) * puff.a; drum.scale.z = 1 + w * 0.9; drum.position.z = w * 0.55; if (puff.t > 3) { puff = null; drum.scale.z = 1; drum.position.z = 0; } busy = true; }
    const z = lerp(23.5, 8.4, depth), sx = side === 'L' ? -1 : 1; S.camera.position.set(cx(z) * sx + look[0] * 0.5, cy(z) + look[1] * 0.5, z);
    S.camera.lookAt(cx(z * 0.35) * sx + look[0] * 5.2, cy(z * 0.35) + look[1] * 5.2, 0); lamp.intensity = 60 + 95 * (1 - depth); return busy;
  };
  let raw = null; function reshape() { const p = canal.geometry.attributes.position; if (!raw || raw.src !== canal) { raw = { src: canal, b: null }; } const NT = 73; for (let i = 0; i < p.count; i++) { const row = Math.floor(i / NT), z = p.getZ(i), pr = canal.userData.b == null ? 1 : canal.userData.b, w = Math.sin(Math.PI * clamp((z + 1) / 25, 0, 1)); p.setXY(i, p.getX(i) + (bend - pr) * 1.5 * w, p.getY(i) + (bend - pr) * 4.4 * w); if (row < 0) break; } canal.userData.b = bend; p.needsUpdate = true; canal.geometry.computeVertexNormals(); }
  const ray = new THREE.Raycaster();
  return {
    // draw: finding.draw; o: {side, straight (canal already straightened), depth}
    set(draw, o) { cur = draw; side = o.side; bend = bendTo = o.straight ? 0.08 : 1; build(); canal.userData.b = bend; depth = depthTo = o.depth == null ? 0.25 : o.depth; look = [0, 0]; lookTo = [0, 0]; S.resize(); S.draw(); },
    // A puff of air: how far the drum moves depends on the finding.
    puff(m) { puff = { t: 0, a: { normal: 1, increased: 1.7, reduced: 0.28, absent: 0 }[m] }; S.draw(); },
    pull(ok) { bendTo = ok ? 0.08 : 1.12; S.draw(); }, depth(v) { depthTo = clamp(v, 0, 1); S.draw(); }, steer(x, y) { lookTo = [clamp(x, -1, 1), clamp(y, -1, 1)]; S.draw(); },
    // Where a tap lands on the drum, in right-ear coordinates (-1 to 1), or null.
    pick(nx, ny) { ray.setFromCamera(new THREE.Vector2(nx, ny), S.camera); const h = ray.intersectObject(drum, false)[0]; return h ? { x: (h.uv.x - 0.5) / 0.485, y: (h.uv.y - 0.5) / 0.485 } : null; },
    // Screen position (0 to 1) of a point on the drum given by right-ear clock and radius.
    where(clockR, r) { const a = clockR / 12 * TAU, x = Math.sin(a) * r, y = Math.cos(a) * r, v = new THREE.Vector3(x * RAD, y * RAD, drumZ(x, y, cur) + 0.1); S.tick(0, 9); drum.updateWorldMatrix(true, false); S.camera.updateMatrixWorld(); v.applyMatrix4(drum.matrixWorld).project(S.camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; },
    resize: S.resize, dispose: S.dispose
  };
}

/* =====================================================================================================
   Larynx: the sculpted surface of otos-larynx.mjs. localStorage smd_otos_larynx = "0" (or a file that will not load) brings
   back the older drawing below it, a height field over (r, a).
   ===================================================================================================== */
// A sculpted view (its own file and model) with the older drawing behind it. What the page asks for before the model has
// arrived is kept and played back, in the order of the last call of each kind.
function sculpted(canvas, fov, key, name, make, older) {
  let old = false; try { old = localStorage.getItem(key) === '0'; } catch (e) { /* no storage */ }
  if (old) return older(null);
  const S = stage(canvas, fov, '#070202'); let kept = [], v = null; const V = { ready: null };
  const use = (x) => { if (!x || S.dead) return; v = x; kept.forEach(([k, a]) => { if (v[k]) v[k](...a); }); kept = []; };
  V.ready = make(S).then(use).catch((e) => { if (S.dead) return; console.warn('Otós ' + name + ': older drawing in use', e); S.camera.clear(); clear(S.scene); use(older(S)); });
  ['set', 'route', 'depth', 'steer', 'visit', 'snap'].forEach((k) => { V[k] = (...a) => { if (v) return v[k] ? v[k](...a) : undefined; kept = kept.filter((q) => q[0] !== k && !(k === 'depth' && q[0] === 'visit') && !(k === 'visit' && q[0] === 'depth')); kept.push([k, a]); return undefined; }; });
  V.where = (...a) => (v ? v.where(...a) : null); V.resize = () => S.resize(); V.dispose = () => S.dispose();
  return V;
}
export function larynxView(canvas, model) { return sculpted(canvas, 46, 'smd_otos_larynx', 'larynx', (S) => import('./otos-larynx.mjs').then((m) => m.sculptedLarynx(S, model)), (S) => larynxField(canvas, model, S)); }
function larynxField(canvas, model, made) {
  const S = made || stage(canvas, 46, '#0a0303'), root = new THREE.Group(); S.scene.add(root); const lamp = lensLight(S, 900, 150);
  const NX = 190, NY = 190, W = 19, A0 = -20, A1 = 21, n = (NX + 1) * (NY + 1), geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), clr = new Float32Array(n * 3), uv = new Float32Array(n * 2), dim = new Float32Array(n), idx = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i; uv[k * 2] = i / NX * 2.2; uv[k * 2 + 1] = j / NY * 2.4; }
  ['position', 'normal', 'color'].forEach((q, i) => geo.setAttribute(q, new THREE.BufferAttribute([pos, nor, clr][i], 3))); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const skin = new THREE.Mesh(geo, wet({ map: mucosa('#f3e6e2', '#d9b0a8', '#b8484f', 1.4, 31), vertexColors: true, roughness: 0.36, clearcoat: 0.9 })); skin.frustumCulled = false; root.add(skin);
  const extra = new THREE.Group(); root.add(extra);
  let draw = null, mode = 'breathe', view = 'camera', strobe = false, depth = 0.35, depthTo = 0.35, look = [0, 0], lookTo = [0, 0], tm = 0, still = false, near = 0;
  const PINK = [0.84, 0.44, 0.40], RED = [0.72, 0.13, 0.12], CORD = [0.95, 0.89, 0.82], DEEP = [0.34, 0.10, 0.09], c3 = [0, 0, 0], AT = { anterior: 6.8, 'junction-ant-mid': 4.4, middle: 1.6, posterior: -4.6 };
  const bump = (x, y, r) => { const q = (x * x + y * y) / (r * r); return q < 1 ? (1 - q) * (1 - q) : 0; };
  let pit = 0;
  const cell = (x, y) => { let m = 9; const i = Math.floor(x), j = Math.floor(y); for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const X = i + p + 0.2 + 0.6 * hash(i + p, j + q), Y = j + q + 0.2 + 0.6 * hash(j + q + 9, i + p); m = Math.min(m, (x - X) ** 2 + (y - Y) ** 2); } return Math.sqrt(Math.max(0, 1 - m * 1.5)); }; // rounded bumps
  const hash = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
  const blend = (k, c, t) => { k[0] = lerp(k[0], c[0], t); k[1] = lerp(k[1], c[1], t); k[2] = lerp(k[2], c[2], t); }, gauss = (x, y, sx, sy) => Math.exp(-((x / sx) ** 2 + (y / sy) ** 2));
  function field(r, a, st) { // returns height; writes colour to c3. Everything is a soft blend, so no edge shows the grid.
    const s = r >= 0 ? 'R' : 'L', x = Math.abs(r), d = draw, L = d.lesion, has = L && (L.side === 'both' || L.side === s), red = d.redness, oe = d.oedema, vp = Math.max(-0.4, st[s]), kind = has ? L.kind : null, omega = L && L.kind === 'omega_collapse', ball = L && L.kind === 'swollen_epiglottis';
    const FR = 9.4, f = clamp((FR - a) / 12.4, 0, 1), belly = Math.sin(Math.PI * f), la = L ? AT[L.at] : 0, k = PINK.slice();
    // free edge: from the front commissure to the vocal process (a = -3), then along the arytenoid
    const arc = 0.55 * f + 0.45 * Math.sin(Math.PI / 2 * f); let e = vp * arc - (a < -3 && vp > 2 ? (a + 3) * (a + 3) * 0.055 : 0) + 0.02;
    if (st.slack === s) e += 0.75 * belly;
    const e0 = e; // the outer border of the cord follows the healthy edge, not the lesion
    if (st.wave && !(d.mucosalWave === 'absent' && has)) e += (d.mucosalWave === 'reduced' && (has || !L) ? 0.28 : 0.75) * belly * (0.5 + 0.5 * Math.sin(st.t * 5.2));
    const swell = kind === 'diffuse_oedema' ? 2.2 * L.size * belly : 0; e -= swell * 0.7;
    if (kind === 'nodules') e -= 0.75 * bump(0, a - la, 1.7); else if (kind === 'polyp') e -= 1.9 * bump(0, a - la, 2.9); else if (kind === 'cyst') e -= 0.45 * bump(0, a - la, 2.6); else if (kind === 'granuloma') e -= 1.7 * bump(0, a - la, 2.7); else if (kind === 'mass') e -= 1.7 * bump(0, a - la, 4.6) * (0.75 + 0.5 * noise(a * 1.3, 3)); else if (kind === 'papilloma') e -= 1.3 * bump(0, a - la + 1.5, 5.6) * (0.4 + noise(a * 1.7, 9));
    const o = x - e, oo = x - e0, len = smooth(-9.4, -7.2, a) * smooth(FR + 0.7, FR - 1.1, a), cw = 4.3, u = clamp(oo / cw, 0, 1);
    // surface away from the gap
    const onCord = len * smooth(cw + 0.35, cw - 0.75, oo), q = oo - cw;
    let z = lerp(2.6, 0.95 * Math.sin(Math.PI * (0.2 + u * 0.7)), onCord);
    z += (1 - onCord) * (-3.6 * Math.exp(-((q - 0.35) ** 2) * 1.9) * len + 1.5 * smooth(0.6, 2.6, q) * len + 1.5 * oe * gauss(q - 2.8, 0, 2.4, 1) * len);
    z += swell * 0.8 * Math.sin(Math.PI * clamp(u * 1.05, 0, 1)) * len; if (st.low === s) z -= 0.8 * onCord;
    let dark = lerp(1, lerp(0.34, 1, smooth(0, 1.5, Math.abs(q - 0.2))), len * (1 - onCord * 0.6)); // the slit of the ventricle
    const half = 13.2 - 0.02 * (a - 1) * (a - 1), rim = (x - half * 0.76) / 2.1, aef = Math.exp(-rim * rim) * smooth(-14, -6, a) * smooth(16, 7, a); z += (3 + 2.6 * oe) * aef;
    const pf = gauss(x - 12.6, a + 6, 2.5, 5.2); z -= 6.5 * pf; dark *= 1 - 0.55 * pf;
    // arytenoid mounds ride with the vocal processes; the notch lies between them
    const suck = omega ? st.suck : 0, mx = lerp(vp * 0.62 + 3.4, 1.1, suck), my = a + 9.8 - suck * 4.4, m1 = gauss(x - mx, my, 2.3 + 1.1 * oe, 2.2 + 0.6 * oe), m2 = gauss(x - mx - 2.6, my - 0.7, 1.5, 1.5); z += (4.8 + 2.6 * oe) * m1 + 1.9 * m2 * (1 - suck);
    z = lerp(z, 1.6, smooth(-12.6, -15.5, a));
    blend(k, RED, clamp(red - 0.16, 0, 0.78)); blend(k, [0.80, 0.24, 0.22], m1 * clamp(red - 0.05, 0, 0.7));
    // the cords: pearly white, pinker when inflamed
    blend(k, CORD, onCord * smooth(-6.5, -3.5, a) * (1 - 0.62 * clamp(red - 0.12, 0, 1))); if (red > 0.4) blend(k, [0.86, 0.30, 0.27], onCord * clamp(red - 0.25, 0, 0.6)); if (swell) blend(k, [0.94, 0.80, 0.73], onCord * 0.62);
    // below the cords: a dark, ringed tube
    const open = smooth(0.12, -0.3, o) * smooth(-9.7, -8.5, a - x * x * 0.075) * smooth(FR + 0.25, FR - 0.5, a);
    if (open > 0) { const deep = smooth(0, 2.6, -o); z = lerp(z, lerp(-1, -15, deep), open); const ring = 0.5 + 0.5 * Math.sin(a * 2.1 + deep * 1.4), g = lerp(0.52, 0.10 + 0.07 * ring, Math.sqrt(deep)); blend(k, [0.84, 0.42, 0.38], open); dark = lerp(dark, g, open); pit = open * smooth(0.1, 0.5, deep); } else pit = 0;
    // epiglottis: a leaf across the front, curled in laryngomalacia, a swollen ball in supraglottitis
    { const wide = omega ? 5.6 : ball ? 11 : 9.8, edge = (ball ? 5.6 : 12) + (omega ? -x * x * 0.17 : x * x * 0.032), t = smooth(edge - 0.6, edge + 0.9, a) * smooth(wide + 1.8, wide - 0.4, x), shade = smooth(edge - 3.4, edge - 0.2, a) * smooth(wide + 2, wide - 1, x) * (1 - t); dark *= 1 - 0.5 * shade;
      if (t > 0) { const up = ball ? 6 + 12 * Math.sqrt(Math.max(0, 1 - ((x / 12.6) ** 2 + ((a - 13) / 9.4) ** 2))) : 10.5 + 1.1 * smooth(edge + 1.6, edge + 0.3, a) - 0.05 * x * x * (omega ? 2.4 : 1) - Math.max(0, a - 14) * 0.7; z = lerp(z, Math.max(z, up), t); const c = ball ? [0.76, 0.10, 0.10] : [0.90, 0.58, 0.50]; blend(k, c, t); if (!ball) blend(k, RED, t * clamp(red - 0.2, 0, 0.7)); dark = lerp(dark, 1, t); } }
    // lesions on the surface
    if (has && open < 0.6) { const back = L.at === 'posterior', lx = (back ? vp : vp * Math.pow(clamp((FR - la) / 12.4, 0, 1), 0.9)), dx = x - lx, dy = a - la, C = rgb(L.colour).map((v) => v / 255), n = cell(x * 0.72 + 7, a * 0.72), n2 = noise(x * 1.7, a * 1.7 + 5); let h = 0, H = 0, C2 = C;
      if (kind === 'nodules') { h = bump(dx - 0.1, dy, 1.9); H = 1.5; C2 = [0.97, 0.90, 0.83]; } else if (kind === 'polyp') { h = bump(dx + 0.3, dy, 3.2); H = 4.6; C2 = [0.80, 0.27, 0.27]; } else if (kind === 'cyst') { h = bump(dx - 1.6, dy, 2.6); H = 2.3; C2 = [0.96, 0.86, 0.52]; } else if (kind === 'granuloma') { h = Math.max(bump(dx, dy - 1.2, 2.6), bump(dx, dy + 1.4, 2.5)); H = 4.8; C2 = [0.80, 0.30, 0.29]; }
      else if (kind === 'mass') { h = clamp(bump(dx - 1, dy + 0.6, 5.4) * 1.5, 0, 1) * (0.5 + 0.5 * n); H = 4.2; C2 = [lerp(0.66, 0.92, smooth(0.6, 0.8, n2)), lerp(0.17, 0.78, smooth(0.6, 0.8, n2)), lerp(0.18, 0.66, smooth(0.6, 0.8, n2))]; } else if (kind === 'papilloma') { h = clamp(bump(dx - 0.8, dy + 1.4, 6.6) * 1.9, 0, 1) * (0.25 + 0.75 * cell(x * 0.95 + 3, a * 0.95)); H = 3.6; C2 = [0.93, lerp(0.42, 0.68, cell(x * 0.95 + 3, a * 0.95)), lerp(0.40, 0.63, n2)]; } else if (kind === 'plaque') { const w = bump(dx - 2, dy / 1.55, 2.5) + 0.2 * (n - 0.5); h = smooth(0.12, 0.3, w); H = 0.55 + 0.5 * n2; C2 = [1.12, 1.1, 1.04]; }
      if (h > 0) { z += h * H * (1 - open); blend(k, C2, clamp(h * (kind === 'plaque' ? 1 : 2.6), 0, 1) * (1 - open)); if (kind === 'plaque') dark *= 1 - 0.25 * smooth(0.5, 0.2, h) * h; } }
    if (x > 15) z += (x - 15) * 1.4; if (a < -16) z += (-16 - a) * 0.9;
    c3[0] = k[0] * dark; c3[1] = k[1] * dark; c3[2] = k[2] * dark; return z;
  }
  function rebuild(t) {
    const cd = model.cords(draw, mode, t), sln = draw.gap === 'incomplete' && !draw.lesion && draw.cordR.phon === 'adducts' && draw.cordL.phon === 'adducts', st = { R: cd.R, L: cd.L, t, wave: strobe && mode === 'say', suck: mode === 'breathe' ? 0.5 + 0.5 * Math.sin(t * TAU / 3.6) : 0, slack: sln && mode === 'say' ? 'L' : null, low: sln && mode === 'say' ? 'L' : null }; const DX = 2 * W / NX, DY = (A1 - A0) / NY;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const k = (j * (NX + 1) + i) * 3, r = -W + i * DX, a = A0 + j * DY, tilt = st.slack ? (a < 0 ? -a * 0.09 : 0) : 0; pos[k] = r; pos[k + 1] = a; pos[k + 2] = field(r + tilt, a, st); clr[k] = c3[0]; clr[k + 1] = c3[1]; clr[k + 2] = c3[2]; dim[k / 3] = pit; }
    const row = (NX + 1) * 3; for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const k = (j * (NX + 1) + i) * 3, l = i ? k - 3 : k, r = i < NX ? k + 3 : k, u = j < NY ? k + row : k, d = j ? k - row : k, gx = (pos[r + 2] - pos[l + 2]) / (2 * DX), gy = (pos[u + 2] - pos[d + 2]) / (2 * DY), q = 1 / Math.sqrt(gx * gx + gy * gy + 1); const w = dim[k / 3]; nor[k] = lerp(-gx * q, 0, w); nor[k + 1] = lerp(-gy * q, 0.97, w); nor[k + 2] = lerp(q, 0.12, w); } // the shaft faces sideways, so the lens light does not flash off its floor
    geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = geo.attributes.color.needsUpdate = true;
  }
  S.tick = (now, dt) => {
    if (!draw) return false; if (!still) tm += dt; near += dt; if (near > 0.032 || still) { rebuild(tm); near = 0; }
    const k = 1 - Math.exp(-dt * 8); depth = lerp(depth, depthTo, k); look = [lerp(look[0], lookTo[0], k), lerp(look[1], lookTo[1], k)];
    const v = model.VIEWS[view], h = lerp(50, 25, depth), m = v.x * v.y < 0 ? -1 : 1; root.scale.x = m; // one reflection for the mirror view
    const up = v.y, right = v.x * m; S.camera.up.set(0, up, 0); const X = look[0] * 7 * right * 1, Y = look[1] * 7 * up; S.camera.position.set(X * 0.35, Y * 0.35 - 0.5, h); S.camera.lookAt(X, Y, 0); lamp.intensity = lerp(560, 235, depth);
    return !still || Math.abs(depth - depthTo) > 0.003 || Math.hypot(look[0] - lookTo[0], look[1] - lookTo[1]) > 0.003;
  };
  return {
    set(d, o) { draw = d; mode = o.mode; view = o.view; strobe = !!o.strobe; still = !!o.still; if (still) tm = 0.9; near = 1; S.live = !still; S.resize(); S.draw(); },
    depth(x) { depthTo = clamp(x, 0, 1); S.draw(); }, steer(x, y) { lookTo = [clamp(x, -1, 1), clamp(y, -1, 1)]; S.draw(); },
    where(r, a) { const v = new THREE.Vector3(r * root.scale.x, a, 2); S.camera.updateMatrixWorld(); v.project(S.camera); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; },
    resize: S.resize, dispose: S.dispose
  };
}

/* =====================================================================================================
   Nose, right side: the septum is on the examiner's right, the turbinates on the left. Depth runs along -z (mm).
   ===================================================================================================== */
const NOSE_MARKS = {
  nf_vestibule: [-3, 9, -5], nf_littles: [3.6, 9, -13], nf_inf_meatus: [-8.5, 5, -24], nf_post_septum: [3, 14, -58], nf_eustachian: [-15, 13, -83], nf_rosenmuller: [-13, 17, -91], nf_adenoid: [2, 27, -90],
  nu_mid_turb_medial: [-3.6, 25, -40], nu_sup_turb: [-4.6, 33, -55], nu_ser: [-2.4, 35, -68], nu_sphenoid: [-1, 32.4, -69.3], nm_axilla: [-5.6, 29, -30], nm_uncinate: [-9.4, 22, -33], nm_hiatus: [-10, 20, -38], nm_bulla: [-9.2, 24, -43]
};
// Where each landmark of the sculpted nose lies along the way in (z, mm) and how high, so a stop can be set before the model has arrived.
export const STOPS = { nf_vestibule: [-4, 9], nf_littles: [-13, 9], nf_inf_meatus: [-25, 2.4], nf_post_septum: [-60, 8], nf_eustachian: [-80.5, 12.6], nf_rosenmuller: [-90, 18], nf_adenoid: [-86.5, 25], nu_mid_turb_medial: [-40, 25], nu_sup_turb: [-55, 34], nu_ser: [-67, 36.5], nu_sphenoid: [-69, 32.7], nm_axilla: [-28.5, 33.5], nm_uncinate: [-34, 20.5, -19.5], nm_hiatus: [-37.4, 19.2, -27.5], nm_bulla: [-39.6, 23.6, -27.2] };
export function noseView(canvas) {
  const V = sculpted(canvas, 66, 'smd_otos_nose', 'nose', (S) => import('./otos-nose.mjs').then((m) => m.sculptedNose(S)), (S) => noseField(canvas, S)), go = V.visit;
  V.visit = (id, stand) => { const d = go(id, stand), p = STOPS[id]; return d != null ? d : clamp((11 - (p[2] || p[0] + (stand || (p[1] > 28 ? 19 : 15)))) / 75, 0, 1); };
  return V;
}
function noseField(canvas, made) {
  const S = made || stage(canvas, 62, '#0a0303'), root = new THREE.Group(); S.scene.add(root); const lamp = lensLight(S, 420, 120);
  let depth = 0, depthTo = 0, y = 9, yTo = 9, x = -2.6, xTo = -2.6, look = [0, 0], lookTo = [0, 0], target = null, side = 'R', sept = 0, spur = 0;
  const M = (geo, mat, px, py, pz, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.scale.set(sx, sy, sz); root.add(m); return m; };
  const devAt = (yy, z) => sept * 6.2 * Math.exp(-(((yy - 17) / 12) ** 2 + ((z + 28) / 15) ** 2)) + spur * 9 * Math.exp(-(((yy - 6) / 2.6) ** 2 + ((z + 36) / 9) ** 2));
  function build(d) {
    clear(root); const L = d.lesion, mine = L && (L.side === 'both' || L.side === side), size = mine ? L.size : 0; sept = d.septum * (side === 'R' ? 1 : -0.35); spur = mine && L.kind === 'spur' ? L.size : 0;
    const haem = mine && L.kind === 'haematoma' ? L.size : 0, hole = L && L.kind === 'perforation', pink = mucosa('#d98f88', '#b45a57', '#a92f36', 1.3, 41, 3, 2);
    // the passage: a tall narrow tube, open at the back
    const P = [], U = [], C = [], I = [], NZ = 90, NT = 84, N = rng(3), p0 = N() * 6;
    for (let i = 0; i <= NZ; i++) { const z = 8 - 78 * i / NZ, ves = smooth(-9, 2, z); for (let j = 0; j <= NT; j++) { const a = j / NT * TAU, ca = Math.cos(a), sa = Math.sin(a), h = lerp(lerp(20.5, 13, smooth(-14, 0, z)), 10.5, smooth(-67.5, -70, z) * 0.02), cy = lerp(lerp(19, 12, smooth(-14, 0, z)), 13, smooth(-67.5, -70, z) * 0.02), yy = cy + Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * h, top = 1 - 0.55 * smooth(cy, cy + h, yy); let xx = ca > 0 ? 4.4 * Math.pow(ca, 0.35) * lerp(1, 0.9, 1 - top) : -(ves > 0 ? lerp(12.6, 8.5, ves) : 12.6) * Math.pow(-ca, 0.45) * top; xx += 0.16 * Math.sin(yy * 0.5 + z * 0.13 + p0) + 0.07 * Math.sin(z * 0.31 + yy * 0.2); if (ca > 0) { const w = smooth(0, 0.5, ca); xx -= w * devAt(yy, z); if (haem) xx -= w * haem * 7.2 * Math.exp(-(((yy - 12) / 9) ** 2 + ((z + 15) / 9) ** 2)); } P.push(xx, yy, z); U.push(j / NT * 2, z / 30); const k = ves; C.push(1, lerp(1, 0.86, k), lerp(1, 0.74, k)); if (haem && ca > 0.2) { const q = Math.exp(-(((yy - 12) / 9) ** 2 + ((z + 15) / 9) ** 2)); C[C.length - 3] = lerp(1, 0.62, q); C[C.length - 2] = lerp(1, 0.24, q); C[C.length - 1] = lerp(1, 0.36, q); } if (mine && L.kind === 'bleed' && ca > 0.2) { const q = clamp(1.3 * Math.exp(-(((yy - 9) / 3.4) ** 2 + ((z + 13) / 3.6) ** 2)), 0, 1); C[C.length - 3] = lerp(1, 0.86, q); C[C.length - 2] = lerp(1, 0.1, q); C[C.length - 1] = lerp(1, 0.12, q); } } }
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + NT + 1; if (hole) { const px = P[a * 3], py = P[a * 3 + 1], pz = P[a * 3 + 2]; if (px > 2.5 && ((py - 13) / 5.2) ** 2 + ((pz + 17) / 5.6) ** 2 < 1) continue; } I.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    root.add(new THREE.Mesh(g, wet({ map: pink, vertexColors: true })));
    if (hole) { M(new THREE.TorusGeometry(5.3, 0.5, 12, 44), wet({ color: '#b04a45' }), 3.9, 13, -17, 1, 1, 1).rotation.y = Math.PI / 2; M(new THREE.PlaneGeometry(26, 30), wet({ map: mucosa('#c97b75', '#94423f', '#a92f36', 1, 47) }), 15, 14, -17).rotation.y = -Math.PI / 2; const t2 = M(new THREE.SphereGeometry(1, 30, 20), wet({ map: pink }), 13, 9, -20, 3.6, 4.6, 14); t2.rotation.y = 0.1; }
    // turbinates: scrolls hanging from the side wall, a little lumpy
    const tb = (cx, cy, cz, rx, ry, rz, seed, dr) => { const geo = lump(1, 0.1, seed, 44), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getZ(i), dy = p.getY(i); p.setX(i, p.getX(i) + (dy < 0 ? -0.35 * dy * dy : 0)); p.setY(i, dy - 0.18 * v * v * dr); } geo.computeVertexNormals(); return M(geo, wet({ map: mucosa('#d8837f', '#a84a4b', '#a2262e', 1.4, seed + 50, 2, 1), clearcoat: 0.95 }), cx, cy, cz, rx, ry, rz); };
    const big = mine && L.kind === 'turbinate' ? 1 + L.size * 0.75 : 1;
    tb(-9.2 + (big - 1) * 2.6, 9.4, -37, 4.4 * big, 5.4 * big, 26, 5, 0); tb(-6.2, 26, -45, 2.7, 6.8, 18, 6, 0.4); tb(-6, 34, -58, 1.9, 3.1, 9, 7, 0.3);
    M(lump(1, 0.1, 9), wet({ map: pink }), -11.4, 24, -43, 2.6, 3, 4); M(lump(1, 0.08, 10), wet({ map: pink }), -11.6, 21, -33, 2, 4.6, 2.2); // ethmoid bulla, uncinate process
    // face of the sphenoid with its opening, above the arch of the choana, then the nasopharynx
    { const sh = new THREE.Shape(); sh.moveTo(-14, 44); sh.lineTo(6, 44); sh.lineTo(6, 20); sh.quadraticCurveTo(-3.5, 29.5, -14, 20); sh.closePath(); const o = new THREE.Path(); o.absellipse(-1, 32.4, 1.25, 1.9, 0, TAU, true); sh.holes.push(o); const f = M(new THREE.ShapeGeometry(sh, 24), wet({ map: mucosa('#d98f88', '#b45a57', '#a92f36', 1, 48) }), 0, 0, -69.4), u = f.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 22, u.getY(i) / 22); M(new THREE.TorusGeometry(1.5, 0.42, 12, 30), wet({ color: '#c8736c' }), -1, 32.4, -69.3, 0.86, 1.25, 1); M(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0x160606 }), -1, 32.4, -71.5); }
    const np = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32, 0, TAU, 0, Math.PI * 0.5), wet({ map: mucosa('#d68b83', '#a9524f', '#a92f36', 1.4, 44, 3, 3), side: THREE.DoubleSide })); np.rotation.x = -Math.PI / 2; np.scale.set(20, 26, 23); np.position.set(4, 13, -72.5); root.add(np);
    [-1, 1].forEach((k) => { const ex = 4 + k * 18.2, tor = new THREE.Mesh(new THREE.TorusGeometry(3.3, 1.5, 16, 40, Math.PI * 1.35), wet({ map: pink })); tor.position.set(ex, 13, -84); tor.rotation.set(0, k * -1.05, -0.5); tor.scale.set(1, 1.15, 1.2); root.add(tor); M(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: 0x2a0b0b, roughness: 1 }), ex + k * 0.4, 12.4, -84, 1.5, 2.3, 2); M(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: 0x4a1a19, roughness: 0.9 }), 4 + k * 15.4, 17, -92.4, 1.5, 4.6, 1.6); });
    const ad = mine && L.kind === 'adenoid' ? 1 + L.size * 1.5 : 0.62; for (let i = -3; i <= 3; i++) M(lump(1, 0.12, 80 + i), wet({ map: mucosa('#dc9a93', '#b05a57', '#a92f36', 1, 60 + i) }), 4 + i * 2.2 * Math.sqrt(ad), 27.5 - Math.abs(i) * 0.9 - ad * 3.3, -91.5 + ad * 2.6, 2.15 * Math.sqrt(ad), 5.6 * ad, 2.5 * ad);
    const hr = [], H = rng(6); for (let i = 0; i < 70; i++) { const z = 5 - H() * 9, a = H() * TAU, X = -3 + Math.cos(a) * 6.2, Y = 12 + Math.sin(a) * 11; hr.push(X, Y, z, X * 0.6 - 1, lerp(Y, 12, 0.35), z + 2 + H() * 2); } const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hr, 3)); root.add(new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0x3a241c, transparent: true, opacity: 0.6 })));
    if (mine) { const Q = rng(9), c0 = L.colour, jelly = () => new THREE.MeshPhysicalMaterial({ map: mucosa(mix(c0, '#b9ab8c', 0.55), mix(c0, '#8f7c5e', 0.6), '#a9605a', 1, 70), roughness: 0.16, clearcoat: 1, transparent: true, opacity: 0.95 });
      if (L.kind === 'polyps') [[-4.4, 18, -27, 3.1], [-2.9, 14.4, -31, 3.3], [-5.6, 21, -33, 2.8], [-2.4, 19.6, -36, 3.2], [-5, 13.5, -36, 2.6]].forEach(([a, b, c, r], i) => M(lump(r, 0.07, 90 + i), jelly(), a, b, c, 0.95, 1.2, 1.15));
      if (L.kind === 'ac_polyp') { M(lump(6.4, 0.06, 95), jelly(), -1.5, 12, -68, 1, 1.25, 1.2); M(lump(1.6, 0.05, 96), jelly(), -5.4, 17, -52, 0.8, 0.8, 7); }
      if (L.kind === 'pus') { for (let i = 0; i < 16; i++) M(lump(0.9 + Q() * 0.9, 0.2, 100 + i, 14), wet({ color: '#e3cd62', roughness: 0.18, clearcoat: 1 }), -8.3 + Q() * 1.6, 19.6 - i * 0.62, -31 - Q() * 5, 1, 1.5, 1); }
      if (L.kind === 'bleed') { for (let i = 0; i < 12; i++) M(lump(0.55 + 0.3 * Q(), 0.1, 110 + i, 12), wet({ color: '#a80f18', roughness: 0.1, clearcoat: 1 }), 4 - i * 0.05, 8.6 - i * 0.62, -13 + Q() * 0.9, 0.5, 1.5, 0.9); M(lump(1.2, 0.3, 125, 18), wet({ color: '#8c0c14', roughness: 0.12, clearcoat: 1 }), 3.7, 9.3, -13, 0.5, 1, 1); }
      if (L.kind === 'papilloma') for (let i = 0; i < 24; i++) M(lump(1.2 + Q() * 1.3, 0.25, 130 + i, 16, 5), wet({ map: mucosa('#cf8a86', '#a04e50', '#a92f36', 0.8, 71) }), -5.6 + Q() * 4.6, 13 + Q() * 11, -28 - Q() * 9);
      if (L.kind === 'angiofibroma') { M(lump(9.4, 0.13, 140, 46, 2.2), wet({ map: mucosa('#a52a3a', '#5f0f1c', '#e25a5f', 2, 72, 2, 2), clearcoat: 1 }), 0, 14, -80, 1.05, 1.15, 1); M(lump(4.4, 0.13, 141, 30, 2.2), wet({ map: mucosa('#a52a3a', '#5f0f1c', '#e25a5f', 2, 73), clearcoat: 1 }), -3, 11, -66, 0.9, 1.3, 1.3); }
      if (L.kind === 'npc_mass') for (let i = 0; i < 20; i++) M(lump(1.5 + Q() * 1.9, 0.35, 150 + i, 18, 3), wet({ map: mucosa('#b5605f', '#74302f', '#d9474a', 1.4, 74) }), -13 + Q() * 9, 14 + Q() * 10, -91 + Q() * 3.5);
    }
    root.scale.x = side === 'L' ? -1 : 1;
  }
  S.tick = (t, dt) => {
    const k = 1 - Math.exp(-dt * 5), q = 1 - Math.exp(-dt * 9), d0 = depth; depth = lerp(depth, depthTo, k); y = lerp(y, yTo, k); x = lerp(x, xTo, k); look = [lerp(look[0], lookTo[0], q), lerp(look[1], lookTo[1], q)];
    const z = lerp(11, -64, depth), m = side === 'L' ? -1 : 1, inside = smooth(6, -12, z), px = lerp(-3, x, inside) - devAt(y, z - 4) * 0.55; S.camera.position.set(px * m, lerp(12, y, inside), z);
    const T = target ? target : [px + 0 + look[0] * 14 * m, lerp(12.5, y + 1, inside) + look[1] * 14, z - 22]; S.look = S.look || new THREE.Vector3(...T).setX(T[0] * m); S.look.lerp(new THREE.Vector3(T[0] * m, T[1], T[2]), target ? k : Math.max(k, q)); S.camera.lookAt(S.look); lamp.position.z = 7; lamp.intensity = lerp(260, 300, inside);
    return Math.abs(d0 - depth) > 0.0004 || Math.abs(y - yTo) > 0.02 || Math.hypot(look[0] - lookTo[0], look[1] - lookTo[1]) > 0.003 || S.look.distanceTo(new THREE.Vector3(T[0] * m, T[1], T[2])) > 0.05;
  };
  const ROUTE = { 'nose-floor': [6.2, -1.6], 'nose-middle': [18, -2.6], 'nose-upper': [31, -0.4] };
  return {
    set(d, o) { side = o.side; build(d); S.look = null; S.resize(); S.draw(); }, route(r) { [yTo, xTo] = ROUTE[r]; S.draw(); },
    depth(v) { depthTo = clamp(v, 0, 1); target = null; S.draw(); }, steer(a, b) { lookTo = [clamp(a, -1, 1), clamp(b, -1, 1)]; target = null; S.draw(); },
    // Fly to a landmark: stop in front of it and turn towards it. Returns the new depth (0 to 1).
    visit(id, stand) { const p = NOSE_MARKS[id]; target = p; lookTo = [0, 0]; depthTo = clamp((11 - (p[2] + (stand || (p[1] > 28 ? 19 : 15)))) / 75, 0, 1); S.draw(); return depthTo; },
    where(id) { const p = NOSE_MARKS[id], v = new THREE.Vector3(p[0] * (side === 'L' ? -1 : 1), p[1], p[2]); S.camera.updateMatrixWorld(); v.project(S.camera); return v.z < 1 ? { x: (v.x + 1) / 2, y: (1 - v.y) / 2 } : null; },
    snap() { for (let i = 0; i < 90; i++) S.tick(0, 0.05); S.draw(); }, resize: S.resize, dispose: S.dispose
  };
}

/* =====================================================================================================
   The patient on a couch. A step {yaw, pitch, body} is the one in otos/vertigo/manoeuvres.json.
   ===================================================================================================== */
export function patientView(canvas, dark) {
  const S = stage(canvas, 30, dark ? '#0d1d23' : '#f0f4f4'), V3 = THREE.Vector3; S.renderer.toneMapping = THREE.NoToneMapping;
  S.scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x27454c : 0xb9c8c6, dark ? 1.9 : 2.2)); const sun = new THREE.DirectionalLight(0xfff4e6, dark ? 1.7 : 1.9); sun.position.set(3, 6, 5); S.scene.add(sun);
  const mat = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), skin = mat('#c98f6b', 0.6), shirt = mat(dark ? '#3f8f86' : '#2f8478'), trousers = mat(dark ? '#4a5f68' : '#50656d'), hair = mat('#2a211d', 0.9), pad = mat(dark ? '#2b444c' : '#c6d3d2', 0.9), frame = mat(dark ? '#17282e' : '#9fb0b0');
  const cap = (r, l, m) => new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 8, 24), m), ball = (r, m, sx = 1, sy = 1, sz = 1) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 26), m); b.scale.set(sx, sy, sz); return b; }, put = (p, m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); p.add(m); return m; };
  const couch = new THREE.Group(); put(couch, new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.14, 0.86), pad), 0.2, -0.16, 0); put(couch, new THREE.Mesh(new THREE.BoxGeometry(2, 0.07, 0.8), frame), 0.2, -0.26, 0); [[-0.65, 1], [1.05, 1], [-0.65, -1], [1.05, -1]].forEach(([a, b]) => put(couch, cap(0.03, 0.4, frame), a, -0.52, b * 0.32)); S.scene.add(couch);
  // local axes: x to the patient's right, y to the crown, -z to the front
  const trunk = new THREE.Group(), neck = new THREE.Group(), head = new THREE.Group(), legs = new THREE.Group(); S.scene.add(trunk, legs); trunk.add(neck); neck.position.set(0, 0.6, 0); neck.add(head);
  const chest = ball(0.2, shirt, 1, 1.55, 0.66); put(trunk, chest, 0, 0.3, 0); put(trunk, ball(0.17, shirt, 1.02, 1.2, 0.72), 0, 0.1, 0); put(trunk, cap(0.075, 0.3, shirt), 0, 0.49, 0, 0, 0, Math.PI / 2); put(trunk, cap(0.058, 0.1, skin), 0, 0.6, 0);
  [1, -1].forEach((k) => { put(trunk, cap(0.053, 0.22, shirt), k * 0.235, 0.36, -0.01, 0, 0, k * 0.12); put(trunk, cap(0.043, 0.2, skin), k * 0.235, 0.14, -0.09, 0.7, 0, k * -0.12); put(trunk, ball(0.048, skin, 0.8, 1.2, 0.6), k * 0.2, 0.04, -0.2); });
  put(head, ball(0.118, skin, 0.86, 1.12, 1), 0, 0.17, 0); put(head, ball(0.075, skin, 0.86, 0.8, 0.8), 0, 0.085, -0.045); put(head, ball(0.123, hair, 0.89, 1.03, 0.98), 0, 0.2, 0.022); put(head, new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.062, 14), skin), 0, 0.155, -0.122, -0.35);
  [1, -1].forEach((k) => { put(head, ball(0.031, skin, 0.4, 1.1, 0.75), k * 0.103, 0.16, 0.008); put(head, ball(0.0155, mat('#fbfaf6', 0.3), 1.25, 0.8, 0.6), k * 0.039, 0.185, -0.105); put(head, ball(0.0082, mat('#33231a', 0.2)), k * 0.039, 0.185, -0.1125); put(head, cap(0.0045, 0.03, hair), k * 0.04, 0.212, -0.108, 0, 0, Math.PI / 2 + k * 0.12); }); put(head, cap(0.0042, 0.034, mat('#8f4c40')), 0, 0.105, -0.106, 0, 0, Math.PI / 2);
  const mark = put(head, ball(0.017, mat('#42cdb5', 0.4)), 0.128, 0.16, 0.008); mark.visible = false;
  [1, -1].forEach((k) => { put(legs, cap(0.085, 0.34, trousers), k * 0.095, -0.27, 0); put(legs, cap(0.066, 0.36, trousers), k * 0.095, -0.7, 0); put(legs, ball(0.06, frame, 0.8, 0.7, 1.5), k * 0.095, -0.95, -0.05); }); put(legs, ball(0.165, trousers, 1.05, 0.75, 0.75), 0, -0.02, 0);
  const basis = (r, s) => { const f = new V3().crossVectors(s, r); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, s, f.negate())); }, v = (a, b, c) => new V3(a, b, c);
  // world: x towards the feet end, y up, z towards the camera side. A sitting patient faces the feet end.
  const BODY = { sitting: basis(v(0, 0, 1), v(0, 1, 0)), supine: basis(v(0, 0, 1), v(-1, 0, 0)), prone: basis(v(0, 0, -1), v(-1, 0, 0)), 'side-right': basis(v(0, -1, 0), v(-1, 0, 0)), 'side-left': basis(v(0, 1, 0), v(-1, 0, 0)) };
  const D = Math.PI / 180, headQ = (s) => new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), -s.yaw * D).multiply(new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), s.pitch * D)); let from, to, t = 1, dur = 1;
  const apply = (k) => { const e = k * k * (3 - 2 * k), q = from.b.clone().slerp(to.b, e); trunk.quaternion.copy(q); legs.quaternion.copy(from.l.clone().slerp(to.l, e)); head.quaternion.copy(from.h.clone().slerp(to.h, e)); trunk.position.y = legs.position.y = lerp(from.y, to.y, e); };
  const state = (s) => ({ b: BODY[s.body].clone(), l: (s.body === 'sitting' ? BODY.supine : BODY[s.body]).clone(), h: headQ(s), y: /side/.test(s.body) ? 0.13 : 0.06 });
  const aim = (k) => { S.camera.position.set(0.45, 1.8, 3.05 * k); S.camera.lookAt(0.12, 0.27, 0); sun.position.z = 5 * k; }; aim(1); from = to = state({ yaw: 0, pitch: 0, body: 'sitting' }); apply(1);
  S.tick = (n, dt) => { if (t >= 1) return false; t = Math.min(1, t + dt / dur); apply(t); return t < 1; };
  return {
    pose(s, instant) { from = { b: trunk.quaternion.clone(), l: legs.quaternion.clone(), h: head.quaternion.clone(), y: trunk.position.y }; to = state(s); dur = s.body === 'sitting' && s.pitch === 0 && s.yaw ? 0.7 : 1.15; t = instant ? 1 : 0; if (instant) apply(1); S.draw(); },
    // The tested ear is marked and the camera stands on that side, so the left is the mirror of the right.
    ear(side) { mark.visible = !!side; mark.position.x = side === 'L' ? -0.128 : 0.128; aim(side === 'L' ? -1 : 1); S.draw(); }, facing() { trunk.updateWorldMatrix(true, true); return v(0, 0, -1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion())); }, resize: S.resize, dispose: S.dispose
  };
}
