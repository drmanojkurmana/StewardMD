import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("v110 blocker 1: New Project modal does not silently default to SR PRISMA and guides ward Excel / 5 plain questions", () => {
  const src = read("research-screen-projects.js");
  assert.match(src, /<option value=""[^>]*>Choose study design \(see guide below\)<\/option>/);
  assert.match(src, /id="rmd_proj_type_guide"/);
  assert.match(src, /Ward Excel \/ Master Chart/);
  assert.match(src, /data-rmd="open-5q-from-modal"/);
  assert.match(src, /Answer 5 plain questions/);
  assert.match(src, /data-rmd-type-err="missing"/);
});

test("v110 blocker 2: Ethics screen updates Not submitted + junk reference mismatch warning live on input", () => {
  const src = read("research-screen-iec.js");
  assert.match(src, /function ethicsAlertsHtml\(rec\)/);
  assert.match(src, /data-rmd-iec-mismatch="1"/);
  assert.match(src, /data-rmd-iec-junk="1"/);
  assert.match(src, /id="rmdIecLiveAlerts"/);
  assert.match(src, /alertsEl\.innerHTML = ethicsAlertsHtml\(st\.rec\);/);
  // XYZ-123 matches JUNK_IEC_RE
  const m = src.match(/var JUNK_IEC_RE = (\/.*\/i);/);
  assert.ok(m, "JUNK_IEC_RE must exist");
  const re = new RegExp(m[1].slice(1, -2), "i");
  assert.equal(re.test("XYZ-123"), true, "XYZ-123 must be detected as junk IEC reference");
});

test("v110 blocker 3: mobile main step tabs wrap whole-word with icon+text (zero mid-word clipping) while More tray stays scrollable", () => {
  const src = read("research.js");
  assert.match(
    src,
    /#researchMD \.rmd-shell-tabs:not\(\.rmd-shell-tabs-more\)\s*\{[^}]*flex-wrap:\s*wrap;[^}]*overflow-x:\s*visible;/
  );
  assert.match(
    src,
    /#researchMD \.rmd-shell-tabs:not\(\.rmd-shell-tabs-more\) \.rmd-tab \.rmd-tab-lbl \{ display: inline; \}/
  );
  assert.match(
    src,
    /#researchMD \.rmd-shell-tabs-more\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto;/
  );
});

test("v110 blocker 4: Sample size calculator marks prefilled defaults as example starting values requiring confirmation", () => {
  const src = read("research-screen-start.js");
  assert.match(src, /ssUsingExamples:\s*true/);
  assert.match(src, /data-rmd-ss-example-banner="1"/);
  assert.match(src, /Example starting values shown/);
  assert.match(src, /data-rmd="ss-confirm-examples"/);
  assert.match(src, /data-rmd-ss-example-note="1"/);
  assert.match(src, /example: 0\.30 for 30% - confirm/);
  assert.match(src, /example: 0\.15 for 15% - confirm/);
});

test("v110 edited files contain zero literal em/en dashes", () => {
  for (const f of ["research-screen-projects.js", "research-screen-iec.js", "research-screen-start.js", "research.js"]) {
    const txt = read(f);
    assert.equal(/[\u2013\u2014]/.test(txt), false, `Found literal em/en dash in ${f}`);
  }
});
