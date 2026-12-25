/* Otós hearing test logic (no screen, no sound): the threshold search, a whole test with silent checks, zero for Apple
   headphones and from a listener with normal hearing, and reading the result. The staircase is used by the guided practice audiogram (otos-hearing.js)
   and the quick search by the patient test (otos-hearcheck.js). ES5. Sources: docs/otos/rules-hearing.md H3 to H5 and H34 to H38. */
(function (root, factory) {
  var M = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = M;
  if (root) { root.OTOS_MODELS = root.OTOS_MODELS || {}; root.OTOS_MODELS.hearcheck = M; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var F = [1000, 2000, 4000, 8000, 500, 250];           // the order tones are given in (BSA 2018); 1000 Hz is repeated last
  var CAL = { min: -95, max: -25, start: -45, mean: -60 }; // dB below full scale while a listener with normal hearing sets zero
  var TOP = 80, PEAK = -3;                              // loudest level offered, dB HL and dB full scale
  var MAX_TRIES = 30, REACH = 50;                       // below 50 dB HL at a speech tone, one louder volume is suggested
  var FLOOR = 10;                                       // softest level offered to a patient, dB HL: normal is below 20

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

  /* A whole test. o: {ears, min, max: number or {f: number}, start, mean, all, rnd}. Each tone is found by a Bayesian search:
     every answer updates how likely each threshold is, and the next tone is played at the likeliest one. The tone before it
     and the first ear give the starting guess, so about 6 tones are enough where the staircase above needs about 14.
     8000 Hz is added only where 4000 Hz is raised, or always with all. 1000 Hz is repeated in the first ear (BSA 2018). */
  var CORE = [1000, 2000, 4000, 500], TONES = CORE.concat(8000), STOP = 3.5, MOST = 12, JUMP = 20;
  function session(o) {
    var q = [];
    o.ears.forEach(function (e, i) { (o.all ? TONES : CORE).forEach(function (f) { q.push({ ear: e, f: f }); }); if (!i) q.push({ ear: e, f: 1000, again: true }); });
    var s = { q: q, i: 0, o: o, rnd: o.rnd || Math.random, points: {}, repeat: {}, silent: 0, falseTaps: 0, early: 0, gap: 0, unsure: [], cur: null, quiet: false, far: 0 };
    s.gap = 5 + Math.floor(s.rnd() * 4); load(s); return s;
  }
  function maxAt(s, f) { return typeof s.o.max === "number" ? s.o.max : s.o.max[f]; }
  function load(s) {
    var t = s.q[s.i]; if (!t) { s.cur = null; return; }
    var max = maxAt(s, t.f), first = s.i === 0, c = { min: s.o.min, max: max, n: 0, low: 0, top: 0, lv: [], w: [] }, sd = first ? 25 : 15, mean = s.o.mean, x, d;
    function had(e, f) { var v = s.points[e + ":" + f]; return v === undefined ? undefined : v === null ? maxAt(s, f) : v; }
    if (!first) {
      var near = t.f === 1000 ? undefined : had(t.ear, t.f === 500 ? 1000 : t.f / 2), other = t.ear === s.o.ears[0] ? undefined : had(s.o.ears[0], t.f);
      if (t.again) near = had(t.ear, 1000);
      if (near === undefined) { near = other; sd = 20; } else if (other !== undefined) near = (near + other) / 2;
      if (near !== undefined) mean = near;
    }
    for (x = c.min - 15; x <= max + 10; x += 2.5) { d = (x - mean) / sd; c.lv.push(x); c.w.push(Math.exp(-d * d / 2) + 0.02); }
    aim(c); if (first) c.level = Math.max(c.min, Math.min(max, s.o.start)); s.cur = c;
  }
  // The likeliest threshold, how sure it is, and the next level: never more than 20 dB louder than the last one.
  function aim(c) {
    var sum = 0, m = 0, v = 0, i, was = c.level;
    for (i = 0; i < c.w.length; i++) sum += c.w[i];
    for (i = 0; i < c.w.length; i++) { c.w[i] /= sum; m += c.lv[i] * c.w[i]; }
    for (i = 0; i < c.w.length; i++) v += (c.lv[i] - m) * (c.lv[i] - m) * c.w[i];
    c.mean = m; c.sd = Math.sqrt(v); c.level = Math.max(c.min, Math.min(c.max, Math.round((m + 1) / 5) * 5));
    if (was !== undefined) c.level = Math.min(c.level, was + JUMP);
  }
  function learn(c, heard) {
    var l = c.level, i, p; c.n++;
    for (i = 0; i < c.w.length; i++) { p = 0.05 + 0.9 / (1 + Math.exp((c.lv[i] - l) / 2.5)); c.w[i] *= heard ? p : 1 - p; }
    if (l === c.min && heard) c.low++; if (l === c.max && !heard) c.top++;
    aim(c);
    if (c.low >= 2) { c.done = true; c.result = c.min; }                              // heard twice at the softest level
    else if (c.top >= 2 && c.mean > c.max - 2.5) { c.done = true; c.result = null; }  // missed twice at the loudest
    else if (c.n >= 4 && c.sd <= STOP || c.n >= MOST) { c.done = true; c.unsure = c.sd > 7; c.result = c.mean > c.max + 2.5 ? null : Math.max(c.min, Math.min(c.max, Math.round((c.mean + 2) / 5) * 5)); } // up to the 5 dB step heard at least half the time (BSA 2018)
  }
  // What to play now: {ear, f, level, silent}. Every 6 to 9 tones one is silent, to catch taps without a tone.
  function next(s) { var t = s.q[s.i]; if (!t) return null; s.quiet = s.gap <= 0; return { ear: t.ear, f: t.f, level: s.cur.level, silent: s.quiet }; }
  function reply(s, heard) {
    var t = s.q[s.i]; if (!t) return s;
    if (s.quiet) { s.silent++; if (heard) s.falseTaps++; s.quiet = false; s.gap = 5 + Math.floor(s.rnd() * 4); return s; }
    s.gap--; learn(s.cur, heard);
    if (s.cur.done) {
      var r = s.cur.result, k = t.ear + ":" + t.f;
      if (s.cur.unsure) s.unsure.push(k);
      if (t.again) { var a = s.points[k]; s.repeat[t.ear] = a == null || r == null ? (a === r ? 0 : 99) : Math.abs(a - r); if (r != null && (a == null || r < a)) s.points[k] = r; }
      else s.points[k] = r;
      if (t.f === 4000 && !s.o.all && (r == null || r >= 25)) s.q.splice(s.i + 1, 0, { ear: t.ear, f: 8000 });
      s.i++; load(s);
    }
    return s;
  }
  // Never goes back when 8000 Hz is added.
  function progress(s) { s.far = Math.max(s.far, (s.i + (s.cur ? Math.min(0.9, s.cur.n / 7) : 0)) / s.q.length); return s.far; }
  function minutes(s) { return Math.max(1, Math.ceil((1 - progress(s)) * s.q.length * 7 * 2.7 / 60)); } // 7 presentations a tone, 2.7 s each
  // BSA 2018 asks for 5 dB at the 1000 Hz repeat. This shorter search has more scatter, so 10 dB is let through (H36).
  function reliable(s) {
    var why = [];
    if (s.silent && s.falseTaps / s.silent >= 1 / 3) why.push("taps");
    if (s.early > s.q.length) why.push("early");
    if (Object.keys(s.repeat).some(function (e) { return s.repeat[e] > 10; })) why.push("repeat");
    if (s.unsure.length) why.push("unsure");
    return why;
  }

  /* Setting zero with a listener who hears normally, for headphones with no table below. listeners: [{f: dBFS}]. */
  function calCheck(p) {
    var v = TONES.map(function (f) { return p[f]; });
    if (v.some(function (x) { return x == null; })) return "quiet";      // not heard even at the top
    if (v.some(function (x) { return x <= CAL.min; })) return "loud";     // heard at the very bottom
    var m = limits(p); if (CORE.some(function (f) { return m[f] < REACH; })) return "weak"; // heard, but no room left to go loud
    return "ok";
  }
  // The one volume change a setup may ask for: enough presses (about 4 dB each) to bring this listener near -70 dBFS.
  function presses(p, v) {
    var a = CORE.map(function (f) { return p[f] == null ? CAL.max + 15 : p[f]; }), n = Math.round((a.reduce(function (x, y) { return x + y; }, 0) / a.length + 70) / 4), k = calCheck(p);
    if (k === "loud") n = Math.min(-2, n); else n = Math.max(2, n);
    return Math.max(2, Math.min(15, v + n));
  }
  function zero(listeners) { var o = {}; TONES.forEach(function (f) { o[f] = listeners.reduce(function (n, p) { return n + p[f]; }, 0) / listeners.length; }); return o; }
  function limits(z) { var o = {}; TONES.forEach(function (f) { o[f] = Math.max(0, Math.floor(Math.min(TOP, PEAK - z[f]) / 5) * 5); }); return o; }

  /* Loudness of Apple headphones on an iPhone, from ResearchKit (licence at the end of this file), so no listener is needed.
     spl: dB SPL for a tone 30 dB below full scale at full volume. ret: dB SPL that is 0 dB HL on that model. half: change
     at half volume (8 presses of 16). In order 500, 1000, 2000, 4000, 8000 Hz.
     ap1 uses the AirPods 2 numbers: ResearchKit gives both the same spl, and its first-generation ret looks like a stand-in,
     as it is repeated for AirPods 4 and Pro 3. */
  var OLD = [13, 7, 12, 16, 15.5], AT = [500, 1000, 2000, 4000, 8000], APPLE = {
    pro1: { spl: [84.58, 82.80, 89.29, 89.76, 88.22], ret: [12.99, 9.27, 14.11, 12.72, 16.51], half: -29 },
    pro2: { spl: [84.13, 83.67, 86.52, 86.64, 90.11], ret: [12.99, 9.27, 14.11, 12.72, 16.51], half: -29 },
    pro3: { spl: [84.38, 85.26, 88.33, 88.82, 89.10], ret: OLD, half: -29 },
    ap1: { spl: [84.49, 83.89, 90.07, 88.87, 89.61], ret: [17.94, 14.96, 12.73, 13.8, 15.82], half: -29 },
    ap3: { spl: [81.10, 84.20, 88.12, 89.63, 85.14], ret: [14.31, 12.01, 13.27, 15.69, 13.85], half: -29 },
    ap4: { spl: [84.13, 83.67, 86.52, 86.64, 90.11], ret: OLD, half: -29 },
    max: { spl: [81.2, 83.7, 87.5, 82.7, 86.3], ret: [13.45, 7.58, 15.32, 8.79, 18.68], half: -27 },
    wire: { spl: [86.82, 86.37, 91.62, 90.19, 90.04], ret: [21.66, 14.28, 11.75, 15.62, 17.92], half: -28.9 }
  };
  // dB below full scale that is 0 dB HL on this model at half volume.
  function apple(k) { var a = APPLE[k], z = {}; if (!a) return null; AT.forEach(function (f, i) { z[f] = a.ret[i] - (a.spl[i] + a.half + 30); }); return z; }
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
  return { F: F, CAL: CAL, TOP: TOP, stair: stair, answer: answer, session: session, next: next, reply: reply, progress: progress, minutes: minutes, reliable: reliable, calCheck: calCheck, presses: presses, apple: apple, FLOOR: FLOOR, CORE: CORE, TONES: TONES, zero: zero, limits: limits, gain: gain, read: read };
});

/* The numbers in APPLE come from ResearchKit, https://github.com/ResearchKit/ResearchKit, under this licence:

Copyright (c) 2015-2024, Apple Inc. All rights reserved.
 
Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:
 
1.  Redistributions of source code must retain the above copyright notice, this
list of conditions and the following disclaimer.
 
2.  Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation and/or
other materials provided with the distribution.
 
3. Neither the name of the copyright holder(s) nor the names of any contributors
may be used to endorse or promote products derived from this software without
specific prior written permission. No license is granted to the trademarks of
the copyright holders even if such marks are included in this software.
 
THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
