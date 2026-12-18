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
const MAN = JSON.parse(read('anatomotion/upper-limb.json'));
const FACTS = JSON.parse(read('anatomotion/muscles.json'));
// The pack is not in git (server only); CI fetches it with tools/fetch-anatomotion-pack.mjs before the suite.
if (!fs.existsSync(new URL('anatomotion/' + MAN.bin, R))) throw new Error('anatomotion/' + MAN.bin + ' is missing: run node tools/fetch-anatomotion-pack.mjs (needs SMD_TOOL_TOKEN)');
const GZ = fs.readFileSync(new URL('anatomotion/' + MAN.bin, R));
const RAW = zlib.gunzipSync(GZ);
const BUF = RAW.buffer.slice(RAW.byteOffset, RAW.byteOffset + RAW.byteLength);

// The module expects a window; nothing at import time touches the DOM.
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {} };
await import(new URL('anatomotion.mjs', R).href);
const T = globalThis.ANATOMOTION._test;
T.attach(MAN, BUF, FACTS);

test('geometry pack: size, checksum and every slice inside the buffer', () => {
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
  assert.equal(MAN.bones.length, 80);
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

test('facts: 50 upper limb muscles, every one with a model or a plain reason, owner supinator roots', () => {
  assert.equal(FACTS.muscles.length, 50);
  const withMesh = MAN.muscles.filter((m) => m.mesh).map((m) => m.id);
  assert.equal(withMesh.length, 49);
  assert.deepEqual(FACTS.muscles.map((m) => m.id).filter((id) => !withMesh.includes(id)), ['palmaris_brevis']);
  const moves = new Set(FACTS.moves.map((m) => m.id));
  for (const m of FACTS.muscles) {
    for (const k of ['name', 'region', 'nerve', 'blood', 'how', 'clinical', 'daily', 'colour']) assert.ok(m[k], m.id + ' ' + k);
    assert.ok(m.origin.length && m.insertion.length && m.actions.length, m.id + ' origin, insertion, actions');
    for (const mv of Object.keys(m.roles)) assert.ok(moves.has(mv) && T.MOVES[mv], m.id + ' role ' + mv + ' has a movement');
  }
  for (const mv of moves) assert.ok(T.MOVES[mv], 'movement ' + mv + ' is animated');
  const sup = FACTS.muscles.find((m) => m.id === 'supinator');
  assert.equal(sup.roots, 'C6 mainly, with C5 and sometimes C7');
  assert.equal(sup.rootsLit.C6, 1);
  assert.ok(sup.rootsLit.C5 < 1 && sup.rootsLit.C7 < sup.rootsLit.C5);
  assert.deepEqual(FACTS.muscles.find((m) => m.id === 'trapezius').rootsLit, {}, 'trapezius: motor is cranial nerve XI, its C3 C4 are sensory');
  assert.equal(FACTS.status, 'draft');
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

test('muscles: prime movers shorten when they do their job (the animation follows the anatomy)', () => {
  const E = T.rig();
  let good = 0, total = 0; const off = [];
  for (const f of FACTS.muscles) {
    const e = MAN.muscles.find((x) => x.id === f.id); if (!e.mesh) continue;
    for (const [mv, r] of Object.entries(f.roles)) {
      if (r < 1) continue;
      T.applyPose(E, T.poseAt(mv, 0)); const a = T.muscleLen(E, e);
      T.applyPose(E, T.poseAt(mv, 1)); const b = T.muscleLen(E, e);
      total++; if (b < a * 0.995) good++; else off.push(f.id + ' ' + mv);
    }
  }
  // Muscles that wrap a curve (serratus round the chest) or act as a group (interossei) do not shorten in a straight
  // origin-to-insertion line, so allow a few.
  assert.ok(good / total >= 0.88, `prime movers shortening ${good}/${total}; not: ${off.join(', ')}`);
});

test('effort and Test me', () => {
  const act = T.activations('el_flex', 0.5, 1, 1);
  assert.ok(act.biceps_brachii > 0.5 && act.brachialis > 0.5, 'biceps and brachialis work in elbow flexion');
  assert.ok(T.activations('el_flex', 0.5, 3, -1).biceps_brachii < act.biceps_brachii, 'lowering under control is lighter work');
  for (const id of ['biceps_brachii', 'supinator', 'palmaris_brevis', 'trapezius']) {
    const qs = T.buildTest(FACTS.muscles.find((m) => m.id === id));
    assert.ok(qs.length >= 5 && qs.length <= 6, id + ' test length');
    for (const q of qs.filter((x) => x.type === 'mcq')) {
      assert.ok(q.ans >= 0 && q.opts.length >= 3 && new Set(q.opts).size === q.opts.length, id + ' ' + q.q);
    }
    if (id === 'palmaris_brevis') assert.ok(!qs.some((q) => q.type === 'tap'), 'no tap question without a 3D model');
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
