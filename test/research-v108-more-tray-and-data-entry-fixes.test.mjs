import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

test("v108: More tray renders icon+text buttons inside scroll-cued wrapper with zero clipped affordance gaps", () => {
  const rj = read("research.js");
  assert.match(
    rj,
    /\.rmd-shell-tabs-more-wrap\s*\{\s*flex:\s*0 0 auto;\s*\}/,
    "More tray wrapper (vertical flex child) must stay compact with flex: 0 0 auto"
  );
  assert.match(
    rj,
    /\.rmd-shell-tabs-more\s*\{[^}]*flex:\s*1 1 0;[^}]*min-width:\s*0;[^}]*overflow-x:\s*auto;/,
    "More tray nav (horizontal flex child) must use flex: 1 1 0; min-width: 0 so right scroll chevron displays when overflowing"
  );
  assert.match(
    rj,
    /class="rmd-shell-tabs-wrap rmd-shell-tabs-more-wrap" data-rmd-tabs-wrap="more"/,
    "More tray must be wrapped in .rmd-shell-tabs-wrap with left/right scroll chevrons and edge fades"
  );
  assert.match(
    rj,
    /aria-label="Scroll more tools left"/,
    "More tray must include left scroll cue button"
  );
  assert.match(
    rj,
    /aria-label="Scroll more tools right"/,
    "More tray must include right scroll cue button"
  );
  assert.match(
    rj,
    /tabIconSvg\(aName\) \+ '<span class="rmd-tab-lbl">' \+ esc\(aPill\) \+ '<\/span><\/button>'/,
    "Every More tray button must render icon + text label (never text-only)"
  );
  assert.match(
    rj,
    /var wraps = root\.querySelectorAll\("\[data-rmd-tabs-wrap\]"\);/,
    "updateTabScrollCues must update ALL tab wrappers including the More tray"
  );
  for (const name of ["ipd", "credits", "institution", "templates", "sources", "timeline", "topic", "pubconsent", "images", "ctri"]) {
    assert.ok(rj.includes(`name === "${name}"`), `tabIconSvg must define a dedicated icon for '${name}'`);
  }
});

test("v108: global client-side validation errors omit Try again button and use warning banner", () => {
  const rj = read("research.js");
  assert.match(
    rj,
    /if \(code === "invalid_protocol" \|\| code === "invalid_study" \|\| code === "invalid_extraction"\) \{[\s\S]*?action: "none"/,
    "invalid_protocol/invalid_study/invalid_extraction must return action: 'none' (no useless Try again button)"
  );
  assert.match(
    rj,
    /var isValOnly = f\.action === "none";/,
    "errHtml must handle validation-only errors without retry or support code box"
  );
  assert.match(
    rj,
    /isValOnly \? 'rmd-banner-warn' : 'rmd-banner-error'/,
    "Validation-only errors must render calm amber warning banner"
  );
});

test("v108: sample size calculator guides percentage-vs-decimal mistakes instead of blank silent failure", () => {
  const startJs = read("research-screen-start.js");
  assert.match(
    startJs,
    /Enter loss to follow-up as a decimal between 0 and 0\.99/,
    "Dropout > 1 (e.g. typing 10 for 10%) must show plain decimal guidance instead of vanishing"
  );
  assert.match(
    startJs,
    /Enter " \+ fKey \+ " as a decimal between 0\.01 and 0\.99/,
    "Proportion/prevalence > 1 (e.g. typing 30 for 30%) must show plain decimal guidance"
  );
  assert.match(
    startJs,
    /return \{ ok: false, warnings: \[hint\] \};/,
    "calculateSampleSize catch block must return structured warning instead of null"
  );
});

test("v108: Protocol handles local/tutorial 403/404 cleanly and scrolls validation errors into view", () => {
  const protoJs = read("research-screen-protocol.js");
  assert.match(
    protoJs,
    /var isLocalTut = curProj && \(curProj\.tutorial \|\| curProj\.practice \|\| !curProj\.serverId\);/,
    "Protocol load must suppress scary account error on local/tutorial 403/404"
  );
  assert.match(
    protoJs,
    /st\.error\.code === "invalid_protocol" \? null : "proto-retry"/,
    "Protocol validation error must not pass retryAttr"
  );
  assert.match(
    protoJs,
    /(?:alertEl|box)\.scrollIntoView/,
    "Protocol validation error must scroll into view on mobile"
  );
});

test("v108: Checklist loads tutorial/local projects cleanly and never lies 'still loading' after error", () => {
  const chkJs = read("research-screen-checklist.js");
  assert.match(
    chkJs,
    /var isLocalTut = !!\(proj && \(proj\.tutorial \|\| proj\.practice \|\| !proj\.serverId\)\);/,
    "Checklist must handle tutorial/local 403/404 for snapshot/manual gracefully"
  );
  assert.match(
    chkJs,
    /if \(rem < 0\) return st\.error \? "" : "Checklist items are still loading\.";/,
    "Checklist approveReasonText must never claim 'still loading' when st.error is set"
  );
});

test("v108: edited ResearchMD files contain zero literal em/en dashes and preserve blue/cream theme", () => {
  const edited = [
    "research.js",
    "research-screen-start.js",
    "research-screen-protocol.js",
    "research-screen-checklist.js",
    "research-screen-prisma.js"
  ];
  const bad = edited.filter((f) => /[\u2013\u2014]/.test(read(f)));
  assert.deepEqual(bad, [], `Literal em/en dashes found in: ${bad.join(", ")}`);
  const rj = read("research.js");
  assert.ok(rj.includes("#f7f4ec") && rj.includes("#1b41bf"), "Blue/cream ResearchMD palette must remain unchanged");
});
