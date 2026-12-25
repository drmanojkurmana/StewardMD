import assert from "node:assert"; import fs from "node:fs";
const js = fs.readFileSync(new URL("../api.js", import.meta.url), "utf8");
const idx = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
// v6 (owner 2026-12-20 21:46 IST): heading moved up, compact top, Rx logo (purple, matches indigo) left of italic Drugs, X right, no headbar/eyebrow
assert.match(js, /<h1 class="db-bigt db-lively-h">Drugs<\/h1>/);
assert.match(js, /Prescribe with <em>clarity\.<\/em>/);
assert.doesNotMatch(js, /db-hero-badge/);
assert.match(js, /db-hero-x/); assert.match(js, /id="dbHeroX"/); assert.match(js, /querySelector\("#dbHeroX"\)/);
assert.match(js, /classList\.toggle\("db-hub", !showBack && !isWide\(\)\)/);
assert.match(js, /db-float\.db-hub \.db-top\{display:none!important\}/);
assert.match(js, /classList\.add\("db-liv2"\)/); assert.match(js, /db-hero/);
assert.doesNotMatch(js, /db-mark/); assert.doesNotMatch(js, />Rx<\/span>/);
assert.doesNotMatch(js, /<p class="db-eyebrow">Drugs Database/); assert.doesNotMatch(js, /\.db-eyebrow\{/);
assert.match(js, /\.db-hero-top\{display:flex;align-items:center;gap:12px;margin:0\}/);
assert.match(js, /class="db-rx-logo" src="data:image\/webp;base64,/);
assert.match(js, /\.db-rx-logo\{width:54px;height:50px/);
assert.match(js, /safe-area-inset-top\) \+ 6px/);
assert.match(js, /\.db-lively-h\{font-family:'New York','Iowan Old Style',Georgia/);
assert.match(js, /\.db-lively-h\{[^}]*font-style:italic;font-weight:500;font-size:44px/);
assert.match(js, /--db-acc:#4338ca/); assert.match(js, /db-liv2--emerald\{--db-acc:#065f46/);
assert.match(js, /--db-amber:#b45309/); assert.match(js, /linear-gradient\(180deg,var\(--db-wash1\)/);
assert.match(js, /db-hero-search/); assert.match(js, /livelyCounts/);
assert.match(js, /data-count="0"/); assert.match(js, /Ward shortlist/); assert.match(js, /Drug groups/);
assert.match(js, /MEDDRUGS\._list/); assert.match(js, /Object\.keys\(groups\)\.length/);
assert.match(js, /dataset\.live/);
// stagger only while browsing; search removes it (doses/strengths never stagger)
assert.match(js, /classList\.add\("db-browsing"\)/); assert.match(js, /classList\.remove\("db-browsing"\)/);
assert.match(js, /db-browsing \.db-comp\{[^}]*animation:dbLiv/);
assert.match(js, /--i:/);
// pastel class tiles + A-Z strip + segmented tabs
assert.match(js, /db-comp:nth-child\(4n\+2\) \.db-comp-ic/);
assert.match(js, /\.db-liv2 \.db-az\{flex-wrap:nowrap;overflow-x:auto/);
assert.match(js, /\.db-liv2 \.db-btab\.on\{background:var\(--db-acc\)/);
// dose/detail never animated
const lively = js.slice(js.indexOf('".db-liv2{'), js.indexOf('].join("");'));
assert.doesNotMatch(lively, /\.db-(gen|mono|msec|drawer|dw)/);
assert.match(lively, /prefers-reduced-motion:reduce\)\{\.db-hero,\.db-stats div,\.db-results\.db-browsing \.db-comp\{animation:none\}\}/);
assert.match(idx, /api\.js\?v=[^"]*-drgliv\d+(?:-[^"]*)?"/); assert.match(sw, /-drgaz1(?:-[^"]*)?"/);
console.log("lively-drugs v6 assertions pass");
