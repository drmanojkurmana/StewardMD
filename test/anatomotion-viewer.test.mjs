/* AnatoMotion viewer (am11): blink fixes, darker muscles, white/dark stage background. Static contract checks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const R = new URL('../', import.meta.url);
const mjs = fs.readFileSync(new URL('anatomotion.mjs', R), 'utf8');
const css = fs.readFileSync(new URL('anatomotion.css', R), 'utf8');

test('labels do not blink: sticky side, bounds hysteresis, faded opacity, smoothed position', () => {
  assert.match(mjs, /Math\.abs\(ax - w \/ 2\) > 42/);
  assert.match(mjs, /L\.vis = inside \? true : outside \? false/);
  assert.match(mjs, /L\.fade/);
  assert.doesNotMatch(mjs, /L\.el\.style\.opacity = vis \? 1 : 0/);
});
test('transparent context muscles cannot sort-flicker; resize same-size is a no-op', () => {
  assert.match(mjs, /mat\.depthWrite = true; m\.renderOrder = tr \? 3 : 0/);
  assert.match(mjs, /w === E\.w && h === E\.h/);
  assert.match(mjs, /UnrealBloomPass\(new THREE\.Vector2\(256, 256\), 0\.32/);
});
test('darker muscle tint only; existing 3D models untouched', () => {
  assert.match(mjs, /new THREE\.Color\(colour\)\.lerp\(new THREE\.Color\(0x4a060d\), 0\.42\)/);
  assert.match(mjs, /c2 = new THREE\.Color\(0xd8c9ae\)/);
  assert.match(mjs, /Math\.max\(belly, 0\.58\)/);
  assert.match(mjs, /clearcoat: 0\.3, clearcoatRoughness: 0\.4, sheen: 0\.3/);
  // nearby muscles: am11's flat 16% strength vanished on light and sank into black on dark (owner 2026-12-24, am15)
  assert.doesNotMatch(mjs, /0\.1 : 0\.16/);
});
test('dark / light toggle, remembered', () => {
  assert.match(mjs, /smd_am_bg/);
  assert.match(mjs, /am-bgbtn/);
  assert.match(mjs, /am-stage-light/);
  assert.match(css, /\.am-bgbtn\{width:44px;height:44px\}/);
  assert.match(mjs, /classList\.toggle\('am-m-light', white\); root\.classList\.toggle\('am-m-dark', !white\)/);
});

/* Draggable sheet detents (am12): pure snap/rubber logic mirrored from anatomotion.mjs */
const DETENTS = [0.28, 0.44, 0.92];
function sheetSnap(frac, vel) {
  if (vel < -0.45) { const i = DETENTS.findIndex(d => d > frac + 0.02); return i < 0 ? 2 : i; }
  if (vel > 0.45) { for (let i = 2; i >= 0; i--) if (DETENTS[i] < frac - 0.02) return i; return 0; }
  let best = 0; DETENTS.forEach((d, i) => { if (Math.abs(d - frac) < Math.abs(DETENTS[best] - frac)) best = i; });
  return best;
}
function sheetRubber(frac) {
  const lo = DETENTS[0], hi = DETENTS[2];
  if (frac < lo) return lo + (frac - lo) * 0.35;
  if (frac > hi) return hi + (frac - hi) * 0.35;
  return frac;
}
test('sheet detents: peek/half/full snap, velocity fling, rubber-band ends', () => {
  assert.deepEqual(DETENTS, [0.28, 0.44, 0.92]);
  assert.equal(sheetSnap(0.30, 0), 0);
  assert.equal(sheetSnap(0.60, 0), 1);
  assert.equal(sheetSnap(0.80, 0), 2);
  assert.equal(sheetSnap(0.46, -0.8), 2);   // fling up from half goes full
  assert.equal(sheetSnap(0.90, 0.8), 1);    // fling down from full goes half
  assert.equal(sheetSnap(0.28, -0.8), 1);
  assert.equal(sheetSnap(0.92, -0.8), 2);   // already full stays full
  assert.ok(Math.abs(sheetRubber(0.18) - 0.245) < 1e-9);
  assert.ok(Math.abs(sheetRubber(1.02) - 0.955) < 1e-9);
  assert.equal(sheetRubber(0.5), 0.5);
});
test('sheet grabber is an adjustable slider; drag never steals controls; session-only memory', () => {
  assert.match(mjs, /class="am-grab" id="amGrab" role="slider"/);
  assert.match(mjs, /aria-valuetext="Half"/);
  assert.match(mjs, /closest\('button, input, select, textarea, a'\)/);
  assert.match(mjs, /sessionStorage\.getItem\('smd_am_detent'\)/);
  assert.match(mjs, /body\.scrollTop <= 0/);
  assert.match(css, /\.am-panel \{ position: absolute;[^}]*height: 92%/);
  assert.match(css, /border-radius: 38px 38px 0 0/);
  assert.match(css, /\.am-panel\[data-detent="full"\] \.am-body/);
});
