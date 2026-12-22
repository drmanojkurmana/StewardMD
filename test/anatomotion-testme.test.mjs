// Test me gives the 3D view room on the am12 draggable sheet, and the info sheet keeps Done on screen (PR 3178, adapted 2026-12-21).
import assert from 'node:assert'; import fs from 'node:fs';
const mjs = fs.readFileSync(new URL('../anatomotion.mjs', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../anatomotion.css', import.meta.url), 'utf8');
assert.match(mjs, /function testLayout\(\)[\s\S]{0,400}detentIdx === 2[\s\S]{0,200}setDetent\(1, false\)/, 'Test me drops a Full sheet to Half on a phone');
assert.match(mjs, /startTest\(\)[\s\S]{0,400}testLayout\(\);/, 'startTest applies the layout');
assert.match(mjs, /function endTest\(\)[^\n]*testLayout\(\)/, 'endTest clears the layout');
assert.match(css, /\.am-root\.testing \.am-hud \{ display: none; \}/, 'effort bars hidden in Test me');
assert.doesNotMatch(css, /\.am-root\.testing \.am-panel/, 'no height rule fights the transform-only sheet');
assert.match(mjs, /class="am-sheet-h"><b>About AnatoMotion<\/b>[\s\S]{0,80}data-am="infoclose">Done/, 'Done sits in the info sheet header');
assert.match(css, /\.am-infop \{[^}]*inset: 0[^}]*align-items: flex-end/, 'info is a bottom sheet');
assert.match(css, /\.am-root\.viewer \.am-viewer \{ display: grid; grid-template-rows: minmax\(0, 1fr\)/, 'wide screens: the 3D view row never grows past the screen');
console.log('anatomotion test-me assertions pass');
