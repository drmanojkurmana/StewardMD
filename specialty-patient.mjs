/* The shared patient: one realistic, posable person for every specialty module (Otós, Neûron). three.js, loaded on first use.
   The person is a made-up one, built from MakeHuman data (CC0) by tools/patient/*.py into patient/<who>.glb: skeleton,
   52 face shapes and separate eyes. Everything a module sets is PLAIN STATE, and right and left are always the PATIENT'S.
   patient.set({pose, head, face, eyes, arms}) draws it, patient.read() gives the same numbers back for tests. */
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/addons/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from './vendor/three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/three/addons/environments/RoomEnvironment.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), D = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (k) => k * k * (3 - 2 * k);
const BASE = (window.SMD_PATIENT_BASE || '/patient/'), VER = '1', files = {};
function load(who) {
  if (!files[who]) files[who] = fetch(BASE + who + '.glb?v=' + VER).then((r) => { if (!r.ok) throw new Error(who + ' ' + r.status); return r.arrayBuffer(); });
  files[who].catch(() => { delete files[who]; });
  return files[who].then((b) => new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(b.slice(0), '', ok, no)));
}

/* Where each limb points, in the patient's own axes: [towards the midline, to the crown, to the front]. Written once and
   mirrored; side lying gives the lower and the upper limb apart. ua, fa, ha: upper arm, forearm, hand. th, sh: thigh, shin.
   tw: forearm turn in degrees (plus is palm down when the forearm points forward). ft: foot down in degrees. */
const POSES = {
  standing: { ua: [-0.16, -0.98, 0.02], fa: [-0.02, -0.98, 0.14], ha: [0.04, -0.98, 0.12] },
  supine: { ua: [-0.24, -0.96, -0.12], fa: [-0.1, -0.99, 0.05], ha: [0.02, -0.99, -0.08], tw: 25, th: [-0.06, -1, 0.02], sh: [-0.02, -1, -0.02], ft: 14 },
  sitting: { mid: { spine05: [-5, 0, 0], spine03: [9, 0, 0], spine02: [7, 0, 0] }, ua: [-0.2, -0.93, 0.3], fa: [0.1, -0.6, 0.79], ha: [0.06, -0.3, 0.95], tw: 70, th: [-0.1, 0.02, 1], sh: [-0.04, -0.08, 1], ft: 8 },
  chair: { ua: [-0.18, -0.95, 0.25], fa: [0.08, -0.42, 0.9], ha: [0.05, -0.25, 0.97], tw: 70, th: [-0.12, -0.02, 1], sh: [0, -1, 0.05] },
  prone: { ua: [-0.34, -0.9, 0.2], fa: [-0.1, -0.97, 0.12], ha: [0, -1, 0.02], tw: 10, th: [-0.06, -1, 0], sh: [-0.02, -1, -0.03], ft: 46 },
  down: { ua: [0.05, -0.2, 0.98], fa: [0.12, 0.72, 0.68], ha: [0.05, 0.85, 0.5], tw: 20, th: [0.02, -0.8, 0.6], sh: [0.02, -0.72, -0.69], ft: 20 },
  up: { ua: [0.2, -0.72, 0.66], fa: [0.62, -0.1, 0.78], ha: [0.55, 0.1, 0.83], tw: 40, th: [0.2, -0.62, 0.76], sh: [0.12, -0.72, -0.68], ft: 20 }
};
// How the whole body lies: where the patient's left, crown and front point in the room (x to the foot of the couch, y up).
const LIE = { sitting: [V(0, 0, -1), V(0, 1, 0)], supine: [V(0, 0, -1), V(-1, 0, 0)], prone: [V(0, 0, 1), V(-1, 0, 0)], 'side-right': [V(0, 1, 0), V(-1, 0, 0)], 'side-left': [V(0, -1, 0), V(-1, 0, 0)] };
const NECK = [['neck01', 0.3], ['neck02', 0.2], ['neck03', 0.15], ['head', 0.35]];

export async function createPatient(o = {}) { // o: {who}
  const gltf = await load(o.who || 'man'), root = new THREE.Group(), body = gltf.scene, bones = {}, rest = {}, meshes = []; root.add(body);
  body.updateMatrixWorld(true);
  body.traverse((n) => {
    if (n.isBone) { const k = n.name.replace(/[.]/g, ''); bones[k] = n; }
    if (n.isMesh) { n.castShadow = n.receiveShadow = true; n.frustumCulled = false; meshes.push(n); const m = n.material; m.side = THREE.FrontSide; if (/lash|brow|hair/i.test(n.name + m.name)) { m.transparent = false; m.depthWrite = true; m.alphaTest = 0.35; m.side = THREE.DoubleSide; n.castShadow = !/lash|brow/.test(n.name); } else m.transparent = false; if (m.map) m.map.anisotropy = 4; if (/eyes/.test(n.name) || /eyes/.test(m.name)) { n.material = new THREE.MeshPhysicalMaterial({ map: m.map, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.08, envMapIntensity: 0.35 }); n.castShadow = false; } }
  });
  // For each joint: its turn at rest, and its parent's turn in the room at rest, so a turn can be given in the patient's own axes.
  Object.keys(bones).forEach((k) => { const b = bones[k]; rest[k] = { q: b.quaternion.clone(), p: b.parent.getWorldQuaternion(Q()) }; });
  const put = (k, turn) => { const b = bones[k], r = rest[k]; if (b) b.quaternion.copy(r.p).invert().multiply(turn).multiply(r.p).multiply(r.q); };
  const euler = (a) => Q().setFromEuler(new THREE.Euler(a[0] * D, a[1] * D, a[2] * D, 'YXZ'));
  const shape = (n, v) => meshes.forEach((m) => { const i = m.morphTargetDictionary && m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; });

  const S = { pose: 'sitting', head: { yaw: 0, pitch: 0 }, face: {}, eyes: {}, arms: {} };
  let now = null, from = null, to = null, t = 1, dur = 1;
  // Which way each limb bone points at rest, from its joint to the next one, in the patient's axes.
  body.updateMatrixWorld(true); const LIMB = { upperarm01: 'lowerarm01', lowerarm01: 'wrist', wrist: 'finger3-1', upperleg01: 'lowerleg01', lowerleg01: 'foot' }, dir0 = {};
  Object.keys(LIMB).forEach((k) => { dir0[k] = bones[LIMB[k] + 'R'].getWorldPosition(V()).sub(bones[k + 'R'].getWorldPosition(V())).normalize(); });
  // Turns for one limb: every bone gets the shortest turn that points it the right way, given how its parent has turned.
  function limb(j, s, l) {
    const m = s === 'R' ? 1 : -1, mir = (v) => V(v.x * m, v.y, v.z), chain = (list) => { const up = Q(); list.forEach(([k, d]) => { if (!d) return; const want = V(d[0] * m, d[1], d[2]).normalize().applyQuaternion(up.clone().invert()), turn = Q().setFromUnitVectors(mir(dir0[k]), want); j[k + s] = turn; up.multiply(turn); }); };
    chain([['upperarm01', l.ua], ['lowerarm01', l.fa], ['wrist', l.ha]]); chain([['upperleg01', l.th], ['lowerleg01', l.sh]]);
    if (l.tw) { const ax = mir(dir0.lowerarm01), half = (a) => Q().setFromAxisAngle(ax, m * a * D); j['lowerarm02' + s] = half(l.tw); }
    if (l.ft) j['foot' + s] = euler([l.ft, 0, 0]);
  }
  // Joint turns for a pose: {bone: quaternion}.
  function joints(p, head) {
    const j = {}, set = POSES[p] || POSES.supine, down = p === 'side-right' ? 'R' : 'L';
    Object.keys(set.mid || {}).forEach((k) => { j[k] = euler(set.mid[k]); });
    ['R', 'L'].forEach((s) => limb(j, s, /^side/.test(p) ? POSES[s === down ? 'down' : 'up'] : set));
    // The head: turned to the patient's right by yaw, then tipped back by pitch; shared out along the neck.
    const whole = Q().setFromAxisAngle(V(0, 1, 0), -head.yaw * D).multiply(Q().setFromAxisAngle(V(-1, 0, 0), head.pitch * D));
    NECK.forEach(([k, w]) => { j[k] = Q().slerp(whole, w); });
    return j;
  }
  const tmp = V(), hip0 = bones.upperleg01R.getWorldPosition(V()).add(bones.upperleg01L.getWorldPosition(V())).multiplyScalar(0.5);
  const skinPts = []; // some points of the trunk and legs, to rest the body on the couch
  meshes.forEach((m) => { if (!m.isSkinnedMesh || !/legs|top|pants|shirt|body|base/i.test(m.name)) return; const n = m.geometry.attributes.position.count, si = m.geometry.attributes.skinIndex, names = m.skeleton.bones.map((b) => b.name); for (let i = 0; i < n; i += 9) if (/spine|pelvis|leg|foot|breast|clavicle/.test(names[si.getX(i)])) skinPts.push([m, i]); });
  function lay(p) { // room turn and place of the whole body for a pose
    const [left, crown] = LIE[p] || LIE.sitting, q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, crown, V(0, 0, 0).crossVectors(left, crown)));
    return q;
  }
  function apply(s) {
    root.quaternion.copy(s.q); root.position.copy(s.at); Object.keys(rest).forEach((k) => { if (s.j[k]) put(k, s.j[k]); else if (!/^eye/.test(k)) bones[k].quaternion.copy(rest[k].q); });
  }
  function solve(p, head) { // rest the body on y = 0 with the hips at x = 0
    const s = { q: lay(p), at: V(0, 0, 0), j: joints(p, head) }, keep = now; apply(s); root.updateMatrixWorld(true); let low = 1e9;
    skinPts.forEach(([m, i]) => { m.getVertexPosition(i, tmp); tmp.applyMatrix4(m.matrixWorld); if (tmp.y < low) low = tmp.y; });
    const hip = bones.upperleg01R.getWorldPosition(V()).add(bones.upperleg01L.getWorldPosition(V())).multiplyScalar(0.5);
    s.at.set(-hip.x, -low - 0.012, -hip.z); s.hip = hip.add(s.at); if (keep) apply(keep); return s;
  }
  const blend = (a, b, k) => { const j = {}; new Set([...Object.keys(a.j), ...Object.keys(b.j)]).forEach((n) => { j[n] = (a.j[n] || Q()).clone().slerp(b.j[n] || Q(), k); }); const q = a.q.clone().slerp(b.q, k), hip = a.hip.clone().lerp(b.hip, k); return { q, hip, at: hip.clone().sub(hip0.clone().applyQuaternion(q)), j }; }; // turns about the hips, so the body stays on the couch

  /* Face, 0 to 1 on each side: brow, shut, smile, corner (droops), lid (hangs), tongue. A weak side does not follow an action. */
  function face(f) {
    const act = f.act || 'rest', weak = f.weak || {}, lid = f.lid || {};
    ['R', 'L'].forEach((s) => {
      const W = s === 'R' ? 'Right' : 'Left', w = weak[s] || {}, lo = clamp(w.lower || 0, 0, 1), up = clamp(w.upper || 0, 0, 1);
      shape('browOuterUp' + W, act === 'brows' ? 1 - up : 0); shape('browDown' + W, up * 0.55);
      shape('mouthSmile' + W, act === 'teeth' ? 0.85 * (1 - lo) : 0.06 * (1 - lo)); shape('mouthUpperUp' + W, act === 'teeth' ? 0.7 * (1 - lo) : 0); shape('mouthLowerDown' + W, act === 'teeth' ? 0.55 * (1 - lo) : 0);
      shape('cheekSquint' + W, act === 'teeth' ? 0.5 * (1 - lo) : 0); shape('mouthFrown' + W, lo * 0.75); shape('mouthStretch' + W, 0);
      const shut = act === 'shut' ? 1 - up * 0.75 : Math.max(clamp(lid[s] || 0, 0, 1), S.blink ? 1 - up * 0.6 : 0); S['shut' + s] = shut; shape('eyeBlink' + W, shut * 0.88); shape('eyeWide' + W, act === 'shut' ? 0 : up * 0.35);
      shape('eyeSquint' + W, act === 'teeth' ? 0.25 * (1 - lo) : 0);
    });
    // Browinner needs both sides working; the mouth is pulled towards the strong side.
    const wr = (weak.R || {}).lower || 0, wl = (weak.L || {}).lower || 0, pull = (act === 'teeth' ? 0.5 : 0.16);
    shape('browInnerUp', act === 'brows' ? 0.7 * (1 - Math.max((weak.R || {}).upper || 0, (weak.L || {}).upper || 0) * 0.6) : 0);
    shape('mouthLeft', clamp(wr - wl, 0, 1) * pull); shape('mouthRight', clamp(wl - wr, 0, 1) * pull);
    shape('jawOpen', act === 'tongue' ? 0.45 : act === 'ah' ? 0.8 : act === 'teeth' ? 0.06 : 0); shape('tongueOut', act === 'tongue' ? 1 : 0); shape('tongueR', act === 'tongue' ? clamp((f.tongue || {}).R || 0, 0, 1) : 0); shape('tongueL', act === 'tongue' ? clamp((f.tongue || {}).L || 0, 0, 1) : 0);
  }
  // Eyes in degrees: x to the patient's right, y up, t torsion (top of the eye towards the patient's right). Lids follow up and down.
  function eyes(e) {
    ['R', 'L'].forEach((s) => {
      const a = e[s] || {}, W = s === 'R' ? 'Right' : 'Left', y = a.y || 0;
      put('eye' + s, Q().setFromAxisAngle(V(0, 1, 0), -(a.x || 0) * D).multiply(Q().setFromAxisAngle(V(-1, 0, 0), y * D)).multiply(Q().setFromAxisAngle(V(0, 0, 1), (a.t || 0) * D)));
      shape('eyeLookDown' + W, clamp(-y / 30, 0, 1) * (1 - (S['shut' + s] || 0))); shape('eyeLookUp' + W, clamp(y / 30, 0, 1) * (1 - (S['shut' + s] || 0)));
    });
  }
  // Arms held out in front with the palms up; drop 0 to 1 per side lets that arm sink and turn palm down (pronator drift).
  function arms(a) {
    if (!a.out) return; const j = {};
    ['R', 'L'].forEach((s) => { const d = clamp((a.drop || {})[s] || 0, 0, 1), y = 0.06 - 0.62 * d; limb(j, s, { ua: [-0.04, y, 1], fa: [-0.02 + 0.06 * d, y - 0.12 * d, 1], ha: [0, y - 0.2 * d, 1], tw: -95 + 120 * d }); });
    Object.keys(j).forEach((k) => put(k, j[k]));
  }
  const P = {
    root, bones,
    // s may hold any part of the state; what is left out stays. instant: no movement between body positions.
    set(s, instant) {
      if (s.face) S.face = s.face; if (s.arms) S.arms = s.arms; if (s.eyes) S.eyes = s.eyes;
      if (s.pose || s.head) {
        S.pose = s.pose || S.pose; S.head = { ...S.head, ...(s.head || {}) }; const first = !now, was = now; to = solve(S.pose, S.head); from = was || to; t = instant || first ? 1 : 0;
        dur = s.sec || 1.15; now = t ? to : from; apply(now);
      }
      face(S.face); eyes(S.eyes); arms(S.arms);
    },
    tick(dt) { if (t >= 1) return false; t = Math.min(1, t + dt / dur); now = t >= 1 ? to : blend(from, to, ease(t)); apply(now); eyes(S.eyes); arms(S.arms); return t < 1; },
    turn(deg) { const j = now.j.head || Q(); put('head', Q().setFromAxisAngle(V(0, 1, 0), deg * D).multiply(j)); }, // a quick turn on top of the pose, to the patient's left
    blink(on) { S.blink = on; face(S.face); },
    // The numbers as drawn: which way the nose and crown point in the room, and the head's angle below level.
    read() { root.updateMatrixWorld(true); const h = bones.head, q = h.getWorldQuaternion(Q()).multiply(Q().copy(rest.head.q).premultiply(rest.head.p).invert()), nose = V(0, 0, 1).applyQuaternion(q), crown = V(0, 1, 0).applyQuaternion(q); return { pose: S.pose, nose: nose.toArray(), crown: crown.toArray(), moving: t < 1, face: S.face, eyes: S.eyes }; },
    at(k) { return bones[k].getWorldPosition(V()); },
    dispose() { meshes.forEach((m) => { m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); }); }
  };
  P.set({ pose: o.pose || 'sitting', head: { yaw: 0, pitch: 0 } }, true);
  return P;
}

/* The room light, one renderer and any number of screens of the same patient: view(canvas, cam) copies its picture into a
   plain canvas, so a couch view and a close-up of the eyes cost one 3D context. */
export function studio() {
  const own = document.createElement('canvas'), R = new THREE.WebGLRenderer({ canvas: own, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = env.texture; scene.environmentIntensity = 0.42; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff0e0, 2.1), fill = new THREE.DirectionalLight(0xdfeaf2, 0.55), sc = key.shadow.camera; key.castShadow = true; key.shadow.mapSize.set(1024, 1024); sc.left = sc.bottom = -1.4; sc.right = sc.top = 1.4; sc.near = 0.5; sc.far = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 5; scene.add(key, key.target, fill, fill.target);
  const G = { scene, views: [], tick: null, dead: false }; let queued = 0, last = 0;
  const frame = (n) => {
    queued = 0; if (G.dead) return; G.views = G.views.filter((v) => v.canvas.isConnected); if (!G.views.length) return G.dispose();
    const dt = Math.min(0.05, (n - last) / 1000 || 0.016); last = n; const more = G.tick ? G.tick(n / 1000, dt) : false;
    G.views.forEach((v) => {
      const r = v.canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(r.width * d), h = Math.round(r.height * d); if (!w || !h) return;
      if (v.canvas.width !== w || v.canvas.height !== h) { v.canvas.width = w; v.canvas.height = h; } if (own.width !== w || own.height !== h) R.setSize(w, h, false);
      const c = v.aim(w / h); v.cam.position.copy(c.from); v.cam.up.copy(c.up || V(0, 1, 0)); v.cam.fov = c.fov; v.cam.aspect = w / h; v.cam.updateProjectionMatrix(); v.cam.lookAt(c.at);
      key.position.copy(c.key); key.target.position.copy(c.at); fill.position.copy(c.fill || c.from); fill.target.position.copy(c.at); if (v.before) v.before(c); if (v.hide) v.hide(true); R.shadowMap.needsUpdate = !v.scene; R.render(v.scene || scene, v.cam); if (v.hide) v.hide(false); // a view may bring its own scene
      const g = v.canvas.getContext('2d'); g.clearRect(0, 0, w, h); g.drawImage(own, 0, 0); if (v.over) v.over(g, w, h, v.cam);
    });
    if (more) G.draw();
  };
  G.draw = () => { if (!queued && !G.dead) queued = requestAnimationFrame(frame); };
  G.view = (canvas, aim, more) => { const v = { canvas, aim, cam: new THREE.PerspectiveCamera(28, 1, 0.05, 30), ...more }; G.views = G.views.filter((x) => x.canvas !== canvas); G.views.push(v); if (window.ResizeObserver) { v.ro = new ResizeObserver(G.draw); v.ro.observe(canvas); } G.draw(); return v; };
  G.dispose = () => { if (G.dead) return; G.dead = true; if (queued) cancelAnimationFrame(queued); G.views.forEach((v) => v.ro && v.ro.disconnect()); env.dispose(); if (G.patient) G.patient.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) { /* gone */ } };
  return G;
}

/* Otós Vertigo: the patient on the couch and the same patient's eyes. o: {who, couch, eyes: canvases, now(): eyes for this frame}. */
export async function vertigoView(o) {
  const P = await createPatient({ who: o.who }), G = studio(), bed = couch(), k = { side: 1, ear: null }; let now = null, blink = 2.5, base = null, canal = null; G.patient = P; G.scene.add(P.root, bed);
  const mark = new THREE.Mesh(new THREE.SphereGeometry(0.013, 20, 14), new THREE.MeshStandardMaterial({ color: '#17b49a', emissive: '#0b6b5e', roughness: 0.4 })); mark.visible = false; P.bones.head.add(mark);
  const face = () => { const r = P.read(); return { mid: P.at('eyeR').add(P.at('eyeL')).multiplyScalar(0.5), nose: V(...r.nose), crown: V(...r.crown) }; };
  const couchCam = (a) => { const f = Math.max(1, 1.62 / a); return { from: V(0.62, 1.22, 2.72 * k.side).multiplyScalar(f), at: V(0.13, 0.27, 0), fov: 27, key: V(-0.9, 2.9, 2.2 * k.side), fill: V(2.6, 0.9, 1.6 * k.side) }; };
  // The examiner looks straight at the face as it is held, so a quick turn of the head is seen as a turn.
  const eyeCam = (a) => { const f = base || face(), up = f.crown, at = f.mid.clone().addScaledVector(up, -0.003), left = V(0, 0, 0).crossVectors(up, f.nose), from = at.clone().addScaledVector(f.nose, 0.62); return { from, at, up, fov: 2 * Math.atan(0.064 / a / 0.62) / D, key: at.clone().addScaledVector(f.nose, 1.5).addScaledVector(up, 0.8).addScaledVector(left, -0.6), fill: from.clone().addScaledVector(left, 1.2) }; };
  const cover = (g, w, h) => { if (!now || !now.cover) return; const x = w * (now.cover === 'R' ? 0.25 : 0.75), r = Math.min(w * 0.17, h * 0.44); g.fillStyle = '#15191b'; g.beginPath(); g.arc(x, h * 0.44, r, 0, 7); g.fill(); g.fillRect(x - r * 0.1, h * 0.44 + r * 0.9, r * 0.2, h); };
  const attach = (c, e) => { if (c) G.view(c, couchCam, { hide: (on) => { mark.visible = on && !!k.ear; } }); if (e) G.view(e, eyeCam, { hide: (on) => { bed.visible = !on; }, over: cover }); };
  // The eyes come as seen on the SCREEN by someone facing the patient: x to the right, y down, both -1 to 1; rot clockwise.
  const toEye = (e) => ({ x: -(e.x || 0) * 34, y: -(e.y || 0) * 26, t: -(e.rot || 0) * 0.32 / D });
  G.tick = (t, dt) => {
    if (canal) canal.tick(dt); const moving = P.tick(dt), live = o.now ? o.now() : null; if (moving || !base || !live) { P.turn(0); base = face(); }
    if (live) { P.set({ eyes: { R: toEye(live.R), L: toEye(live.L) } }); P.turn((live.head || 0) * 21); } else if (now) P.set({ eyes: {} });
    now = live; blink -= dt; if (!live && !o.still) { if (blink < -0.14) { P.blink(false); blink = 2.5 + Math.random() * 3; } else if (blink < 0) P.blink(true); } else if (blink < 0) { P.blink(false); blink = 2.5; }
    return moving || !!live || !o.still;
  };
  attach(o.couch, o.eyes);
  // The inner ear beside the patient (otos-labyrinth.mjs), turning as his head turns. s: see canalView.set.
  let asked = null, last = null;
  const showCanal = (canvas, s, jump, m) => {
    last = s; if (canal) { if (canal.view.canvas !== canvas) { canal.view.canvas = canvas; if (!G.views.includes(canal.view)) G.views.push(canal.view); } canal.set(s, jump); return Promise.resolve(true); }
    asked = asked || import('./otos-labyrinth.mjs').then((x) => x.canalView(G, { canvas, read: P.read, side: () => k.side, ...m })); return asked.then((c) => { if (!c) return false; canal = c; if (c.view.canvas !== canvas && !c.view.canvas.isConnected) c.view.canvas = canvas; c.set(last, true); return true; });
  };
  return {
    attach, showCanal, canalState: () => canal && canal.state(), pose(s, instant) { P.set({ pose: s.body, head: { yaw: s.yaw, pitch: s.pitch }, sec: s.body === 'sitting' && s.yaw && !s.pitch ? 0.7 : 1.3 }, instant); base = null; G.draw(); },
    // The tested ear is marked, and the couch is seen from that side, so the left is the mirror of the right.
    ear(side) { k.ear = side; k.side = side === 'L' ? -1 : 1; if (side) { const f = face(), left = V(0, 0, 0).crossVectors(f.crown, f.nose).multiplyScalar(side === 'L' ? 1 : -1), p = P.at('eye' + side).addScaledVector(left, 0.05).addScaledVector(f.nose, -0.088).addScaledVector(f.crown, -0.052); mark.position.copy(P.bones.head.worldToLocal(p)); } G.draw(); },
    read: P.read, dispose: G.dispose, alive: () => !G.dead
  };
}

/* One canvas with the room light. view: {couch} */
export function room(canvas, o = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }), dark = o.dark;
  R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(o.fov || 28, 1, 0.05, 30), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), 0.04); scene.environment = env.texture; scene.environmentIntensity = 0.42; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff0e0, 2.1), fill = new THREE.DirectionalLight(0xdfeaf2, 0.55); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = key.shadow.camera.bottom = -1.4; key.shadow.camera.right = key.shadow.camera.top = 1.4; key.shadow.camera.near = 0.5; key.shadow.camera.far = 9; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 5; scene.add(key, key.target, fill, fill.target);
  const G = { R, scene, cam, key, fill, tick: null, dead: false }; let queued = 0, last = 0;
  const frame = (n) => { queued = 0; if (G.dead || !canvas.isConnected) return G.dispose(); const dt = Math.min(0.05, (n - last) / 1000 || 0.016); last = n; const more = G.tick ? G.tick(n / 1000, dt) : false; R.render(scene, cam); if (more) G.draw(); };
  G.draw = () => { if (!queued && !G.dead) queued = requestAnimationFrame(frame); };
  G.resize = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return; R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); G.draw(); };
  G.look = (from, at, keyAt) => { cam.position.copy(from); cam.lookAt(at); key.target.position.copy(at); key.position.copy(keyAt || V(from.x - 1.2, at.y + 2.6, from.z * 0.8)); fill.target.position.copy(at); fill.position.set(from.x + 2.5, at.y + 0.8, from.z * 0.6); G.draw(); };
  G.dispose = () => { if (G.dead) return; G.dead = true; if (queued) cancelAnimationFrame(queued); if (G.ro) G.ro.disconnect(); env.dispose(); R.dispose(); try { R.forceContextLoss(); } catch (e) { /* gone */ } };
  if (window.ResizeObserver) { G.ro = new ResizeObserver(G.resize); G.ro.observe(canvas); } G.resize();
  return G;
}
// An examination couch: padded top in two parts with a paper sheet, on a steel frame. The top is y = 0, its head end at x = -head.
export function couch(head = 0.56) {
  const g = new THREE.Group(), len = 1.62, m = (c, r, met = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: met }), box = (w, h, d, r, mat, x, y, z) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), mat); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  const pad = m('#5d8f93', 0.62), sheet = m('#eef1f0', 0.92), steel = m('#c3cbce', 0.32, 0.85), x0 = -head;
  box(len, 0.085, 0.66, 0.035, pad, x0 + len / 2, -0.05, 0); box(len - 0.05, 0.012, 0.52, 0.005, sheet, x0 + len / 2, -0.006, 0); box(len - 0.06, 0.035, 0.56, 0.01, steel, x0 + len / 2, -0.112, 0);
  [[0.16, 1], [len - 0.16, 1], [0.16, -1], [len - 0.16, -1]].forEach(([a, k]) => { box(0.036, 0.62, 0.036, 0.012, steel, x0 + a, -0.43, k * 0.23); });
  [1, -1].forEach((k) => box(len - 0.32, 0.026, 0.026, 0.009, steel, x0 + len / 2, -0.56, k * 0.23));
  return g;
}
export { THREE };
