// Sheets and pop-up dialogs are solid where the phone cannot blur (owner 2026-12-19, Android: the Drugs & Interactions
// sheet over Home was see-through; his pick "B": glass where the phone can blur, solid where it can't). The real-browser check is test/run-solid-sheets-ui.mjs; this guards the CSS itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../appearance.css', import.meta.url), 'utf8');
const rds = readFileSync(new URL('../redesign-system.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const MARK = '5. Sheets and pop-up dialogs are solid where the phone cannot draw the blur';
const tail = css.slice(css.lastIndexOf('/*', css.indexOf(MARK)));

test('the solid-sheet block comes after the glass rules, so it wins', () => {
  assert.ok(tail.length > 100, 'section 5 is in appearance.css');
  assert.ok(css.lastIndexOf('html[data-appearance="liquid"] .hv-sheet') < css.indexOf(MARK));
});

test('each floating sheet and dialog gets a solid panel colour with no translucency', () => {
  for (const sel of ['.hv-sheet', '.rds-sheet', '.rds-dialog', '.sw-sheet', '.sw-confirm', '.ml-sheet', '#smdAfSheet', '.kx-perm-sheet', '.tx-perm-sheet', '.kx-pdf-card']) {
    assert.ok(tail.includes(sel), sel + ' is in the solid block');
  }
  const decls = tail.match(/background:[^;]+;/g) || [];
  assert.ok(decls.length >= 6);
  for (const d of decls) assert.ok(!/transparent|color-mix|rgba/.test(d), 'no see-through colour: ' + d);
});

test('the solid rules apply only where the phone cannot blur, in every appearance including Standard', () => {
  const sels = tail.replace(/\/\*[\s\S]*?\*\//g, '').match(/^[^{}@\n][^{}]*\{/gm) || [];
  assert.ok(sels.length >= 8);
  for (const sel of sels) {
    for (const one of sel.replace(/\{$/, '').split(',')) {
      const t = one.trim();
      assert.ok(t.startsWith('html.smd-noblur body ') || t.startsWith('html body '), 'scoped: ' + t);
      assert.ok(!/data-appearance/.test(t), 'not tied to one appearance: ' + t);
    }
  }
  const sup = tail.indexOf('@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))');
  assert.ok(sup > 0, 'engines without backdrop-filter get the solid sheets too');
  assert.ok(!/^html body /m.test(tail.slice(0, sup)), 'the unscoped copy lives only inside the @supports not block');
});

test('Android gets html.smd-noblur from fastup-blur.js, which these rules rely on', () => {
  const fb = readFileSync(new URL('../fastup-blur.js', import.meta.url), 'utf8');
  assert.match(fb, /getPlatform\(\) === "android"/);
  assert.match(fb, /classList\.add\("smd-noblur"\)/);
});

test('the greeting note does not inherit the big greeting\'s tight letter spacing', () => {
  assert.match(rds, /\.hrf-greet-note\{[^}]*letter-spacing:0/);
});

test('index.html loads the new appearance.css', () => {
  assert.match(html, /appearance\.css\?v=[^"']*solidsheet1-glassb1/);
});

test('MaiK conversations drawer is solid in every appearance (owner screenshot 2026-12-27)', () => {
  const i = css.indexOf('6. MaiK conversations drawer is solid');
  assert.ok(i > css.indexOf(MARK), 'drawer fix after the glass rules, so it wins');
  const block = css.slice(i);
  assert.match(block, /html\[data-appearance\] body #maikSheet:not\(#_\):not\(#_\) \.maik-side/);
  assert.match(block, /background: var\(--mk-bg, var\(--panel, #ffffff\)\) !important;/);
  assert.match(block, /backdrop-filter: none !important;/);
  assert.ok(!/transparent|color-mix/.test(block.replace(/\/\*[\s\S]*?\*\//g, '')), 'no see-through colour');
  assert.match(html, /appearance\.css\?v=[^"']*maikside1/);
});
