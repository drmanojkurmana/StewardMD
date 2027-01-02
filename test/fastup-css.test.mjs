// FASTUP 1.4 fastup-css.js: which selectors are scoped to a token (and so may be set aside), which are always kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function load(ls = {}) {
  const win = { location: { search: '' }, localStorage: { getItem: (k) => (k in ls ? ls[k] : null) }, addEventListener() {},
    document: { readyState: 'loading' } };
  win.window = win;
  vm.runInNewContext(fs.readFileSync(new URL('../fastup-css.js', import.meta.url), 'utf8'), win);
  return win.SMD_FASTUP_CSS;
}

test('token: the id wins, else the rightmost class', () => {
  const C = load();
  assert.equal(C._tokenOf('#icuRoot .icu-tab.on > b'), '#icuRoot');
  assert.equal(C._tokenOf('html.smd-tablet #clinixRoot .cx-rows'), '#clinixRoot');
  assert.equal(C._tokenOf('.a .b:hover'), '.b');
  assert.equal(C._tokenOf('.kblib-personal h2'), '.kblib-personal');
  assert.equal(C._tokenOf('.x::before'), '.x');
});

test('selectors that need no particular id or class are always kept', () => {
  const C = load();
  for (const s of ['html', 'body', ':root', '*', 'button:focus-visible', ':where(.a, .b) p', 'html:not(.dark) body', '::view-transition-old(root)'])
    assert.equal(C._tokenOf(s), null, s);
});

test('classes only inside :not / :is / :has / attribute brackets do not count', () => {
  const C = load();
  assert.equal(C._tokenOf('div:not(.foo)'), null);
  assert.equal(C._tokenOf('a[href$=".pdf"]'), null);
  assert.equal(C._tokenOf(':is(.a, .b)'), null);
  assert.equal(C._tokenOf('body:has(.x) .y'), '.y');
  assert.equal(C._tokenOf('.a:not(:has(.b)) span'), '.a');
});

test('escaped selectors are kept (the token cannot be read safely)', () => {
  const C = load();
  assert.equal(C._tokenOf('.w-1\\/2'), null);
});

test('selector lists split on top-level commas only', () => {
  const C = load();
  assert.equal(JSON.stringify(C._splitList('.a, .b:is(.c, .d), [x="1,2"] .e').map((s) => s.trim())), JSON.stringify(['.a', '.b:is(.c, .d)', '[x="1,2"] .e']));
});

test('flag: off by default, on only with smd_fastup_css = "1", and the umbrella "0" wins', () => {
  assert.equal(load()._wanted(), false);
  assert.equal(load({ smd_fastup: '1' })._wanted(), false);
  assert.equal(load({ smd_fastup_css: '1' })._wanted(), true);
  assert.equal(load({ smd_fastup_css: '1', smd_fastup: '0' })._wanted(), false);
});
