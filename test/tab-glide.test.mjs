import assert from "node:assert";
import fs from "node:fs";
const js = fs.readFileSync(new URL("../smd-tab-glide.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../smd-tab-glide.css", import.meta.url), "utf8");
assert.match(js, /SMD_TAB_GLIDE/);
assert.match(js, /MutationObserver/);
assert.match(js, /aria-selected/);
assert.match(js, /ArrowRight/);
assert.doesNotMatch(js, /smd-search-cancel|textContent = "Cancel"/); // owner: no Cancel, X inside field
assert.match(js, /if \(!input\.value\) \{ collapse\(\); return; \}/); // X on empty collapses
assert.match(css, /\.smd-search-clear\{position:absolute;right:4px/);
assert.match(css, /width:47px;height:47px/); // X hit area (>=44 rendered under 0.95 zoom)
assert.doesNotMatch(css, /\.smd-search-clear::before/); // plain X, no disc (owner 2026-12-20)
assert.match(css, /\.smd-search-clear\{[^}]*background:transparent/);
assert.match(css, /::-webkit-search-cancel-button/); // native duplicate hidden
assert.doesNotMatch(css, /smd-search-cancel/);
assert.match(js, /Escape/);
assert.match(css, /cubic-bezier\(\.32,1\.3,\.36,1\)/);
// v3 premium liquid physics
assert.match(js, /var K = 240, C = 24/); // spring stiffness/damping, slight overshoot
assert.match(js, /stretch/); // liquid stretch along travel
assert.match(js, /rubber band/);
assert.match(js, /smd-glide-preview/); // nearest-tab drag preview
assert.match(js, /pressT = 0\.97/); // press scale
assert.match(js, /requestAnimationFrame/);
assert.match(css, /smd-glide-pill::after/); // specular sheen
assert.match(css, /backdrop-filter:blur\(22px\) saturate\(180%\)/); // glass track
assert.match(css, /smd-glide-flying/); // shadow deepens in flight
assert.match(css, /scale\(1\.02\)/); // selected label emphasis
assert.match(css, /SF Pro/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /smdSearchIn/);
assert.doesNotMatch(css, /teal|#0f766e/i);
// Scope (owner 2026-12-20): glide ONLY named segmented rows, menu bar untouched
assert.match(js, /GLIDE_ALLOW/);
assert.match(js, /\.tok-root \.ln-tabs/);
assert.match(js, /\.sbref-tabs/); // Syndromes
assert.match(js, /GLIDE_DENY = "\.rnav-htabs,/); // Clinical Tools excluded (owner 2026-12-20)
assert.doesNotMatch(js, /GLIDE_ALLOW = \[[^\]]*rnav-htabs/);
assert.doesNotMatch(css, /rnav-htabs/);
assert.match(js, /GLIDE_DENY/);
assert.match(js, /\.rnav-tabbar/); // in denylist only
assert.doesNotMatch(js, /sel = .*rnav-tabbar/);
assert.doesNotMatch(js, /class\*=\"-tabs\"|class\*=\"-seg\"|role="tablist"\],/);
assert.doesNotMatch(css, /rnav-tabbar/);
assert.match(js, /version: "tg\d+"/);
assert.match(js, /function alignClear\(\)/); // X centre mirrors search-icon inset (owner 2026-12-20)
console.log("tab-glide assertions pass");
