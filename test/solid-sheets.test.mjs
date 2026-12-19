// Sheets and pop-up dialogs stay solid in every glass appearance (owner 2026-12-19, Android: the Drugs & Interactions
// sheet over Home was see-through). The real-browser check is test/run-solid-sheets-ui.mjs; this guards the CSS itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../appearance.css', import.meta.url), 'utf8');
const rds = readFileSync(new URL('../redesign-system.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const tail = css.slice(css.indexOf('5. Sheets and pop-up dialogs stay solid'));

test('the solid-sheet block comes after the glass rules, so it wins', () => {
  assert.ok(tail.length > 100, 'section 5 is in appearance.css');
  assert.ok(css.lastIndexOf('html[data-appearance="liquid"] .hv-sheet') < css.indexOf('5. Sheets and pop-up dialogs stay solid'));
});

test('each floating sheet and dialog gets a solid panel colour with no translucency', () => {
  for (const sel of ['.hv-sheet', '.rds-sheet', '.rds-dialog', '.sw-sheet', '.sw-confirm', '.ml-sheet', '#smdAfSheet', '.kx-perm-sheet', '.tx-perm-sheet', '.kx-pdf-card']) {
    assert.ok(tail.includes(sel), sel + ' is in the solid block');
  }
  const decls = tail.match(/background:[^;]+;/g) || [];
  assert.ok(decls.length >= 6);
  for (const d of decls) assert.ok(!/transparent|color-mix|rgba/.test(d), 'no see-through colour: ' + d);
});

test('the greeting note does not inherit the big greeting\'s tight letter spacing', () => {
  assert.match(rds, /\.hrf-greet-note\{[^}]*letter-spacing:0/);
});

test('index.html loads the new appearance.css', () => {
  assert.match(html, /appearance\.css\?v=[^"']*solidsheet1/);
});
