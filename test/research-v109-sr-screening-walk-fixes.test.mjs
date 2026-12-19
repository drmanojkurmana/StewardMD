import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

test("v109: SR Screening invalidates stale queue cache after search/import across all import paths", () => {
  const scr = read("research-screen-screening.js");
  const srch = read("research-screen-search.js");
  assert.match(scr, /invalidate:\s*function\s*\(pid\)/, "Screening must expose invalidate(pid)");
  const calls = srch.match(/SMD\.screens\.screening\.invalidate\(/g) || [];
  assert.ok(calls.length >= 3, `Expected at least 3 invalidate() calls in research-screen-search.js, got ${calls.length}`);
});

test("v109: SR Screening displays Uncertain badge and counts uncertain decisions as decided", () => {
  const scr = read("research-screen-screening.js");
  assert.match(scr, /if \(outcome === "uncertain"\) return '<span class="rmd-badge rmd-badge-warn">Uncertain<\/span>';/);
  assert.match(scr, /function isDecisionDone\(outcome\)/);
  assert.match(scr, /outcome === "uncertain"/);
  assert.match(scr, /function extractSelfDecision\(data\)/);
});

test("v109: SR Screening persists currentId/stage/seen across interruption and relaunch", () => {
  const scr = read("research-screen-screening.js");
  assert.match(scr, /var RESUME_STORE_KEY = "smd_rmd_screen_resume_v1";/);
  assert.match(scr, /function readScreenResume\(pid\)/);
  assert.match(scr, /function saveScreenResume\(\)/);
});

test("v109: SR Screening eliminates empty-queue, full-text, and all-excluded dead ends", () => {
  const scr = read("research-screen-screening.js");
  const rj = read("research.js");
  assert.match(scr, /data-rmd="screen-complete-summary"/);
  assert.match(scr, /All ' \+ allItems\.length \+ ' records excluded\./);
  assert.match(scr, /data-rmd="to-ta-stage"/);
  assert.match(scr, /data-rmd="to-ft-stage"/);
  assert.match(scr, /data-rmd="screen-empty-detail"/);
  assert.match(scr, /fixSel:\s*st\.stage === "title_abstract" \? "" : '\[data-rmd-stage="title_abstract"\]'/);
  assert.match(rj, /if \(lockState\.fixSel\) nextBtn\.setAttribute\("data-help-sel", lockState\.fixSel\);/);
});

test("v109: Quick Search input keeps >= 44px mobile tap target", () => {
  const srch = read("research-screen-search.js");
  assert.match(srch, /id="rmd_topic_q"[^>]*min-height:44px/);
});

test("v109: edited files contain zero literal em/en dashes", () => {
  for (const f of ["research-screen-screening.js", "research-screen-search.js", "research.js"]) {
    assert.ok(!/[\u2013\u2014]/.test(read(f)), `Literal em/en dash found in ${f}`);
  }
});
