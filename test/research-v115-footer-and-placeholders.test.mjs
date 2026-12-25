import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v115 owner comment: compact Feedback / *Conditions apply footer pinned low with zero wasted space", () => {
  const rj = read("research.js");
  assert.match(rj, /\.rmd-shell-footer\s*\{[^}]*margin-top:\s*auto;/);
  assert.match(rj, /\.rmd-footer-feedback\s*\{[^}]*min-height:\s*28px;[^}]*font:\s*500 11px/);
  assert.match(rj, /\.rmd-footer-conditions\s*\{[^}]*min-height:\s*28px;[^}]*font:\s*400 11px/);
});

test("v115: Home bottom padding clears floating nav, Protocol placeholders fit cleanly without mid-word clipping", () => {
  const css = read("redesign-system.css");
  const pj = read("research-screen-protocol.js");
  assert.match(css, /#homeV2\.rnav \.rnav-stack\s*\{\s*padding-bottom:\s*calc\(128px \+ env\(safe-area-inset-bottom, 0px\)\) !important;/);
  assert.doesNotMatch(pj, /Department of General Medicine/);
  assert.doesNotMatch(pj, /Government Medical College & Hospital/);
  assert.match(pj, /placeholder="e\.g\. General Medicine"/);
  assert.match(pj, /placeholder="e\.g\. Govt\. Medical College"/);
  assert.match(pj, /card\.scrollIntoView\(\{ block: "start" \}\)/);
  assert.match(css, /\.rnav-tile\[data-act="research"\]/);
  assert.match(css, /\.rnav-badge svg\.rmd-tile-mark/);
});

test("v115 edited files contain zero literal em/en dashes", () => {
  for (const f of ["research.js", "research-screen-protocol.js"]) {
    assert.equal(/[\u2013\u2014]/.test(read(f)), false, `Found literal em/en dash in ${f}`);
  }
});
