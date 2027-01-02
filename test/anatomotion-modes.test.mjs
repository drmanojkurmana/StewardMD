/* AnatoMotion dark and light mode (am15). Owner 2026-12-24, with two phone pictures: "muscles or anatomy not clearly visible
   and dark vs light mode ... muscles very light hard to see ... Buttons too look not dark vs light mode optimised". */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const R = new URL('../', import.meta.url);
const mjs = fs.readFileSync(new URL('anatomotion.mjs', R), 'utf8');
const css = fs.readFileSync(new URL('anatomotion.css', R), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const LOOKS = vm.runInNewContext('(' + mjs.match(/const LOOKS = (\{[\s\S]*?\n\});/)[1] + ')');

const tokens = (mode) => { const m = css.match(new RegExp('\\.am-root\\.viewer\\.am-m-' + mode + ' \\{([^}]*)\\}')); assert.ok(m, mode + ' block');
  const o = {}; for (const [, k, v] of m[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)) o[k] = v.trim(); return o; };
const rgb = (c, under) => {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return [r, g, b].map((x, i) => x * a + under[i] * (1 - a));
};
const lum = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('no surface depends on backdrop-filter: the no-blur pass (Android, low memory, Reduce Transparency) pins those to one mode', () => {
  assert.doesNotMatch(css, /backdrop-filter/);
});
for (const mode of ['light', 'dark']) {
  test(mode + ' viewer: icons, labels, chips and sheet text stand out from what is behind them', () => {
    const t = tokens(mode), st = rgb(t['--st-bg']);
    const on = (ink, bg, need, what) => { const b = rgb(t[bg], st); const r = ratio(rgb(t[ink], b), b); assert.ok(r >= need, `${mode} ${what} ${r.toFixed(2)}`); };
    on('--st-ctl-ink', '--st-ctl', 7, 'round buttons'); on('--st-ctl-ink', '--st-press', 4.5, 'round buttons, pressed');
    on('--st-ink', '--st-box', 7, 'labels'); on('--st-soft', '--st-box', 4.5, 'box captions'); on('--st-root', '--st-box', 4.5, 'nerve name');
    on('--st-ink', '--st-bg', 7, 'title'); on('--st-soft', '--st-bg', 4.5, 'subtitle');
    on('--am-btn-ink', '--am-btn', 7, 'selected chip'); on('--am-btn-ink', '--am-soft', 4.5, 'selected chip, pressed');
    on('--am-soft', '--am-s1', 4.5, 'chip'); on('--am-soft', '--am-press', 4.5, 'chip, pressed');
    on('--am-ink', '--am-bg', 7, 'sheet text'); on('--am-mute', '--am-bg', 4.5, 'sheet captions'); on('--am-mute', '--am-s2', 4.5, 'tabs'); on('--am-acc', '--am-bg', 4.5, 'links');
    if (t['--am-seg']) on('--am-ink', '--am-seg', 7, 'selected tab');
  });
}
test('both modes set the same tokens', () => {
  const a = Object.keys(tokens('light')), b = Object.keys(tokens('dark')).filter((k) => k !== '--am-seg');
  assert.deepEqual(a.sort(), b.sort());
});
test('nearby muscles are solid enough to see and open over the chosen muscle; the chosen one stays brighter', () => {
  for (const k of ['dark', 'white']) {
    const L = LOOKS[k];
    assert.ok(L.face >= 0.45 && L.face <= 0.9, k + ' face'); assert.ok(L.edge > L.face, k + ' outline firmer than the face');
    assert.ok(L.win <= 0.2, k + ' opens over the chosen muscle'); assert.ok(L.selLift > L.lift, k + ' chosen muscle brighter');
  }
  assert.ok(LOOKS.white.face > LOOKS.dark.face, 'a light background washes see-through colour out, so it needs more');
});
test('the whole viewer follows the button, the phone status bar too, and the app gets its own back on leaving', () => {
  assert.match(mjs, /function applyBg\(E\)[\s\S]*?applyMode\(\);\n\}/);
  assert.match(mjs, /if \(eng\) applyBg\(eng\); else applyMode\(\);/);
  assert.match(mjs, /setStyle\(\{ style: white \? 'LIGHT' : 'DARK' \}\)/);
  assert.match(mjs, /S\.view = 'home'; root\.classList\.remove\('viewer'\); statusBar\(\);/);
  assert.match(mjs, /classList\.remove\('am-lock'\);\n  statusBar\(\);/);
});
test('opening the muscle list scrolls the list, not the whole screen', () => {
  assert.doesNotMatch(mjs, /\.am-row\.on'\); if \(r\) r\.scrollIntoView/);
  assert.match(mjs, /b\.scrollTop \+=/);
});
