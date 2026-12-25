// Endoscopy Clinical Reporting: timing, the 30-second buffer, photo choice and the image maths (endoreport-sync.js).
// Synthetic images only (drawn here), no patient images.
//   node --test test/endoreport-sync.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
function load() { const w = {}; w.window = w; vm.runInNewContext(read('endoreport-sync.js'), { window: w, Math, JSON, Date, Uint8ClampedArray, Float32Array, Float64Array, Uint8Array, Int32Array }); return w.ENDOREPORT_SYNC; }
const Y = load();

// A textured 64x48 "view": a bright disc whose pattern is set by `seed`, so two seeds look like two different views.
function view(seed, opts = {}) {
  const w = 64, h = 48, d = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - 32, y - 24);
    let v = r < 20 ? 120 + 60 * Math.sin((x * (seed + 1)) / 3) * Math.cos((y * (seed + 2)) / 4) : 10;
    if (opts.blur) v = r < 20 ? 140 : 10;
    if (opts.black) v = 2;
    d[y * w + x] = Math.max(0, Math.min(255, v));
  }
  return { w, h, data: d };
}
function frame(t, seed, epoch = 1, opts = {}) {
  const l = view(seed, opts);
  const m = Y.assess(l, null, {});
  return { t, epoch, caseId: 'C1', metrics: m, blob: { seed } };
}

test('the clock restarts its epoch, and frames from an old epoch never match a new event', () => {
  let now = 0; const clk = new Y.Clock(() => now);
  now = 5; const a = clk.stamp(); clk.restart('source'); now = 6; const b = clk.stamp();
  assert.notEqual(a.epoch, b.epoch);
  const ring = new Y.Ring({ spanMs: 30000, caseId: 'C1' });
  ring.push(frame(5, 1, a.epoch));
  assert.equal(ring.window(0, 10, b.epoch).length, 0);
});

test('the ring keeps about 30 seconds, refuses frames of another case and time going backwards', () => {
  const ring = new Y.Ring({ spanMs: 30000, caseId: 'C1', max: 1000 });
  for (let t = 0; t <= 60000; t += 500) ring.push(frame(t, 1));
  const span = ring.items[ring.items.length - 1].t - ring.items[0].t;
  assert.ok(span <= 30000 && span >= 29000, 'span ' + span);
  const n = ring.items.length;
  ring.push(Object.assign(frame(61000, 1), { caseId: 'C2' }));
  ring.push(frame(100, 1));
  assert.equal(ring.items.length, n, 'neither was taken');
  ring.clear('C2');
  assert.equal(ring.items.length, 0, 'changing case empties the buffer');
});

test('a pinned window survives trimming', () => {
  const ring = new Y.Ring({ spanMs: 30000, caseId: 'C1', max: 1000 });
  for (let t = 0; t <= 12000; t += 500) ring.push(frame(t, 1));
  ring.pin(10000, 1, 3000, 1000, 'p1');
  for (let t = 12500; t <= 60000; t += 500) ring.push(frame(t, 2));
  assert.ok(ring.window(9000, 11000, 1).length > 0);
  ring.unpin('p1'); ring.push(frame(60500, 2));
  assert.equal(ring.window(9000, 11000, 1).length, 0);
});

test('with measured timing, the view held when speech began is chosen over the next view', () => {
  const ring = new Y.Ring({ spanMs: 30000, caseId: 'C1', max: 1000 });
  for (let t = 9000; t <= 12100; t += 200) ring.push(frame(t, 3));   // the lesion view
  for (let t = 12300; t <= 14000; t += 200) ring.push(frame(t, 9));  // the scope has moved on
  const r = Y.choose(ring, { onset: 11500, epoch: 1, timing: 'measured', caseId: 'C1' });
  assert.equal(r.status, 'auto');
  assert.ok(r.best.frame.t <= 12100, 'picked t=' + r.best.frame.t);
  assert.equal(r.best.frame.blob.seed, 3);
});

test('without measured timing, nothing is picked automatically', () => {
  const ring = new Y.Ring({ spanMs: 30000, caseId: 'C1' });
  for (let t = 0; t <= 3000; t += 200) ring.push(frame(t, 3));
  const r = Y.choose(ring, { onset: null, epoch: 1, timing: 'none', caseId: 'C1' });
  assert.equal(r.status, 'choose'); assert.equal(r.best, null);
});

test('blank, blurred and frozen frames are marked', () => {
  const ok = Y.assess(view(1), null, {});
  assert.equal(ok.occluded, false, 'the black surround of the round view is not a blocked view');
  const blocked = view(1); for (let y = 14; y < 34; y++) for (let x = 22; x < 42; x++) blocked.data[y * 64 + x] = 3;
  assert.equal(Y.assess(blocked, null, {}).occluded, true);
  const blank = Y.assess(view(1, { black: true }), null, {});
  assert.ok(blank.blank);
  const blurred = Y.assess(view(1, { blur: true }), null, {});
  const sharp = Y.assess(view(1), null, {});
  assert.ok(blurred.sharpness < sharp.sharpness);
  const frozen = Y.assess(view(1), view(1), {});
  assert.ok(frozen.frozen || frozen.warnings.some((x) => /froz|same|still/i.test(x)), JSON.stringify(frozen.warnings));
});

test('perspective: a homography maps the four corners, and warp flattens a tilted screen', () => {
  const src = [{ x: 10, y: 8 }, { x: 50, y: 4 }, { x: 56, y: 44 }, { x: 6, y: 40 }];
  const dst = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }];
  const H = Y.homography(dst, src);
  dst.forEach((p, i) => { const q = Y.applyH(H, p.x, p.y); assert.ok(Math.abs(q.x - src[i].x) < 1e-6 && Math.abs(q.y - src[i].y) < 1e-6); });
  const img = new Uint8ClampedArray(64 * 48).fill(20);
  for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) { const inside = x > 12 && x < 52 && y > 10 && y < 40; if (inside) img[y * 64 + x] = 200; }
  const out = Y.warp(img, 64, 48, src, 40, 30, 1);
  assert.equal(out.length, 40 * 30);
});

test('the screen is found in a synthetic photo of a monitor', () => {
  const w = 160, h = 120, d = new Uint8ClampedArray(w * h).fill(15);
  const quad = [{ x: 30, y: 20 }, { x: 128, y: 26 }, { x: 122, y: 100 }, { x: 34, y: 94 }];
  const inside = (x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = quad[i], b = quad[(i + 1) % 4]; s += ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) > 0 ? 1 : -1; } return Math.abs(s) === 4; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) d[y * w + x] = 190;
  const r = Y.findScreen({ w, h, data: d });
  assert.ok(r && r.confidence > 0.5);
  r.quad.forEach((p, i) => assert.ok(Math.hypot(p.x - quad[i].x, p.y - quad[i].y) < 8, 'corner ' + i + ' off: ' + JSON.stringify(p)));
});

// A real endoscopy monitor: a round picture on a black screen, in a lit room. The corners must be the screen's, not a
// square inside the round picture (which cut the picture's edges off).
function monitorPhoto(room) {
  const w = 240, h = 160, d = new Uint8ClampedArray(w * h).fill(room);
  const quad = [{ x: 40, y: 22 }, { x: 196, y: 30 }, { x: 190, y: 136 }, { x: 46, y: 128 }];
  const inside = (x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = quad[i], b = quad[(i + 1) % 4]; s += ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) > 0 ? 1 : -1; } return Math.abs(s) === 4; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    const r = Math.hypot(x - 118, y - 80);
    d[y * w + x] = r < 40 ? (r < 10 ? 20 : 170 - r) : 2;   // round picture with a dark lumen, black panel around it
  }
  return { img: { w, h, data: d }, quad, circle: { x: 118, y: 80, r: 40 } };
}
const holdsCircle = (q, c) => { for (let a = 0; a < 360; a += 10) { const x = c.x + c.r * Math.cos(a * Math.PI / 180), y = c.y + c.r * Math.sin(a * Math.PI / 180); let s = 0; for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; s += ((n.x - p.x) * (y - p.y) - (n.y - p.y) * (x - p.x)) >= 0 ? 1 : -1; } if (Math.abs(s) !== 4) return false; } return true; };

test('a round endoscope picture on a black screen: the screen corners are found, the picture is never cut', () => {
  const { img, quad, circle } = monitorPhoto(70);
  const r = Y.findScreen(img);
  assert.ok(r && r.confidence >= 0.5, JSON.stringify(r));
  assert.equal(r.kind, 'panel');
  r.quad.forEach((p, i) => assert.ok(Math.hypot(p.x - quad[i].x, p.y - quad[i].y) < 6, 'corner ' + i + ' off: ' + JSON.stringify(p)));
  assert.ok(holdsCircle(r.quad, circle), 'the whole round picture is inside');
});

test('in a dark room the kept area still holds the whole picture', () => {
  const { img, circle } = monitorPhoto(6);
  const r = Y.findScreen(img);
  assert.ok(r && r.confidence >= 0.5);
  assert.equal(r.kind, 'picture-box');
  assert.ok(holdsCircle(r.quad, circle), 'the whole round picture is inside');
});

test('temporal averaging reduces flicker noise and refuses frames that moved', () => {
  const base = view(2).data, n = base.length;
  const noisy = [0, 1, 2].map((k) => { const a = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) a[i] = Math.max(0, Math.min(255, base[i] + ((i * 7 + k * 13) % 21) - 10)); return a; });
  const avg = Y.temporalAverage(noisy.map((d) => ({ w: 64, h: 48, data: d })));
  const err = (a) => { let s = 0; for (let i = 0; i < n; i++) s += Math.abs(a[i] - base[i]); return s / n; };
  assert.equal(avg.applied, true); assert.equal(avg.used, 3);
  assert.ok(err(avg.data) < err(noisy[0]), 'averaged ' + err(avg.data) + ' vs single ' + err(noisy[0]));
  const moved = Y.temporalAverage([{ w: 64, h: 48, data: base }, { w: 64, h: 48, data: view(7).data }]);
  assert.equal(moved.applied, false); assert.equal(moved.used, 1);
  const sh = Y.shutterFor(50).preferred; assert.equal(Math.round(1 / sh[0]), 50); assert.equal(Math.round(1 / sh[1]), 100);
});

test('the scene hash follows what is inside the view, and ignores noise', () => {
  const a = Y.assess(view(3), null, {}).dhash, b = Y.assess(view(9), null, {}).dhash;
  assert.ok(Y.hamming64(a, b) > 12, 'different views differ: ' + Y.hamming64(a, b));
  const noisy = view(3); for (let i = 0; i < noisy.data.length; i += 7) noisy.data[i] = Math.max(0, Math.min(255, noisy.data[i] + ((i % 5) - 2)));
  assert.ok(Y.hamming64(a, Y.assess(noisy, null, {}).dhash) <= 4);
});

test('unreliable onset views require manual selection',()=>{
  for(const [t,flag] of [[1100,null],[100,null],[1000,'blurred'],[1000,'overexposed'],[1000,'underexposed']]){
    const ring=new Y.Ring({caseId:'C1'}), f=frame(t,3);
    if(flag) f.metrics[flag]=true;
    ring.push(f);
    assert.equal(Y.choose(ring,{onset:1000,epoch:1,caseId:'C1',timing:'measured'}).status,'choose');
  }
});

test('a new view needs visual support before automatic matching',()=>{
  const ring=new Y.Ring({caseId:'C1'});
  const pick=onset=>Y.choose(ring,{onset,epoch:1,caseId:'C1',timing:'measured'}).status;
  ring.push(frame(800,3));
  assert.equal(pick(800),'choose');
  ring.push(frame(1000,3));
  assert.equal(pick(1000),'auto');
  ring.push(frame(1200,9));
  assert.equal(pick(1200),'choose');
  ring.push(frame(1400,9));
  assert.equal(pick(1400),'auto');
  assert.equal(pick(1900),'choose');
});
