/* The inner ear of the Vertigo Lab: a see-through right labyrinth (sculpted by tools/patient/labyrinth.py to the canal planes of
   otos-models/vertigo.js), held as the patient's head is held, with loose crystals that lie where the model says they lie.
   Axes of the model: x to the patient's right, y to the front, z to the crown. The left ear is its mirror image. */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';
import { dress, detailCanvas } from './tissue-core.mjs';
const V = (x, y, z) => new THREE.Vector3(x, y, z), D = Math.PI / 180, K = 1.12;
let file = null;
const load = (url) => (file = file || url.then((u) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(u)).catch((e) => { file = null; throw e; }));

/* What floats inside the bone: the membranous labyrinth and its nerves, grown along the curves the shell was sculpted to (labyrinth.py).
   Ducts are a third as wide as their canal and swell at the ampulla, by the utricle; the cochlear duct climbs two and a half turns. */
const R2 = Math.SQRT1_2, C30 = Math.cos(Math.PI / 6);
function worm(pts, rad, seg = 14) { // a tube whose width changes along its way
  const c = new THREE.CatmullRomCurve3(pts), n = pts.length * 4, f = c.computeFrenetFrames(n, false), P = [], I = [], L = pts.length - 1;
  for (let i = 0; i <= n; i++) { const t = i / n, p = c.getPoint(t), k = Math.min(L - 1e-6, t * L), a = Math.floor(k), w = rad[a] + (rad[a + 1] - rad[a]) * (k - a); for (let j = 0; j < seg; j++) { const q = j / seg * Math.PI * 2; P.push(...p.clone().addScaledVector(f.normals[i], Math.cos(q) * w).addScaledVector(f.binormals[i], Math.sin(q) * w).toArray()); if (i < n) { const x = i * seg + j, y = i * seg + (j + 1) % seg; I.push(x, y, x + seg, y, y + seg, x + seg); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function inside() {
  const out = new THREE.Group(), tile = new THREE.CanvasTexture(detailCanvas()); tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  const add = (g, kind, extra) => { const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([1, 0, 0.5, 1], i * 4); g.setAttribute('lit', new THREE.BufferAttribute(a, 4)); const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.2, side: THREE.DoubleSide, ...extra }); dress(THREE, m, kind, tile, { kind, unit: 1.6 }); const x = new THREE.Mesh(g, m); x.renderOrder = 1; out.add(x); return x; };
  const arc = (c, u, w, a, q = 1.03) => c.clone().addScaledVector(u, Math.cos(a * D) * q).addScaledVector(w, Math.sin(a * D) * q), run = (c, u, w, a, b, amp, first, last) => { const P = [], W = []; first.forEach((x) => { P.push(x); W.push(0.06); }); for (let i = 0, n = 34; i <= n; i++) { const q = a + (b - a) * i / n; P.push(arc(c, u, w, q)); W.push(0.052 + 0.088 * Math.exp(-(((q - amp) / 12) ** 2))); } last.forEach((x) => { P.push(x); W.push(0.07); }); return worm(P, W); };
  const UP = V(R2, -R2, 0), Z = V(0, 0, 1), UH = V(1, 0, 0), WH = V(0, C30, 0.5), UA = V(R2, R2, 0).multiplyScalar(0.98), CA = V(-0.02, 0.12, 1.18), CP = UP.clone().multiplyScalar(K), CH = UH.clone().multiplyScalar(K), crus = V(0.10, -0.30, 0.62), soft = { emissive: 0x2c141c, transparent: true, opacity: 0.66, side: THREE.FrontSide };
  add(run(CP, UP, Z, -122, 130, -112, [V(0.10, -0.02, -0.20)], [V(0.15, -0.33, 0.72), crus, V(0.03, -0.14, 0.24)]), 'membrane', soft); add(run(CH, UH, WH, 114, -136, 108, [V(0.12, 0.18, 0.10)], [V(0.12, -0.28, -0.08), V(0.02, -0.14, 0.0)]), 'membrane', soft); add(run(CA, UA, Z, -38, 208, -32, [V(0.16, 0.22, 0.20), V(0.40, 0.50, 0.42)], [V(0.05, -0.31, 0.76), crus]), 'membrane', soft);
  const ball = (c, s) => { const g = new THREE.SphereGeometry(1, 40, 26); g.scale(...s); g.translate(...c); add(g, 'membrane', soft); }; ball([0.01, -0.05, 0.06], [0.21, 0.33, 0.20]); ball([0.03, 0.34, -0.26], [0.16, 0.17, 0.17]);
  const ax = V(0.62, 0.66, -0.18).normalize(), e1 = ax.clone().cross(Z).normalize(), e2 = ax.clone().cross(e1), c0 = V(-0.10, 1.02, -0.62), co = [], cw = [], lam = [], li = []; // the cochlea, as the shell winds
  for (let i = 0; i <= 90; i++) { const f = i / 90, t = f * 5 * Math.PI + 2.2, rad = 0.66 * (1 - f) ** 0.95 + 0.07, d = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)), at = c0.clone().addScaledVector(ax, 0.86 * f); co.push(at.clone().addScaledVector(d, rad * 1.05)); cw.push((0.075 * (1 - f) + 0.032) * Math.min(1, 0.15 + i / 4, 0.15 + (90 - i) / 4)); lam.push(...at.clone().addScaledVector(d, Math.max(0.05, rad - 0.17 * (1 - f) - 0.06)).toArray(), ...at.clone().addScaledVector(d, rad).toArray()); if (i < 90) li.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  add(worm(co, cw), 'membrane', soft); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lam, 3)); lg.setIndex(li); lg.computeVertexNormals(); add(lg, 'bone', { opacity: 0.85, transparent: true });
  const nerve = (pts, a, b) => add(worm(pts.map((x) => V(...x)), pts.map((_, i) => a + (b - a) * i / (pts.length - 1)), 12), 'nerve', { emissive: 0x1a1204 }), j = [-0.55, 0.10, 0.02], meet = [-0.95, 0.16, -0.08], end = [-1.55, 0.20, -0.10], ap = arc(CP, UP, Z, -118), ah = arc(CH, UH, WH, 112), aa = arc(CA, UA, Z, -36);
  nerve([ap.toArray(), [0.02, -0.30, -0.62], [-0.34, -0.10, -0.30], j, meet, end], 0.035, 0.085); nerve([ah.toArray(), [0.10, 0.44, 0.42], [-0.24, 0.30, 0.30], j, meet, end], 0.032, 0.085); nerve([aa.toArray(), [0.30, 0.50, 0.56], [-0.18, 0.30, 0.38], j, meet, end], 0.032, 0.085); nerve([[-0.12, -0.06, 0.02], [-0.32, 0.02, 0.04], j, meet, end], 0.05, 0.085);
  nerve([c0.clone().addScaledVector(ax, 0.62).toArray(), c0.clone().addScaledVector(ax, 0.2).toArray(), c0.clone().addScaledVector(ax, -0.12).toArray(), [-0.52, 0.66, -0.46], [-0.95, 0.34, -0.26], [-1.55, 0.26, -0.18]], 0.045, 0.10);
  return out;
}

/* G: a studio() of specialty-patient.mjs. o: {canvas, read: () => {nose, crown}, side: () => 1 or -1 (which side the camera stands),
   canals: CANALS of the model, words: {cupula, out}, file: promise of the model's address}. */
export async function canalView(G, o) {
  const g = (await load(o.file)).scene, src = []; g.traverse((m) => { if (m.isMesh) src.push(m); }); if (G.dead) return null;
  const scene = new THREE.Scene(), ear = new THREE.Group(), head = new THREE.Group(); scene.environment = G.scene.environment; scene.environmentIntensity = 0.75; scene.add(head); head.add(ear);
  const sun = new THREE.DirectionalLight(0xffffff, 1.7); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x9fb7b8, 0.7));
  // Glass in two passes, the far wall first. The canal in question is tinted; the edge is brighter, as a real tube is.
  const shell = (side, op) => { const m = new THREE.MeshPhysicalMaterial({ color: '#f2d9c0', roughness: 0.16, clearcoat: 0.6, transparent: true, opacity: op, side, depthWrite: side === THREE.FrontSide, vertexColors: false });
    m.onBeforeCompile = (s) => { s.uniforms.uPick = pick; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCanal; varying vec3 vCanal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCanal = aCanal.rgb;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPick; varying vec3 vCanal;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat pk = clamp(dot(vCanal, uPick), 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.66, 0.60), pk * 0.75);').replace('#include <opaque_fragment>', 'float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2); diffuseColor.a = clamp(diffuseColor.a * mix(1.25, 0.8, pk) + rim * 0.55, 0.0, 0.96);\n#include <opaque_fragment>'); }; return m; };
  const pick = { value: V(1, 0, 0) };
  src.forEach((m) => { const geo = m.geometry.clone(); geo.setAttribute('aCanal', geo.attributes.color || geo.attributes.color_0); [[THREE.BackSide, 0.20], [THREE.FrontSide, 0.10]].forEach(([s, op], i) => { const x = new THREE.Mesh(geo, shell(s, op)); x.applyMatrix4(m.matrixWorld); x.renderOrder = i * 2; ear.add(x); }); });
  ear.add(inside());
  const gel = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 18), new THREE.MeshPhysicalMaterial({ color: '#f0a93a', roughness: 0.35, transmission: 0, clearcoat: 0.6 })); gel.scale.set(0.95, 0.95, 0.24); gel.renderOrder = 1; ear.add(gel);
  const crystals = new THREE.Group(), chalk = new THREE.MeshStandardMaterial({ color: '#fffdf6', roughness: 0.55, emissive: '#6b675c', flatShading: true }); let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.03 + rnd() * 0.03, 0), chalk); c.scale.set(1, 1.7, 0.8); c.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); c.userData = { a: (rnd() - 0.5) * 17, r: rnd() * 0.075, q: rnd() * 6.28 }; crystals.add(c); } crystals.renderOrder = 1; crystals.children.forEach((c) => { c.renderOrder = 1; }); ear.add(crystals);
  const st = { canal: 'p', ear: 'R', a: -90, from: -90, to: -90, out: false, k: 1 };
  const at = (a, r = 1) => { const c = o.canals[st.canal], u = V(...c.u), w = V(...c.w); return u.clone().multiplyScalar(K + Math.cos(a * D) * r).addScaledVector(w, Math.sin(a * D) * r); };
  function place() {
    const c = o.canals[st.canal], e = st.k * st.k * (3 - 2 * st.k), a = st.from + (st.to - st.from) * e; st.a = a; const n = V(...c.u).cross(V(...c.w)), done = st.out && st.k > 0.75, f = done ? (st.k - 0.75) * 4 : 0;
    crystals.children.forEach((q) => { const t = q.userData, p = at(a + t.a), rad = V(...c.u).multiplyScalar(Math.cos((a + t.a) * D)).addScaledVector(V(...c.w), Math.sin((a + t.a) * D)); p.addScaledVector(rad, Math.cos(t.q) * t.r).addScaledVector(n, Math.sin(t.q) * t.r); if (f) p.lerp(V(Math.cos(t.q) * 0.2, -0.05 + t.a * 0.014, -0.2 + t.r), f); q.position.copy(p); });
    const g0 = at(c.cupula), tan = V(...c.u).multiplyScalar(-Math.sin(c.cupula * D)).addScaledVector(V(...c.w), Math.cos(c.cupula * D)); gel.position.copy(g0); gel.quaternion.setFromUnitVectors(V(0, 0, 1), tan.normalize());
  }
  const mid = V(0.45, 0.12, 0.12);
  const v = G.view(o.canvas, (asp) => { const k = o.side(), c = mid.clone(); c.x *= ear.scale.x; const t = c.applyQuaternion(head.quaternion), d = V(0.62, 0.95, 2.72 * k).normalize().multiplyScalar(9.2 * Math.max(1, 1.35 / asp)); return { from: t.clone().add(d), at: t, fov: 26, key: t.clone().add(V(-3, 7, 4 * k)) }; }, {
    scene, hide: () => {}, before: (c) => { const r = o.read(), f = V(...r.nose), u = V(...r.crown), rt = V(0, 0, 0).crossVectors(f, u); head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(rt, f, u)); ear.scale.x = st.ear === 'L' ? -1 : 1; sun.position.copy(c.key).sub(c.at); head.updateMatrixWorld(true); },
    // The two words sit beside the places they name.
    over: (g2, w, h, cam) => { const c = o.canals[st.canal]; g2.font = `600 ${Math.round(h * 0.052)}px Inter, system-ui, sans-serif`; g2.textBaseline = 'middle'; [[o.words.cupula, c.cupula, 1.32], [o.words.out, c.exit, 1.36]].forEach(([word, a, r]) => { const p = ear.localToWorld(at(a, r)).project(cam), x = (p.x * 0.5 + 0.5) * w, y = (0.5 - p.y * 0.5) * h, tw = g2.measureText(word).width, m = h * 0.03, bx = Math.max(4, Math.min(w - tw - 2 * m - 4, x < w / 2 ? x - tw - 2 * m : x)); g2.fillStyle = 'rgba(9,24,29,.78)'; g2.beginPath(); if (g2.roundRect) g2.roundRect(bx, y - h * 0.045, tw + 2 * m, h * 0.09, h * 0.03); else g2.rect(bx, y - h * 0.045, tw + 2 * m, h * 0.09); g2.fill(); g2.fillStyle = '#eaf3f2'; g2.fillText(word, bx + m, y + 1); }); }
  });
  place();
  return {
    view: v, scene,
    // s: {canal: p, h or h-front; ear: R or L; a: angle; out}. jump: no movement.
    set(s, jump) { const same = s.canal === st.canal && s.ear === st.ear; st.canal = s.canal; st.ear = s.ear; st.from = same && !jump ? st.a : s.a; const c = o.canals[s.canal]; st.to = s.out ? c.exit : s.a; st.out = !!s.out; st.k = jump || !same ? 1 : 0; pick.value.set(s.canal === 'p' ? 1 : 0, s.canal === 'p' ? 0 : 1, 0); place(); G.draw(); },
    tick(dt) { if (st.k >= 1) return false; st.k = Math.min(1, st.k + dt / 2.2); place(); return true; }, state: () => ({ ...st })
  };
}
