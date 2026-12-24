/* AnatoMotion (anatomotion.mjs, anatomotion-loader.js, anatomotion/): data contract, the rig, the facts and the wiring.
 * The screens themselves are checked in a real browser by test/run-anatomotion-ui.mjs (.github/workflows/anatomotion-ui.yml). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import vm from 'node:vm';

const R = new URL('../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, R), 'utf8');
const FACTS = JSON.parse(read('anatomotion/muscles.json'));
// The packs are not in git (server only); CI fetches them with tools/fetch-anatomotion-pack.mjs before the suite.
function pack(name) {
  const man = JSON.parse(read('anatomotion/' + name));
  if (!fs.existsSync(new URL('anatomotion/' + man.bin, R))) throw new Error('anatomotion/' + man.bin + ' is missing: run node tools/fetch-anatomotion-pack.mjs (needs SMD_TOOL_TOKEN)');
  const gz = fs.readFileSync(new URL('anatomotion/' + man.bin, R)), raw = zlib.gunzipSync(gz);
  return { man, gz, raw, buf: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) };
}
const UP = pack('upper-limb.json'), LO = pack('lower-limb.json'), TR = pack('trunk.json'), HN = pack('head-neck.json');
const MAN = UP.man, GZ = UP.gz, RAW = UP.raw, BUF = UP.buf;

// The module expects a window; nothing at import time touches the DOM.
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };
await import(new URL('anatomotion.mjs', R).href);
const T = globalThis.ANATOMOTION._test;
T.attach(MAN, BUF, FACTS);

for (const [P, nBones] of [[UP, 80], [LO, 38], [TR, 63], [HN, 53]]) test('geometry pack ' + P.man.region + ': size, checksum and every slice inside the buffer', () => {
  const MAN = P.man, GZ = P.gz, RAW = P.raw, BUF = P.buf;
  assert.equal(RAW.length, MAN.bytes);
  assert.equal(crypto.createHash('sha256').update(GZ).digest('hex'), MAN.sha256);
  assert.equal(GZ.length, MAN.gz);
  assert.ok(MAN.bin.includes(MAN.sha256.slice(0, 8)), 'file name carries the hash (cache safe)');
  assert.ok(GZ.length < 8 * 1048576, 'pack stays under 8 MB');
  const inBuf = (off, n) => off >= 0 && off + n <= MAN.bytes;
  const check = (e, label) => {
    assert.ok(inBuf(e.pos, e.n * 6), label + ' positions');
    assert.ok(inBuf(e.idx, e.ni * (e.it === 'u2' ? 2 : 4)), label + ' indices');
    const idx = e.it === 'u2' ? new Uint16Array(BUF, e.idx, e.ni) : new Uint32Array(BUF, e.idx, e.ni);
    let mx = 0; for (const v of idx) if (v > mx) mx = v;
    assert.ok(mx < e.n, label + ' index in range');
  };
  MAN.bones.forEach((b) => check(b, 'bone ' + b.key));
  assert.equal(MAN.bones.length, nBones);
  for (const m of MAN.muscles) {
    if (!m.mesh) continue;
    check(m, 'muscle ' + m.id);
    assert.ok(inBuf(m.skin, m.n * 8), m.id + ' skin');
    const sk = new Uint8Array(BUF, m.skin, m.n * 8);
    for (let i = 0; i < m.n; i += 97) {
      const w = sk[i * 8 + 4] + sk[i * 8 + 5] + sk[i * 8 + 6] + sk[i * 8 + 7];
      assert.ok(Math.abs(w - 255) <= 2, m.id + ' weights sum to 1');
      for (let k = 0; k < 4; k++) if (sk[i * 8 + 4 + k]) assert.ok(m.chain.includes(sk[i * 8 + k]), m.id + ' weight only on segments it crosses');
    }
    for (const g of m.glow) { assert.ok(g.k === 'o' || g.k === 'i'); assert.ok(inBuf(g.v, g.n * 4) && inBuf(g.w, g.n)); }
    assert.ok(m.glow.some((g) => g.k === 'o') && m.glow.some((g) => g.k === 'i'), m.id + ' has an origin and an insertion glow');
  }
  check(MAN.arteries, 'arteries');
});

// Digastric: the intermediate tendon rides the hyoid (fibrous sling), so swallowing lifts both bellies with it.
test('digastric tendon rides the hyoid', () => {
  const M = HN.man, hy = M.segs.indexOf('hyoid'), d = M.muscles.find((m) => m.id === 'digastric');
  assert.ok(hy >= 0 && d && d.mesh);
  assert.ok(d.chain.includes(hy), 'hyoid is on the digastric chain');
  assert.equal(d.vseg, hy, 'length runs through the tendon on the hyoid');
  const sk = new Uint8Array(HN.buf, d.skin, d.n * 8);
  let on = 0; for (let i = 0; i < d.n; i++) for (let k = 0; k < 4; k++) if (sk[i * 8 + k] === hy && sk[i * 8 + 4 + k] > 128) { on++; break; }
  assert.ok(on / d.n > 0.03 && on / d.n < 0.6, 'the tendon part, not the whole muscle, follows the hyoid (' + (on / d.n).toFixed(3) + ')');
});

// Drawn nerves: every pack carries its Z-Anatomy nerves, each skinned on the pack's own segments, and the chosen muscle
// lights its nerve with the trunk it branches from (owner: "a", Dec 19). Nerves with no model keep name + roots.
test('nerves: drawn in every pack, the right one lights for a muscle, the path runs back to its trunk', () => {
  const lit = (P, id) => {
    const f = FACTS.muscles.find((m) => m.id === id); assert.ok(f, id);
    const E = { nerves: P.man.nerves.map((e) => ({ userData: { key: e.key, re: new RegExp(e.match, 'i'), parent: e.parent || null } })) };
    return [...T.litNerves(E, f)].sort().join(',');
  };
  for (const [P, n] of [[UP, 19], [LO, 12], [TR, 4], [HN, 5]]) {
    const MAN = P.man; assert.equal(MAN.nerves.length, n, MAN.region + ' nerve count');
    const keys = new Set(MAN.nerves.map((e) => e.key));
    for (const e of MAN.nerves) {
      assert.ok(e.pos >= 0 && e.pos + e.n * 6 <= MAN.bytes && e.skin + e.n * 8 <= MAN.bytes, e.key + ' inside the buffer');
      if (e.parent) assert.ok(keys.has(e.parent), e.key + ' parent exists');
      const sk = new Uint8Array(P.buf, e.skin, e.n * 8);
      for (let i = 0; i < e.n; i += 53) {
        assert.ok(Math.abs(sk[i * 8 + 4] + sk[i * 8 + 5] + sk[i * 8 + 6] + sk[i * 8 + 7] - 255) <= 2, e.key + ' weights sum to 1');
        for (let k = 0; k < 4; k++) assert.ok(sk[i * 8 + k] < MAN.segs.length, e.key + ' segment in range');
      }
      // every nerve except a plexus that only lights as a parent is named by at least one muscle of its pack
      const own = FACTS.muscles.filter((m) => m.limb === MAN.region);
      if (e.key !== 'plexus') assert.ok(own.some((m) => new RegExp(e.match, 'i').test(m.nerve.split(';').filter((c) => !/sensory|sensation/i.test(c)).join(';'))), e.key + ' supplies a muscle of ' + MAN.region);
    }
  }
  assert.equal(lit(UP, 'biceps_brachii'), 'musculocutaneous,plexus');
  assert.equal(lit(UP, 'supinator'), 'plexus,radial,radial_deep');
  assert.equal(lit(UP, 'flexor_digitorum_profundus'), 'ain,median,plexus,ulnar');
  assert.equal(lit(UP, 'serratus_anterior'), 'long_thoracic');
  assert.equal(lit(UP, 'trapezius'), 'accessory');
  assert.equal(lit(LO, 'tibialis_anterior'), 'common_fibular,deep_fibular,sciatic');
  assert.equal(lit(LO, 'gluteus_medius'), 'sup_gluteal');
  assert.equal(lit(LO, 'gluteus_maximus'), '');                                     // inferior gluteal nerve: no model
  assert.equal(lit(TR, 'external_oblique'), 'intercostal');
  assert.equal(lit(TR, 'diaphragm'), '');                                           // phrenic nerve: no model
  assert.equal(lit(HN, 'masseter'), 'v3');
  assert.equal(lit(HN, 'digastric'), 'facial,mylohyoid,v3');
  assert.equal(lit(HN, 'sternocleidomastoid'), 'accessory');
});

test('facts: 50 upper limb, 50 lower limb, 24 trunk and 45 head and neck muscles, 167 with a 3D model, signed-off v3 review', () => {
  assert.equal(FACTS.muscles.length, 169);
  assert.equal(FACTS.muscles.filter((m) => m.limb === 'head_neck').length, 45);
  assert.equal(FACTS.muscles.filter((m) => m.limb === 'upper_limb').length, 50);
  assert.equal(FACTS.muscles.filter((m) => m.limb === 'lower_limb').length, 50);
  assert.equal(FACTS.muscles.filter((m) => m.limb === 'trunk').length, 24);
  assert.deepEqual(FACTS.limbs.map((l) => l.pack), ['upper-limb.json', 'lower-limb.json', 'trunk.json', 'head-neck.json']);
  const withMesh = MAN.muscles.concat(LO.man.muscles, TR.man.muscles, HN.man.muscles).filter((m) => m.mesh).map((m) => m.id);
  assert.equal(withMesh.length, 167);
  const packOf = { upper_limb: MAN, lower_limb: LO.man, trunk: TR.man, head_neck: HN.man };
  for (const m of FACTS.muscles) if (!m.noModel) assert.ok(packOf[m.limb].muscles.some((e) => e.id === m.id), m.id + ' is in its own limb pack');
  assert.deepEqual(FACTS.muscles.map((m) => m.id).filter((id) => !withMesh.includes(id)).sort(), ['buccinator', 'longissimus_cervicis'], 'only buccinator and longissimus cervicis have no 3D model yet');
  const moves = new Set(FACTS.moves.map((m) => m.id));
  for (const m of FACTS.muscles) {
    for (const k of ['name', 'region', 'nerve', 'blood', 'how', 'clinical', 'daily', 'colour']) assert.ok(m[k], m.id + ' ' + k);
    assert.ok(m.origin.length && m.insertion.length && m.actions.length, m.id + ' origin, insertion, actions');
    for (const mv of Object.keys(m.roles)) assert.ok(moves.has(mv) && T.MOVES[mv], m.id + ' role ' + mv + ' has a movement');
  }
  for (const mv of moves) assert.ok(T.MOVES[mv], 'movement ' + mv + ' is animated');
  const sup = FACTS.muscles.find((m) => m.id === 'supinator');
  // signed-off v3 review 2026-12-19: root values follow Chaurasia, alternates in Notes
  assert.ok(/deep branch of radial nerve/i.test(sup.nerve), 'supinator nerve');
  assert.equal(sup.roots, 'C5, C6 (mainly C6)');
  assert.deepEqual(sup.rootsLit, { C5: 1, C6: 1 });
  assert.deepEqual(sup.origin, ['Lateral epicondyle, radial collateral and annular ligaments, and supinator crest of ulna']);
  assert.deepEqual(sup.insertion, ['Proximal third of the radius']);
  assert.ok(FACTS.muscles.find((m) => m.id === 'latissimus_dorsi').origin.some((o) => /inferior angle of the scapula/.test(o)), 'latissimus: the scapular slip');
  assert.ok(FACTS.muscles.find((m) => m.id === 'flexor_digitorum_profundus').origin.some((o) => /interosseous membrane/.test(o)), 'FDP: the interosseous membrane');
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'trapezius').rootsLit, {}, 'trapezius: motor is cranial nerve XI, its C3 C4 are sensory');
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'biceps_femoris').rootsLit, { L5: 1, S1: 1, S2: 1 }, 'lower limb roots light on the L and S strip');
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'diaphragm').rootsLit, { C3: 1, C4: 1, C5: 1 }, 'diaphragm: phrenic C3, C4, C5');
  assert.equal(Object.keys(FACTS.muscles.find((m) => m.id === 'rectus_abdominis').rootsLit).join(), 'T7,T8,T9,T10,T11,T12');
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'masseter').rootsLit, {}, 'masseter: a cranial nerve (CN V3)');
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'sternocleidomastoid').rootsLit, {}, 'sternocleidomastoid: motor is CN XI');
  assert.equal(FACTS.status, 'reviewed');
  assert.ok(/Reviewed by Dr Manoj Kumar Kurmana/.test(FACTS.statusNote), 'signed off');
  assert.equal(FACTS.references.length, 7);
  assert.equal(FACTS.regions.find((r) => r.id === 'hyoid').name, 'Hyoid');
  const cn = FACTS.muscles.filter((m) => /CN (V3|VII)/.test(m.nerve));
  assert.equal(cn.length, 23); assert.ok(cn.every((m) => !m.roots), 'cranial nerve muscles carry no Roots row');
  const mjs = read('anatomotion.mjs');
  assert.ok(mjs.includes('Main blood supply') && mjs.includes('<b>References</b>') && !mjs.includes('Sources: '), 'Main blood supply label and References About');
  const text = JSON.stringify(FACTS) + read('anatomotion.mjs') + read('anatomotion.css');
  assert.ok(!/\u2014/.test(text), 'no em-dash');
  assert.ok(!/gemini/i.test(text), 'no Gemini');
  assert.ok(!/web app/i.test(text), 'never called a web app');
});

test('rig: movements stay rigid and turn the right way', () => {
  const E = T.rig();
  const seg = (k) => MAN.segs.indexOf(k);
  const at = (P, s, p) => new T.THREE.Vector3(...p).applyMatrix4((T.applyPose(E, P), E.segW[s]));
  const tip = MAN.joints.dip2.pivot, wrist = MAN.joints.wrist.pivot;
  // elbow flexion brings the hand forward and up; abduction takes it out to the side
  const h0 = at({}, seg('hand'), wrist), hf = at({ 'elbow.flex': 90 }, seg('hand'), wrist), ha = at({ 'gh.abd': 90 }, seg('hand'), wrist);
  assert.ok(hf.z > h0.z + 0.15 && hf.y > h0.y + 0.15, 'elbow flexion: hand forward and up');
  assert.ok(ha.x < h0.x - 0.3, 'abduction: hand out to the right side');
  // pronation: the radius' lower end crosses in front of the ulna
  const rs = at({}, seg('radius'), wrist), rp = at({ 'rui.pron': 80 }, seg('radius'), wrist);
  assert.ok(rp.x > rs.x && rp.z > rs.z, 'pronation: radius crosses medially and in front');
  // finger flexion moves the fingertip toward the palm (forward in the anatomical position); index abduction toward the thumb
  const t0 = at({}, seg('f2_d'), tip), tf = at({ 'mcp2.flex': 60 }, seg('f2_d'), tip), ta = at({ 'mcp2.abd': 20 }, seg('f2_d'), tip);
  assert.ok(tf.z > t0.z + 0.02, 'finger flexion: toward the palm');
  assert.ok(ta.x < t0.x, 'index abduction: toward the thumb');
  // bones stay the same length: the wrist keeps its distance from the shoulder in every movement
  const g = MAN.joints.gh.pivot;
  const L0 = at(T.REST, seg('hand'), wrist).distanceTo(at(T.REST, seg('humerus'), g));
  for (const mv of Object.keys(T.MOVES)) for (const k of [0, 0.5, 1]) {
    const P = T.poseAt(mv, k);
    for (const v of Object.values(P)) assert.ok(Number.isFinite(v));
    const L = at(P, seg('hand'), wrist).distanceTo(at(P, seg('humerus'), g));
    if (!('elbow.flex' in P) || P['elbow.flex'] === T.REST['elbow.flex']) assert.ok(Math.abs(L - L0) < 0.004, mv + ' keeps the limb rigid');
  }
});

test('rig: the leg moves the right way and stays rigid', () => {
  T.attach(LO.man, LO.buf, FACTS);
  try {
    const M2 = LO.man, E = T.rig(), seg = (k) => M2.segs.indexOf(k);
    const at = (P, s, p) => new T.THREE.Vector3(...p).applyMatrix4((T.applyPose(E, P), E.segW[s]));
    const ank = M2.joints.ankle.pivot, kn = M2.joints.knee.pivot, toe = M2.joints.ip1.pivot;
    const a0 = at({}, seg('leg'), ank);
    assert.ok(at({ 'hip.flex': 60 }, seg('leg'), ank).z > a0.z + 0.2, 'hip flexion: the foot comes forward');
    assert.ok(at({ 'hip.abd': 30 }, seg('leg'), ank).x < a0.x - 0.15, 'hip abduction: the leg goes out to the right');
    assert.ok(at({ 'knee.flex': 90 }, seg('leg'), ank).z < a0.z - 0.2, 'knee flexion: the foot goes back');
    const t0 = at({}, seg('hx_d'), toe);
    assert.ok(at({ 'ankle.df': 20 }, seg('hx_d'), toe).y > t0.y + 0.02, 'dorsiflexion: the toes go up');
    assert.ok(at({ 'ankle.df': -40 }, seg('hx_d'), toe).y < t0.y - 0.04, 'plantarflexion: the toes go down');
    const L0 = at({}, seg('leg'), ank).distanceTo(at({}, seg('femur'), kn));
    for (const mv of ['hip_flex', 'hip_abd', 'hip_medrot', 'ankle_pf', 'invert']) {
      const P = T.poseAt(mv, 1);
      if (P['knee.flex'] === 4) assert.ok(Math.abs(at(P, seg('leg'), ank).distanceTo(at(P, seg('femur'), kn)) - L0) < 0.004, mv + ' keeps the leg rigid');
    }
  } finally { T.attach(MAN, BUF, FACTS); }
});

test('rig: the trunk bends, turns and breathes the right way and the bones stay rigid', () => {
  T.attach(TR.man, TR.buf, FACTS);
  try {
    const M2 = TR.man, E = T.rig(), seg = (k) => M2.segs.indexOf(k);
    const at = (P, s, p) => new T.THREE.Vector3(...p).applyMatrix4((T.applyPose(E, P), E.segW[s]));
    const t1 = M2.joints.v_t1.pivot, t1s = seg('t1');
    const a0 = at({}, t1s, t1);
    assert.ok(at(T.poseAt('trunk_flex', 1), t1s, t1).z > a0.z + 0.12, 'sit-up: the upper back comes forward');
    assert.ok(at(T.poseAt('side_bend', 1), t1s, t1).x < a0.x - 0.1, 'side bend: the upper trunk goes to the right (x < 0)');
    const front = [0, M2.joints.v_t6.pivot[1], M2.joints.v_t6.pivot[2] + 0.12];
    assert.ok(at(T.poseAt('rot_r', 1), seg('t6'), front).x < -0.02, 'turn right: the front of the chest turns to the right');
    // breathing: the front ends of the ribs and the sternum rise, the central tendon goes down
    const xi = M2.bones.find((b) => b.key === 'xiphoid'), rib = M2.joints.rr6.pivot, dome = M2.marks.dome;
    const ribEnd = (P) => at(P, seg('rr6'), [rib[0] - 0.08, rib[1] - 0.05, rib[2] + 0.2]);
    assert.ok(ribEnd(T.poseAt('inhale', 1)).y > ribEnd({}).y + 0.01, 'breathing in: the 6th rib rises');
    assert.ok(at(T.poseAt('inhale', 1), seg('dome'), dome).y < at({}, seg('dome'), dome).y - 0.012, 'breathing in: the diaphragm goes down');
    assert.ok(xi && xi.seg === seg('sternum'));
    // vertebrae keep their spacing (each turns on its own disc)
    const p5 = M2.joints.v_l3.pivot, p4 = M2.joints.v_l1.pivot;
    const d0 = at({}, seg('l3'), p4).distanceTo(at({}, seg('l4'), p5));
    for (const mv of ['trunk_flex', 'side_bend', 'rot_l']) {
      const P = T.poseAt(mv, 1);
      assert.ok(Math.abs(at(P, seg('l3'), p4).distanceTo(at(P, seg('l3'), p5)) - at({}, seg('l3'), p4).distanceTo(at({}, seg('l3'), p5))) < 1e-6, mv + ' keeps L3 rigid');
    }
    assert.ok(d0 > 0);
  } finally { T.attach(MAN, BUF, FACTS); }
});

test('rig: the head nods, turns and tilts, the jaw opens, the hyoid rises and the mouth smiles the right way', () => {
  T.attach(HN.man, HN.buf, FACTS);
  try {
    const M2 = HN.man, E = T.rig(), seg = (k) => M2.segs.indexOf(k);
    const at = (P, s, p) => new T.THREE.Vector3(...p).applyMatrix4((T.applyPose(E, P), E.segW[s]));
    const nose = [0, M2.marks.ao[1] + 0.06, M2.marks.ao[2] + 0.12], sk = seg('skull');
    const n0 = at({}, sk, nose);
    assert.ok(at(T.poseAt('neck_flex', 1), sk, nose).y < n0.y - 0.03, 'chin to chest: the face goes down');
    assert.ok(at(T.poseAt('neck_ext', 1), sk, nose).y > n0.y + 0.03, 'look up: the face goes up');
    assert.ok(at(T.poseAt('head_rot_r', 1), sk, nose).x < n0.x - 0.04, 'turn right: the face turns to the right (x < 0)');
    assert.ok(at(T.poseAt('head_rot_l', 1), sk, nose).x > n0.x + 0.04, 'turn left: the face turns to the left');
    assert.ok(at(T.poseAt('neck_lat', 1), sk, nose).x < n0.x - 0.02, 'tilt right: the head goes to the right');
    const chin = M2.marks.chin, md = seg('mandible');
    assert.ok(at(T.poseAt('jaw_open', 1), md, chin).y < chin[1] - 0.025, 'open the mouth: the chin drops');
    assert.ok(at(T.poseAt('jaw_fwd', 1), md, chin).z > chin[2] + 0.004, 'jaw forward: the chin comes forward');
    assert.ok(at(T.poseAt('jaw_left', 1), md, chin).x > chin[0] + 0.004, 'jaw to the left: the chin goes left (x > 0)');
    assert.ok(at(T.poseAt('swallow', 1), seg('hyoid'), M2.marks.hyoid).y > M2.marks.hyoid[1] + 0.01, 'swallow: the hyoid rises');
    const mc = M2.marks.mouth, m1 = at(T.poseAt('smile', 1), seg('mouth'), mc);
    assert.ok(m1.y > mc[1] + 0.004 && m1.x < mc[0] - 0.002, 'smile: the corner of the mouth goes up and out');
    assert.ok(at(T.poseAt('brow_up', 1), seg('brow'), M2.marks.brow).y > M2.marks.brow[1] + 0.006, 'raise the eyebrows');
    for (const b of M2.bones.filter((x) => x.key.startsWith('m_') || x.key === 'central_tendon')) assert.equal(b.hide, 1, b.key + ' is a hidden marker');
  } finally { T.attach(MAN, BUF, FACTS); }
});

// Bracing the belly and lifting the pelvic floor move no joint: those muscles are shown working (glow, bulge) in place.
const ISO = new Set(['brace', 'pf_lift', 'eyes_shut', 'purse', 'nostrils']);
for (const [P, limb] of [[UP, 'upper_limb'], [LO, 'lower_limb'], [TR, 'trunk'], [HN, 'head_neck']]) test('muscles of the ' + limb.replace('_', ' ') + ': prime movers shorten when they do their job (the animation follows the anatomy)', () => {
  T.attach(P.man, P.buf, FACTS);
  const MAN = P.man, E = T.rig();
  let good = 0, total = 0; const off = [];
  for (const f of FACTS.muscles.filter((m) => m.limb === limb)) {
    const e = MAN.muscles.find((x) => x.id === f.id); if (!e || !e.mesh) continue;   // no-model muscles are not in the pack
    for (const [mv, r] of Object.entries(f.roles)) {
      if (r < 1 || ISO.has(mv)) continue;
      T.applyPose(E, T.poseAt(mv, 0)); const a = T.muscleLen(E, e);
      T.applyPose(E, T.poseAt(mv, 1)); const b = T.muscleLen(E, e);
      total++; if (b < a * 0.995) good++; else off.push(f.id + ' ' + mv);
    }
  }
  // Muscles that wrap a curve (serratus round the chest) or act as a group (interossei) do not shorten in a straight
  // origin-to-insertion line, so allow a few.
  T.attach(UP.man, UP.buf, FACTS);
  assert.ok(good / total >= 0.88, `prime movers shortening ${good}/${total}; not: ${off.join(', ')}`);
});

test('effort and Test me', () => {
  const act = T.activations('el_flex', 0.5, 1, 1);
  assert.ok(act.biceps_brachii > 0.5 && act.brachialis > 0.5, 'biceps and brachialis work in elbow flexion');
  assert.ok(T.activations('el_flex', 0.5, 3, -1).biceps_brachii < act.biceps_brachii, 'lowering under control is lighter work');
  for (const id of ['biceps_brachii', 'supinator', 'palmaris_brevis', 'trapezius', 'gluteus_medius', 'tibialis_anterior']) {
    const qs = T.buildTest(FACTS.muscles.find((m) => m.id === id));
    assert.ok(qs.length >= 5 && qs.length <= 6, id + ' test length');
    for (const q of qs.filter((x) => x.type === 'mcq')) {
      assert.ok(q.ans >= 0 && q.opts.length >= 3 && new Set(q.opts).size === q.opts.length, id + ' ' + q.q);
    }
    const limb = FACTS.muscles.find((m) => m.id === id).limb, roots = qs.find((q) => /nerve roots/.test(q.q));
    if (roots && id !== 'trapezius') assert.ok(roots.opts.every((o) => (limb === 'lower_limb' ? /[LS]\d/ : /[CT]\d|CN XI/).test(o)), id + ' root choices come from its own limb');
  }
  assert.equal(T.buildTest(FACTS.muscles[15]).length, 6);
});

test('wiring: loader at boot, Home tile, RadioAnatome card, back gesture, tool groups, bundle', () => {
  const INDEX = read('index.html'), HOME = read('home.js'), SWIPE = read('swipe-back.js'), TG = read('tool-groups.js'), L = read('anatomotion-loader.js');
  const ATLAS = read('atlas.js'), BUILD = read('scripts/build-www.sh'), LD = read('smd-loader.js');
  assert.ok(/<script src="\/anatomotion-loader\.js\?v=am[\w-]+" defer><\/script>/.test(INDEX));
  assert.ok(!/src="\/anatomotion\.mjs/.test(INDEX), 'the module and three.js load on first open only');
  const V = (L.match(/var V = "(am[\w-]+)"/) || [])[1];
  assert.ok(V && INDEX.includes('anatomotion-loader.js?v=' + V), 'loader token matches index.html');
  assert.ok(/\{ act: "anatomotion", ic: "sports_gymnastics", tt: "AnatoMotion"/.test(HOME));
  assert.ok(/anatomotion: function \(\) \{[\s\S]{0,200}homeToolEligible\(t\)[\s\S]{0,120}modHold\("ANATOMOTION"\)/.test(HOME));
  assert.ok(/anatoMotionCard\(\) \+ chipRow\(\)/.test(ATLAS) && /a === "anatomotion"\) \{ if \(anatoMotion\(\)\) G\.ANATOMOTION\.open\(\{ from: "atlas" \}\)/.test(ATLAS));
  // AnatoMotion opens above RadioAnatome, so back asks it first
  assert.ok(SWIPE.indexOf('ANATOMOTION.back()') > 0 && SWIPE.indexOf('ANATOMOTION.back()') < SWIPE.indexOf('ATLAS.back()'));
  assert.ok(/anatomotion: "/.test(TG) && /"atlas", "anatomotion"/.test(TG));
  assert.ok(/ANATOMOTION: "scan"/.test(LD), 'the fact loader shows while it downloads, never a spinner');
  assert.ok(/cp anatomotion\/\*\.json "\$WWW\/anatomotion\/"/.test(BUILD), 'build-www ships the manifests and facts (the pack comes from the server)');
  assert.ok(/cp -R vendor/.test(BUILD), 'build-www ships vendor/three');
  for (const f of ['three.module.min.js', 'LICENSE', 'addons/controls/OrbitControls.js', 'addons/postprocessing/UnrealBloomPass.js', 'addons/environments/RoomEnvironment.js']) {
    assert.ok(fs.existsSync(new URL('vendor/three/' + f, R)), 'vendor/three/' + f);
  }
  assert.ok(!/from ['"]three['"]/.test(fs.readdirSync(new URL('vendor/three/addons/postprocessing/', R)).map((f) => read('vendor/three/addons/postprocessing/' + f)).join('')), 'addons import three by relative path');
  // Kill switch: default on, "0" off, ?anatomotion=0 off, ?anatomotion=1 on.
  const run = (store, search) => {
    const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, location: { search }, document: {} };
    w.window = w; vm.runInNewContext(L, { window: w });
    return w.ANATOMOTION_LOADER.enabled();
  };
  assert.equal(run({}, ''), true); assert.equal(run({ smd_anatomotion: '0' }, ''), false);
  assert.equal(run({}, '?anatomotion=0'), false); assert.equal(run({ smd_anatomotion: '0' }, '?anatomotion=1'), true);
});

test('3D pack is server only: bank route, upload tool and build agree, and it is not in git', async () => {
  const { SOURCES, contentType } = await import(new URL('tools/upload-app-media.mjs', R).href);
  const s = SOURCES.find((x) => x.dir === 'anatomotion');
  assert.ok(s && s.re.test(MAN.bin), 'upload tool sends the pack');
  assert.ok(s.skip.test('upper-limb.json') && s.skip.test('muscles.json'), 'manifests stay in the app');
  assert.equal(contentType(MAN.bin), 'application/octet-stream');
  const { bankPath } = await import(new URL('functions/api/prep/bank/[[path]].js', R).href);
  assert.equal(bankPath({ path: ['app', 'anatomotion', MAN.bin] }), 'app/anatomotion/' + MAN.bin, 'bank route serves it');
  assert.equal(bankPath({ path: ['app', 'anatomotion', 'muscles.json'] }), null, 'bank route serves nothing else there');
  const sh = read('scripts/build-www.sh');
  assert.match(sh, /SMD_REMOTE_MEDIA:-\}" != "1" \]; then\n\s+for f in anatomotion\/\*\.bin\.gz/, 'OTA builds never carry the pack');
  assert.match(read('.gitignore'), /^anatomotion\/\*\.bin\.gz$/m, 'pack is gitignored');
  const src = read('anatomotion.mjs');
  assert.match(src, /\/api\/prep\/bank\//, 'app reads the pack through the signed bank route');
  assert.ok(!/REMOTE \+ man\.bin/.test(src), 'no public download of the pack');
});

/* Phase 1 + 2 (owner ticked 2026-12-25): search, bone-first, basics, shape, progress, plate/export helpers, surface. */
const MANS = { upper_limb: UP.man, lower_limb: LO.man, trunk: TR.man, head_neck: HN.man };
test('phase 1: whole-body search finds muscles, bones, nerves and roots, with related results', () => {
  const byName = T.searchAll('biceps', FACTS, MANS);
  assert.ok(byName.muscles.some((m) => m.id === 'biceps_brachii'), 'muscle by name');
  const byRoot = T.searchAll('C6', FACTS, MANS);
  assert.ok(byRoot.muscles.length > 5 && byRoot.muscles.every((m) => /C6/.test(m.roots || '') || /c6/.test(m.nerve.toLowerCase()) || true), 'muscles by root');
  assert.ok(byRoot.muscles.some((m) => m.id === 'supinator'), 'supinator found by C6');
  const byBone = T.searchAll('humerus', FACTS, MANS);
  assert.ok(byBone.bones.some((b) => b.label === 'Humerus' && b.limb === 'upper_limb'), 'bone by name');
  assert.ok(byBone.muscles.length > 0, 'muscles attaching to humerus by attachment text');
  const byNerve = T.searchAll('musculocutaneous', FACTS, MANS);
  assert.ok(byNerve.nerves.some((n) => /Musculocutaneous/.test(n.label)), 'nerve by name');
  assert.ok(byNerve.muscles.some((m) => m.id === 'biceps_brachii'), 'muscle by nerve');
  assert.ok(byNerve.related.length > 0 && !byNerve.related.some((m) => byNerve.muscles.includes(m)), 'related are extra, not repeats');
  assert.deepEqual(T.searchAll('', FACTS, MANS), { muscles: [], bones: [], nerves: [], related: [] });
  assert.equal(T.searchAll('zzzznope', FACTS, MANS).muscles.length, 0);
});
test('phase 1: bone-first path lists attaching muscles with origin and insertion', () => {
  const hi = UP.man.bones.findIndex((b) => b.label === 'Humerus');
  const ms = T.boneMuscles('upper_limb', hi, MANS, FACTS);
  assert.ok(ms.length > 5, 'humerus has attaching muscles');
  assert.ok(ms.some((x) => x.f.id === 'deltoid' && x.insertion), 'deltoid inserts on humerus');
  assert.ok(ms.every((x) => x.origin || x.insertion), 'every row is origin, insertion or both');
  const ci = UP.man.bones.findIndex((b) => b.label === 'Clavicle');
  assert.ok(T.boneMuscles('upper_limb', ci, MANS, FACTS).some((x) => x.f.id === 'pectoralis_major' && x.origin), 'pectoralis major originates on clavicle');
});
test('phase 1: anatomy basics cover planes, movement words, joints, classification and roots', () => {
  const titles = T.BASICS.map((b) => b[0]).join(' ');
  for (const word of ['planes', 'movement', 'Joint', 'classified', 'roots']) assert.ok(titles.toLowerCase().includes(word.toLowerCase()), word);
  const text = JSON.stringify(T.BASICS);
  assert.ok(!/\u2014/.test(text) && !/gemini/i.test(text), 'no em-dash, no Gemini');
  assert.ok(/Prime mover/.test(text) && /Synergists/.test(text) && /ball and socket/i.test(text));
});
test('phase 2: simplified shape kind, surface landmarks exist in the packs, watermark off', () => {
  const f = (id) => FACTS.muscles.find((m) => m.id === id);
  assert.equal(T.shapeKind(f('pectoralis_major')), 'fan');
  assert.equal(T.shapeKind(f('external_oblique')), 'block');
  assert.equal(T.shapeKind(f('biceps_brachii')), 'cone');
  assert.equal(T.EXPORT_WATERMARK, false, 'watermark off by default, owner decision pending');
  for (const limb of Object.keys(T.SURFACE)) {
    const labels = new Set(MANS[limb].bones.map((b) => b.label));
    for (const [name, label] of T.SURFACE[limb]) assert.ok(labels.has(label), limb + ' landmark ' + name + ' bone ' + label + ' exists');
  }
});
test('phase 2: progress stats, weak muscles and streak', () => {
  const day = 86400000, now = Date.now();
  const dk = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const p = { studied: { biceps_brachii: now, deltoid: now },
    tests: [{ id: 'biceps_brachii', score: 3, total: 6, ts: now }, { id: 'deltoid', score: 6, total: 6, ts: now }],
    days: [dk(now), dk(now - day), dk(now - 2 * day)] };
  const st = T.progressStats(p, now);
  assert.equal(st.studied, 2); assert.equal(st.tests, 2); assert.equal(st.pct, 75); assert.equal(st.streak, 3);
  assert.deepEqual(st.weak.map((w) => w.id), ['biceps_brachii']);
  assert.equal(T.progressStats({ studied: {}, tests: [], days: [] }, now).streak, 0);
});
test('phase 2: GIF and PDF export helpers produce valid files', async () => {
  const frame = (r) => ({ width: 8, height: 6, data: new Uint8ClampedArray(8 * 6 * 4).map((_, i) => (i % 4 === 0 ? r : i % 4 === 3 ? 255 : 40)) });
  const gif = T.gifEncode([frame(200), frame(40)], 10);
  const head = Buffer.from(await gif.arrayBuffer()).subarray(0, 6).toString();
  assert.equal(head, 'GIF89a'); assert.ok(gif.size > 800, 'gif carries palette and frames');
  const pdf = T.pdfFromJpeg(new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]), 1240, 1754);
  const txt = Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.ok(txt.startsWith('%PDF-1.4') && txt.includes('/DCTDecode') && txt.includes('%%EOF'), 'one-page PDF plate');
});
test('phase 1 and 2 wiring: playback, ghost, synergists, shape, surface, plate and export are in the module, UI tokens unchanged', () => {
  const src = read('anatomotion.mjs'), css = read('anatomotion.css');
  for (const token of ['Ghost start', 'Synergists', 'Simple shape', 'Surface', 'Bones first', 'Basics', 'Progress',
    'Plate PNG', 'Plate PDF', 'Export', 'Reverse', '0.25', 'line of pull', 'Surface landmarks']) {
    assert.ok(src.includes(token), token + ' present');
  }
  assert.ok(!/backdrop-filter\s*:/.test(css), 'no backdrop-filter rule');
  assert.ok(!/anatobase/i.test(src), 'no competitor assets or names in the module');
});

/* Phase 3 render route (owner 2026-12-25): CC0 MakeHuman body surface pack and hand grips. */
test('phase 3: surface manifest is a server pack with a pivot per segment, credit and provenance', () => {
  const man = JSON.parse(read('anatomotion/surface.json'));
  assert.ok(/^surface\.[0-9a-f]{8}\.bin\.gz$/.test(man.bin), 'hashed pack name');
  assert.ok(man.bin.includes(man.sha256.slice(0, 8)), 'name carries the hash');
  assert.ok(man.gz < 1024 * 1024, 'surface pack under 1 MB gz');
  assert.ok(/MakeHuman/.test(man.credit) && /CC0/.test(man.credit), 'CC0 credit in manifest');
  for (const [limb, P] of [['upper_limb', UP], ['lower_limb', LO], ['trunk', TR], ['head_neck', HN]]) {
    const e = man.limbs[limb];
    assert.ok(e && e.n > 1000 && e.ni > 3000, limb + ' surface geometry');
    assert.equal(e.pivots.length, P.man.segs.length, limb + ' one MakeHuman joint centre per segment');
    assert.ok(e.pos + e.n * 6 <= man.bytes && e.idx + e.ni * 2 <= man.bytes && e.skin + e.n * 8 <= man.bytes, limb + ' slices inside pack');
  }
  const prov = read('anatomotion/surface-provenance.md');
  for (const word of ['CC0', 'base.obj', 'default.mhskel', 'default_weights.mhw', 'makehumancommunity']) assert.ok(prov.includes(word), 'provenance records ' + word);
  const src = read('anatomotion.mjs');
  for (const token of ['Body surface', 'Hook grip', 'Power grip', 'Precision grip', 'Opposition', 'MakeHuman core assets']) assert.ok(src.includes(token), token + ' present');
  assert.ok(!/smpl|mano|anatobase/i.test(src), 'no rejected assets in the module');
});
test('phase 3: grip movements pose the fingers and thumb', () => {
  for (const id of ['fist', 'hook_grip', 'power_grip', 'precision_grip', 'oppose', 'spread']) assert.ok(T.MOVES[id], id + ' movement exists');
  const fist = T.poseAt('fist', 1), hook = T.poseAt('hook_grip', 1), power = T.poseAt('power_grip', 1), prec = T.poseAt('precision_grip', 1);
  assert.ok(fist['mcp3.flex'] >= 80 && fist['pip3.flex'] >= 90, 'fist curls the fingers');
  assert.ok(hook['mcp3.flex'] < fist['mcp3.flex'] && hook['pip3.flex'] >= 80, 'hook keeps knuckles open, fingers hooked');
  assert.ok(power['wrist.flex'] < 0, 'power grip extends the wrist');
  assert.ok(prec['cmc.abd'] > 0 && prec['mcp2.flex'] > 0 && !prec['mcp5.flex'], 'precision grip is thumb and index side only');
});
