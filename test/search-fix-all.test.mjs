import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('search X only with text, everywhere', () => {
  const css = read('smd-tab-glide.css');
  assert.match(css, /\.smd-search-wrap\.smd-search-has \.smd-search-clear\{opacity:1/);
  assert.doesNotMatch(css, /smd-search-open \.smd-search-clear|focus-within \.smd-search-clear/);
});

test('tagger skips fields that own a clear button (no duplicate X)', () => {
  const js = read('smd-tab-glide.js');
  assert.match(js, /button\[class\*="clear" i\]/);
  assert.match(js, /version: "tg\d+"/);
});

test('hidden search icons raised above opaque input', () => {
  assert.match(read('tokos-clinic.css'), /\.tcl-search > span\[aria-hidden="true"\] \{ position: absolute; z-index: 2;/);
  assert.match(read('knowledge-library.css'), /\.kblib-searchbox svg \{ position: absolute; z-index: 2;/);
  assert.match(read('ref-ui.css'), /\.r2 \.r2-glass \{ position: absolute; z-index: 2;/);
});

test('placeholders fit, full text kept in aria-label', () => {
  const tok = read('tokos-clinic.js');
  assert.match(tok, /searchPh: T\("Search clinic"/);
  assert.match(tok, /aria-label="' \+ s\("search"\)/);
  assert.match(read('reasoning.js'), /"Disease or symptom"/);
  assert.doesNotMatch(read('reasoning.js'), /Disease, symptom or clinical detail/);
});

test('tokens bumped', () => {
  const idx = read('index.html');
  assert.match(idx, /smd-tab-glide\.css\?v=tg9/);
  assert.match(idx, /smd-tab-glide\.js\?v=tg\d+/);
  assert.match(idx, /srchfix1/);
  assert.match(read('sw.js'), /tg9srchfix1/);
  assert.match(read('tokos-loader.js'), /var V = "tok\d+/);
});
