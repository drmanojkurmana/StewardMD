import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v111 item 1: Checklist loadGuideline starts load timeout and handles null bundle in place with Retry (never hangs or bounces to Hub)", () => {
  const src = read("research-screen-checklist.js");
  assert.match(src, /function startLoadTimer\(seq\)/);
  assert.match(src, /startLoadTimer\(seq\);/);
  assert.match(src, /Checklist took too long to load\. Check your connection and tap Retry\./);
  assert.match(src, /if \(!bundle\) \{[\s\S]*?Checklist items could not be loaded for this project yet\. Tap Retry to reload here\./);
  assert.match(src, /data-rmd-checklist-empty-fallback="1"/);
  assert.match(src, /data-rmd-checklist-loading="1"/);
});

test("v111 item 2: Submit readiness checks order Ethics -> CTRI -> SR PRISMA -> Checklist -> Manuscript approval and guides to first missing fix", () => {
  const src = read("research.js");
  const idxIec = src.indexOf('screen: "iec"');
  const idxChk = src.indexOf('screen: "checklist" });');
  const idxMan = src.indexOf('screen: "manuscript" });');
  assert.ok(idxIec > 0 && idxChk > idxIec && idxMan > idxChk, "Prerequisite order must be Ethics -> Checklist -> Manuscript approval");
  assert.match(src, /firstMissing === "iec" \? "Record ethics approval"/);
  assert.match(src, /firstMissing === "checklist" \? "Finish the checklist"/);
  assert.match(src, /"Get the manuscript approved"/);
  assert.match(src, /The final files unlock when every line says Done\./);
});

test("v111 item 3: author details stay open; only the final files wait for the readiness list", () => {
  const src = read("research.js");
  assert.match(src, /data-rmd-sp-locked="' \+ \(allDone \? '0' : '1'\) \+ '"/);
  assert.match(src, /Fill these in any time; they save as you type\./);
  assert.match(src, /if \(allDone && !proj\.tutorial\) h \+= '  <button[^']*data-rmd="sp-zip"/);
  assert.match(src, /spCovBtn\.onclick = function \(\) \{\s*if \(!allDone\) return;/);
  assert.match(src, /spTitleBtn\.onclick = function \(\) \{\s*if \(!allDone\) return;/);
  assert.match(src, /spGoMan\.onclick = function \(\) \{ if \(!allDone\) return;/);
  assert.match(src, /spGoPdf\.onclick = function \(\) \{\s*if \(!allDone\) return;/);
  assert.match(src, /spGoChk\.onclick = function \(\) \{ if \(!allDone\) return;/);
});

test("v111 edited files contain zero literal em/en dashes", () => {
  for (const f of ["research-screen-checklist.js", "research.js"]) {
    assert.equal(/[\u2013\u2014]/.test(read(f)), false, `Found literal em/en dash in ${f}`);
  }
});

test("a manuscript number the author typed survives the clean-up of old made-up numbers", () => {
  const src = read("research.js");
  const fn = src.slice(src.indexOf("function withoutInventedIds"), src.indexOf("function renderReady"));
  const clean = new Function(fn + "; return withoutInventedIds;")();
  assert.equal(clean({ subId: "MS-2026-12345" }).subId, "");
  assert.equal(clean({ subId: "MS-2026-12345", subIdTyped: true }).subId, "MS-2026-12345");
});
