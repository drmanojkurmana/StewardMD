import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const researchJs = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
const mcJs = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");

test("v105 Defect 1: ethics warning vs upload is unambiguous in locked and tutorial modes", () => {
  assert.match(mcJs, /Patient data upload locked until ethics approval/);
  assert.match(mcJs, /Real patient data \(locked\)/);
  assert.match(mcJs, /Practice mode \(de-identified sheets only\)/);
  assert.match(mcJs, /Upload de-identified file/);
  assert.match(mcJs, /data-rmd-mc-practice-notice="1"/);
  assert.match(mcJs, /data-rmd-mc-iec-gate="1"/);
  assert.doesNotMatch(mcJs, /Upload master chart \(\.csv, \.xlsx, \.sav or \.dta\)/);
});

test("v105 Defect 2: tabs keep icon+whole-word labels, position:static cues, and soft edge fades", () => {
  assert.match(researchJs, /\.rmd-tabs-cue\s*\{\s*position:\s*static;/);
  assert.match(researchJs, /\.rmd-shell-tabs-wrap\.has-left \.rmd-shell-tabs\s*\{[^}]*mask-image:/);
  assert.match(researchJs, /\.rmd-shell-tabs-wrap\.has-right \.rmd-shell-tabs\s*\{[^}]*mask-image:/);
  assert.match(researchJs, /\.rmd-tab-lbl\s*\{\s*display:\s*inline;\s*\}/);
  assert.ok(!/rmd-tab:not\(\.rmd-tab-active\)\s*\.rmd-tab-lbl\s*\{\s*display:\s*none/i.test(researchJs));
});

test("v105 Defect 3: bottom anchored footer with legible 12.5px Conditions + What happens next card", () => {
  assert.match(researchJs, /#rmdScreenBody\s*\{\s*flex:\s*1 0 auto;/);
  assert.match(researchJs, /rmd-shell-footer[^}]*border-top:\s*1px solid var\(--rmd-line\)/);
  assert.match(researchJs, /rmd-footer-feedback[^}]*font:\s*500 (?:11|12\.5)px/);
  assert.match(researchJs, /rmd-footer-conditions[^}]*font:\s*400 (?:11|12\.5)px/);
  assert.match(mcJs, /data-rmd-mc-whatnext="1"/);
  assert.match(mcJs, /What happens next/);
});

test("master-chart spacing: balanced two-line upload label, full-width centred buttons, one grid", () => {
  assert.match(mcJs, /<span>Upload master chart<\/span>/);
  assert.match(mcJs, /rmd-mc-filelabel-sub">.*\(\.csv, \.xlsx, \.sav or \.dta\)/);
  assert.match(mcJs, /<span>Upload de-identified file<\/span>/);
  assert.match(mcJs, /Supports CSV, Excel \(\.xlsx\), SPSS \(\.sav\), or Stata \(\.dta\)\./);
  assert.match(mcJs, /\.rmd-mc-filelabel \{[^}]*flex-direction: column;/);
  assert.match(mcJs, /\.rmd-mc-banner-action \.rmd-btn \{ width: 100%;/);
  assert.match(mcJs, /\.rmd-mc-screen \{ padding: 20px 20px 28px;/);
  assert.match(mcJs, /\.rmd-mc-upload \{[^}]*gap: 16px;[^}]*padding: 20px;/);
  assert.match(mcJs, /\.rmd-mc-steps-card \{ margin-top: 16px; padding: 20px;/);
});

test("v105 Defect 5: 'Nothing is uploaded.' appears only once in drawUpload/headHtml", () => {
  const hits = mcJs.match(/Nothing is uploaded\./g) || [];
  assert.equal(hits.length, 1, `Expected exactly 1 'Nothing is uploaded.' string in masterchart, got ${hits.length}`);
});

test("v105 Defect 6: Read paper has book icon and Close X has crisp border & panel background", () => {
  assert.match(researchJs, /data-rmd="open-read-study"[^>]*><svg[^>]*>.*<\/svg><span>Read paper<\/span><\/button>/);
  assert.match(researchJs, /data-rmd="close" title="Close ResearchMD" aria-label="Close ResearchMD"/);
  assert.match(researchJs, /\.rmd-shell-close\s*\{[^}]*border:\s*1px solid (?:var\(--rmd-line\)|rgba\(27, 65, 191, 0\.18\));/);
});

test("v105 Defect 7: step bar has clean bottom border separator and tutorial card breathing room", () => {
  assert.match(researchJs, /\.rmd-proj-progress\s*\{[^}]*border-bottom:\s*1px solid var\(--rmd-line\);/);
  assert.match(researchJs, /\.rmd-proj-progress-slim\s*\{[^}]*border-bottom:\s*1px solid var\(--rmd-line\);/);
  assert.match(researchJs, /\.rmd-tut-bar\s*\{\s*margin:\s*12px 20px 0;/);
});

test("v105 invariants: blue/cream theme unchanged, zero literal em/en dashes in masterchart, zero raw HTTP codes", () => {
  assert.match(researchJs, /#f7f4ec/i);
  assert.match(researchJs, /#1b41bf/i);
  assert.equal(/[\u2013\u2014]/.test(mcJs), false, "Literal em/en dash found in research-screen-masterchart.js");
  assert.doesNotMatch(mcJs, /HTTP\s+[45]\d\d/i);
});
