/* PrepNucleus results screen v2 (resultsfx2): verdict bands, segmented ring layout,
 * odometer, XP/level/streak reward helpers, replay guard (st.run.resSeen), tap-to-skip,
 * 44px review chips, reduced-motion fallbacks, and cache tokens.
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

test("ringTiming & ringLayout build one segment per question and cap duration at 1.2s", () => {
  const t10 = P.ringTiming(10);
  assert.equal(t10.stepMs, 70);
  assert.ok(t10.ringMs <= 1200, `10-item ringMs (${t10.ringMs}) <= 1200`);

  const t100 = P.ringTiming(100);
  assert.ok(t100.stepMs < 70, "long set shortens step gap");
  assert.ok(t100.ringMs <= 1200, `100-item ringMs (${t100.ringMs}) <= 1200`);

  const items = Array.from({ length: 5 }, (_, i) => ({ a: i % 4 }));
  const ans = [0, 2, -1, 3, 1];
  const lay = P.ringLayout(items, ans);
  assert.equal(lay.n, 5);
  assert.equal(lay.segments.length, 5);
  assert.deepEqual(lay.segments.map((s) => s.st), ["ok", "no", "skip", "ok", "no"]);
  assert.equal(lay.cap, "round");
  for (const s of lay.segments) assert.match(s.d, /^M [\d.-]+ [\d.-]+ A 74 74 0 [01] 1 [\d.-]+ [\d.-]+$/);

  const layLong = P.ringLayout(Array.from({ length: 60 }, () => ({ a: 0 })), Array(60).fill(0));
  assert.equal(layLong.segments.length, 60);
  assert.equal(layLong.cap, "butt");

  const layEmpty = P.ringLayout([], []);
  assert.equal(layEmpty.segments.length, 0);
  const layOne = P.ringLayout([{ a: 2 }], [2]);
  assert.equal(layOne.segments.length, 1);
  assert.equal(layOne.segments[0].st, "ok");
  assert.equal(P.ringLayout(Array.from({ length: 30 }, () => ({ a: 0 })), Array(30).fill(0)).cap, "round");
  assert.equal(P.ringLayout(Array.from({ length: 31 }, () => ({ a: 0 })), Array(31).fill(0)).cap, "butt");
});

test("xpBand and resultReward compute real XP delta, level-up, and streak without inventing data", () => {
  assert.equal(P.resultReward(null, null, 0), null);
  const streakOnly = P.resultReward(null, null, 4);
  assert.deepEqual(streakOnly, { hasXp: false, earned: 0, b0: null, b1: null, leveledUp: false, streak: 4 });

  // Level 1 is 0..99 XP; Level 2 starts at 100 XP.
  const sameLevel = P.resultReward(20, 37, 2);
  assert.equal(sameLevel.hasXp, true);
  assert.equal(sameLevel.earned, 17);
  assert.equal(sameLevel.leveledUp, false);
  assert.equal(sameLevel.b0.lv, 1);
  assert.equal(sameLevel.b1.lv, 1);
  assert.equal(sameLevel.streak, 2);

  const levelUp = P.resultReward(90, 108, 3);
  assert.equal(levelUp.earned, 18);
  assert.equal(levelUp.leveledUp, true);
  assert.equal(levelUp.b0.lv, 1);
  assert.equal(levelUp.b1.lv, 2);
  assert.equal(levelUp.b1.lo, 100);
  assert.equal(levelUp.b1.hi, 300);
});

test("prep.js renders v2 full-bleed hero, segmented ring, odometer, reward strip, tap-skip, and cleanup", () => {
  const src = read("prep.js");
  assert.match(src, /class="pn-res-hero"/);
  assert.doesNotMatch(src, /pn-panel pn-score pn-res-hero/, "no card wrapper on hero");
  assert.doesNotMatch(src, /heroHtml \+ splitHtml\(r\)/, "duplicate split bar removed from result");
  assert.match(src, /class="pn-rseg pn-rseg-/);
  assert.match(src, /class="pn-odo"/);
  assert.match(src, /class="pn-res-reward"/);
  assert.match(src, /var firstReveal = !t2h && !r\.scheme && !r\.resSeen;/);
  assert.match(src, /r\.resSeen = true;/);
  assert.match(src, /if \(!inPlace\) clearResultFx\(\);/);
  assert.match(src, /stopTimer\(\);\s*clearResultFx\(\);/);
  assert.match(src, /new G\.IntersectionObserver/);
  assert.match(src, /pct >= 90/);
  assert.match(src, /pct === 100/);
  assert.doesNotMatch(src, /[\u2013\u2014]/, "no em or en dash in prep.js");
});

test("prep-motion.js defers to data-res-own on result hero", () => {
  const src = read("prep-motion.js");
  assert.match(src, /n\.hasAttribute\("data-res-own"\)/);
  assert.doesNotMatch(src, /[\u2013\u2014]/, "no em or en dash in prep-motion.js");
});

test("CSS enforces full-bleed hero, #071318/#0D1D23/#42CDB5 dark palette, inline stats, 44px chips, press scale, and reduced motion", () => {
  const css = read("prep.css");
  const coach = read("prep-coach.css");
  assert.match(css, /body\.dark \.pn-root:has\(\.pn-res-hero\)[\s\S]*--pn-bg:\s*#071318/);
  assert.match(css, /--pn-card:\s*#0D1D23/);
  assert.match(css, /--pn-pri:\s*#42CDB5/);
  assert.match(css, /\.pn-root \.pn-rvf \.pn-chip \{[^}]*min-height:\s*44px/);
  assert.match(css, /transform:\s*scale\(\.97\)/);
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.pn-root \.pn-res-burst,\s*\.pn-root \.pn-res-shimmer \{ display: none; \}/);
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
  const swm = /var CACHE = "([^"]+)"/.exec(sw);
  assert.ok(swm && swm[1].length > 8, "sw.js defines a bumped CACHE name");
});
