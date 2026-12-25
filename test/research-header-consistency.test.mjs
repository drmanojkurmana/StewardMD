import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const ROOT = path.resolve(import.meta.dirname, "..");
const rj = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
const tj = fs.readFileSync(path.join(ROOT, "research-screen-topic.js"), "utf8");
const idx = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

test("hdrfix2: back, Read paper, close and tabs share one 44px tonal style", () => {
  assert.match(rj, /#researchMD \.rmd-nav-back, #researchMD \.rmd-shell-right \.rmd-head-rstu-btn, #researchMD \.rmd-shell-close, #researchMD \.rmd-tab \{/);
  assert.match(rj, /height: 44px; min-height: 44px; box-sizing: border-box; border-radius: 999px; border: 1px solid var\(--rmd-tonal-bd\);/);
  assert.match(rj, /\.rmd-tab-active, #researchMD \.rmd-tab\.rmd-tab-active:hover \{ background: var\(--rmd-acc-grad\); color: #ffffff; border-color: transparent; box-shadow: none; \}/);
});

test("hdrfix2: one gutter for header, tabs, banner and no second tab band", () => {
  assert.match(rj, /--rmd-gutter: 16px;/);
  assert.match(rj, /@media \(min-width: 768px\) \{ #researchMD \{ --rmd-gutter: 24px; \} \}/);
  assert.match(rj, /\.rmd-shell-tabs-wrap \{ background: transparent; padding-left: max\(var\(--rmd-gutter\)/);
  assert.match(rj, /#rmdHelpWrap \{ padding-left: max\(var\(--rmd-gutter\)/);
});

test("hdrfix2: topic wizard puts the step label above the bar and Why this matters under the help line", () => {
  const field = tj.slice(tj.indexOf("function fieldStepHtml"), tj.indexOf("function reviewHtml"));
  assert.ok(field.indexOf("rmd-topic-stepno") < field.indexOf("progressHtml()"));
  assert.match(tj, /\.rmd-topic-helprow \{ display: flex; flex-direction: column; align-items: flex-start;/);
  assert.match(tj, /\.rmd-topic-actions \.rmd-btn-subtle \{ background: var\(--rmd-acc-soft\); color: var\(--rmd-acc\); \}/);
  assert.match(idx, /research-screen-topic\.js\?v=scip5-[^"]*-hdrfix2[^"]*"/);
  assert.match(idx, /research\.js\?v=rmd32-[^"]*-hdrfix2[^"]*"/);
});

test("every ResearchMD colour name has a dark value, so no text goes dark on dark", () => {
  const block = rj.slice(rj.indexOf('"body.dark #researchMD, body.v3-dark #researchMD {"'), rj.indexOf('"#researchMD * { box-sizing'));
  const light = rj.slice(rj.indexOf('"#researchMD {"'), rj.indexOf("position: fixed;"));
  for (const m of light.matchAll(/(--rmd-(?!s\d|r-|f:|mono|acc-grad|logo-a)[a-z-]+): ([^;]+);/g)) {
    assert.ok(/^var\(--rmd-/.test(m[2]) || block.includes(m[1] + ":"), m[1] + " needs a dark value");
  }
});
