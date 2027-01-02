import assert from "node:assert";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const glide = require("../smd-tab-glide.js");

// Search intent is the word "search", never the substring in "Research".
// Labels below are the real aria-labels found app-wide (audit 2026-12-21).
const genuine = [
  "Search", // atlas.js, home.js, onco-home.js, study-pages.js
  "Search ICD", // opd-emr.js
  "Search questions, lessons, pearls and IDs", // prep.js
  "Search patients and actions", // opd-dashboard.js
  "Search for ECG", // specialty-kits.js (dynamic: "Search for " + label)
  "Search Anatomy questions", // prep.js (dynamic: "Search " + name + " questions")
  "Clear search",
  "Close search",
  "On-phone search",
  "Where to search",
];
const notSearch = [
  "Research", // home.js MaiK toggle, set dynamically
  "Research mode: review journals", // home.js MaiK toggle, initial label
  "Scroll research steps left", // research.js shell cue
  "Scroll research steps right", // research.js shell cue
  "Close ResearchMD", // research.js shell close
  "Back to Research Projects", // pre-hdrfix1 ResearchMD back button
  "About Research",
  "ResearchMD",
  "Research screens",
  "",
  null,
  undefined,
];
for (const label of genuine) assert.equal(glide.isSearchLabel(label), true, label);
for (const label of notSearch) assert.equal(glide.isSearchLabel(label), false, String(label));

// scanSearch tagging: genuine search buttons tagged, Research never,
// Clear/Close search keep their own handling, data-act="search" is explicit.
function fakeButton(attrs) {
  const classes = new Set();
  return {
    _attrs: attrs,
    getAttribute(name) { return name in attrs ? attrs[name] : null; },
    classList: { add(c) { classes.add(c); }, contains(c) { return classes.has(c); } },
    addEventListener() {},
  };
}
const cases = [
  [{ "aria-label": "Search" }, true],
  [{ "aria-label": "Search ICD" }, true],
  [{ "data-act": "search" }, true],
  [{ "data-act": "search", "aria-label": "Search" }, true],
  [{ "aria-label": "Research mode: review journals" }, false],
  [{ "aria-label": "Research" }, false],
  [{ "aria-label": "Scroll research steps left" }, false],
  [{ "aria-label": "Scroll research steps right" }, false],
  [{ "aria-label": "Close ResearchMD" }, false],
  [{ "aria-label": "Back to Research Projects" }, false],
  [{ "aria-label": "Clear search" }, false],
  [{ "aria-label": "Close search" }, false],
];
const buttons = cases.map(([attrs]) => fakeButton(attrs));
const root = {
  querySelectorAll(sel) {
    if (sel.startsWith("input")) return [];
    assert.match(sel, /button\[aria-label\*="earch" i\]/);
    return buttons;
  },
};
glide.scanSearch(root);
cases.forEach(([attrs, tagged], i) => {
  assert.equal(buttons[i].classList.contains("smd-search-btn"), tagged, JSON.stringify(attrs));
  assert.equal(!!buttons[i]._smdSearchBtn, tagged, JSON.stringify(attrs));
});
// Re-scan is idempotent: no double-tagging, Research stays untagged.
glide.scanSearch(root);
cases.forEach(([attrs, tagged], i) => {
  assert.equal(buttons[i].classList.contains("smd-search-btn"), tagged, JSON.stringify(attrs));
});

assert.match(glide.version, /^tg\d+$/);
console.log("tab-glide search-tagger assertions pass");
