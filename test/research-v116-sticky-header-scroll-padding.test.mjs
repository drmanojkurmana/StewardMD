import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v116: sticky Step header has opaque separation and .rmd-shell-body/fields enforce scroll-padding/margin clearance", () => {
  const rj = read("research.js");
  assert.match(rj, /\.rmd-shell-body\s*\{[^}]*scroll-padding-top:\s*(?:28|64)px;[^}]*scroll-padding-bottom:\s*(?:96|108)px;/);
  assert.match(rj, /\.rmd-field,(?:\s*#researchMD \.rmd-field label,)?\s*#researchMD \.rmd-field input[^}]*scroll-margin-top:\s*(?:28|64)px;[^}]*scroll-margin-bottom:\s*(?:96|108)px;/);
  assert.match(rj, /\.rmd-proj-progress\s*\{[^}]*background:\s*var\(--rmd-bg\);[^}]*z-index:\s*9;/);
  assert.match(rj, /\.rmd-p2-screen\s*\{[^}]*padding:\s*20px 16px 48px;/);
});

test("v116 edited research.js contains zero literal em/en dashes", () => {
  assert.equal(/[\u2013\u2014]/.test(read("research.js")), false);
});
