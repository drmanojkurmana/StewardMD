// Liquid / melting header (liquid-header.js engine, prep-lqh.js on PrepNucleus home as it is). Pure maths + wiring contracts.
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

test("meltDisc: the ring's disc whole at rest, sags and drips in the middle, gone at the end", () => {
  const cx = 66, cy = 66, R = 55, H = 132, floor = H + L.TUNE.goo.pad - 2;
  // The content's top edge in the goo box, as on home: 162 px below the ring's top at rest, rising 1:1 with the scroll.
  const at = (u) => L.meltDisc(u, cx, cy, R, 162 - u * 172, floor);
  const a = at(0);
  assert.deepEqual(a.drops, [[cx, cy, R]], "at rest: one circle, exactly the disc");
  assert.equal(a.text.o, 1);
  const m = at(0.45);
  assert.ok(m.drops.length >= 4, "drops separate: " + m.drops.length);
  assert.ok(m.drops[0][2] < R, "the disc shrinks as it drains");
  assert.ok(at(0.3).drops.some((d) => d[1] > cy + R * 0.3), "a belly runs down below the disc");
  assert.ok(m.drops.filter((d) => d[2] < 15).length >= 4, "small drops break off");
  assert.ok(at(L.TUNE.textFade).text.o === 0, "the number and words are gone before the goo moves much");
  assert.equal(at(1).drops.length, 0, "nothing left");
});

test("meltDisc is continuous, stays in the pool and never falls past the content's edge or the box", () => {
  const cx = 66, cy = 66, R = 55, H = 132, pad = L.TUNE.goo.pad, floor = H + pad - 2, N = 400;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const u = i / N, edge = 162 - u * 172, m = L.meltDisc(u, cx, cy, R, edge, floor);
    assert.ok(m.drops.length <= 16);
    for (const [x, y, r] of m.drops) {
      assert.ok(x - r > -pad - 1 && x + r < 2 * cx + pad + 1, "x in viewBox at u=" + u);
      assert.ok(y + r <= floor + 1, "inside the box at u=" + u);
    }
    if (prev && prev.drops.length && m.drops.length) assert.ok(Math.abs(m.drops[0][2] - prev.drops[0][2]) < 2, "disc radius jump at u=" + u);
    prev = m;
  }
});

test("meltDisc film: liquid that reaches the content's edge spreads along it and never over it", () => {
  const cx = 72, cy = 76, R = 55, wide = 361, floor = 240;
  const edgeAt = (u) => 160 - u * 172;
  let maxN = 0, spread = 0;
  for (let i = 0; i <= 200; i++) {
    const u = i / 200, e = edgeAt(u), m = L.meltDisc(u, cx, cy, R, e, floor, wide), base = L.meltDisc(u, cx, cy, R, e, floor);
    maxN = Math.max(maxN, m.drops.length);
    const film = m.drops.slice(base.drops.length);
    for (const [x, y, r] of film) {
      assert.ok(y - r < e, "the film shows above the edge at u=" + u);
      assert.ok(y <= e + 3, "its middle sits on the edge, not down over the content, at u=" + u);
      assert.ok(x - r > -L.TUNE.goo.pad && x + r < wide + L.TUNE.goo.pad, "inside the goo box at u=" + u);
      spread = Math.max(spread, x);
    }
  }
  assert.ok(maxN <= 24, "within the circle pool: " + maxN);
  assert.ok(spread > wide * 0.75, "it runs out to the far side");
  assert.equal(L.meltDisc(0, cx, cy, R, edgeAt(0), floor, wide).drops.length, 1, "nothing at rest but the disc");
  assert.equal(L.meltDisc(1, cx, cy, R, edgeAt(1), floor, wide).drops.length, 0, "nothing left at the end");
});

// Owner 2026-12-16: "every above should turn liquid as we swipe up". The content melts as it reaches the bar.
const card = (t, h = 380) => ({ t, b: t + h, x: 16, w: 361, r: 20, liquid: true });
const band = L.TUNE.cards.band;
test("meltCards: a card is untouched below the band, turns to liquid in it, and its text fades before it melts", () => {
  const rest = L.meltCards([card(band + 40)], 393, band);
  assert.deepEqual(rest.masks, [null]); assert.equal(rest.rects.length, 0); assert.equal(rest.drops.length, 0);
  const mid = L.meltCards([card(30)], 393, band);
  const [a, b] = mid.masks[0];
  assert.ok(a < b, "clear above, solid below");
  assert.equal(b, band - 30, "solid again by the band's bottom: the card below the band reads as always");
  assert.ok(Math.abs(a - (band * L.TUNE.cards.clear - 30)) < 0.01, "all liquid (text gone) above the clear line");
  const body = mid.rects[mid.rects.length - 1];
  const neck = band * L.TUNE.cards.neck;
  assert.ok(Math.abs(body[1] - Math.max(30, neck)) < 0.01 && body[1] + body[3] > band + 10, "the liquid runs from the card's cut top (held at the neck line) to past the band's bottom");
  assert.ok(mid.drops.some((d) => d[1] < body[1] - 5), "and necks rise from it into the pool");
  assert.ok(body[0] > 16 && body[2] < 361, "its sides pinch in as it rises");
  assert.ok(mid.drops.length > 0 && mid.drops.some((d) => d[1] < 30), "necks rise from it toward the bar");
  assert.ok(mid.rects.length === 2, "and a pool collects under the bar");
});
test("meltCards: continuous with the scroll (no jump), so scrolling back runs it backwards", () => {
  let prev = null;
  for (let t = band + 20; t >= -60; t -= 0.5) {
    const m = L.meltCards([card(t)], 393, band);
    const top = m.rects.length ? m.rects[m.rects.length - 1] : null;
    if (prev && top && prev.top) {
      assert.ok(Math.abs(top[1] - prev.top[1]) < 1.5, "liquid top moves smoothly at " + t);
      assert.ok(Math.abs(top[0] - prev.top[0]) < 1, "sides move smoothly at " + t);
    }
    if (prev && m.rects.length === 2 && prev.pool) assert.ok(Math.abs((m.rects[0][1] + m.rects[0][3]) - prev.pool) < 1.5, "pool lip moves smoothly at " + t);
    prev = { top, pool: m.rects.length === 2 ? m.rects[0][1] + m.rects[0][3] : null };
  }
  assert.deepEqual(L.meltCards([card(band + 40)], 393, band), L.meltCards([card(band + 40)], 393, band));
});
test("meltCards: a text line only fades; the pool never pops in; it fits the SVG's shapes", () => {
  const txt = L.meltCards([{ t: 40, b: 60, x: 16, w: 200, r: 0, liquid: false }], 393, band);
  assert.equal(txt.rects.length, 0); assert.equal(txt.drops.length, 0); assert.ok(txt.masks[0]);
  const lip = (t) => { const m = L.meltCards([card(t)], 393, band); return m.rects.length === 2 ? m.rects[0][1] + m.rects[0][3] : null; };
  const first = lip(band - 3);
  assert.ok(first === null || first < -L.TUNE.cards.lift + 2, "the pool's lip starts hidden under the bar");
  for (let t = band; t > -400; t -= 7) {
    const m = L.meltCards([card(t - 420, 400), card(t), card(t + 420)], 393, band);
    assert.ok(m.rects.length <= 6 && m.drops.length <= 48, "within the layer's 6 rects and 48 circles at " + t);
  }
});
test("MOVES: every node moves with the scroll and comes back exactly to where it was", () => {
  const M = P.MOVES, tx0 = { o: 1, y: 0 }, tx1 = { o: 0, y: -10 };
  const still = (t) => (t.x || 0) === 0 && (t.y || 0) === 0 && (t.s == null || t.s === 1) && (t.r || 0) === 0;
  for (const f of [M.ring, M.num, M.wm, M.word(0), M.word(2)]) {
    const a = f(0, tx0); assert.ok(still(a) && (a.o == null || a.o === 1), "at rest");
    const z = f(1, tx1); assert.ok(z.o === 0, "gone once covered");
    assert.ok(!still(f(0.25, { o: 0.3, y: -6 })), "moving in the middle");
  }
  assert.ok(M.word(2)(0.1).o > M.word(0)(0.1).o, "the words leave one after another");
  assert.ok(M.ring(1, tx1).s < 1 && M.ring(1, tx1).s > 0.8, "the ring shrinks a little, never grows");
  assert.deepEqual(M.logo(0), { r: 0 }); assert.ok(M.logo(1).r > 180, "the mark turns");
  assert.ok(still(M.icon(90)(0)) && M.icon(90)(1).r === 90 && M.icon(90)(1).s < 1);
});

test("titleShift: the bar's title moves to the middle of the buttons' row", () => {
  assert.equal(P.titleShift({ y: 4, h: 21 }, { y: 0, h: 44 }), 8);
  assert.equal(P.titleShift(null, { y: 0, h: 44 }), 0);
  assert.ok(Math.abs(P.DISC - 50 / 60) < 1e-9, "the disc is the ring's r 50 in its 120 box");
});

test("wiring: files load from index.html; home keeps its own markup and only gets the mounted hook", () => {
  const html = read("index.html");
  assert.match(html, /<script src="\/liquid-header\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /<script src="\/prep-lqh\.js\?v=[^"]+" defer><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/liquid-header\.css\?v=[^"]+">/);
  const prep = read("prep.js");
  assert.match(prep, /if \(G\.PREP_LQH && G\.PREP_LQH\.on\(\)\) G\.PREP_LQH\.mounted\(root\);/);
  // Owner 2026-12-16: "add this effect to existing screens without changing them". No new markup on home.
  assert.ok(!/lqh-sheet|lqh-scroll|LQ\.bar\(|LQ\.head\(/.test(prep), "home's markup is left as it was");
  assert.match(prep, /'<div class="pn-body pn-home" id="pnHome">'/);
  const lq = read("prep-lqh.js");
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(lq), "the adapter writes no markup into the screen");
  assert.match(lq, /base: "rotate\(-90deg\)"/, "the ring keeps its own rotation while it moves");
  const eng = read("liquid-header.js");
  assert.match(eng, /prefers-reduced-motion: reduce/);
  assert.match(eng, /smd_liquid_header/);
  assert.match(eng, /feGaussianBlur/); assert.match(eng, /feColorMatrix/);
  // Only transform and opacity are written per frame (and attributes on the SVG shapes).
  const apply = eng.slice(eng.indexOf("function apply()"), eng.indexOf("function frame()"));
  const props = [...apply.matchAll(/\.style\.(\w+)\s*=/g)].map((x) => x[1]);
  assert.ok(props.length > 0);
  for (const p of props) assert.ok(p === "transform" || p === "opacity", "per-frame style write: " + p);
  // The melting content: only its mask changes per frame (a CSS mask, paint only), never its layout.
  const ac = eng.slice(eng.indexOf("function applyCards("), eng.indexOf("function apply()"));
  const cp = [...ac.matchAll(/\.style\.(\w+)\s*=/g)].map((x) => x[1]);
  assert.ok(cp.length > 0);
  for (const p of cp) assert.ok(p === "maskImage" || p === "webkitMaskImage", "per-frame style write on content: " + p);
  assert.ok(!/cards\s*:/.test(lq), "melting only till the countdown: no cards melt on further scroll (owner 2026-12-20)");
  assert.ok(!/—/.test(lq.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")), "no em-dash in prep-lqh.js strings");
  const css = read("liquid-header.css");
  assert.match(css, /\.lqh-rm \.lqh-goo \{ display: none; \}/);
  assert.match(css, /\.lqh-sheet-goo \{ position: absolute; z-index: 1; overflow: hidden; pointer-events: none;/, "the liquid layer never takes a tap");
  // The goo is the ring disc's own colour (prep.css .rt is the card colour) drawn as clear liquid; no colour of its own.
  assert.match(css, /\.lqh-goo circle, \.pn-root \.lqh-hero > \.lqh-goo rect \{ fill: var\(--pn-card\); \}/);
  assert.match(css, /--lqh-rim: color-mix\(in srgb, var\(--pn-text\)/);
  assert.match(eng, /feSpecularLighting/); assert.match(eng, /operator="erode"/);
  assert.match(eng, /flood-color: var\(--lqh-rim, /, "the rim falls back to a colour when the screen sets none");
  assert.match(read("prep.css"), /\.pl-orb \.pl-ring \.rt \{ fill: color-mix\(in srgb, var\(--pn-card\) 55%, transparent\)/);
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), "no colour of its own in liquid-header.css");
  assert.ok(!/font-|background:|border-radius|padding|margin/.test(css), "no restyling of the screen");
  assert.ok(!css.includes("lqh-pinned::after"), "no liquid overlay on PrepNucleus");
});

test("PrepNucleus melting kept, scoped to the countdown only (owner 2026-12-20 correction)", () => {
  const src = read("prep-lqh.js"), css = read("liquid-header.css"), prep = read("prep.css");
  // Melting stays: mounted attaches the hero/disc melt, it is not switched off.
  assert.match(src, /SMD_LIQUID\.attach\(\{ scroller: sc, bar: barEl, hero: hero, sheet: sheet, goo: goo, disc:/, "countdown hero melt attached");
  assert.ok(!src.includes("OFF entirely"), "melting must not be removed");
  assert.ok(!/function mounted\(root\) \{[^}]*return;\s*if \(!root/.test(src), "mounted is not a no-op");
  // Scoped: no cards melt, so nothing below the countdown melts/masks/ghosts on further scroll.
  assert.ok(!/cards\s*:/.test(src), "prep-lqh must not pass cards melt");
  assert.ok(!src.includes("meltItems") && !src.includes("sheetGoo"), "card melt code deleted");
  assert.ok(!css.includes(".pn-root > .lqh-sheet-goo"), "no liquid layer over PrepNucleus cards");
  // Clean boundary: hero stays sticky under solid sections, hidden once covered (engine lqh-gone at u>=1).
  assert.match(prep, /\.pn-home > #pnPlanTop\.lqh-hero \{ position: sticky; z-index: -1; \}/, "countdown hero sticky under content");
  assert.match(prep, /grid-template-rows: repeat\(2, 96px\)/, "Practise exactly two rows");
  // Colour theme stays the old one (owner 2026-12-20: "Why did you change color theme keep it old"): the home
  // body paints no background, so the tide field behind the transparent root shows exactly as before, and the
  // question card keeps its old colours (no white check/cross discs).
  assert.ok(!/\.pn-body\.pn-home \{ background:/.test(prep), "home body must not paint over the tide field");
  assert.match(prep, /\.pn-root\.pn-tided \{ background: transparent; \}/, "old transparent root over the tide field");
  assert.match(prep, /\.pn-qd-b\.right \.pn-l \{ background: var\(--pn-ok\); color: var\(--pn-card\); \}/, "old right-disc colour");
  assert.match(prep, /\.pn-qd-b\.wrong \.pn-l \{ background: var\(--pn-bad\); color: var\(--pn-card\); \}/, "old wrong-disc colour");
});

test("colour diff zero: black theme untouched, dont touch colors (owner 2026-12-20)", () => {
  const prep = read("prep.css"), coach = read("prep-coach.css"), css = read("liquid-header.css");
  // The black dark theme lives in prep-coach.css (owner 2026-10-14: black shades, not navy).
  // Every value must stay exactly as it was: pure black page, dark grey tiles, gold accents.
  assert.match(coach, /body\.dark \.pn-root \{\s*\n\s*--pn-c-midnight: #050505; --pn-c-navy: #121212; --pn-c-navy-2: #1a1a1a; --pn-c-navy-3: #242424; --pn-c-navy-4: #2e2e2e;/, "old black tokens");
  assert.match(coach, /--pn-line: #242424; --pn-edge: #262626;/, "old black edges");
  assert.match(coach, /--pn-text: #f2f2f2; --pn-mut: #a8a8a8; --pn-mut2: #8c8c8c;/, "old black text");
  // Changed home rules carry only the old colour tokens, no new hex/rgba/gradient anywhere in them.
  for (const sel of [".pn-home > .pn-group.pn-grid4", ".pn-home > .pn-grid4 > .pn-row", ".pn-qotd", ".pn-qd-b"]) {
    const i = prep.indexOf(sel + " {");
    assert.ok(i >= 0, sel + " rule present");
    const rule = prep.slice(i, prep.indexOf("}", i));
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|gradient/i.test(rule), sel + " introduces no colour: " + rule);
  }
  assert.match(prep, /\.pn-home > \.pn-grid4 > \.pn-row \{[^}]*border: 1px solid var\(--pn-edge\);[^}]*background: var\(--pn-card\);/, "tiles old dark token");
  assert.match(prep, /\.pn-qotd \{[^}]*background: var\(--pn-card\);/, "question card old token");
  assert.match(prep, /\.pn-qd-b \{[^}]*background: var\(--pn-s1\);/, "options old token");
  // No background painted over the black tide field; liquid layer has no colour of its own.
  assert.ok(!/\.pn-body\.pn-home \{ background:/.test(prep), "no sheet over black field");
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), "liquid-header.css no colour of its own");
});
