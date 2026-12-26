/* ink-core.js: numbers from recorded strokes (window.INK_CORE). Pure, tested in Node (test/ink-core.test.mjs). A stroke is a list of
 * [x, y, ms, pressure, tilt]. Lengths are in the units of x and y: the caller turns them into mm when the screen has been measured. */
(function (G) {
  "use strict";
  function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function total(L) { var l = L[L.length - 1]; return l && l.length ? l[l.length - 1][2] : 0; }
  /* the strokes as they stood t ms after the first touch */
  function at(L, t) { return L.map(function (l) { return l.filter(function (p) { return p[2] <= t; }); }).filter(function (l) { return l.length; }); }
  var STILL = 1000; // ms without movement that counts as a pause (a display choice, not a norm)
  /* movement: length, time drawing, lifts, pauses (pen up or resting) and size */
  function facts(L, still) {
    still = still || STILL; var len = 0, down = 0, up = [], rest = [], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    L.forEach(function (l, k) {
      if (k && L[k - 1].length) up.push([L[k - 1][L[k - 1].length - 1][2], l[0][2]]);
      var a = l[0]; l.forEach(function (p, i) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); if (i) { len += dist(p, l[i - 1]); if (dist(p, a) > 3) { if (p[2] - a[2] >= still) rest.push([a[2], p[2]]); a = p; } } });
      if (l.length) down += l[l.length - 1][2] - l[0][2];
    });
    var gaps = up.concat(rest).filter(function (g) { return g[1] - g[0] >= still; }).sort(function (a, b) { return a[0] - b[0]; });
    return { strokes: L.length, lifts: Math.max(0, L.length - 1), length: len, ms: total(L), downMs: down, speed: down ? len / (down / 1000) : null, pauses: gaps, longest: gaps.reduce(function (m, g) { return Math.max(m, g[1] - g[0]); }, 0), w: L.length ? x1 - x0 : 0, h: L.length ? y1 - y0 : 0 };
  }
  /* even steps in time from one stroke, by straight lines between points */
  function even(l, hz) { var o = [], j = 0, t, step = 1000 / hz; if (l.length < 2) return o; for (t = l[0][2]; t <= l[l.length - 1][2]; t += step) { while (j < l.length - 2 && l[j + 1][2] < t) j++; var a = l[j], b = l[j + 1], f = b[2] > a[2] ? Math.max(0, Math.min(1, (t - a[2]) / (b[2] - a[2]))) : 0; o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, t]); } return o; }
  function longest(L) { return L.reduce(function (m, l) { return !m || total([l]) - l[0][2] > total([m]) - m[0][2] ? l : m; }, null); }
  var HZ = 100, LO = 3, HI = 12;
  /* strongest wobble between 3 and 12 a second in an evenly stepped signal, with the slow movement taken out */
  function rhythm(s, hz) {
    var n = s.length, half = Math.round(hz * 0.2), i, f, best = [0, 0], all = [], d = []; if (n < hz * 2.5) return null;
    for (i = half; i < n - half; i++) { var m = 0; for (var k = -half; k <= half; k++) m += s[i + k]; d.push(s[i] - m / (2 * half + 1)); } n = d.length;
    var rms = Math.sqrt(mean(d.map(function (v) { return v * v; })));
    var w = d.map(function (v, k) { return v * (0.5 - 0.5 * Math.cos(2 * Math.PI * k / (n - 1))); });
    for (f = LO; f <= HI + 1e-6; f += 0.1) { var re = 0, im = 0; for (i = 0; i < n; i++) { var a = 2 * Math.PI * f * i / hz; re += w[i] * Math.cos(a); im -= w[i] * Math.sin(a); } var p = re * re + im * im; all.push(p); if (p > best[1]) best = [f, p]; }
    var near = 0, sum = 0; all.forEach(function (p, j) { sum += p; if (Math.abs(LO + j * 0.1 - best[0]) <= 0.6) near += p; });
    return { hz: Math.round(best[0] * 10) / 10, share: sum ? near / sum : 0, rms: rms };
  }
  /* spiral: turn by turn, the distance from the centre against a steadily opening spiral */
  function spiral(L, c) {
    var l = longest(L); if (!l || l.length < 20) return null; var p = even(l, HZ), th = [], r = [], last = null, turn = 0;
    p.forEach(function (q) { var a = Math.atan2(q[1] - c[1], q[0] - c[0]); if (last != null) { var d = a - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turn += d; } last = a; th.push(turn); r.push(Math.hypot(q[0] - c[0], q[1] - c[1])); });
    var mt = mean(th), mr = mean(r), sxy = 0, sxx = 0; th.forEach(function (t, i) { sxy += (t - mt) * (r[i] - mr); sxx += (t - mt) * (t - mt); }); var b = sxx ? sxy / sxx : 0, off = r.map(function (v, i) { return v - (mr + b * (th[i] - mt)); });
    var w = rhythm(r, HZ), out = { turns: Math.abs(th[th.length - 1] - th[0]) / (2 * Math.PI), gap: Math.abs(b) * 2 * Math.PI, unevenness: Math.sqrt(mean(off.map(function (v) { return v * v; }))), wobble: null };
    if (w) out.wobble = { hz: w.hz, size: w.rms, clear: w.share > 0.45 && w.rms > 0.8 }; return out;
  }
  function toPath(p, path) { var m = 1e9, i; for (i = 1; i < path.length; i++) { var a = path[i - 1], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q)) : 0; m = Math.min(m, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)); } return m; }
  /* tracing: how far the line is from the pattern, and how much of the pattern was covered */
  function trace(L, path, near) {
    var pts = [].concat.apply([], L.map(function (l) { return even(l, 50); })), d = pts.map(function (p) { return toPath(p, path); }); if (!d.length) return null;
    var seen = 0, steps = 0, i, k; for (i = 1; i < path.length; i++) { var a = path[i - 1], b = path[i], n = Math.max(1, Math.round(dist(a, b) / 8)); for (k = 0; k < n; k++) { var q = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; steps++; if (pts.some(function (p) { return dist(p, q) <= near; })) seen++; } }
    return { mean: mean(d), max: Math.max.apply(null, d), covered: Math.round(seen / steps * 100) };
  }
  /* loops written along a line: the height of each loop, and the last third against the first */
  function loops(L) {
    var h = []; L.forEach(function (l) { var p = even(l, 50), dir = 0, ext = p.length ? p[0][1] : 0, prev = null; p.forEach(function (q) { if (dir >= 0 && q[1] > ext) { ext = q[1]; dir = 1; } else if (dir <= 0 && q[1] < ext) { ext = q[1]; dir = -1; } else if (Math.abs(q[1] - ext) > 6) { if (prev != null) h.push(Math.abs(ext - prev)); prev = ext; ext = q[1]; dir = dir > 0 ? -1 : 1; } }); if (prev != null && Math.abs(ext - prev) > 6) h.push(Math.abs(ext - prev)); });
    return shrink(h);
  }
  function shrink(h) { if (h.length < 6) return { n: h.length, first: null, last: null, change: null }; var k = Math.floor(h.length / 3), a = mean(h.slice(0, k)), b = mean(h.slice(-k)); return { n: h.length, first: a, last: b, change: Math.round((b / a - 1) * 100) }; }
  /* a written line: the height of the writing in its first and last third, by position */
  function writing(L) { var p = [].concat.apply([], L); if (p.length < 20) return null; var xs = p.map(function (q) { return q[0]; }), a = Math.min.apply(null, xs), w = Math.max.apply(null, xs) - a; function ht(f, t) { var y = p.filter(function (q) { return q[0] >= a + w * f && q[0] <= a + w * t; }).map(function (q) { return q[1]; }).sort(function (m, n) { return m - n; }); return y.length < 5 ? null : y[Math.floor(y.length * 0.95)] - y[Math.floor(y.length * 0.05)]; } var i = ht(0, 1 / 3), j = ht(2 / 3, 1); return { width: w, first: i, last: j, change: i && j ? Math.round((j / i - 1) * 100) : null }; }
  function pressure(L) { var v = [].concat.apply([], L).map(function (p) { return p[3]; }).filter(function (x) { return x > 0; }); if (v.length < 20) return null; var m = mean(v), sd = Math.sqrt(mean(v.map(function (x) { return (x - m) * (x - m); }))), n = 24, bins = [], i; for (i = 0; i < n; i++) bins.push(mean(v.slice(Math.floor(i * v.length / n), Math.floor((i + 1) * v.length / n) || 1))); return { mean: m, cv: Math.round(sd / m * 100), max: Math.max.apply(null, v), curve: bins }; }
  /* signed error of a mark on a line: minus is left of the middle, plus is right, as a percent of half the line */
  function bisect(x1, x2, mark) { var mid = (x1 + x2) / 2, half = Math.abs(x2 - x1) / 2; return { off: mark - mid, pct: Math.round((mark - mid) / half * 1000) / 10 }; }
  /* cancellation: which targets were missed, by side of the page */
  function cancel(items, hit, mid) { var r = { left: [0, 0], right: [0, 0], wrong: 0, missed: [] }; items.forEach(function (q, i) { var side = q.x < mid ? "left" : "right"; if (q.target) { r[side][1]++; if (hit[i]) r[side][0]++; else r.missed.push(i); } else if (hit[i]) r.wrong++; }); return r; }
  /* speed peaks for each second of drawing: more peaks, less smooth */
  function peaks(L) { var n = 0, ms = 0; L.forEach(function (l) { var p = even(l, 50), v = [], i; if (p.length < 10) return; for (i = 2; i < p.length - 2; i++) v.push(dist(p[i + 2], p[i - 2])); var top = Math.max.apply(null, v); for (i = 1; i < v.length - 1; i++) if (v[i] > v[i - 1] && v[i] >= v[i + 1] && v[i] > top * 0.1) n++; ms += l[l.length - 1][2] - l[0][2]; }); return ms ? n / (ms / 1000) : null; }
  var API = { total: total, at: at, facts: facts, even: even, rhythm: rhythm, spiral: spiral, trace: trace, loops: loops, writing: writing, pressure: pressure, bisect: bisect, cancel: cancel, peaks: peaks, STILL: STILL };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else G.INK_CORE = API;
})(typeof window !== "undefined" ? window : this);
