import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v117: increased scroll clearance (64px/108px) includes .rmd-field label and focusin guard keeps label+border below sticky header", () => {
  const rj = read("research.js");
  assert.match(rj, /\.rmd-shell-body\s*\{[^}]*scroll-padding-top:\s*64px;[^}]*scroll-padding-bottom:\s*108px;/);
  assert.match(rj, /\.rmd-field,\s*#researchMD \.rmd-field label,\s*#researchMD \.rmd-field input[^}]*scroll-margin-top:\s*64px;[^}]*scroll-margin-bottom:\s*108px;/);
  assert.match(rj, /shellBody\.addEventListener\("focusin"/);
  assert.match(rj, /ensureFocusedFieldClear/);
  assert.match(rj, /target\.closest\("\.rmd-field"\)/);
  assert.match(rj, /var safeTop = headerBottom \+ 16;/);
  assert.match(rj, /shellBody\.scrollTop = Math\.max\(0, shellBody\.scrollTop - deltaUp\);/);
  // Behavior test: simulate focusing a partially clipped field with its label above the sticky header
  const fnMatch = rj.match(/var ensureFocusedFieldClear = (function \(target\) \{[\s\S]*?\n      \});/);
  assert.ok(fnMatch, "ensureFocusedFieldClear helper must exist");
  let scrolledTo = 120;
  const mockProg = { getBoundingClientRect: () => ({ bottom: 200 }) };
  const mockFooter = { getBoundingClientRect: () => ({ top: 760, height: 64 }) };
  const mockBody = {
    get scrollTop() { return scrolledTo; },
    set scrollTop(v) { scrolledTo = v; },
    contains: () => true,
    getBoundingClientRect: () => ({ top: 200, bottom: 820 }),
    querySelector: (sel) => (sel === ".rmd-modal-footer" ? mockFooter : null),
  };
  const mockRoot = { querySelector: (sel) => (sel === ".rmd-proj-progress" ? mockProg : null) };
  const mockField = { getBoundingClientRect: () => ({ top: 184, bottom: 256, height: 72 }) };
  const mockInput = { tagName: "INPUT", closest: (sel) => (sel === ".rmd-field" ? mockField : null) };
  const helper = new Function("root", "shellBody", "return " + fnMatch[1])(mockRoot, mockBody);
  helper(mockInput);
  // safeTop = 200 + 16 = 216, field.top = 184 => deltaUp = 32 => scrollTop = 120 - 32 = 88
  assert.equal(scrolledTo, 88, "focusin must scroll up so field label and full top border sit 16px below sticky header");
});

test("v117: protocol validation error uses block nearest instead of block end so top cover field is not shoved under sticky header", () => {
  const rp = read("research-screen-protocol.js");
  assert.match(rp, /box\.scrollIntoView\(\{\s*behavior:\s*"smooth",\s*block:\s*"nearest"\s*\}\)/);
  assert.equal(/box\.scrollIntoView\(\{\s*behavior:\s*"smooth",\s*block:\s*"end"\s*\}\)/.test(rp), false);
});

test("v117 edited JS files contain zero literal em/en dashes", () => {
  assert.equal(/[\u2013\u2014]/.test(read("research.js")), false);
  assert.equal(/[\u2013\u2014]/.test(read("research-screen-protocol.js")), false);
});
