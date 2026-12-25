/* Neûron Nerve Lab model: nerve tests worked out from distance and time. Pure logic, no DOM. ES5 UMD.
   Browser: window.NEURON_MODELS.nerve. A case stores latencies, sizes and distances; speed is always calculated here.
   Units: mm, ms, mV (motor), uV (sensory), m/s. Normal limits come from neuron/nerve/norms.json, never from this file. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.NEURON_MODELS = root.NEURON_MODELS || {}; root.NEURON_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  function num(x) { return typeof x === "number" && isFinite(x); }
  function r1(x) { return Math.round(x * 10) / 10; }
  // Motor speed uses two sites, so the slow nerve ending and the junction cancel out. mm per ms is m per s.
  function cv(s) {
    if (s.kind === "motor") return num(s.proxLat) && num(s.dml) && s.proxLat > s.dml && s.ampProx > 0 ? r1(s.distMm / (s.proxLat - s.dml)) : null;
    if (s.kind === "sensory") return num(s.onset) && s.onset > 0 && s.uv > 0 ? r1(s.distMm / s.onset) : null;
    return null;
  }
  // One response as points {t, v} over ms milliseconds. Motor: site "dist" or "prox". Negative is up on the screen.
  function wave(s, site, ms, n) {
    var motor = s.kind === "motor", prox = site === "prox", on = motor ? (prox ? s.proxLat : s.dml) : s.onset, amp = motor ? (prox ? s.ampProx : s.ampDist) : s.uv, dur = motor ? (prox ? s.durProx : s.durDist) : Math.max(0.6, (s.peak - s.onset) * 2), out = [], i, t, x, v, none = !num(on) || !(amp > 0);
    for (i = 0; i < n; i++) {
      t = ms * i / (n - 1); v = 0;
      if (!none) { x = (t - on) / dur; if (x > 0 && x < 1) v = Math.pow(Math.sin(Math.PI * x), motor ? 1.15 : 1.4); else if (x >= 1 && x < 2.1) v = -0.32 * Math.sin(Math.PI * (x - 1) / 1.1); }
      out.push({ t: t, v: v * (none ? 0 : amp) });
    }
    return out;
  }
  // Fall in size between the two sites, and the spread in time. A fall with much spread is dispersion, not block.
  function drop(s) { return { amp: s.ampDist > 0 ? Math.round(100 * (1 - s.ampProx / s.ampDist)) : null, area: s.ampDist > 0 && s.durDist > 0 ? Math.round(100 * (1 - s.ampProx * s.durProx / (s.ampDist * s.durDist))) : null, spread: s.durDist > 0 && s.durProx > 0 ? Math.round(100 * (s.durProx / s.durDist - 1)) : null }; }
  function decrement(a) { return Math.round(100 * (1 - a[3] / a[0])); }
  function increment(before, after) { return Math.round(100 * (Math.max.apply(null, after) / before - 1)); }
  // Which values fall outside the limits. A limit that is null is not known and never flags.
  function flags(s, norms) {
    var N = norms[s.kind] && norms[s.kind][s.nerve], v = cv(s), f = [];
    if (!N) return f;
    function hi(k, x, lim) { if (num(x) && num(lim) && x > lim) f.push(k); } function lo(k, x, lim) { if (num(x) && num(lim) && x < lim) f.push(k); }
    if (s.kind === "motor") { hi("dml", s.dml, N.dmlMax); lo("amp", s.ampDist, N.ampMin); lo("cv", v, N.cvMin); hi("f", s.f, N.fMax); } else { lo("amp", s.uv, N.ampMin); lo("cv", v, N.cvMin); hi("peak", s.peak, N.peakMax); }
    return f;
  }
  return { id: "nerve", kind: "lab", review: "ai_drafted", cv: cv, wave: wave, drop: drop, decrement: decrement, increment: increment, flags: flags };
});
