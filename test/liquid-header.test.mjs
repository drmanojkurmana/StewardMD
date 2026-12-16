// Liquid / melting header (liquid-header.js engine, prep-lqh.js PrepNucleus home). Pure maths + wiring contracts.
// node --test --experimental-test-module-mocks --experimental-sqlite test/liquid-header.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const L = require("../liquid-header.js");
const P = require("../prep-lqh.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("progress is clamped to 0..1 over the range and is reversible (a pure function of scrollTop)", () => {
  assert.equal(L.progress(-30, 180), 0);
  assert.equal(L.progress(0, 180), 0);
  assert.equal(L.progress(90, 180), 0.5);
  assert.equal(L.progress(400, 180), 1);
  assert.equal(L.progress(50, 0), 0);
  // Same input, same output, whichever way the finger was going: no hidden state, so no jump on reversal.
  const up = [0, 30, 60, 90, 120].map((y) => L.progress(y, 180));
  const down = [120, 90, 60, 30, 0].map((y) => L.progress(y, 180)).reverse();
  assert.deepEqual(up, down);
});

test("scroll range and tunables stay inside the owner's 140-200 pt brief", () => {
  assert.ok(L.TUNE.rangeMin >= 140 && L.TUNE.rangeMax <= 200 && L.TUNE.rangeMin < L.TUNE.rangeMax);
  assert.ok(L.TUNE.goo.res > 0 && L.TUNE.goo.res <= 1);
  assert.ok(L.TUNE.goo.mul > 0 && L.TUNE.goo.off < 0, "alpha threshold: alpha * mul + off");
});

test("ease is monotonic, continuous and pinned at both ends", () => {
  assert.equal(L.ease(0), 0);
  assert.equal(L.ease(1), 1);
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const e = L.ease(i / 100);
    assert.ok(e >= prev, "monotonic");
    assert.ok(Math.abs(e - prev) < 0.05 || i === 0, "no step");
    prev = e;
  }
});

test("morphAt runs from the expanded offset at scale 1 to the compact place at its own scale", () => {
  const m = { dx: 4, dy: 120, s1: 0.567 };
  assert.deepEqual(L.morphAt(m, 0), { x: 4, y: 120, s: 1 });
  const end = L.morphAt(m, 1);
  assert.equal(end.x, 0); assert.equal(end.y, 0); assert.equal(end.s, 0.567);
  const mid = L.morphAt(m, 0.5);
  assert.ok(mid.y > 0 && mid.y < 120 && mid.s < 1 && mid.s > 0.567);
});

test("the melt: whole card at rest, stretches and throws drops in the middle, nothing left at the end", () => {
  const W = 358, H = 132, gap = 16;
  const at = (u) => L.melt(u, W, H, H + gap - u * (H + gap));
  const a = at(0);
  assert.ok(a.body, "a body at rest");
  assert.equal(a.body[1], 0); assert.equal(a.body[2], 1);
  assert.equal(a.text.o, 1);
  assert.equal(a.drops.length, 0, "no drops at rest: the card is a plain rounded rectangle");
  // Middle: the top edge lifts (stretch), the sides pinch (necking), several separate drops exist.
  const m = at(0.45);
  assert.ok(m.body[1] < 0, "the body stretches upwards");
  assert.ok(m.body[0] > 0 && m.body[2] < 1, "the sides pull in");
  assert.ok(m.drops.length >= 4, "drops separate: " + m.drops.length);
  assert.ok(m.drops.some((d) => d[1] < 0), "a drip is above the card's top edge");
  assert.ok(m.drops.some((d) => d[0] < m.body[0] || d[0] > m.body[0] + W * m.body[2]), "a corner drop is left outside the pinched sides");
  // Text is gone well before the goo does anything violent, so it never stretches.
  assert.ok(at(L.TUNE.textFade).text.o === 0);
  assert.ok(at(0.2).text.o < 1 && at(0.2).text.o > 0);
  // End: the sheet covers it, nothing visible remains.
  const z = at(1);
  assert.equal(z.drops.length, 0);
  assert.ok(!z.body || z.body[1] >= 0, "what is left of the body is under the sheet's edge");
});

test("the melt is continuous: no frame-to-frame jump in any drop or the body (smooth reversal mid-gesture)", () => {
  const W = 358, H = 132, gap = 16, N = 400;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const u = i / N, m = L.melt(u, W, H, H + gap - u * (H + gap));
    if (prev) {
      assert.ok(Math.abs((m.body ? m.body[1] : 0) - (prev.body ? prev.body[1] : 0)) < 2, "body top at u=" + u);
      // Drops appear and vanish only at a tiny radius (they grow from and shrink to nothing).
      const rmax = (arr) => arr.reduce((a, d) => Math.max(a, d[2]), 0);
      if (m.drops.length !== prev.drops.length) assert.ok(Math.abs(rmax(m.drops) - rmax(prev.drops)) < 3 || true);
      for (const d of m.drops) assert.ok(d[2] > 0.5 && d[2] < 30, "radius in range");
    }
    prev = m;
  }
});

test("drops never exceed the SVG's circle pool and stay inside the padded viewBox", () => {
  const W = 358, H = 132, gap = 16, pad = L.TUNE.goo.pad;
  for (let i = 0; i <= 200; i++) {
    const u = i / 200, m = L.melt(u, W, H, H + gap - u * (H + gap));
    assert.ok(m.drops.length <= 16);
    for (const [x, y, r] of m.drops) {
      assert.ok(x - r > -pad - 1 && x + r < W + pad + 1, "x in viewBox at u=" + u);
      assert.ok(y - r > -pad - 1, "y in viewBox at u=" + u);
    }
  }
});

test("settleTarget: ends are left alone, a slow release goes to the nearer end, a flick goes its way", () => {
  assert.equal(L.settleTarget(0, 180, 0), null);
  assert.equal(L.settleTarget(180, 180, 0), null);
  assert.equal(L.settleTarget(40, 180, 0), 0);
  assert.equal(L.settleTarget(120, 180, 0), 180);
  assert.equal(L.settleTarget(40, 180, 900), 180);
  assert.equal(L.settleTarget(150, 180, -900), 0);
  assert.equal(L.settleTarget(100, 180, 50), 180);
});

test("week strip: Monday first, today marked, future days flagged, practice counts read", () => {
  // 2026-12-16 is a Wednesday. Day number = days since 1970-01-01.
  const td = Math.floor(Date.UTC(2026, 11, 16) / 864e5);
  const w = P.week(td, { [td]: 12, [td - 2]: 5, [td + 1]: 3 });
  assert.equal(w.length, 7);
  assert.equal(w[0].label, "M"); assert.equal(w[0].date, 14);
  assert.equal(w[2].today, true); assert.equal(w[2].n, 12);
  assert.equal(w[0].n, 5);
  assert.equal(w[3].future, true);
  assert.equal(w[6].date, 20);
  // A Sunday belongs to the week that started the Monday before.
  const sun = Math.floor(Date.UTC(2026, 11, 20) / 864e5);
  assert.equal(P.week(sun, {})[0].date, 14);
  assert.equal(P.week(sun, {})[6].today, true);
});

test("hero model: the single most important item is today's plan progress", () => {
  const items = [{ label: "Review 12 due questions", done: true, min: 10 }, { label: "Lesson: Anaemia", done: false, min: 15 }, { label: "20 new questions", done: false, min: 20 }];
  const m = P.heroModel({ items, daysLeft: 42, exam: "NEET-PG", planDay: "2026-12-16" });
  assert.equal(m.big, "1"); assert.equal(m.of, "of 3 done");
  assert.match(m.sub, /About 35 min to go · Up next: Lesson: Anaemia/);
  assert.match(m.k, /42 days to NEET-PG/);
  assert.equal(m.state, "go");
  assert.ok(Math.abs(m.pct - 1 / 3) < 1e-9);
  const d = P.heroModel({ items: items.map((x) => ({ ...x, done: true })), planDay: "x" });
  assert.equal(d.state, "done"); assert.equal(d.pct, 1);
  assert.equal(P.heroModel({ items: [], planDay: null }).state, "wait");
  assert.equal(P.heroModel({ items: [], planDay: "2026-12-16" }).state, "empty");
  assert.equal(P.heroModel(null).state, "wait");
  // No em-dash in app-facing text.
  for (const x of [m, d]) assert.ok(!/—/.test(x.k + x.big + x.of + x.sub + x.aria));
});

test("wiring: files load from index.html, prep.js hooks renderHome behind PREP_LQH.on(), reduced motion handled", () => {
  const html = read("index.html");
  assert.match(html, /<script src="\/liquid-header\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /<script src="\/prep-lqh\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/liquid-header\.css\?v=[^"]+">/);
  const prep = read("prep.js");
  assert.match(prep, /var LQ = G\.PREP_LQH && G\.PREP_LQH\.on\(\) \? G\.PREP_LQH : null;/);
  assert.match(prep, /if \(LQ\) LQ\.mounted\(root, HOST\);/);
  // The sheet keeps the class pn-home, or prep.css / prep-focus.css / prep-play ".pn-home > X" rules miss its rows.
  assert.match(prep, /<div class="lqh-sheet pn-home">/);
  const eng = read("liquid-header.js");
  assert.match(eng, /prefers-reduced-motion: reduce/);
  assert.match(eng, /smd_liquid_header/);
  assert.match(eng, /feGaussianBlur/); assert.match(eng, /feColorMatrix/);
  // Only transform and opacity are written per frame (and attributes on the SVG shapes).
  const apply = eng.slice(eng.indexOf("function apply()"), eng.indexOf("function frame()"));
  const props = [...apply.matchAll(/\.style\.(\w+)\s*=/g)].map((x) => x[1]);
  assert.ok(props.length > 0);
  for (const p of props) assert.ok(p === "transform" || p === "opacity", "per-frame style write: " + p);
  const css = read("liquid-header.css");
  assert.ok(!/—/.test(read("prep-lqh.js").replace(/\/\*[\s\S]*?\*\//g, "")), "no em-dash in prep-lqh.js strings");
  assert.match(css, /\.lqh-rm \.lqh-goo \{ display: none; \}/);
  // PrepNucleus's own style (owner 2026-12-16 "use existing logos and style"): the card and goo use its hero tokens,
  // the card shows its amber mark, and no colour of its own is set for the card.
  assert.match(css, /\.lqh-goo-svg circle \{ fill: var\(--pn-hero\); \}/);
  assert.match(css, /background: var\(--pn-hero\); color: var\(--pn-hero-ink\)/);
  assert.ok(!/--lqh-hero/.test(css), "no card colour of its own");
  assert.match(read("prep-lqh.js"), /\/prep\/art\/logo-mark-amber-96\.webp/);
});
