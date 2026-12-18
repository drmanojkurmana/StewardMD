import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

test("v81 UX fix 1: Master Chart hides Unit input on non-numeric columns", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-masterchart.js"), "utf8");
  new vm.Script(src, { filename: "research-screen-masterchart.js" });
  assert.match(src, /if \(mc\.types\[name\] === "numeric"\) \{\s*\n\s*h \+= '    <div class="rmd-mc-meta-field"><label for="rmdMcUnit_'/);
});

test("v81 UX fix 2: Manuscript prepare-only watermark derives exact missing reason without nested parens", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-manuscript.js"), "utf8");
  new vm.Script(src, { filename: "research-screen-manuscript.js" });
  assert.equal(src.includes("PREPARE-ONLY - NOT FOR APPROVAL OR SUBMISSION (NO ETHICS / NO REAL DATA)"), false);
  assert.equal(src.includes("<strong>Prepare-only mode (' + esc(manGateBlock.watermark) + '):</strong>"), false);
  assert.match(src, /missingTags\.push\("NO VALID ETHICS"\)/);
  assert.match(src, /missingTags\.push\("NO REAL DATA"\)/);
  assert.match(src, /<strong>Prepare-only mode:<\/strong>/);
});

test("v81 UX fix 3 & 4: Projects hub removes raw -> arrow and replaces 0 studies jargon on patient/thesis cards", () => {
  const src = fs.readFileSync(path.join(ROOT, "research-screen-projects.js"), "utf8");
  new vm.Script(src, { filename: "research-screen-projects.js" });
  assert.equal(src.includes("Answer 5 plain questions -&gt;"), false);
  assert.match(src, /Answer 5 plain questions to pick your study route/);
  assert.match(src, /Dissertation workspace/);
  assert.match(src, /Single patient case/);
  assert.match(src, /Patient dataset workspace/);
});

test("v82 timeout guards: Checklist and Submit never spin infinitely on slow/offline networks", () => {
  const clSrc = fs.readFileSync(path.join(ROOT, "research-screen-checklist.js"), "utf8");
  new vm.Script(clSrc, { filename: "research-screen-checklist.js" });
  assert.match(clSrc, /Checklist took too long to load/);
  assert.match(clSrc, /st\._loadTimer = setTimeout/);

  const rsSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  new vm.Script(rsSrc, { filename: "research.js" });
  assert.match(rsSrc, /data-rmd-ready-timeout="1"/);
  assert.match(rsSrc, /Submission check timed out/);
});

test("v85 a11y fix: SR Search tab aria-label disambiguated from global app header Search", () => {
  const rsSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  new vm.Script(rsSrc, { filename: "research.js" });
  assert.match(rsSrc, /Search databases \(PubMed, OpenAlex\)/);
});

test("v86 UX fixes: observational Plan hides CTRI/trial registry copy, and RCT Submit flags missing/REF/invalid CTRI", () => {
  const startSrc = fs.readFileSync(path.join(ROOT, "research-screen-start.js"), "utf8");
  new vm.Script(startSrc, { filename: "research-screen-start.js" });
  assert.match(startSrc, /isTrialProject\(proj\)\s*\?\s*'Sample size, ethics committee application, consent form, and trial registry\.'\s*:\s*'Sample size, ethics committee application, and consent form\.'/);

  const rsSrc = fs.readFileSync(path.join(ROOT, "research.js"), "utf8");
  new vm.Script(rsSrc, { filename: "research.js" });
  assert.match(rsSrc, /function stepTipFor\(screenName, proj\)/);
  assert.match(rsSrc, /studyKey\(proj\) !== "rct"/);
  assert.match(rsSrc, /Calculate sample size, draft ethics, and consent/);
  assert.match(rsSrc, /if \(typeKey === "rct"\)/);
  assert.match(rsSrc, /Trial registration \(CTRI\) is not recorded yet\./);
  assert.match(rsSrc, /Record CTRI registration/);
  assert.match(rsSrc, /REF\\\/\\d\{4\}\\\/\\d\{2\}\\\/\\d\{6\}/);
});
