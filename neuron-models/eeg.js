/* Neûron EEG Lab model: draws a scalp EEG from a recipe. Pure logic, no DOM. ES5 UMD. Browser: window.NEURON_MODELS.eeg.
   Every wave is a voltage at the 19 electrodes, made from a source with a field that fades with distance over the head.
   Montages subtract those voltages, so a phase reversal comes out of the subtraction and is never painted on.
   Positive is positive at the scalp; the screen draws negative up. The same recipe always gives the same trace (seed). */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.NEURON_MODELS = root.NEURON_MODELS || {}; root.NEURON_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var FS = 200, PI2 = Math.PI * 2;
  // Head from above: x to the patient's right, y to the front, edge of the head at 1.
  var POS = { Fp1: [-0.31, 0.95], Fp2: [0.31, 0.95], F7: [-0.81, 0.59], F3: [-0.42, 0.5], Fz: [0, 0.5], F4: [0.42, 0.5], F8: [0.81, 0.59], T3: [-1, 0], C3: [-0.5, 0], Cz: [0, 0], C4: [0.5, 0], T4: [1, 0], T5: [-0.81, -0.59], P3: [-0.42, -0.5], Pz: [0, -0.5], P4: [0.42, -0.5], T6: [0.81, -0.59], O1: [-0.31, -0.95], O2: [0.31, -0.95] };
  var EL = Object.keys(POS);
  var MONT = {
    banana: ["Fp1-F7", "F7-T3", "T3-T5", "T5-O1", "Fp2-F8", "F8-T4", "T4-T6", "T6-O2", "Fp1-F3", "F3-C3", "C3-P3", "P3-O1", "Fp2-F4", "F4-C4", "C4-P4", "P4-O2", "Fz-Cz", "Cz-Pz"],
    transverse: ["F7-Fp1", "Fp1-Fp2", "Fp2-F8", "F7-F3", "F3-Fz", "Fz-F4", "F4-F8", "T3-C3", "C3-Cz", "Cz-C4", "C4-T4", "T5-P3", "P3-Pz", "Pz-P4", "P4-T6", "T5-O1", "O1-O2", "O2-T6"],
    average: EL.map(function (e) { return e + "-Av"; })
  };
  var TYPES = ["blink", "eyesclosed", "muscle", "pop", "sweat", "ecg", "spindle", "kcomplex", "vertex", "sharp", "spikewave", "polyspike", "seizure", "slow", "lpd", "gpd", "triphasic", "burstsup", "flat", "hyps", "alphacoma", "beta", "photic", "hyperventilation"];

  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function near(at, width) { return function (e) { var p = POS[e], d = (p[0] - at[0]) * (p[0] - at[0]) + (p[1] - at[1]) * (p[1] - at[1]); return Math.exp(-d / (2 * width * width)); }; }
  function field(focus, type) {
    // A whole-side focus is a wide field over the centre and temple of that side.
    if (focus === "L" || focus === "R") return near([focus === "L" ? -0.66 : 0.66, -0.02], 0.5);
    if (POS[focus]) return near(POS[focus], 0.42);
    // Generalised: largest near the front midline and falling away from it. Neighbouring electrodes must differ, or the
    // subtraction in every montage would cancel the wave.
    var top = type === "hyps" ? [0, -0.1] : type === "beta" ? [0, 0.62] : [0, 0.42], g = near(top, type === "triphasic" ? 0.75 : 0.62);
    return function (e) { return (0.12 + 0.95 * g(e)) * (1 + 0.07 * POS[e][0]); };
  }
  function bump(x, c, w) { var d = (x - c) / w; return Math.exp(-d * d / 2); }
  function ease(t, dur, edge) { return Math.max(0, Math.min(1, t / edge, (dur - t) / edge)); }

  // Narrow-band noise: a few sines close to the wanted rate, so the rhythm waxes and wanes.
  function band(r, lo, hi, n) {
    var p = [], i; for (i = 0; i < n; i++) p.push([lo + (hi - lo) * (i + r()) / n, r() * PI2]);
    return function (t) { var s = 0, k; for (k = 0; k < n; k++) s += Math.sin(PI2 * p[k][0] * t + p[k][1]); return s * Math.SQRT2 / Math.sqrt(n) * 0.7; };
  }
  // One complex of a repeating discharge at time x (seconds from its peak), size 1, negative = the spike.
  function shape(type, x, gap) {
    if (type === "sharp" || type === "lpd") return -bump(x, 0, x < 0 ? 0.018 : 0.032) + 0.42 * bump(x, 0.15, 0.06);
    if (type === "gpd") return -bump(x, 0, 0.035) + 0.45 * bump(x, 0.13, 0.05);
    if (type === "spikewave") return -1.05 * bump(x, 0, 0.014) + 0.15 * bump(x, 0.035, 0.012) - 0.95 * bump(x, 0.05 + gap * 0.42, gap * 0.17);
    if (type === "polyspike") return -0.7 * (bump(x, -0.06, 0.012) + bump(x, -0.02, 0.012) + bump(x, 0.02, 0.012)) + 0.35 * (bump(x, -0.04, 0.009) + bump(x, 0, 0.009)) - bump(x, 0.2, 0.07);
    if (type === "triphasic") return -0.4 * bump(x, -0.14, 0.045) + bump(x, 0, 0.07) - 0.55 * bump(x, 0.22, 0.1);
    return 0;
  }
  var PER = { spikewave: 1, polyspike: 1, triphasic: 1, lpd: 1, gpd: 1 };

  function make(recipe) {
    var n = Math.round(recipe.sec * FS), ch = {}, r = rng(recipe.seed || 1), bg = recipe.bg || {}, ev = recipe.events || [], i;
    EL.forEach(function (e) { ch[e] = new Float32Array(n); });
    ev.forEach(function (q) { if (TYPES.indexOf(q.type) < 0) throw new Error("EEG event " + q.type); });
    // Some states replace the background while they last.
    function quiet(t) { var k = 1; ev.forEach(function (q) { var x = t - q.t; if (x < 0 || x > q.dur) return; if (q.type === "flat" || q.type === "burstsup" || q.type === "hyps" || q.type === "alphacoma") k = Math.min(k, 1 - ease(x, q.dur, 0.3) * 0.98); else if (/^(seizure|spikewave|polyspike)$/.test(q.type) && (q.focus === "gen" || !q.focus)) k = Math.min(k, 1 - ease(x, q.dur, q.type === "seizure" ? 1 : 0.15) * 0.75); }); return k; }
    var closed = ev.filter(function (q) { return q.type === "eyesclosed"; }), Q = new Float32Array(n), O = new Float32Array(n);
    for (i = 0; i < n; i++) { var t0 = i / FS; Q[i] = quiet(t0); O[i] = !closed.length ? 1 : closed.some(function (q) { return t0 >= q.t && t0 <= q.t + q.dur; }) ? 1 : 0.12; }
    var pdr = bg.pdrHz || 0, alphaL = band(r, pdr - 0.35, pdr + 0.35, 5), alphaR = band(r, pdr - 0.35, pdr + 0.35, 5), wide = {};
    [["beta", 15, 25, 9], ["theta", 4.5, 7, 6], ["delta", 0.8, 3, 6]].forEach(function (b) { wide[b[0]] = { all: band(r, b[1], b[2], b[3]) }; EL.forEach(function (e) { wide[b[0]][e] = band(r, b[1], b[2], b[3]); }); });
    EL.forEach(function (e) {
      var d = ch[e], p = POS[e], back = Math.pow(Math.max(0, Math.min(1, (0.25 - p[1]) / 1.2)), 2), front = 0.6 + 0.4 * p[1], al = p[0] > 0 ? alphaR : alphaL, g = bg.gain || 1, k, t;
      function mix(name, uv) { return uv ? uv * (0.55 * wide[name].all(t) + 0.6 * wide[name][e](t)) : 0; }
      for (k = 0; k < n; k++) {
        t = k / FS;
        d[k] = Q[k] * g * ((pdr ? (bg.pdrUv || 0) * back * O[k] * al(t) : 0) + front * mix("beta", bg.betaUv) + mix("theta", bg.thetaUv) + mix("delta", bg.deltaUv)) + (r() + r() - 1) * 1.2;
      }
    });
    ev.forEach(function (q) { add(ch, n, q, r); });
    return { fs: FS, sec: recipe.sec, ch: ch };
  }

  function add(ch, n, q, r) {
    var type = q.type, uv = q.uv || 60, f = field(q.focus, type), hz = q.hz || 0, dur = q.dur || 0.5, a = Math.max(0, Math.floor(q.t * FS)), b = Math.min(n, Math.ceil((q.t + dur + 0.6) * FS)), times = [], x;
    function paint(w, fn, from, to) { EL.forEach(function (e) { var k = w(e), d = ch[e], i; if (Math.abs(k) < 0.004) return; for (i = from == null ? a : Math.max(0, from); i < (to == null ? b : Math.min(n, to)); i++) d[i] += uv * k * fn(i / FS - q.t, e); }); }
    function within(t) { return t >= 0 && t <= dur; }
    if (type === "eyesclosed") return;
    if (type === "blink") return paint(function (e) { var y = POS[e][1]; return y > 0.9 ? 1 : e === "F7" || e === "F8" ? 0.32 : y > 0.4 ? 0.36 : 0; }, function (t) { return bump(t, 0.15, t < 0.15 ? 0.05 : 0.085); });
    if (type === "ecg") { for (x = 0.2; x < dur; x += 60 / (hz ? hz * 60 : 75)) times.push(x); return paint(function (e) { return -POS[e][0] * 0.7 + 0.3; }, function (t) { return times.reduce(function (s, c) { return Math.abs(t - c) < 0.1 ? s + bump(t, c, 0.011) - 0.25 * bump(t, c + 0.028, 0.01) : s; }, 0); }); }
    if (type === "muscle") { var one = POS[q.focus] || q.focus === "L" || q.focus === "R" ? f : function (e) { return Math.abs(POS[e][0]) > 0.7 || POS[e][1] > 0.9 ? 1 : 0.35; }, was = 0; return paint(one, function (t) { if (!within(t)) return 0; var w = r() * 2 - 1, v = w - was; was = w; return v * ease(t, dur, 0.15); }); }
    if (type === "pop") return paint(function (e) { return e === q.focus ? 1 : 0; }, function (t) { return t < 0 ? 0 : -Math.exp(-t / 0.18) * (t <= dur + 0.6 ? 1 : 0); });
    if (type === "sweat") return paint(function (e) { return POS[e][1] > 0.4 ? 1 : 0.35; }, function (t, e) { return within(t) ? Math.sin(PI2 * 0.35 * t + POS[e][0] * 3) * ease(t, dur, 1) : 0; });
    if (type === "spindle") return paint(near([0, 0.05], 0.55), function (t) { return within(t) ? Math.sin(PI2 * (hz || 13) * t) * Math.sin(Math.PI * t / dur) : 0; });
    if (type === "vertex") return paint(near([0, 0], 0.4), function (t) { return -bump(t, 0.12, 0.04) + 0.35 * bump(t, 0.25, 0.06); });
    if (type === "kcomplex") return paint(near([0, 0.25], 0.6), function (t) { return -bump(t, 0.2, 0.07) + 0.75 * bump(t, 0.52, 0.14); });
    if (type === "sharp") return paint(f, function (t) { return shape("sharp", t - 0.1); });
    if (type === "slow" || type === "hyperventilation" || type === "beta" || type === "alphacoma") {
      var dflt = { slow: 1.5, hyperventilation: 3, beta: 20, alphacoma: 9 }[type], c = hz || dflt, wob = band(r, c * 0.93, c * 1.07, 5), own = {};
      EL.forEach(function (e) { own[e] = band(r, c * 0.93, c * 1.07, 4); }); // part of the rhythm is local, as in life
      return paint(f, function (t, e) { return within(t) ? (0.8 * wob(t) + 0.5 * own[e](t)) * ease(t, dur, Math.min(2, dur / 4)) : 0; });
    }
    if (type === "photic") return paint(function (e) { var y = POS[e][1]; return y < -0.9 ? 1 : y < -0.4 ? 0.4 : y < 0.1 ? 0.1 : 0.03; }, function (t) { return within(t) ? Math.sin(PI2 * (hz || 10) * t) * ease(t, dur, 0.2) : 0; });
    if (type === "flat") return;
    if (type === "burstsup") { // Bursts of mixed waves, each followed by gapSec of near silence.
      var gap = q.gapSec || 5, len = 1.5, mixA = band(r, 1, 3, 4), loc = {}; EL.forEach(function (e) { loc[e] = band(r, 5, 14, 7); });
      return paint(f, function (t, e) { if (!within(t)) return 0; var y = t % (gap + len); return y < len ? (0.8 * mixA(t) + 0.6 * loc[e](t)) * Math.sin(Math.PI * y / len) : 0; });
    }
    if (type === "hyps") { // Very large slow waves that disagree between electrodes, with spikes at many places.
      EL.forEach(function (e) { var d = ch[e], w = band(r, 1, 3, 5), sp = [], i, t, y; for (y = r(); y < dur; y += 0.5 + r() * 1.4) sp.push(y); for (i = a; i < b; i++) { t = i / FS - q.t; if (!within(t)) continue; d[i] += uv * ease(t, dur, 0.5) * (0.62 * w(t) + sp.reduce(function (s, c) { return Math.abs(t - c) < 0.15 ? s - 0.7 * bump(t, c, 0.02) : s; }, 0)); } });
      return;
    }
    if (type === "seizure") { // Starts small and fast, then slows, grows and spreads out from the focus.
      var h1 = hz || 7, h2 = q.hz2 || 3, foc = POS[q.focus] || null;
      return EL.forEach(function (e) {
        var d = ch[e], i, t, u, k, ph; for (i = a; i < b; i++) { t = i / FS - q.t; if (!within(t)) continue; u = t / dur; k = foc ? near(foc, 0.3 + 0.35 * u)(e) : f(e); ph = PI2 * (h1 * t + (h2 - h1) * t * t / (2 * dur)); d[i] -= uv * (0.25 + 0.75 * Math.min(1, u * 1.6)) * k * (Math.sin(ph) + 0.35 * Math.sin(2 * ph + 0.6)) * Math.min(1, t / 0.5, (dur - t) / 0.15 + 0.05); }
      });
    }
    // Repeating discharges. lpd and gpd keep slightly uneven time; the others are regular.
    if (!PER[type]) throw new Error("EEG event " + type);
    var rate = hz || { spikewave: 3, polyspike: 4, triphasic: 1.8, lpd: 1, gpd: 1 }[type], g2 = 1 / rate, jit = type === "lpd" || type === "gpd" ? 0.08 : 0.02;
    for (x = 0.1; x < dur; x += g2 * (1 + (r() - 0.5) * jit)) times.push(x);
    paint(f, function (t, e) { var lag = type === "triphasic" ? (1 - POS[e][1]) * 0.05 : 0, s = 0, k = Math.max(0, Math.floor((t - lag) / (g2 * 1.1)) - 2), j; for (j = k; j < times.length && times[j] < t - lag + 0.5; j++) if (t - lag - times[j] < 1) s += shape(type, t - lag - times[j], g2); return s; });
  }

  function montage(rec, name) {
    var n = Math.round(rec.sec * rec.fs), av = null, i;
    if (name === "average") { av = new Float32Array(n); EL.forEach(function (e) { for (i = 0; i < n; i++) av[i] += rec.ch[e][i] / EL.length; }); }
    return MONT[name].map(function (l) { var p = l.split("-"), x = rec.ch[p[0]], y = p[1] === "Av" ? av : rec.ch[p[1]], d = new Float32Array(n), k; for (k = 0; k < n; k++) d[k] = x[k] - y[k]; return { label: l, data: d }; });
  }
  function biquad(d, b0, b1, b2, a0, a1, a2) { var o = new Float32Array(d.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0, i, y; for (i = 0; i < d.length; i++) { y = (b0 * d[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = d[i]; y2 = y1; y1 = y; o[i] = y; } return o; }
  // f: {lf, hf, notch}, Hz; 0 or missing leaves that filter out.
  function filter(d, fs, f) {
    var o = d, w, q, c; f = f || {};
    if (f.lf) { var k = 1 / (1 + PI2 * f.lf / fs), h = new Float32Array(o.length), y = 0, i; for (i = 1; i < o.length; i++) { y = k * (y + o[i] - o[i - 1]); h[i] = y; } o = h; }
    if (f.hf && f.hf < fs / 2) { w = PI2 * f.hf / fs; q = Math.sin(w) / Math.SQRT2; c = Math.cos(w); o = biquad(o, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + q, -2 * c, 1 - q); }
    if (f.notch) { w = PI2 * 50 / fs; q = Math.sin(w) / 20; c = Math.cos(w); o = biquad(o, 1, -2 * c, 1, 1 + q, -2 * c, 1 - q); }
    return o;
  }

  /* ---------- measuring, for the calipers and the tests ---------- */
  function dominantHz(d, fs, t0, t1) { var a = Math.round(t0 * fs), b = Math.round(t1 * fs), n = b - a, best = 0, at = 0, f, i, c, s, w, m = 0; for (i = a; i < b; i++) m += d[i] / n; for (f = 0.5; f <= 30; f += 0.1) { c = s = 0; for (i = 0; i < n; i++) { w = (d[a + i] - m) * (0.5 - 0.5 * Math.cos(PI2 * i / n)); c += w * Math.cos(PI2 * f * i / fs); s += w * Math.sin(PI2 * f * i / fs); } if (c * c + s * s > best) { best = c * c + s * s; at = f; } } return Math.round(at * 10) / 10; }
  function rms(d, fs, t0, t1) { var a = Math.round(t0 * fs), b = Math.round(t1 * fs), s = 0, i; for (i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); }
  function largest(rec, t0, t1) { return EL.slice().sort(function (x, y) { return rms(rec.ch[y], rec.fs, t0, t1) - rms(rec.ch[x], rec.fs, t0, t1); }); }
  function dist(a, b) { return Math.sqrt(Math.pow(POS[a][0] - POS[b][0], 2) + Math.pow(POS[a][1] - POS[b][1], 2)); }
  // The learner's mark: time (within 1.5 s) and place (the electrode or its neighbour, or the right side of the head). A
  // generalised pattern is everywhere, so any electrode is a right place for it.
  function judgeMark(mark, g) {
    var time = !!g && g.t0 <= mark.t0 + 1.5 && g.t0 >= mark.t0 - 1.5 || !!g && g.t0 > mark.t0 && g.t0 < mark.t1, place = mark.focus === "gen" ? !!g && !!(g.focus === "gen" || POS[g.focus]) : !!g && (g.focus === mark.focus || POS[mark.focus] && POS[g.focus] && dist(mark.focus, g.focus) < 0.62 || (mark.focus === "L" || mark.focus === "R") && !!POS[g.focus] && (mark.focus === "L" ? -1 : 1) * POS[g.focus][0] > 0);
    return { time: time, place: !!place, right: time && !!place };
  }

  return { id: "eeg", kind: "lab", review: "ai_drafted", FS: FS, POS: POS, EL: EL, MONT: MONT, TYPES: TYPES, make: make, montage: montage, filter: filter, dominantHz: dominantHz, rms: rms, largest: largest, judgeMark: judgeMark };
});
