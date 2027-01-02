/* page-motion.js: full-screen pages and modules open and close with motion (owner 2026-10-28). */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(join(ROOT, "page-motion.js"), "utf8");
const html = fs.readFileSync(join(ROOT, "index.html"), "utf8");

test("page-motion.js parses and is loaded by index.html", () => {
  new Function(src);
  assert.match(html, /<script src="\/page-motion\.js\?v=[^"]+" defer><\/script>/);
});
test("kill switch, reduced motion and dialog-motion ownership are respected", () => {
  assert.match(src, /smd_page_motion/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /\[role=dialog\],\.modal,\.overlay/);
  for (const id of ["smdBootSplash", "introPoster", "accountGate"]) assert.ok(src.includes(id), id + " is never animated");
});
test("a removed page is faded as an inert, id-less copy that the observer ignores", () => {
  assert.match(src, /data-pm-ghost/);
  assert.match(src, /setAttribute\("inert"/);
  assert.match(src, /removeAttribute\("id"\)/);
  assert.match(src, /iframe,video,audio,script/);
});
test("the drug database header no longer has a home button", () => {
  assert.ok(!fs.readFileSync(join(ROOT, "api.js"), "utf8").includes('id="dbClose"'));
});
test("a screen swapped inside a module fades up; a repaint of the same screen does not", () => {
  assert.match(src, /function innerSwap/);
  assert.match(src, /same screen repainted/);
});
test("typing repaints never push: search lists update in place (Calculators Me -> Med, 2026-12-20)", () => {
  // Focus in a text field means the mutation is a keystroke repaint, not a screen swap.
  assert.match(src, /function typing\(\)/);
  assert.match(src, /isContentEditable/);
  assert.match(src, /reduced\(\) \|\| typing\(\)/);
  // A list/grid block replaced by another of the same class is the same region repainted.
  assert.match(src, /same list region repainted/);
  assert.match(src, /goneCls\.indexOf\(String\(n\.className\)\)/);
});
