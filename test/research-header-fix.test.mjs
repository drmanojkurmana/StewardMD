import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rj = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");

test("hdrfix1: back button cannot be squashed by the global search-button tagger", () => {
  // smd-tab-glide tags button[aria-label*="earch"]; "Research" matched, giving width:38px.
  assert.match(rj, /class="rmd-nav-back" data-rmd="back" aria-label="Back to projects"/);
  assert.doesNotMatch(rj, /aria-label="Back to Research Projects"/);
  assert.match(rj, /\.rmd-nav-back \{[^}]*width: auto; flex: 0 0 auto; justify-content: flex-start; white-space: nowrap;/s);
  assert.match(rj, /\.rmd-nav-back svg \{ flex: 0 0 auto; \}/);
});

test("hdrfix1: long tab label spans two of the four phone columns, 44px tall", () => {
  assert.match(rj, /shownLabel\.length > 9 \? ' rmd-tab-wide' : ''/);
  assert.match(rj, /\.rmd-tab-wide \{ grid-column: span 2; \}/);
  assert.match(rj, /\.rmd-shell-tabs:not\(\.rmd-shell-tabs-more\) \.rmd-tab \{[^}]*height: 44px; min-height: 44px;/);
  assert.match(rj, /\.rmd-shell-close \{ width: 44px; height: 44px; \}/);
});

test("hdrfix1: step banner stays one row on phone with 44px actions", () => {
  assert.match(rj, /\.rmd-step-line \{ flex-wrap: nowrap;/);
  assert.doesNotMatch(rj, /\.rmd-step-text \{ flex: 1 1 100%;/);
  assert.match(rj, /\.rmd-step-how \{ font-size: 12px; min-height: 44px; min-width: 44px;/);
  assert.match(rj, /\.rmd-step-dismiss \{ min-height: 44px; min-width: 44px; \}/);
});

test("hdrfix1: dark header surfaces follow dark vars, light identity untouched", () => {
  assert.match(rj, /body\.dark #researchMD \.rmd-shell-top, body\.v3-dark #researchMD \.rmd-shell-top \{ background: linear-gradient\(180deg, #16235c/);
  assert.match(rj, /body\.dark #researchMD \.rmd-tab, body\.v3-dark #researchMD \.rmd-tab \{ background: var\(--rmd-panel\)/);
  assert.match(rj, /--rmd-bg:\s*#f8f1e4;/);
  assert.match(rj, /--rmd-acc:\s*#1b41bf;/);
});
