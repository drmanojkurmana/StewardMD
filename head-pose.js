/* head-pose.js: head angles from one AirPod (window.HEAD_POSE). Pure, no DOM.
 * Head frame as at the top of otos-models/vertigo.js: x to the patient's right, y to the nose, z to the crown; a step is {yaw, pitch, body}.
 * An AirPod sits at its own angle in every ear, so two poses give the rotation from bud to head: looking straight ahead, then chin down.
 * Gravity gives every angle except a turn while the patient sits upright. That one comes from the gyroscope, summed about the vertical
 * from the moment of calibration, and it drifts: the screen says so. Once the patient is lying, gravity gives the turn. */
(function (root, factory) { if (typeof module !== "undefined" && module.exports) module.exports = factory(); else root.HEAD_POSE = factory(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var DEG = Math.PI / 180, DOWN = { sitting: [0, 0, -1], supine: [0, -1, 0], prone: [0, 1, 0], "side-right": [1, 0, 0], "side-left": [-1, 0, 0] };
  var MIN_CHIN = 15; // the two poses must differ by this much, or the nose direction is a guess
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function unit(a) { var n = Math.sqrt(dot(a, a)); return n > 1e-6 ? [a[0] / n, a[1] / n, a[2] / n] : null; }
  function angle(a, b) { return Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) / DEG; }
  /* The direction of gravity in the head frame for a manoeuvre step: the same sum as vertigo.js gravity(). */
  function target(step) {
    var b = DOWN[step.body], y = step.yaw * DEG, p = step.pitch * DEG, c = Math.cos(y), s = Math.sin(y), x1 = b[0] * c - b[1] * s, y1 = b[0] * s + b[1] * c, z1 = b[2];
    return [x1, y1 * Math.cos(p) + z1 * Math.sin(p), z1 * Math.cos(p) - y1 * Math.sin(p)];
  }
  /* ahead, chin: gravity in the bud's own axes for the two poses. Returns the calibration or {error}. */
  function calibrate(ahead, chin) {
    var a = unit(ahead), b = unit(chin); if (!a || !b) return { error: "no-signal" };
    var moved = angle(a, b); if (moved < MIN_CHIN) return { error: "chin-more", moved: moved };
    if (moved > 100) return { error: "too-far", moved: moved };
    var z = [-a[0], -a[1], -a[2]], k = dot(b, a), y = unit([b[0] - k * a[0], b[1] - k * a[1], b[2] - k * a[2]]);
    return { x: cross(y, z), y: y, z: z, moved: moved };
  }
  function toHead(cal, v) { return [dot(cal.x, v), dot(cal.y, v), dot(cal.z, v)]; }
  function isLying(g) { return g[2] > -0.5; } // more than about 60 degrees from upright

  /* A running tracker. sample {t [s], g: gravity, w: rotation rate rad/s}, both in bud axes. */
  function tracker(cal) {
    var yaw = 0, last = null, g = null, still = 0, STILL = 6, GAP = 1; // degrees a second; seconds without data
    return {
      add: function (m) {
        var up = unit([-m.g[0], -m.g[1], -m.g[2]]), dt = last == null ? 0 : m.t - last, lost = dt > GAP;
        if (dt > 0 && dt <= GAP) yaw -= dot(m.w, up) * dt / DEG; // turning left is positive about the vertical, so right is minus
        last = m.t; g = toHead(cal, unit(m.g));
        var speed = Math.sqrt(dot(m.w, m.w)) / DEG; still = speed < STILL && !lost ? still + Math.max(0, dt) : 0;
        return { g: g, yaw: yaw, lying: isLying(g), speed: speed, still: still, lost: lost };
      },
      zeroYaw: function () { yaw = 0; }, resetStill: function () { still = 0; }, gravity: function () { return g; }
    };
  }
  /* How far the head is from a step. off: degrees between the two directions of gravity. For a sitting step the turn is added from yaw,
     marked drifting. turn and tilt are the parts a doctor can act on; null where that part has no meaning. */
  function compare(step, now) {
    var tg = target(step), out = { off: angle(tg, now.g), yawFrom: null, turnNow: null, turnTarget: step.yaw, tiltNow: null, tiltTarget: step.pitch };
    if (step.body === "sitting") {
      out.yawFrom = "gyro"; out.turnNow = now.yaw; out.tiltNow = Math.atan2(-now.g[1], -now.g[2]) / DEG;
      out.off = Math.max(out.off, Math.abs(now.yaw - step.yaw));
    } else if (step.body === "supine") {
      out.yawFrom = "gravity"; out.turnNow = Math.atan2(now.g[0], Math.sqrt(now.g[1] * now.g[1] + now.g[2] * now.g[2]) * (now.g[1] > 0 ? -1 : 1)) / DEG;
      if (Math.abs(out.turnNow) < 80) out.tiltNow = Math.atan2(now.g[2], -now.g[1]) / DEG;
    } else out.yawFrom = "gravity";
    return out;
  }
  /* Nose and crown in a y-up room for the 3D ear, from gravity alone (the heading is free). */
  function room(g) {
    var Y = unit([-g[0], -g[1], -g[2]]), ref = Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], k = dot(ref, Y), Z = unit([ref[0] - k * Y[0], ref[1] - k * Y[1], ref[2] - k * Y[2]]), X = cross(Y, Z);
    return { nose: [X[1], Y[1], Z[1]], crown: [X[2], Y[2], Z[2]] };
  }
  return { DEG: DEG, MIN_CHIN: MIN_CHIN, target: target, calibrate: calibrate, toHead: toHead, tracker: tracker, compare: compare, room: room, angle: angle, isLying: isLying };
});
