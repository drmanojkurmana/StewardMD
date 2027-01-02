// Sheets/subtabs premium polish only (owner 2026-12-19, sheetui3): liquid
// glass bottom sheets, SF Pro, grouped rows, Dx option cards. Home screen
// and sidebar intentionally untouched. No Close button: swipe down,
// backdrop tap, or Esc dismisses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const home = readFileSync(new URL('../home.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

test('sheet is liquid glass with body, SF Pro, squircle top', () => {
  assert.match(home, /\.hv-sheet\{[^}]*backdrop-filter:blur\(28px\) saturate\(190%\)/);
  assert.match(home, /\.hv-sheet\{[^}]*border-radius:38px 38px 0 0/);
  assert.match(home, /--hfont:-apple-system,'SF Pro Display'/);
  assert.match(home, /body\.dark \.hv-sheet,body\.v3-dark \.hv-sheet/);
  assert.doesNotMatch(home, /text-align:center;margin:0 0 16px">Reason through a patient/);
});

test('Dx chooser uses symmetrical option cards, left aligned', () => {
  assert.match(home, /id="dxAddNew" class="hv-opt pri"/);
  assert.match(home, /id="dxImportPt" class="hv-opt sec"/);
  assert.match(home, /class="hv-sh-sub">Reason through a patient/);
});

test('Drugs sheet rows are one grouped list with disc icons', () => {
  assert.match(home, /Drugs &amp; Interactions<\/div><div class="hv-group">/);
  assert.match(home, /class="hv-mi-ic" aria-hidden="true"/);
  assert.match(home, /\.hv-group\{[^}]*border-radius:28px/);
});

test('no home-screen polish block added', () => {
  assert.doesNotMatch(home, /Home \+ sheets premium polish/);
  assert.doesNotMatch(index, /redesign-system\.css\?v=[^"]*-sheetui3"/);
});

test('cache tokens bumped for sheets only', () => {
  assert.match(index, /home\.js\?v=[^"]*-sheetui3(?:-[^"]*)?"/);
  assert.match(sw, /-sheetui3(?:-[^"]*)?"/);
});


test('no Close button in sheets; swipe/Esc dismiss, generous grab area', () => {
  assert.doesNotMatch(home, /hv-back" data-close="1">Close</);
  assert.doesNotMatch(home, /rds-hospital-close/);
  assert.match(home, /\.hv-grab::after\{[^}]*inset:-16px -60px/);
  assert.match(home, /e\.key === "Escape"[\s\S]{0,120}closeSheet\(\)/);
  assert.match(home, /scrim\.addEventListener\("click", closeSheet\)/);
  assert.doesNotMatch(index, /sidebar-redesign\.js\?v=[^"]*-sheetui3"/);
});
