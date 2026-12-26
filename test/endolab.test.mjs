// Endoscopy Lab: the scope model (endolab-model.js), the drawn view (endolab-render.js, against a stand-in 2D
// context), the screens' text and the app wiring.
//   node --test test/endolab.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const FILES = ['endolab-model.js', 'endolab-render.js', 'endolab-gl.js', 'endolab-gl-1.js', 'endolab-video.js', 'endolab.js', 'endolab-loader.js'];

function loadModel() {
  const w = {}; w.window = w;
  vm.runInNewContext(read('endolab-model.js'), { window: w, Math, JSON });
  vm.runInNewContext(read('endolab-render.js'), { window: w, Math, JSON });
  vm.runInNewContext(read('endolab-gl.js'), { window: w, Math, JSON, Float32Array, Uint16Array });
  return { M: w.ENDOLAB_MODEL, R: w.ENDOLAB_RENDER, GL: w.ENDOLAB_GL };
}
const { M, R, GL } = loadModel();

// Steer the tip onto the lumen ahead (what a trainee does by eye) and push; pull back with a clockwise twist when a loop builds.
function autopilot(st, until, maxSteps = 20000) {
  let n = 0;
  while (!until(st) && n < maxSteps) {
    const rt = M.ROUTES[st.routeId], seg = M.segAt(rt, st.s), b = M.bendAt(rt, st.s + 1.5);
    const h = seg.helps && seg.helps.position === st.position ? 0.55 : 1;
    const v = M.rot(b.x * h, b.y * h, -st.torque);
    M.setTip(st, v.x, v.y);
    if (seg.helps && seg.helps.position) M.setPosition(st, seg.helps.position);
    if (st.loop > 8) M.step(st, { push: -1, twist: 1 }, 0.05); else M.step(st, { push: 1 }, 0.05);
    n++;
  }
  return n;
}
function centreTip(st) { const b = M.bendAt(M.ROUTES[st.routeId], st.s + 1.5); const v = M.rot(b.x, b.y, -st.torque); M.setTip(st, v.x, v.y); }

test('every case can be driven to its target without hurting the patient', () => {
  for (const c of M.CASES) for (const seed of [1, 7, 42]) {
    const st = M.newState(c.id, seed);
    const n = autopilot(st, (s) => s.reached);
    assert.ok(st.reached, c.id + ' seed ' + seed + ' did not reach the target');
    assert.ok(st.comfort > 40, c.id + ' comfort ' + st.comfort);
    assert.ok(st.wallTime < 1, c.id + ' time on the wall ' + st.wallTime);
    assert.ok(n * 0.05 < 90, c.id + ' took ' + (n * 0.05) + ' real seconds');
  }
});

test('pushing blind into the wall gives a red-out, hurts and barely advances', () => {
  const st = M.newState('colon-screen', 3);
  st.s = 20;
  const b = M.bendAt(M.ROUTES.colon, st.s + 1.5); M.setTip(st, b.x + 0.95, b.y);
  const s0 = st.s;
  for (let i = 0; i < 60; i++) M.step(st, { push: 1 }, 0.05);
  assert.ok(st.contact > 0.5, 'contact ' + st.contact);
  assert.ok(st.comfort < 100, 'comfort did not fall');
  assert.ok(st.s - s0 < 1.5, 'advanced ' + (st.s - s0) + ' cm blind');
});

test('a sphincter passes only with the lumen centred', () => {
  const st = M.newState('ogd-photo', 1);
  st.s = 16.2;
  const b = M.bendAt(M.ROUTES.ogd, st.s + 1.5);
  M.setTip(st, b.x + 0.6, b.y);
  for (let i = 0; i < 40; i++) M.step(st, { push: 1 }, 0.05);
  assert.ok(st.s < 19, 'passed the upper sphincter off centre: ' + st.s);
  autopilot(st, (s) => s.s > 20, 400);
  assert.ok(st.s > 20, 'did not pass the upper sphincter when centred');
});

test('a sigmoid loop builds on pushing and comes out with pull and a clockwise twist', () => {
  const st = M.newState('colon-screen', 5);
  st.s = 20;
  for (let i = 0; i < 80; i++) { centreTip(st); M.step(st, { push: 1 }, 0.05); }
  assert.ok(st.loop > 2, 'no loop formed: ' + st.loop);
  const before = st.loop;
  for (let i = 0; i < 40; i++) M.step(st, { push: -1, twist: 1 }, 0.05);
  assert.ok(st.loop < before / 2, 'loop ' + before + ' only fell to ' + st.loop);
});

test('every landmark in a photo set can be photographed', () => {
  for (const routeId of ['ogd', 'colon']) {
    const caseId = routeId === 'ogd' ? 'ogd-photo' : 'colon-screen';
    for (const lm of M.LANDMARKS[routeId]) {
      const st = M.newState(caseId, 1);
      let ok = false;
      if (lm.retro) { st.s = 48; st.air = 0.7; ok = M.toggleRetro(st) && M.visibleLandmarks(st).some((l) => l.id === lm.id); }
      else for (let z = lm.near + 0.1; z <= lm.far && !ok; z += 0.25) {
        st.s = lm.at - z; centreTip(st); st.contact = 0;
        ok = M.visibleLandmarks(st).some((l) => l.id === lm.id);
      }
      assert.ok(ok, routeId + ' landmark ' + lm.id + ' never came into view');
      const got = M.capture(st);
      assert.ok(got.some((g) => g.id === lm.id), 'photo missed ' + lm.id);
    }
  }
});

test('every finding can be seen and marked, hidden polyps only by looking behind the fold', () => {
  for (const c of M.CASES) for (let seed = 1; seed <= 12; seed++) {
    const st = M.newState(c.id, seed);
    if (st.bbps) { st.residue = { right: 0, transverse: 0, left: 0 }; st.bbps = { right: 3, transverse: 3, left: 3 }; }
    for (const f of st.findings) {
      let hit = false, plainView = false;
      for (let z = 0.8; z <= 6 && !hit; z += 0.4) {
        st.s = f.at - z;
        const b = M.bendAt(M.ROUTES[st.routeId], st.s + 1.5);
        for (let dx = -0.6; dx <= 0.6 && !hit; dx += 0.15) for (let dy = -0.6; dy <= 0.6 && !hit; dy += 0.15) {
          M.setTip(st, b.x + dx, b.y + dy);
          if (!M.findingVisible(st, f)) continue;
          if (Math.hypot(dx, dy) < 0.2) plainView = true;
          const p = M.project(st, f.at, f.clock, f.kind === 'esoph' ? 1 : 0.96);
          const got = M.hitTest(st, p.x, p.y);
          if (got && got.id === f.id) hit = true;
        }
      }
      assert.ok(hit, c.id + ' seed ' + seed + ': ' + f.kind + ' ' + f.cls + ' at ' + f.at.toFixed(1) + ' could not be marked');
      if (f.hidden) assert.ok(!plainView, c.id + ' seed ' + seed + ': hidden polyp seen without deflecting');
    }
  }
});

test('scoring: right answers score full marks, wrong ones none, Paris size counts', () => {
  const st = M.newState('colon-polyps', 9);
  autopilot(st, (s) => s.reached);
  for (const f of st.findings) M.answer(st, f.id, f.cls, M.sizeBucket(f.sizeMm));
  M.end(st);
  let sc = M.score(st);
  const cls = sc.parts.find((p) => p.id === 'classify'), det = sc.parts.find((p) => p.id === 'detect');
  assert.equal(det.got, det.max); assert.equal(cls.got, cls.max);
  const st2 = M.newState('colon-polyps', 9);
  for (const f of st2.findings) M.answer(st2, f.id, f.cls === 'Is' ? 'IIa' : 'Is', 'large');
  sc = M.score(st2);
  const c2 = sc.parts.find((p) => p.id === 'classify');
  assert.ok(c2.got < c2.max * 0.35, 'wrong answers scored ' + c2.got);
  assert.ok(sc.total >= 0 && sc.total <= 100);
});

test('Boston bowel preparation: adequacy rule and scoring', () => {
  assert.equal(M.bbpsAdequate({ right: 2, transverse: 2, left: 2 }), true);
  assert.equal(M.bbpsAdequate({ right: 1, transverse: 3, left: 3 }), false);
  assert.equal(M.bbpsAdequate({ right: 2, transverse: 2, left: 1 }), false);
  const st = M.newState('colon-screen', 4);
  st.bbpsAnswer = { right: st.bbps.right, transverse: st.bbps.transverse, left: st.bbps.left };
  const p = M.score(st).parts.find((x) => x.id === 'bbps');
  assert.equal(p.got, p.max);
});

test('Forrest, Los Angeles and Paris carry every class, a look and a reference', () => {
  const want = { forrest: ['Ia', 'Ib', 'IIa', 'IIb', 'IIc', 'III'], la: ['A', 'B', 'C', 'D'], paris: ['Ip', 'Isp', 'Is', 'IIa', 'IIb', 'IIc', 'III'], bbps: ['0', '1', '2', '3'] };
  for (const k of Object.keys(want)) {
    assert.equal(JSON.stringify(M.SCHEMES[k].classes.map((c) => c.id)), JSON.stringify(want[k]));
    for (const c of M.SCHEMES[k].classes) assert.ok(c.look && c.look.length > 10, k + ' ' + c.id + ' has no look');
    assert.ok(M.SCHEMES[k].refs.length >= 1);
  }
  for (const c of M.SCHEMES.forrest.classes) assert.ok(c.plan, 'Forrest ' + c.id + ' has no plan');
  for (const c of M.CASES) assert.ok(c.refs.length >= 1 && c.teach && c.stem, c.id);
  assert.equal(M.REVIEW, 'ai_drafted');
});

// A 2D context stand-in: every method is a no-op, gradients take colour stops. Catches throws and NaN coordinates.
function fakeCtx(size = 300) {
  let bad = 0;
  const grad = { addColorStop() {} };
  const target = { canvas: { width: size, height: size } };
  const ctx = new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a) => { if (a.some((x) => !Number.isFinite(x))) bad++; return grad; };
      return (...a) => { if (a.some((x) => typeof x === 'number' && !Number.isFinite(x))) bad++; };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
  return { ctx, bad: () => bad };
}

test('the view draws along every route, in retroflexion, with a red-out and with every lesion', () => {
  for (const c of M.CASES) for (const seed of [2, 11]) {
    const st = M.newState(c.id, seed), end = M.routeEnd(M.ROUTES[st.routeId]);
    for (let s = 0.6; s < end - 0.3; s += 0.7) {
      st.s = s; centreTip(st);
      const f = fakeCtx(); R.draw(f.ctx, st, { now: s * 100, marks: st.findings.map((x) => x.id) });
      assert.equal(f.bad(), 0, c.id + ' bad numbers at ' + s);
    }
    st.contact = 0.9; st.washing = 0.5; const f2 = fakeCtx(); R.draw(f2.ctx, st, { now: 1 }); assert.equal(f2.bad(), 0);
  }
  const st = M.newState('ogd-photo', 1); st.s = 48; st.air = 0.7; M.toggleRetro(st);
  const f = fakeCtx(); R.draw(f.ctx, st, { now: 1 }); assert.equal(f.bad(), 0);
  for (const sc of ['forrest', 'la', 'paris']) for (const cl of M.SCHEMES[sc].classes) {
    const q = Object.assign(M.drillQuestion(5, sc), { cls: cl.id });
    const g = fakeCtx(); const dst = R.drawDrill(g.ctx, q, { now: 500 });
    assert.equal(g.bad(), 0, sc + ' ' + cl.id);
    assert.ok(M.findingVisible(dst, dst.findings[0]) || sc === 'la', 'drill still hides ' + sc + ' ' + cl.id);
  }
});

test('text: ES5, no dashes, Reference not Source, the draft mark', () => {
  for (const f of FILES.concat(['endolab.css'])) {
    const src = read(f);
    assert.ok(!/[–—]/.test(src), f + ' has an en or em dash');
    if (f.endsWith('.js')) assert.ok(!/(^|[^.\w])(let|const) |=>|`/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), f + ' is not ES5');
  }
  const ui = read('endolab.js');
  assert.ok(/>Reference</.test(ui), 'debrief heading says Reference');
  const strings = [...ui.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]).concat([...read('endolab-model.js').matchAll(/"([^"\n]*)"/g)].map((m) => m[1]));
  assert.ok(!strings.some((s) => /\bsources?\b/i.test(s)), 'user text says Source');
  assert.ok(/Draft content, awaiting clinical review/.test(ui));
  assert.ok(!/web app/i.test(ui + read('endolab-model.js')));
});

test('wiring: loader at boot, Home tile with kill switch, back gesture, tool groups', () => {
  const INDEX = read('index.html'), HOME = read('home.js'), SWIPE = read('swipe-back.js'), TG = read('tool-groups.js'), L = read('endolab-loader.js');
  assert.ok(/<script src="\/endolab-loader\.js\?v=edl[\w-]+" defer><\/script>/.test(INDEX));
  assert.ok(!/src="\/endolab\.js/.test(INDEX), 'endolab.js must load on first open only');
  assert.ok(/\{ act: "endolab", ic: "gastroenterology", tt: "EndoVision"/.test(HOME));
  assert.ok(/endolab: function \(\) \{[\s\S]{0,200}homeToolEligible\(t\)/.test(HOME));
  assert.ok(/ENDOLAB\.isOpen\(\)\) return true/.test(SWIPE) && /ENDOLAB\.back\(\)/.test(SWIPE));
  assert.ok(/endolab: "/.test(TG));
  const V = (L.match(/var V = "(edl[\w-]+)"/) || [])[1];
  assert.ok(V && INDEX.includes('endolab-loader.js?v=' + V), 'loader token matches index.html');
  // Kill switch: default on, "0" off, ?endolab=0 off, ?endolab=1 on.
  const run = (store, search) => {
    const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, location: { search }, document: {} };
    w.window = w; vm.runInNewContext(L, { window: w });
    return w.ENDOLAB_LOADER.enabled();
  };
  assert.equal(run({}, ''), true); assert.equal(run({ smd_endolab: '0' }, ''), false);
  assert.equal(run({}, '?endolab=0'), false); assert.equal(run({ smd_endolab: '0' }, '?endolab=1'), true);
});

test('3D view: the mesh is sound along every route, in retroflexion and for every drill still', () => {
  const F = GL.FLOATS;
  const check = (st, t, label, force) => {
    const sc = GL.buildScene(st, t, { force: !!force }), B = sc.buf;
    assert.ok(B.nv > 50 && B.ni > 50, label + ' builds a mesh');
    let bad = 0; for (let k = 0; k < B.nv * F; k++) if (!Number.isFinite(B.v[k])) bad++; assert.equal(bad, 0, label + ' finite vertex data');
    for (let k = 0; k < B.ni; k++) if (B.i[k] >= B.nv) bad++; assert.equal(bad, 0, label + ' index in range');
    assert.ok(sc.decals.length <= GL.NDEC, label + ' decals fit the shader');
    return sc;
  };
  for (const c of M.CASES) {
    const st = M.newState(c.id, 3), end = M.routeEnd(M.ROUTES[st.routeId]);
    for (let s = 0.6; s < end - 0.3; s += 1.3) { st.s = s; centreTip(st); check(st, s, c.id + ' at ' + s.toFixed(1)); }
  }
  const st = M.newState('ogd-photo', 1); st.s = 48; st.air = 0.7; M.toggleRetro(st);
  assert.ok(check(st, 1, 'retroflexion').retro);
  for (const sc of ['forrest', 'la', 'paris']) for (const cl of M.SCHEMES[sc].classes) {
    const q = Object.assign(M.drillQuestion(5, sc), { cls: cl.id });
    check(R.drillState(q), 0.5, sc + ' ' + cl.id, true);
  }
});

test('3D view: the wall lands where the tap test expects it, faces inward and fills the view', () => {
  const F = GL.FLOATS;
  for (const [cid, s, air] of [['ogd-photo', 25, 0.7], ['ogd-photo', 44, 0.5], ['colon-screen', 30, 0.6], ['colon-screen', 12, 0.15]]) {
    const st = M.newState(cid, 4); st.s = s; st.air = air; centreTip(st);
    const B = GL.buildScene(st, 0).buf;
    let inward = 0, n = 0;
    for (let k = 0; k < (GL.NSEG + 1) * 8; k++) {
      const o = k * F, x = B.v[o], y = B.v[o + 1], z = B.v[o + 2];
      // The wall vertex projects back onto the model's screen units, the same ones model.project uses.
      const sa = B.v[o + 6], th = B.v[o + 7], w = GL.wallScreen(st, sa, th, 0, 0.012 * Math.sin(0));
      assert.ok(Math.abs(x / z - w.x) < 1e-3 && Math.abs(-y / z - w.y) < 1e-3, cid + ' vertex ' + k + ' off its screen place');
      // Normals point into the lumen, towards the ring centre.
      const cx = w.cx * z, cy = -w.cy * z, dx = cx - x, dy = cy - y;
      if (B.v[o + 3] * dx + B.v[o + 4] * dy > 0) inward++; n++;
    }
    assert.ok(inward / n > 0.95, cid + ' normals face inward ' + inward + '/' + n);
    // The nearest ring is wider than the view, so a collapsed lumen never leaves black corners.
    let minR = Infinity;
    for (let j = 0; j < GL.NSEG; j++) { const o = j * F; minR = Math.min(minR, Math.hypot(B.v[o] / B.v[o + 2], B.v[o + 1] / B.v[o + 2])); }
    assert.ok(minR > 1.05, cid + ' near ring covers the view (' + minR.toFixed(2) + ')');
  }
});

test('3D view: the flag, the 2D fallback and the overlay', () => {
  const src = read('endolab-gl.js');
  const run = (store, search) => {
    const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, location: { search }, ENDOLAB_MODEL: M };
    w.window = w; vm.runInNewContext(src, { window: w, Math, JSON, Float32Array, Uint16Array });
    return w.ENDOLAB_GL.enabled();
  };
  assert.equal(run({}, ''), true); assert.equal(run({ smd_endolab3d: '0' }, ''), false);
  assert.equal(run({}, '?endolab3d=0'), false); assert.equal(run({ smd_endolab3d: '0' }, '?endolab3d=1'), true);
  // No WebGL: create gives null and the screens keep the 2D drawing.
  assert.equal(GL.create({ getContext: () => null }), null);
  const ui = read('endolab.js');
  assert.ok(/G\.ENDOLAB_GL/.test(ui) && /R\.drawOverlay\(/.test(ui) && /R\.draw\(ctx/.test(ui), 'screens use the 3D view with a 2D fallback');
  assert.ok(/webglcontextlost/.test(ui) && /dispose\(\)/.test(ui), 'a lost context falls back and the context is released');
  const L = read('endolab-loader.js');
  assert.ok(L.indexOf('"endolab-gl.js"') > 0 && L.indexOf('"endolab-gl.js"') < L.indexOf('"endolab.js"'), 'loader injects the 3D view before the screens');
  const f = fakeCtx(); const st = M.newState('ogd-bleed', 2); st.s = 50; st.contact = 0.7;
  R.drawOverlay(f.ctx, st, { now: 100 }); assert.equal(f.bad(), 0);
  // The oesophagitis drill shows the breaks: each grade's top sits inside its own streaks.
  for (const g of ['A', 'B', 'C', 'D']) assert.ok(M.esophAt(g) > 37 && M.esophAt(g) < 39.15, 'grade ' + g);
});

test('real look: flag, real mucosa tiles with credits, camera pass, saliva on the wall', () => {
  const src = read('endolab-gl.js');
  const run = (store, search) => {
    const w = { localStorage: { getItem: (k) => (k in store ? store[k] : null) }, location: { search }, ENDOLAB_MODEL: M };
    w.window = w; vm.runInNewContext(src, { window: w, Math, JSON, Float32Array, Uint16Array });
    return w.ENDOLAB_GL.realOn();
  };
  assert.equal(run({}, ''), true); assert.equal(run({ smd_endolab_real: '0' }, ''), false);
  assert.equal(run({}, '?endolabreal=0'), false); assert.equal(run({ smd_endolab_real: '0' }, '?endolabreal=1'), true);
  // Every tile the view asks for ships, is small, and is credited; build-www copies the folder to the app.
  for (const f of GL.TEXF) {
    const b = readFileSync(new URL('../assets/endolab/' + f, import.meta.url));
    assert.ok(b[0] === 0xff && b[1] === 0xd8, f + ' is a JPEG');
    assert.ok(b.length < (/^wall-/.test(f) ? 90 : 130) * 1024, f + ' is small (' + b.length + ')');   // og-280 is the throat picture the real view already ships
  }
  const cr = read('assets/endolab/CREDITS.md');
  assert.ok(/HyperKvasir/.test(cr) && /CC BY 4\.0/.test(cr) && /osf\.io\/mh9sj/.test(cr), 'credits name the dataset, licence and link');
  assert.ok(/assets\/endolab/.test(read('scripts/build-www.sh')), 'build-www copies the tiles');
  // The tiles wrap a whole number of times round the tube (no seam where th wraps).
  for (const m of GL.FS.match(/th\*\((\d+\.\d+)\/TAU\)/g)) assert.ok(/\((\d+)\.0\//.test(m), 'whole repeats: ' + m);
  assert.ok(/uniform sampler2D uPA, uPB, uT0, uT1, uT2/.test(GL.FS) && /uniform sampler2D uS/.test(GL.PFS), 'tissue shading and the camera pass are in');
  // Saliva is placed with project(), so it sits on the wall and moves with the view.
  const r = read('endolab-render.js');
  assert.ok(/function drawSaliva[\s\S]*?M\.project\(st, cl\.at/.test(r), 'saliva is fixed to the wall');
  const f = fakeCtx(); const st = M.newState('ogd-photo', 2); st.s = 25; st.tipX = 0.3;
  R.drawOverlay(f.ctx, st, { now: 100 }); assert.equal(f.bad(), 0);
  // Red-out, NBI and the hole fill live in the camera pass; the NBI button toggles st.light; saliva hides on red-out.
  assert.ok(/uRed/.test(GL.PFS) && /uNbi/.test(GL.PFS) && /s0\.a<0\.5/.test(GL.PFS), 'red-out, NBI and hole fill are in the camera pass');
  const ui = read('endolab.js');
  assert.ok(/data-act="nbi"/.test(ui) && /r\.s\.light = r\.s\.light === "nbi" \? "white" : "nbi"/.test(ui), 'NBI button toggles the light');
  assert.ok(/!\(st\.contact > 0\.5\) && !real\) drawSaliva/.test(r), 'no saliva over a red-out or a real frame');
  // The real look draws the octagonal frame of a video processor; the stage drops its round mask.
  assert.ok(/function viewPath[\s\S]*?lineTo/.test(r) && /\.edl-oct \.edl-canvas \{ border-radius: 0; \}/.test(read('endolab.css')), 'octagonal view');
  // NBI off the camera pass (2D layer, 2D fallback, no pass) uses a CSS colour matrix that must equal the shader's.
  const sh = GL.PFS.match(/c=vec3\(c\.g,c\.b\*([\d.]+)\+c\.g\*([\d.]+),c\.b\*([\d.]+)\+c\.g\*([\d.]+)\)\*([\d.]+)/);
  assert.ok(sh, 'shader NBI mapping found');
  const [b1, g1, b2, g2, k] = sh.slice(1).map(Number);
  const css = ui.match(/var NBI_M = "([^"]+)"/)[1].trim().split(/\s+/).map(Number);
  const want = [0, k, 0, 0, 0, 0, g1 * k, b1 * k, 0, 0, 0, g2 * k, b2 * k, 0, 0, 0, 0, 0, 1, 0];
  want.forEach((w, i) => assert.ok(Math.abs(css[i] - w) < 1e-6, 'NBI matrix entry ' + i + ': ' + css[i] + ' vs ' + w));
  assert.ok(/nbiFilter\(cv, nbi\)/.test(ui) && /nbiFilter\(\$\("edlGL"\), nbi && !\(st\.gl && st\.gl\.postOk/.test(ui), 'filter on the 2D layer always, on the 3D canvas only without the pass');
  const f2 = fakeCtx(); const st2 = M.newState('ogd-photo', 2); st2.s = 30; st2.contact = 1; st2.light = 'nbi';
  R.drawOverlay(f2.ctx, st2, { now: 100 }); assert.equal(f2.bad(), 0);
});

test('real photos: every photo the sheet can show ships, is small, credited, and the button has a kill switch', () => {
  const ui = read('endolab.js');
  const block = ui.match(/var PHOTOS = \{([\s\S]*?)\n  \};/)[1];
  const keys = [...block.matchAll(/"?([a-z-]+)"?: \{ n: (\d+), title: "([^"]+)"/g)].map((m) => [m[1], +m[2], m[3]]);
  assert.ok(keys.length >= 9, 'topics listed');
  const src = JSON.parse(read('assets/endolab/SOURCES.json')).photos;
  for (const [k, n] of keys) for (let i = 1; i <= n; i++) {
    const name = 'ph-' + k + '-' + i + '.jpg';
    const b = readFileSync(new URL('../assets/endolab/' + name, import.meta.url));
    assert.ok(b[0] === 0xff && b[1] === 0xd8 && b.length < 90 * 1024, name + ' is a JPEG under 90 KB');
    assert.ok(src[name], name + ' has its HyperKvasir source recorded');
  }
  // Every topic offered on a route exists, and the photos used put the credit in the debrief.
  const topics = JSON.parse(ui.match(/var PHOTO_TOPICS = (\{[^;]+\});/)[1].replace(/(\w+):/g, '"$1":'));
  for (const r of Object.values(topics)) for (const k of r) assert.ok(keys.some((x) => x[0] === k), 'topic ' + k + ' has photos');
  assert.ok(/HyperKvasir/.test(ui.match(/var PHOTO_REF = "([^"]+)"/)[1]) && /r\.photoSeen\) refs\.push\(PHOTO_REF\)/.test(ui), 'credited in the debrief');
  assert.ok(/smd_endolab_photos"\) !== "0"/.test(ui) && /photosOn\(\) \? '<button class="edl-btn" data-act="realpic"/.test(ui), 'flag hides the button');
  assert.ok(/ph-\*\.jpg/.test(read('assets/endolab/CREDITS.md')), 'credits describe the photos');
});

test('lens: fog on entry clears, a wash leaves a drop that slides off, the wall smears, fast moves blur', () => {
  const st = M.newState('ogd-photo', 3), run = (sec, input) => { for (let i = 0; i < sec * 20; i++) M.step(st, input || {}, 0.05); };
  assert.ok(st.lens.fog === 1, 'fogged on entry');
  run(2); assert.ok(st.lens.fog > 0.2 && st.lens.fog < 0.6, 'fog clearing ' + st.lens.fog);
  run(2); assert.equal(st.lens.fog, 0, 'fog gone in about 4 s');
  run(0.5, { wash: true }); assert.ok(st.lens.wet === 1 && !st.lens.drop, 'wet while washing, no drop yet');
  run(0.05); const d = st.lens.drop; assert.ok(d && Math.abs(d.x) < 1 && d.r > 0.1, 'a drop is left after the wash');
  const y0 = d.y; run(1.5); assert.ok(st.lens.drop && st.lens.drop.y > y0, 'the drop slides down');
  run(7); assert.ok(!st.lens.drop && st.lens.wet === 0, 'drop and film gone within about 9 s');
  st.contact = 1; M.lensStep(st, false, 1); assert.ok(st.lens.smear > 0.8, 'the wall smears the lens');
  st.contact = 0; M.lensStep(st, true, 1); assert.ok(st.lens.smear < 0.2, 'a wash clears the smear');
  // Stills for the drill are clean photos.
  assert.equal(R.drillState(M.drillQuestion(5, 'paris')).lens, null);
  // Motion blur: none when still or after a pause, along the move when fast, capped.
  const a = GL.viewPose(st), same = GL.motionBlur(a, a, 1 / 60);
  assert.ok(same.every((v) => v === 0), "no blur when still");
  const st2 = Object.assign({}, st, { tipX: st.tipX + 0.05 }), mb = GL.motionBlur(a, GL.viewPose(st2), 1 / 60);
  assert.ok(Math.abs(mb[0]) > 0.005 && Math.abs(mb[1]) < 1e-9, 'a sideways move blurs sideways ' + mb);
  assert.ok(Math.hypot(mb[0], mb[1]) <= 0.05 + 1e-9, 'capped');
  assert.ok(GL.motionBlur(a, GL.viewPose(st2), 0.5).every((v) => v === 0), 'a pause is not a move');
  assert.ok(/uniform vec4 uLens, uDrop, uMb/.test(GL.PFS), 'the camera pass takes the lens and the motion');
  // Without the camera pass the 2D layer draws the lens; the full 2D view refracts the drop.
  st.lens = { fog: 0.5, wet: 0.5, smear: 0.5, smearSeed: 2, drop: { x: 0.2, y: 0.1, r: 0.15, a: 1 } };
  const f = fakeCtx(); R.drawOverlay(f.ctx, st, { now: 10, lens: true }); assert.equal(f.bad(), 0);
  const f2 = fakeCtx(); R.draw(f2.ctx, st, { now: 10 }); assert.equal(f2.bad(), 0);
  assert.ok(/lens: !st\.gl\.postOk\(\)/.test(read('endolab.js')), 'the 2D lens is used only when the pass did not draw');
});

test('saliva: foam on the upper oesophagus wall that suction clears, bubbles that drift and pop', () => {
  const st = M.newState('ogd-photo', 5);
  assert.equal(st.froth.length, M.FOAM.length); assert.equal(st.bubbles.length, M.SALIVA.length);
  for (const f of M.FOAM.filter((x) => x.at < 30)) assert.ok(f.at > 19 && f.at < 25, 'foam sits just below the upper sphincter');
  assert.ok(M.FOAM.some((x) => x.at > 41 && x.at < 55), 'and froth lies on the gastric body');
  // Suction clears the patches just ahead of the tip, not those far down; a wash only thins them.
  st.s = 19.2; const far = st.froth[3];
  for (let i = 0; i < 80; i++) M.step(st, { suction: true }, 0.05);
  assert.ok(st.froth[0] < 0.1 && st.froth[1] < 0.5, 'near foam sucked away ' + st.froth);
  assert.ok(st.froth[3] > far * 0.5, 'far foam stays ' + st.froth[3]);
  const st2 = M.newState('ogd-photo', 5); st2.s = 19.2;
  for (let i = 0; i < 40; i++) M.step(st2, { wash: true }, 0.05);
  assert.ok(st2.froth[0] > 0.5 && st2.froth[0] < 1, 'wash thins foam a little ' + st2.froth[0]);
  // The 3D view gets the patches in reach with what is left of each; the shader shades them on the wall.
  const sc = GL.buildScene(st2, 0);
  assert.ok(sc.foam.length >= 2 && sc.foam.every((f) => f.a > 0 && f.hl > 0), 'foam patches go to the 3D view');
  assert.equal(GL.buildScene(st, 0).foam.filter((f) => f.s === M.FOAM[0].at).length, 0, 'a cleared patch is not drawn');
  assert.ok(/uniform vec4 uFoamA\[4\]; uniform vec4 uFoamB/.test(GL.FS), 'foam is part of the lit wall');
  assert.equal(GL.buildScene(M.newState('colon-screen', 1), 0).foam.length, 0, 'no saliva foam in the colon');
  // Bubbles: suction near a cluster pops them; time alone pops them too; the drill still has none.
  const st3 = M.newState('ogd-photo', 5); st3.s = 21;
  for (let i = 0; i < 60; i++) M.step(st3, { suction: true }, 0.05);
  assert.ok(st3.bubbles[0] < 0.2 && st3.bubbles[4] === 1, 'suction pops the near cluster only');
  const r = read('endolab-render.js');
  assert.ok(/var tp = 60 \+ hash/.test(r) && /Math\.sin\(t \* 0\.021/.test(r), 'bubbles have their own pop time and drift');
  const ds = R.drillState(M.drillQuestion(3, 'la')); assert.ok(ds.froth === null && ds.bubbles === null, 'drill stills are clean');
  for (const t of [0, 200, 900]) { const f = fakeCtx(); const s4 = M.newState('ogd-photo', 2); s4.s = 20; s4.t = t; R.draw(f.ctx, s4, { now: 1 }); R.drawOverlay(f.ctx, s4, { now: 1 }); assert.equal(f.bad(), 0); }
});

test('hand: the idle view is never still but moves like a quiet real hand; the tip lags the wheels; taps stay true', () => {
  const st = M.newState('ogd-photo', 9); st.s = 28; centreTip(st);
  const dt = 1 / 30, pans = [], rolls = []; let prev = null;
  for (let i = 0; i < 30 * 40; i++) {
    M.step(st, {}, dt);
    const c = M.ringCentre(st, 3), r = M.twist(st);
    if (prev) { pans.push(Math.hypot(c.x - prev.x, c.y - prev.y) / dt / 2); rolls.push(Math.abs(r - prev.r) / dt * 57.3); }
    prev = { x: c.x, y: c.y, r };
  }
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  // REAL-Colon 001-011, quietest third of frames: pan 0.004 to 0.07 frame widths/s, roll about 0.1 to 0.5 deg/s.
  assert.ok(med(pans) > 0.01 && med(pans) < 0.05, 'idle pan ' + med(pans));
  assert.ok(Math.max(...pans) < 0.09, 'idle never jumps');
  assert.ok(med(rolls) > 0.03 && med(rolls) < 0.5, 'idle roll ' + med(rolls));
  assert.ok(pans.filter((x) => x < 1e-4).length === 0, 'never perfectly still');
  // Lag: a sudden turn of the wheels moves the view about two thirds of the way in 0.15 s and fully by 0.6 s.
  const o0 = M.lumenOffset(st, 1.5).x; M.setTip(st, st.tipX + 0.3, st.tipY);
  M.step(st, {}, 0.15); const o1 = M.lumenOffset(st, 1.5).x;
  for (let i = 0; i < 9; i++) M.step(st, {}, 0.05); const o2 = M.lumenOffset(st, 1.5).x;
  assert.ok(o0 - o1 > 0.14 && o0 - o1 < 0.26, 'lag at 0.15 s ' + (o0 - o1));
  assert.ok(Math.abs(o0 - o2 - 0.3) < 0.05, 'caught up ' + (o0 - o2));
  // Whatever the hand does, the tap test, the 2D drawing and the 3D wall use the same pose.
  const f = { id: 'x', kind: 'polyp', at: st.s + 3, clock: 4 }, p = M.project(st, f.at, f.clock, 1);
  const w = GL.wallScreen(st, f.at, M.clockRad(f.clock), 0, 0);
  assert.ok(Math.abs(w.x - (w.cx + (p.x - w.cx) * w.m)) < 0.06 && Math.abs(p.x - M.ringCentre(st, 3).x - Math.sin(M.clockRad(4) + M.twist(st)) * p.r) < 1e-9, 'one pose for all');
  assert.ok(/M\.twist\(st\)/.test(read('endolab-gl.js')) && !/st\.torque/.test(read('endolab-gl.js')) && !/st\.torque/.test(read('endolab-render.js')), 'the views read the twist with the hand roll');
  assert.ok(/if \(stillMotion\(\)\) s\.hand = null/.test(read('endolab.js')), 'reduced motion turns the hand off');
});

test('bleeding in 3D: a lit jet for Ia, blood running to the dependent wall for Ia and Ib, washed off and creeping back', () => {
  const mk = (cls) => { const st = M.newState('ogd-bleed', 4); st.findings = [{ id: 'u', kind: 'ulcer', scheme: 'forrest', cls, at: 58.5, clock: 7, sizeMm: 12, hidden: false }]; st.s = 56.6; centreTip(st); return st; };
  const blood = (sc) => { let n = 0; for (let k = 0; k < sc.buf.nv; k++) if (sc.buf.v[k * GL.FLOATS + 16] === 8) n++; return n; };
  const runs = (sc) => sc.decals.filter((d) => d.kind === 7);
  const ia = GL.buildScene(mk('Ia'), 1.1), ib = GL.buildScene(mk('Ib'), 1.1), iia = GL.buildScene(mk('IIa'), 1.1);
  assert.ok(blood(ia) > 150 && runs(ia).length === 1, 'Ia: a jet and a run of blood');
  assert.ok(blood(ib) === 0 && runs(ib).length === 1, 'Ib: a run of blood, no jet');
  assert.ok(ia.buf.skin.cls === 'Ia' && ia.buf.skin.at === 58.5 && ia.buf.skin.film === 1, 'the ulcer wears its picture, bleeding');
  for (const c of ['Ia', 'Ib', 'IIa', 'IIb', 'IIc', 'III']) assert.ok(existsSync(new URL('../assets/endolab/lx-f-' + c + '-bulb-04.jpg', import.meta.url)), c + ' picture ships');
  assert.equal(GL.buildScene(M.newState('colon-polyps', 1), 1).buf.skin, null, 'no ulcer picture without an ulcer');
  assert.ok(blood(iia) === 0 && runs(iia).length === 0, 'IIa has no active bleeding');
  // The jet pulses with the heart: longer at the beat than between beats.
  const reach = (t) => { const sc = GL.buildScene(mk('Ia'), t); let m = 0; const o = sc.buf.v; for (let k = 0; k < sc.buf.nv; k++) if (o[k * GL.FLOATS + 16] === 8) m = Math.max(m, Math.hypot(o[k * GL.FLOATS], o[k * GL.FLOATS + 1], o[k * GL.FLOATS + 2])); return m; };
  assert.ok(reach(1 / 1.2 * 0.175 + 5) > reach(1 / 1.2 * 0.7 + 5), 'the jet lengthens with each beat');
  // The run heads for 6 o'clock (the dependent wall) and the wash clears it; it creeps back afterwards.
  const st = mk('Ib'); const d0 = runs(GL.buildScene(st, 1))[0];
  assert.ok(Math.abs(d0.hw) >= 0.35 && d0.cls > 0.8, 'run towards the dependent wall');
  for (let i = 0; i < 20; i++) M.step(st, { wash: true }, 0.05);
  assert.ok(st.bleedFilm < 0.01, 'a wash clears the run');
  for (let i = 0; i < 40; i++) M.step(st, {}, 0.05);
  assert.ok(st.bleedFilm > 0.3 && st.bleedFilm < 0.6, 'blood creeps back ' + st.bleedFilm);
  assert.ok(/B\.x>6\.5&&B\.x<7\.5\){/.test(GL.FS) && /wBl=max/.test(GL.FS), 'the run and fresh blood are shaded on the wall');
  // The 2D layer over the 3D view no longer draws the flat jet; the 2D fallback still does.
  const r = read('endolab-render.js'), ov = r.slice(r.indexOf('function drawOverlay('), r.indexOf('function drawMarks('));
  assert.ok(!/drawBleed/.test(ov) && /function drawUlcer[\s\S]*?drawBleed/.test(r), 'jet in 3D, flat jet only in the 2D fallback');
});

test('throat in 3D: the space before the larynx is wide, so the larynx fills the view, and it narrows to the slit beyond', () => {
  const st = M.newState('ogd-photo', 1); st.s = 11.5; st.air = 0.6; centreTip(st);
  const half = (s) => { const w = GL.wallScreen(st, s, 0, 1, 0); return Math.abs(w.y - w.cy); };
  assert.ok(half(12.9) > 0.9, 'the plate reaches the edge of the view: ' + half(12.9));
  assert.ok(half(14.4) < 0.12, 'the sphincter beyond is a closed slit: ' + half(14.4));
});

test('epiglottis in 3D: an arch above the larynx on the way in, clear of the opening, behind the scope once it is past', () => {
  const pts = (s) => {
    const st = M.newState('ogd-photo', 1); st.s = s; st.air = 0.6; centreTip(st);
    const b = GL.buildScene(st, 1).buf, F = GL.FLOATS, out = [];
    for (let k = b.nv - 27 * 49; k < b.nv; k++) out.push([b.v[k * F] / b.v[k * F + 2], b.v[k * F + 1] / b.v[k * F + 2]]);
    return out;
  };
  const near = pts(9); assert.ok(near.some(([x, y]) => Math.abs(x) < 0.5 && y < 0.95 && y > 0.4), 'in view above the larynx');
  assert.ok(near.every(([, y]) => y > 0.25), 'never over the opening');
  assert.ok(pts(11.3).every(([, y]) => y > 1), 'out of view once the tip has passed');
});

test('sculpted throat: the file is sound, replaces the plate, meets the wall, clears the tip all the way in, and is optional', () => {
  const f = readFileSync(new URL('../assets/endolab/throat.bin', import.meta.url)), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.length), F = GL.FLOATS;
  const at = (s) => { const st = M.newState('ogd-photo', 1); st.s = s; st.air = 0.6; centreTip(st); return st; };
  const plain = GL.buildScene(at(9), 1).buf.nv;
  assert.equal(GL.setThroat(buf.slice(0, 900)), false, 'a cut-off file is refused');
  try {
    assert.equal(GL.setThroat(buf), true);
    for (let s = 8; s < 14.5; s += 0.1) {
      const b = GL.buildScene(at(s), 1).buf; assert.ok(b.nv > 0 && b.nv < 30000 && b.ni < 180000 && b.ni % 3 === 0, 'fits the buffers at ' + s);
      for (let i = 0; i < b.ni; i++) assert.ok(b.i[i] < b.nv);
      let near = 9; for (let k = 0; k < b.nv; k++) { const o = k * F; for (let j = 0; j < 10; j++) if (!Number.isFinite(b.v[o + j])) assert.fail('a number is missing at ' + s); if (b.v[o + 2] > 0.02 && b.v[o + 2] < 0.12) near = Math.min(near, Math.hypot(b.v[o], b.v[o + 1])); }
      assert.ok(near > 0.10, 'the lens never enters the tissue: ' + near.toFixed(3) + ' cm at ' + s.toFixed(1));
    }
    assert.notEqual(GL.buildScene(at(9), 1).buf.nv, plain, 'it takes the place of the plate');
  } finally { GL.setThroat(null); }
  assert.equal(GL.buildScene(at(9), 1).buf.nv, plain, 'and without it the plate is back');
});

test('oesophagus in 3D with little air: uneven folds close it to a cleft, and air opens it', () => {
  const ring = (air) => { const st = M.newState('ogd-photo', 1); st.s = 27; st.air = air; centreTip(st); return Array.from({ length: 96 }, (_, i) => { const w = GL.wallScreen(st, 29, i / 96 * Math.PI * 2, 3, 0); return w.r * w.m; }); };
  const shut = ring(0.05), open = ring(0.7), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(mean(shut) < 0.45 * mean(open), 'closed ' + mean(shut) + ' open ' + mean(open));
  const peaks = shut.map((v, i) => [i, v]).filter(([i, v]) => v > shut[(i + 95) % 96] && v >= shut[(i + 1) % 96] && v > mean(shut));
  assert.ok(peaks.length >= 2 && peaks.length <= 5, 'creases: ' + peaks.length);
  assert.ok(Math.min(...shut) > 0, 'the wall never crosses itself');
});

test('throat: the oesophageal opening is marked in every frame, widens into the oesophagus, and the larynx stays upright', () => {
  const og = JSON.parse(readFileSync(new URL('../assets/endolab/og.json', import.meta.url), 'utf8'));
  const fr = og.frames.slice(og.segments.pharynx[0], og.segments.uos[1] + 1);
  assert.ok(fr.every(f => f.up && f.lumen && f.cy >= 0.5), 'opening marked, at or below the middle, larynx never turned');
  assert.ok(fr[0].cy > 0.65 && Math.abs(fr[fr.length - 1].cy - 0.5) < 0.02, 'below the larynx at first, centred at the end');
  const st = M.newState('ogd-photo', 1); st.hand = null; st.s = 10;
  M.setTip(st, 0, 0); assert.match(M.coach(st), /oesophageal opening, not the glottis\. Steer down/);
  const o = M.lumenOffset(st, 1.5); M.setTip(st, st.tipX + o.x, st.tipY + o.y);
  assert.match(M.coach(st), /opening is ahead/);
});

test('throat: the coach asks for both pyriform fossae first, then the opening; pushing on is never blocked', () => {
  const st = M.newState('ogd-photo', 1); st.hand = null;
  assert.match(M.coach(st), /Look first: steer left, then right/);
  M.setTip(st, -0.9, 0); M.step(st, {}, 0.05); st.hand = null;
  assert.match(M.coach(st), /^Left side seen\. Now steer right/);
  M.setTip(st, 0.9, 0); M.step(st, {}, 0.05); st.hand = null; M.setTip(st, 0, 0);
  assert.match(M.coach(st), /oesophageal opening, not the glottis/);
  const b = M.newState('ogd-photo', 1); b.hand = null; b.s = 10; assert.doesNotMatch(M.coach(b), /fossa/);
});

test('cases open in the 3D models; Real view is remembered; no 3D means real frames', () => {
  const w = { ENDOLAB_MODEL: M, localStorage: { getItem: () => '0' } }; vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const V = w.ENDOLAB_VIDEO; V.show(false); assert.equal(V.on(), false); V.show(true); assert.equal(V.on(), true);
  const src = read('endolab.js');
  assert.match(src, /startGL\(\);\s+if \(G\.ENDOLAB_VIDEO\) G\.ENDOLAB_VIDEO\.show\(!st\.gl \|\| realFirst\(\)\);/);
  assert.match(src, /setItem\("smd_endolab_view", real \? "real" : "3d"\)/);
  assert.match(src, /function dropGL\(\) \{\s+if \(!st\.gl\) return;\s+if \(G\.ENDOLAB_VIDEO\) G\.ENDOLAB_VIDEO\.show\(true\)/);
});

test('colon frames: every segment travels, with measured motion and frames on disk', () => {
  const d = JSON.parse(read('assets/endolab/rc.json')), fl = JSON.parse(read('assets/endolab/rc-flow.json')), n = d.frames.length;
  assert.equal(fl.f.length, n); assert.ok(existsSync(new URL('../assets/endolab/rc-' + String(n - 1).padStart(3, '0') + '.jpg', import.meta.url)) && !existsSync(new URL('../assets/endolab/rc-' + String(n).padStart(3, '0') + '.jpg', import.meta.url)));
  for (const s of M.ROUTES.colon.segments) assert.ok(d.segments[s.id] && d.segments[s.id][1] > d.segments[s.id][0], s.id);
  for (let i = 1; i < n; i++) assert.ok(d.frames[i].f > d.frames[i - 1].f, 'withdrawal order');
  assert.ok(fl.f.filter(Boolean).length > n * 0.7, 'most steps move instead of dissolving');
  for (const f of d.frames) assert.ok(f.f < 20905 || f.f > 21085, 'the possible real polyp stays out');
});

test('colon polyps are raised out of the living wall, with the drawn ones as fallback', () => {
  const live = read('endolab-live.js'), vid = read('endolab-video.js');
  for (const [k, n] of Object.entries({ Is: 1, Ip: 2, Isp: 3, IIa: 4, IIb: 5, IIc: 6 })) assert.ok(new RegExp(k + ': ' + n + '[ ,}]').test(vid), k);
  assert.ok(/if\(P\.z>0\.\)k=lesion\(k\)/.test(live));
  const st = M.newState('colon-polyps', 3), f = st.findings[0]; Object.assign(f, { cls: 'Is', hidden: false, clock: 3 }); st.findings.length = 1; st.s = f.at - 2;
  const ops = (id) => { const c = fakeCtx(); let n = 0; const ctx = new Proxy(c.ctx, { get: (o, k) => { if (k === 'fill' || k === 'drawImage') n++; return o[k]; }, set: (o, k, v) => { o[k] = v; return true; } });
    R.draw(ctx, st, { now: 1, base: () => { st.wallId = id; return true; } }); return n; };
  assert.ok(ops(f.id) < ops(null), 'the drawn polyp is skipped only when the wall raised it');
  assert.ok(/real && st\.wallId === f\.id\) continue/.test(read('endolab-render.js')), 'never drawn twice');
});

test('the case header is one short line', () => {
  assert.ok(/c\.title\.split\(":"\)\[0\], st\.run\.coached/.test(read('endolab.js')));
  for (const c of M.CASES) assert.ok(c.title.split(':')[0].length <= 22, c.title);
  assert.ok(/\[data-view=run\] \.edl-title h1 \{[^}]*white-space: nowrap/.test(read('endovision.css')));
});

test('water: the jet crosses the view, lands, runs down and pools, then clears; suction drains it faster', () => {
  const w0 = {}; vm.runInNewContext(read('endolab-water.js'), { window: w0, Math, Float32Array, Object });
  const W = w0.ENDOLAB_WATER, run = (w, held, suction, sec) => { for (let t = 0; t < sec; t += 0.02) W.flow(w, held, suction, 0.02); return w; };
  const w = run(W.fresh(), true, false, 0.06); assert.ok(w.lead > 0.2 && w.lead < 1 && w.hit === 0 && w.film === 0, 'nothing splashes before the jet lands');
  run(w, true, false, 2.5); assert.ok(w.lead === 1 && w.hit === 1 && w.film === 1 && w.pool > 0.3 && w.bead === 1);
  const a = Object.assign({}, w), b = Object.assign({}, w); run(a, false, false, 0.5); assert.ok(a.lead === 0 && a.hit === 0 && a.film > 0.7, 'the jet stops, the wall stays wet');
  run(a, false, false, 1); run(b, false, true, 1.5); assert.ok(b.film === 0 && b.pool < a.pool, 'suction drains it faster');
  run(a, false, false, 10); for (const k of ['lead', 'hit', 'film', 'pool', 'bead']) assert.equal(a[k], 0, k + ' clears');
  assert.ok(/smd_endolab_water"\) !== "0"/.test(read('endolab-water.js')), 'kill switch');
});

test('living wall: forward path, motion fields, air, steering and quiet motion settings', () => {
  const w = {}; vm.runInNewContext(read('endolab-live.js'), { window: w, Math, JSON, Float32Array, Uint8Array, Object });
  const L = w.ENDOLAB_LIVE, og = JSON.parse(read('assets/endolab/og.json')), fl = JSON.parse(read('assets/endolab/og-flow.json'));
  assert.equal(fl.f.length, og.frames.length, 'one entry a frame: run scripts/endolab-flow.py after any change to the frames');
  assert.ok(fl.f.every(s => s === null || Buffer.from(s, 'base64').length === fl.n * fl.n * 2));
  for (const [k, [a, z]] of Object.entries(og.segments)) {
    assert.ok(!fl.skip.includes(a) && !fl.skip.includes(z), k + ' keeps its first and last frame');
    const kept = og.frames.slice(a, z + 1).filter((f, i) => f.clear !== false && !fl.skip.includes(a + i));
    assert.ok(kept.length >= 4, k + ' still has a run of frames');
  }
  assert.ok(Math.abs(L.shutOf(0.55)) < 1e-9 && L.shutOf(0.1) > 1 && L.shutOf(1) < 0, 'suction shuts the lumen, air opens it');
  assert.ok(L.shutOf(0) < 2.2, 'the wall never folds back on itself');
  const o = { cA: [0.5, 0.5], cB: [0.5, 0.5], f: 0, S: 2.35, tq: 0, L: [0.6, 0] }, q = L.place(o);
  assert.ok(q.x + q.ex > 0.55, 'steering swings the lumen across the view');
  for (const c of [[0.1, 0.9], [0.9, 0.2], [0.5, 0.5]]) {   // an unmatched pair: the picture reaches the edge of the view, never past it
    const g = { b: 1, cA: c, cB: [1 - c[0], 1 - c[1]], f: 0.5, S: 2.35, tq: 0.8, L: [0.3, -0.4] }, e = L.place(g), u = L.own(g, c, e), k = Math.cos(0.8), s = Math.sin(0.8);
    const mx = u[0] + (-e.x * k - e.y * s) / 2.35, my = u[1] + (e.x * s - e.y * k) / 2.35;
    assert.ok(Math.hypot(mx - 0.5, my - 0.5) <= 0.5 - 1 / 2.35 + 1e-6, 'covered');
  }
  const far = L.place(Object.assign({}, o, { L: [3, 0] })); assert.ok(far.x + far.ex < 1, 'and stops at the edge of the picture');
  for (let t = 0; t < 40; t += 0.1) for (const g of ['oesophagus', 'body', 'antrum', 'd2']) { const l = L.life('ogd', g, 30, t); assert.ok(Math.abs(l.by) < 0.05 && l.pul < 0.06 && l.ringA < 0.1); }
  assert.ok(/prefers-reduced-motion/.test(read('endolab-live.js')) && /smd_endolab_live"\) !== "0"/.test(read('endolab-live.js')), 'reduced motion and kill switch');
  assert.ok(/endolab-live\.js", "endolab-water\.js", "endolab-video\.js/.test(read('endolab-loader.js')), 'loaded before the frame player');
});

test('throat: no painted glottis decal (it read as a cartoon on the phone); less glare on the pharynx', () => {
  const st = M.newState('ogd-photo', 2); st.s = 10.2; centreTip(st);
  assert.equal(GL.buildScene(st, 0).decals.filter((d) => d.kind === 4 && d.cls === 1).length, 0, 'no glottis decal');
  assert.ok(/1\.0-0\.9\*\(1\.0-smoothstep\(14\.5,16\.5,s\)\)/.test(GL.FS), 'fewer wet glints on the pharynx');
});

test('retroflexion, pylorus, duodenum: the shaft enters the cardia from the near edge, no seam, villi and folds', () => {
  const st = M.newState('ogd-photo', 1); st.s = 48; st.air = 0.7; M.toggleRetro(st);
  const B = GL.buildScene(st, 1).buf, F = GL.FLOATS;
  // Shaft vertices (zone 5): the far end round the cardia (upper half, as in HyperKvasir and GastroHUN retroflexion),
  // the near end at the top edge on the same side.
  let far = null, near = null;
  for (let k = 0; k < B.nv; k++) { const o = k * F; if (B.v[o + 16] !== 5) continue; const y = -B.v[o + 1] / B.v[o + 2], z = B.v[o + 2]; if (!far || z > far.z) far = { y, z }; if (!near || z < near.z) near = { y, z }; }
  assert.ok(far.y < -0.2 && near.y < -1, 'shaft from the cardia to the top edge ' + far.y.toFixed(2) + ' ' + near.y.toFixed(2));
  // No seam: where the wall grid closes on itself the first and last points are the same, in place and in texture.
  let cols = 1; while (Math.hypot(B.v[cols * F] - B.v[0], B.v[cols * F + 1] - B.v[1], B.v[cols * F + 2] - B.v[2]) < 1e-6 || Math.abs(B.v[(cols + 40 * 0) * F + 6] - B.v[6]) < 1e-6 && cols < 200) cols++;
  assert.ok(cols >= 120, 'one row of the retroflexed wall is ' + cols);
  for (const r of [10, 30, 50, 80]) for (let k = 0; k < 10; k++) assert.ok(Math.abs(B.v[r * 241 * F + k] - B.v[(r * 241 + 240) * F + k]) < 1e-5, 'row ' + r + ' closes');
  // Circular folds of D2 stand out but stay off the nearest rings (no blown-out wall at the rim).
  const d = M.newState('ogd-photo', 1); d.s = 69.5;
  const at = (s) => { let lo = 9; for (let j = 0; j < 64; j++) lo = Math.min(lo, GL.wallAt(d, s, j / 64 * Math.PI * 2, 0).m); return lo; };
  let deepest = 9; for (let s = 71; s < 73; s += 0.05) deepest = Math.min(deepest, at(s));
  assert.ok(deepest < 0.78, 'a D2 fold narrows the lumen ' + deepest);
  assert.ok(at(69.9) > 0.97, 'no fold on the nearest ring');
});

test('disease look: ragged erosions with pale slough, adenoma surface pattern, a close oesophagitis still', () => {
  const fs = GL.FS;
  assert.ok(/sqrt\(max\(0\.05,1\.0-0\.85\*u\*u\)\)/.test(fs), 'erosions taper to points (flame shapes, not bars)');
  // Width of each Paris shape at its base, its narrowest neck and its head, in lesion radii: the three raised types must not look alike.
  const outline = (cls) => {
    const g = GL.polypShape(cls, 12, 5), w = [];
    for (let r = 0; r < g.nr; r++) { let far = 0, h = 0; for (let c = 0; c < g.nc; c++) { const k = (r * g.nc + c) * 3; h += g.p[k + 2] / g.nc; } let cx = 0, cy = 0; for (let c = 0; c < g.nc - 1; c++) { const k = (r * g.nc + c) * 3; cx += g.p[k] / (g.nc - 1); cy += g.p[k + 1] / (g.nc - 1); } for (let c = 0; c < g.nc; c++) { const k = (r * g.nc + c) * 3; far += Math.hypot(g.p[k] - cx, g.p[k + 1] - cy) / g.nc; } w.push([h, far]); }
    const top = Math.max(...w.map((x) => x[0])), mid = w.filter((x) => x[0] > top * 0.08 && x[0] < top * 0.6), head = Math.max(...w.filter((x) => x[0] > top * 0.55).map((x) => x[1]));
    return { top, neck: Math.min(...mid.map((x) => x[1])), head, low: Math.min(...w.map((x) => x[0])) };
  };
  const o = Object.fromEntries(['Is', 'Isp', 'Ip', 'IIa', 'IIb', 'IIc', 'III'].map((c) => [c, outline(c)]));
  assert.ok(o.Ip.neck < 0.5 * o.Ip.head && o.Ip.top > 2, 'Ip: a head on a long thin stalk ' + JSON.stringify(o.Ip));
  assert.ok(o.Isp.neck < 0.8 * o.Isp.head && o.Isp.neck > 1.5 * o.Ip.neck && o.Isp.top < 0.8 * o.Ip.top, 'Isp: a short broad neck ' + JSON.stringify(o.Isp));
  assert.ok(o.Is.neck > o.Is.head && o.Is.top < 0.6 * o.Isp.top, 'Is: widest at its base, no neck ' + JSON.stringify(o.Is));
  assert.ok(o.IIa.top > 0.12 && o.IIa.top < 0.4 && o.IIb.top < 0.06, 'IIa is a low plate, IIb is level');
  assert.ok(o.IIc.low < -0.03 && o.IIc.low > -0.15 && o.III.low < -0.2, 'IIc is a shallow dip, III a deep crater');
  // The LA still sits 1.5 cm above the breaks, close enough to see them as a real photo does.
  for (const g of ['A', 'B', 'C', 'D']) { const st = R.drillState(Object.assign(M.drillQuestion(5, 'la'), { cls: g })); assert.ok(Math.abs(st.s - (M.esophAt(g) - 1.5)) < 1e-9, g); }
});

test('colon real look: fine vessel tree, deeper haustra kept off the near rings, no glitter', () => {
  // Blind review, 2026-12-22: without real tissue detail the walls read as plastic. Every wall takes its tile at two scales.
  assert.deepEqual([...GL.TEXF], ['wall-squamous.jpg', 'wall-gastric.jpg', 'wall-duodenum.jpg', 'wall-colon.jpg', 'og-280.jpg']);
  assert.ok(/tis=q0\*wSq\+g0\*wGa\+d0\*wDu/.test(GL.FS) && /if\(!obj\) alb\*=mix\(vec3\(1\.0\),det/.test(GL.FS), 'real tissue on every wall, and not on tools or blood');
  const cr = read('assets/endolab/CREDITS.md'); for (const f of ['wall-colon', 'wall-gastric', 'wall-squamous', 'wall-duodenum']) assert.ok(cr.includes(f), f + ' is credited');
  const st = M.newState('colon-screen', 3); st.s = 30; st.air = 0.5;
  let lo = 9; for (let s = 31; s < 36; s += 0.05) for (let j = 0; j < 64; j++) lo = Math.min(lo, GL.wallAt(st, s, j / 64 * Math.PI * 2, 0).m);
  assert.ok(lo < 0.7, 'haustral folds narrow the lumen ' + lo);
  let near = 9; for (let j = 0; j < 64; j++) near = Math.min(near, GL.wallAt(st, 30.3, j / 64 * Math.PI * 2, 0).m);
  assert.ok(near > 0.95, 'no fold on the nearest ring ' + near);
  const r = M.newState('colon-screen', 3); r.s = 7.6; let nr = 9; for (let j = 0; j < 64; j++) nr = Math.min(nr, GL.wallAt(r, 7.9, j / 64 * Math.PI * 2, 0).m);
  assert.ok(nr > 0.95, 'no valve of Houston on the nearest ring ' + nr);
});

test('stomach real look: tortuous rugae with shaded valleys, full tile detail, blob highlights, froth on the body', () => {
  const st = M.newState('ogd-photo', 4); st.s = 44; st.air = 0.55;
  // The body is a cavity (it opens out past the cardia) carrying rugae: within one ring the wall rises and falls.
  let ratio = 9, val = 0, open = 0;
  for (let s = 46; s < 50; s += 0.1) { let lo = 9, hi = 0; for (let j = 0; j < 64; j++) { const w = GL.wallAt(st, s, j / 64 * Math.PI * 2, 0); lo = Math.min(lo, w.m); hi = Math.max(hi, w.m); val = Math.max(val, w.valley); } ratio = Math.min(ratio, lo / hi); open = Math.max(open, hi); }
  assert.ok(open > 1.3 && ratio < 0.75 && val > 0.5, 'a cavity with rugae and recorded valleys ' + open + ' ' + ratio + ' ' + val);
  const B = GL.buildScene(st, 0).buf; let vy = 0; for (let k = 0; k < B.nv; k++) vy = Math.max(vy, B.v[k * GL.FLOATS + 15]);
  assert.ok(vy > 0.3, 'valley depth reaches the shader (aMat.y) on the upper GI route');
  assert.ok(/uColon>0\.5 && vMat\.y>0\.02/.test(GL.FS), 'colon residue does not read the gastric valley channel');
  assert.ok(GL.buildScene(Object.assign(M.newState('ogd-photo', 4), { s: 44 }), 0).foam.length >= 1, 'froth on the gastric body is drawn');
});

test('real-video colon: depth picks frames through the segment ranges, the base layer replaces the drawn wall', () => {
  const w = { ENDOLAB_MODEL: M }; w.window = w;
  vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const V = w.ENDOLAB_VIDEO, segs = M.ROUTES.colon.segments;
  const d = { frames: Array.from({ length: 100 }, () => ({ cx: 0.5, cy: 0.5, lumen: true })), segments: { caecum: [0, 9], ascending: [10, 29], transverse: [30, 59], descending: [60, 74], sigmoid: [75, 89], rectum: [90, 99] } };
  assert.equal(V.idxAt(d, segs, 92), 0, 'deepest point is the caecum frame');
  assert.equal(V.idxAt(d, segs, 0), 99, 'the anus is the last frame');
  let last = 100;
  for (let s = 0; s <= 92; s += 0.5) { const u = V.idxAt(d, segs, s); assert.ok(u <= last + 1e-9 && u >= 0 && u <= 99, 'monotone at ' + s); last = u; }
  assert.ok(V.idxAt(d, segs, 52) > 59 && V.idxAt(d, segs, 52) < 60, 'the splenic flexure sits between descending and transverse');
  // No segment ranges: a straight line over the whole route.
  assert.ok(Math.abs(V.idxAt({ frames: d.frames }, segs, 46) - 49.5) < 0.01);
  // The 2D renderer takes a base layer and skips its own tunnel, foam and residue when it paints.
  const st = M.newState('colon-screen', 4); let called = 0;
  const f = fakeCtx(); R.draw(f.ctx, st, { now: 1, base: () => { called++; return true; } }); assert.equal(f.bad(), 0); assert.equal(called, 1);
  assert.ok(/VID\.active\(s\)/.test(read('endolab.js')) && /endolab-video\.js/.test(read('endolab-loader.js')), 'wired in paintView and the loader');
  assert.ok(/smd_endolab_video"\) !== "off"/.test(read('endolab-video.js')), 'kill switch');
});

test('real-video colon: the frame is turned so its lumen lies on the side the coach names', () => {
  const imgs = [];
  const w = { ENDOLAB_MODEL: M, Image: function () { imgs.push(this); this.complete = true; this.naturalWidth = 384; }, localStorage: { getItem: () => null } }; w.window = w;
  vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const V = w.ENDOLAB_VIDEO;
  // Every frame has its lumen on the LEFT of the picture.
  V.use({ frames: Array.from({ length: 40 }, () => ({ cx: 0.2, cy: 0.5, lumen: true, clear: true })), segments: {} });
  const st = M.newState('colon-screen', 2); st.s = 30; st.lens = null;
  // Put the model's lumen to the right: find a tip pose where ringCentre is clearly right of centre.
  st.tipX = -0.6; st.tipY = 0; let c = M.ringCentre(st, 6); if (c.x < 0) { st.tipX = 0.6; c = M.ringCentre(st, 6); }
  assert.ok(c.x > 0.1 && Math.abs(c.y) < Math.abs(c.x), 'model lumen is to the right ' + JSON.stringify(c));
  let rot = 0;
  const ctx = { save() {}, restore() {}, translate() {}, rotate(a) { rot = a; }, drawImage() {}, fillRect() {}, set fillStyle(v) {}, set globalAlpha(v) {} };
  const base = V.base(st);
  for (let k = 0; k < 60; k++) assert.equal(base(ctx, 150, 150, 145), true);   // eased: settles over frames
  // The frame's lumen direction (-1, 0) turned by rot must point right (+x).
  assert.ok(Math.cos(rot) * -1 > 0.9, 'frame lumen now points right, rot ' + rot);
});

test('real-video OGD: frames run from the top of the oesophagus, only where they cover, never over a drawn lesion', () => {
  const w = { ENDOLAB_MODEL: M, Image: function () { this.complete = true; this.naturalWidth = 384; }, localStorage: { getItem: () => null } }; w.window = w;
  vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const V = w.ENDOLAB_VIDEO, segs = M.ROUTES.ogd.segments;
  const d = { frames: Array.from({ length: 60 }, () => ({ cx: 0.5, cy: 0.5, lumen: true, clear: true })), segments: { oesophagus: [0, 39], zline: [40, 44], stomach: [45, 59] } };
  const alias = { goj: 'zline', body: 'stomach' };
  assert.equal(V.idxAt(d, segs, 19, false, alias), 0, 'top of the oesophagus is frame 0');
  assert.equal(V.idxAt(d, segs, 54, false, alias), 59, 'end of the gastric body is the last frame');
  let last = -1;
  for (let s = 19; s <= 54; s += 0.5) { const u = V.idxAt(d, segs, s, false, alias); assert.ok(u >= last - 1e-9, 'rises with depth at ' + s); last = u; }
  V.use(d, 'ogd');
  const st = M.newState('ogd-photo', 2); st.findings = [];
  st.s = 30; assert.equal(V.active(st), true, 'mid oesophagus uses real frames');
  st.s = 10; assert.equal(V.active(st), false, 'pharynx stays drawn');
  st.s = 64; assert.equal(V.active(st), false, 'duodenum stays drawn');
  st.s = 30; st.findings = [{ id: 'x' }]; assert.equal(V.active(st), false, 'a case with a drawn lesion stays drawn');
  // Colon behaviour is unchanged by the route support.
  const dc = { frames: d.frames, segments: {} };
  assert.ok(Math.abs(V.idxAt(dc, M.ROUTES.colon.segments, 46) - 29.5) < 0.6);
});

test('real lesion clips: spliced in near an OGD finding, lesion lands on the tap spot, no drawn lesion over it', () => {
  const w = { Image: function () { this.complete = true; this.naturalWidth = 384; }, localStorage: { getItem: () => null } }; w.window = w;
  vm.runInNewContext(read('endolab-model.js'), { window: w, Math, JSON });
  vm.runInNewContext(read('endolab-render.js'), { window: w, Math, JSON });
  vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const MM = w.ENDOLAB_MODEL, RR = w.ENDOLAB_RENDER, V = w.ENDOLAB_VIDEO;
  V.use({ frames: Array.from({ length: 60 }, () => ({ cx: 0.5, cy: 0.5, lumen: true, clear: true })), segments: { oesophagus: [0, 39], zline: [40, 44], stomach: [45, 59] } }, 'ogd');
  const st = MM.newState('ogd-la', 2);
  st.findings = [{ id: 'la1', kind: 'esoph', scheme: 'la', cls: 'B', at: 38.25, clock: 3, sizeMm: 9, hidden: false }];
  st.s = 34;
  assert.equal(V.active(st), false, 'no clip loaded: the lesion case stays drawn');
  const fr = (k) => ({ les: [0.55 + k * 0.01, 0.6], r: 0.08, lumen: true, cx: 0.4, cy: 0.42, clear: true });
  V.use({ clips: { 'la-B': { frames: [0, 1, 2, 3, 4].map(fr) } } }, 'lx');
  assert.equal(V.active(st), true, 'clip loaded: real view near the lesion');
  assert.equal(V.lesionFor(st), st.findings[0], 'the clip is for this finding');
  st.s = 25; assert.equal(V.lesionFor(st), null, 'far from the lesion: the route video, not the clip');
  assert.equal(V.active(st), true, 'route video still on away from the lesion');
  st.s = 34;
  // The lesion point of the frame (local 0,0 after translate) must land where a tap marks the finding.
  const tr = [], imgs = [];
  const f = fakeCtx();
  const ctx = new Proxy(f.ctx, { get(t, k) {
    if (k === 'translate') return (x, y) => { tr.push([x, y]); };
    if (k === 'drawImage') return (im, dx, dy, S) => { imgs.push([im.src, dx, dy, S]); };
    if (k === 'ellipse' || k === 'stroke') return () => { throw new Error('drawn lesion over a real frame'); };
    return t[k];
  } });
  RR.draw(ctx, st, { now: 100, base: V.base(st) });
  assert.equal(f.bad(), 0);
  assert.ok(imgs.length >= 1 && /lx-la-B-0\d\.jpg/.test(imgs[0][0]), 'a lesion clip frame is painted');
  const W = 300, R = W / 2 * 0.97, lp = V.lesionPoint(st, st.findings[0]);
  assert.ok(lp, 'the drawn lesion position is known');
  const last = tr[tr.length - 1];
  assert.ok(Math.abs(tr[0][0] - (W / 2 + lp.x * R)) < 0.5 || Math.abs(last[0] - (W / 2 + lp.x * R)) < 0.5, 'lesionPoint is where the lesion was drawn');
  assert.ok(MM.markAt(st, lp.x, lp.y), 'a tap on the drawn lesion marks the finding');
  assert.equal(MM.markAt(st, -lp.x, -lp.y - 0.9), null, 'a tap far from it does not');
  // Frames stay near route-video size (no forced zoom).
  {
    // A bulb ulcer takes the -bulb clip when there is one; a gastric ulcer keeps the plain clip.
    V.use({ clips: { 'f-IIb': { frames: [fr(0)] }, 'f-IIb-bulb': { frames: [fr(1)] } } }, 'lx');
    const seen = (at) => { const s2 = MM.newState('ogd-bleed', 1); s2.findings = [{ id: 'u', kind: 'ulcer', scheme: 'forrest', cls: 'IIb', at, clock: 6, sizeMm: 12, hidden: false }]; s2.s = at - 1; const out = [];
      RR.draw(new Proxy(fakeCtx().ctx, { get(t, k) { return k === 'drawImage' ? (im) => out.push(im.src) : t[k]; } }), s2, { now: 100, base: V.base(s2) }); return out.join(' '); };
    assert.match(seen(64.2), /lx-f-IIb-bulb-00\.jpg/, 'bulb ulcer shows the bulb clip');
    assert.match(seen(58.5), /lx-f-IIb-00\.jpg/, 'antral ulcer shows the gastric clip');
    // Earlier look: the kept -v1 clip, and no bulb clip.
    V.use({ clips: { 'f-IIb': { frames: [fr(0)] }, 'f-IIb-bulb': { frames: [fr(1)] }, 'f-IIb-v1': { frames: [fr(2)] } } }, 'lx');
    w.localStorage.getItem = (k) => (k === 'smd_endolab_look' ? 'v1' : null);
    assert.match(seen(64.2), /lx-f-IIb-v1-00\.jpg/, 'earlier look shows the earlier clip');
    w.localStorage.getItem = () => null;
    assert.match(seen(64.2), /lx-f-IIb-bulb-00\.jpg/, 'latest look is back to the bulb clip');
    // A clip with a time loop plays its loop frames (the live spurt), cropped from the source.
    V.use({ clips: { 'f-IIb': { frames: [fr(0), fr(1)], loop: { n: 3, fps: 12, ux: 0.5, uy: 0.55, ur: 0.2, s0: 0.84, s1: 0.4 } } } }, 'lx');
    {
      const s3 = MM.newState('ogd-bleed', 1); s3.findings = [{ id: 'u', kind: 'ulcer', scheme: 'forrest', cls: 'IIb', at: 58.5, clock: 6, sizeMm: 12, hidden: false }]; s3.s = 56; const calls = [];
      RR.draw(new Proxy(fakeCtx().ctx, { get(t, k) { return k === 'drawImage' ? (...args) => calls.push(args) : t[k]; } }), s3, { now: 100, base: V.base(s3) });
      const lc = calls.find((c) => /lx-f-IIb-loop-0\d\.jpg/.test(c[0].src));
      assert.ok(lc && lc.length === 9, 'a loop frame is drawn with a source crop');
      assert.ok(lc[3] > 0 && lc[3] <= 384 && lc[1] >= 0 && lc[1] + lc[3] <= 384 + 1e-6, 'the crop stays inside the frame');
      assert.ok(V.lesionPoint(s3, s3.findings[0]), 'taps still score on the drawn lesion');
    }
    V.use({ clips: { 'la-B': { frames: [0, 1, 2, 3, 4].map(fr) } } }, 'lx');
    V.use({ clips: { 'la-B': { frames: [0, 1, 2, 3, 4].map(fr) } } }, 'lx');
  }
  for (const [, dx, dy, S] of imgs) assert.ok(S >= R * 2.15 - 1e-6 && S <= R * 2.15 * 1.1 + 1e-6 && Number.isFinite(dx + dy));
  // A finding with no clip keeps the whole case drawn.
  const su = MM.newState('ogd-bleed', 2); su.findings = [{ id: 'u', kind: 'ulcer', scheme: 'forrest', cls: 'Ia', at: 58.5, clock: 6, sizeMm: 12, hidden: false }]; su.s = 52;
  assert.equal(V.active(su), false, 'ulcer with no clip: drawn');
});

test('real-video landmarks: landmarks() matches drawFrame transform, drawn marks skipped over real frames, photo records real AO in centre', () => {
  // 1. landmarks() maps a known image point through the exact drawFrame transform (including rotation and clamp).
  const makeW = (videoOff) => {
    const w = {
      Image: function () { this.complete = true; this.naturalWidth = 384; },
      localStorage: { getItem: (k) => (k === 'smd_endolab_video' && videoOff ? 'off' : null) }
    };
    w.window = w;
    vm.runInNewContext(read('endolab-model.js'), { window: w, Math, JSON });
    vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
    return w;
  };
  const w1 = makeW(false), M1 = w1.ENDOLAB_MODEL, V1 = w1.ENDOLAB_VIDEO;
  const aoPt = [0.65, 0.35], icvPt = [0.25, 0.72];
  V1.use({
    frames: [
      { cx: 0.4, cy: 0.5, lumen: true, clear: true, ao: aoPt, icv: icvPt },
      { cx: 0.4, cy: 0.5, lumen: true, clear: true, ao: aoPt, icv: icvPt }
    ],
    segments: { caecum: [0, 1] }
  });
  const st1 = M1.newState('colon-screen', 1);
  st1.s = 92; st1.hand = null; st1.tipX = 0.9; st1.tipY = -0.3; st1.vidRot = Math.PI / 3;
  // Record the canvas transform matrix applied by V1.base(st1) so we can verify landmarks() against drawFrame().
  let tx = 0, ty = 0, rot = 0, mat = { x: 0, y: 0, rot: 0, dx: 0, dy: 0, dw: 0 };
  const recCtx = {
    save() {}, restore() {}, fillRect() {}, set fillStyle(v) {}, set globalAlpha(v) {},
    translate(x, y) { tx = x; ty = y; },
    rotate(a) { rot = a; },
    drawImage(im, dx, dy, dw) { mat = { x: tx, y: ty, rot, dx, dy, dw }; }
  };
  const cx = 200, cy = 180, rad = 140;
  assert.equal(V1.base(st1)(recCtx, cx, cy, rad), true);
  // After ease in base(), st1.vidRot has updated; compute expected screen coords from mat (last drawFrame call).
  const pts = V1.landmarks(st1, cx, cy, rad);
  assert.equal(pts.length, 2);
  for (const [id, pt] of [['ao', aoPt], ['icv', icvPt]]) {
    const got = pts.find((p) => p.id === id);
    const lx = mat.dx + pt[0] * mat.dw, ly = mat.dy + pt[1] * mat.dw;
    const ex = mat.x + lx * Math.cos(mat.rot) - ly * Math.sin(mat.rot);
    const ey = mat.y + lx * Math.sin(mat.rot) + ly * Math.cos(mat.rot);
    assert.ok(Math.abs(got.x - ex) < 1e-6 && Math.abs(got.y - ey) < 1e-6, id + ' transform mismatch');
  }

  // 2. Drawn landmarks (ICV ellipse, AO arc) are not painted when opts.base paints a real frame.
  const countMarks = (base) => {
    let ellipses = 0, arcs = 0;
    const f = fakeCtx();
    const proxy = new Proxy(f.ctx, {
      get(t, k) {
        if (k === 'ellipse') return (...a) => { ellipses++; return t.ellipse(...a); };
        if (k === 'arc') return (...a) => { arcs++; return t.arc(...a); };
        return t[k];
      }
    });
    const ds = M.newState('colon-screen', 1);
    ds.s = 88; ds.findings = []; ds.bbps = null; ds.lens = null; ds.contact = 0; centreTip(ds);
    R.draw(proxy, ds, { now: 1, base });
    assert.equal(f.bad(), 0);
    return { ellipses, arcs };
  };
  const drawnOnly = countMarks(null), realFrame = countMarks(() => true);
  assert.ok(drawnOnly.ellipses > 0 && drawnOnly.arcs > 0, 'drawn view paints ICV and AO');
  assert.equal(realFrame.ellipses, 0, 'no drawn ICV over a real frame');
  assert.equal(realFrame.arcs, 0, 'no drawn AO over a real frame');

  // 3. Photo press with video active records "ao" when real AO is in the central 60%, not when outside,
  //    and leaves the model path unchanged when the frame has no marks or video is off.
  const stIn = M1.newState('colon-screen', 1);
  stIn.s = 90; stIn.hand = null; stIn.tipX = 0; stIn.tipY = 0;
  V1.use({
    frames: [
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.52, 0.48] },
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.52, 0.48] }
    ],
    segments: { caecum: [0, 1] }
  });
  const gotIn = M1.capture(stIn);
  assert.ok(gotIn.some((g) => g.id === 'ao'), 'real AO in centre recorded by capture');
  assert.ok(stIn.captures.some((c) => c.id === 'ao'), 'ao stored in st.captures');
  assert.equal(M1.score(stIn).parts.find((p) => p.id === 'photos').got, 10, 'scoring uses existing capture path');

  // Outside central 60% (> 0.6 view radius): not recorded, and does not fall back to model AO.
  const stOut = M1.newState('colon-screen', 1);
  stOut.s = 90; stOut.hand = null; stOut.tipX = 0; stOut.tipY = 0;
  V1.use({
    frames: [
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.95, 0.95] },
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.95, 0.95] }
    ],
    segments: { caecum: [0, 1] }
  });
  const gotOut = M1.capture(stOut);
  assert.equal(gotOut.length, 0, 'off-centre real AO is not recorded');

  // Frame with no marks: model path unchanged (records model AO at s = 90).
  const stNoMarks = M1.newState('colon-screen', 1);
  stNoMarks.s = 90; stNoMarks.hand = null; centreTip(stNoMarks);
  V1.use({
    frames: [
      { cx: 0.5, cy: 0.5, lumen: true, clear: true },
      { cx: 0.5, cy: 0.5, lumen: true, clear: true }
    ],
    segments: { caecum: [0, 1] }
  });
  assert.ok(M1.capture(stNoMarks).some((g) => g.id === 'ao'), 'unannotated frame falls back to model path');

  // Video off: model path unchanged even when frame has off-centre AO mark.
  const wOff = makeW(true), MOff = wOff.ENDOLAB_MODEL, VOff = wOff.ENDOLAB_VIDEO;
  VOff.use({
    frames: [
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.95, 0.95] },
      { cx: 0.5, cy: 0.5, lumen: true, clear: true, ao: [0.95, 0.95] }
    ],
    segments: { caecum: [0, 1] }
  });
  const stOff = MOff.newState('colon-screen', 1);
  stOff.s = 90; stOff.hand = null; centreTip(stOff);
  assert.ok(MOff.capture(stOff).some((g) => g.id === 'ao'), 'video off uses model path');
});

test('real lesion decals: every patch exists, is a PNG under 60 KB with alpha, skips drawn path when loaded, colour-matches within 25%', () => {
  const decalsJson = JSON.parse(read('assets/endolab/decals.json'));
  // Owner review 2026-12-16: three flat-disc polyps and every LA erosion patch looked pasted on and were dropped.
  assert.equal(decalsJson.polyp.length, 5, '5 polyp decals');
  assert.equal(decalsJson['la-ab'].length + decalsJson['la-cd'].length, 0, 'no LA erosion patches');
  assert.ok(Array.isArray(decalsJson.ulcer), 'ulcer list present');

  const srcJson = JSON.parse(read('assets/endolab/SOURCES.json')).decals.images;
  const creditsMd = read('assets/endolab/CREDITS.md');
  assert.ok(/decal-/.test(creditsMd), 'CREDITS.md documents decals');

  const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (const [group, list] of Object.entries(decalsJson)) {
    for (const item of list) {
      const b = readFileSync(new URL('../assets/endolab/' + item.file, import.meta.url));
      assert.ok(b.length < 60 * 1024, `${group}/${item.file} is under 60 KB (${b.length})`);
      for (let k = 0; k < 8; k++) assert.equal(b[k], PNG_SIG[k], `${item.file} has PNG signature`);
      const w = b.readUInt32BE(16), h = b.readUInt32BE(20), ct = b[25];
      assert.ok(w > 0 && h > 0 && Math.max(w, h) <= 256, `${item.file} dimensions ${w}x${h}`);
      let off = 8, hasTrnsAlpha = false;
      while (off + 8 <= b.length) {
        const len = b.readUInt32BE(off), type = b.subarray(off + 4, off + 8).toString('ascii');
        if (type === 'tRNS' && len > 0) {
          for (let j = 0; j < len; j++) if (b[off + 8 + j] < 255) { hasTrnsAlpha = true; break; }
        }
        off += 12 + len;
        if (type === 'IEND') break;
      }
      assert.ok(ct === 4 || ct === 6 || (ct === 3 && hasTrnsAlpha), `${item.file} has alpha (ct=${ct}, tRNS=${hasTrnsAlpha})`);
      assert.ok(srcJson && srcJson[item.file], `${item.file} recorded in SOURCES.json`);
    }
  }

  // Isolated VM to test lazy fallback, real decal drawImage path (no drawn polyp), OGD activation, and 25% tint cap.
  let imgReady = false;
  const makeEnv = (withCanvasTint) => {
    const patchPx = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < patchPx.length; i += 4) { patchPx[i] = 200; patchPx[i + 1] = 120; patchPx[i + 2] = 110; patchPx[i + 3] = 255; }
    let lastPut = null;
    const makeOffscreen = () => ({
      width: 0, height: 0,
      getContext: () => ({
        drawImage() {},
        getImageData: (x, y, w, h) => ({ data: patchPx, width: w, height: h }),
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (imgd) => { lastPut = imgd; }
      })
    });
    const w = {
      Image: function () {
        this.complete = imgReady;
        this.naturalWidth = imgReady ? 256 : 0;
        this.naturalHeight = imgReady ? 256 : 0;
      },
      localStorage: { getItem: () => null },
      document: withCanvasTint ? { createElement: () => makeOffscreen() } : {}
    };
    w.window = w;
    vm.runInNewContext(read('endolab-model.js'), { window: w, Math, JSON });
    vm.runInNewContext(read('endolab-render.js'), { window: w, Math, JSON });
    vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
    return { M: w.ENDOLAB_MODEL, R: w.ENDOLAB_RENDER, V: w.ENDOLAB_VIDEO, lastPut: () => lastPut };
  };

  const countDraws = (R, st, base, spotRgb) => {
    let ellipses = 0, rects = 0, fills = 0, strokes = 0;
    const drawnImgs = [];
    const f = fakeCtx();
    if (spotRgb) {
      f.ctx.getImageData = (x, y, sw, sh) => {
        const d = new Uint8ClampedArray(sw * sh * 4);
        for (let i = 0; i < d.length; i += 4) { d[i] = spotRgb[0]; d[i + 1] = spotRgb[1]; d[i + 2] = spotRgb[2]; d[i + 3] = 255; }
        return { data: d, width: sw, height: sh };
      };
    }
    const proxy = new Proxy(f.ctx, {
      get(t, k) {
        if (k === 'ellipse') return (...a) => { ellipses++; return t.ellipse(...a); };
        if (k === 'fillRect') return (...a) => { rects++; return t.fillRect(...a); };
        if (k === 'fill') return (...a) => { fills++; return t.fill(...a); };
        if (k === 'stroke') return (...a) => { strokes++; return t.stroke(...a); };
        if (k === 'drawImage') return (src, ...a) => { drawnImgs.push(src); return t.drawImage(src, ...a); };
        return t[k];
      }
    });
    R.draw(proxy, st, { now: 100, base });
    assert.equal(f.bad(), 0);
    return { ellipses, rects, fills, strokes, drawnImgs };
  };

  const env = makeEnv(false);
  const stPolyp = env.M.newState('colon-polyps', 5);
  stPolyp.s = 82.0; stPolyp.lens = null; stPolyp.hand = null;
  const bP = env.M.bendAt(env.M.ROUTES.colon, stPolyp.s + 1.5);
  stPolyp.tipX = bP.x; stPolyp.tipY = bP.y;

  // Before decals load: with real base, falls back to drawn polyp (no drawImage, uses ellipse/stroke).
  imgReady = false;
  env.R.useDecals(null);
  const beforeLoad = countDraws(env.R, stPolyp, () => true);
  assert.equal(beforeLoad.drawnImgs.length, 0, 'no decal drawn before decals.json loads');
  assert.ok(beforeLoad.ellipses > 0, 'falls back to drawn polyp while loading');

  // Once loaded: with real base, every Paris type with a decal uses drawImage and skips drawPolyp.
  imgReady = true;
  env.R.useDecals(decalsJson);
  for (const cls of ['Ip', 'Isp', 'Is', 'IIa', 'IIc']) {
    stPolyp.findings = [{ id: 'p1', kind: 'polyp', scheme: 'paris', cls, at: 83.4, clock: 4, sizeMm: 10, hidden: false }];
    const withDecal = countDraws(env.R, stPolyp, () => true);
    assert.equal(withDecal.drawnImgs.length, 1, `${cls} draws a decal image`);
    assert.ok(new RegExp('decal-polyp-').test(withDecal.drawnImgs[0].src), `${cls} picked polyp decal`);
    assert.equal(withDecal.ellipses, 0, `${cls} skips drawn polyp ellipses`);
    assert.equal(withDecal.strokes, 0, `${cls} skips drawn polyp strokes`);
    assert.equal(withDecal.rects, 1, `${cls} skips drawn plaque speckles (only canvas clear)`);
  }

  // IIb (flat) has no patch since the owner review: it falls back to the drawn polyp.
  stPolyp.findings = [{ id: 'p1', kind: 'polyp', scheme: 'paris', cls: 'IIb', at: 83.4, clock: 4, sizeMm: 10, hidden: false }];
  assert.equal(countDraws(env.R, stPolyp, () => true).drawnImgs.length, 0, 'IIb falls back to the drawn polyp');

  // Without real base (drawn mode): drawPolyp runs, drawImage does not.
  stPolyp.findings = [{ id: 'p1', kind: 'polyp', scheme: 'paris', cls: 'Is', at: 83.4, clock: 4, sizeMm: 10, hidden: false }];
  const drawnMode = countDraws(env.R, stPolyp, null);
  assert.equal(drawnMode.drawnImgs.length, 0, 'drawn mode does not use decals');
  assert.ok(drawnMode.ellipses > 0, 'drawn mode uses drawn polyp');

  // OGD lesion cases stay on the drawn view: the real erosion patches looked pasted on (owner review 2026-12-16).
  env.V.use({ frames: Array.from({ length: 60 }, () => ({ cx: 0.5, cy: 0.5, lumen: true, clear: true })), segments: { oesophagus: [0, 39], zline: [40, 44], stomach: [45, 59] } }, 'ogd');
  const stLa = env.M.newState('ogd-la', 2); stLa.s = 37;
  assert.equal(env.V.active(stLa), false, 'OGD video stays off for the oesophagitis case');
  const stUlc = env.M.newState('ogd-bleed', 2); stUlc.s = 37;
  assert.equal(env.V.active(stUlc), false, 'OGD video stays off for the ulcer case');

  // Colour-matching: sampled frame colour shifts the patch towards it by at most 25%.
  const envTint = makeEnv(true);
  envTint.R.useDecals(decalsJson);
  const stT = envTint.M.newState('colon-polyps', 5);
  stT.s = 82.0; stT.lens = null; stT.hand = null;
  const bT = envTint.M.bendAt(envTint.M.ROUTES.colon, stT.s + 1.5);
  stT.tipX = bT.x; stT.tipY = bT.y;
  stT.findings = [{ id: 'p1', kind: 'polyp', scheme: 'paris', cls: 'Is', at: 83.4, clock: 4, sizeMm: 10, hidden: false }];
  countDraws(envTint.R, stT, () => true, [40, 20, 20]);
  const lp = envTint.lastPut();
  assert.ok(lp, 'tinted image data generated');
  assert.equal(lp.data[0], 150, 'red channel clamped to -25% (200 * 0.75 = 150)');
  assert.equal(lp.data[1], 90, 'green channel clamped to -25% (120 * 0.75 = 90)');
  assert.equal(lp.data[2], 82, 'blue channel clamped to -25% (110 * 0.75 = 82.5 -> 82)');
});

test('OGD real frames: every segment is covered, every file ships, and the twist turns the retroflexed view without a jump', () => {
  const dir = new URL('../assets/endolab/', import.meta.url), og = JSON.parse(readFileSync(new URL('og.json', dir), 'utf8'));
  const w = { ENDOLAB_MODEL: M, localStorage: { getItem: () => null } };
  vm.runInNewContext(read('endolab-video.js'), { window: w, Math, JSON });
  const V = w.ENDOLAB_VIDEO, alias = { goj: 'zline', body: 'stomach' };
  M.ROUTES.ogd.segments.forEach((s) => { const r = og.segments[alias[s.id] || s.id]; assert.ok(r && r[1] >= r[0] && r[1] < og.frames.length, s.id + ' has frames'); });
  og.frames.forEach((f, i) => assert.ok(existsSync(new URL('og-' + String(i).padStart(3, '0') + '.jpg', dir)), 'frame file ' + i));
  const r = og.segments.retro;
  assert.equal(V.retroIdx(r, -Math.PI / 2), r[0]); assert.equal(V.retroIdx(r, Math.PI / 2), r[1]);
  assert.ok(Math.abs(V.retroIdx(r, Math.PI) - V.retroIdx(r, -Math.PI)) < 1e-9, 'no jump where the torque wraps');
  for (let t = -Math.PI; t <= Math.PI; t += 0.05) { const u = V.retroIdx(r, t); assert.ok(u >= r[0] - 1e-9 && u <= r[1] + 1e-9); }
});

test('withdrawal requires distinct clear views, with no credit for elapsed time', () => {
  const s = M.newState('colon-screen', 123);
  assert.match(M.score(s).parts[0].label, /Progress toward/);
  s.reached = true; s.reachedT = 0; s.t = 600; s.s = 31;
  s.bbps.left = 3; s.residue.left = 0; s.lens.fog = 0;
  M.step(s, {}, 0.25);
  assert.equal(M.score(s).parts.find(p => p.id === 'withdrawal').got, 0);
  M.setTip(s, 0.6, 0);
  M.step(s, {wash:true}, 0.25);
  assert.equal(M.coverage(s), 0);
  for (let i = 0; i < 30; i++) M.step(s, {}, 0.25);
  const first = M.coverage(s);
  assert.ok(first > 0);
  M.step(s, {}, 0.25);
  assert.equal(M.coverage(s), first);
  M.setTip(s, 0, 0.6);
  M.step(s, {}, 0.25);
  assert.ok(M.coverage(s) > first);
});

test('atlas series exactly match the attributed WebP copies', () => {
  const groups = JSON.parse(read('endolab.js').match(/var SERIES = (\[[\s\S]*?\n  \]);/)[1]);
  const refs = JSON.parse(read('assets/endolab/SOURCES.json')).atlas.images;
  const names = new Set();
  for (const [id, , count] of groups) for (let i=1; i<=count; i++) {
    const file = 'atlas-' + id + '-' + i + '.webp';
    const data = readFileSync(new URL('../assets/endolab/' + file, import.meta.url));
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.ok(!data.includes('EXIF'));
    names.add(refs[file][0]);
  }
  assert.equal(names.size, Object.keys(refs).length);
  assert.equal(names.size, 954);
});

test('a held frame earns no inspection credit', () => {
  const s = M.newState('colon-screen', 123);
  s.reached = true; s.s = 31; s.bbps.left = 3; s.residue.left = 0; s.lens.fog = 0;
  M.setTip(s, 0.6, 0);
  s.medium = 'Frame pending';
  M.step(s, {}, 0.25);
  assert.equal(M.coverage(s), 0);
  assert.match(M.viewProblem(s), /Waiting/);
});

test('snare margin checks both sides and repeated mesh builds stay finite', () => {
  for (const size of [6,8,9]) {
    const s = R.drillState({scheme:'paris',kind:'polyp',cls:'Is',sizeMm:size,seed:17});
    s.findings[0].sizeMm = size; s.s = 42.4; s.air = 0.94;
    const q = s.snare = {size, width:size+2.5, angle:0, x:0, y:0};
    let buf;
    for (const angle of [-90,0,45,90]) {
      q.angle = angle;
      assert.ok(GL.clearance(q).aligned);
      buf = GL.buildScene(s,3.2,{force:true},buf).buf;
      assert.ok(buf.v.subarray(0,buf.nv*GL.FLOATS).every(Number.isFinite));
      assert.ok(buf.i.subarray(0,buf.ni).every(i=>i<buf.nv));
      assert.ok(buf.v.subarray(0,buf.nv*GL.FLOATS).some((x,i)=>i%GL.FLOATS===16 && x===10));
    }
    q.x=3; assert.ok(GL.clearance(q).low<0);
    q.x=0; q.width=15; assert.ok(!GL.clearance(q).aligned);
  }
});

test('therapy guards non-lift, obscured bleeding, recurrent flow and site mismatch', () => {
  const q = M.newTherapy('nonlift');
  M.therapyStep(q,'lift');
  assert.equal(q.phase,'lift');
  q.x=4.5; M.therapyStep(q,'lift'); M.therapyStep(q,'snare');
  assert.equal(q.phase,'review'); assert.equal(q.cut,false);
  M.therapyStep(q,'stop'); assert.equal(q.phase,'stopped');
  for (const mode of ['standard','rebleed']) {
    const a = M.newTherapy(mode);
    const s = R.drillState({scheme:'paris',kind:'polyp',cls:'Is',sizeMm:8,seed:22});
    s.s=78.4; s.findings[0].at=80; s.snare=a;
    function step(op,phase,patch={}) {
      Object.assign(a,patch);
      const b=GL.buildScene(s,2.85,{force:true}).buf;
      assert.ok(b.v.subarray(0,b.nv*GL.FLOATS).every(Number.isFinite));
      assert.ok(b.i.subarray(0,b.ni).every(i=>i<b.nv));
      M.therapyStep(a,op); assert.equal(a.phase,phase);
    }
    step('lift','lift',{x:NaN}); step('lift','snare',{x:4.5});
    step('snare','snare'); step('snare','energy',{width:9});
    a.armed=true;
    for(let j=0;j<16;j++) M.energyStep(a,0.1,true);
    assert.equal(a.phase,'separate');
    a.release=1; step('separate','clear');
    step('control','clear'); step('clear','control'); step('control','control');
    step('control','inspect',{x:a.vessel});
    if(mode==='rebleed'){step('inspect','clear');step('clear','control');step('control','inspect',{x:-2});}
    step('inspect','close'); step('close','close',{x:-1.75,angle:90});
    step('close','close',{x:-1.75,angle:90}); step('close','retrieve',{x:1.75,angle:90});
    step('retrieve','retrieve'); step('retrieve','label',{x:4,y:2});
    step('wrong','label'); step('label','done');
    assert.equal(a.clips.length,mode==='standard'?3:4);
    assert.ok(a.cut && a.recovered);
  }
});

test('drawn wire agrees with model clearance at rotation and half turn',()=>{
  for(const angle of [30,210,-150]){
    const q={angle,size:8,width:10.5,x:0.4,y:0.3};
    let near=Infinity;
    for(let i=0;i<720;i++){
      const [x,y]=GL.snarePoint(q,i*Math.PI/360);
      near=Math.min(near,Math.hypot(x,y)-4);
    }
    assert.ok(Math.abs(near-M.clearance(q).low)<0.01);
  }
});

test('virtual activation locks out missed views, invalid ticks, overheat and stopped cases',()=>{
  function ready(){
    const q=M.newTherapy('standard');
    q.x=4.5; M.therapyStep(q,'lift'); q.width=9; M.therapyStep(q,'snare');
    assert.equal(q.phase,'energy'); return q;
  }
  const q=ready();
  for(const dt of [0,NaN,Infinity,-1,1]){
    q.armed=true; M.energyStep(q,dt,true); assert.equal(q.armed,false);
  }
  q.armed=true; M.energyStep(q,0.1,false);
  assert.equal(q.division,0); assert.equal(q.armed,false);
  q.armed=true; M.energyStep(q,0.1,true);
  assert.ok(q.division>0 && !q.cut);
  M.therapyStep(q,'stop');
  const frozen=JSON.stringify(q);
  M.therapyStep(q,'lift'); M.energyStep(q,0.1,true);
  assert.equal(JSON.stringify(q),frozen);
  const hot=ready(); hot.effect='coag'; hot.armed=true;
  for(let i=0;i<15;i++) M.energyStep(hot,0.1,true);
  assert.equal(hot.phase,'thermal'); assert.equal(hot.cut,false);
  assert.equal(hot.division,0); assert.equal(hot.armed,false);
});

test('scope moves independently and the staged tissue mesh remains finite',()=>{
  const s=R.drillState({scheme:'paris',kind:'polyp',cls:'Is',sizeMm:8,seed:22});
  s.s=78.4; s.tipX=0;s.tipY=0.34;s.air=0.92;s.findings[0].at=80;
  const q=s.snare=M.newTherapy('standard'); s.camera=GL.therapyCamera(s);
  assert.ok(GL.fieldClear(s,3.2));
  s.camera.yaw+=0.8;assert.ok(!GL.fieldClear(s,3.2));
  assert.equal(q.x,0); assert.equal(s.findings[0].at,80);
  for(const depth of [76.9,78.4,79.05]) for(const u of [0,0.25,0.75,1]){
    s.s=depth; s.camera.roll=u*Math.PI; q.phase=u===1?'separate':'energy';
    q.division=u; q.cut=u===1; q.release=u*0.7; q.width=9;
    const b=GL.buildScene(s,3.2,{force:true}).buf;
    assert.ok(b.v.subarray(0,b.nv*GL.FLOATS).every(Number.isFinite));
    assert.ok(b.i.subarray(0,b.ni).every(i=>i<b.nv));
  }
});

test('a raised tool cannot secure the snare and a completed review is immutable',()=>{
  const q=M.newTherapy('standard');
  q.x=4.5; M.therapyStep(q,'lift');
  q.width=9; q.gap=1; M.therapyStep(q,'snare');
  assert.equal(q.phase,'snare');
  q.gap=0; M.therapyStep(q,'snare');
  assert.equal(q.phase,'energy');
  q.phase='done'; const before=JSON.stringify(q);
  M.therapyStep(q,'stop'); M.energyStep(q,0.1,true);
  assert.equal(JSON.stringify(q),before);
});

test('contact indents the local patch, rebounds after release and blocks overpressure',()=>{
  const peaks=[];
  for(const site of Object.keys(M.SITES)){
    const q=M.newTherapy('standard',site);
    q.x=4.5; q.gap=-2;
    M.therapyStep(q,'lift');
    assert.equal(q.phase,'lift');
    q.gap=-1;
    for(let i=0;i<60;i++) M.advancePatch(q,1/60);
    const z=M.patchHeight(q.patch,q.x,0);
    assert.ok(z < -0.01 && z<M.patchHeight(q.patch,-4,0));
    peaks.push(z);
    q.gap=2;
    assert.equal(M.contactSites(q).length,0);
    for(let i=0;i<90;i++) M.advancePatch(q,1/60);
    assert.ok(Math.abs(M.patchHeight(q.patch,q.x,0))<0.001);
    q.gap=0; q.phase='snare';
    assert.equal(M.contactSites(q).length,24);
    q.phase='close';
    assert.equal(M.contactSites(q).length,2);
    q.angle=NaN;
    assert.equal(M.contactSites(q).length,0);
  }
  assert.ok(new Set(peaks).size>=3);
});

test('each therapeutic site starts in view and produces valid geometry under load',()=>{
  for(const [site,profile] of Object.entries(M.SITES)){
    const s=R.drillState({scheme:'paris',kind:'polyp',cls:'Is',sizeMm:8,seed:22});
    s.s=profile.at-1.6; s.findings[0].at=profile.at;
    s.tipX=0;s.tipY=0.34;s.air=0.92;
    const q=s.snare=M.newTherapy('standard',site);
    s.camera=GL.therapyCamera(s);s.camera.roll=profile.angle;
    assert.ok(GL.fieldClear(s,3.2),site);
    for(const phase of ['lift','snare','control','close']){
      q.phase=phase;
      M.advancePatch(q,0.1);
      const b=GL.buildScene(s,3.2,{force:true}).buf;
      assert.ok(b.nv>0 && b.nv<20000);
      assert.ok(b.v.subarray(0,b.nv*GL.FLOATS).every(Number.isFinite));
      assert.ok(b.i.subarray(0,b.ni).every(i=>i<b.nv));
    }
  }
});

test('leaf wire is symmetric, closes and contracts with the contact footprint',()=>{
  const q=M.newTherapy('standard');
  q.phase='snare'; q.width=9;
  assert.ok(GL.snarePoint(q,Math.PI/2)[1]>5.3);
  for(let j=0;j<=48;j++){
    const a=j*Math.PI/24;
    const [x,y]=GL.snarePoint(q,a), [u,v]=GL.snarePoint(q,Math.PI-a);
    assert.ok(Math.abs(x+u)+Math.abs(y-v)<1e-9);
  }
  assert.ok(Math.abs(GL.snarePoint(q,2*Math.PI)[1])<1e-9);
  q.phase='energy'; q.angle=32;
  let last=Infinity;
  for(const t of [0,0.2,0.6,0.99]){
    q.division=t;
    const points=M.contactSites(q);
    let area=0;
    points.forEach(([x,y],i)=>{
      const [u,v]=GL.snarePoint(q,i*Math.PI/12);
      assert.ok(Math.abs(x-u*M.cinch(q))+Math.abs(y-v*M.cinch(q))<1e-9);
      const next=points[(i+1)%points.length];
      area+=x*next[1]-y*next[0];
    });
    assert.ok(area>0 && area<last);
    last=area;
  }
});

test('therapeutic capture rejects an external loop and invalid poses',()=>{
  for(const x of [1,10,NaN,Infinity]){
    const q=M.newTherapy('standard');
    q.phase='snare'; q.width=9; q.x=x;
    assert.ok(M.clearance(q).low<0);
    M.therapyStep(q,'snare');
    assert.equal(q.phase,'snare');
  }
});

test('scope pan is bounded across refresh rates and converges without overshoot',()=>{
  const target={yaw:0.45,pitch:-0.3,roll:1.2,depth:79};
  for(const fps of [15,30,60,120]){
    const s={camera:{yaw:0,pitch:0,roll:0,zoom:2.12},s:78};
    const c=s.camera;
    for(let i=0;i<fps*2;i++){
      const {yaw,pitch}=c;
      M.steer(s,target,1/fps,false);
      assert.ok(Math.hypot(c.yaw-yaw,c.pitch-pitch)*c.zoom/2<=0.644/fps+1e-9);
      assert.ok(c.yaw>=yaw && c.yaw<=target.yaw && c.pitch<=pitch && c.pitch>=target.pitch);
    }
    assert.deepEqual([c.yaw,c.pitch,c.roll,s.s],[0.45,-0.3,1.2,79]);
    assert.equal(M.steer(s,{...target,yaw:-0.2},0,true),false);
    assert.equal(c.yaw,-0.2);
  }
});

test('lift spreads from the selected edge and subsides after separation',()=>{
  const q=M.newTherapy('standard');q.x=4.5;
  M.therapyStep(q,'lift'); M.advancePatch(q,0.05);
  assert.ok(M.cushion(q,4,0)>M.cushion(q,-4,0));
  const start=M.cushion(q,0,0);
  for(let i=0;i<30;i++) M.advancePatch(q,1/60);
  const full=M.cushion(q,0,0);
  assert.ok(full>start && M.cushion(q,12,0)===0);
  q.release=1;
  assert.ok(M.cushion(q,0,0)<full);
  const failed=M.newTherapy('nonlift');failed.x=4.5;
  M.therapyStep(failed,'lift');M.advancePatch(failed,0.1);
  assert.equal(M.cushion(failed,0,0),0);
});

test('sustained pressure produces delayed indentation and unloaded tissue settles',()=>{
  const q=M.newTherapy('standard');q.gap=-1;
  M.advancePatch(q,0.1);
  const early=M.patchHeight(q.patch,0,0);
  for(let i=0;i<60;i++) M.advancePatch(q,1/60);
  assert.ok(M.patchHeight(q.patch,0,0)<early && early<0);
  q.gap=1;
  for(let i=0;i<180;i++) M.advancePatch(q,1/60);
  assert.ok(q.patch.resting);
  for(const a of [q.patch.z,q.patch.memory,q.patch.v]) assert.ok(a.every(v=>Math.abs(v)<0.001));
});

test('flow travels down the bed, conserves volume through wash, then drains after clipping',()=>{
  for(const fps of [20,60,120]){
    const q=M.newTherapy('rebleed');
    q.phase='clear';
    const b=q.flow;
    const check=()=>{
      const total=b.cells.reduce((sum,v)=>sum+v,b.pool);
      assert.ok(b.cells.every(v=>v>=0) && b.pool>=0);
      assert.ok(Math.abs(total+b.drained-b.entered)<1e-5);
    };
    M.advanceFlow(q,1/120);
    assert.ok(b.cells[0]>0 && b.cells[15]===0);
    for(let i=0;i<fps*2;i++) M.advanceFlow(q,1/fps);
    check();
    const pool=b.pool;
    assert.ok(pool>0.4);
    M.therapyStep(q,'clear');
    assert.ok(b.pool<pool*0.1 && b.cells[0]>0);
    check();
    q.x=2;
    M.therapyStep(q,'control');
    const input=b.entered;
    for(let i=0;i<fps*4;i++) M.advanceFlow(q,1/fps);
    check();
    assert.ok(b.entered===input && b.residual<0.001);
    M.therapyStep(q,'inspect');
    assert.ok(q.flow!==b && q.flow.pool>0 && q.vessel===-2);
    M.dismissFlow(q.flow);
    assert.equal(q.flow.residual,0);
  }
});

test('jaw height follows the bed and a prior clip prevents deployment',()=>{
  const q=M.newTherapy('standard');
  q.phase='control';q.x=-2;
  const c={x:-2,y:0,angle:0,span:2.4};
  const [x,y,h]=M.jawContact(q,c,-1);
  assert.equal(h,M.bedHeight(x,y));
  q.clips.push({...c});
  assert.ok(M.blockedJaw(q));
  M.therapyStep(q,'control');
  assert.equal(q.clips.length,1);
  assert.equal(q.phase,'control');
  assert.match(q.feedback,/existing clip/);
  q.x=2;
  assert.equal(M.blockedJaw(q),false);
});

test('image-derived radial profiles close smoothly and remain bounded',()=>{
  for(const site of Object.keys(M.SITES)){
    for(let i=-40;i<=40;i++){
      const a=i*0.2, offset=M.outline(site,a);
      assert.ok(Math.abs(offset)<=0.14);
      assert.ok(Math.abs(offset-M.outline(site,a+2*Math.PI))<1e-10);
    }
  }
});

test('blood begins beneath the lifting specimen and persists across the stage change',()=>{
  const q=M.newTherapy('standard');
  q.phase='separate'; q.cut=true;
  M.advanceFlow(q,0.05);
  assert.equal(q.flow.entered,0);
  q.release=0.2;
  M.advanceFlow(q,0.05);
  assert.ok(q.flow.entered>0);
  const initial=q.flow;
  q.release=1;
  M.therapyStep(q,'separate');
  assert.equal(q.phase,'clear');
  assert.equal(q.flow,initial);
});

test('3D models: the wall has no hidden steps, lesions join it, and every shape is closed over', () => {
  // A jump in the wall between two points a hundredth of a millimetre apart shows as a torn edge.
  for (const [c, a, b] of [['colon-screen', 3, 91.9], ['ogd-photo', 14, 77]]) for (let s = a; s < b; s += 0.05) {
    const st = M.newState(c, 3); st.air = 0.6; st.s = s - 3;
    for (let j = 0; j < 8; j++) { const th = j / 8 * Math.PI * 2, d = Math.abs(GL.wallAt(st, s, th, 1).m - GL.wallAt(st, s + 1e-4, th, 1).m); assert.ok(d < 0.01, c + ' steps by ' + d.toFixed(3) + ' at ' + s.toFixed(2)); }
  }
  // The rim of a growth lies on the wall and wears the wall's colour: no lesion weight there.
  for (const cls of ['Is', 'Isp', 'Ip', 'IIa', 'IIb', 'IIc', 'III']) {
    const g = GL.polypShape(cls, 10, 3);
    for (let c = 0; c < g.nc; c++) { assert.ok(Math.abs(g.p[c * 3 + 2]) < 0.02, cls + ' rim is on the wall'); assert.ok(g.s[c * 6 + 4] < 0.02, cls + ' rim is wall-coloured'); }
    const last = (g.nr - 1) * g.nc; for (let c = 1; c < g.nc; c++) assert.ok(Math.abs(g.p[(last + c) * 3] - g.p[last * 3]) < 1e-6, cls + ' closes over the top');
  }
  // GLSL leaves smoothstep undefined when its edges run backwards; some phones then draw nothing.
  for (const m of GL.FS.matchAll(/smoothstep\((-?[\d.]+),(-?[\d.]+),/g)) assert.ok(+m[1] < +m[2], 'edges in order: ' + m[0]);
  for (const m of GL.FS.matchAll(/smoothstep\(([\w.*]+)([+-][\d.]+),\1([+-][\d.]+),/g)) assert.ok(+m[2] < +m[3], 'edges in order: ' + m[0]);
});

test('3D models over video: only the polyp is built, on a plain tube, lit like the frame', () => {
  const st = M.newState('colon-polyps', 3), f = { id: 'p', kind: 'polyp', scheme: 'paris', cls: 'Isp', at: 47, clock: 6, sizeMm: 10, hidden: false };
  st.findings = [f, Object.assign({}, f, { id: 'q', at: 48 })]; st.s = 45; centreTip(st);
  const F = GL.FLOATS, one = GL.buildScene(st, 0, { force: true, only: f }), g = GL.polypShape('Isp', 10, 329);
  assert.equal(one.buf.nv, g.nr * g.nc, 'one growth and no wall');
  assert.equal(one.decals.length, 0);
  assert.ok(GL.buildScene(st, 0, { force: true }).buf.nv > one.buf.nv * 3, 'the next full frame has its wall back');
  assert.ok(GL.wallAt(st, 47.6, 1, 0).crest >= 0 && F === 26);
  const dim = GL.matchLight([0.3, 0.12, 0.1]), lit = GL.matchLight([0.9, 0.5, 0.36]);
  assert.ok(lit.e > dim.e * 3 && dim.e > 0, 'a brighter frame lights it more');
  const v = read('endolab-video.js');
  assert.ok(/if \(!done\) LV\.draw\(/.test(v), 'the painted polyp stays as the fallback');
});

test('3D models: the engine from before stays one switch away', () => {
  const ui = read('endolab.js'), L = read('endolab-loader.js');
  assert.ok(L.indexOf('"endolab-gl.js"') < L.indexOf('"endolab-gl-1.js"') && L.indexOf('"endolab-gl-1.js"') < L.indexOf('"endolab.js"'), 'both engines load before the screens');
  const src = ui.slice(ui.indexOf('  function engine() {'), ui.indexOf('  function startGL() {'));
  const pick = (store, real, look) => vm.runInNewContext('(function(G, lookV1){' + src + '; return engine(); })')({ ENDOLAB_GL: { id: 'new', realOn: () => real }, ENDOLAB_GL1: { id: 'old' }, localStorage: { getItem: (k) => (k in store ? store[k] : null) } }, () => look).id;
  assert.equal(pick({}, true, false), 'new'); assert.equal(pick({ smd_endolab_models: '0' }, true, false), 'old');
  assert.equal(pick({}, true, true), 'old', 'Earlier look'); assert.equal(pick({}, false, false), 'old', 'plain look');
  const w = { ENDOLAB_MODEL: M }; w.window = w; vm.runInNewContext(read('endolab-gl-1.js'), { window: w, Math, JSON, Float32Array, Uint16Array });
  assert.ok(w.ENDOLAB_GL1 && !w.ENDOLAB_GL && w.ENDOLAB_GL1.buildScene(M.newState('colon-screen', 1), 0).buf.nv > 1000, 'the old engine still draws, under its own name');
});

test('Los Angeles grades drawn as defined: A and B separate breaks, C joined under three quarters round, D at least three quarters', () => {
  const read3d = (g) => GL.buildScene(R.drillState({ scheme: 'la', kind: 'esoph', cls: g, clock: 5, seed: 9, sizeMm: 6 }), 0, { force: true }).decals.filter((d) => d.kind === 1).map((d) => [d.th, Math.abs(d.hw) * 0.8, 2 * (d.hl - 0.12)]);
  const src = read('endolab-render.js'), body = src.slice(src.indexOf('function drawEsoph'), src.indexOf('var top = 38.9;'));
  const read2d = (g) => vm.runInNewContext('(function(ctx,st,f){' + body.slice(body.indexOf('{') + 1) + ' return streaks; })')(null, null, { cls: g }).map((k) => [(5 + k.c) / 12 * Math.PI * 2, k.w / 12 * Math.PI * 2, k.l]);
  for (const [name, get] of [['3D', read3d], ['2D', read2d]]) for (const g of ['A', 'B', 'C', 'D']) {
    const b = get(g), on = Array.from({ length: 720 }, (_, i) => b.some(([th, hw]) => Math.abs(((i / 720 * Math.PI * 2 - th + Math.PI * 9) % (Math.PI * 2)) - Math.PI) <= hw));
    const runs = on.filter((x, i) => x && !on[(i + 719) % 720]).length, share = on.filter(Boolean).length / 720, longest = Math.max(...b.map((x) => x[2]));
    if (g === 'A') assert.ok(runs >= 2 && longest <= 0.5 + 1e-9, name + ' A: separate, none over 5 mm');
    if (g === 'B') assert.ok(runs >= 2 && longest > 0.5, name + ' B: separate, at least one over 5 mm');
    if (g === 'C') assert.ok(runs === 1 && share > 0.25 && share < 0.75, name + ' C: one joined break, ' + share.toFixed(2) + ' of the way round');
    if (g === 'D') assert.ok(runs <= 1 && share >= 0.75, name + ' D: ' + share.toFixed(2) + ' of the way round');
  }
});
