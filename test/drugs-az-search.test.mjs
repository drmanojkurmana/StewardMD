import assert from "node:assert"; import fs from "node:fs";
const js = fs.readFileSync(new URL("../api.js", import.meta.url), "utf8");
const tg = fs.readFileSync(new URL("../smd-tab-glide.js", import.meta.url), "utf8");
const idx = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
// A-Z discs full height, rail suppressed inside Drugs
assert.match(js, /\.db-liv2 \.db-az\{height:auto/);
assert.match(js, /body\.db-lock #smdAzStrip\{display:none!important\}/);
// counts never flash 0
assert.doesNotMatch(js, /data-count="412224">0</);
assert.match(js, /data-count="412224">4,12,224</);
assert.doesNotMatch(js, /requestAnimationFrame\(step\)/);
// search field: short placeholder, icon above input, X only with text
assert.match(js, /placeholder="Search drug or brand"/);
assert.doesNotMatch(js, /placeholder="Search drug or brand —/);
assert.match(js, /\.db-hero-search \.db-search-ic\{z-index:2;/);
assert.match(js, /\.db-hero-search \.smd-search-wrap\.smd-search-has \.smd-search-clear\{opacity:1/);
assert.match(js, /enterkeyhint="search"/);
// search mode collapse + cancel + highlight
assert.match(js, /db-searching/); assert.match(js, /id="dbSearchCancel"/);
assert.match(js, /\.db-liv2\.db-searching \.db-hero\{position:sticky/);
assert.match(js, /function hl\(text, q\)/); assert.match(js, /hl\(bd\.brand, q2\)/);
// symmetric X when icon overlays the wrap
assert.match(tg, /field = ir\.left >= wr\.left - 2 \? wrap : host/);
assert.match(idx, /api\.js\?v=[^"]*-drgaz1/); assert.match(idx, /smd-tab-glide\.js\?v=tg8/);
assert.match(sw, /-drgaz1";/);
console.log("drugs-az-search assertions pass");
