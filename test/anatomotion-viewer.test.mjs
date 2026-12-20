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
  assert.match(mjs, /test \? 0\.1 : 0\.16/);
});
test('white / dark black stage background toggle, remembered, stage only', () => {
  assert.match(mjs, /smd_am_bg/);
  assert.match(mjs, /am-bgbtn/);
  assert.match(mjs, /am-stage-light/);
  assert.match(css, /\.am-bgbtn\{width:44px;height:44px\}/);
  assert.match(css, /\.am-stage-light \.am-lab/);
});
