import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

test("v107: .rmd-shell-tabs-more does not inherit flex:1 vertical stretch and .rmd-more-search stays compact", () => {
  const rj = read("research.js");
  assert.match(
    rj,
    /#researchMD \.rmd-shell-tabs-more-wrap\s*\{[^}]*flex:\s*0 0 auto;[^}]*\}/,
    "More tools tray wrapper must set flex: 0 0 auto so it cannot expand a giant empty vertical band"
  );
  assert.match(
    rj,
    /#researchMD \.rmd-shell-tabs-more\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto;/,
    "More tools nav must set flex: 1 1 0; min-width: 0 inside its wrapper so scroll chevrons render"
  );
  assert.match(
    rj,
    /#researchMD \.rmd-more-search\s*\{[^}]*flex:\s*0 0 auto;[^}]*\}/,
    "More search row must set flex: 0 0 auto"
  );
});

test("v107: Find a thesis topic suppresses conflicting Step 1 of 1 bar and label", () => {
  const rj = read("research.js");
  assert.match(
    rj,
    /if\s*\(curScreen === "topic" && journey\.length === 1\)\s*return "";/,
    "renderProjProgressHtml must suppress the 100%-full Step 1 of 1 bar above the 9-step topic wizard"
  );
  assert.match(
    rj,
    /var stepHead = \(journey\.length === 1 && screenName === "topic"\)/,
    "renderHelpBanner must replace Step 1 of 1 with the tool title on the topic wizard"
  );
});

test("v107: Gap Finder blank validation hides Retry button and focuses the topic input", () => {
  const gap = read("research-screen-gap.js");
  assert.match(gap, /<form id="rmdGapForm"[^>]*\bnovalidate\b/, "Gap Finder form must use novalidate");
  assert.match(gap, /isValidation:\s*true/, "Blank gap validation must flag isValidation: true");
  assert.match(gap, /var retryBtn = isVal \? "" :/, "Validation errors must not render a useless Retry button");
  assert.match(gap, /container\.querySelector\("#rmd_gap_area"\)/, "Blank gap validation must focus the topic input");
  assert.ok(!/[\u2013\u2014]/.test(gap), "Gap Finder must contain zero literal em/en dashes");
});

test("v107: Projects create, rename, and start forms share validateProjectTitle with novalidate", () => {
  const proj = read("research-screen-projects.js");
  assert.match(proj, /function validateProjectTitle\(title, opts\)/, "shared validateProjectTitle helper must exist");
  assert.match(proj, /<form id="rmdNewProjForm"[^>]*\bnovalidate\b/, "new project form must use novalidate");
  assert.match(proj, /<form id="rmdRenameForm"[^>]*\bnovalidate\b/, "rename project form must use novalidate");
  assert.match(proj, /<form id="rmdStartForm"[^>]*\bnovalidate\b/, "start project form must use novalidate");
  assert.match(proj, /var titleErr = validateProjectTitle\(title\)/, "create form must use validateProjectTitle");
  assert.match(proj, /var renameErr = validateProjectTitle\(title/, "rename form must use validateProjectTitle");
  assert.match(proj, /var startTitleErr = validateProjectTitle\(title\)/, "start form must use validateProjectTitle");
});

test("v107: EVERY <form> across all research*.js files carries novalidate", () => {
  const files = fs.readdirSync(ROOT).filter((f) => /^research.*\.js$/.test(f)).sort();
  const missing = [];
  for (const f of files) {
    const src = read(f);
    const lines = src.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/<form\b/.test(line) && !/<formats>/.test(line) && !/\bnovalidate\b/i.test(line)) {
        missing.push(`${f}:${i + 1}: ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(missing, [], `All ResearchMD forms must have novalidate; missing:\n${missing.join("\n")}`);
});

test("v107: zero literal em/en dashes in all edited ResearchMD JS files", () => {
  const edited = [
    "research.js",
    "research-screen-gap.js",
    "research-screen-projects.js",
    "research-screen-protocol.js",
    "research-screen-run.js",
    "research-screen-studies.js"
  ];
  const bad = [];
  for (const f of edited) {
    if (/[\u2013\u2014]/.test(read(f))) bad.push(f);
  }
  assert.deepEqual(bad, [], `Found literal em/en dashes in: ${bad.join(", ")}`);
});

test("v107: ResearchMD blue/cream theme and icon+text tab labels remain intact", () => {
  const rj = read("research.js");
  assert.ok(rj.includes("--rmd-bg: #f7f4ec") || rj.includes("#f7f4ec"), "Cream background must remain unchanged");
  assert.ok(rj.includes("#1b41bf"), "Blue accent must remain unchanged");
  assert.ok(
    rj.includes(".rmd-shell-tabs:not(.rmd-shell-tabs-more) .rmd-tab .rmd-tab-lbl { display: inline; }"),
    "All nav tabs must keep visible icon+text labels on mobile"
  );
});
