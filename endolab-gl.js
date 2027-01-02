/* Endoscopy Lab: the 3D view. ES5, raw WebGL 1, no libraries.
   Contract: window.ENDOLAB_GL = { supported(), enabled(), create(canvas) -> view or null } where a view has
   { draw(st, opts), drawDrill(q, opts), overlay(ctx, st, f, o), dispose() }; pure helpers are exported for tests:
   buildScene, wallAt, wallScreen. The view reads the same ENDOLAB_MODEL state as the 2D renderer and changes nothing in it.

   The wall is one tube mesh rebuilt every frame at fixed places along the route (so its folds stay put while the scope
   moves past them), placed with ENDOLAB_MODEL.ringCentre and ringRadius, so what is drawn is what the tap test hits.
   Everything that stands off or sinks into the wall (polyps, ulcers, the papilla, the ileocaecal valve) is one surface
   that grows out of it (growth()): its rim lies on the wall and wears the wall's own colour, and the wall behind it is cut away.
   Screen units: x right, y down, circle of radius 1 = the view; the scene uses y up and z into the lumen, in cm.

   Colour is measured, not chosen: one tissue colour per region, fitted to HyperKvasir, GastroHUN and REAL-Colon frames
   (scripts/endolab-tissue-fit.py) through the same tone curve the shader uses (1 - exp(-light)), so one colour gives the
   burgundy of the far lumen, the salmon of the middle and the cream of the wall beside the lens.

   Flags: smd_endolab3d ("0" or ?endolab3d=0: the 2D drawing). smd_endolab_models "0": the 3D engine from before
   December 2026 (endolab-gl-1.js), which also serves "Earlier look". */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL;
  var TAU = Math.PI * 2;
  var NEAR = 0.3, FAR = 12, STEP = 0.1, NSEG = 96;
  var FLOATS = 26;              // pos3 nrm3 wall4 col4 mat4 les4 tint4
  var MAXV = 30000, MAXI = 180000;
  var NDEC = 10;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function gauss(x, w) { return Math.exp(-(x * x) / (w * w)); }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function clockRad(h) { return (h % 12) / 12 * TAU; }
  function angGap(a, b) { var d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
  function angMask(th, a, half) { var d = Math.abs(angGap(th, a)) / half; return d >= 1 ? 0 : 0.5 + 0.5 * Math.cos(d * Math.PI); }
  function clockMask(th, clock, halfHours) { return angMask(th, clockRad(clock), halfHours / 12 * TAU); }
  function beat(t) { var p = Math.sin(TAU * 1.2 * t); return p > 0 ? p * p * p * p : 0; }
  function breath(t) { return Math.sin(TAU * t / 4.5); }
  function norm(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  // Smooth noise in space, 0 to 1, for shapes built once: two turned copies, so no direction of the grid shows.
  function vn3(x, y, z) {
    return 0.5 * (vnG(0.80 * x + 0.36 * y - 0.48 * z, -0.60 * x + 0.48 * y - 0.64 * z, 0.80 * y + 0.60 * z) + vnG(0.36 * x - 0.80 * y + 0.48 * z + 7.3, 0.48 * x + 0.60 * y + 0.64 * z + 2.1, -0.80 * x + 0.60 * z + 4.7)) * 1.3 - 0.15;
  }
  function vnG(x, y, z) {
    var i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = smooth(x - i), v = smooth(y - j), w = smooth(z - k);
    function h(a, b, c) { return hash((i + a) * 1.13 + (j + b) * 57.31 + (k + c) * 113.7); }
    return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
  }

  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]endolab3d=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_endolab3d") !== "0";
    } catch (e) { return true; }
  }
  function realOn() {
    try { var q = (G.location.search.match(/[?&]endolabreal=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return G.localStorage.getItem("smd_endolab_real") !== "0"; } catch (e) { return true; }
  }

  /* Tissue colours fitted to real frames (see the header), as display colours. */
  var TISSUE = {
    pharynx: [0.97, 0.47, 0.40], oesophagus: [0.94, 0.70, 0.735], stomach: [0.96, 0.555, 0.505], duodenum: [0.97, 0.625, 0.505],
    rectum: [0.97, 0.40, 0.285], colon: [0.97, 0.41, 0.285], flexSpleen: [0.93, 0.405, 0.32], flexLiver: [0.93, 0.40, 0.31], caecum: [0.97, 0.40, 0.25],
    antrum: [0.96, 0.53, 0.455], polyp: [0.95, 0.44, 0.33], adenoma: [0.93, 0.375, 0.285]
  };
  function zoneAt(rt, s) {
    if (rt.id === "colon") return 3;
    if (s < 39.15) return 0;
    return M.segAt(rt, s).pal === "duodenum" ? 2 : 1;
  }
  function segTissue(rt, s) {
    var g = M.segAt(rt, s);
    return g.id === "antrum" || g.id === "pylorus" ? TISSUE.antrum : (rt.id === "ogd" && s >= 39.15 && s < 41 ? TISSUE.stomach : TISSUE[g.pal]);
  }
  var TC = [0, 0, 0];
  // Eased over 1.5 cm where two regions meet, so no ring of changed colour shows (the Z-line is drawn by the shader).
  function tissueAt(rt, s) {
    var a = segTissue(rt, s - 0.75), b = segTissue(rt, s + 0.75), i;
    if (rt.id === "ogd" && s < 39.15) a = b = segTissue(rt, Math.min(s, 38));
    if (a === b) return a;
    var lo = s - 0.75, hi = s + 0.75; for (i = 0; i < 5; i++) { var m = (lo + hi) / 2; if (segTissue(rt, m) === a) lo = m; else hi = m; }
    var k = smooth((s - lo + 0.75) / 1.5); for (i = 0; i < 3; i++) TC[i] = lerp(a[i], b[i], k);
    return TC;
  }

  /* ---------- the wall's shape ----------
     wallAt returns a radius multiplier m (1 = the model's ring radius), crest (0 to 1, how much of a fold this is) and
     valley (0 to 1, how deep in a crease) at s cm along the route and patient-frame angle th (radians, 0 at 12 o'clock,
     clockwise), at time t seconds. */
  var WO = { m: 1, crest: 0, valley: 0 };
  function stomachOpen(s) { return smooth((s - 41.5) / 3.0) * smooth((55 - s) / 3.0); }
  /* The model's radius changes in straight runs with corners; a wall has none. Ratio of the radius averaged over 1.2 cm to the radius itself. */
  var EASE = {};
  function ease(rt, s) {
    var tb = EASE[rt.id], i, j;
    if (!tb) { tb = EASE[rt.id] = []; for (i = 0; i <= (rt.end + 14) * 10; i++) { var a = 0, w = 0; for (j = -6; j <= 6; j++) { var g = 7 - Math.abs(j); a += g * M.radiusAt(rt, Math.max(0, i / 10 + j / 10)); w += g; } tb.push(a / w / M.radiusAt(rt, i / 10)); } }
    var x = clamp(s * 10, 0, tb.length - 1.001); i = Math.floor(x); return lerp(tb[i], tb[i + 1], x - i);
  }
  // The caecal dome: the radius closes on the pole.
  function pole(s) { var u = clamp((s - 89.3) / 2.7, 0, 1); return Math.sqrt(Math.max(0, 1 - u * u)); }
  function nomR(rt, s) { var r = M.radiusAt(rt, s); return rt.id === "colon" && s > 89.3 ? r * Math.max(0.02, pole(s)) : r; }
  /* Extra length along the wall where the tube narrows or widens, so tiles keep their scale where the wall turns to face the
     scope. From the nominal radius only, so it never moves with the scope. Carried in aWall.w as a negative number. */
  var ARC = {};
  function arcOff(rt, s) {
    var tb = ARC[rt.id], d = 0.05, i, n;
    if (!tb) {
      tb = ARC[rt.id] = []; n = Math.ceil((rt.end + 2) / d); var acc = 0, r0 = nomR(rt, 0);
      for (i = 0; i <= n; i++) { var r1 = nomR(rt, i * d), dr = (r1 - r0) / d; if (i) acc += d * (Math.sqrt(1 + dr * dr) - 1); tb.push(acc); r0 = r1; }
    }
    var x = Math.max(0, s / d); i = Math.min(tb.length - 2, Math.floor(x));
    return tb[i] + (tb[i + 1] - tb[i]) * Math.min(1, x - i);
  }
  // Edge of a flat slit (half width a, half height b) at angle th from 12 o'clock.
  function slitR(th, a, b) { var c = Math.cos(th) / b, s = Math.sin(th) / a; return 1 / Math.sqrt(c * c + s * s); }
  var PLATE = 13.4;             // where the larynx and the closed hypopharynx face the scope
  var THROAT = 1.5;             // how much wider the space in front of the larynx is than the pipe above it
  var bare = false;             // over a video frame the folds are the video's own: growths stand on a plain tube
  /* The colon's folds at s, th: [radius multiplier, crest]. They depend only on the patient and the air, so the mesh keeps the
     rings it has worked out (foldRing) and only what moves is worked out every frame. */
  var FO = [1, 0], NOFOLD = [1, 0];
  function colonFolds(rt, seg, s, th, air, seed) {
    var m = 1, crest = 0, i, j, k, d, n;
    if (seg.id === "rectum") {
      // Valves of Houston: three half-moon shelves on alternating sides.
      var vs = [[5, 3], [8, 9], [11, 3]];
      for (i = 0; i < 3; i++) {
        d = s - vs[i][0] + 0.25 * Math.cos(th - clockRad(vs[i][1]));
        k = gauss(d, d < 0 ? 0.42 : 0.2) * clockMask(th, vs[i][1], 4.8); m *= 1 - 0.52 * k; crest = Math.max(crest, k);
      }
    } else if (seg.foldKind === "haustra") {
      /* Haustral folds: three crescents to a round, staggered along the bowel; in the transverse colon they line the
         three flat sides of the triangle. Each is a rounded lip, steeper behind, with a shallow pouch before it. */
      var ends = smooth((s - seg.from) / 0.8) * smooth((seg.to - s) / 0.8), fh = 0.42 * (1.25 - 0.5 * air) * ends;   // eased out where two segments meet
      for (j = 0; j < 3; j++) {
        var hp = (s - seg.from) / seg.folds - j / 3, h0 = Math.floor(hp);
        for (n = 0; n < 2; n++) {
          var hk = h0 + n, ph0 = hash(17 * hk + j * 31 + seg.from + seed);
          var a0 = seg.shape === "tri" ? 0.914 + j * TAU / 3 : j * TAU / 3 + hash(hk * 3 + j + seg.from) * 0.9;
          var u = Math.cos(th - a0), lip = (hp - hk) * seg.folds + 0.19 * Math.sin(th - a0) + 0.28 * (1 - u) + 0.18 * (ph0 - 0.5);
          if (lip > 0.6 || lip < -1.8) continue;
          var broad = smooth((u + 0.42) / 1.32);
          k = gauss(lip, lip < 0 ? 0.27 : 0.15) * broad * (0.86 + 0.36 * ph0);
          m *= 1 + 0.08 * ends * broad * gauss(lip + 0.6, 0.34); m *= 1 - fh * k; crest = Math.max(crest, k * ends);
        }
      }
      // Low secondary folds, thin arcs between the big ones.
      d = s / 0.62; i = Math.round(d); d = (d - i) * 0.62 + 0.10 * Math.sin(2 * th + i * 1.7);
      k = gauss(d, 0.12) * angMask(th, hash(i * 1.7 + 5) * TAU, 1.0 + 0.8 * hash(i + 9)) * ends;
      m *= 1 - 0.055 * k; crest = Math.max(crest, 0.4 * k);
    } else if (seg.id === "caecum" && s < 89.3) {
      // The fold that carries the ileocaecal valve, and one across from it.
      d = s - 88.45 - 0.35 * (1 - Math.cos(th - clockRad(9)));
      k = gauss(d, d < 0 ? 0.42 : 0.24) * clockMask(th, 9, 4.6); m *= 1 - 0.20 * k; crest = Math.max(crest, 0.7 * k);
      d = s - 87.2 - 0.3 * (1 - Math.cos(th - clockRad(3))); k = gauss(d, d < 0 ? 0.3 : 0.17) * clockMask(th, 3, 3.6); m *= 1 - 0.24 * k; crest = Math.max(crest, k);
    }
    if (s > 88.4) {   // the three taeniae run together on the pole as low bands
      k = Math.pow(0.5 + 0.5 * Math.cos(3 * th + 1.3 * Math.sin(th + 0.6 + 0.5 * (s - 90)) + 0.8 * (s - 90) - 0.7), 2.4) * smooth((s - 88.6) / 1.4) * (0.65 + 0.35 * Math.sin(th + 2.2)); m *= 1 - 0.15 * k; crest = Math.max(crest, 0.45 * k);
    }
    FO[0] = m; FO[1] = crest; return FO;
  }
  // Lesions flatten the folds they lie across: how much of a fold is left at s, th (1 = all).
  var calm = [];
  function foldLeft(s, th) {
    var k = 1; for (var i = 0; i < calm.length; i++) { var c = calm[i], dx = (s - c.s) / c.R; if (dx > 2.6 || dx < -2.6) continue; var dy = angGap(th, c.th) * c.rad / c.R, e = dx * dx + dy * dy; k *= 1 - Math.exp(-e * e * 0.12); }
    return k;
  }
  var RINGS = {}, RINGK = "", RINGN = 0;
  function foldRing(st, s, cols) {
    var air = Math.round(clamp(st.air, 0, 1) * 40) / 40, key = (st.seed || 1) + "|" + air + "|" + cols, id = Math.round(s * 1000);
    if (key !== RINGK || RINGN > 1400) { RINGS = {}; RINGK = key; RINGN = 0; }
    var g = RINGS[id]; if (g) return g;
    var rt = M.ROUTES.colon, seg = M.segAt(rt, s); g = RINGS[id] = new Float32Array(cols * 2); RINGN++;
    for (var j = 0; j < cols; j++) { var f = colonFolds(rt, seg, s, j / (cols - 1) * TAU, air, st.seed || 1); g[j * 2] = f[0]; g[j * 2 + 1] = f[1]; }
    return g;
  }
  // pre (optional): the colon's folds for this point, already worked out.
  function wallAt(st, s, th, t, out, pre, pi) {
    out = out || WO;
    if (bare) { out.m = ease(M.ROUTES[st.routeId], s); out.crest = out.valley = 0; return out; }
    var rt = M.ROUTES[st.routeId], seg = M.segAt(rt, s), air = clamp(st.air, 0, 1), z = s - st.s;
    var m = ease(rt, s), crest = 0, valley = 0, k, d, mask, i, j;
    var near = smooth((z - 0.3) / 0.9);       // no fold on the nearest rings, which must fill the view
    if (rt.id === "ogd") {
      m *= 1 + 0.018 * Math.sin(5 * th + s * 0.7) + 0.012 * Math.sin(3 * th - s * 1.3);
      // The pharynx draws in towards the larynx, so the wall runs smoothly into the plate that faces the scope (buildLarynx).
      // It is a wide space, not a pipe: it opens below the tongue, so the larynx fills the view as it does in life.
      if (s < PLATE && throatOn(st)) { k = smooth((s - 7.4) / (RIM - 7.5)); m = lerp(m * (1 + 0.6 * k), rimAt(th) / Math.max(0.01, M.ringRadius(st, Math.max(z, 0.05), s) * Math.max(z, 0.05)), k); }
      else if (s < PLATE) { k = Math.max(0, (s - PLATE + 2.4) / 1.923); m *= (1 + THROAT * smooth((s - 8.4) / 3.6)) * (1 - 0.14 * k * k); }
      if (s > PLATE - 0.2 && s < 20.5) {
        // Hypopharynx into the upper sphincter: a flat slit from side to side that the tip and a little air part.
        k = smooth((s - PLATE + 0.2) / 0.4) * smooth((20.5 - s) / 2.0) * smooth((z - 0.35) / 1.1);
        m = lerp(m, Math.min(1, slitR(th, 0.40, 0.03 + 0.05 * air) / (M.radiusAt(rt, s) * (0.45 + 0.55 * air))), k); valley = Math.max(valley, 0.35 * k);
      }
      if (s > 18.5 && s < 39.6) {
        // Air holds the oesophagus round; without it, it falls into lengthwise folds that meet in the middle.
        var soft = smooth((s - 18.5) / 2) * smooth((39.6 - s) / 0.8), shut = 1 - smooth((air - 0.12) / 0.42);
        // Three broad folds of unequal width and depth press together, so the lumen is a small uneven cleft, off the middle, with a
        // narrow crease running out between each pair. Along the wall the folds wander and one gives way to the next.
        var turn = th + 0.28 * Math.sin(s * 0.47) + 0.04 * breath(t), fa = 3 * turn + 1.25 * Math.sin(turn + 0.9) + 0.95 * Math.sin(2 * turn + 2.2 + 0.5 * s) + 0.35 * Math.sin(1.3 * s);
        var wv = 0.5 + 0.5 * Math.cos(fa), cre = Math.pow(1 - wv, 4.5) * (0.55 + 0.45 * Math.sin(turn + 2.6 + 0.3 * s)), big = 0.80 + 0.20 * Math.sin(turn + 1.1 + 0.4 * s);
        k = 1 - cre;
        var fold = soft * smooth((z - 0.12) / 0.55), pinch = soft * smooth((z + 0.1) / 1.5);
        m *= 1 - shut * (fold * 0.26 * big * k + pinch * 0.62 * big * (0.55 + 0.45 * k)) - (1 - shut) * fold * (0.045 * Math.pow(0.5 + 0.5 * Math.cos(5 * turn + 0.85 * Math.sin(2 * th + 0.6 * s)), 1.4) + 0.05 * Math.sin(th - 0.67 * s));
        m *= 1 + shut * pinch * 0.16 * Math.cos(th - 2.2 - 0.3 * s);
        crest = Math.max(crest, fold * shut * k * 0.5); valley = Math.max(valley, fold * shut * cre * 0.8);
        // Primary peristalsis: a ring of contraction runs down every 9 seconds.
        var ph = (t % 9) / 4;
        if (ph < 1) { k = gauss(s - (19 + ph * 20.5), 1.1) * (1 - 0.55 * air); m *= 1 - 0.30 * k * near; crest = Math.max(crest, 0.5 * k); }
        // The aorta presses on the left wall at about 25 cm and the left atrium on the front wall at about 32 cm.
        m *= 1 - 0.075 * gauss(s - 25, 1.4) * clockMask(th, 9.5, 2) * (0.35 + 0.65 * beat(t));
        m *= 1 - 0.055 * gauss(s - 32, 1.2) * clockMask(th, 12, 2.5) * (0.4 + 0.6 * beat(t - 0.12));
      }
      if (s > 37.6 && s < 43.5) {
        // The junction: the wall turns in to a pucker, pleats running into it; the tip parts it and air eases it.
        var rel = 1 - smooth((st.s - 38.7) / 1.6), les = smooth((s - 38.0) / 1.9) * smooth((43.4 - s) / 1.9) * rel * smooth((z - 0.05) / 0.5);
        if (les > 0.001) {
          var fa = 5 * th + 1.5 * Math.sin(th + 0.9) + 0.8 * Math.sin(2 * th + 2.1) + 0.35 * Math.sin(1.3 * s), pl = 0.5 + 0.5 * Math.cos(fa);
          var wid = 0.90 - 0.10 * air;
          m *= 1 - les * wid; m *= 1 + 0.26 * smooth((les - 0.25) / 0.5) * (Math.pow(pl, 0.6) - 0.6) * (1 - 0.5 * les);
          crest = Math.max(crest, les * pl * 0.4); valley = Math.max(valley, smooth((les - 0.3) / 0.6) * Math.pow(1 - pl, 3) * 0.85);
        }
        if (s > 39.5) m *= 1 + 0.58 * gauss(s - 40.9, 1.0) * smooth((st.s - 39.0) / 1.3) * smooth((z - 0.12) / 0.4);
      }
      k = gauss(s - 40.5, 0.55); if (k > 0.001) m *= 1 - 0.12 * k * (0.72 + 0.28 * breath(t));   // the diaphragm, moving with breathing
      if (s > 40.6 && s < 56) {
        // The body is a cavity: it opens past the cardia, the greater curve (7 o'clock) furthest, and narrows into the antrum.
        var cav = stomachOpen(s), ends = smooth((s - 41.2) / 1.6) * smooth((54.5 - s) / 2.0), full = clamp(1.5 - air, 0.45, 1);
        m *= 1 + cav * (0.45 + 0.75 * clockMask(th, 7, 4.5));
        // Thick rugae run along the greater curve, still there with air in; tortuous thinner ones lie between them.
        // Their course is bent by slow waves that never repeat together, and here and there one fold runs out and its neighbours close up.
        var wob = 0.15 * Math.sin(2 * th + 0.83 * s + 1.0) + 0.11 * Math.sin(3 * th - 1.31 * s + 2.3) + 0.07 * Math.sin(th + 2.17 * s + 0.4), die = 0.40 + 0.60 * smooth((0.62 + 0.30 * Math.sin(3 * th + 1.13 * s + 0.7) + 0.22 * Math.sin(5 * th - 1.9 * s)) / 0.45);
        k = ruga(9 * th + 6.0 * wob + 0.9 * Math.sin(s * 1.25 + 2 * th));
        mask = clockMask(th, 6.6, 5.7) * ends * full * die * near; mask = Math.min(1, mask * 1.25);
        m *= 1 - 0.38 * (k - 0.35) * mask; crest = Math.max(crest, smooth((k - 0.45) / 0.5) * mask);
        valley = Math.max(valley, Math.pow(1 - k, 1.4) * mask * smooth((z - 0.4) / 1.0));
        // Angulus: the arch of the lesser curve between body and antrum.
        k = gauss(s - 53, 0.55) * clockMask(th, 12, 3.6); m *= 1 - 0.4 * k; crest = Math.max(crest, k);
      }
      if (s > 54 && s < 61.6) {
        // Antral waves run towards the pylorus; soft folds gather and run into it.
        var ap = (t % 7) / 2.6;
        if (ap < 1) { k = gauss(s - (54.5 + ap * 6.6), 0.9); m *= 1 - 0.22 * k * near; crest = Math.max(crest, k * 0.5); }
        if (s > 57.6) {
          var pr = 0.5 + 0.5 * Math.cos(5 * th + 1.7 * Math.sin(th + s * 0.9) + 0.9 * Math.sin(2 * th + s * 0.8) + 0.9);
          k = Math.pow(pr, 3) * (0.55 + 0.45 * Math.sin(3 * th + 1.7)) * smooth((s - 57.6) / 1.6) * smooth((61.3 - s) / 0.5) * near;
          m *= 1 - 0.13 * k; crest = Math.max(crest, 0.6 * k); valley = Math.max(valley, Math.pow(1 - pr, 4) * 0.22 * smooth((s - 58.4) / 1.6) * smooth((61.5 - s) / 0.6) * near);
        }
      }
      if (s > 60.4 && s < 63.2) {
        // The pylorus opens as each antral wave arrives, then closes. Its rim is uneven, as muscle is.
        var open = 0.55 + 0.45 * (0.5 + 0.5 * Math.cos(TAU * ((t % 7) / 7 - 0.42)));
        k = gauss(s - 61.75, 0.6);
        m *= lerp(1, open * (1 + 0.13 * Math.sin(2 * th + 0.8) + 0.06 * Math.sin(3 * th + 2.0)), k);
        valley = Math.max(valley, k * 0.35);
      }
      if (s > 65.0) {
        // Circular folds of the duodenum: thin shelves, each most of the way round, each a little off the next.
        for (j = -1; j <= 1; j++) {
          var fk = Math.round((s - 66) / 0.92) + j; if (fk < 0) continue;
          d = s - 66 - fk * 0.92 - (hash(fk + 3) - 0.5) * 0.35 - 0.16 * Math.sin(th + fk * 2.1);
          mask = smooth((0.5 + 0.5 * Math.cos(angGap(th, hash(fk + 7) * TAU)) - 0.08) / 0.3);
          k = gauss(d, d < 0 ? 0.20 : 0.13) * mask * smooth((z - 0.55) / 0.7) * (1 - gauss(s - 70.5, 1.0) * smooth(1.6 * clockMask(th, 9, 3.4)));
          m *= 1 - (0.23 + 0.13 * hash(fk + 11)) * k; crest = Math.max(crest, k);
        }
      }
    } else {
      var wTri = smooth((s - 53.0) / 1.8) * smooth((87.0 - s) / 1.8);
      m *= 1 + 0.13 * wTri * Math.cos(3 * th + 0.4) + (1 - wTri) * near * (0.035 * Math.sin(2 * th + s * 0.4) + 0.025 * Math.sin(3 * th - s * 0.9));
      var plain = st.snare && st.snare.phase && Math.abs(s - M.SITES[st.snare.site].at) < 0.86;   // the therapy field has its own shape
      var fo = pre || (plain ? NOFOLD : colonFolds(rt, seg, s, th, Math.round(air * 40) / 40, st.seed || 1)), fi = pre ? pi * 2 : 0;
      if (calm.length) near *= foldLeft(s, th);
      m *= 1 + (fo[fi] - 1) * near; crest = Math.max(crest, fo[fi + 1] * near);
      if (s > 89.3) m *= pole(s);   // the caecal pole: a dome
    }
    if (st.snare && st.snare.phase) {
      var q = st.snare, site = M.SITES[q.site], at = site.at, dz = s - at;
      if (Math.abs(dz) < 1.85) {
        var r0 = M.ringRadius(st, at - st.s, at) * (at - st.s);
        var arc = angGap(th, Math.PI), local = -arc * r0;
        var fx = local / (0.062 * site.span), fy = dz / 0.062;
        var blend = smooth((1.85 - Math.abs(dz)) / 0.98);
        var sweep = dz - 0.62 - site.skew * Math.sin(arc * 2);
        var ridge = gauss(sweep, 0.21) * (0.62 + 0.38 * Math.cos(arc + site.angle));
        var contour = 1 - site.fold * ridge + 0.11 * Math.sin(2 * arc + site.angle + dz * 0.9)
          + 0.055 * Math.sin(3 * arc + site.angle * 5 + dz * 1.6) + 0.023 * Math.cos(6 * arc + dz * 3.2);
        contour += M.outline(q.site, arc + dz * 0.47) * gauss(dz - 0.64, 0.62);
        m = lerp(m, contour, blend);
        crest = lerp(crest, Math.max(crest * 0.3, ridge), blend);
        if (Math.abs(fx) < 12 && Math.abs(fy) < 12) {
          var shift = M.patchHeight(q.patch, fx, fy) + M.cushion(q, fx, fy);
          for (var ci = 0; ci < q.clips.length; ci++) {
            var clip = q.clips[ci];
            if (clip.span > 3) shift += 0.078 * gauss(fx - clip.x, 1.3) * gauss(fy, 3.6);
          }
          m -= shift / Math.max(0.2, M.ringRadius(st, s - st.s, s) * (s - st.s));
        }
      }
    } else if (st.snare) { k = smooth((1.55 - Math.abs(s - st.findings[0].at)) / 0.65); m = lerp(m, 1, k); crest *= 1 - k; }
    out.m = m; out.crest = crest; out.valley = valley;
    return out;
  }

  /* Screen point (model units, as model.project) of the shaped wall at s, th. */
  function wallScreen(st, s, th, t, sway) {
    var z = s - st.s, c = M.ringCentre(st, z), r = M.ringRadius(st, z, s);
    var w = wallAt(st, s, th, t), a = th + M.twist(st);
    var sy = sway * Math.min(1, z / 3);
    return { x: c.x + Math.sin(a) * r * w.m, y: c.y + sy - Math.cos(a) * r * w.m, z: z, cx: c.x, cy: c.y + sy, r: r, m: w.m, crest: w.crest };
  }

  /* ---------- mesh building ---------- */
  function Buf() { this.v = new Float32Array(MAXV * FLOATS); this.i = new Uint16Array(MAXI); this.nv = 0; this.ni = 0; }
  Buf.prototype.reset = function () { this.nv = 0; this.ni = 0; };
  Buf.prototype.vert = function (px, py, pz, nx, ny, nz, w0, w1, w2, w3, c0, c1, c2, c3, m0, m1, m2, m3) {
    if (this.nv >= MAXV) return -1;
    var o = this.nv * FLOATS, v = this.v;
    v[o] = px; v[o + 1] = py; v[o + 2] = pz; v[o + 3] = nx; v[o + 4] = ny; v[o + 5] = nz;
    v[o + 6] = w0; v[o + 7] = w1; v[o + 8] = w2; v[o + 9] = w3;
    v[o + 10] = c0; v[o + 11] = c1; v[o + 12] = c2; v[o + 13] = c3;
    v[o + 14] = m0; v[o + 15] = m1; v[o + 16] = m2; v[o + 17] = m3;
    for (var k = 18; k < 26; k++) v[o + k] = 0;
    return this.nv++;
  };
  // The lesion side of the vertex just added: surface coordinates, height, how much lesion (0 wall, 1 lesion); colour, pattern.
  Buf.prototype.les = function (u, v, h, w, r, g, b, p) {
    if (!this.nv) return; var o = (this.nv - 1) * FLOATS + 18, a = this.v;
    a[o] = u; a[o + 1] = v; a[o + 2] = h; a[o + 3] = w; a[o + 4] = r; a[o + 5] = g; a[o + 6] = b; a[o + 7] = p;
  };
  Buf.prototype.tri = function (a, b, c) { if (this.ni + 3 > MAXI || a < 0 || b < 0 || c < 0) return; var i = this.i; i[this.ni++] = a; i[this.ni++] = b; i[this.ni++] = c; };
  // Grid of (rows x cols) vertices from base, quads joined. skip (optional, one flag per vertex): a triangle all of whose corners are flagged is left out.
  Buf.prototype.grid = function (base, rows, cols, skip) {
    for (var r = 0; r < rows - 1; r++) for (var c = 0; c < cols - 1; c++) {
      var k = r * cols + c, a = base + k, b = a + 1, d = a + cols, e = d + 1;
      if (!(skip && skip[k] && skip[k + cols] && skip[k + 1])) this.tri(a, d, b);
      if (!(skip && skip[k + 1] && skip[k + cols] && skip[k + cols + 1])) this.tri(b, d, e);
    }
  };
  // Recompute normals of a grid from its positions. inward: {wrap, x, y, z}: face the point given; or {wrap, sign}: one side all over.
  Buf.prototype.gridNormals = function (base, rows, cols, inward) {
    var v = this.v;
    if (base + rows * cols > this.nv) return;
    function P(r, c) { return (base + r * cols + c) * FLOATS; }
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var r0 = Math.max(0, r - 1), r1 = Math.min(rows - 1, r + 1);
      var c0 = c - 1, c1 = c + 1;
      if (c0 < 0) c0 = inward.wrap ? cols - 2 : 0;
      if (c1 > cols - 1) c1 = inward.wrap ? 1 : cols - 1;
      var a = P(r1, c), b = P(r0, c), e = P(r, c1), f = P(r, c0), o = P(r, c);
      var ux = v[a] - v[b], uy = v[a + 1] - v[b + 1], uz = v[a + 2] - v[b + 2];
      var wx = v[e] - v[f], wy = v[e + 1] - v[f + 1], wz = v[e + 2] - v[f + 2];
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (inward.sign) {
        if (l < 1e-12) { var pr = P(r ? r - 1 : 1, c); nx = v[pr + 3] * inward.sign; ny = v[pr + 4] * inward.sign; nz = v[pr + 5] * inward.sign; l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; }
        l *= inward.sign; v[o + 3] = nx / l; v[o + 4] = ny / l; v[o + 5] = nz / l; continue;
      }
      if (l < 1e-9) { nx = -v[o]; ny = -v[o + 1]; nz = -v[o + 2]; l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; }
      nx /= l; ny /= l; nz /= l;
      var ix = inward.x(r, c) - v[o], iy = inward.y(r, c) - v[o + 1], iz = inward.z(r, c) - v[o + 2];
      if (nx * ix + ny * iy + nz * iz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      v[o + 3] = nx; v[o + 4] = ny; v[o + 5] = nz;
    }
  };
  var TOLENS = { wrap: true, x: function () { return 0; }, y: function () { return 0; }, z: function () { return 0; } };

  /* A tube along path(u), u 0 to 1: tools, wires and the arterial jet. thick may be a function of u; flat (optional) squashes it. */
  function sweep(B, path, count, thick, zone, col, sides, flat) {
    var start = B.nv, NS = sides || 8, up = [0.13, 0.97, 0.21];
    for (var k = 0; k <= count; k++) {
      var u = k / count, c = path(u), l = path(Math.max(0, u - 0.1 / count)), d = path(Math.min(1, u + 0.1 / count)), r = typeof thick === "function" ? thick(u) : thick;
      var axis = norm([d[0] - l[0], d[1] - l[1], d[2] - l[2]]), b = norm(cross(axis, up)), n = cross(b, axis);
      for (var j = 0; j <= NS; j++) {
        var cu = Math.cos(j * TAU / NS), cv = Math.sin(j * TAU / NS), f = flat || 1;
        var nx = b[0] * cu * f + n[0] * cv, ny = b[1] * cu * f + n[1] * cv, nz = b[2] * cu * f + n[2] * cv, nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        B.vert(c[0] + (b[0] * cu + n[0] * cv * f) * r, c[1] + (b[1] * cu + n[1] * cv * f) * r, c[2] + (b[2] * cu + n[2] * cv * f) * r, nx / nl, ny / nl, nz / nl,
          u * 3, j / NS, 0, 1, col ? col[0] : 1, col ? col[1] : 1, col ? col[2] : 1, 1, 0, 0, zone, r);
      }
    }
    B.grid(start, count + 1, NS + 1);
  }

  /* A frame on the wall at s, th: origin, along-bowel tangent, across, and inward normal, in scene units. */
  function wallFrame(st, s, th, t, sway) {
    var p = wallScreen(st, s, th, t, sway), q = wallScreen(st, s + 0.06, th, t, sway);
    var o = [p.x * p.z, -p.y * p.z, p.z], o2 = [q.x * q.z, -q.y * q.z, q.z];
    var cIn = [p.cx * p.z, -p.cy * p.z, p.z];
    var n = norm([cIn[0] - o[0], cIn[1] - o[1], cIn[2] - o[2]]);
    var tS = norm([o2[0] - o[0], o2[1] - o[1], o2[2] - o[2]]);
    var b = norm(cross(n, tS)); tS = norm(cross(b, n));
    return { o: o, n: n, tS: tS, b: b, p: p, worldPerScreen: p.z };
  }

  /* ---------- growths: surfaces that grow out of the wall ----------
     A shape is built once in wall coordinates, in units of the lesion's radius: x along the bowel, y across it, h off the
     wall. Rows run from the rim (on the wall) to the middle, so one skin covers the wall, the neck and the head with no join. */
  function curve(P, u) {   // Catmull-Rom through [radius, height] points
    var n = P.length - 1, x = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i;
    var a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)], o = [0, 0];
    for (var k = 0; k < 2; k++) o[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
    return o;
  }
  var SHAPES = {}, SHAPEN = 0;
  /* o: rows, cols, at(u, a) -> [x, y, h], skin(u, a, x, y, h) -> [r, g, b, pattern, lesion 0..1, light 0..1], cut: radius of the wall cut away. */
  function shape(key, o) {
    var g = SHAPES[key]; if (g) return g;
    if (++SHAPEN > 40) { SHAPES = {}; SHAPEN = 1; }
    var nr = o.rows, nc = o.cols, n = nr * nc, r, c, k;
    g = SHAPES[key] = { nr: nr, nc: nc, cut: o.cut, reach: 0, p: new Float32Array(n * 3), s: new Float32Array(n * 6) };
    for (r = 0; r < nr; r++) for (c = 0; c < nc; c++) {
      var u = r / (nr - 1), a = (c % (nc - 1)) / (nc - 1) * TAU, q = o.at(u, a); k = r * nc + c;
      if (r === nr - 1) q = o.at(1, 0);
      g.p[k * 3] = q[0]; g.p[k * 3 + 1] = q[1]; g.p[k * 3 + 2] = q[2]; g.reach = Math.max(g.reach, Math.abs(q[0]));
      var s = o.skin(u, a, q[0], q[1], q[2]); for (var i = 0; i < 6; i++) g.s[k * 6 + i] = s[i];
    }
    return g;
  }
  /* Put shape g on the wall at s, th with radius R (scene units). fine: pattern repeats per cm. */
  function growth(B, st, g, s, th, R, t, sway, fine, rot) {   // rot: [cos, sin] turns it in the plane of the wall
    var rt = M.ROUTES[st.routeId], z = s - st.s, rad = M.ringRadius(st, z, s) * z, tw = M.twist(st), base = B.nv;
    if (base + g.nr * g.nc > MAXV) return;
    var F = wallFrame(st, s, th, t, sway), n = F.n, tS = F.tS, q = wallScreen(st, s, th - 0.05, t, sway);
    var bt = [q.x * q.z - F.o[0], -q.y * q.z - F.o[1], q.z - F.o[2]], d = bt[0] * n[0] + bt[1] * n[1] + bt[2] * n[2], e = bt[0] * tS[0] + bt[1] * tS[1] + bt[2] * tS[2];
    bt = norm([bt[0] - n[0] * d - tS[0] * e, bt[1] - n[1] * d - tS[1] * e, bt[2] - n[2] * d - tS[2] * e]);
    var hc = cross(tS, bt), hand = hc[0] * n[0] + hc[1] * n[1] + hc[2] * n[2] > 0 ? 1 : -1, tint = tissueAt(rt, s).slice();
    for (var k = 0; k < g.nr * g.nc; k++) {
      var x = g.p[k * 3] * R, y = g.p[k * 3 + 1] * R, h = g.p[k * 3 + 2] * R; if (rot) { var x0 = x; x = x0 * rot[0] - y * rot[1]; y = x0 * rot[1] + y * rot[0]; }
      var sa = s + x, ta = th - y / Math.max(rad, 0.2);
      var p = wallScreen(st, Math.max(sa, st.s + 0.1), ta, t, sway), a = ta + tw, f = smooth((g.p[k * 3 + 2] - 0.25) / 0.6), m = k * 6, w = g.s[m + 4];
      h -= 0.014 * (1 - smooth(Math.floor(k / g.nc) / 3));   // the very rim dips under the wall, so no edge can show
      var px = p.x * p.z - h * Math.sin(a), py = -p.y * p.z - h * Math.cos(a), pz = p.z;
      if (f > 0) {
        px = lerp(px, F.o[0] + tS[0] * x + bt[0] * y + n[0] * h, f); py = lerp(py, F.o[1] + tS[1] * x + bt[1] * y + n[1] * h, f); pz = lerp(pz, F.o[2] + tS[2] * x + bt[2] * y + n[2] * h, f);
      }
      B.vert(px, py, Math.max(pz, 0.06), 0, 0, 1, sa, ta, nomR(rt, sa), -arcOff(rt, sa), tint[0], tint[1], tint[2], g.s[m + 5], p.crest, rt.id === "colon" ? M.obscured(st, s) * (1 - w) : 0, zoneAt(rt, sa), rad);
      B.les(g.p[k * 3] * R * fine, g.p[k * 3 + 1] * R * fine, g.p[k * 3 + 2] * R * fine, w, g.s[m], g.s[m + 1], g.s[m + 2], g.s[m + 3]);
    }
    if (B.nv < base + g.nr * g.nc) return;
    B.gridNormals(base, g.nr, g.nc, { wrap: true, sign: -hand });
    // One normal for the middle point, shared by the whole last row.
    var v = B.v, o0 = (base + (g.nr - 1) * g.nc) * FLOATS, N = [0, 0, 0], c, j;
    for (c = 0; c < g.nc - 1; c++) for (j = 0; j < 3; j++) N[j] += v[o0 - (g.nc - c) * FLOATS + 3 + j];
    N = norm(N); for (c = 0; c < g.nc; c++) for (j = 0; j < 3; j++) v[o0 + c * FLOATS + 3 + j] = N[j];
    // The rim takes the wall's own normal, measured over the same steps as the wall mesh, so light crosses the join unbroken.
    var ds = STEP, da = TAU / NSEG;
    for (c = 0; c < g.nc; c++) {
      var wa = v[(base + c) * FLOATS + 6], wt = v[(base + c) * FLOATS + 7], q4 = [[ds, 0], [-ds, 0], [0, da], [0, -da]].map(function (e2) { var w2 = wallScreen(st, Math.max(wa + e2[0], st.s + 0.1), wt + e2[1], t, sway); return [w2.x * w2.z, -w2.y * w2.z, w2.z]; });
      N = norm(cross([q4[0][0] - q4[1][0], q4[0][1] - q4[1][1], q4[0][2] - q4[1][2]], [q4[2][0] - q4[3][0], q4[2][1] - q4[3][1], q4[2][2] - q4[3][2]]));
      if (N[0] * n[0] + N[1] * n[1] + N[2] * n[2] < 0) N = [-N[0], -N[1], -N[2]];
      for (k = 0; k < 6 && k < g.nr; k++) { var o1 = (base + k * g.nc + c) * FLOATS + 3, f1 = 1 - smooth(k / 6), M3 = norm([lerp(v[o1], N[0], f1), lerp(v[o1 + 1], N[1], f1), lerp(v[o1 + 2], N[2], f1)]); v[o1] = M3[0]; v[o1 + 1] = M3[1]; v[o1 + 2] = M3[2]; }
    }
    B.grid(base, g.nr, g.nc);
  }

  /* Paris polyps. Profiles run from the wall inwards: [distance from the axis, height]. */
  var PROFILE = {
    Is: [[1.75, 0], [1.42, 0.012], [1.17, 0.055], [1.03, 0.14], [0.97, 0.27], [0.86, 0.42], [0.69, 0.56], [0.47, 0.66], [0.24, 0.715], [0, 0.73]],
    Isp: [[1.6, 0], [1.25, 0.015], [0.95, 0.06], [0.74, 0.17], [0.64, 0.33], [0.68, 0.49], [0.9, 0.63], [1.05, 0.86], [1.03, 1.14], [0.84, 1.41], [0.5, 1.6], [0.2, 1.66], [0, 1.67]],
    Ip: [[1.5, 0], [1.05, 0.02], [0.72, 0.08], [0.50, 0.22], [0.38, 0.46], [0.33, 0.76], [0.33, 1.02], [0.42, 1.17], [0.72, 1.22], [0.92, 1.42], [0.98, 1.74], [0.92, 2.08], [0.74, 2.36], [0.46, 2.55], [0.2, 2.62], [0, 2.63]],
    IIa: [[1.6, 0], [1.3, 0.008], [1.1, 0.03], [1.0, 0.10], [0.95, 0.17], [0.84, 0.215], [0.62, 0.225], [0.35, 0.23], [0, 0.23]],
    IIb: [[1.5, 0], [1.2, 0.0], [1.0, 0.004], [0.7, 0.008], [0.35, 0.01], [0, 0.01]],
    // 0-III: a deep excavation in a heaped-up, rolled edge.
    III: [[1.8, 0], [1.5, 0.02], [1.28, 0.12], [1.12, 0.25], [0.97, 0.28], [0.85, 0.20], [0.76, 0.02], [0.68, -0.16], [0.5, -0.24], [0.25, -0.27], [0, -0.27]],
    IIc: [[1.6, 0], [1.3, 0.02], [1.08, 0.085], [0.92, 0.12], [0.76, 0.095], [0.62, 0.0], [0.45, -0.055], [0.2, -0.07], [0, -0.07]]
  };
  /* Lobes: rounded swellings packed over the head, meeting in creases. How far the skin stands out in direction (x, y, z), about -0.5 to 0.5. */
  function lobes(x, y, z, n, sd) {
    var a = -9, b2 = -9, l = Math.sqrt(x * x + y * y + z * z) || 1;
    for (var i = 0; i < n; i++) {
      var h = 1 - 1.25 * (i + 0.5) / n, r = Math.sqrt(1 - h * h), p = i * 2.39996 + sd + 0.7 * hash(i + sd), d = (x * r * Math.cos(p) + y * r * Math.sin(p) + z * h) / l, v = Math.sqrt(Math.max(0, 1 - (1 - d) * n * (0.42 + 0.22 * hash(i * 3 + sd)))) * (0.85 + 0.3 * hash(i * 5 + sd));
      if (v > a) { b2 = a; a = v; } else if (v > b2) b2 = v;
    }
    var m = a - Math.max(0, b2); return a - 0.80 - 0.16 * Math.exp(-m * m * 30);
  }
  var ROWS = { Is: 27, Isp: 33, Ip: 38, IIa: 25, IIb: 13, IIc: 25, III: 33 };
  function polypShape(cls, sizeMm, seed) {
    var P = PROFILE[cls], raised = cls.charAt(1) === "s" || cls.charAt(1) === "p", big = clamp((sizeMm - 5) / 10, 0, 1), sd = seed % 97, stalked = cls === "Ip" || cls === "Isp";
    // Larger adenomas break into lobes with creases between; small ones are smooth buttons.
    var lob = cls === "IIb" || cls === "IIc" ? 0.02 : (cls === "IIa" ? 0.05 + 0.05 * big : (cls === "Is" ? 0.012 + 0.03 * big : 0.05 + 0.06 * big));
    var top = P[P.length - 1][1], neck = cls === "Ip" ? 1.10 : (cls === "Isp" ? 0.42 : 0.06);
    return shape(["polyp", cls, Math.round(sizeMm), sd].join("|"), {
      rows: ROWS[cls], cols: 57, cut: cls === "Ip" ? 0.5 : (raised ? 0.85 : (cls === "III" ? 1.25 : (cls === "IIc" ? 1.05 : 0.95))),
      at: function (u, a) {
        var c = curve(P, u), wob = 1 + (0.07 * Math.sin(2 * a + sd) + 0.05 * Math.sin(3 * a + sd * 2.3) + 0.02 * Math.sin(5 * a + sd)) * (stalked && c[1] < neck ? 0.4 : 1);
        if (!raised) wob += 0.08 * Math.sin(4 * a + sd * 1.7) + 0.05 * Math.sin(7 * a + sd);
        var x = c[0] * wob * Math.cos(a), y = c[0] * wob * Math.sin(a), h = c[1], on = smooth((h - neck * 0.7) / 0.3);
        if (cls === "IIa") on = smooth(h / 0.1); if (cls === "IIc") on = 0; if (cls === "III") on = smooth((c[0] - 0.7) / 0.2) * smooth((1.5 - c[0]) / 0.3);
        var hc = raised ? (cls === "Is" ? 0.1 : (neck + top) / 2) : -1, n2 = vn3(x * 2.6 + sd, y * 2.6 + 9, h * 2.6);
        var push = on * (raised ? lob * (1.25 * lobes(x, y, h - hc, 4 + Math.round(6 * big), sd) + 0.9 * (n2 - 0.5)) : lob * 1.4 * (n2 - 0.45)), dx = x, dy = y, dz = h - hc, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        x += dx / l * push; y += dy / l * push; h += dz / l * push * (raised ? 1 : 1.6);
        // A long stalk lets the head hang towards the lens and to one side.
        if (cls === "Ip") { var le = smooth(h / 2.4) * h; x -= 0.30 * le; y += 0.16 * le * Math.sin(sd * 3.1); }
        return [x, y, h];
      },
      skin: function (u, a, x, y, h) {
        var c = curve(P, u), rr = c[0], w, li = 1, pit = 0.25 + 0.45 * big, T = sizeMm < 6 ? TISSUE.polyp : TISSUE.adenoma, k = vn3(x * 2.1 + sd, y * 2.1, h * 2.1);
        var hh = c[1];
        if (cls === "Is") { w = smooth((hh - 0.03) / 0.14); li = 1 - 0.55 * gauss(rr - 1.08, 0.13) * (u < 0.4 ? 1 : 0); }
        else if (cls === "Isp") { w = 0.35 * smooth((hh - 0.05) / 0.25) + 0.65 * smooth((hh - 0.44) / 0.16); li = 1 - 0.55 * gauss(hh - 0.42, 0.26); }
        else if (cls === "Ip") { w = 0.30 * smooth((hh - 0.05) / 0.3) + 0.70 * smooth((hh - 1.13) / 0.10); li = 1 - 0.55 * gauss(hh - 1.10, 0.2) - 0.25 * gauss(hh - 0.15, 0.2); if (hh < 1.15) pit = 0; }
        else if (cls === "IIa") { pit = 0.22; w = smooth((1.13 - rr) / 0.15); li = 1 - 0.3 * gauss(rr - 1.12, 0.07); }
        else if (cls === "IIb") { w = 0.80 * smooth((1.10 - rr + 0.25 * (k - 0.5)) / 0.16); pit = 0.75; }
        else if (cls === "III") {
          w = smooth((1.45 - rr) / 0.3); li = 1 - 0.35 * gauss(rr - 0.76, 0.1); pit = rr > 0.8 ? 0.6 : -0.8;
          if (rr < 0.8) { var fl = smooth((0.80 - rr) / 0.12), k5 = vn3(x * 7 + sd, y * 7, 4); return [lerp(0.86, 0.90, fl), lerp(0.27, lerp(0.38, 0.72, k5 * 0.7 + k * 0.3), fl), lerp(0.22, lerp(0.30, 0.55, k5 * 0.7 + k * 0.3), fl), pit, w, li]; }
        }
        else { w = smooth((1.2 - rr) / 0.22); li = 1 - 0.3 * gauss(rr - 0.62, 0.12); pit = 0.4; }
        var dep = cls === "IIc" ? smooth((0.72 - rr) / 0.16) : 0, pale = cls === "IIb" ? -0.3 + 0.5 * k : (cls === "IIa" ? 0.45 + 0.4 * (k - 0.5) : 0.35 * (k - 0.4));
        if (cls === "IIb") T = [0.93, 0.335, 0.26];
        return [T[0] * (1 - 0.10 * dep), lerp(lerp(T[1], 0.52, clamp(pale, 0, 1)), 0.29, dep), lerp(lerp(T[2], 0.42, clamp(pale, 0, 1)), 0.23, dep), pit, w, li];
      }
    });
  }

  /* Peptic ulcers, Forrest classes: a crater with an undermined, swollen edge, a fibrin floor and the stigma in its middle. */
/* The crater follows a front-on picture (lx-f-III-bulb-04.jpg; the other classes share its outline), which is also its skin:
     edge distance every 7.5 degrees clockwise from 3 o'clock, 1 = the mean. UC: the crater's middle in the picture and its mean radius. */
  var ULCER_EDGE = [1.09, 1.14, 1.11, 1.02, 0.91, 0.87, 0.88, 0.90, 0.97, 0.98, 0.97, 0.98, 1.05, 1.08, 1.15, 1.22, 1.25, 1.18, 1.02, 0.93, 0.92, 0.92, 0.94, 0.95, 0.96, 0.92, 0.87, 0.86, 0.84, 0.86, 0.91, 0.95, 0.98, 1.04, 1.05, 0.99, 1.00, 1.03, 1.06, 1.12, 1.22, 1.19, 1.09, 0.98, 0.95, 0.94, 0.85, 0.91];
  var UC = [0.511, 0.508, 0.2387];
  function ulcerEdge(a) { var x = ((a / TAU) % 1 + 1) % 1 * 48, i = Math.floor(x), k = smooth(x - i); return lerp(ULCER_EDGE[i % 48], ULCER_EDGE[(i + 1) % 48], k); }
  var ULCER = [[1.98, 0], [1.75, 0.012], [1.52, 0.07], [1.30, 0.155], [1.12, 0.165], [1.02, 0.09], [0.97, -0.02], [0.88, -0.13], [0.64, -0.185], [0.36, -0.20], [0.16, -0.205], [0, -0.205]];
  function ulcerShape(cls, seed) {
    var sd = seed % 89;
    return shape("ulcer|" + cls + "|" + sd, {
      rows: 41, cols: 65, cut: 1.25,
      at: function (u, a) {
        var c = curve(ULCER, u), r = c[0], wob = lerp(1, ulcerEdge(a), smooth((1.95 - r) / 0.7)), x = r * wob * Math.cos(a), y = r * wob * Math.sin(a), h = c[1];
        h += smooth((1.85 - r) / 0.3) * smooth((r - 1.0) / 0.2) * 0.05 * Math.cos(7 * a + sd + r);                 // folds running to the edge
        if (r < 0.9) h += 0.05 * (vn3(x * 5 + sd, y * 5, 1) - 0.5) + 0.03 * (vn3(x * 11, y * 11 + sd, 2) - 0.5);      // an uneven floor
        var dc = Math.sqrt(Math.pow(x - 0.05, 2) + Math.pow(y - 0.03, 2));
        if (cls === "IIa") h += 0.22 * Math.sqrt(Math.max(0, 1 - Math.pow(dc / 0.25, 2)));                                                 // the visible vessel
        if (cls === "IIb") { var e = Math.sqrt(Math.pow(x / 0.93, 2) + Math.pow(y / 0.98, 2)) + 0.22 * (vn3(x * 3.1 + sd, y * 3.1, 4) - 0.5); h += 0.36 * Math.sqrt(Math.max(0, 1 - e * e)) * (0.7 + 0.6 * vn3(x * 4 + sd, y * 4, 6)); }
        return [x, y, h];
      },
      skin: function (u, a, x, y, h) {
        var r = curve(ULCER, u)[0], w, col, pat, li = 1, k = vn3(x * 3 + sd, y * 3, 3), k2 = vn3(x * 8 + sd, y * 8, 8), dc = Math.sqrt(Math.pow(x - 0.05, 2) + Math.pow(y - 0.03, 2));
        if (r > 0.95) {   // swollen red edge fading into the mucosa
          w = smooth((1.86 - r - 0.18 * (k - 0.5)) / 0.42); col = [0.93, lerp(0.30, 0.42, clamp((r - 1) / 0.6 + 0.4 * (k - 0.5), 0, 1)), lerp(0.25, 0.37, clamp((r - 1) / 0.6, 0, 1))]; pat = 0;
        } else {
          w = 1; pat = -1; var f = smooth((0.93 - r) / 0.16);
          col = [lerp(0.80, lerp(0.84, 0.93, k2), f), lerp(0.24, lerp(0.64, 0.80, k), f), lerp(0.20, lerp(0.47, 0.67, k * 0.7 + k2 * 0.3), f)];
          var red = smooth((k2 * 0.3 + k * 0.7 - 0.60) / 0.2) * 0.45; col = [col[0] * (1 - 0.1 * red), lerp(col[1], 0.32, red), lerp(col[2], 0.24, red)];   // granulation
          li = 0.72 + 0.28 * smooth((0.86 - r) / 0.2);
        }
        if (cls === "IIa") { var v = smooth((0.21 - dc) / 0.05); col = [lerp(col[0], 0.62, v), lerp(col[1], 0.12, v), lerp(col[2], 0.16, v)]; pat = lerp(pat, 0, v); li = lerp(li * (1 - 0.35 * gauss(dc - 0.22, 0.05)), 1, v); }
        if (cls === "IIb") { var e = Math.sqrt(Math.pow(x / 0.93, 2) + Math.pow(y / 0.98, 2)) + 0.22 * (vn3(x * 3.1 + sd, y * 3.1, 4) - 0.5), cl = smooth((1.02 - e) / 0.07); col = [lerp(col[0], 0.36 + 0.16 * k2, cl), lerp(col[1], 0.05 + 0.04 * k2, cl), lerp(col[2], 0.055, cl)]; pat = lerp(pat, 0, cl); li *= 1 - 0.4 * gauss(e - 1.06, 0.08); }
        if (cls === "IIc" && r < 0.9) { var sp = smooth((0.27 - Math.sqrt(Math.pow(x + 0.1, 2) + Math.pow((y - 0.08) * 1.4, 2)) - 0.16 * (k2 - 0.5)) / 0.08) + 0.8 * smooth((0.12 - Math.sqrt(Math.pow(x - 0.38, 2) + Math.pow(y + 0.28, 2)) - 0.1 * (k - 0.5)) / 0.05); sp = clamp(sp, 0, 1); col = [lerp(col[0], 0.30, sp), lerp(col[1], 0.17, sp), lerp(col[2], 0.13, sp)]; }
        if (cls === "Ia" || cls === "Ib") { var bl = smooth(((cls === "Ia" ? 0.42 : 0.55) - dc - 0.35 * (k - 0.5)) / 0.18); col = [lerp(col[0], 0.62, bl), lerp(col[1], 0.05, bl), lerp(col[2], 0.05, bl)]; pat = lerp(pat, 0, bl); }
        return [col[0], col[1], col[2], pat, w, li];
      }
    });
  }

  /* The major papilla: a hooding fold above, the mound with its opening, and the longitudinal fold running on below. */
  function papillaShape() {
    return shape("papilla", {
      rows: 37, cols: 73, cut: 0.2,
      at: function (u, a) {
        var r = 1.6 * (1 - u), x = r * Math.cos(a), y = r * Math.sin(a), f = smooth((1.55 - r) / 0.5);
        var e = Math.sqrt(Math.pow((x - 0.05) / 0.60, 2) + Math.pow(y / 0.50, 2));
        var h = 0.56 * Math.pow(Math.max(0, 1 - e * e), 0.62) + 0.13 * gauss(e, 0.95);
        h += 0.34 * gauss(x + 0.62 - 0.30 * y * y, x + 0.62 - 0.30 * y * y < 0 ? 0.26 : 0.13) * gauss(y, 0.85) + 0.24 * gauss(y - 0.05 * Math.sin(3 * x), 0.15) * smooth((x - 0.35) / 0.4) * smooth((1.5 - x) / 0.5);
        h -= 0.15 * gauss(Math.sqrt(Math.pow(x + 0.22, 2) + y * y), 0.085); h += 0.03 * (vn3(x * 6, y * 6, 3) - 0.5) * smooth((0.8 - e) / 0.4);
        return [x, y, h * f];
      },
      skin: function (u, a, x, y, h) {
        var e = Math.sqrt(Math.pow((x - 0.05) / 0.60, 2) + Math.pow(y / 0.50, 2)), d = Math.sqrt(Math.pow(x + 0.22, 2) + y * y) + 0.05 * (vn3(x * 9, y * 9, 2) - 0.5);
        var w = smooth((1.12 - e) / 0.3), red = smooth((0.27 - d) / 0.12), pit = smooth((0.085 - d) / 0.035);
        return [lerp(lerp(0.97, 0.95, red), 0.45, pit), lerp(lerp(0.60, 0.40, red), 0.12, pit), lerp(lerp(0.47, 0.33, red), 0.10, pit), 0.35 * red, w, 1 - 0.40 * gauss(e - 1.06, 0.13) - 0.3 * pit];
      }
    });
  }
  /* The ileocaecal valve: two fat, yellowish lips on the last fold, pouting round a small pink opening. */
  function valveShape() {
    return shape("icv", {
      rows: 37, cols: 73, cut: 0.35,
      at: function (u, a) {
        var r = 1.75 * (1 - u), x = r * Math.cos(a) * 0.80, y = r * Math.sin(a) * 1.25, f = smooth((1.7 - r) / 0.5);
        var e = Math.pow(Math.pow(Math.abs(x) / 0.58, 2.2) + Math.pow(Math.abs(y) / 1.15, 2.2), 1 / 2.2) + 0.07 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a), h = 0.40 * Math.pow(Math.max(0, 1 - e * e), 0.75) + 0.08 * gauss(e, 1.0);
        var sl = Math.sqrt(Math.pow((x + 0.16 + 0.12 * y * y) / 0.12, 2) + Math.pow(y / 0.60, 2)); h -= 0.17 * gauss(sl, 1.0); h += 0.07 * gauss(sl - 1.5, 0.45) + 0.10 * (vn3(x * 2.4, y * 2.4, 7) - 0.5) * smooth((1.1 - e) / 0.4);
        return [x, y, h * f];
      },
      skin: function (u, a, x, y, h) {
        var e = Math.pow(Math.pow(Math.abs(x) / 0.58, 2.2) + Math.pow(Math.abs(y) / 1.15, 2.2), 1 / 2.2) + 0.07 * Math.sin(3 * a + 1), sl = Math.sqrt(Math.pow((x + 0.16 + 0.12 * y * y) / 0.12, 2) + Math.pow(y / 0.60, 2)) + 0.45 * (vn3(x * 7, y * 7, 1) - 0.5);
        var w = 0.85 * smooth((1.25 - e) / 0.5), red = smooth((1.6 - sl) / 0.8), dk = smooth((0.85 - sl) / 0.7);
        return [lerp(0.97, 0.62, dk), lerp(lerp(0.425, 0.365, red), 0.13, dk), lerp(lerp(0.262, 0.265, red), 0.10, dk), 0.05 * red, w, 1 - 0.42 * gauss(e - 1.08, 0.14) - 0.35 * dk];
      }
    });
  }

  /* The larynx and the closed hypopharynx, facing the scope: a plate across the pharynx with the vocal cords at the top, the
     arytenoids, a pyriform fossa each side, and the slit of the upper sphincter in the middle. x right, y up, in cm; d is how
     far a point lies beyond the plate. The throat picture is its skin; the colours here serve until that has loaded. */
  function larynxDepth(x, y, br, o) {
    // Laid out to the throat picture (og-280.jpg): 2 cm across the picture, the slit of the sphincter at the origin.
    var ax = Math.abs(x), T = TISSUE.pharynx, c = [T[0], T[1], T[2]], li = 1, d = 0.38 * (1 - Math.min(1, Math.sqrt(x * x + y * y) / 1.35)), k;
    // Vocal cords: ivory bands meeting at the front (up); they part on breathing in, and the trachea is dark between them.
    var gl = clamp((1.30 - y) / 0.54, 0, 1), inz = smooth((1.30 - y) / 0.10) * smooth((y - 0.70) / 0.08), op = (0.055 + 0.035 * br) * gl, cd = op + 0.045 + 0.035 * gl;
    var gap = smooth((op + 0.01 - ax) / 0.04) * inz, cord = smooth((cd + 0.01 - ax) / 0.045) * inz * (1 - gap), ven = smooth((0.40 - ax) / 0.15) * inz * (1 - Math.max(gap, cord));
    d += 0.70 * gap + 0.10 * cord + 0.16 * ven;
    c = [lerp(c[0], 0.97, cord), lerp(c[1], 0.80, cord), lerp(c[2], 0.72, cord)]; c = [lerp(c[0], 0.50, gap), lerp(c[1], 0.15, gap), lerp(c[2], 0.13, gap)]; li *= 1 - 0.35 * gap;
    // Arytenoid mounds behind the cords, the pyriform fossae beside them, a shallow pocket under each mound.
    k = Math.exp(-Math.pow((ax - 0.17) / 0.12, 2) - Math.pow((y - 0.66) / 0.09, 2)); d -= 0.17 * k;
    k = Math.exp(-Math.pow(Math.pow((ax - 0.57) / 0.24, 2) + Math.pow((y - 0.62) / 0.19, 2), 1.3)); d += 0.30 * k;
    k = Math.exp(-Math.pow((ax - 0.28) / 0.15, 2) - Math.pow((y - 0.54) / 0.06, 2)); d += 0.07 * k;
    d += 0.03 * (vn3(x * 3 + 4, y * 3, 2) - 0.5);
    o[0] = d; o[1] = c[0]; o[2] = c[1]; o[3] = c[2]; o[4] = li; o[5] = Math.max(cord, gap);
    return o;
  }
  function buildLarynx(st, t, B, sway) {
    var zp = PLATE - st.s; if (st.routeId !== "ogd" || zp < 0.62 || zp > 7) return;
    // Its outer edge is the wall's own ring at PLATE - 0.477, its inner edge the wall's ring at PLATE + 0.6: the tube behind opens
    // round the tip as it comes near, and the plate opens with it.
    var RO = 72, CO = 233, base = B.nv, tw = M.twist(st), o = [], air = clamp(st.air, 0, 1);
    var za = zp - 0.477, c0 = M.ringCentre(st, za), c1 = M.ringCentre(st, zp + 0.5), ca = Math.cos(tw), sa = Math.sin(tw), br = 0.5 + 0.5 * breath(t), T = TISSUE.pharynx;
    var zi = zp + 0.6;
    for (var i = 0; i < RO; i++) for (var j = 0; j < CO; j++) {
      var a = (j % (CO - 1)) / (CO - 1) * TAU, u = i / (RO - 1);
      if (j === CO - 1) a = TAU;
      var outer = M.ringRadius(st, za, PLATE - 0.477) * za * wallAt(st, PLATE - 0.477, a, t).m * 1.004, fit = 1.25 / outer;
      var inn = Math.min(outer - 0.02, M.ringRadius(st, zi, PLATE + 0.6) * zi * wallAt(st, PLATE + 0.6, a, t).m), r = lerp(inn, outer, Math.pow(u, 1.1));
      var X = r * Math.sin(a), Y = r * Math.cos(a), x = X, y = Y;
      larynxDepth(x * fit, y * fit, br, o); o[0] *= Math.max(1, 0.75 / fit);   // relief grows with the picture
      var slit = 1 - smooth((r - inn) / Math.min(0.22, 0.6 * (outer - inn))), d = lerp(o[0], 0.6, slit * slit), li = o[4] * (1 - 0.45 * slit) * (1 - 0.55 * gauss(angGap(a, 0), 0.50) * smooth((r / outer - 0.62) / 0.38));
      var rs = smooth((r - outer + 0.62) / 0.62); var tt = clamp((r - outer + 0.62) / 0.62, 0, 1); d = (slit > 0.99 ? 0.6 : d * (1 - rs)) - (slit > 0.99 ? 0 : 1) * 0.62 * (1 - Math.sqrt(1 - 0.947 * tt * tt));   // an arc that leaves the wall at the wall's own slope
      var z = Math.max(0.06, zp + d);
      var f = clamp((z - za) / 0.977, 0, 1.6), px = lerp(c0.x * za, c1.x * (zp + 0.5), f) + X * ca + Y * sa, py = -lerp(c0.y * za, c1.y * (zp + 0.5), f) + Y * ca - X * sa;   // turned with the view
      B.vert(px, py - sway * zp, z, 0, 0, 1, PLATE - 0.477 + (outer - r), a, nomR(M.ROUTES.ogd, PLATE - 0.477), -arcOff(M.ROUTES.ogd, PLATE - 0.477), T[0], T[1], T[2], li, 0, 0, 0, r);
      B.les(0.5 + x * fit / 2, 0.69 - y * fit / 2, 0, smooth((outer - r) / 0.22), o[1], o[2], o[3], 0);
    }
    if (B.nv < base + RO * CO) return;
    B.gridNormals(base, RO, CO, TOLENS);
    B.grid(base, RO, CO);
  }

  /* The epiglottis: a leaf standing on the front wall (12 o'clock) just above the larynx, leaning back over it, its sides curled
     towards the larynx. Seen from above as an arch at the top of the view; the scope passes behind it. */
  function buildEpiglottis(st, t, B, sway) {
    var foot = 12.5, zb = foot - st.s; if (st.routeId !== "ogd" || zb < 0.4 || zb > 7) return;
    var NR = 27, NC = 49, base = B.nv, tw = M.twist(st), ca = Math.cos(tw), sa = Math.sin(tw), T = TISSUE.pharynx, i, j;
    var rb = M.ringRadius(st, zb, foot) * zb * wallAt(st, foot, 0, t).m, nod = 0.02 * breath(t);
    for (i = 0; i < NR; i++) for (j = 0; j < NC; j++) {
      var u = i / (NR - 1), a = (j % (NC - 1)) / (NC - 1) * TAU, e = clamp((u - 0.62) / 0.38, 0, 1), ac = Math.cos(a), up = Math.sin(a); ac = (ac < 0 ? -1 : 1) * Math.pow(Math.abs(ac), 0.8); up = (up < 0 ? -1 : 1) * Math.pow(Math.abs(up), 0.7);
      var w = rb * lerp(0.44, 0.40, smooth(u / 0.5)) * Math.sqrt(Math.max(0, 1 - e * e)), X = w * ac, q = clamp(X / (rb * 0.40), -1.5, 1.5), root = smooth(u / 0.3);
      // The middle line rises off the wall and curls forward again at its free edge; the sides fold back.
      var s = foot - 1.55 * u - 0.10 * Math.sin(u * 3) + 0.16 * q * q, Y = rb * (1.03 - 0.40 * Math.sin(u * 1.75) + 0.05 * u * u + nod * u - 0.17 * u * Math.pow(Math.abs(q), 1.7));
      var th = 0.058 * rb * Math.sqrt(Math.max(0, 1 - Math.pow(u, 6))) * lerp(1.7, 1, smooth(u / 0.3)) + 0.012 * rb * Math.max(0, 1 - Math.abs(q) * 3) * (1 - u); Y = lerp(Math.sqrt(Math.max(0.1, rb * rb * 1.03 - X * X)), Y, root) + th * up * (0.35 + 0.65 * root);   // its foot spreads into the front wall
      var z = s - st.s, c = M.ringCentre(st, z), ty = 0.35 + 0.9 * u, rr = Math.sqrt(X * X + ty * ty), edge = smooth((u - 0.72) / 0.28) + smooth((Math.abs(ac) - 0.8) / 0.2) * u, li = lerp(0.78, 1, root) * (1 - 0.10 * smooth(-up));
      z = Math.max(z, 0.06);
      B.vert(c.x * z + X * ca + Y * sa, -c.y * z + Y * ca - X * sa - sway * Math.min(1, z / 3) * z, z, 0, 0, 1, 11 + u, Math.atan2(X, ty), 1, 0, T[0], lerp(T[1], 0.56, 0.6 * clamp(edge, 0, 1)), lerp(T[2], 0.46, 0.6 * clamp(edge, 0, 1)), li * 0.72, 0, 0, 0, rr);
    }
    if (B.nv < base + NR * NC) return;
    B.gridNormals(base, NR, NC, { wrap: true, sign: 1 });
    B.grid(base, NR, NC);
  }

  /* ---------- the sculpted throat ----------
     assets/endolab/throat.bin (tools/endolab-throat.py): tongue base, epiglottis, larynx and hypopharynx in one surface, cut from
     the Otós larynx, with a hole where the slit of the upper sphincter leads into the gullet. While it is loaded it takes the
     place of the wall from RIM to PLATE + 0.6 and of the plate and epiglottis below; without it (or with localStorage
     smd_endolab_throat "0") those are drawn. SCALE: cm in the scene per cm of throat, so it fills the view as in real frames. */
  var SC = null, SCALE = 0.80, CORDS = PLATE - 0.55, RIM = CORDS - 3.05;
  function setThroat(buf) {
    if (!buf) { SC = null; return false; }
    var d = new DataView(buf), n, m, i, o = 8; if (d.byteLength < 520 || d.getUint32(0, false) !== 0x54485231) return false;   // "THR1"
    n = d.getUint16(4, true); m = d.getUint16(6, true); if (d.byteLength !== 520 + n * 10 + m * 6) return false;
    var q = { n: n, m: m, rim: [], x: new Float32Array(n), y: new Float32Array(n), s: new Float32Array(n), li: new Float32Array(n), hb: new Float32Array(n), cord: new Float32Array(n), col: new Float32Array(n * 3), top: new Float32Array(n), up: new Float32Array(n), t: new Uint16Array(m * 3) };
    for (i = 0; i < 128; i++, o += 4) q.rim.push(d.getFloat32(o, true) / 10 * SCALE);
    for (i = 0; i < n; i++, o += 6) { q.x[i] = d.getInt16(o, true) / 5000 * SCALE; q.y[i] = d.getInt16(o + 2, true) / 5000 * SCALE; q.s[i] = CORDS - d.getInt16(o + 4, true) / 5000;
      // How far this place moves when the larynx is pushed forward: all that lies in front of the gap behind it, less towards the tongue, not at the slit.
      var hi = clamp((PLATE + 0.35 - q.s[i]) / 1.4, 0, 1), gapY = -0.18 * Math.pow(hi, 1.4); q.up[i] = smooth((q.y[i] - gapY) / 0.05) * smooth((PLATE + 0.6 - q.s[i]) / 1.0) * Math.exp(-Math.pow(Math.max(0, q.y[i]) / 2.2, 2)); }
    for (i = 0; i < n; i++, o += 4) {
      var ao = d.getUint8(o) / 255, cv = d.getUint8(o + 1) / 127.5 - 1, cd = d.getUint8(o + 2) / 255, deep = smooth((q.s[i] - CORDS - 0.2) / 0.7) * smooth((q.y[i] - 0.45) / 0.15), T = TISSUE.pharynx, k = i * 3;
      var up = smooth((cv - 0.05) / 0.5), dn = smooth((-cv - 0.05) / 0.5), c0 = T[0], c1 = lerp(lerp(T[1], 0.60, 0.65 * up), 0.33, 0.6 * dn), c2 = lerp(lerp(T[2], 0.51, 0.65 * up), 0.29, 0.6 * dn);
      q.col[k] = lerp(c0, 1, cd); q.col[k + 1] = lerp(lerp(c1, 0.52, 0.5 * deep), 0.80, cd); q.col[k + 2] = lerp(lerp(c2, 0.42, 0.5 * deep), 0.67, cd);
      q.li[i] = lerp(0.30, 1, ao) * (1 - 0.45 * deep) * (1 + 0.35 * cd); q.cord[i] = cd; q.hb[i] = d.getUint8(o + 3) / 255; q.top[i] = smooth((q.s[i] - RIM) / 0.7);
    }
    for (i = 0; i < m * 3; i++, o += 2) { q.t[i] = d.getUint16(o, true); if (q.t[i] >= n) return false; }
    SC = q; return true;
  }
  // Contact with the wall reddens the view; so does the moment the tip slips through the closed slit behind the larynx, as it does in life.
  function veil(st) { return Math.max(clamp(st.contact || 0, 0, 1), SC && st.routeId === "ogd" && !st.retro ? 0.8 * smooth((st.s - 12.80) / 0.14) * smooth((13.46 - st.s) / 0.16) : 0); }
  function throatOn(st) { return !!SC && !st.retro && st.routeId === "ogd" && st.s < PLATE - 0.12 && st.s > PLATE - 7; }
  function rimAt(th) { var x = ((th / TAU) % 1 + 1) % 1 * 128, i = Math.floor(x); return lerp(SC.rim[i % 128], SC.rim[(i + 1) % 128], x - i); }
  function buildThroat(st, t, B, sway) {
    var Q = SC, i, k, NA = 96, inn = [], so = PLATE + 0.6, zo = so - st.s, tw = M.twist(st), ca = Math.cos(tw), sa = Math.sin(tw), br = 0.5 + 0.5 * breath(t), base = B.nv, v = B.v, cx = [], cy = [], T = TISSUE.pharynx, lift = 0.08 + 0.58 * smooth((st.s - 9.3) / 2.4);     // the scope slides behind the larynx and pushes it forward
    if (base + Q.n >= MAXV || B.ni + Q.m * 3 > MAXI) return;
    var ro = M.ringRadius(st, zo, so) * zo; for (i = 0; i <= NA; i++) inn.push(ro * wallAt(st, so, i / NA * TAU, t).m);     // the slit is the wall's own ring, so the two meet at every air and depth
    for (i = 0; i <= 64; i++) { var zz = i / 8, c = M.ringCentre(st, zz); cx.push(c.x * zz); cy.push(c.y * zz); }
    for (i = 0; i < Q.n; i++) {
      var X = Q.x[i], Y = Q.y[i] + lift * Q.up[i], a = Math.atan2(X, Y), r = Math.sqrt(X * X + Y * Y), s = Q.s[i], z = s - st.s, h = Q.hb[i], u = ((a / TAU) + 1) % 1 * NA, j = Math.floor(u), e = lerp(inn[j], inn[Math.min(NA, j + 1)], u - j);
      // The tissue gives way: round the opening it is stretched as the opening widens, and beside the tip it is pushed off the lens.
      var w = smooth((s - so + 1.5) / 1.3), p = 0.42 * Math.exp(-z * z / 0.5) * (1 - 0.5 * Q.up[i]), g = Math.max(e * 1.06 * w, p), rr = g > 0.01 ? Math.pow(r * r * r * r + g * g * g * g, 0.25) : r;
      if (Q.cord[i] > 0.02) { X *= 1 + 0.22 * br * Q.cord[i]; rr = Math.sqrt(X * X + Y * Y); a = Math.atan2(X, Y); }          // the cords part on breathing in
      rr = lerp(rr, e * 0.93, h * h); s = lerp(s, so - 0.02, h * h); z = s - st.s;
      var f = clamp(z, 0, 7.99) * 8, fi = Math.floor(f), x = rr * Math.sin(a), y = rr * Math.cos(a), px = lerp(cx[fi], cx[fi + 1], f - fi) + x * ca + y * sa, py = -lerp(cy[fi], cy[fi + 1], f - fi) + y * ca - x * sa - sway * Math.min(1, z / 3) * z, o = B.nv * FLOATS;
      k = i * 3; B.vert(px, py, z, 0, 0, 0, s, a, nomR(M.ROUTES.ogd, s), 0, T[0], T[1], T[2], lerp(1, Q.li[i], Math.min(Q.top[i], 1 - 0.8 * h)), 0, 0, 0, rr);
      B.les(X * 1.6, Q.y[i] * 1.6, 40 + Q.s[i] * 1.6, Q.top[i] * (1 - h * h * h), Q.col[k], Q.col[k + 1], Q.col[k + 2], 0);      // 40: tells the shader that this is not the painted plate
    }
    // Normals from the moved surface itself.
    for (i = 0; i < Q.m * 3; i += 3) {
      var A = (base + Q.t[i]) * FLOATS, C = (base + Q.t[i + 1]) * FLOATS, D = (base + Q.t[i + 2]) * FLOATS, ux = v[C] - v[A], uy = v[C + 1] - v[A + 1], uz = v[C + 2] - v[A + 2], wx = v[D] - v[A], wy = v[D + 1] - v[A + 1], wz = v[D + 2] - v[A + 2];
      var nx = uz * wy - uy * wz, ny = ux * wz - uz * wx, nz = uy * wx - ux * wy; for (k = 0; k < 3; k++) { var q = k === 0 ? A : (k === 1 ? C : D); v[q + 3] += nx; v[q + 4] += ny; v[q + 5] += nz; }
      B.tri(base + Q.t[i], base + Q.t[i + 1], base + Q.t[i + 2]);
    }
    for (i = base; i < B.nv; i++) { var n0 = i * FLOATS, l = Math.sqrt(v[n0 + 3] * v[n0 + 3] + v[n0 + 4] * v[n0 + 4] + v[n0 + 5] * v[n0 + 5]) || 1; v[n0 + 3] /= l; v[n0 + 4] /= l; v[n0 + 5] /= l; }
  }

  function shown(st, f, force) {
    if (force) return true;
    if (M.findingVisible(st, f)) return true;
    var z = f.at - st.s;
    return !f.hidden && !st.retro && z > 0.6 && z < 9;
  }

  function therapyCamera(st) {
    var at = st.findings[0].at, c = wallScreen(st, at, Math.PI, 0, 0);
    return { yaw: Math.atan(c.x), pitch: Math.atan(c.y / Math.sqrt(1 + c.x * c.x)), roll: 0, zoom: 2.7 };
  }
  function rotateView(B, cam) {
    var ca = Math.cos(cam.yaw), sa = Math.sin(cam.yaw), cb = Math.cos(cam.pitch), sb = Math.sin(cam.pitch);
    var cr = Math.cos(cam.roll), sr = Math.sin(cam.roll), v = B.v;
    for (var i = 0; i < B.nv * FLOATS; i += FLOATS) {
      for (var j = i; j <= i + 3; j += 3) {
        var x = ca * v[j] - sa * v[j + 2], z = sa * v[j] + ca * v[j + 2], y = cb * v[j + 1] + sb * z;
        v[j + 2] = cb * z - sb * v[j + 1];
        v[j] = cr * x - sr * y; v[j + 1] = sr * x + cr * y;
      }
    }
  }
  function therapyPoint(st, x, y, h, t) {
    var f = st.findings[0], cam = st.camera, z = f.at - st.s;
    var th = Math.PI - x * 0.062 * M.SITES[st.snare.site].span / (M.ringRadius(st, z, f.at) * z), s = f.at + y * 0.062;
    var p = wallScreen(st, s, th, t, 0.012 * breath(t)), a = th + M.twist(st);
    var b = { nv: 1, v: [p.x * p.z - h * Math.sin(a), -p.y * p.z - h * Math.cos(a), p.z, 0, 0, 0] };
    rotateView(b, cam);
    return { x: 0.97 * cam.zoom * b.v[0] / b.v[2], y: -0.97 * cam.zoom * b.v[1] / b.v[2], z: b.v[2] };
  }
  function fieldClear(st, t) {
    var q = st.snare;
    for (var i = 0; i < 16; i++) {
      var a = i * TAU / 16, p = therapyPoint(st, 4 * Math.cos(a), 4 * Math.sin(a), 0.03, t);
      if (!(p.z > 0.1 && p.x * p.x + p.y * p.y < 0.85)) return false;
    }
    var tip = therapyPoint(st, q.x, q.y, 0.04 + Math.max(0, q.gap) * 0.06, t);
    return tip.z > 0.1 && tip.x * tip.x + tip.y * tip.y < 0.88;
  }
  /* Everything in the scene for this frame. Pure (no GL): returns the vertex and index buffers and the wall decals. */
  function buildScene(st, t, opts, B) {
    opts = opts || {}; B = B || new Buf(); B.reset();
    var dec = [];
    bare = !!opts.only; calm = [];
    try { if (st.retro) buildRetro(st, t, B); else buildTube(st, t, opts, B, dec); } finally { bare = false; calm = []; }
    if (st.camera) rotateView(B, st.camera);
    return { buf: B, decals: dec, retro: !!st.retro, foam: st.retro ? [] : foamList(st) };
  }
  /* Saliva foam patches in reach, with how much is left of each (suction erodes a patch from its edges). */
  var NFOAM = 4;
  function foamList(st) {
    var out = [];
    if (!st.froth || st.routeId !== "ogd") return out;
    for (var i = 0; i < M.FOAM.length && out.length < NFOAM; i++) {
      var f = M.FOAM[i], a = st.froth[i] || 0, z = f.at - st.s;
      if (a > 0.02 && z > -1.5 && z < FAR) out.push({ s: f.at, th: clockRad(f.clock), hl: f.hl, hw: f.hw / 12 * TAU, a: a });
    }
    return out;
  }

  var snarePoint = M.snarePoint;
  var clearance = M.clearance;
  var STEEL = 9, SHEATH = 10, MARK = 13, BAND = 14, THREAD = 15;
  // Unevenness of the therapy lesion and of the bed under it: the same for every frame, so it is made once for each site.
  var TNOISE = {};
  function lobe(x, y, sd) { var n = 1 - Math.abs(2 * vn3(x * 0.55 + sd, y * 0.55, 2) - 1); return 0.80 + 0.42 * (0.55 - Math.pow(n, 2.2)) + 0.16 * (vn3(x * 1.4 + sd, y * 1.4, 6) - 0.5); }
  function tissueNoise(key, sd) {
    if (TNOISE[key]) return TNOISE[key];
    var top = 32, cols = 73, n = (top + 1) * cols * 4, a = new Float32Array(n * 2);
    for (var b = 0; b < 2; b++) for (var i = 0; i <= top; i++) for (var j = 0; j < cols; j++) {
      var r = i / top * (b ? 1.45 : 1) * 4, an = j * TAU / (cols - 1), rag = 1 + 0.05 * Math.sin(3 * an + sd) + 0.035 * Math.sin(5 * an + sd * 2) + 0.018 * Math.sin(11 * an + sd), x = r * rag * Math.cos(an), y = r * rag * Math.sin(an), o = (i * cols + j) * 4 + b * n;
      a[o] = vn3(x * 1.1 + sd, y * 1.1, 1); a[o + 1] = vn3(x * 3.1 + sd, y * 3.1, 3); a[o + 2] = b ? vn3(x * 0.7 + 5, y * 3.4, 5) : lobe(x, y, sd); a[o + 3] = vn3(x * 0.55 + sd, y * 0.55, 9);
    }
    return TNOISE[key] = { a: a, n: n };
  }
  function snareScene(B, st, f, t, sway, rw, dec) {
    var q = st.snare, scale = 2 * rw / q.size, a0 = clockRad(f.clock), rt = M.ROUTES[st.routeId];
    var radius = M.ringRadius(st, f.at - st.s, f.at) * (f.at - st.s);
    if (![q.x, q.y, q.width, q.angle, scale].every(function (value) { return typeof value === "number" && isFinite(value); })) return;
    if (q.phase) { scale = 0.062; rw = scale * 4; }
    var span = q.phase ? M.SITES[q.site].span : 1, wall = tissueAt(rt, f.at).slice(), at = [0, 0];
    function surface(x, y, h) {
      var s = f.at + y * scale, th = a0 - x * scale * span / radius;
      var p = wallScreen(st, s, th, t, sway), a = th + M.twist(st);
      at[0] = s; at[1] = th;
      return [p.x * p.z - h * Math.sin(a), -p.y * p.z - h * Math.cos(a), p.z];
    }
    var i, j, a, p, sd = q.phase ? { ascending: 3, transverse: 11, sigmoid: 23, rectum: 37 }[q.site] || 5 : 7;
    var dyed = q.phase && (q.site === "ascending" || q.site === "transverse") && (q.lift || q.cut) && q.phase !== "lift";
    var dividing = q.phase === "energy" || q.phase === "thermal" || (!q.cut && q.division > 0);
    var progress = q.division || 0, release = smooth(q.release || 0);
    var fixed = tissueNoise(q.phase ? q.site : "bench", sd);
    // The lesion: a flat-topped nodular growth, its lobes parted by creases.
    function capHeight(x, y, lifted, lob) {
      var r = Math.sqrt(x * x + y * y) * 2 / q.size, an = Math.atan2(y, x);
      if (r >= 1) return 0.012;
      var lobes = (lob == null ? lobe(x, y, sd) : lob) + 0.5 * M.SITES[q.site].skew * r * Math.cos(an);
      return 0.012 + (0.075 + (lifted ? 0.075 * (q.lift ? q.lift.amount : 1) : 0)) * Math.pow(1 - r * r, 0.42) * lobes;
    }
    if (q.phase && q.lift) dec.push({ s: f.at, th: a0, hl: 0.72, hw: 0.72, kind: 8, cls: dyed ? 1 : 0, seed: sd, x: q.lift.amount * (q.cut ? 0.85 : 1) });
    function tissue(bed) {
      var start = B.nv, fragment = !bed && q.cut, under = !bed && (dividing || fragment);
      var rows = under ? 41 : 33, top = 32, cols = 73;
      for (i = 0; i < rows; i++) {
        var u = Math.max(0, i - top) / 8, r = (Math.min(i, top) + 0.001) / (top + 0.001), rr = r * (bed ? 1.45 : 1);
        for (j = 0; j < cols; j++) {
          a = (j % (cols - 1)) * TAU / (cols - 1);
          var ragged = 1 + 0.05 * Math.sin(3 * a + sd) + 0.035 * Math.sin(5 * a + sd * 2) + 0.018 * Math.sin(11 * a + sd), x = rr * q.size / 2 * ragged * Math.cos(a), y = rr * q.size / 2 * ragged * Math.sin(a), h, heat = 0, col, w = 1, li = 1, pit = 0.32;
          var ni = (Math.min(i, top) * cols + j % (cols - 1)) * 4 + (bed ? fixed.n : 0), k = fixed.a[ni], k2 = fixed.a[ni + 1], gap = q.phase === "close" ? 0.63 + 0.32 * Math.cos(a) : 0.24;
          if (bed) {
            h = M.bedHeight(x, y); if (q.secured) y *= gap; heat = q.heat;
            var edge = smooth((rr - 0.93 - 0.10 * (k2 - 0.5)) / 0.09), fib = fixed.a[ni + 2], white = smooth((k2 * 0.3 + fib * 0.7 - 0.42) / 0.4);
            var base = dyed ? [lerp(0.30, 0.56, white), lerp(0.60, 0.83, white), lerp(0.72, 0.89, white)] : [lerp(0.90, 0.97, white), lerp(0.55, 0.80, white), lerp(0.46, 0.67, white)];
            var ves = smooth((0.018 - Math.abs(fixed.a[ni + 3] - 0.5)) / 0.016) * smooth((k - 0.5) / 0.2); base = [lerp(base[0], 0.62, ves * 0.7), lerp(base[1], 0.20, ves * 0.7), lerp(base[2], 0.24, ves * 0.7)];
            var cut = [lerp(0.90, 0.98, k), lerp(0.36, 0.72, clamp(k * 0.8 + heat * 0.5, 0, 1)), lerp(0.30, 0.55, clamp(k * 0.7 + heat * 0.4, 0, 1))];
            col = [lerp(base[0], cut[0], edge), lerp(base[1], cut[1], edge), lerp(base[2], cut[2], edge)]; pit = -1 * (1 - edge); w = 1 - smooth((rr - 1.03) / 0.08); li = 1 - 0.34 * smooth((rr - 0.70) / 0.2) * (1 - edge);
            h = lerp(h - 0.034 * (1 - edge) + 0.010 * (k2 - 0.5), 0.0, smooth((rr - 1.02) / 0.1));
          } else {
            var tension = dividing ? Math.pow(progress, 0.7) * (1 - release) : 0, localCut = clamp(progress * 1.18 - 0.09 + 0.045 * Math.sin(3 * a + 1.4) + 0.024 * Math.sin(5 * a - 0.8), 0, 1);
            var pinch = 1 - tension * (0.25 + 0.26 * smooth((r - 0.67) / 0.33));
            h = capHeight(x, y, q.phase !== "lift" || q.cut, fixed.a[ni + 2]) + tension * (0.05 + 0.095 * (1 - r * r) + 0.025 * Math.cos(5 * a) * r);
            heat = q.heat * smooth((r - 0.52) / 0.45) * (0.78 + 0.22 * localCut);
            if (u > 0) { h = lerp(h, 0.019 - 0.011 * localCut, u); heat = Math.min(1, heat + 0.18 * u); }
            x *= pinch; y *= pinch;
            if (u > 0) {
              var ed = snarePoint(q, a - q.angle * Math.PI / 180), neck = M.cinch(q) * (1 - smooth((localCut - 0.83) / 0.17)), bl = smooth(u);
              x = lerp(x, ed[0] * neck, bl); y = lerp(y, ed[1] * neck, bl); h += 0.013 * localCut * Math.sin(u * Math.PI) * Math.sin(19 * a + 3 * progress);
            }
            if (fragment) { x = x * (1 - 0.2 * release) + 4 * release; y = y * (1 - 0.27 * release) + 2 * release; h = h * (1 - 0.6 * release) + 0.044 * release + 0.18 * Math.sin(release * Math.PI); }
            var T = TISSUE.adenoma, pool = dyed ? smooth((r - 0.76 + 0.3 * (k2 - 0.5)) / 0.24) * 0.8 : 0, blanch = smooth((heat - 0.12) / 0.5) * smooth((r - 0.45) / 0.4);
            col = [T[0], lerp(T[1], 0.47, k), lerp(T[2], 0.38, k)]; col = [lerp(col[0], 0.52, pool * 0.75), lerp(col[1], 0.62, pool * 0.75), lerp(col[2], 0.66, pool * 0.75)];
            col = [lerp(col[0], 0.98, blanch), lerp(col[1], 0.84, blanch), lerp(col[2], 0.68, blanch)]; pit *= 1 - blanch;
            if (u > 0) { col = dyed ? [0.55, 0.76, 0.80] : [0.95, 0.70, 0.60]; pit = -0.6; }
            li = 1 - 0.42 * smooth((r - 0.80) / 0.2) * (1 - 0.6 * u); w = u > 0 || fragment || dividing ? 1 : smooth((1 - r) / 0.10);
          }
          p = surface(x, y, h);
          B.vert(p[0], p[1], p[2], 0, 0, 1, at[0], at[1], nomR(rt, at[0]), 0, wall[0], wall[1], wall[2], li, 0, 0, 3, radius);
          B.les(x * 0.15, y * 0.15, h * 2.4, w, col[0], col[1], col[2], pit);
        }
      }
      B.gridNormals(start, rows, cols, TOLENS);
      B.grid(start, rows, cols);
    }
    if (q.phase) { if (q.cut || progress > 0) tissue(true); if (!q.recovered) tissue(false); }
    else growth(B, st, polypShape("Is", q.size, 7), f.at, a0, rw, t, sway, 2.4);

    function line(from, to) { return function (u) { return [lerp(from[0], to[0], u), lerp(from[1], to[1], u), lerp(from[2], to[2], u)]; }; }
    function rod(from, to, thick, zone, flat) { sweep(B, line(from, to), 5, thick, zone, null, 10, flat); }
    var gap = q.phase ? Math.max(0, q.gap) * 0.06 : 0;
    // The catheter: a slim tube from the working channel, with a dark band and a metal collar at its tip.
    function shaft(to) {
      var start = [0.34, -0.45, 0.27];
      function path(u) { var bend = 0.30 * u * (1 - u) * (1.25 - u); return [lerp(start[0], to[0], u) + bend, lerp(start[1], to[1], u) - bend * 0.35, lerp(start[2], to[2], u) + bend * 0.3]; }
      function part(u0, u1) { return function (u) { return path(lerp(u0, u1, u)); }; }
      sweep(B, part(0, 0.93), 26, 0.0215, SHEATH, null, 16); sweep(B, part(0.90, 0.925), 2, 0.0222, BAND, null, 16);
      sweep(B, part(0.925, 0.985), 5, function (u) { return 0.0217 - 0.005 * smooth(u); }, STEEL, null, 14); sweep(B, part(0.98, 1), 3, 0.013, STEEL, null, 10);
    }
    function ring(x, y, rx, ry, h, zone, thick) { sweep(B, function (u) { return surface(x + rx * Math.cos(TAU * u), y + ry * Math.sin(TAU * u), h); }, 56, thick || 0.012, zone, null, 7); }
    // A clip: two flat steel arms, elbowed, their toothed ends turned in to bite; a deployed one keeps its short tail.
    function jaws(c, open) {
      var lift = open ? gap : 0, mid = surface(c.x + (open ? 0.9 : 0), c.y, (open ? 0.26 : 0.17) + lift), tail = surface(c.x + (open ? 1.5 : 0.5), c.y, (open ? 0.34 : 0.27) + lift);
      for (var k = -1; k <= 1; k += 2) {
        var hit = M.jawContact(q, c, k), mx = lerp(c.x, hit[0], 0.92), my = lerp(c.y, hit[1], 0.92);
        var A = mid, C = surface(mx, my, hit[2] + 0.10 + lift), D = surface(hit[0], hit[1], hit[2] + 0.045 + lift), E2 = surface(lerp(hit[0], c.x, 0.08), lerp(hit[1], c.y, 0.08), hit[2] + 0.006 + lift);
        (function (P) {
          sweep(B, function (u) { var x = u * 3, n = Math.min(2, Math.floor(x)), v = smooth(x - n) * 0.35 + (x - n) * 0.65; return line(P[n], P[n + 1])(v); }, 15, function (u) { return u > 0.94 ? 0.013 : 0.0205; }, STEEL, null, 10, 0.34);
        })([A, C, D, E2]);
      }
      sweep(B, line(mid, tail), 4, function (u) { return u < 0.3 ? 0.024 : 0.018; }, STEEL, null, 12);
      if (open) shaft(tail);
    }
    if (q.phase) {
      var phase = q.phase;
      if (phase === "lift") {
        ring(0, 0, 4.6, 4.6, 0.012, MARK, 0.0065);
        var hub = surface(q.x, q.y, 0.24 + gap), tip0 = surface(q.x, q.y, capHeight(q.x, q.y, false) - 0.004 + gap);
        shaft(hub); sweep(B, line(hub, tip0), 6, function (u) { return 0.0075 * (u > 0.82 ? (1 - u) / 0.18 * 0.85 + 0.15 : 1); }, STEEL, null, 9);
        return;
      }
      if (phase !== "snare" && !dividing) {
        q.clips.forEach(function (c) { jaws(c, false); });
        bloodOnBed();
        if (phase === "close") {
          var tx = q.secured ? 1.8 : -1.8;
          ring(tx, 3.5, 0.34, 0.34, 0.05, MARK, 0.007); ring(tx, -3.5, 0.34, 0.34, 0.05, MARK, 0.007);
        }
        if (phase === "close" || phase === "control") jaws({ x: q.x, y: q.y, angle: q.angle, span: phase === "close" ? 7 : 2.4 }, true);
        if (phase === "retrieve") net();
        return;
      }
    }
    function bloodOnBed() {
      var phase = q.phase, flow = q.flow, active = phase === "clear" || phase === "control" || (phase === "separate" && flow.entered > 0);
      if (!(active || ((phase === "inspect" || phase === "close") && flow.residual > 0.003))) return;
      var time = flow.time, slope = M.SITES[q.site].skew, amount = Math.min(1, Math.sqrt(flow.pool * 0.94));
      function wet(px, py, h, thin) { p = surface(px, py, h); B.vert(p[0], p[1], p[2], 0, 0, 1, px * 0.06, py * 0.06, h, 1, 1, 1, 1, 1, thin, 0, 11, 1); }
      if (amount > 0.045) {
        var pool = B.nv;
        for (i = 0; i <= 17; i++) {
          var radB = (i + 0.01) / 17.01;
          for (j = 0; j <= 72; j++) {
            a = TAU * (j % 72) / 72;
            var ripple = 0.95 + 0.17 * Math.sin(2 * a + sd) + 0.12 * Math.sin(3 * a + 0.36 * time + sd) + 0.07 * Math.sin(5 * a - 0.3 * time) + 0.03 * Math.sin(9 * a + sd);
            var py = -3.4 + radB * 4.2 * amount * Math.sin(a) * ripple, px = q.vessel - slope * py + radB * 3.9 * amount * Math.cos(a) * ripple;
            // Thick with a rounded, wet edge, not a flat film.
            wet(px, py, Math.max(0.012, M.bedHeight(px, py) * 0.6 + 0.012) + 0.003 + (0.004 + 0.012 * amount) * Math.pow(Math.max(0, 1 - Math.pow(radB, 2.4)), 0.7) + amount * 0.002 * Math.sin(2.2 * px + time * 3 + py), radB);
          }
        }
        B.gridNormals(pool, 18, 73, TOLENS); B.grid(pool, 18, 73);
      }
      var stream = B.nv;
      for (i = 0; i < 24; i++) {
        var u = i / 23, vol = Math.min(1, flow.cells[Math.min(15, Math.floor(u * 15.99))] * 15), sy = -u * 3.7, sx = q.vessel - slope * sy + 0.42 * Math.sin(5 * u - time * 0.9) * u;
        for (j = 0; j <= 12; j++) {
          var v = j / 6 - 1, bx = sx + v * vol * (0.42 + 0.62 * u + 0.14 * Math.sin(9 * u + 2));
          wet(bx, sy, M.bedHeight(bx, sy) + 0.003 + vol * Math.pow(Math.max(0, 1 - v * v), 0.6) * (0.026 + 0.014 * Math.sin(u * Math.PI)), Math.abs(v));
        }
      }
      B.gridNormals(stream, 24, 13, { wrap: false, x: TOLENS.x, y: TOLENS.y, z: TOLENS.z }); B.grid(stream, 24, 13);
      if (active && phase !== "separate") {   // the vessel welling: a bead that rises with each beat
        var bead = B.nv, bh = 0.075 * (0.7 + 0.3 * pulseAt(time * 0.8));
        for (i = 0; i <= 8; i++) for (j = 0; j <= 20; j++) { var rb = i / 8; a = TAU * (j % 20) / 20; px = q.vessel + 0.46 * rb * Math.cos(a); py = 0.42 * rb * Math.sin(a); wet(px, py, M.bedHeight(px, py) + 0.004 + bh * Math.pow(Math.max(0, 1 - rb * rb), 0.55), rb); }
        B.gridNormals(bead, 9, 21, TOLENS); B.grid(bead, 9, 21);
      }
    }
    // A retrieval net: a wire hoop with a white mesh bag sagging towards the wall.
    function net() {
      var rad = q.width / 2, m, off, chord;
      function sag(x, y) { var e = (x * x + y * y) / (rad * rad); return 0.25 + gap - 0.12 * Math.max(0, 1 - e); }
      function thread(x0, y0, x1, y1) { sweep(B, function (u) { var x = lerp(x0, x1, u), y = lerp(y0, y1, u); return surface(q.x + x, q.y + y, sag(x, y)); }, 9, 0.0032, THREAD, null, 5); }
      ring(q.x, q.y, rad, rad, 0.25 + gap, STEEL, 0.010);
      for (m = -4; m <= 4; m++) {   // a diamond mesh
        off = m * rad / 4.8; chord = Math.sqrt(rad * rad - off * off) * 0.7071; var o7 = off * 0.7071;
        thread(o7 - chord, o7 * -1 - chord, o7 + chord, o7 * -1 + chord); thread(o7 - chord, o7 + chord, o7 + chord, o7 - chord);
      }
      shaft(surface(q.x, q.y - rad, 0.25 + gap));
    }
    function loop(u) {
      var pt = snarePoint(q, TAU * u);
      if (dividing) {
        var cinch = M.cinch(q), wx = pt[0] * cinch, wy = pt[1] * cinch;
        return surface(wx, wy, Math.max(0.030 + 0.014 * progress, M.bedHeight(wx, wy) + 0.011) + gap);
      }
      var inside = Math.max(0, 1 - 4 * (pt[0] * pt[0] + pt[1] * pt[1]) / (q.size * q.size));
      return surface(pt[0], pt[1], q.phase ? gap + capHeight(pt[0], pt[1], true) + 0.012 : 0.022 + rw * 1.02 * Math.pow(inside, 0.4));
    }
    sweep(B, loop, 128, 0.0092, STEEL, null, 9);
    var tip = loop(0.75);
    if (q.phase) { shaft(tip); return; }
    sweep(B, function (u) { var bd = 0.22 * u * (1 - u); return [lerp(tip[0], 0.31, u) + bd, lerp(tip[1], -0.46, u) - bd * 0.3, lerp(tip[2], 0.28, u)]; }, 14, 0.024, SHEATH, null, 16);
  }

  // Which way blood runs from an ulcer, in its own plane: [along the route, against the clock].
  function bloodDown(st, f, rw) {
    var gap = angGap(Math.PI, clockRad(f.clock)), full = Math.abs(gap) * M.ringRadius(st, f.at - st.s, f.at) * (f.at - st.s), near6 = 1 - smooth((full / rw - 1.1) / 0.8);
    var x = -near6, y = -(1 - near6) * (gap >= 0 ? 1 : -1), l = Math.sqrt(x * x + y * y) || 1; return [x / l, y / l];
  }
  function buildTube(st, t, opts, B, dec) {
    B.skin = null;
    var rt = M.ROUTES[st.routeId], end = M.routeEnd(rt), sway = 0.012 * breath(t), i, j;
    var grow = [], cuts = [], only = opts.only;   // only: a single finding, with no wall (drawn over a video frame)
    // What grows out of the wall: findings, then landmarks.
    var s0 = Math.ceil((st.s + NEAR) / STEP) * STEP, s1 = rt.id === "colon" ? Math.min(st.s + FAR, end) : st.s + FAR;   // the duodenum runs on past the route end; the colon ends at the caecal pole
    function put(g, s, th, R, fine) {
      if (s - g.reach * R < st.s + 0.16 || s > s1) return null;
      var z = s - st.s, rad = M.ringRadius(st, z, s) * z, e = { g: g, s: s, th: th, R: R, fine: fine, rad: rad, cut: g.cut }; grow.push(e); cuts.push(e); return e;
    }
    var late = [];
    for (i = 0; i < st.findings.length; i++) {
      var f = st.findings[i];
      if (only ? f !== only : !shown(st, f, opts.force)) continue;
      if (f.at < st.s + NEAR || f.at > s1) continue;
      var th0 = clockRad(f.clock);
      if (f.kind === "esoph") { esophDecals(st, f, dec); continue; }
      var pp = M.project(st, f.at, f.clock, 0.96); if (!pp) continue;
      var rw = M.findingRadius(st, f, pp) * (f.at - st.s);   // lesion radius in scene units
      if (st.snare) {
        late.push([f, rw]); var qq = st.snare;
        if (qq.cut || qq.division > 0) cuts.push({ s: f.at, th: th0, R: 0.248, cut: qq.secured ? 0.15 : 1.22, rad: M.ringRadius(st, f.at - st.s, f.at) * (f.at - st.s) / M.SITES[qq.site].span });
        continue;
      }
      if (f.kind === "polyp") {
        var gp = put(polypShape(f.cls, f.sizeMm, Math.round(f.at * 7)), f.at, th0, rw * (f.cls === "Ip" ? 0.86 : 1), Math.max(2.2, 1.25 / rw)); if (gp) gp.polyp = true;
        var dim = M.obscured(st, f.at); if (dim > 0.05 && !only) dec.push({ s: f.at, th: th0, hl: rw * 1.7, hw: rw * 1.7, kind: 6, cls: 0, seed: f.at, x: dim });
      } else if (f.kind === "ulcer") {
        // Its picture is turned so that blood runs to the dependent side; at 6 o'clock that is flat, and it runs towards the lens.
        var uR = rw * 0.92, ug = put(ulcerShape(f.cls, Math.round(f.at * 7 + f.clock)), f.at, th0, uR, 1.3), dv = bloodDown(st, f, rw);
        if (ug) { ug.rot = [dv[1], -dv[0]]; B.skin = { cls: f.cls, at: f.at, k: UC[2] / (uR * 1.3), film: st.bleedFilm == null ? 1 : st.bleedFilm }; }
        if (f.cls === "Ia" || f.cls === "Ib") late.push([f, rw]);
      }
    }
    if (rt.id === "ogd" && !only) {
      put(papillaShape(), 70.6, clockRad(9), 0.50, 1.6);
      if (st.s < 58) dec.push({ s: 48, th: clockRad(6), hl: 5.2, hw: 1.6 / 12 * TAU, kind: 5, cls: 0, seed: 1, x: 0.5 });
      var lake = 0.6 * (st.bloodLake || 0); if (lake > 0.02) dec.push({ s: 50, th: clockRad(6), hl: 7, hw: 1.5 / 12 * TAU, kind: 5, cls: 1, seed: 2, x: lake });
    } else if (!only) {
      if (!st.snare) put(valveShape(), 88.35, clockRad(9), 0.74, 1.2);
      dec.push({ s: 91.0, th: clockRad(2.6), hl: 0.58, hw: 0.54, kind: 4, cls: 0, seed: 9, x: 0 });
    }

    calm = cuts.filter(function (e) { return e.polyp; });
    var throat = !only && throatOn(st), plate = throat || rt.id === "ogd" && PLATE - st.s >= 0.62 && PLATE - st.s <= 7, cut0 = throat ? RIM + 0.16 : PLATE - 0.477;
    if (!only) wallMesh();
    for (i = 0; i < grow.length; i++) growth(B, st, grow[i].g, grow[i].s, grow[i].th, grow[i].R, t, sway, grow[i].fine, grow[i].rot);
    if (rt.id === "ogd" && !only) { if (throat) buildThroat(st, t, B, sway); else { buildLarynx(st, t, B, sway); buildEpiglottis(st, t, B, sway); } }
    late.forEach(function (e) { if (st.snare) snareScene(B, st, e[0], t, sway, e[1], dec); else bleed(st, e[0], e[1], t, sway, B, dec); });
    if (dec.length > NDEC) dec.length = NDEC;   // keep only what fits the shader

    function wallMesh() {
      var rings = [], s;
      // A ring just ahead of the tip, so a collapsed lumen still fills the whole view with wall (no black corners).
      if (s0 - st.s > 0.13) rings.push(st.s + 0.12);
      for (s = s0; s < s1 - 1e-6; s += s - st.s > 7 ? STEP * 2 : STEP) {
        rings.push(s);
        if ((st.camera ? Math.abs(s - st.findings[0].at) < 0.78 : s - st.s < 2.8 && !plate) && s + STEP < s1) rings.push(s + STEP / 2);
      }
      if (rt.id === "colon" && s1 >= end - 1e-6) { while (rings.length && rings[rings.length - 1] > end - 0.3) rings.pop(); for (s = 7; s >= 1; s--) if (end - 0.3 * s * s / 49 > st.s + 0.14) rings.push(end - 0.3 * s * s / 49); }   // the pole closes in small steps
      rings.push(s1);
      if (plate) { rings.push(cut0 - 0.0005, PLATE + 0.6); rings = rings.filter(function (x) { return x > st.s + 0.05; }); rings.sort(function (x, y) { return x - y; }); }
      if (plate) while (rings.length > 3 && rings[rings.length - 1] > PLATE + 1.6) rings.pop();   // nothing beyond the larynx shows
      if (rings.length < 2) return;
      var cols = NSEG + 1, base = B.nv, centres = [], tw = M.twist(st), low = [], lowZ = [], lowX = [], lowY = [], skip = new Uint8Array(rings.length * cols), any = false;
      for (var ri = 0; ri < rings.length; ri++) {
        var sa = rings[ri], z = sa - st.s, c = M.ringCentre(st, z), r = M.ringRadius(st, z, sa);
        var cy = c.y + sway * Math.min(1, z / 3), pal = tissueAt(rt, sa), zone = zoneAt(rt, sa), rn = nomR(rt, sa), obs = M.obscured(st, sa), arc = arcOff(rt, sa), pre = rt.id === "colon" && !bare && ri > 0 ? foldRing(st, sa, cols) : null;
        centres.push([c.x * z, -cy * z, z]);
        for (j = 0; j < cols; j++) {
          var th = j / NSEG * TAU, w = wallAt(st, sa, th, t, WO, pre, j), a = th + tw, rr = r * w.m, sn = Math.sin(a), cs = Math.cos(a);
          // The extra ring at the tip must reach past the octagon's corners (1.17) even in a narrow channel such as the pylorus.
          if (ri === 0 && sa < s0 - 1e-6) rr = Math.max(rr, 1.45); else if (z < 0.9 && rt.id === "ogd" && sa > 19 && sa < 37) rr = Math.max(rr, lerp(rr, lerp(1.45, rr, smooth((z + 0.10) / 1.0)), 1 - smooth((clamp(st.air, 0, 1) - 0.12) / 0.42)));   // with little air only: the wall runs in from the lens in one smooth cone
          /* Light and shade behind a fold: the lights sit beside the lens, so just past the edge of a nearer fold the wall is in
             its half shadow. How wide it is depends on how far behind the fold the wall lies. */
          var li = 1, sx = c.x + sn * rr, sy = cy - cs * rr;
          if (low[j] == null) { low[j] = rr; lowZ[j] = z; lowX[j] = c.x; lowY[j] = cy; }
          else {
            var here = rr + (c.x - lowX[j]) * sn - (cy - lowY[j]) * cs, wide = 0.015 + 0.13 * Math.max(0, 1 / lowZ[j] - 1 / z);
            li = 0.30 + 0.70 * smooth((low[j] - here) / wide);
            if (z - lowZ[j] < 0.25) li = Math.max(li, 1 - (z - lowZ[j]) * 1.2);
            if (here < low[j]) { low[j] = rr; lowZ[j] = z; lowX[j] = c.x; lowY[j] = cy; }
          }
          if (rt.id === "ogd" && sa > 61.8 && st.s < 61.4) li *= 1 - 0.62 * smooth((sa - 61.8) / 0.5);   // little light gets through the pylorus
          if (plate && !throat) li *= 1 - 0.62 * gauss(angGap(th, 0), 0.50) * gauss(sa - 12.0, 1.1);   // the epiglottis shades the wall it stands on
          if (plate && sa > cut0 && sa < PLATE + 0.6 - 1e-6) { skip[ri * cols + j] = 1; any = true; }
          for (i = 0; i < cuts.length; i++) {
            var gr = cuts[i], dx = (sa - gr.s) / gr.R, dy = angGap(th, gr.th) * gr.rad / gr.R, e = Math.sqrt(dx * dx + dy * dy);
            if (e < gr.cut) { skip[ri * cols + j] = 1; any = true; }
          }
          B.vert(sx * z, -sy * z, z, 0, 0, 1, sa, th, rn, -arc, pal[0], pal[1], pal[2], li, w.crest, rt.id === "ogd" ? w.valley : obs, zone, rr * z);   // ogd: depth of the crease; colon: residue
        }
      }
      if (B.nv < base + rings.length * cols) return;
      B.gridNormals(base, rings.length, cols, {
        wrap: true,
        x: function (r) { return centres[r][0]; }, y: function (r) { return centres[r][1]; }, z: function (r) { return centres[r][2]; }
      });
      B.grid(base, rings.length, cols, any ? skip : null);
    }
  }

  /* Active bleeding as part of the lit wall. Blood runs from the ulcer base over the wall to the dependent side (6
     o'clock, the patient on the left side) and pools there, darker where it is thick. A wash clears the run and it creeps
     back (st.bleedFilm). Forrest Ia also has an arterial jet that lengthens with each beat, bends and breaks into drops. */
  function pulseAt(t) { var ph = (t * 1.2) % 1; return ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) : 0; }
  function ball(B, c, r, col, squash, n) {
    var base = B.nv, NL = 8, NA = 14, up = n || [0, 1, 0], sd = norm(cross(up, [0.3, 0.2, 1])), fw = cross(sd, up);
    for (var i = 0; i <= NL; i++) for (var j = 0; j <= NA; j++) {
      var ph = i / NL * Math.PI, a = j / NA * TAU, x = Math.sin(ph) * Math.cos(a), y = Math.cos(ph), z = Math.sin(ph) * Math.sin(a), k = squash || 1, N = [0, 0, 0], P = [0, 0, 0];
      for (var q = 0; q < 3; q++) { P[q] = c[q] + r * (sd[q] * x + up[q] * y * k + fw[q] * z); N[q] = sd[q] * x + up[q] * y / k + fw[q] * z; }
      N = norm(N); B.vert(P[0], P[1], P[2], N[0], N[1], N[2], x + c[2], y, z, 1, col[0], col[1], col[2], 1, 0, 0, 8, r);
    }
    B.grid(base, NL + 1, NA + 1);
  }
  function bleed(st, f, rw, t, sway, B, dec) {
    var th0 = clockRad(f.clock), fr = wallFrame(st, f.at, th0, t, sway), film = st.bleedFilm == null ? 1 : st.bleedFilm, gap = angGap(Math.PI, th0), len = Math.max(0.35, Math.abs(gap)), col = [0.66, 0.045, 0.035], o = fr.o, n = fr.n, i;
    dec.push({ s: f.at, th: th0, hl: rw, hw: len * (gap >= 0 ? 1 : -1), kind: 7, cls: film * (f.cls === "Ia" ? 1 : 0.85), seed: f.at, x: 0 });
    if (f.cls !== "Ia") {
      return;
    }
    var q = wallScreen(st, f.at, Math.PI, t, sway), dp = [q.x * q.z - o[0], -q.y * q.z - o[1], q.z - o[2]];
    var dn = dp[0] * n[0] + dp[1] * n[1] + dp[2] * n[2], g = [dp[0] - n[0] * dn, dp[1] - n[1] * dn, dp[2] - n[2] * dn];
    g = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) > rw * 0.3 ? norm(g) : [-fr.tS[0], -fr.tS[1], -fr.tS[2]];
    var pu = pulseAt(t), L = rw * (2.3 + 2.0 * pu);
    // A thrown stream: it leaves the vessel fast, arches over, wavers and thins until it breaks.
    function P(u) { var a = L * (1.15 * u - 0.52 * u * u), b = L * 0.85 * u * u, k = rw * 0.05 * u * Math.sin(11 * u - 9 * t); return [o[0] + n[0] * (a - 0.18 * rw) + g[0] * b + fr.b[0] * k, o[1] + n[1] * (a - 0.18 * rw) + g[1] * b + fr.b[1] * k, o[2] + n[2] * (a - 0.18 * rw) + g[2] * b + fr.b[2] * k]; }
    sweep(B, P, 26, function (u) { return rw * (0.050 - 0.030 * u) * (0.85 + 0.3 * pu) * (1 + 0.22 * Math.sin(17 * u - 12 * t)) * smooth((1.02 - u) / 0.1); }, 8, col, 12);
    for (i = 0; i < 6; i++) { var ud = 0.92 + ((t * 1.4 + i / 6) % 1) * 0.55, pd = P(ud), w = rw * 0.12 * Math.sin(i * 7.1); ball(B, [pd[0] + fr.b[0] * w, pd[1] + fr.b[1] * w, pd[2] + fr.b[2] * w], rw * (0.014 + 0.022 * hash(i + 2)), col); }
  }

  /* Los Angeles erosions as streaks running up from the Z-line, in the same places as the 2D drawing. */
  function esophDecals(st, f, dec) {
    var g = f.cls, streaks;
    if (g === "A") streaks = [{ c: 0, w: 0.22, l: 0.45 }, { c: 4.5, w: 0.18, l: 0.35 }];
    else if (g === "B") streaks = [{ c: 0, w: 0.3, l: 1.3 }, { c: 5, w: 0.22, l: 0.9 }];
    else if (g === "C") streaks = [{ c: 0, w: 1.7, l: 1.6 }, { c: 1.9, w: 1.5, l: 1.05 }, { c: 3.7, w: 1.4, l: 1.35 }, { c: 0.95, w: 1.5, l: 0.5 }, { c: 2.8, w: 1.5, l: 0.5 }];   // joined at their bases, across four folds
    else streaks = [{ c: 0, w: 5, l: 2 }];
    var top = 38.9;
    for (var i = 0; i < streaks.length; i++) {
      var sk = streaks[i];
      dec.push({ s: top - sk.l / 2, th: clockRad(f.clock + sk.c), hl: sk.l / 2 + 0.12, hw: sk.w / 12 * TAU * 1.6, kind: 1, cls: g === "D" ? 1 : 0, seed: i + f.clock, x: 0 });
    }
  }

  // A ruga across its width: round on top, a sharp crease each side. p: phase, one fold per turn. 0 in the crease, 1 on top.
  function ruga(p) { var c = Math.cos(p / 2); return Math.pow((c * c + 0.010) / 1.010, 0.36); }
  /* The bowl seen in retroflexion, worked out once for each size of shaft and fill of air: [x, y, depth, crest, crease, light] on a
     grid round the cardia. Folds are gathered at the cardia, run out from it, fork as they spread so that they keep their width,
     and wander over the fundus, as in HyperKvasir's retroflex frames. */
  var RETRO = null;
  function retroField(size, rug, RO, CO, cx, cy) {
    var key = Math.round(size * 200) + "/" + Math.round(rug * 14); if (RETRO && RETRO.key === key) return RETRO.h;
    var h = new Float32Array(RO * CO * 6), i, j; size = Math.round(size * 200) / 200; rug = Math.round(rug * 14) / 14;
    for (i = 0; i < RO; i++) for (j = 0; j < CO; j++) {
      var v = i / (RO - 1), dc = 1.8 * Math.pow(v, 1.18), an = (j % (CO - 1)) / (CO - 1) * TAU, x = cx + Math.sin(an) * dc, y = cy - Math.cos(an) * dc, crest = 0, val = 0, li = 1;
      // The lesser curve comes close on one side, the fundus falls away on the other.
      var z = 2.40 + 1.05 * smooth((x + 0.75) / 1.5) * smooth((y + 0.7) / 1.1) - 0.80 * smooth((-x - 0.15) / 1.0) - 0.80 * smooth((dc - 0.85) / 0.8) + 0.30 * (vn3(x * 1.1 + 3, y * 1.1, 1) - 0.5);
      // Two sets of folds, 7 and 14 round the cardia; the first forks into the second as they spread.
      var far = smooth((dc - 0.15) / 0.6), wa = 9.0 * (vn3(x * 1.15 + 9, y * 1.15, 4) - 0.5) * far, wb = 5.0 * (vn3(x * 2.5 + 2, y * 2.5, 7) - 0.5) * far, lv = (dc - 0.52 + 0.55 * (vn3(x * 2.2 + 4, y * 2.2, 9) - 0.5)) / 0.16;
      var ph = 7 * an + wa * 0.7 + wb * 0.35 + 1.0, r1 = ruga(ph), r2 = ruga(2 * ph + wb * 0.6 + Math.PI), f = lerp(r1, Math.min(r2, lerp(1, r1, 0.35)), smooth(lv + 0.5));
      // Smooth lining towards the lesser curve, thick folds towards the greater curve and the fundus; here and there a fold dies out.
      var reg = 0.45 + 0.55 * smooth((Math.cos(an - Math.PI * 0.72) + 0.55) / 0.9), die = 0.45 + 0.55 * smooth((vn3(x * 1.9 + 5, y * 1.9 + 1, 2) - 0.22) / 0.25), on = rug * smooth((dc - size * 0.72) / 0.10) * reg * die, wide = Math.min(1, 0.45 + dc * 0.75);
      z -= 0.70 * (f - 0.55) * on * wide; crest = Math.max(crest, smooth((f - 0.55) / 0.45) * on * 0.7); val = Math.max(val, Math.pow(1 - f, 1.5) * on * 0.95);
      // The valve: a lip that hugs the shaft, gathered into small pleats, with a groove outside it.
      var pl = ruga(14 * an + 1.6 * Math.sin(3 * an)), lip = gauss(dc - size - 0.075, 0.075), gr = gauss(dc - size - 0.25, 0.07) * (0.5 + 0.5 * Math.cos(an - Math.PI * 0.9));
      z -= 0.24 * lip * (0.65 + 0.35 * pl); z += 0.10 * gr; val = Math.max(val, lip * Math.pow(1 - pl, 2) * 0.7, gr * 0.5); li *= 1 - 0.60 * smooth((size + 0.05 - dc) / 0.06);
      var k = (i * CO + j) * 6; h[k] = x; h[k + 1] = y; h[k + 2] = z; h[k + 3] = crest; h[k + 4] = val; h[k + 5] = li * (1 - 0.30 * val);
    }
    RETRO = { key: key, h: h }; return h;
  }

  /* Retroflexion: looking back up at the cardia from the gastric body, with the scope's own shaft coming out of it. The
     fundus is a deep bowl to one side; the cardia hugs the shaft with small pleats, and two ridges run down from it. */
  function buildRetro(st, t, B) {
    var deep = clamp((st.s - 41) / 13, 0, 1), air = clamp(st.air, 0, 1), ca = M.twist(st), cs = Math.cos(ca), sn = Math.sin(ca), T = TISSUE.stomach;
    var RO = 88, CO = 241, base = B.nv, rug = clamp(1.40 - 0.75 * air, 0.45, 1), size = 0.21 - 0.05 * deep, i, j;   // size: the shaft's half width on screen at the cardia
    var cx = 0.02, cy = -0.34, br = breath(t), H = retroField(size, rug, RO, CO, cx, cy);
    for (i = 0; i < RO; i++) for (j = 0; j < CO; j++) {
      var k = (i * CO + j) * 6, x = H[k], y = H[k + 1], z = Math.max(0.5, H[k + 2] * (1 + 0.012 * br)), X = x * cs - y * sn, Y = x * sn + y * cs;   // turned with the shaft
      B.vert(X * z, -Y * z, z, 0, 0, 1, 43.5 + x * 2.3, 2 + y * 1.1, 2.1, 0, T[0], T[1], T[2], H[k + 5], H[k + 3], H[k + 4], 1, z * 0.5);
    }
    B.gridNormals(base, RO, CO, TOLENS);
    B.grid(base, RO, CO);
    // The shaft: out of the cardia and past the lens on the near side.
    var zc = 2.05, p0 = [cx * zc, -(cy + 0.02) * zc, zc], p1 = [0.05 * 0.5, 1.9 * 0.5, 0.5], sb = B.nv, r0 = size * zc;
    sweep(B, function (u) { var x = lerp(p0[0], p1[0], u), y = lerp(p0[1], p1[1], u); x += 0.16 * zc * u * (1 - u); return [x * cs + y * sn, -x * sn + y * cs, lerp(p0[2], p1[2], u)]; }, 30, r0, 5, [0.085, 0.09, 0.10], 28);
    for (i = sb; i < B.nv; i++) { var q = i * FLOATS, L = B.v[q + 6] / 3; B.v[q + 6] = L * 5.2; B.v[q + 13] = 0.35 + 0.65 * smooth(L / 0.12); }
  }

  /* Automatic exposure, as an endoscope processor does it: the scene is metered over a coarse grid of the view (the nearest
     surface in each cell, lit as the shader lights it) and the gain set so its mean brightness is that of real frames of the region. */
  var METER = 18, meterZ = new Float32Array(METER * METER), WIDE = 1.75;
  function wide(st) { return st.camera || st.snare ? 1.15 : WIDE; }
  function aim(st) {   // mean brightness of HyperKvasir, GastroHUN and REAL-Colon frames by region
    if (st.retro) return 0.47; if (st.routeId === "colon") return st.snare ? 0.50 : 0.47;
    var s = st.s; return s < 16 ? 0.50 : (s < 35 ? 0.45 : (s < 41 ? 0.52 : (s < 53 ? 0.43 : 0.53)));
  }
  var pX = new Float32Array(MAXV), pY = new Float32Array(MAXV), cellV = new Int32Array(METER * METER * 3), cellB = new Float32Array(METER * METER * 3);
  function exposure(st, B) {
    var i, k, v = B.v, W = wide(st), zoom = 0.97 * (st.camera ? st.camera.zoom : 1), n = METER, cells = [], o, z;
    for (i = 0; i < n * n; i++) meterZ[i] = 1e9;
    for (i = 0; i < B.nv; i++) {   // small triangles: their corners will do
      o = i * FLOATS; z = v[o + 2]; pX[i] = pY[i] = NaN; if (z < 0.06) continue;
      var gx = pX[i] = (v[o] / z * zoom + 1) / 2 * n, gy = pY[i] = (v[o + 1] / z * zoom + 1) / 2 * n;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      k = Math.floor(gy) * n + Math.floor(gx); if (z < meterZ[k]) { meterZ[k] = z; cellV[k * 3] = cellV[k * 3 + 1] = cellV[k * 3 + 2] = i; cellB[k * 3] = 1; cellB[k * 3 + 1] = cellB[k * 3 + 2] = 0; }
    }
    for (i = 0; i < B.ni; i += 3) {   // the big ones beside the lens cover many cells
      var a = B.i[i], b = B.i[i + 1], c = B.i[i + 2], ax = pX[a], bx = pX[b], cx = pX[c], ay = pY[a], by = pY[b], cy = pY[c];
      var x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      if (!(x1 - x0 > 0.8 || y1 - y0 > 0.8) || x1 < 0 || y1 < 0 || x0 > n || y0 > n) continue;
      var area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (!(Math.abs(area) > 1e-9)) continue;
      for (var gyy = Math.max(0, Math.ceil(y0 - 0.5)); gyy <= Math.min(n - 1, y1 - 0.5); gyy++) for (var gxx = Math.max(0, Math.ceil(x0 - 0.5)); gxx <= Math.min(n - 1, x1 - 0.5); gxx++) {
        var px = gxx + 0.5, py = gyy + 0.5, wb = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area, wc = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area, wa = 1 - wb - wc;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        wa /= v[a * FLOATS + 2]; wb /= v[b * FLOATS + 2]; wc /= v[c * FLOATS + 2]; z = 1 / (wa + wb + wc); k = gyy * n + gxx;
        if (z < meterZ[k] || cellB[k * 3] === 1) { if (z > meterZ[k] * 1.02) continue; meterZ[k] = z; cellV[k * 3] = a; cellV[k * 3 + 1] = b; cellV[k * 3 + 2] = c; cellB[k * 3] = wa * z; cellB[k * 3 + 1] = wb * z; cellB[k * 3 + 2] = wc * z; }
      }
    }
    function at(k, f) { var q = 0; for (var e = 0; e < 3; e++) q += cellB[k * 3 + e] * v[cellV[k * 3 + e] * FLOATS + f]; return q; }
    for (k = 0; k < n * n; k++) {
      if (meterZ[k] > 1e8 || Math.abs(k % n + 0.5 - n / 2) + Math.abs(Math.floor(k / n) + 0.5 - n / 2) > 0.8 * n) continue;   // the octagon of the view
      if (at(k, 16) > 4) continue;
      var X = at(k, 0) * W, Y = at(k, 1) * W, Z = at(k, 2), nx = at(k, 3) / W, ny = at(k, 4) / W, nz = at(k, 5), d2 = X * X + Y * Y + Z * Z, d = Math.sqrt(d2), nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      var co = Math.max(0, -(X * nx + Y * ny + Z * nz) / (d * nl)), f = (co + 0.2) / 1.2;
      cells.push((f * Math.sqrt(f) * Math.pow(d2 + 0.05, -1.3) + 0.02 / (0.35 + 0.5 * d2)) * (at(k, 13) || 1));
    }
    if (cells.length < 12) return 8;
    var lo = 0.2, hi = 400, T = st.routeId === "colon" ? TISSUE.colon : TISSUE.stomach, r = Math.pow(T[0], 2.2), g = Math.pow(T[1], 2.2), b = Math.pow(T[2], 2.2), want = aim(st);
    for (var q = 0; q < 13; q++) {
      var m = Math.sqrt(lo * hi), sum = 0;
      for (i = 0; i < cells.length; i++) { var e = cells[i] * m; sum += 0.299 * Math.pow(1 - Math.exp(-r * e), 0.4545) + 0.587 * Math.pow(1 - Math.exp(-g * e), 0.4545) + 0.114 * Math.pow(1 - Math.exp(-b * e), 0.4545); }
      if (sum / cells.length < want) lo = m; else hi = m;
    }
    // It also guards the highlights: the brighter part of the view may come near white, not burn out, however dark the lumen is.
    cells.sort(function (x, y) { return x - y; });
    var top = cells[Math.floor(cells.length * 0.80)], cap = 1.15 / Math.max(1e-6, g * top);
    return lo * cap / Math.pow(Math.pow(lo, 4) + Math.pow(cap, 4), 0.25);
  }

  /* ---------- pattern tiles, made once: 256 x 256, seamless ----------
     A: r, g = slopes of the wet film's small bumps; b = soft patches; a = a labyrinth of ridges (the pit pattern of adenomas).
     B: r, g = slopes of long shallow creases; b = how dark the crease is; a = a second set of patches.
     All are sums of waves that fit the tile exactly, so nothing shows where it repeats. Stored as 0.5 + value / 6 sigma. */
  var TILE = 256, TILES = null;
  function makeTiles() {
    if (TILES) return TILES;
    var N = TILE, NN = N * N, ct = new Float32Array(N), i, x, y, seed = 1;
    for (i = 0; i < N; i++) ct[i] = Math.cos(i / N * TAU);
    function rnd() { return hash(seed++ * 0.731 + 3.17); }
    // ax, ay: how much each direction is stretched; lo, hi: waves across the tile.
    function waves(n, lo, hi, ax, ay) {
      var f = new Float32Array(NN), done = 0, guard = 0;
      while (done < n && guard++ < 4000) {
        var a = rnd() * TAU, k = lerp(lo, hi, rnd()), kx = Math.round(Math.cos(a) * k * ax), ky = Math.round(Math.sin(a) * k * ay), ph = Math.floor(rnd() * N);
        if (!kx && !ky) continue; if (ay > ax && Math.abs(ky) < lo * 0.7) continue;
        done++; kx = (kx % N + N) % N; ky = (ky % N + N) % N;
        for (y = 0; y < N; y++) { var p = ky * y + ph, o = y * N; for (x = 0; x < N; x++) f[o + x] += ct[(p + kx * x) & 255]; }
      }
      var g = Math.sqrt(2 / n); for (i = 0; i < NN; i++) f[i] *= g;
      return f;
    }
    function slopes(h) {
      var sx = new Float32Array(NN), sy = new Float32Array(NN), v = 0;
      for (y = 0; y < N; y++) for (x = 0; x < N; x++) { i = y * N + x; sx[i] = h[y * N + ((x + 1) & 255)] - h[y * N + ((x + 255) & 255)]; sy[i] = h[((y + 1) & 255) * N + x] - h[((y + 255) & 255) * N + x]; v += sx[i] * sx[i] + sy[i] * sy[i]; }
      v = Math.sqrt(v / NN / 2) || 1; for (i = 0; i < NN; i++) { sx[i] /= v; sy[i] /= v; }
      return [sx, sy];
    }
    function pack(a, b, c, d) { var o = new Uint8Array(NN * 4), e = [a, b, c, d]; for (i = 0; i < NN; i++) for (var q = 0; q < 4; q++) o[i * 4 + q] = clamp(Math.round((0.5 + e[q][i] / 6) * 255), 0, 255); return o; }
    var film = waves(22, 13, 24, 1, 1), fine = waves(16, 30, 46, 1, 1); for (i = 0; i < NN; i++) film[i] += 0.35 * fine[i];
    var S = slopes(film), A = pack(S[0], S[1], waves(14, 1.5, 5, 1, 1), waves(30, 10, 12.6, 1, 1));
    // Creases: rounded ridges with a narrow valley where the wave crosses zero, fading in and out along their length.
    var c = waves(9, 5, 9, 0.28, 1), on = waves(12, 1.5, 4, 1, 1), h = new Float32Array(NN), dk = new Float32Array(NN);
    for (i = 0; i < NN; i++) { var m = smooth(0.5 + on[i] * 0.45), v = Math.abs(c[i]); h[i] = m * Math.pow(Math.min(1, v * 0.9), 0.55); dk[i] = 3 * m * Math.pow(1 - Math.min(1, v * 2.6), 2); }
    S = slopes(h);
    TILES = { a: A, b: pack(S[0], S[1], dk, waves(16, 2, 7, 1, 1)) };
    return TILES;
  }

  /* ---------- shaders ---------- */
  var VS = [
    "uniform vec3 uFrame; uniform float uWide; attribute vec3 aPos; attribute vec3 aNrm; attribute vec4 aWall; attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aLes; attribute vec4 aTint;",
    "varying vec3 vPos; varying vec3 vNrm; varying vec4 vWall; varying vec4 vCol; varying vec4 vMat; varying vec4 vLes; varying vec4 vTint;",
    "void main(){",
    // An endoscope's lens is a fisheye: what it shows 45 degrees off the axis lies nearer 60. The screen keeps the model's own
    // projection (the tap test needs it); the light is worked out where the wall really is.
    "  vPos=vec3(aPos.xy*uWide,aPos.z); vNrm=vec3(aNrm.xy/uWide,aNrm.z); vWall=aWall; vCol=aCol; vMat=aMat; vLes=aLes; vTint=aTint;",
    "  float n=0.05, f=60.0;",
    "  gl_Position=vec4(aPos.x*0.97, aPos.y*0.97, aPos.z*(f+n)/(f-n)-2.0*f*n/(f-n), aPos.z);",
    "  gl_Position.xy=(gl_Position.xy-uFrame.xy*aPos.z)*uFrame.z;",
    "}"
  ].join("\n");

  var FS = [
    "#extension GL_OES_standard_derivatives : enable",
    "#ifdef GL_FRAGMENT_PRECISION_HIGH",
    "precision highp float;",
    "#else",
    "precision mediump float;",
    "#endif",
    "#define NDEC " + NDEC,
    "#define PI 3.14159265\n#define TAU 6.2831853\n",
    "varying vec3 vPos; varying vec3 vNrm; varying vec4 vWall; varying vec4 vCol; varying vec4 vMat; varying vec4 vLes; varying vec4 vTint;",
    "uniform float uContact, uZline, uFar, uExp, uTime, uTex, uColon, uOver;",
    "uniform vec3 uSq, uGa, uL0, uL1, uWb; uniform vec4 uPat; uniform sampler2D uT4; uniform vec4 uSkin;",
    "uniform vec4 uDecA[NDEC]; uniform vec4 uDecB[NDEC];",
    "uniform vec4 uFoamA[4]; uniform vec4 uFoamB;",
    // uPA, uPB: the pattern tiles. uT0 to uT2: real tissue detail as 0.5 x a ratio round 1 (scripts/endolab-wall-tiles.py): colon in uT0, or
    // squamous, gastric and duodenal. uT3: the throat picture, laid on the larynx.
    "uniform sampler2D uPA, uPB, uT0, uT1, uT2, uT3; uniform float uThroat;",
    "float h3(vec3 p){ p=fract(p*0.3183099+vec3(0.71,0.113,0.419)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }",
    "float vn(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);",
    "  return mix(mix(mix(h3(i),h3(i+vec3(1.,0.,0.)),f.x),mix(h3(i+vec3(0.,1.,0.)),h3(i+vec3(1.,1.,0.)),f.x),f.y),",
    "             mix(mix(h3(i+vec3(0.,0.,1.)),h3(i+vec3(1.,0.,1.)),f.x),mix(h3(i+vec3(0.,1.,1.)),h3(i+vec3(1.,1.,1.)),f.x),f.y),f.z); }",
    "float fbm(vec3 p){ return 0.5*vn(p)+0.25*vn(p*2.03+3.1)+0.125*vn(p*4.01+7.7)+0.0625*vn(p*8.05+1.3); }",
    "float fadeF(float lod, float f){ return 1.0-smoothstep(0.25,0.7,lod*f); }",
    // Tilt a normal by the rise of a height across one pixel (dx, dy); heights in cm. lim keeps it from turning over.
    "vec3 tilt(vec3 N, float dx, float dy, float lim){",
    "  vec3 p1=dFdx(vPos), p2=dFdy(vPos), r1=cross(p2,N), r2=cross(N,p1); float dt=dot(p1,r1), ad=abs(dt); vec3 g=sign(dt)*(dx*r1+dy*r2); float gl=length(g); if(gl>lim*ad) g*=lim*ad/max(gl,1e-20);",
    "  return ad<1e-14 ? N : normalize(ad*N-g); }",
    "vec3 tiltUV(vec3 N, vec2 uv, vec2 sl){ return tilt(N,dot(sl,dFdx(uv)),dot(sl,dFdy(uv)),1.6); }",
    "vec3 expose(vec3 e){ return vec3(1.0)-exp(-e); }",
    "void main(){",
    "  float zone=vMat.z; vec3 V=normalize(-vPos), N=normalize(vNrm); float dist2=dot(vPos,vPos);",

    /* Tools and blood on the bed: lit by the same two lights and the same exposure as the tissue. */
    "  if(zone>12.5&&zone<13.5){ float g=0.5+0.5*abs(dot(N,V)); gl_FragColor=vec4(vec3(0.16,0.80,0.76)*g,1.0); return; }",
    "  if(zone>8.5){",
    "    if(dot(N,V)<0.0) N=-N;",
    "    vec3 e=vec3(0.0), hi=vec3(0.0); vec3 R=reflect(-V,N); float wet=step(10.5,zone)*step(zone,11.5), steel=step(zone,9.5), film=0.0;",
    "    vec3 a=vec3(0.62,0.64,0.67); float gl=60.0, ks=0.8;",
    "    if(zone>14.5){ a=vec3(0.86,0.88,0.86); gl=20.0; ks=0.25; }",                                                      // net thread
    "    else if(zone>13.5){ a=vec3(0.07,0.08,0.09); gl=50.0; ks=0.5; }",                                                   // the band
    "    else if(wet>0.5){ float th=1.0-vMat.x; film=vn(vWall.xyz*7.0+vec3(0.0,0.0,uTime*0.3)); a=mix(vec3(0.66,0.115,0.10),vec3(0.36,0.016,0.018),smoothstep(0.0,0.45,th+0.25*(film-0.5))); gl=210.0; ks=1.5; N=normalize(N+0.17*vec3(vn(vPos*31.0)-0.5,vn(vPos*31.0+9.0)-0.5,0.0)); }",
    "    else if(steel<0.5){ float k=abs(dot(N,V)); a=mix(vec3(0.46,0.50,0.50),vec3(0.74,0.77,0.75),k*k)*(0.90+0.16*vn(vPos*17.0)); gl=90.0; ks=0.7; }",   // the catheter: blue plastic, a little see-through
    "    for(int k=0;k<2;k++){ vec3 Lv=(k==0?uL0:uL1)-vPos; float d2=dot(Lv,Lv); vec3 L=Lv*inversesqrt(d2); float at=pow(d2+0.05,-1.3), nl=max(dot(N,L),0.0), nh=max(dot(N,normalize(L+V)),0.0);",
    "      e+=pow(a,vec3(2.2))*(0.25+0.75*nl)*at*0.5; hi+=vec3(1.0,0.99,0.97)*(ks*pow(nh,gl)+0.08*ks*pow(nh,gl*0.12))*min(1.0,at*uExp*0.5); }",
    // Steel mirrors the pink wall round it, dark towards the lumen.
    "    if(steel>0.5){ float up=smoothstep(-0.5,0.7,-R.z), st=smoothstep(0.35,0.5,abs(fract(R.y*1.7+R.x)-0.5)); vec3 env=mix(vec3(0.16,0.10,0.10),vec3(0.92,0.74,0.68),up)*(0.65+0.75*st); e=env*(e*2.4+0.04); }",
    "    vec3 c=expose(e*uExp*(wet>0.5?1.0:0.62)); c=mix(c,vec3(1.0),clamp(hi,0.0,1.0)); gl_FragColor=vec4(pow(c,vec3(1.0/2.2)),1.0); return; }",

    /* Tissue. */
    "  float s=vWall.x, th=vWall.y, rn=max(vWall.z,0.02), tu=th/TAU, w=clamp(vLes.w,0.0,1.0); bool obj=zone>4.5;",
    "  float sT=s-min(vWall.w,0.0); vec2 uM=vec2(sT,th*max(rn,0.3)); vec3 p=vec3(s,cos(th)*rn*1.3,sin(th)*rn*1.3); float lod=max(length(dFdx(p)),length(dFdy(p)));",
    "  float wSq=max(0.0,1.0-abs(zone)), wGa=max(0.0,1.0-abs(zone-1.0)), wDu=max(0.0,1.0-abs(zone-2.0)), wCo=max(0.0,1.0-abs(zone-3.0));",
    "  float wBl=max(0.0,1.0-abs(zone-8.0)), wSh=max(0.0,1.0-abs(zone-5.0));",
    // Z-line: squamous above, salmon gastric below, along a jagged line with tongues.
    "  float zed=0.0;",
    "  if(uZline>0.0 && !obj && zone<1.5){",
    "    float jag=0.34*(vn(vec3(cos(th)*2.1,sin(th)*2.1,1.7))-0.5)+0.24*(vn(vec3(cos(th)*5.5,sin(th)*5.5,4.1))-0.5)+0.10*(vn(vec3(cos(th)*15.0,sin(th)*15.0,2.0))-0.5)+0.07*(vn(vec3(s*9.0,th*9.0,3.0))-0.5)+0.34*pow(max(0.0,cos(th*3.0+0.7)),9.0);",
    "    float q=s-(uZline-0.35-jag); wGa=smoothstep(-0.02,0.03,q); wSq=1.0-wGa; zed=exp(-q*q/0.004);",
    "  }",
    // Every tile repeats a whole number of times round the wall, so no seam shows. All are read here, outside any branch, so the mip level is right.
    "  vec2 uF0=vMat.w*vec2(sin(th),cos(th)); float big=zone>0.5&&zone<1.5&&wGa>0.5?1.0:0.0; vec4 A1=texture2D(uPA,vec2(sT*0.44,th*((big>0.5?4.0:2.0)/TAU))), A2=texture2D(uPA,vec2(sT*1.1+0.37,th*((big>0.5?9.0:4.0)/TAU)+0.21)), A3=texture2D(uPA,vec2(sT*2.1,th*(13.0/TAU)));",
    "  vec4 C1=texture2D(uPB,vec2(th*(2.0/TAU),sT*0.19)), C2=texture2D(uPB,vec2(sT*0.11+0.4+0.05*sin(th*2.0+s),th*(2.0/TAU)+0.05*sin(s*0.9+th)));",      // creases round the tube; creases along it
    // Real tissue at two scales: whole vessels and mottling, and the same tile finer for what is close to the lens.
    "  vec2 wv=0.02*vec2(sin(th*2.0+s*1.3),cos(s*1.7+th)); vec2 uA=vec2(sT*0.31,th*(2.0/TAU))+wv, uB=vec2(th*(5.0/TAU)+0.37,sT*0.83)+wv;",
    "  vec3 q0=texture2D(uT0,uA).rgb, q1=texture2D(uT0,uB).rgb, tis=q0, tif=q1;",
    "  if(uColon<0.5){ vec2 uG=vec2(sT*0.33,th*(4.0/TAU))+wv, uH=vec2(th*(9.0/TAU)+0.21,sT*0.80); vec3 g0=texture2D(uT1,uG).rgb, g3=texture2D(uT1,uH).rgb, d0=texture2D(uT2,uA*1.0).rgb, d3=texture2D(uT2,uB).rgb;",
    "    tis=q0*wSq+g0*wGa+d0*wDu; tif=q1*wSq+g3*wGa+d3*wDu; }",
    // Where the closed throat faces the lens, its detail is laid on from the front: run along the wall it would smear into rays.
    "  vec2 uF=vMat.w*vec2(sin(th),cos(th)); vec3 f0=texture2D(uT0,uF*0.36+0.13).rgb, f3=texture2D(uT0,uF*0.95+0.41).rgb; float face=uColon>0.5?wCo*smoothstep(88.3,89.3,s)*smoothstep(0.30,0.65,abs(N.z)):wSq*(1.0-smoothstep(18.5,20.5,s))*smoothstep(0.45,0.80,abs(N.z)); tis=mix(tis,f0,face); tif=mix(tif,f3,face);",
    "  float faceG=uColon>0.5?0.0:wGa*(1.0-step(98.0,uFar))*smoothstep(0.40,0.75,abs(N.z)); tis=mix(tis,texture2D(uT1,uF*0.42+0.13).rgb,faceG); tif=mix(tif,texture2D(uT1,uF*1.15+0.41).rgb,faceG);",
    "  tis=mix(vec3(1.0),tis*1.992,uTex); tif=mix(vec3(1.0),tif*1.992,uTex);",
    "  float pat=(A1.b-0.5)*6.0, pat2=(C1.a-0.5)*6.0;",                          // patches, about -2 to 2
    "  vec2 f1=(A1.rg-0.5)*6.0, f2=(A2.rg-0.5)*6.0;",        // slopes of the wet film
    "  float fl=uColon>0.5?face:step(zone,1.5)*(1.0-step(98.0,uFar))*smoothstep(0.35,0.70,abs(N.z)); f1=mix(f1,(texture2D(uPA,uF0*0.47+0.2).rg-0.5)*6.0,fl); f2=mix(f2,(texture2D(uPA,uF0*1.21+0.6).rg-0.5)*6.0,fl);",
    "  float k1=max(0.0,(C1.b-0.5)*2.0), k2=max(0.0,(C2.b-0.5)*2.0); vec2 g1=(C1.gr-0.5)*6.0, g2=(C2.rg-0.5)*6.0;",

    // The gullet's lining is even in colour: its detail is mostly light and dark.
    "  float gu=wSq*smoothstep(18.0,21.0,s)*(uZline>0.0?1.0-smoothstep(uZline-2.5,uZline-0.8,s):1.0); tis=mix(tis,vec3(dot(tis,vec3(0.3333))),0.62*gu); tif=mix(tif,vec3(dot(tif,vec3(0.3333))),0.62*gu);",
    "  vec3 alb=vCol.rgb; if(uZline>0.0 && zone<1.5 && !obj && abs(s-uZline)<2.5) alb=mix(uSq,uGa,wGa);",
    "  alb.gb*=mix(vec2(1.0),1.0+(vec2(0.05,0.07)*pat+vec2(0.03,0.03)*pat2)*(wCo+0.35*wGa+0.35*wDu+0.4*wSq),uTex);",
    // The tissue itself. The tiles were read from the finished picture, so they are laid on a little stronger than 1.
    "  float close=(1.0-smoothstep(0.003,0.012,lod)); vec3 det=pow(max(tis,vec3(0.05)),vec3(1.0,1.0,1.0)*(0.85*wCo+1.25*wSq+1.6*wGa+1.05*wDu))*mix(vec3(1.0),tif,0.75-0.40*wCo); det=mix(det,vec3(1.0),smoothstep(0.10,0.40,abs(vLes.z)));",   // the wall's own tile would streak up a stalk    // real lining is never one colour
    "  float bld=0.0, gloss=1.0, rough=1.0, fib=0.0, dry=0.0, h=0.0, ao=vCol.a; vec2 sl=vec2(0.0);",

    // Squamous: pale, smooth, matt; faint vessels, palisades just above the Z-line, and the fine rings of a real gullet.
    "  if(wSq>0.0){ float gul=step(20.0,s), thr=1.0-smoothstep(16.0,20.0,s); alb*=1.0-0.030*k1*wSq*gul; sl+=wSq*g1*0.022*gul;",
    // Fine rings round it, uneven and broken, as a real gullet shows close to.
    "    float rp=TAU*(sT*3.1+0.16*pat+0.13*pat2+0.12*sin(th*2.0+s*0.8)), ra=gu*fadeF(lod,3.4)*(0.35+0.65*smoothstep(-0.7,0.9,pat2-0.5*pat)); sl.x+=ra*0.11*sin(rp); alb*=1.0-ra*0.065*(0.5+0.5*cos(rp));",
    "    gloss=mix(gloss,0.70*(1.0-0.9*(1.0-smoothstep(14.5,16.5,s))),wSq); }",
    // Gastric: fine areae, soft creases between the folds; the antrum is smooth.
    "  if(wGa>0.0){ float body=uZline>0.0?smoothstep(40.6,42.5,s)*(1.0-smoothstep(52.0,56.0,s)):0.75; alb*=1.0-wGa*0.05*k2*body; sl+=wGa*g2*0.09*body; sl+=wGa*0.012*f2; gloss=mix(gloss,1.3+0.6*body,wGa); }",
    // Duodenal: a velvet of villi.
    "  if(wDu>0.0){ float vil=(A3.a-0.5)*6.0; float fv=fadeF(lod,22.0); alb*=1.0+wDu*fv*0.008*vil; alb*=1.0-0.05*k1*wDu; sl+=wDu*(g1*0.04+0.012*f2); gloss=mix(gloss,1.0,wDu); }",
    // Colonic: branching vessels seen through a clear lining, blurred in places, lost on the fold tops; fine creases beside the folds.
    "  if(wCo>0.0){ float cr=(0.4+0.6*vMat.x)*(1.0-smoothstep(87.0,89.5,s)); alb*=1.0-0.15*k1*wCo*cr; sl+=wCo*g1*(0.05+0.07*vMat.x)*(1.0-smoothstep(87.0,89.5,s)); }",
    "  if(!obj) alb*=mix(vec3(1.0),det,1.0-0.45*vMat.x);",
    "  if(uColon<0.5&&face>0.0&&uThroat>0.01){ vec3 tp=texture2D(uT3,vec2(clamp(1.0-abs(1.0-abs(0.5+uF.x*0.46)),0.004,0.996),clamp(1.0-abs(0.31-abs(uF.y)*0.46),0.69,0.996))).rgb; alb=mix(alb,clamp(vec3(0.97,0.47,0.40)*pow(max(tp/vec3(0.80,0.49,0.42),vec3(0.02)),vec3(1.05,0.95,0.9)),0.0,1.0),uThroat*face*(1.0-smoothstep(16.5,18.5,s))*(1.0-w)); }",
    "  alb=mix(alb,min(alb*vec3(1.0,1.13,1.16),vec3(1.0)),vMat.x*0.42);",             // fold tops: stretched, paler
    "  if(uColon<0.5 && !obj) { float vy=clamp(vMat.y,0.0,1.0); ao*=1.0-0.62*vy; alb.gb*=1.0-0.12*vy; }",   // creases between folds
    "  alb*=vec3(1.0)-vec3(0.0,0.12,0.10)*zed*0.6;",

    // Colon residue: patches of stool and cloudy fluid where the preparation is poor.
    "  if(uColon>0.5 && vMat.y>0.02){ float n=fbm(p*1.1+2.0)+0.06*vn(p*9.0), q0=1.0-vMat.y*0.75, pch=smoothstep(q0-0.035,q0+0.035,n), thk=smoothstep(q0,q0+0.12,n);",
    "    alb=mix(alb,mix(vec3(0.80,0.47,0.15),vec3(0.92,0.66,0.30),vn(p*6.0)),pch*(0.45+0.5*thk)); h+=thk*0.05*vn(p*5.0); alb=mix(alb,alb*vec3(0.97,0.95,0.80),vMat.y*0.5); }",

    // The lesion side of a growth: its own colour, fading into the wall at the rim.
    // Its pattern is laid on from three sides and blended, so it keeps its scale over the head, the sides and the neck.
    "  float gm=0.0; vec3 lesN=N, G=vec3(0.0), Fl=vec3(0.0);",
    "  if(w>0.001 && !obj){ vec3 q=vLes.xyz, dqx=dFdx(q), dqy=dFdy(q), bl=abs(cross(dqx,dqy)); bl/=max(max(bl.x,max(bl.y,bl.z)),1e-12); bl=bl*bl*bl; bl*=bl; bl/=bl.x+bl.y+bl.z;",
    "    float pitA=max(vTint.a,0.0)*(0.45+0.55*smoothstep(0.35,0.65,vn(vLes.xyz*2.3+4.0))), fA=max(-vTint.a,0.0), ld=max(length(dqx),length(dqy)), pf=1.0-smoothstep(0.022,0.065,ld), e=0.008; vec2 ex=vec2(e,0.0), ey=vec2(0.0,e);",
    "    vec2 qa=q.xy*1.22, qb=q.yz*1.22+0.37, qc=q.zx*1.22+0.71; float ga=texture2D(uPA,qa).a, gb=texture2D(uPA,qb).a, gc=texture2D(uPA,qc).a, gy=(ga*bl.z+gb*bl.x+gc*bl.y-0.5)*6.0;",
    "    vec2 sa=vec2(texture2D(uPA,qa+ex).a,texture2D(uPA,qa+ey).a)-ga, sb=vec2(texture2D(uPA,qb+ex).a,texture2D(uPA,qb+ey).a)-gb, sc=vec2(texture2D(uPA,qc+ex).a,texture2D(uPA,qc+ey).a)-gc;",
    "    G=(vec3(sa.x,sa.y,0.0)*bl.z+vec3(0.0,sb.x,sb.y)*bl.x+vec3(sc.y,0.0,sc.x)*bl.y)*(6.0/e*1.22);",                      // d(pattern)/d(cm of surface coordinate)
    "    vec4 fa=texture2D(uPA,q.xy*0.12+0.31), fb=texture2D(uPA,q.yz*0.12+0.13), fc=texture2D(uPA,q.zx*0.12+0.57); gm=(fa.b*bl.z+fb.b*bl.x+fc.b*bl.y-0.5)*6.0;",
    "    Fl=(vec3(fa.rg-0.5,0.0)*bl.z+vec3(0.0,fb.rg-0.5)*bl.x+vec3(fc.g-0.5,0.0,fc.r-0.5)*bl.y)*6.0;",
    "    float groove=(1.0-smoothstep(-0.65,0.25,gy))*pf*w*w, ridge=smoothstep(0.2,1.1,gy)*pf*w*w; vec3 tc=vTint.rgb; tc.gb*=1.0+vec2(0.05,0.06)*gm;",
    "    tc*=mix(vec3(1.0),vec3(0.95,0.70,0.70),groove*pitA); tc=mix(tc,min(tc*vec3(1.02,1.12,1.14),vec3(1.0)),ridge*pitA*0.8);",
    // Fibrin: stringy, cream, dull, with thin places.
    "    float str=vn(vec3(q.xy*vec2(9.0,26.0)+gm,1.0)), sp=vn(vec3(q.xy*31.0,5.0)); tc=mix(tc,tc*mix(vec3(0.90,0.78,0.66),vec3(1.05,1.08,1.10),smoothstep(0.25,0.75,0.6*str+0.4*sp)),fA);",
    "    vec3 ld0=q.xyz*0.115, lt; if(uColon>0.5) lt=texture2D(uT0,ld0.xy+0.1).rgb*bl.z+texture2D(uT0,ld0.yz+0.4).rgb*bl.x+texture2D(uT0,ld0.zx+0.7).rgb*bl.y; else lt=texture2D(uT1,ld0.xy*1.4+0.1).rgb*bl.z+texture2D(uT1,ld0.yz*1.4+0.4).rgb*bl.x+texture2D(uT1,ld0.zx*1.4+0.7).rgb*bl.y;",
    "    tc*=mix(vec3(1.0),pow(max(lt*1.992,vec3(0.05)),vec3(uColon>0.5?0.75:(vLes.z>20.0?0.7:1.5))),uTex);",
    "    alb=mix(alb,clamp(tc,0.0,1.0),w); sl*=1.0-w; h*=1.0-w; gloss=mix(gloss,mix(1.15,0.55,fA)*(uColon<0.5&&s<15.0?0.0:1.0),w); fib=max(fib,fA*w);",
    "    if(uThroat>0.5&&uColon<0.5&&s<15.0&&vLes.z<20.0){ vec2 tv=vLes.xy; vec3 tp=texture2D(uT3,clamp(1.0-abs(1.0-abs(tv)),0.004,0.996)).rgb; alb=mix(alb,clamp(vec3(0.97,0.47,0.40)*pow(max(tp/vec3(0.80,0.49,0.42),vec3(0.02)),vec3(1.05,0.80,0.72)),0.0,1.0),w); pitA=0.0; }",
    // An ulcer wears its picture (uSkin: where it is, picture units per surface unit, how much blood); uT4 is the same ulcer bleeding.
    "    if(uSkin.x>0.0&&abs(s-uSkin.x)<4.0){ vec2 tu2=vec2("+UC[0]+","+UC[1]+")+vLes.xy*uSkin.y; vec3 tp=mix(texture2D(uT3,tu2).rgb,texture2D(uT4,tu2).rgb,uSkin.z); tp=max(tp/vec3(0.824,0.525,0.424),vec3(0.02)); tp=min(pow(tp,vec3(1.10,1.18,1.12)),pow(tp,vec3(1.10,1.05,0.72))); alb=mix(vCol.rgb*mix(det,vec3(1.0),0.7),clamp(vCol.rgb*tp,0.0,1.0),w); pitA=0.0; fib=0.0; gloss=mix(gloss,0.5,w); bld=(1.0-smoothstep(0.05,0.22,tp.g))*w; }",
    "    vec3 g3=w*(G*0.0019*pitA*pf*w*w+Fl*0.04); lesN=tilt(N,dot(g3,dqx),dot(g3,dqy),1.2); G*=pitA*pf; }",
    // Marks painted on the wall: erosions, the appendix opening, pools, blood, the cushion of a lift.
    "  if(!obj){ float rw=max(vMat.w,0.001);",
    "    for(int i=0;i<NDEC;i++){ vec4 A=uDecA[i]; vec4 B=uDecB[i]; if(B.x<0.5) continue;",
    "      float dth=mod(th-A.y+PI,TAU)-PI, u=(s-A.x)/A.z; bool ang=(B.x<1.5)||(B.x>4.5&&B.x<5.5)||(B.x>6.5&&B.x<7.5); float v=ang?dth/A.w:dth*rw/A.w;",
    "      if(B.x>6.5&&B.x<7.5){ if(abs(s-A.x)>A.z*4.0||abs(v)>2.4) continue; } else if(abs(u)>1.6||abs(v)>1.6) continue;",
    "      float nz=vn(vec3(u*3.0+B.z,v*3.0,B.z*1.7)), n2=vn(vec3(u*11.0,v*9.0,B.z+3.0));",
    "      vec2 cm=vec2(s-A.x,dth*rw); vec3 c0=vec3(s-A.x,cos(th)*rw,sin(th)*rw)*mat3(0.80,0.36,-0.48,-0.60,0.48,-0.64,0.0,0.80,0.60)+B.z; float c1=vn(c0*4.5), c2=vn(c0*12.0+3.0), c3=vn(c0*30.0);",
    "      if(B.x<1.5){",   // erosion: a raw red flame with ragged edges and scraps of white slough, the lining round it flushed
    "        float wid=mix(0.25,1.0,clamp((u+1.0)*0.5,0.0,1.0))*sqrt(max(0.05,1.0-0.85*u*u)), r3=0.62*(c1-0.5)+0.42*(c2-0.5)+0.16*(c3-0.5), e=(B.y>0.5?abs(v)*0.95:abs(v)/wid)+r3, en=abs(u)+0.8*r3;",
    "        float ins=(1.0-smoothstep(B.y>0.5?0.70:0.76,B.y>0.5?0.84:0.88,e))*(1.0-smoothstep(0.74,0.92,en)), ery=(1.0-smoothstep(0.8,1.9,e))*(1.0-smoothstep(0.85,1.6,abs(u)));",
    "        if(B.y>0.5) ins*=0.30+0.70*smoothstep(0.34,0.46,0.6*c1+0.4*vn(c0*2.2+6.0));",               // grade D: confluent, with islands of paler lining left
    "        float core=smoothstep(0.55,0.70,0.65*vn(c0*3.4+7.0)+0.35*c2)*(1.0-smoothstep(0.45,0.75,e))*ins;",
    "        alb=mix(alb,alb*vec3(1.0,0.84,0.84),ery*0.6); alb=mix(alb,mix(vec3(0.86,0.22,0.19),vec3(0.93,0.36,0.31),0.6*c1+0.4*c2),ins*(0.72+0.25*c2)); alb*=mix(vec3(1.0),pow(tis,vec3(1.8))*tif,ins); alb=mix(alb,mix(vec3(0.95,0.78,0.70),vec3(0.90,0.72,0.56),c2),core*0.75);",
    "        h-=(B.y>0.5?0.0:0.007)*ins; ao*=1.0-0.10*ins*(1.0-core); gloss=mix(gloss,0.9,ins); fib=max(fib,core);",
    "      } else if(B.x<4.5){",   // the appendix: a dark crescent in the middle of two or three curved folds
    "        float d=length(vec2(u*1.05,v))+0.10*(nz-0.5), a=atan(v,u), arc=smoothstep(-2.3,-1.2,a)*(1.0-smoothstep(1.2,2.3,a));",
    "        d+=0.16*(c1-0.5)+0.05*(c2-0.5); float slit=(1.0-smoothstep(0.02,0.16,abs(d-0.38)))*arc, r2=(1.0-smoothstep(0.0,0.14,abs(d-0.78)))*arc*0.6, lip=(1.0-smoothstep(0.0,0.20,abs(d-0.58)))*arc;",
    "        alb=mix(alb,alb*vec3(0.55,0.30,0.32),slit*0.95); alb*=1.0-0.22*r2; ao*=1.0-0.62*slit-0.20*r2; h+=0.085*lip-0.07*slit+0.03*(1.0-smoothstep(0.0,0.3,d)); alb=mix(alb,alb*vec3(1.0,1.12,1.12),lip*0.6);",
    "      } else if(B.x<5.5){",   // a pool on the dependent wall, flat and mirror-like, deepest in the middle
    "        float e=length(vec2(u,v*(1.0+0.35*u*u)))+0.2*(nz-0.5)+0.08*(vn(vec3(u*9.0,v*9.0,B.z))-0.5), ins=1.0-smoothstep(0.7,1.0,e), deep=1.0-smoothstep(0.3,0.95,e);",
    "        vec3 fc=B.y<0.5?alb*vec3(0.98,1.02,0.80):mix(vec3(0.80,0.10,0.07),vec3(0.50,0.022,0.02),deep); float k=ins*(B.y<0.5?B.w:min(1.0,B.w*1.6));",
    "        alb=mix(alb,fc,k); sl*=1.0-0.85*k; h*=1.0-k; ao=mix(ao,1.0,k*0.7); dry=max(dry,k*0.55); gloss=mix(gloss,1.5,k);",
    "      } else if(B.x<6.5){ float d=length(vec2(u,v))+0.3*(nz-0.5), m2=(1.0-smoothstep(0.6,1.0,d))*B.w; alb=mix(alb,vec3(0.80,0.58,0.18),m2*0.6);",   // residue round a polyp's base
    "      } else if(B.x>6.5&&B.x<7.5){",   // blood from an ulcer: trickles over the edge and a pool below it, all in cm
    "        float du=s-A.x, amt=B.y, R=A.z, full=abs(A.w)*rw, dn=dth*rw*sign(A.w), n3=vn(c0*3.2+1.0), n4=vn(c0*9.0+3.0), near6=1.0-smoothstep(1.1*R,1.9*R,full);",
    // f: how far inside the blood's edge a point lies. Thin blood is a clear red film; thick blood is dark.
    "        float x=du-0.22*R*sin(dn*3.1+B.z), wd=R*(0.26+0.22*n3)+0.05*dn, f1b=(1.0-abs(x)/wd-0.35*(n4-0.5))*(1.0-smoothstep(full*amt-0.05,full*amt+0.15,dn))*step(0.0,dn)*(1.0-near6);",
    "        float x2=dn-0.16*R*sin(du*4.0+B.z), wd2=R*(0.24+0.24*n3), f2b=(1.0-abs(x2)/wd2-0.35*(n4-0.5))*(1.0-smoothstep(1.7*R*amt-0.05,1.7*R*amt+0.1,-du))*step(0.0,-du)*near6;",
    "        vec2 pc=mix(vec2(du,dn-max(full,1.5*R)),vec2(du+1.95*R,dn-0.10*R),near6); float pd=length(pc/vec2(R*(0.95+0.65*amt),R*(0.80+0.45*amt)))+0.80*(n3-0.5)+0.25*(n4-0.5), f3b=(1.0-pd)*smoothstep(0.35,0.75,amt);",
    "        float fb=max(max(f1b,f2b),f3b)*smoothstep(0.85*R,1.45*R,length(vec2(du,dth*rw))), bl=smoothstep(0.0,0.10,fb), thk=smoothstep(0.02,1.0,fb+0.10*(n4-0.5));",
    "        alb=mix(alb,max(alb*exp(-vec3(0.26,1.55,1.65)-thk*vec3(0.95,3.2,3.0)),vec3(0.22,0.010,0.010)),bl); sl*=1.0-0.75*bl; h=mix(h,0.05*smoothstep(0.0,0.5,fb),bl); ao=mix(ao,1.0,bl*0.5); gloss=mix(gloss,1.3,bl); dry=max(dry,bl*0.35); bld=max(bld,bl);",
    "      } else if(B.x>7.5){",   // the raised cushion of a lift; dyed fluid shows blue through the lining
    "        float d=length(vec2(u,v))+0.10*pat+0.07*pat2, m2=(1.0-smoothstep(0.50,1.05,d))*B.w*(1.0-w);",
    "        alb=mix(alb,B.y>0.5?mix(vec3(0.24,0.53,0.66),vec3(0.46,0.62,0.68),0.5+0.25*pat):alb*vec3(1.0,1.14,1.18),m2*(B.y>0.5?0.42+0.50*smoothstep(-0.45,0.45,pat2):0.6));",
    "      }",
    "    } }",

    // Saliva foam: a carpet of fine white bubbles. Each patch shrinks from its ragged edge as its amount falls.
    "  if(!obj && uColon<0.5 && uFoamB.x+uFoamB.y+uFoamB.z+uFoamB.w>0.02){ float fo=0.0;",
    "    for(int i=0;i<4;i++){ vec4 F=uFoamA[i]; float fa= i==0 ? uFoamB.x : (i==1 ? uFoamB.y : (i==2 ? uFoamB.z : uFoamB.w)); if(fa<0.02) continue;",
    "      float dth=mod(th-F.y+PI,TAU)-PI, e=length(vec2((s-F.x)/F.z,dth/F.w))+0.5*(fbm(vec3(s*2.2,cos(th)*1.6,sin(th)*1.6)+F.x)-0.5); fo=max(fo,1.0-smoothstep(fa*0.95-0.25,fa*0.95,e)); }",
    "    if(fo>0.0){ float fm=1.0+3.0*step(0.5,wGa), bd=9.0, dome=0.0, rim=0.0;",
    "      for(int L=0;L<2;L++){ float fL=float(L); vec2 fq=vec2(s*(5.5+3.5*fL),th*((30.0+19.0*fL)*fm/TAU))+fL*vec2(0.37,0.61); fq.y+=0.5*mod(floor(fq.x),2.0); vec2 ci=floor(fq);",
    "        vec2 fc=fract(fq)-0.5-(vec2(h3(vec3(ci,1.3+fL)),h3(vec3(ci,2.9+fL)))-0.5)*0.45; float br=0.26+0.26*h3(vec3(ci,7.0+fL)), dq=length(fc)/br;",
    "        if(dq<bd){ bd=dq; dome=sqrt(max(0.0,1.0-dq*dq)); rim=smoothstep(0.72,0.93,dq)*(1.0-smoothstep(0.93,1.04,dq)); } }",
    "      float ff=fadeF(lod,9.0*fm); vec3 nr=mix(alb*1.08+0.03,vec3(0.97,0.92,0.88),rim*(0.8-0.3*wGa)); alb=mix(alb,mix(alb*1.06+0.04,nr,ff),fo); h=mix(h,0.05*dome*ff,fo); gloss=mix(gloss,1.3,fo); } }",

    "  if(!obj && dot(lesN,V)<0.0 && w<0.01) lesN=-lesN;",

    "  if(wSh>0.0){ float m=vWall.x, ring=1.0-smoothstep(0.012,0.022,abs(fract(m*0.5)-0.5)); alb=mix(vec3(0.085,0.09,0.10),vec3(0.55,0.55,0.54),ring*0.8); ao=vCol.a; gloss=0.9; }",
    "  if(wBl>0.0){ gloss=2.2; ao=1.0; }",

    // Normals: Nd for the body of the light, Ng for the wet film that carries the glints.
    "  vec3 Nd=lesN, Ng; float near=1.0-smoothstep(0.008-0.004*wGa,0.032-0.018*wGa,lod);",
    "  if(!obj){ Nd=tiltUV(lesN,uM,sl); if(abs(h)>0.0005) Nd=tilt(Nd,dFdx(h),dFdy(h),0.8);",
    "    vec2 fs=f1*(0.25+0.17*wGa)+f2*(0.15-0.05*wGa)+sl*0.9; fs*=(1.0-0.75*dry)*(1.0-w); Ng=tiltUV(normalize(mix(N,Nd,0.6)),uM,fs);",
    "    if(w>0.001){ vec3 g4=w*(Fl*0.17+G*0.0008), dqx=dFdx(vLes.xyz), dqy=dFdy(vLes.xyz); Ng=tilt(Ng,dot(g4,dqx),dot(g4,dqy),1.6); } }",
    "  else { vec3 q=vPos*(wSh>0.0?9.0:26.0); Ng=normalize(N+(wSh>0.0?0.06:0.10)*vec3(vn(q)-0.5,vn(q+7.0)-0.5,vn(q+13.0)-0.5)); }",

    "  vec3 a=pow(clamp(alb,0.0,1.0),vec3(2.2)); a=mix(a,vec3(0.95,0.14,0.075),uContact*0.8);",
    // Two lights beside the lens. Light sinks into tissue and comes back red, so shade falls off softest in red.
    "  vec3 e=vec3(0.0); float hl=0.0, sheen=0.0; vec3 wr=vec3(0.26,0.13,0.10)*(1.0-0.8*wSh);",
    "  float patch1=smoothstep(-0.2-0.5*wGa,0.9-0.4*wGa,pat+0.6*pat2), lp=smoothstep(-0.9,0.7,gm); float mk=mix(0.05+0.95*patch1,0.4+0.6*lp,w), bead=mix(smoothstep(-0.35,0.35,(A2.a-0.5)*6.0),1.0,0.25*w);",
    // Where the gullet hugs the lens, light bounces between its folds and fills the wall that runs along the beam.
    "  float hug=gu*(1.0-smoothstep(0.35,0.80,vPos.z));",
    "  for(int k=0;k<2;k++){",
    "    vec3 Lv=(k==0?uL0:uL1)*min(1.0,0.15+vPos.z*1.9)-vPos; float d2=dot(Lv,Lv); vec3 L=Lv*inversesqrt(d2); float at=pow(d2+0.05,-1.3);",
    "    vec3 df=clamp((dot(Nd,L)+wr)/(1.0+wr),0.0,1.0); df=mix(df,max(df,vec3(0.62,0.60,0.60)),hug); e+=a*df*sqrt(df+0.02)*at*0.5;",
    "    vec3 H=normalize(L+V); float ng=max(dot(Ng,H),0.0), nh=max(dot(Nd,H),0.0), seen=smoothstep(0.02,0.25,dot(N,L));",
    // Glints: the film mirrors the light in small sharp-edged beads wherever it happens to face the lens.
    "    float g=pow(ng,230.0); hl+=smoothstep(0.16,0.42,g)*seen*mk*gloss*1.9*bead*mix(1.0,near,0.35+0.55*wGa)*(uOver>0.0?(uOver>0.99?0.7:0.4):1.0)*max(step(0.01,uOver),smoothstep(0.02,0.25,at*uExp*0.12)); sheen+=pow(nh,14.0)*seen*at*gloss;",
    "  }",
    "  if(uColon<0.5&&uOver<0.01) hl*=mix(1.0,smoothstep(0.30,1.0,vPos.z),(wGa+wSq)*(1.0-w));",     // beside the lens the film would smear into bristles; a real chip shows an even glare there
    "  hl*=1.0-step(0.01,min(fract(zone),1.0-fract(zone)));",   // tiles change scale where two regions meet: no glint on that line
    "  e+=a*vec3(1.0,0.70,0.62)*(0.016/(0.35+0.5*dist2)); e*=ao; e+=vec3(1.0,0.90,0.84)*sheen*0.0075*ao*(1.0-0.85*bld);",
    "  e*=1.0+uContact*0.8; e*=uWb;",
    "  float fz=smoothstep(uFar-5.0,uFar-0.6,vPos.z); e*=1.0-fz*fz*0.97;",
    "  vec3 c=expose(e*uExp); c=mix(c,vec3(1.0,0.985,0.965),clamp(hl*(1.0-0.8*uContact)*(1.0-fz)*(1.0-0.55*fib)*smoothstep(0.25,0.6,ao),0.0,1.0));",
    "  c=pow(c,vec3(1.0/2.2));",
        // Over video: solid where it stands up; a flat lesion is a stain on the wall that is there, so the frame shows through.
    "  float al=uOver>0.0?smoothstep(0.02,0.5,w)*uOver:1.0; gl_FragColor=vec4(c*al,al);",
    "}"
  ].join("\n");
  /* Camera pass: the scene frame, softened a little as a real video chip is, with bloom round the glare (wet
     highlights clip to white and bleed) and a fine moving sensor grain. Pixels stay where they are. */
  var PVS = "attribute vec2 aP; varying vec2 vUv; void main(){ vUv=aP*0.5+0.5; gl_Position=vec4(aP,0.0,1.0); }";
  var PFS = [
    "precision mediump float;",
    "uniform sampler2D uS; uniform vec2 uPx; uniform float uT, uRed, uNbi;",
    // The lens: uLens = fog, smear, wet film, smear seed; uDrop = a drop's centre, radius (uv) and strength;
    // uMb = motion over one exposure (uv): pan x, pan y, roll (rad), zoom.
    "uniform vec4 uLens, uDrop, uMb;",
    "varying vec2 vUv;",
    "float hh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }",
    // Smooth blotches from sines (no hash: stays clean at medium precision on phones).
    "float blob(vec2 p, float k){ return 0.5+0.25*sin(p.x*3.1+1.7*sin(p.y*2.3+k))+0.25*sin(p.y*3.7+1.3*sin(p.x*2.9-k)); }",
    "vec3 br(vec2 o){ vec3 c=texture2D(uS,vUv+o).rgb; return vec3(max(min(c.r,min(c.g,c.b))-0.8,0.0)); }",
    "void main(){",
    "  vec4 s0=texture2D(uS,vUv); vec3 c=s0.rgb;",
    "  float rr=length(vUv-0.5)*2.0;",
    // Lens effects (measured on real video): fog clears from the middle out in patches; a smear of mucus blurs part of
    // the view; a wash leaves a rippling film and a drop that magnifies and blurs what is behind it; a fast move blurs.
    "  float fogL=0.0, smL=0.0, dIn=0.0, dR=0.0, lb=0.0; vec2 dd=vec2(0.0);",
    "  if(uLens.x+uLens.y+uLens.z+uDrop.w+abs(uMb.x)+abs(uMb.y)+abs(uMb.z)+abs(uMb.w)>0.0005){",
    "    vec2 q=vUv-0.5, uv=vUv;",
    "    fogL=clamp(uLens.x*1.6-0.4+0.45*rr+0.5*(blob(q*3.0,1.3)-0.5),0.0,1.0)*step(0.001,uLens.x);",
    "    smL=uLens.y*smoothstep(0.3,0.6,blob(q*2.4+uLens.w,uLens.w*3.0));",
    "    uv+=uLens.z*0.005*vec2(sin(q.y*23.0+uT*2.0),sin(q.x*19.0-uT*1.7));",
    "    if(uDrop.w>0.0){ dd=(vUv-uDrop.xy)/uDrop.z; dd.y/= dd.y>0.0 ? 1.35 : 1.0; dR=length(dd); dIn=(1.0-smoothstep(0.6,1.05,dR))*uDrop.w;",
    "      uv=mix(uv,uDrop.xy+dd*uDrop.z*(0.62+0.38*dR*dR),dIn); }",
    "    float rad=0.04*fogL+0.03*uLens.z+0.04*smL+0.016*dIn;",
    "    vec2 mv=uMb.xy+uMb.z*vec2(-q.y,q.x)+uMb.w*q;",
    "    lb=clamp((rad+length(mv))/0.006,0.0,1.0);",
    "    vec3 acc=vec3(0.0);",
    "    for(int i=0;i<12;i++){ float fi=float(i); float a=fi*2.39996; vec2 o=vec2(cos(a),sin(a))*sqrt((fi+0.5)/12.0)*rad+mv*(fi/11.0-0.5); acc+=texture2D(uS,uv+o).rgb; }",
    "    c=mix(texture2D(uS,uv).rgb,acc/12.0,lb);",
    "  }",
    "  vec3 b=texture2D(uS,vUv+vec2(uPx.x,0.0)).rgb+texture2D(uS,vUv-vec2(uPx.x,0.0)).rgb+texture2D(uS,vUv+vec2(0.0,uPx.y)).rgb+texture2D(uS,vUv-vec2(0.0,uPx.y)).rgb;",
    // The scene is drawn without multisampling (WebGL 1), so edges are smoothed here: along the edge, half a pixel each way.
    "  { vec3 lw=vec3(0.3,0.59,0.11); float nw=dot(texture2D(uS,vUv+uPx*vec2(-1.0,1.0)).rgb,lw), ne=dot(texture2D(uS,vUv+uPx).rgb,lw), sw=dot(texture2D(uS,vUv-uPx).rgb,lw), se=dot(texture2D(uS,vUv+uPx*vec2(1.0,-1.0)).rgb,lw);",
    "    float lo=min(min(nw,ne),min(sw,se)), up=max(max(nw,ne),max(sw,se)); vec2 dr=vec2((sw+se)-(nw+ne),(nw+sw)-(ne+se)); dr*=1.0/(min(abs(dr.x),abs(dr.y))+max((nw+ne+sw+se)*0.03,0.008)); dr=clamp(dr,-6.0,6.0)*uPx;",
    "    vec3 ea=0.5*(texture2D(uS,vUv-dr*0.1667).rgb+texture2D(uS,vUv+dr*0.1667).rgb); if(up-lo>0.05) c=mix(ea,c,lb); }",
    "  c=mix(c,b*0.25,0.05*(1.0-lb));",
    // The wall right next to the lens is nearer than the focus, so only the outer rim softens slightly.
    "  float df=smoothstep(0.84,1.0,rr)*0.7;",
    "  if(df>0.05){ vec3 bb=vec3(0.0); for(int i=0;i<8;i++){ float a=float(i)*0.785398+0.3; bb+=texture2D(uS,vUv+uPx*vec2(cos(a),sin(a))*df*2.0).rgb; } c=mix(c,bb*0.125,min(1.0,df*0.3)*(1.0-lb)); }",
    "  vec3 bl=vec3(0.0);",
    // Eight taps on a ring, turned a little each ring, so the bloom is round with no cross.
    "  for(int i=0;i<8;i++){ float a=float(i)*0.785398; bl+=br(uPx*vec2(cos(a),sin(a))*3.0)+0.7*br(uPx*vec2(cos(a+0.39),sin(a+0.39))*7.0)+0.4*br(uPx*vec2(cos(a+0.2),sin(a+0.2))*12.0); }",
    "  c+=bl*0.07*vec3(1.0,0.93,0.9);",
    "  c=c+vec3(0.010,0.005,0.005)*(1.0-c);",
    // Where the mesh left a hole (wall nearer than the near plane at the rim, or past the far end in the middle), show
    // what a scope shows there: an out-of-focus, bright wall at the rim and darkness down the lumen.
    "  if(s0.a<0.5){ vec4 nb=vec4(0.0); vec4 nbNear=vec4(0.0); for(int i=0;i<12;i++){ float a=float(i)*0.5236; for(int j=1;j<4;j++){ vec4 q=texture2D(uS,vUv+uPx*vec2(cos(a),sin(a))*float(j*j)*4.0); nb+=vec4(q.rgb*q.a,q.a); if(j==1) nbNear+=vec4(q.rgb*q.a,q.a); } } vec3 avg=nb.a>0.5 ? nb.rgb/nb.a : vec3(0.0); vec3 avgN=nbNear.a>0.5 ? nbNear.rgb/nbNear.a : vec3(0.0); c=(rr>0.86 && dot(avgN,vec3(0.333))>0.14 && dot(avg,vec3(0.333))>0.14) ? avg*1.05 : vec3(0.025,0.006,0.005); }",
    // Fog is a milky veil (real fogged frames: contrast down a third, the darkest parts lifted); a smear a thinner one;
    // the drop has a dark lower meniscus and a bright crescent towards the light.
    "  float lu0=dot(c,vec3(0.333));",
    "  c=mix(c,c*0.35+vec3(0.4,0.25,0.2)*(0.7+0.6*lu0),0.55*fogL);",
    "  c=mix(c,c*0.62+vec3(0.27,0.18,0.15),0.85*smL); c=mix(c,c*0.9+vec3(0.08,0.05,0.04),uLens.z);",
    "  if(dIn>0.0||dR<1.1){ float rim=smoothstep(0.55,0.95,dR)*(1.0-smoothstep(0.95,1.2,dR))*uDrop.w;",
    "    c*=1.0-0.1*rim*clamp(-dd.y/max(dR,0.001)+0.2,0.0,1.0); c+=vec3(1.0,0.97,0.95)*0.22*rim*pow(clamp(dot(dd/max(dR,0.001),vec2(-0.55,0.83)),0.0,1.0),3.0); }",
    // Red-out: with the lens on the wall the whole view goes a soft, even orange-red (measured on real red-out frames).
    "  c=mix(c,vec3(0.86,0.40,0.22)*(1.08-0.3*rr*rr)+(c-vec3(dot(c,vec3(0.333))))*0.15,smoothstep(0.3,0.9,uRed));",
    // Narrow Band Imaging: the display's red shows the green (540 nm) light and its green and blue the blue (415 nm) light,
    // so mucosa turns a near-neutral grey and vessels, which drink both, stand out dark.
    "  if(uNbi>0.5){ c=vec3(c.g,c.b*0.9+c.g*0.25,c.b*0.95+c.g*0.12)*1.04; }",
    "  c+=((hh(gl_FragCoord.xy*0.37+uT)-0.5)*0.034+(vec3(hh(floor(gl_FragCoord.xy*0.5)+uT),hh(floor(gl_FragCoord.xy*0.5)+uT+3.0),hh(floor(gl_FragCoord.xy*0.5)+uT+7.0))-0.5)*0.022)*(0.4+c)*(1.0-smoothstep(0.86,0.99,dot(c,vec3(0.333))));",
    "  gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);",
    "}"
  ].join("\n");

  /* Where the view's content sits (the lumen 3 cm ahead, the twist, the depth), and how far it moves during one
     exposure of a video chip (about 1/50 s) between two poses dt seconds apart, in camera-pass uv: [pan x, pan y
     (uv y is up), roll in radians, zoom]. A jump of more than a quarter second is a pause, not a move. */
  var SHUTTER = 1 / 50, MB_MAX = 0.05;
  function viewPose(st) { var c = M.ringCentre(st, 3); return { x: c.x, y: c.y, tq: M.twist(st), s: st.s }; }
  function motionBlur(a, b, dt) {
    if (!a || !b || !(dt > 0.001) || dt > 0.25) return [0, 0, 0, 0];
    var k = SHUTTER / dt, px = (b.x - a.x) * k * 0.485, py = -(b.y - a.y) * k * 0.485;
    var pl = Math.sqrt(px * px + py * py); if (pl > MB_MAX) { px *= MB_MAX / pl; py *= MB_MAX / pl; }
    var roll = clamp(angGap(b.tq, a.tq) * k, -0.08, 0.08), zoom = clamp((b.s - a.s) * 0.4 * k, -0.06, 0.06);
    return [px, py, roll, zoom];
  }

  function compile(gl, type, src) {
    var sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { var log = gl.getShaderInfoLog(sh); gl.deleteShader(sh); throw new Error("shader: " + log); }
    return sh;
  }

  function supported() {
    try {
      if (!enabled() || !G.document) return false;
      var c = G.document.createElement("canvas");
      var gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      var ok = !!(gl && gl.getExtension("OES_standard_derivatives"));
      var lose = gl && gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
      return ok;
    } catch (e) { return false; }
  }

  var TEXV = (G.ENDOLAB_LOADER && G.ENDOLAB_LOADER.V) || "edl3";
  // Real tissue detail (scripts/endolab-wall-tiles.py); the last is the throat picture the real view uses, for the larynx.
  var TEXF = ["wall-squamous.jpg", "wall-gastric.jpg", "wall-duodenum.jpg", "wall-colon.jpg", "og-280.jpg"];

  /* Light needed for the colon wall to show at brightness Y (0 to 1), and the tint that takes its colour to rgb: used to
     light a growth like the video frame it is drawn on. */
  function matchLight(rgb) {
    var T = TISSUE.colon, a = [Math.pow(T[0], 2.2), Math.pow(T[1], 2.2), Math.pow(T[2], 2.2)], Y = clamp(0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2], 0.27, 0.8), lo = 0.01, hi = 14, c = [0, 0, 0], i, k;
    for (i = 0; i < 16; i++) { var m = (lo + hi) / 2; for (k = 0; k < 3; k++) c[k] = Math.pow(1 - Math.exp(-a[k] * m), 1 / 2.2); if (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < Y) lo = m; else hi = m; }
    return { e: lo, wb: [1, clamp(Math.pow((rgb[1] + 0.02) / (c[1] + 0.02) * (c[0] + 0.02) / (rgb[0] + 0.02), 1.6), 0.8, 1.7), clamp(Math.pow((rgb[2] + 0.02) / (c[2] + 0.02) * (c[0] + 0.02) / (rgb[0] + 0.02), 1.6), 0.8, 1.9)] };
  }

  /* create(canvas): returns a view { draw(st, opts), drawDrill(q, opts), overlay(...), dispose() } or null when WebGL is missing. */
  function create(canvas, glIn) {
    var gl = glIn;
    try {
      if (!gl) {
        var o = { antialias: true, alpha: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "default" };
        gl = canvas.getContext("webgl", o) || canvas.getContext("experimental-webgl", o);
      }
      if (!gl || !gl.getExtension("OES_standard_derivatives")) return null;
      var prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    } catch (e) { if (G.console) G.console.warn("endolab-gl", e && e.message); return null; }
    var loc = {}, names = ["aPos", "aNrm", "aWall", "aCol", "aMat", "aLes", "aTint"], sizes = [3, 3, 4, 4, 4, 4, 4], offs = [0, 3, 6, 10, 14, 18, 22];
    names.forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); });
    ["uFrame", "uWide", "uContact", "uZline", "uFar", "uExp", "uTime", "uTex", "uColon", "uOver", "uSq", "uGa", "uL0", "uL1", "uWb", "uPat", "uPA", "uPB", "uT0", "uT1", "uT2", "uT3", "uT4", "uSkin", "uThroat", "uFoamB"].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    // Arrays by their first element: some WebGL implementations only answer to the [0] form.
    loc.uDecA = gl.getUniformLocation(prog, "uDecA[0]"); loc.uDecB = gl.getUniformLocation(prog, "uDecB[0]"); loc.uFoamA = gl.getUniformLocation(prog, "uFoamA[0]");
    var foamA = new Float32Array(NFOAM * 4), foamB = new Float32Array(4), decA = new Float32Array(NDEC * 4), decB = new Float32Array(NDEC * 4);
    var vb = gl.createBuffer(), ib = gl.createBuffer(), B = new Buf(), dead = false, texs = [], texReady = 0;
    // Sharp tiles on a wall seen at a grazing angle smear into radial streaks without anisotropic filtering.
    var aniso = gl.getExtension("EXT_texture_filter_anisotropic") || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    function finish() {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    // A picture whose sides are not powers of two: no repeat and no smaller copies in WebGL 1.
    function plain() { [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]); }); }
    var P = makeTiles(), pats = [P.a, P.b].map(function (d) { var x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TILE, TILE, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); finish(); return x; });
    // Ulcer pictures, fetched when an ulcer first comes into view. Resized to a power of two so they keep smaller copies for a distance.
    var skins = {};
    function skin(f) {
      var k = skins[f]; if (k) return k.ready ? k.tex : null;
      k = skins[f] = { tex: gl.createTexture(), ready: false }; if (!G.Image || !G.document) return null;
      var img = new G.Image();
      img.onload = function () {
        if (dead) return; var c = G.document.createElement("canvas"); c.width = c.height = 512; c.getContext("2d").drawImage(img, 0, 0, 512, 512);
        gl.bindTexture(gl.TEXTURE_2D, k.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); finish(); k.ready = true;
      };
      img.src = "/assets/endolab/" + f + "?v=" + TEXV; return null;
    }
    TEXF.forEach(function (f, i) {
      var x = texs[i] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));   // plain until the tile loads
      if (!G.Image) return;
      var img = new G.Image();
      img.onload = function () { if (dead) return; gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); if (img.width & (img.width - 1)) plain(); else finish(); texReady++; };
      img.src = "/assets/endolab/" + f + "?v=" + TEXV;
    });
    try { if (!SC && G.fetch && !(G.localStorage && G.localStorage.getItem("smd_endolab_throat") === "0")) G.fetch("/assets/endolab/throat.bin?v=1").then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) { if (b) setThroat(b); }, function () {}); } catch (e) {}
    var post = null, fbo = null, fTex = null, fDepth = null, fW = 0, fH = 0, quad = null;
    try {
      post = gl.createProgram();
      gl.attachShader(post, compile(gl, gl.VERTEX_SHADER, PVS)); gl.attachShader(post, compile(gl, gl.FRAGMENT_SHADER, PFS));
      gl.linkProgram(post);
      if (!gl.getProgramParameter(post, gl.LINK_STATUS)) post = null;
    } catch (e) { post = null; }
    if (post) {
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      loc.paP = gl.getAttribLocation(post, "aP");
      ["uS", "uPx", "uT", "uRed", "uNbi", "uLens", "uDrop", "uMb"].forEach(function (n) { loc["p" + n] = gl.getUniformLocation(post, n); });
    }
    // The frame target, made or resized to the canvas; false if this device cannot render to a texture.
    function target(W, H) {
      if (!post) return false;
      if (fbo && fW === W && fH === H) return true;
      if (!fbo) { fbo = gl.createFramebuffer(); fTex = gl.createTexture(); fDepth = gl.createRenderbuffer(); }
      gl.bindTexture(gl.TEXTURE_2D, fTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindRenderbuffer(gl.RENDERBUFFER, fDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fDepth);
      var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { post = null; return false; }
      fW = W; fH = H; return true;
    }
    /* Draw the built scene into the bound target. ex: exposure; wb: white balance; over: only a growth, on clear glass. */
    function paint(st, sc, t, ex, wb, over) {
      gl.useProgram(prog);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      if (over) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, B.v.subarray(0, B.nv * FLOATS), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, B.i.subarray(0, B.ni), gl.DYNAMIC_DRAW);
      for (var k = 0; k < names.length; k++) {
        var l = loc[names[k]]; if (l < 0) continue;
        gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sizes[k], gl.FLOAT, false, FLOATS * 4, offs[k] * 4);
      }
      var colon = st.routeId === "colon", sq = TISSUE.oesophagus, ga = TISSUE.stomach;
      gl.uniform1f(loc.uContact, veil(st)); gl.uniform1f(loc.uTime, t % 97);
      gl.uniform1f(loc.uZline, st.routeId === "ogd" && !st.retro ? 39.15 : -1);
      var focus = st.snare && !st.camera && wallScreen(st, st.findings[0].at, Math.PI, t, 0.012 * breath(t));
      if (st.camera) gl.uniform3f(loc.uFrame, 0, 0, st.camera.zoom);
      else gl.uniform3f(loc.uFrame, focus ? focus.x * 0.97 : 0, focus ? -focus.y * 0.97 : 0, focus ? (st.snare.phase ? 1.85 : 12.6 / st.snare.size) : 1);
      gl.uniform1f(loc.uWide, wide(st));
      gl.uniform1f(loc.uFar, sc.retro || over ? 99 : FAR);
      gl.uniform1f(loc.uExp, ex); gl.uniform3f(loc.uWb, wb[0], wb[1], wb[2]); gl.uniform1f(loc.uOver, over || 0);
      gl.uniform1f(loc.uTex, texReady >= TEXF.length ? 1 : 0); gl.uniform1f(loc.uColon, colon ? 1 : 0);
      gl.uniform3f(loc.uSq, sq[0], sq[1], sq[2]); gl.uniform3f(loc.uGa, ga[0], ga[1], ga[2]);
      gl.uniform3f(loc.uL0, -0.16, -0.07, 0.0); gl.uniform3f(loc.uL1, 0.16, -0.07, 0.0);
      gl.uniform1f(loc.uThroat, texReady >= TEXF.length ? (SC && !colon ? smooth((st.s - 13.2) / 1.2) : 1) : 0);   // the painted lining only once the sculpted throat is behind the tip
      var us = B.skin, red = us && (us.cls === "Ia" || us.cls === "Ib") ? 1 : 0, uk = us && skin("lx-f-" + (red ? "III" : us.cls) + "-bulb-04.jpg"), ur = red && skin("lx-f-" + us.cls + "-bulb-04.jpg");
      if (red && !ur) uk = null;
      gl.uniform4f(loc.uSkin, uk ? us.at : 0, uk ? us.k : 0, red ? us.film : 0, 0);
      [pats[0], pats[1], texs[colon ? 3 : 0], texs[1], texs[2], uk || texs[4], ur || texs[4]].forEach(function (x, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(loc[["uPA", "uPB", "uT0", "uT1", "uT2", "uT3", "uT4"][i]], i); });
      gl.activeTexture(gl.TEXTURE0);
      decA.fill(0); decB.fill(0);
      for (var d = 0; d < sc.decals.length && d < NDEC; d++) {
        var e = sc.decals[d];
        decA[d * 4] = e.s; decA[d * 4 + 1] = e.th; decA[d * 4 + 2] = e.hl; decA[d * 4 + 3] = e.hw;
        decB[d * 4] = e.kind; decB[d * 4 + 1] = e.cls; decB[d * 4 + 2] = e.seed % 97; decB[d * 4 + 3] = e.x;
      }
      gl.uniform4fv(loc.uDecA, decA); gl.uniform4fv(loc.uDecB, decB);
      foamA.fill(0); foamB.fill(0);
      for (var fi = 0; fi < sc.foam.length; fi++) { var fo = sc.foam[fi]; foamA[fi * 4] = fo.s; foamA[fi * 4 + 1] = fo.th; foamA[fi * 4 + 2] = fo.hl; foamA[fi * 4 + 3] = fo.hw; foamB[fi] = fo.a; }
      gl.uniform4fv(loc.uFoamA, foamA); gl.uniform4fv(loc.uFoamB, foamB);
      gl.drawElements(gl.TRIANGLES, B.ni, gl.UNSIGNED_SHORT, 0);
      for (var k2 = 0; k2 < names.length; k2++) if (loc[names[k2]] >= 0) gl.disableVertexAttribArray(loc[names[k2]]);
      gl.disable(gl.BLEND);
    }
    // Exposure follows the view with a short lag, as a real processor's auto exposure does.
    var expS = null, lastNow = null, lastPass = false, pose = null, mb = [0, 0, 0, 0];

    function draw(st, opts) {
      if (dead) return;
      opts = opts || {};
      var t = (opts.now || 0) / 1000;
      var W = canvas.width, H = canvas.height;
      var pass = target(W, H); lastPass = !!pass;
      gl.bindFramebuffer(gl.FRAMEBUFFER, pass ? fbo : null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0.07, 0.015, 0.012, pass ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var sc = buildScene(st, t, opts, B);
      if (!B.ni) { if (pass) gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
      var ex = exposure(st, B), now = opts.now || 0;
      // Motion blur: how far the view moved over one exposure, eased over a couple of frames.
      var p2 = viewPose(st), mn = opts.force || lastNow == null ? [0, 0, 0, 0] : motionBlur(pose, p2, (now - lastNow) / 1000);
      for (var mi = 0; mi < 4; mi++) mb[mi] = mb[mi] * 0.45 + mn[mi] * 0.55;
      pose = p2;
      if (expS == null || opts.force || lastNow == null) expS = ex;
      else expS += (ex - expS) * clamp((now - lastNow) / 1000 * 3.0, 0, 1);
      lastNow = now;
      // This patient and this processor (seeded, so a run looks the same throughout): exposure bias and white balance.
      // Real frames vary this much from one patient and one unit to the next.
      var sd = st.seed || 1, hp = function (k) { var x = Math.sin(sd * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
      paint(st, sc, t, expS * (0.88 + 0.24 * hp(1)), [1, 0.93 + 0.16 * hp(4), 0.90 + 0.24 * hp(5)], 0);
      if (pass) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST);
        gl.useProgram(post);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fTex);
        gl.uniform1i(loc.puS, 0); gl.uniform2f(loc.puPx, 1 / W, 1 / H); gl.uniform1f(loc.puT, (now / 1000) % 97);
        gl.uniform1f(loc.puRed, veil(st)); gl.uniform1f(loc.puNbi, st.light === "nbi" ? 1 : 0);
        var ln = st.lens || {}, water = !!(G.ENDOLAB_WATER && G.ENDOLAB_WATER.ready()), dp = water ? null : ln.drop;   // the water layer draws its own drops
        gl.uniform4f(loc.puLens, ln.fog || 0, ln.smear || 0, (ln.wet || 0) * (water ? 0.2 : 1), ln.smearSeed || 0);
        gl.uniform4f(loc.puDrop, dp ? 0.5 + 0.485 * dp.x : 0, dp ? 0.5 - 0.485 * dp.y : 0, dp ? 0.485 * dp.r : 1, dp ? dp.a : 0);
        gl.uniform4f(loc.puMb, mb[0], mb[1], mb[2], mb[3]);
        gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(loc.paP);
        gl.vertexAttribPointer(loc.paP, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disableVertexAttribArray(loc.paP);
      }
    }
    /* The same growth over a real video frame: only finding f, on clear glass, lit to match the frame (rgb: the frame's colour
       beside it, 0 to 1). Drawn on this view's own canvas, which is hidden while video shows, then copied to ctx.
       at (optional): where the video wall moved it, in view units. Returns false when it could not draw. */
    function overlay(ctx, st, f, rgb, at) {
      if (dead || gl.isContextLost()) return false;
      var W = canvas.width, H = canvas.height, m = matchLight(rgb), z = Math.max(0.4, f.at - st.s), sc = buildScene(st, 0, { force: true, only: f }, B);
      if (!B.ni) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var p = M.project(st, f.at, f.clock, 0.9), d2 = z * z * (1 + (p ? (p.x * p.x + p.y * p.y) * WIDE * WIDE : 0));
      var solid = { IIa: 0.80, IIb: 0.55, IIc: 0.78 }[f.cls] || 1;   // it stands out towards the lights, so it is a little brighter than the wall
      paint(st, sc, 0, m.e * Math.pow(d2 * 0.85 + 0.05, 1.3) * (solid < 1 ? 2.6 : 1.9), m.wb, solid);
      var dx = at ? at[0] : 0, dy = at ? at[1] : 0, w = ctx.canvas.width, h = ctx.canvas.height;
      ctx.drawImage(canvas, dx * w * 0.485, dy * h * 0.485, w, h);
      return true;
    }
    function drawDrill(q, opts) {
      var R = G.ENDOLAB_RENDER, st = R.drillState(q);
      draw(st, { now: (opts && opts.now) || 0, force: true });
      return st;
    }
    function dispose() {
      if (dead) return; dead = true;
      try {
        gl.deleteBuffer(vb); gl.deleteBuffer(ib); gl.deleteProgram(prog); texs.concat(pats, Object.keys(skins).map(function (k) { return skins[k].tex; })).forEach(function (x) { gl.deleteTexture(x); });
        if (post) gl.deleteProgram(post); if (fbo) { gl.deleteFramebuffer(fbo); gl.deleteTexture(fTex); gl.deleteRenderbuffer(fDepth); } if (quad) gl.deleteBuffer(quad);
        var lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
      } catch (e) {}
    }
    return { draw: draw, drawDrill: drawDrill, overlay: overlay, dispose: dispose, gl: gl, real: true, texReady: function () { return texReady; },
      // Whether the last frame went through the camera pass (which also does NBI); without it the page filters the canvas.
      postOk: function () { return lastPass; }, skinsReady: function () { return Object.keys(skins).every(function (k) { return skins[k].ready; }); } };
  }

  var API = { setThroat: setThroat, therapyCamera: therapyCamera, therapyPoint: therapyPoint, fieldClear: fieldClear, clearance: clearance, snarePoint: snarePoint, supported: supported, enabled: enabled, realOn: realOn, motionBlur: motionBlur, viewPose: viewPose,
    TEXF: TEXF, PFS: PFS, create: create, buildScene: buildScene, wallAt: wallAt, wallScreen: wallScreen, polypShape: polypShape, matchLight: matchLight, makeTiles: makeTiles, NEAR: NEAR, FAR: FAR, STEP: STEP, NSEG: NSEG, FLOATS: FLOATS, NDEC: NDEC, VS: VS, FS: FS };
  G.ENDOLAB_GL = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
