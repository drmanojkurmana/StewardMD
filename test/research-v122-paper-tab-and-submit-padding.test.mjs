import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

test("v122: Paper Sections / Read section / Approve row never clips Read section", () => {
  const ms = read("research-screen-manuscript.js");
  assert.match(ms, /\.rmd-man-phone-bar\s*\{[^}]*gap:\s*4px;/);
  assert.match(ms, /\.rmd-man-phone-btn\s*\{[^}]*flex:\s*1\s+1\s+auto;/);
  assert.match(ms, /\.rmd-man-phone-btn\s*\{[^}]*min-width:\s*max-content;/);
  assert.match(ms, /\.rmd-man-phone-btn\s*\{[^}]*white-space:\s*nowrap;/);
  assert.match(ms, /\.rmd-man-phone-btn\s*\{[^}]*overflow:\s*visible;/);
  assert.match(ms, /@media\s*\(max-width:\s*390px\)\s*\{\s*#researchMD\s+\.rmd-man-phone-btn\s*\{/);
  assert.match(ms, /@media\s*\(max-width:\s*340px\)\s*\{\s*#researchMD\s+\.rmd-man-phone-bar\s*\{\s*flex-wrap:\s*wrap;/);
  assert.match(ms, /data-rmd-phone-tab="detail">Read section<\/button>/);
  // Blue/cream theme untouched + min-height 44px preserved
  assert.match(ms, /\.rmd-man-phone-btn\s*\{\s*min-height:\s*44px;/);
});

test("v122: Submit bottom helper text and footer keep safe-area clearance above floating nav", () => {
  const rj = read("research.js");
  assert.match(rj, /\.rmd-ready-screen\s*\{[^}]*padding-bottom:\s*max\(124px,\s*calc\(96px \+ env\(safe-area-inset-bottom,\s*0px\)\)\);/);
  assert.match(rj, /\.rmd-ready-screen\s*\{[^}]*scroll-padding-bottom:\s*124px;/);
  assert.match(rj, /\.rmd-ready-screen \.rmd-field-hint, #researchMD \.rmd-ready-screen #rmdSpPreview\s*\{\s*scroll-margin-bottom:\s*124px;/);
  assert.match(rj, /\.rmd-shell-footer\s*\{[^}]*padding:\s*6px 12px max\(24px,\s*env\(safe-area-inset-bottom,\s*0px\)\);/);
  // Existing v115/v116 invariants kept untouched
  assert.match(rj, /\.rmd-shell-footer\s*\{[^}]*margin-top:\s*auto;/);
  assert.match(rj, /\.rmd-p2-screen\s*\{[^}]*padding:\s*20px 16px 48px;/);
  // Blue/cream owner palette preserved
  assert.match(rj, /--rmd-bg:\s*#f8f1e4;/);
  assert.match(rj, /--rmd-acc:\s*#1b41bf;/);
});

test("v122: cache-bust tokens bumped on index.html and sw.js", () => {
  const idx = read("index.html");
  const sw = read("sw.js");
  assert.match(idx, /research-screen-manuscript\.js\?v=[^"]*-v122fix1"/);
  assert.match(idx, /research\.js\?v=[^"]*-v122fix1-v122fix2-hdrfix1[^"]*"/);
  assert.match(idx, /research-screen-iec\.js\?v=[^"]*-v122fix2"/);
  assert.match(idx, /research-screen-start\.js\?v=[^"]*-v122fix2"/);
  assert.match(sw, /var CACHE = "[^"]*-hdrfix1[^"]*";/);
});

test("v122: owner fixed spacing scale, 4-col equal pill grid, slim step banner, and compact Submit card", () => {
  const rj = read("research.js");
  assert.match(rj, /--rmd-s1:\s*4px;/);
  assert.match(rj, /--rmd-s4:\s*16px;/);
  assert.match(rj, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(rj, /\.rmd-shell-tabs:not\(\.rmd-shell-tabs-more\)\s+\.rmd-tab\s*\{[^}]*height:\s*44px;/);
  assert.match(rj, /\.rmd-shell-tabs:not\(\.rmd-shell-tabs-more\)\s+\.rmd-tab\s+\.rmd-tab-lbl\s*\{\s*display:\s*inline;\s*\}/);
  assert.match(rj, /\.rmd-ready-list\s+\.rmd-badge\s*\{[^}]*min-width:\s*68px;/);
  assert.match(rj, /\.rmd-ready-screen\s+\.rmd-btn-primary\s*\{\s*width:\s*100%;/);
});

test("v122: Ethics consolidates warnings into ONE compact banner + collapsible How? before form", () => {
  const iec = read("research-screen-iec.js");
  assert.match(iec, /class="rmd-iec-how"/);
  assert.match(iec, /<summary>How\?\s*\(ICMR 2017/);
  assert.doesNotMatch(iec, /The committee has not approved this study yet\./);
  assert.match(iec, /Approval needed:/);
});

test("v122: Plan removes duplicate heading and uses symmetrical topbar + collapsible warning", () => {
  const st = read("research-screen-start.js");
  assert.match(st, /class="rmd-plan-topbar"/);
  assert.match(st, /class="rmd-banner rmd-banner-warn rmd-plan-warn-row"/);
  assert.match(st, /<details><summary>Example starting values shown/);
  assert.doesNotMatch(st, /<h2 class="rmd-screen-title">Plan my study<\/h2>/);
});
