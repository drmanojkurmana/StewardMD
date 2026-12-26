/* eye-exam-core.js: letter sizes, scoring, colour dots, contrast steps and the pupil reader (window.EYE_CORE). Pure; test/eye-exam.test.mjs.
 * References sit in eye-exam.json. A 6/6 letter is 5 minutes of arc high: height = 2 x distance x tan(2.5 arcmin). */
(function (G) {
  "use strict";
  var ARC = Math.PI / 180 / 60;
  function letterMm(logmar, distMm) { return 2 * distMm * Math.tan(2.5 * ARC) * Math.pow(10, logmar); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }
  function snellen(L) { var d = 6 * Math.pow(10, L); return "6/" + (d < 10 ? r1(d) : Math.round(d)); }
  /* Lines from logMAR 1.0 to -0.1 that this screen can show: the stroke (a fifth of the height) needs 2 real pixels, the letter must fit. */
  var STROKE = 2;
  function lines(distMm, ppm, dpr, w, h) {
    var o = [], i; for (i = 10; i >= -1; i--) { var L = i / 10, mm = letterMm(L, distMm), px = mm * ppm, n = Math.min(5, Math.floor((w / px + 1) / 2)); o.push({ logmar: L, mm: mm, px: px, n: Math.max(0, n), sharp: px * dpr / 5 >= STROKE, fits: n >= 1 && px <= h }); } return o;
  }
  /* Letter by letter: every line is worth 0.1 log units, shared among the letters shown. first = the largest line shown, taken as if all larger ones were read. */
  function score(shown) { if (!shown.length) return null; var L = shown[0].logmar + 0.1; shown.forEach(function (s) { L -= 0.1 * s.right / s.n; }); return r2(L); }
  function stop(s) { return s.right <= s.n / 2 - (s.n === 1 ? 0.5 : 0); } // more than half missed ends the test
  /* Letters and shapes on a 5 by 5 grid with strokes one unit wide, as SVG paths */
  var LET = {
    C: "M5 1.5A2.5 2.5 0 1 0 5 3.5H3.92A1.5 1.5 0 1 1 3.62 1.5Z", O: "M2.5 0A2.5 2.5 0 1 0 2.5 5A2.5 2.5 0 1 0 2.5 0ZM2.5 1A1.5 1.5 0 1 1 2.5 4A1.5 1.5 0 1 1 2.5 1Z", D: "M0 0H2.5A2.5 2.5 0 0 1 2.5 5H0ZM1 1V4H2.5A1.5 1.5 0 0 0 2.5 1Z",
    H: "M0 0H1V2H4V0H5V5H4V3H1V5H0Z", K: "M0 0H1V2.1L3.6 0H5L2.2 2.3L5 5H3.6L1.5 2.95L1 3.35V5H0Z", N: "M0 0H1L4 3.5V0H5V5H4L1 1.5V5H0Z", V: "M0 0H1.1L2.5 3.7L3.9 0H5L3.05 5H1.95Z", Z: "M0 0H5V1L1.5 4H5V5H0V4L3.5 1H0Z", R: "M0 0H3.3A1.55 1.55 0 0 1 3.5 3.08L5 5H3.7L2.3 3.1H1V5H0ZM1 1V2.1H3.2A0.55 0.55 0 0 0 3.2 1Z"
  };
  var DIG = { 2: "M0 0H5V3H1V4H5V5H0V2H4V1H0Z", 3: "M0 0H5V5H0V4H4V3H1V2H4V1H0Z", 4: "M0 0H1V2H4V0H5V5H4V3H0Z", 5: "M0 0H5V1H1V2H5V5H0V4H4V3H0Z", 6: "M0 0H5V1H1V2H5V5H0ZM1 3V4H4V3Z", 7: "M0 0H5V5H4V1H0Z", 9: "M0 0H5V5H0V4H4V3H0ZM1 1V2H4V1Z" };
  var E = "M0 0H5V1H1V2H5V3H1V4H5V5H0Z", TURN = { right: 0, down: 90, left: 180, up: 270 };
  function glyph(kind, k) { return kind === "e" ? { d: E, turn: TURN[k] } : { d: (kind === "digits" ? DIG : LET)[k], turn: 0 }; }
  function set(kind) { return kind === "e" ? Object.keys(TURN) : Object.keys(kind === "digits" ? DIG : LET); }
  /* n different symbols, never the same line twice in a row */
  function pick(kind, n, rnd, last) { var a, i, j, x; do { a = set(kind).slice(); if (kind === "e") while (a.length < n) a = a.concat(set(kind)); for (i = a.length - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); x = a[i]; a[i] = a[j]; a[j] = x; } a = a.slice(0, n); } while (last && n > 1 && a.join() === last.join()); return a; }

  /* ---------- colour: dots along the confusion lines ---------- */
  var COP = { protan: [0.61, 0.51], deutan: [-4.75, 1.31], tritan: [0.26, 0.003] }, WHITE = [0.1978, 0.4683]; // u', v'
  function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function gam(v) { return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
  function rgbOf(u, v, Y) { var X = Y * 9 * u / (4 * v), Z = Y * (12 - 3 * u - 20 * v) / (4 * v), c = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z]; return c.some(function (x) { return x < -0.002 || x > 1.002; }) ? null : c.map(function (x) { return gam(Math.max(0, Math.min(1, x))); }); }
  function uvOf(c) { var r = lin(c[0]), g = lin(c[1]), b = lin(c[2]), X = 0.4124 * r + 0.3576 * g + 0.1805 * b, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = 0.0193 * r + 0.1192 * g + 0.9505 * b, s = X + 15 * Y + 3 * Z; return [4 * X / s, 9 * Y / s, Y]; }
  /* two colours either side of grey on one confusion line, a given distance apart in u'v' */
  function pair(type, gap) { var c = COP[type], dx = c[0] - WHITE[0], dy = c[1] - WHITE[1], l = Math.hypot(dx, dy), k = gap / 2 / l; return [[WHITE[0] + dx * k, WHITE[1] + dy * k], [WHITE[0] - dx * k, WHITE[1] - dy * k]]; }
  var LUM = [0.16, 0.2, 0.25, 0.3]; // random brightness, so that light and dark give no clue
  var PLATES = [{ type: "control" }, { type: "protan", gap: 0.1 }, { type: "deutan", gap: 0.1 }, { type: "tritan", gap: 0.12 }, { type: "deutan", gap: 0.06 }, { type: "protan", gap: 0.06 }, { type: "tritan", gap: 0.08 }];
  function plate(p, rnd) {
    var dots = [], tries = 0, R = 100; while (tries++ < 9000 && dots.length < 620) { var r = 2.2 + rnd() * 3.4, a = rnd() * 2 * Math.PI, q = Math.sqrt(rnd()) * (R - r), x = q * Math.cos(a), y = q * Math.sin(a), ok = true, i; for (i = 0; i < dots.length; i++) if (Math.hypot(dots[i].x - x, dots[i].y - y) < dots[i].r + r + 0.5) { ok = false; break; } if (ok) dots.push({ x: x, y: y, r: r }); }
    var uv = p.type === "control" ? [WHITE, WHITE] : pair(p.type, p.gap); return { dots: dots, color: function (inside) { var Y = p.type === "control" ? (inside ? 0.05 + rnd() * 0.03 : 0.45 + rnd() * 0.15) : LUM[Math.floor(rnd() * LUM.length)], c = rgbOf(uv[inside ? 0 : 1][0], uv[inside ? 0 : 1][1], Y); return c; } };
  }
  /* digits on the 5x5 grid as filled cells, to test whether a dot is inside */
  var CELL = { 2: "11111,00001,11111,10000,11111", 3: "11111,00001,01111,00001,11111", 4: "10001,10001,11111,00001,00001", 5: "11111,10000,11111,00001,11111", 6: "11111,10000,11111,10001,11111", 7: "11111,00001,00001,00001,00001", 9: "11111,10001,11111,00001,11111" };
  function inDigit(d, x, y, half) { var c = Math.floor((x + half * 0.8) / (half * 1.6) * 5), r = Math.floor((y + half) / (half * 2) * 5); return c >= 0 && c < 5 && r >= 0 && r < 5 && CELL[d].split(",")[r].charAt(c) === "1"; }

  /* ---------- contrast: grey letters on white, in steps the screen can really show ---------- */
  function contrastOf(g) { return 1 - lin(g); }
  function contrastSteps() { var o = [], last = -1, i; for (i = 0; i <= 16; i++) { var want = Math.pow(10, -0.15 * i), best = 0, g; for (g = 0; g < 255; g++) if (Math.abs(contrastOf(g) - want) < Math.abs(contrastOf(best) - want)) best = g; if (best === last) break; last = best; o.push({ grey: best, contrast: contrastOf(best) }); } return o; }

  /* ---------- pupil: ratio of pupil to iris width in one grey frame ---------- */
  function edges(img, w, h, cx, cy, max) { var N = 48, prof = [], r; for (r = 0; r < max; r++) { var v = []; for (var k = 0; k < N; k++) { var a = 2 * Math.PI * k / N; if (Math.abs(Math.sin(a)) > 0.72) continue; var x = Math.round(cx + r * Math.cos(a)), y = Math.round(cy + r * Math.sin(a)); if (x >= 0 && y >= 0 && x < w && y < h) v.push(img[y * w + x]); } v.sort(function (m, n) { return m - n; }); prof.push(v.length ? v[v.length >> 1] : 0); } return prof; } // lids cover the top and bottom, so only the sides are read
  function step(p, r, g) { var a = 0, b = 0, i; for (i = 1; i <= g; i++) { a += p[r - i]; b += p[r + i]; } return (b - a) / g; }
  /* the iris first (strongest dark to light edge), then the pupil inside it. A weak pupil edge gives null: a dark iris is never guessed. */
  function ring(img, w, h, c, reach, d, lo, hi, g) { var best = null, cx, cy, r; for (cy = c[1] - reach; cy <= c[1] + reach; cy += d) for (cx = c[0] - reach; cx <= c[0] + reach; cx += d) { var p = edges(img, w, h, cx, cy, hi + g + 1); for (r = Math.max(g, lo); r < hi; r++) { var e = step(p, r, g); if (!best || e > best.e) best = { e: e, r: r, p: p, x: cx, y: cy }; } } return best; }
  function pupil(img, w, h) {
    var S = Math.min(w, h), g = Math.max(2, Math.round(S / 60)), d = Math.max(2, Math.round(S / 40)), I = ring(img, w, h, [w / 2, h / 2], S * 0.12, d, Math.round(S * 0.16), Math.floor(S * 0.46), g); if (!I || I.e < 10) return null;
    var P = ring(img, w, h, [I.x, I.y], I.r * 0.15, Math.max(1, Math.round(I.r * 0.05)), Math.round(I.r * 0.12), Math.floor(I.r * 0.85), g), n = 0, sum = 0, q; for (q = P.r + g + 1; q < Math.min(I.r - g - 1, P.p.length - 1); q++) { sum += Math.abs(P.p[q + 1] - P.p[q]); n++; }
    if (P.e < Math.max(6, n ? sum / n * 3 : 0)) return null; return { ratio: P.r / I.r, edge: P.e };
  }
  /* 5 s of frames [{t ms, ratio or null}], light on at on ms */
  function response(fr, on) {
    var ok = fr.filter(function (x) { return x.ratio != null; }), miss = fr.length ? 1 - ok.length / fr.length : 1, before = ok.filter(function (x) { return x.t < on; }).map(function (x) { return x.ratio; }).sort(function (a, b) { return a - b; }), after = ok.filter(function (x) { return x.t >= on; }); if (before.length < 5 || after.length < 15 || miss > 0.35) return null;
    var base = before[before.length >> 1], low = null, i; for (i = 2; i < after.length - 2; i++) { var m = (after[i - 2].ratio + after[i - 1].ratio + after[i].ratio + after[i + 1].ratio + after[i + 2].ratio) / 5; if (!low || m < low.v) low = { v: m, t: after[i].t - on }; }
    return { base: r2(base), min: r2(low.v), change: Math.round((1 - low.v / base) * 100), ms: Math.round(low.t / 10) * 10, read: Math.round((1 - miss) * 100) };
  }
  var API = { letterMm: letterMm, snellen: snellen, lines: lines, score: score, stop: stop, glyph: glyph, set: set, pick: pick, COP: COP, WHITE: WHITE, pair: pair, rgbOf: rgbOf, uvOf: uvOf, PLATES: PLATES, plate: plate, inDigit: inDigit, contrastSteps: contrastSteps, pupil: pupil, response: response };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.EYE_CORE = API;
})(typeof window !== "undefined" ? window : this);
