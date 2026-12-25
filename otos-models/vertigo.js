/* Otós Vertigo Lab model: eye movements worked out from canal physiology, and the debris that causes BPPV as a particle
   in a canal under gravity. Pure logic, no DOM. ES5 UMD. Browser: window.OTOS_MODELS.vertigo.
   Rules: docs/otos/rules-vertigo.md. The clinical truth table (otos/vertigo/truth.json) was written independently and is
   compared with this model row by row in test/otos-vertigo.test.mjs.
   Every direction is the PATIENT'S: h +1 beats to the patient's right, v +1 up, t +1 upper pole of the eye to the
   patient's right ear. toScreen() is the only place that turns them into what an examiner facing the patient sees. */
(function (root, factory) {
  var m = factory();
  if (typeof module === "object" && module.exports) module.exports = m;
  if (root) { root.OTOS_MODELS = root.OTOS_MODELS || {}; root.OTOS_MODELS[m.id] = m; }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  var TESTS = ["dixhallpike-R", "dixhallpike-L", "roll-R", "roll-L", "sit-up", "gaze-centre", "gaze-R", "gaze-L", "impulse-R", "impulse-L", "skew"];
  function sg(side) { return side === "R" ? 1 : -1; }
  function opp(side) { return side === "R" ? "L" : "R"; }

  // Fast phase when a canal is excited: posterior = up with the upper pole to that ear, anterior = down with the upper
  // pole to that ear, horizontal = towards that ear. Inhibition reverses it.
  function excite(canal, side) {
    var s = sg(side);
    return canal === "p" ? { h: 0, v: 1, t: s } : canal === "a" ? { h: 0, v: -1, t: s } : { h: s, v: 0, t: 0 };
  }
  function flip(n) { return { h: -n.h || 0, v: -n.v || 0, t: -n.t || 0 }; }
  function beat(d, lat, dur, strong) { return { present: true, h: d.h, v: d.v, t: d.t, latency: lat, duration: dur, stronger: strong == null ? null : strong }; }
  var QUIET = { present: false, h: 0, v: 0, t: 0, latency: null, duration: null, stronger: null };

  /* nystagmus(condition, side, test): {present, h, v, t, latency [s], duration [s] | "persistent", stronger}. */
  function nystagmus(cond, side, test) {
    var m = /^(dixhallpike|roll|gaze)-(R|L|centre)$/.exec(test), kind = m ? m[1] : test, to = m ? m[2] : null, d;
    if (kind === "impulse" || test === "skew" || /^impulse/.test(test)) return QUIET;
    if (cond === "pc-canal" || cond === "pc-cupula") {
      var cup = cond === "pc-cupula"; d = excite("p", side);
      if (kind === "dixhallpike" && to === side) return beat(d, cup ? [0, 3] : [1, 20], cup ? "persistent" : [5, 60], true);
      if (kind === "sit-up") return beat(flip(d), cup ? [0, 3] : [1, 10], cup ? [5, 60] : [5, 30], false);
      return QUIET;
    }
    if (cond === "ac-canal") { // the anterior canal lies in the plane of the other side's posterior canal
      d = excite("a", side);
      if (kind === "dixhallpike") return beat(d, [1, 20], [5, 60], to !== side);
      if (kind === "sit-up") return beat(flip(d), [1, 10], [5, 30], false);
      return QUIET;
    }
    if (cond === "hc-geo" || cond === "hc-apo") {
      if (kind !== "roll") return QUIET;
      // Free debris runs towards the ampulla (excites) with the bad ear down. Debris on the cupula does the opposite.
      var exc = cond === "hc-geo" ? to === side : to !== side;
      d = excite("h", side);
      return beat(exc ? d : flip(d), cond === "hc-geo" ? [0, 10] : [0, 3], cond === "hc-geo" ? [10, 60] : "persistent", exc);
    }
    if (cond === "neuritis") { // the healthy ear wins: beats away from the bad ear in every position, strongest looking that way
      d = { h: sg(opp(side)), v: 0, t: sg(opp(side)) };
      return beat(d, null, "persistent", kind === "gaze" && to !== "centre" ? to === opp(side) : null);
    }
    if (cond === "central-pica" || cond === "central-aica") {
      var base = cond === "central-pica" ? { h: sg(side), v: 0, t: 0 } : { h: sg(opp(side)), v: 0, t: sg(opp(side)) };
      if (kind === "gaze" && to !== "centre") { // direction changes with gaze: a gaze-holding failure
        if (sg(to) === base.h) return beat(base, null, "persistent", true);
        return beat({ h: sg(to), v: 0, t: 0 }, null, "persistent", false);
      }
      return beat(base, null, "persistent", null);
    }
    if (cond === "central-positional") {
      if (kind === "dixhallpike" || kind === "roll") return beat({ h: 0, v: -1, t: 0 }, [0, 0], "persistent", null);
      if (kind === "gaze" && to !== "centre") return beat({ h: sg(to), v: 0, t: 0 }, null, "persistent", null);
    }
    return QUIET;
  }
  function impulse(cond, side, to) { return (cond === "neuritis" || cond === "central-aica" || cond === "labyrinthitis") && to === side ? "corrective-saccade" : "normal"; }
  function skew(cond) { return cond === "central-pica" || cond === "central-aica"; }
  // HINTS only speaks in continuous vertigo that is still there, with nystagmus (V17).
  function hints(cond, side) {
    var r = nystagmus(cond, side, "gaze-R"), l = nystagmus(cond, side, "gaze-L"), c = nystagmus(cond, side, "gaze-centre");
    if (!c.present) return { valid: false, central: null };
    var normalHit = impulse(cond, side, "R") === "normal" && impulse(cond, side, "L") === "normal", changes = r.h * l.h < 0;
    return { valid: true, normalImpulse: normalHit, directionChanges: changes, skew: skew(cond), central: normalHit || changes || skew(cond) };
  }

  /* Facing the patient, the patient's right is on the examiner's left. rot is degrees-positive clockwise on screen:
     the upper pole moving to the examiner's right. */
  function toScreen(n) { return { x: -n.h || 0, y: -n.v || 0, rot: -n.t || 0 }; }

  /* Eye position at time s after the position is reached: slow drift against the beat, quick reset with it.
     Returns patient-frame {h, v, t} from about -1 to 1 and the envelope amp. */
  function eyeAt(n, s) {
    if (!n.present) return { h: 0, v: 0, t: 0, amp: 0 };
    var lat = n.latency ? Math.min(n.latency[1], (n.latency[0] + n.latency[1]) / 4) : 0, x = s - lat, a;
    if (x < 0) return { h: 0, v: 0, t: 0, amp: 0 };
    if (n.duration === "persistent") a = Math.min(1, x / 0.6);
    else { var dur = Math.min(30, (n.duration[0] + n.duration[1]) / 2.4); a = x > dur ? 0 : Math.min(1, x / 2.5) * Math.pow(1 - x / dur, 0.8); }
    if (n.stronger === false) a *= 0.5;
    var hz = 2.2, p = (x * hz) % 1, w = p < 0.82 ? 0.5 - p / 0.82 : -0.5 + (p - 0.82) / 0.18; // +0.5 to -0.5 slowly, back fast
    return { h: n.h * w * a, v: n.v * w * a, t: n.t * w * a, amp: a };
  }

  /* ---------- debris in a canal ----------
     Head frame: x to the patient's right, y to the nose, z to the crown. A step {yaw, pitch, body} from
     otos/vertigo/manoeuvres.json gives the direction of gravity in that frame. */
  var DEG = Math.PI / 180, BODY = { sitting: [0, 0, -1], supine: [0, -1, 0], prone: [0, 1, 0], "side-right": [1, 0, 0], "side-left": [-1, 0, 0] };
  function gravity(step) {
    var b = BODY[step.body], y = step.yaw * DEG, p = step.pitch * DEG, c = Math.cos(y), s = Math.sin(y);
    var x1 = b[0] * c - b[1] * s, y1 = b[0] * s + b[1] * c, z1 = b[2];             // into the turned head
    return [x1, y1 * Math.cos(p) + z1 * Math.sin(p), z1 * Math.cos(p) - y1 * Math.sin(p)]; // then the extended neck
  }
  var R2 = Math.SQRT1_2, C30 = Math.cos(30 * DEG), S30 = 0.5;
  /* Each canal is an arc p(a) = cos(a) u + sin(a) w in its own plane, from the cupula to the opening into the utricle.
     Right ear; the left is its mirror in x. */
  var CANALS = {
    p: { u: [R2, -R2, 0], w: [0, 0, 1], cupula: -125, exit: 135, rest: -90 },       // lowest part when upright
    h: { u: [1, 0, 0], w: [0, C30, S30], cupula: 120, exit: -140, rest: -75 },      // the back arm holds free debris
    "h-front": { u: [1, 0, 0], w: [0, C30, S30], cupula: 120, exit: -140, rest: 85 } // debris in the front arm, by the cupula
  };
  function axis(canal, side) {
    var c = CANALS[canal], k = sg(side);
    return { u: [c.u[0] * k, c.u[1], c.u[2]], w: [c.w[0] * k, c.w[1], c.w[2]], cupula: c.cupula, exit: c.exit, rest: c.rest };
  }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  // Move the particle under gravity g for sec seconds. st {a: angle in degrees, out: left the canal}. Positive a.move is away from the cupula.
  function settle(canal, side, st, g, sec) {
    var c = axis(canal, side), dir = c.exit > c.cupula ? 1 : -1, a = st.a, out = st.out, dt = 0.05, t;
    for (t = 0; t < sec && !out; t += dt) {
      var r = a * DEG, pull = -Math.sin(r) * dot(g, c.u) + Math.cos(r) * dot(g, c.w);
      a += pull * 22 * dt;
      if ((a - c.cupula) * dir < 6) a = c.cupula + 6 * dir;                       // the cupula closes that end
      if ((a - c.exit) * dir > 0) out = true;
    }
    return { a: a, out: out };
  }
  // Runs a manoeuvre's steps; the head passes smoothly from one position to the next.
  function runSteps(canal, side, steps) {
    var c = axis(canal, side), st = { a: c.rest, out: false }, path = [], g0 = null;
    steps.forEach(function (s) {
      var g = gravity(s), i, k = 8;
      if (g0) for (i = 1; i < k; i++) {
        var f = i / k, v = [0, 1, 2].map(function (j) { return g0[j] * (1 - f) + g[j] * f; }), n = Math.sqrt(dot(v, v)) || 1;
        st = settle(canal, side, st, [v[0] / n, v[1] / n, v[2] / n], 0.25);
      }
      st = settle(canal, side, st, g, s.holdSec);
      path.push({ a: st.a, out: st.out }); g0 = g;
    });
    return { cleared: st.out, end: st.a, path: path };
  }

  return {
    id: "vertigo", kind: "lab", review: "ai_drafted", TESTS: TESTS, CANALS: CANALS,
    nystagmus: nystagmus, impulse: impulse, skew: skew, hints: hints, toScreen: toScreen, eyeAt: eyeAt, excite: excite,
    gravity: gravity, axis: axis, settle: settle, runSteps: runSteps, opp: opp
  };
});
