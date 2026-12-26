/* head-gesture.js: two deliberate nods or two shakes from AirPods motion (window.HEAD_GESTURE). Pure, no DOM, no calibration.
 * Turning about the vertical is a shake; about a level axis, a nod. A gesture is four swings in turn (there, back, there, back) inside
 * 1.5 s, each long enough and not too long, that end near where they began while the other axis stays quiet. One second of lock follows. */
(function (root, factory) { if (typeof module !== "undefined" && module.exports) module.exports = factory(); else root.HEAD_GESTURE = factory(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* The app's own starting points, set on made-up signals; tune them on real heads (degrees, seconds). */
  var P = { swing: 9, swingMax: 60, windowS: 1.5, back: 12, other: 0.5, lockS: 1, minRate: 25, settleS: 0.12 };
  var DEG = Math.PI / 180;
  function detector(onGesture) {
    var swings = { nod: [], shake: [] }, cur = { nod: null, shake: null }, axis = null, axisAt = -9, last = null, lock = -9, quiet = 0, path = [];
    function push(kind, rate, dt, t) {
      var c = cur[kind], s = rate > 0 ? 1 : -1;
      if (!c || c.s !== s) { if (c && Math.abs(c.a) >= 2) { swings[kind].push(c); if (swings[kind].length > 8) swings[kind].shift(); } c = cur[kind] = { s: s, a: 0, t0: t, t1: t, peak: 0 }; }
      c.a += rate * dt; c.t1 = t; c.peak = Math.max(c.peak, Math.abs(rate));
    }
    function check(kind, t) {
      var c = cur[kind], all = swings[kind].concat(c ? [c] : []).filter(function (x) { return Math.abs(x.a) >= 2; }), four = all.slice(-4); if (four.length < 4) return false;
      if (t - four[0].t0 > P.windowS + P.settleS || t - four[3].t1 > 0.3) return false;
      var net = 0, sum = 0, i; for (i = 0; i < 4; i++) { var a = Math.abs(four[i].a); if (a < P.swing || a > P.swingMax || four[i].peak < P.minRate) return false; if (i && four[i].s === four[i - 1].s) return false; net += four[i].a; sum += a; }
      if (Math.abs(net) > P.back) return false;
      var o = 0; path.forEach(function (p) { if (p.t >= four[0].t0) o += p[kind === "nod" ? "shake" : "nod"]; });
      return o < sum * P.other;
    }
    return {
      /* m {t [s], g: gravity, w: rotation rate rad/s}, in the bud's axes. */
      add: function (m) {
        var dt = last == null ? 0 : m.t - last; last = m.t; if (!(dt > 0) || dt > 0.5) { swings = { nod: [], shake: [] }; cur = { nod: null, shake: null }; return null; }
        var n = Math.sqrt(m.g[0] * m.g[0] + m.g[1] * m.g[1] + m.g[2] * m.g[2]) || 1, u = [-m.g[0] / n, -m.g[1] / n, -m.g[2] / n], w = [m.w[0] / DEG, m.w[1] / DEG, m.w[2] / DEG];
        var v = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], l = [w[0] - v * u[0], w[1] - v * u[1], w[2] - v * u[2]], lm = Math.sqrt(l[0] * l[0] + l[1] * l[1] + l[2] * l[2]);
        // The level axis of the nod is fixed by its first strong moment and dropped after a pause.
        if (lm > P.minRate) { if (!axis || m.t - axisAt > 0.5) axis = [l[0] / lm, l[1] / lm, l[2] / lm]; axisAt = m.t; }
        var nod = axis ? l[0] * axis[0] + l[1] * axis[1] + l[2] * axis[2] : 0;
        path.push({ t: m.t, nod: lm * dt, shake: Math.abs(v) * dt }); while (path.length && m.t - path[0].t > 2.2) path.shift();
        push("nod", nod, dt, m.t); push("shake", v, dt, m.t);
        // Judged as the head comes to rest, so a third nod or a head that keeps moving is not taken for two.
        var speed = Math.sqrt(v * v + lm * lm); quiet = speed < P.minRate ? quiet + dt : 0;
        if (quiet < P.settleS || m.t - lock < P.lockS) return null;
        var g = check("nod", m.t - quiet) ? "nod" : check("shake", m.t - quiet) ? "shake" : null;
        if (g && count(g, m.t) > 4) g = null;
        if (g || quiet > 0.6) { swings = { nod: [], shake: [] }; cur = { nod: null, shake: null }; }
        if (g) { lock = m.t; if (onGesture) onGesture(g); }
        return g;
      }
    };
    function count(kind, t) { return swings[kind].concat(cur[kind] ? [cur[kind]] : []).filter(function (c) { return t - c.t0 < 2.4 && Math.abs(c.a) >= P.swing * 0.7; }).length; }
  }
  return { P: P, detector: detector };
});
