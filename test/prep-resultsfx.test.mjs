/* PrepNucleus results screen polish and motion (resultsfx): verdict bands, hero structure,
 * replay guard (st.run.resSeen), 44px review chips, reduced-motion fallbacks, and cache tokens.
 *
 * node --test test/prep-resultsfx.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
const P = require("../prep.js");

test("resultVerdict maps score bands to calm plain-language verdicts", () => {
  assert.equal(P.resultVerdict(100), "Perfect set");
  assert.equal(P.resultVerdict(99), "Strong set");
  assert.equal(P.resultVerdict(80), "Strong set");
  assert.equal(P.resultVerdict(79), "Getting there");
  assert.equal(P.resultVerdict(50), "Getting there");
  assert.equal(P.resultVerdict(49), "Worth a second pass");
  assert.equal(P.resultVerdict(0), "Worth a second pass");
  for (const pct of [0, 49, 50, 79, 80, 99, 100]) {
    const v = P.resultVerdict(pct);
    assert.doesNotMatch(v, /[!\u2013\u2014]/, `no punctuation hype or dash in "${v}"`);
  }
});

test("prep.js renders stroke-dashoffset ring, 3-tile stats, replay guard, and cleanup", () => {
  const src = read("prep.js");
  assert.match(src, /stroke-dasharray="100 100" stroke-dashoffset="/);
  assert.match(src, /class="pn-res-stats"/);
  assert.match(src, /var firstReveal = !t2h && !r\.scheme && !r\.resSeen;/);
  assert.match(src, /r\.resSeen = true;/);
  assert.match(src, /if \(!inPlace\) clearResultFx\(\);/);
  assert.match(src, /stopTimer\(\);\s*clearResultFx\(\);/);
  assert.match(src, /new G\.IntersectionObserver/);
  assert.match(src, /pct >= 90/);
  assert.doesNotMatch(src, /[\u2013\u2014]/, "no em or en dash in prep.js");
});

test("prep-motion.js defers to data-res-own on result hero", () => {
  const src = read("prep-motion.js");
  assert.match(src, /n\.hasAttribute\("data-res-own"\)/);
  assert.doesNotMatch(src, /[\u2013\u2014]/, "no em or en dash in prep-motion.js");
});

test("CSS enforces 44px review chips, reduced-motion overrides, and clean tokens", () => {
  const css = read("prep.css");
  const coach = read("prep-coach.css");
  assert.match(css, /\.pn-root \.pn-rvf \.pn-chip \{[^}]*min-height:\s*44px/);
  assert.match(css, /\.pn-root \.pn-res-hero \.pn-ring \.rv \{[^}]*animation:\s*none/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.pn-root \.pn-res-burst \{ display: none; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.pn-root \.pn-iq-wait > i \{ transform: none; \}/);
  assert.match(coach, /\.pn-root \.ky-ins \.ky-revise/);
  assert.doesNotMatch(css, /[\u2013\u2014]/, "no em or en dash in prep.css");
  assert.doesNotMatch(coach, /[\u2013\u2014]/, "no em or en dash in prep-coach.css");
});

test("cache-bust tokens bumped consistently in prep-loader.js, index.html, and sw.js", () => {
  const loader = read("prep-loader.js");
  const html = read("index.html");
  const sw = read("sw.js");
  const m = /var V = "([^"]+)"/.exec(loader);
  assert.ok(m, "prep-loader.js has V");
  assert.ok(html.includes(`/prep-loader.js?v=${m[1]}"`), "index.html references current prep-loader token");
  assert.match(sw, /resultsfx\d+/);
});
