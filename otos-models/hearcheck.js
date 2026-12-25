/* Otós hearing test logic (no screen, no sound): the threshold search, a whole test with silent checks, setting zero
   from a listener with normal hearing, and reading the result. Used by the guided practice audiogram (otos-hearing.js)
   and the patient test (otos-hearcheck.js). ES5. Sources: docs/otos/rules-hearing.md H3 to H5 and H34 to H38. */
(function (root, factory) {
  var M = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = M;
  if (root) { root.OTOS_MODELS = root.OTOS_MODELS || {}; root.OTOS_MODELS.hearcheck = M; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var F = [1000, 2000, 4000, 8000, 500, 250];           // the order tones are given in (BSA 2018); 1000 Hz is repeated last
  var CAL = { min: -85, max: -25, start: -45 };         // dB below full scale while a listener with normal hearing sets zero
  var TOP = 80, PEAK = -3;                              // loudest level offered, dB HL and dB full scale
  var MAX_TRIES = 30, REACH = 50;                         // the test must reach at least 50 dB HL at the speech tones

  /* One tone in one ear: down 10 dB after a response, up 5 dB after none. The threshold is the lowest level answered
     twice and at least half the time on the way up (BSA 2018). Until the first response the level climbs 20 dB at a time. */
  function stair(o) { return { level: Math.max(o.min, Math.min(o.max, o.start)), min: o.min, max: o.max, up: false, any: false, hits: {}, tries: {}, n: 0, edge: 0, done: false, result: null, unsure: false }; }
  function finish(s, level, unsure) { s.done = true; s.result = level; s.unsure = !!unsure; }
  function answer(s, heard) {
    if (s.done) return s;
    var l = s.level; s.n++;
    if (s.up && s.any) s.tries[l] = (s.tries[l] || 0) + 1;
    if (heard) {
      if (s.up && s.any) { s.hits[l] = (s.hits[l] || 0) + 1; if (s.hits[l] >= 2 && s.hits[l] * 2 >= s.tries[l]) { finish(s, l); return s; } }
      s.any = true; s.up = false;
      if (l === s.min) { if (++s.edge >= 2) finish(s, l); } else { s.edge = 0; s.level = Math.max(s.min, l - 10); }
    } else {
      if (l === s.max) { if (++s.edge >= 2) finish(s, null); }
      else { s.edge = 0; s.level = Math.min(s.max, l + (s.any ? 5 : 20)); }
      s.up = true;
    }
    if (!s.done && s.n >= MAX_TRIES) { var k = Object.keys(s.hits).map(Number); finish(s, k.length ? Math.min.apply(null, k) : null, true); }
    return s;
  }

  /* A whole test. o: {ears: ["R","L"], min, start, max: number or {f: number}, rnd}. */
  function session(o) {
    var q = []; o.ears.forEach(function (e) { F.forEach(function (f) { q.push({ ear: e, f: f }); }); q.push({ ear: e, f: 1000, again: true }); });
    var s = { q: q, i: 0, o: o, rnd: o.rnd || Math.random, points: {}, repeat: {}, silent: 0, falseTaps: 0, early: 0, gap: 0, unsure: [], cur: null, quiet: false };
    s.gap = 4 + Math.floor(s.rnd() * 4); load(s, o.start); return s;
  }
  function maxAt(s, f) { return typeof s.o.max === "number" ? s.o.max : s.o.max[f]; }
  function load(s, start) { var t = s.q[s.i]; s.cur = t ? stair({ min: s.o.min, max: maxAt(s, t.f), start: start }) : null; }
  // What to play now: {ear, f, level, silent}. Every 4 to 7 tones one is silent, to catch taps without a tone.
  function next(s) { var t = s.q[s.i]; if (!t) return null; s.quiet = s.gap <= 0; return { ear: t.ear, f: t.f, level: s.cur.level, silent: s.quiet }; }
  function reply(s, heard) {
    var t = s.q[s.i]; if (!t) return s;
    if (s.quiet) { s.silent++; if (heard) s.falseTaps++; s.quiet = false; s.gap = 4 + Math.floor(s.rnd() * 4); return s; }
    s.gap--; answer(s.cur, heard);
    if (s.cur.done) {
      var r = s.cur.result, k = t.ear + ":" + t.f;
      if (s.cur.unsure) s.unsure.push(k);
      if (t.again) { var a = s.points[k]; s.repeat[t.ear] = a == null || r == null ? (a === r ? 0 : 99) : Math.abs(a - r); if (r != null && (a == null || r < a)) s.points[k] = r; }
      else s.points[k] = r;
      s.i++; var nx = s.q[s.i], same = nx && nx.ear === t.ear;
      load(s, same && r != null ? r + 20 : s.o.start);
    }
    return s;
  }
  function progress(s) { return s.i / s.q.length; }
  // BSA 2018: the repeat at 1000 Hz should agree within 5 dB.
  function reliable(s) {
    var why = [];
    if (s.silent && s.falseTaps / s.silent >= 1 / 3) why.push("taps");
    if (s.early > s.q.length) why.push("early");
    if (Object.keys(s.repeat).some(function (e) { return s.repeat[e] > 5; })) why.push("repeat");
    if (s.unsure.length) why.push("unsure");
    return why;
  }

  /* Setting zero. listeners: [{f: dBFS}], each the threshold of a person with normal hearing. */
  function calCheck(p) {
    var v = F.map(function (f) { return p[f]; });
    if (v.some(function (x) { return x == null; })) return "quiet";      // not heard even at the top: volume too low
    if (v.some(function (x) { return x <= CAL.min + 5; })) return "loud"; // heard at the bottom: volume too high to measure
    var m = limits(p); if ([500, 1000, 2000, 4000].some(function (f) { return m[f] < REACH; })) return "weak"; // heard, but no room left to go loud
    return "ok";
  }
  function zero(listeners) { var o = {}; F.forEach(function (f) { o[f] = listeners.reduce(function (n, p) { return n + p[f]; }, 0) / listeners.length; }); return o; }
  function limits(z) { var o = {}; F.forEach(function (f) { o[f] = Math.max(0, Math.floor(Math.min(TOP, PEAK - z[f]) / 5) * 5); }); return o; }
  function gain(z, f, level) { return Math.pow(10, Math.min(PEAK, z[f] + level) / 20); }

  /* Reading. points: {"R:1000": dB or null (not heard)}; max: highest level offered at each tone. */
  var GR = [[20, "normal"], [35, "mild"], [50, "moderate"], [65, "modsevere"], [80, "severe"], [95, "profound"], [Infinity, "complete"]];
  function read(points, max) {
    var out = { ears: {}, cross: [], asym: false, loss: false }, LO = [250, 500, 1000, 2000, 4000, 8000];
    function top(f) { return max && max[f] != null ? max[f] : 120; }
    function v(e, f) { var x = points[e + ":" + f]; return x === undefined ? undefined : x === null ? top(f) + 5 : x; }
    ["R", "L"].forEach(function (e) {
      var four = [500, 1000, 2000, 4000].map(function (f) { return v(e, f); }); if (four.some(function (x) { return x === undefined; })) return;
      var avg = four.reduce(function (a, b) { return a + b; }, 0) / 4, atLeast = [500, 1000, 2000, 4000].some(function (f) { return points[e + ":" + f] === null; });
      var hi = v(e, 8000), low = (v(e, 500) + v(e, 1000)) / 2, shape = null, i;
      if (LO.some(function (f) { return v(e, f) >= 20; })) shape = "flat";
      // "not heard" is only a lower bound, so a shape is named only where the comparison still holds.
      function got(a) { return a.every(function (f) { return points[e + ":" + f] !== null; }); }
      if (shape && got([1000, 8000]) && v(e, 4000) >= 25 && v(e, 4000) - v(e, 1000) >= 15 && hi !== undefined && v(e, 4000) - hi >= 10) shape = "dip4";
      else if (shape && got([500, 1000]) && ((hi === undefined ? v(e, 4000) : (v(e, 4000) + hi) / 2) - low) >= 15) shape = "high";
      else if (shape && got([4000, 8000]) && low - (v(e, 4000) + (hi === undefined ? v(e, 4000) : hi)) / 2 >= 15) shape = "low";
      for (i = 0; avg >= GR[i][0]; i++) {}
      out.ears[e] = { avg: avg, atLeast: atLeast, grade: GR[i][1], shape: shape };
      if (shape) out.loss = true;
    });
    // 40 dB is the least a tone loses on its way to the other ear with headphones (H13), so the better ear may be answering.
    LO.forEach(function (f) { var a = v("R", f), b = v("L", f); if (a !== undefined && b !== undefined && Math.abs(a - b) >= 40) out.cross.push({ f: f, ear: a > b ? "R" : "L" }); });
    var A = [500, 1000, 2000, 4000, 8000].map(function (f) { var a = v("R", f), b = v("L", f); return a === undefined || b === undefined ? 0 : a - b; });
    for (var j = 0; j < 4; j++) if ((A[j] >= 15 && A[j + 1] >= 15) || (A[j] <= -15 && A[j + 1] <= -15)) out.asym = true; // NICE NG98 1.3.2
    return out;
  }
  return { F: F, CAL: CAL, TOP: TOP, stair: stair, answer: answer, session: session, next: next, reply: reply, progress: progress, reliable: reliable, calCheck: calCheck, zero: zero, limits: limits, gain: gain, read: read };
});
