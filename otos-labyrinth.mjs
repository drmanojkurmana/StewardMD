/* The inner ear of the Vertigo Lab: a see-through right labyrinth (sculpted by tools/patient/labyrinth.py to the canal planes of
   otos-models/vertigo.js), held as the patient's head is held, with loose crystals that lie where the model says they lie.
   Axes of the model: x to the patient's right, y to the front, z to the crown. The left ear is its mirror image. */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), D = Math.PI / 180, K = 1.12;
let file = null;
const load = (url) => (file = file || url.then((u) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(u)).catch((e) => { file = null; throw e; }));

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
  src.forEach((m) => { const geo = m.geometry.clone(); geo.setAttribute('aCanal', geo.attributes.color || geo.attributes.color_0); [[THREE.BackSide, 0.42], [THREE.FrontSide, 0.2]].forEach(([s, op], i) => { const x = new THREE.Mesh(geo, shell(s, op)); x.applyMatrix4(m.matrixWorld); x.renderOrder = i * 2; ear.add(x); }); });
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
