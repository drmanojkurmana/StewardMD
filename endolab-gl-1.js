/* endolab-gl.js - Endoscopy Lab: the 3D endoscopic view, drawn with WebGL 1. ES5, no libraries, no images.
   window.ENDOLAB_GL = { supported(), create(canvas), buildScene(st, t, opts), wallAt(st, s, th, t) }.

   How it works:
   - The gut is a tube mesh rebuilt every frame from ENDOLAB_MODEL. Each ring sits at a fixed place along the route
     (so the wall does not swim as the scope moves) and is placed with model.ringCentre and model.ringRadius, the same
     numbers model.project uses for the tap test. A ring point at screen position (x, y) and depth z goes into the scene
     at (x * z, -y * z, z), so the camera's perspective divide puts it back exactly where the 2D renderer and the tap
     test expect it, and the shading still sees a real 3D surface.
   - The wall is shaped in 3D: lengthwise oesophageal folds when the air is low, gastric rugae that flatten with air, the
     angulus, radiating antral folds, a pylorus that opens and closes, circular folds in D2, the valves of Houston,
     staggered haustral crescents, the triangular transverse colon and a domed caecal pole with the triradiate fold.
   - It moves: an oesophageal peristaltic wave, aortic and left atrial pulsation, breathing at the diaphragmatic pinch,
     antral waves towards the pylorus.
   - Light comes from two light guides beside the lens and falls off with distance, so near wall is bright and the far
     lumen goes dark. The surface is wet (sharp specular glints), with a red glow through the mucosa, procedural vessels,
     areae gastricae, villi, the Z-line, lesions drawn on the wall in their own coordinates, polyps as raised shapes.
   - Things that are not part of the wall (the bleeding jet, wash, bubbles, the frame, marks) are drawn on top by
     ENDOLAB_RENDER.drawOverlay on a transparent 2D canvas.
   Flag: localStorage smd_endolab3d = "0" or ?endolab3d=0 turns the 3D view off and the 2D drawing is used.
   Real look (flag smd_endolab_real, default on; "0" or ?endolabreal=0 turns it off): the squamous and gastric lining
   use real mucosa tiles (assets/endolab/, made from HyperKvasir photos, CC BY 4.0) in place of the drawn detail, and
   the frame goes through a camera pass (glare bloom, slight softness, sensor grain) with exposure that lags like a
   real video processor. Nothing moves on screen, so the tap test is unchanged. Until the tiles load, the drawn
   look is used. */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL;
  var TAU = Math.PI * 2;
  var NEAR = 0.3, FAR = 12, STEP = 0.12, NSEG = 80;
  var FLOATS = 18;              // pos3 nrm3 wall4 col4 mat4
  var MAXV = 20000, MAXI = 120000;
  var NDEC = 10;
  var RELIEF = reliefOn();
  var REAL = realOn();          // read once at load, like the 3D flag

  /* ---------- small maths ---------- */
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

  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]endolab3d=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_endolab3d") !== "0";
    } catch (e) { return true; }
  }

  /* Tissue zones: 0 squamous (pharynx, oesophagus), 1 gastric, 2 duodenal, 3 colonic, 4 raised lesion, 5 scope shaft,
     6 clot, 7 papilla or valve lip. The shader blends neighbouring zones, so a ring between two zones mixes them. */
  function zoneAt(rt, s) {
    if (rt.id === "colon") return 3;
    if (s < 39.15) return 0;
    var seg = M.segAt(rt, s);
    return seg.pal === "duodenum" ? 2 : 1;
  }
  function palAt(rt, s) {
    if (rt.id === "ogd" && s >= 39.15 && s < 41) return M.PAL.stomach;
    return M.PAL[M.segAt(rt, s).pal];
  }

  /* ---------- the wall's shape ----------
     wallAt returns a radius multiplier m (1 = the model's ring radius) and crest (0 to 1, how much of a fold this is)
     at s cm along the route and patient-frame angle th (radians, 0 at 12 o'clock, clockwise), at time t seconds. */
  var WO = { m: 1, crest: 0 };
  // How far the gastric body opens out from the tube (real look): 0 at the cardia, about 1 in the body, 0 by the antrum.
  function stomachOpen(s) { return smooth((s - 41.5) / 3.0) * smooth((55 - s) / 3.0); }
  /* Extra length along the wall where the tube narrows or widens (sqrt(1 + r'^2) - 1, summed from the route start), so tiles
     keep their scale where the wall turns to face the scope (the antrum into the pylorus) instead of smearing into radial
     streaks. From the nominal radius only, so it never moves with the scope. Carried in aWall.w as a negative number. */
  // Nominal radius, with the caecal dome closing (as wallAt), so the surface pattern converges with the wall at the pole.
  function nomR(rt, s) {
    var r = M.radiusAt(rt, s);
    if (rt.id === "colon" && s > 89.5) { var u = Math.min(1, (s - 89.5) / 2.5); r *= Math.max(0.02, Math.sqrt(Math.max(0, 1 - u * u))); }
    return r;
  }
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
  function wallAt(st, s, th, t, out) {
    out = out || WO;
    var rt = M.ROUTES[st.routeId], seg = M.segAt(rt, s), air = clamp(st.air, 0, 1);
    var m = 1, crest = 0, k, d, mask; out.valley = 0;
    var wTri = rt.id === "colon" ? smooth((s - 53.0) / 1.8) * smooth((87.0 - s) / 1.8) : 0;
    var wSlit = rt.id === "ogd" ? smooth((s - (REAL ? 13.5 : 15.0)) / (REAL ? 2.2 : 1.5)) * smooth((20.5 - s) / 1.6) * smooth((s - st.s - 0.4) / 1.0) : 0;
    var wRound = 1 - Math.max(wTri, wSlit);
    if (wTri > 0.001) m *= 1 + 0.13 * wTri * Math.cos(3 * th + 0.4);
    if (wSlit > 0.001) m *= 1 - (REAL ? 0.21 : 0.24) * wSlit * Math.cos(2 * th);
    if (wRound > 0.001) m *= 1 + wRound * (0.018 * Math.sin(5 * th + s * 0.7) + 0.012 * Math.sin(3 * th - s * 1.3));
    if (rt.id === "ogd") {
      if (REAL && s > 9.5 && s < 19.5) {
        // Real look, hypopharynx -> UOS: the larynx bulges in from the front wall and flows smoothly into the
        // transverse UOS slit without a step or inner floating tube; pyriform fossae form gentle lateral recesses.
        var lnr = smooth((s - st.s - 0.4) / 1.1), lwin = smooth((s - 10.8) / 2.2) * smooth((16.4 - s) / 1.8);
        m *= 1 - 0.30 * lwin * clockMask(th, 12, 3.4) * lnr;
        k = gauss(s - 10.85, 0.24) * clockMask(th, 12, 2.4) * lnr; m *= 1 - 0.26 * k; crest = Math.max(crest, k);
        k = gauss(s - 13.7, 0.3) * (clockMask(th, 11.2, 0.45) + clockMask(th, 12.8, 0.45)) * lnr; m *= 1 - 0.06 * k; crest = Math.max(crest, k);
        k = gauss(s - 13.8, 0.85) * (clockMask(th, 9.3, 1.2) + clockMask(th, 2.7, 1.2)) * lnr; m *= 1 + 0.14 * k;
        // Ease the pharynx-to-UOS radius step (1.25 -> 0.55 -> 0.85) so the UOS stays a continuous narrowing.
        m *= 1 - 0.12 * smooth((s - 13.2) / 1.8) * smooth((16.2 - s) / 1.4);
        m *= 1 + 0.24 * gauss(s - 17.2, 1.45) * lnr;
      }
      if (s > 18.5 && s < 39.3) {
        // A collapsed oesophagus lies in lengthwise folds; air smooths them out.
        if (RELIEF) {
          var z = s - st.s, soft = smooth((s - 18.5) / 2) * smooth((39.3 - s) / 2);
          var turn = th + 0.18 * Math.sin(s * 0.53) + 0.04 * breath(t);
          var wave = 0.5 + 0.5 * Math.cos(5 * turn + 0.85 * Math.sin(2 * th + 0.6 * s));
          var fold = wave * wave * (0.73 + 0.27 * Math.cos(th * 3 - s * 0.34));
          var relax = (1 - 0.82 * air) * soft * smooth((z - 0.16) / 0.56);
          m *= 1 - relax * (0.46 * fold + 0.52 * Math.cos(turn * 2) * smooth((z - 0.4) / 1.25) + 0.21 * Math.sin(th - 0.67 * s));
          crest = Math.max(crest, relax * fold);
        }
        var col = clamp((0.8 - air) / 0.5, 0, 1);
        if (col > 0 && REAL) {
          // Real look: folds of uneven height and spacing, and the collapsed lumen flattened front to back into a slit.
          k = Math.pow(0.5 + 0.5 * Math.cos(6 * th + 1.1 * Math.sin(2 * th + 1.3) + 0.6 * Math.sin(s * 0.8)), 3) * (0.55 + 0.45 * Math.sin(3 * th + s * 0.35 + 2.1));
          var slit = Math.pow(Math.cos(th - 0.35), 2) * smooth((s - st.s - 0.9) / 2.2);   // not on the nearest rings, which must fill the view
          m *= (1 - 0.17 * col * k) * (1 - 0.2 * col * slit); crest = Math.max(crest, col * k);
        } else if (col > 0) { k = Math.pow(0.5 + 0.5 * Math.cos(7 * th + 0.6 * Math.sin(s * 0.8)), 3); m *= 1 - 0.16 * col * k; crest = Math.max(crest, col * k); }
        // Primary peristalsis: a ring of contraction runs down every 9 seconds.
        var ph = (t % 9) / 4;
        if (ph < 1) { k = gauss(s - (19 + ph * 20.5), 1.1) * (1 - 0.55 * air); m *= 1 - 0.34 * k; crest = Math.max(crest, k); }
        // The aorta presses on the left wall at about 25 cm and the left atrium on the front wall at about 32 cm.
        m *= 1 - 0.075 * gauss(s - 25, 1.4) * clockMask(th, 9.5, 2) * (0.35 + 0.65 * beat(t));
        m *= 1 - 0.055 * gauss(s - 32, 1.2) * clockMask(th, 12, 2.5) * (0.4 + 0.6 * beat(t - 0.12));
      }
      // Real look: the lower oesophageal sphincter keeps the junction closed into soft rounded folds converging into a
      // gentle dark slit (no straight-edged polygon at the waist); air opens it, and the tip parts it smoothly on entry.
      if (REAL) {
        var lesRel = 1 - smooth((st.s - 39.6) / 0.7);
        var les = gauss(s - 40.3, 1.35) * (1 - 0.30 * air) * smooth((s - st.s - 0.05) / 0.28) * lesRel;
        if (les > 0.001) {
          var fAng = 5 * th + 0.65 * Math.sin(2 * th + 0.9) + 0.35 * Math.cos(3 * th + 0.4);
          var fr = Math.pow(0.5 + 0.5 * Math.cos(fAng), 0.85);
          var slit = 0.5 + 0.5 * Math.cos(2 * (th - 0.35));
          // Keep 5-fold m modulation strictly below the 1/24 convexity bound so no pentagon chords form at any distance.
          m *= 1 - les * (0.85 + 0.03 * slit) - Math.min(0.014, 0.025 * les * (1 - les)) * (fr - 0.5);
          crest = Math.max(crest, les * fr);
          out.valley = Math.max(out.valley, les * (0.86 + 0.14 * (1 - fr)));
        }
        // As the scope passes the cardia (st.s > 39.5), widen the goj neck smoothly so no hard rim occludes the body.
        if (s > 39.5 && s < 43.2) {
          m *= 1 + 0.58 * gauss(s - 40.9, 1.0) * smooth((st.s - 39.5) / 0.75) * smooth((s - st.s - 0.12) / 0.4);
        }
      }
      // Diaphragmatic pinch, moving with breathing.
      k = gauss(s - 40.5, 0.55); if (k > 0.001) { m *= 1 - 0.18 * k * (0.72 + 0.28 * breath(t)); crest = Math.max(crest, k * 0.6); }
      if (REAL && s > 40.6 && s < 56) {
        // Real look: the body is a cavity, not a wider tube. It opens out past the cardia, the greater curve (7 o'clock)
        // bulging furthest, and narrows again into the antrum. Off on the nearest rings, which must fill the view.
        var cav = stomachOpen(s);
        m *= 1 + cav * (0.45 + 0.75 * clockMask(th, 7, 4.5));
        // Thick rugae run along the greater curve, still there with air in.
        k = Math.pow(0.5 + 0.5 * Math.cos(7 * th + 1.1 * Math.sin(s * 0.8 + th * 1.7) + 0.4 * Math.sin(s * 2.3)), 1.4) * clockMask(th, 7, 4) * smooth((s - 41.2) / 1.6) * smooth((54.5 - s) / 2.0);
        m *= 1 - (RELIEF ? 0.34 : 0.25) * k * clamp(1.5 - air, 0.45, 1); crest = Math.max(crest, k);
        // The valleys between those rugae, for the shader to shade (the lights sit beside the lens; a groove gets little).
        out.valley = Math.max(out.valley, (1 - k) * clockMask(th, 7, 4) * smooth((s - 41.2) / 1.6) * smooth((54.5 - s) / 2.0) * clamp(1.5 - air, 0.45, 1) * smooth((s - st.s - 0.6) / 1.4));
      }
      if (s > 40.6 && s < 55.5) {
        // Rugae: wavy ridges along the greater curve, flatter as the stomach fills with air.
        var rh = 0.15 * clamp(1.35 - air, 0.25, 1), ridge;
        if (REAL) {
          // Real look (GastroHUN): tortuous secondary rugae of uneven height over most of the wall, between the thick ones.
          rh = 0.18 * clamp(1.4 - air, 0.4, 1);
          ridge = Math.pow(0.5 + 0.5 * Math.cos(8 * th + 1.2 * Math.sin(s * 0.85 + th) + 0.6 * Math.sin(s * 1.9 + 1.3)), 2) * (0.6 + 0.4 * Math.sin(s * 1.4 + 4 * th));
          mask = clockMask(th, 6, 5.2) * smooth((s - 40.7) / 1.6) * smooth((54.8 - s) / 2.2) * smooth((s - st.s - 0.6) / 1.0);
          out.valley = Math.max(out.valley, mask * (1 - ridge) * rh / 0.18);
        } else {
          ridge = Math.pow(0.5 + 0.5 * Math.cos(22 * th + 0.9 * Math.sin(s * 1.1) + 0.3 * Math.sin(s * 2.9)), 4);
          mask = clockMask(th, 6, 3.8) * smooth((s - 41.3) / 1.6) * smooth((54.8 - s) / 2.2);
        }
        m *= 1 - rh * ridge * mask; crest = Math.max(crest, ridge * mask);
        // Angulus: the arch of the lesser curve between body and antrum.
        k = gauss(s - 53, 0.55) * clockMask(th, 12, 3.6);
        m *= 1 - 0.4 * k; crest = Math.max(crest, k);
      }
      if (s > 54 && s < 61.6) {
        // Antral waves run towards the pylorus; radiating folds converge on it.
        var ap = (t % 7) / 2.6;
        if (ap < 1) { k = gauss(s - (54.5 + ap * 6.6), 0.9); m *= 1 - 0.26 * k; crest = Math.max(crest, k * 0.8); }
        // A few uneven folds that wander and fade out before the ring of the sphincter (eight even ones read as a star).
        if (s > 58.6) {
          k = Math.pow(0.5 + 0.5 * Math.cos(3 * th + 0.7 * Math.sin(2 * th + s * 1.3) + 0.9), 5) * (0.55 + 0.45 * Math.sin(5 * th + 1.7))
            * smooth((s - 58.6) / 1.4) * smooth((61.0 - s) / 0.6);
          m *= 1 - 0.09 * k; crest = Math.max(crest, k * 0.7);
        }
      }
      if (s > 60.4 && s < 63.2) {
        // The pylorus opens as each antral wave arrives, then closes.
        var open = 0.5 + 0.5 * (0.5 + 0.5 * Math.cos(TAU * ((t % 7) / 7 - 0.42)));
        m *= lerp(1, open, gauss(s - 61.75, 0.6));
        if (REAL) out.valley = Math.max(out.valley, gauss(s - 61.75, 0.75) * 0.65);
      }
      if (s > 66.2) {
        // Circular folds of the duodenum, each round most of the wall, offset from the next.
        var fp = (s - 66) / 1.4, fk = Math.round(fp);
        d = (fp - fk) * 1.4 + (RELIEF ? 0.16 * Math.sin(th + fk) : 0);
        mask = smooth((0.5 + 0.5 * Math.cos(angGap(th, hash(fk + 7) * TAU)) - 0.12) / 0.25);
        k = gauss(d, 0.22) * mask * smooth((s - st.s - 0.6) / 0.8); m *= 1 - (REAL ? 0.44 : 0.3) * k; crest = Math.max(crest, k);
      }
    } else {
      if (seg.id === "rectum") {
        // Valves of Houston: three half-moon shelves on alternating sides.
        var vs = [[5, 3], [8, 9], [11, 3]];
        for (var i = 0; i < 3; i++) { k = gauss(s - vs[i][0], 0.38) * clockMask(th, vs[i][1], 4.6) * (REAL ? smooth((s - st.s - 0.6) / 0.9) : 1); m *= 1 - 0.32 * k; crest = Math.max(crest, k); }
      } else if (seg.foldKind === "haustra") {
        // Haustral folds: three crescents per round, staggered along the bowel; in the transverse colon they line
        // the three flat sides of the triangle.
        // Real look: deeper folds (the receding crescents of real colonoscopy), kept off the nearest rings so the wall
        // never pulls inside the view at the rim.
        var fh = (REAL ? 0.42 : 0.3) * (1.25 - 0.5 * air), fnr = REAL ? smooth((s - st.s - 0.6) / 0.9) : 1;
        for (var j = 0; j < 3; j++) {
          var hp = (s - seg.from) / seg.folds - j / 3, hk = Math.round(hp);
          d = (hp - hk) * seg.folds;
          var a0 = seg.shape === "tri" ? 0.914 + j * TAU / 3 : j * TAU / 3 + hash(hk * 3 + j + seg.from) * 0.9;
          if (RELIEF) {
            var phase = hash(17 * hk + j * 31 + seg.from + (st.seed || 1));
            var arc = th - a0, u = Math.cos(arc);
            var lip = d + 0.19 * Math.sin(arc) + 0.28 * (1 - u) + 0.18 * (phase - 0.5);
            var edge = smooth((s - st.s - 0.22) / 0.67);
            var broad = smooth((u + 0.42) / 1.32);
            k = gauss(lip, lip < 0 ? 0.29 : 0.19) * broad * edge * (0.86 + 0.36 * phase);
            m *= 1 + 0.08 * broad * gauss(lip + 0.57, 0.31) * edge;
          } else k = gauss(d, 0.3) * angMask(th, a0, 1.45) * fnr;
          m *= 1 - fh * k; crest = Math.max(crest, k);
        }
      }
      if (s > 89.5) {
        // The caecal pole: the bowel ends in a dome; the triradiate fold rises on it.
        var u = clamp((s - 89.5) / 2.5, 0, 1);
        m *= Math.sqrt(Math.max(0, 1 - u * u));
        k = Math.pow(0.5 + 0.5 * Math.cos(3 * (th - 0.3)), 10) * smooth((u - 0.15) / 0.3) * (1 - smooth((u - 0.85) / 0.15));
        m *= 1 - 0.14 * k; crest = Math.max(crest, k);
      }
    }
    if (st.snare && st.snare.phase) {
      var q=st.snare, site=M.SITES[q.site], at=site.at, dz=s-at;
      if (Math.abs(dz)<1.85) {
        var r0=M.ringRadius(st,at-st.s,at)*(at-st.s);
        var arc=angGap(th,Math.PI), local=-arc*r0;
        var fx=local/(0.062*site.span), fy=dz/0.062;
        var blend=smooth((1.85-Math.abs(dz))/0.98);
        var sweep=dz-0.62-site.skew*Math.sin(arc*2);
        var lip=gauss(sweep,0.21)*(0.62+0.38*Math.cos(arc+site.angle));
        var contour=1-site.fold*lip+0.11*Math.sin(2*arc+site.angle+dz*0.9)
          +0.055*Math.sin(3*arc+site.angle*5+dz*1.6)+0.023*Math.cos(6*arc+dz*3.2);
        contour+=M.outline(q.site,arc+dz*0.47)*gauss(dz-0.64,0.62);
        m=lerp(m,contour,blend);
        crest=Math.max(crest,lip*blend);
        if (Math.abs(fx)<12 && Math.abs(fy)<12) {
          var shift=M.patchHeight(q.patch,fx,fy)+M.cushion(q,fx,fy);
          for (var ci=0;ci<q.clips.length;ci++) {
            var clip=q.clips[ci];
            if (clip.span>3) shift+=0.078*gauss(fx-clip.x,1.3)*gauss(fy,3.6);
          }
          m-=shift/Math.max(0.2,M.ringRadius(st,s-st.s,s)*(s-st.s));
        }
      }
    } else if (st.snare) m = lerp(m, 1, smooth((1.55 - Math.abs(s - st.findings[0].at)) / 0.65));
    out.m = m; out.crest = crest;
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
    return this.nv++;
  };
  Buf.prototype.tri = function (a, b, c) { if (this.ni + 3 > MAXI || a < 0 || b < 0 || c < 0) return; var i = this.i; i[this.ni++] = a; i[this.ni++] = b; i[this.ni++] = c; };
  // Grid of (rows x cols) vertices from base, quads joined.
  Buf.prototype.grid = function (base, rows, cols) {
    for (var r = 0; r < rows - 1; r++) for (var c = 0; c < cols - 1; c++) {
      var a = base + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      this.tri(a, d, b); this.tri(b, d, e);
    }
  };
  // Recompute normals of a grid from its positions, facing towards ref (a function giving the inside point).
  Buf.prototype.gridNormals = function (base, rows, cols, inward) {
    var v = this.v;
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
      if (l < 1e-9) { nx = -v[o]; ny = -v[o + 1]; nz = -v[o + 2]; l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; }
      nx /= l; ny /= l; nz /= l;
      var ix = inward.x(r, c) - v[o], iy = inward.y(r, c) - v[o + 1], iz = inward.z(r, c) - v[o + 2];
      if (nx * ix + ny * iy + nz * iz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      v[o + 3] = nx; v[o + 4] = ny; v[o + 5] = nz;
    }
  };

  /* Ellipsoid (or a cylinder when cyl) in a local frame at origin o with axes tS (along the bowel), b (across) and n
     (into the lumen). sx, sy, sz are the half-sizes; lift moves the centre along n. Object coordinates go to the
     shader as wall coordinates so the surface pattern stays still. */
  function ellipsoid(B, o, tS, b, n, sx, sy, sz, lift, zone, col, seed, cyl) {
    var NL = cyl ? 2 : 9, NA = 18, base = B.nv;
    for (var i = 0; i <= NL; i++) {
      var ph = cyl ? i / NL : i / NL * Math.PI;   // from the top (into the lumen) to the bottom
      var cz = cyl ? 1 - 2 * ph : Math.cos(ph), sr = cyl ? 1 : Math.sin(ph);
      for (var j = 0; j <= NA; j++) {
        var a = j / NA * TAU, lx = Math.cos(a) * sr, ly = Math.sin(a) * sr, lz = cz;
        var px = o[0] + tS[0] * lx * sx + b[0] * ly * sy + n[0] * (lz * sz + lift);
        var py = o[1] + tS[1] * lx * sx + b[1] * ly * sy + n[1] * (lz * sz + lift);
        var pz = o[2] + tS[2] * lx * sx + b[2] * ly * sy + n[2] * (lz * sz + lift);
        var gx = lx / sx, gy = ly / sy, gz = cyl ? 0 : lz / sz;
        var nx = tS[0] * gx + b[0] * gy + n[0] * gz, ny = tS[1] * gx + b[1] * gy + n[1] * gz, nz = tS[2] * gx + b[2] * gy + n[2] * gz;
        var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        B.vert(px, py, pz, nx / l, ny / l, nz / l, lx * 3 + seed, ly * 3, lz * 3, 1, col[0], col[1], col[2], 0, 0, 0, zone, Math.max(sx, sy));
      }
    }
    for (var r = 0; r < NL; r++) for (var c = 0; c < NA; c++) {
      var q = base + r * (NA + 1) + c, q2 = q + NA + 1;
      B.tri(q, q + 1, q2); B.tri(q + 1, q2 + 1, q2);
    }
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
  function norm(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  function shown(st, f, force) {
    if (force) return true;
    if (M.findingVisible(st, f)) return true;
    var z = f.at - st.s;
    return !f.hidden && !st.retro && z > 0.6 && z < 9;
  }

  var FORREST = { Ia: 0, Ib: 1, IIa: 2, IIb: 3, IIc: 4, III: 5 };
  var FLAT = { IIa: 1, IIb: 2, IIc: 3 };

  /* Everything in the scene for this frame. Pure (no GL): returns the vertex and index buffers and the wall decals. */
  function therapyCamera(st) {
    var at = st.findings[0].at, c = wallScreen(st,at,Math.PI,0,0);
    return { yaw:Math.atan(c.x), pitch:Math.atan(c.y/Math.sqrt(1+c.x*c.x)), roll:0, zoom:2.12 };
  }
  function rotateView(B, cam) {
    var ca = Math.cos(cam.yaw), sa = Math.sin(cam.yaw), cb = Math.cos(cam.pitch), sb = Math.sin(cam.pitch);
    var cr = Math.cos(cam.roll), sr = Math.sin(cam.roll), v = B.v;
    for (var i=0;i<B.nv*FLOATS;i+=FLOATS) {
      for (var j=i;j<=i+3;j+=3) {
        var x = ca*v[j]-sa*v[j+2], z = sa*v[j]+ca*v[j+2], y = cb*v[j+1]+sb*z;
        v[j+2] = cb*z-sb*v[j+1];
        v[j] = cr*x-sr*y; v[j+1] = sr*x+cr*y;
      }
    }
  }
  function therapyPoint(st,x,y,h,t) {
    var f = st.findings[0], cam = st.camera, z = f.at-st.s;
    var th = Math.PI-x*0.062*M.SITES[st.snare.site].span/(M.ringRadius(st,z,f.at)*z), s = f.at+y*0.062;
    var p = wallScreen(st,s,th,t,0.012*breath(t)), a = th+M.twist(st);
    var b = {nv:1,v:[p.x*p.z-h*Math.sin(a),-p.y*p.z-h*Math.cos(a),p.z,0,0,0]};
    rotateView(b,cam);
    return {x:0.97*cam.zoom*b.v[0]/b.v[2], y:-0.97*cam.zoom*b.v[1]/b.v[2], z:b.v[2]};
  }
  function fieldClear(st,t) {
    var q=st.snare;
    for (var i=0;i<16;i++) {
      var a=i*TAU/16, p=therapyPoint(st,4*Math.cos(a),4*Math.sin(a),0.03,t);
      if (!(p.z>0.1 && p.x*p.x+p.y*p.y<0.85)) return false;
    }
    var tip=therapyPoint(st,q.x,q.y,0.04+Math.max(0,q.gap)*0.06,t);
    return tip.z>0.1 && tip.x*tip.x+tip.y*tip.y<0.88;
  }
  function buildScene(st, t, opts, B) {
    opts = opts || {}; B = B || new Buf(); B.reset();
    var dec = [];
    if (st.retro) buildRetro(st, t, B);
    else buildTube(st, t, opts, B, dec);
    if (st.camera) rotateView(B,st.camera);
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
  function snareScene(B, st, f, t, sway, rw) {
    var q = st.snare, scale = 2 * rw / q.size, a0 = clockRad(f.clock);
    var radius = M.ringRadius(st, f.at - st.s, f.at) * (f.at - st.s);
    if (![q.x,q.y,q.width,q.angle,scale].every(function (value) { return typeof value === "number" && isFinite(value); })) return;

    if (q.phase) { scale = 0.062; rw = scale*4; }
    function surface(x, y, h) {
      var s = f.at + y * scale, th = a0 - x * scale * (q.phase ? M.SITES[q.site].span : 1) / radius;
      var p = wallScreen(st, s, th, t, sway), a = th + M.twist(st);
      return [p.x * p.z - h * Math.sin(a), -p.y * p.z - h * Math.cos(a), p.z];
    }
    var i, j, a, p;
    var dividing = q.phase === "energy" || q.phase === "thermal" || (!q.cut && q.division>0);
    var progress = q.division || 0, release = smooth(q.release || 0);
    function capHeight(x,y,lifted) {
      var r=Math.sqrt(x*x+y*y)*2/q.size, a=Math.atan2(y,x);
      if (r>=1) return 0.019;
      var site = M.SITES[q.site];
      var ridge = 1+0.16*Math.sin(5*a+2*r+site.angle*5)*r+0.09*Math.cos(9*a-3*r)*r+site.skew*r*Math.cos(a);
      ridge += 0.14*Math.sin(x*2.4+y)*Math.cos(y*2.7-x*0.8);
      return 0.019+(lifted?0.068+0.107*(q.lift?q.lift.amount:1):0.068)*Math.pow(1-r*r,0.76)*ridge;
    }
    function tissue(bed) {
      var start = B.nv, fragment = !bed && q.cut;
      var dyed = (q.site==="ascending" || q.site==="transverse") && (q.phase==="snare" || dividing || q.cut);
      var rows = !bed && (dividing || fragment) ? 33 : 25;
      for (i=0;i<rows;i++) {
        var underside = Math.max(0,i-24)/8;
        var r = (Math.min(i,24)+0.001)/24.001;
        for (j=0;j<=64;j++) {
          a = j*TAU/64;
          var h = rw*(0.017+0.62*Math.pow(1-r*r/1.003,1.45)*(1+0.07*r*Math.cos(5*a)));
          var x = r*q.size/2*Math.cos(a), y = r*q.size/2*Math.sin(a);
          var narrow = q.secured ? (q.phase==="close" ? 0.63+0.32*Math.cos(a) : 0.24) : 1;
          var heat = 0;
          if (bed) {

            var ripple=0.052*Math.sin(7*a)+0.026*Math.cos(13*a+q.vessel);
            x*=1+ripple*r; y*=1+ripple*r;
            h = M.bedHeight(x,y);
            y *= narrow;
            heat = q.heat;
          } else if (q.phase) {
            var localCut=progress+0.62*progress*(1-progress)*Math.sin(a-q.angle*Math.PI/180);
            var tension = dividing || fragment ? localCut : 0;
            var pinch = 1-tension*(0.25+0.26*smooth((r-0.67)/0.33));
            h = capHeight(x,y,q.phase==="snare" || dividing || fragment);
            h += tension*(0.05+0.095*(1-r*r)+0.025*Math.cos(5*a)*r);
            heat = q.heat*smooth((r-0.52)/0.45)*(0.78+0.22*localCut);
            if (underside>0) {
              h = lerp(h,0.019-0.011*localCut,underside);
              heat = Math.min(1,heat+0.18*underside);
            }
            x*=pinch; y*=pinch;
            if (underside>0) {
              var edge=snarePoint(q,a-q.angle*Math.PI/180);
              var neck=M.cinch(q)*(1-smooth((localCut-0.83)/0.17)), blend=smooth(underside);
              x=lerp(x,edge[0]*neck,blend);
              y=lerp(y,edge[1]*neck,blend);
              h+=0.013*localCut*Math.sin(underside*Math.PI)*Math.sin(19*a+3*progress);
            }
            if (fragment) {
              x=x*(1-0.2*release)+4*release;
              y=y*(1-0.27*release)+2*release;
              h=h*(1-0.6*release)+0.044*release+0.18*Math.sin(release*Math.PI);
            }
          }
          p = surface(x,y,h);
          B.vert(p[0],p[1],p[2],0,0,1,x*0.062,y*0.062,h,dyed?3:2,0.91,0.48,0.44,0.6,r,heat,bed?12:4,1);
        }
      }
      B.gridNormals(start,rows,65,{wrap:true,x:function(){return 0;},y:function(){return 0;},z:function(){return 0;}});
      B.grid(start,rows,65);
    }
    if (q.cut || progress>0) tissue(true);
    if (!q.recovered) tissue(false);
    function wire(path, count, thick, zone) {
      var start = B.nv;
      for (var k = 0; k <= count; k++) {
        var c = path(k/count), l = path((k-0.1)/count), d = path((k+0.1)/count);
        var axis = norm([d[0]-l[0],d[1]-l[1],d[2]-l[2]]);
        var b = norm(cross(axis,[0.1,1,0.1])), n = cross(b,axis);
        for (var m = 0; m <= 8; m++) {
          var u = Math.cos(m*TAU/8), v = Math.sin(m*TAU/8);
          var nx = b[0]*u+n[0]*v, ny = b[1]*u+n[1]*v, nz = b[2]*u+n[2]*v;
          B.vert(c[0]+nx*thick,c[1]+ny*thick,c[2]+nz*thick,nx,ny,nz,0,0,0,1,1,1,1,1,0,0,zone,1);
        }
      }
      B.grid(start,count+1,9);
    }
    function rod(from,to,thick,zone) {
      wire(function (u) { return [lerp(from[0],to[0],u),lerp(from[1],to[1],u),lerp(from[2],to[2],u)]; },6,thick,zone);
    }
    var gap = q.phase ? Math.max(0,q.gap)*0.06 : 0;
    function shaft(to) {
      var start=[0.37,-0.49,0.29];
      function path(u) {
        var bend=0.12*u*(1-u);
        return [lerp(start[0],to[0],u)+bend,lerp(start[1],to[1],u)-bend,lerp(start[2],to[2],u)];
      }
      wire(path,28,0.029,10);
      rod(path(0.84),path(0.86),0.030,9);
      rod(path(0.91),path(0.95),0.032,14);
      rod(path(0.94),path(0.982),0.033,9);
      rod(path(0.982),to,0.021,9);
      rod(path(0.89),path(0.91),0.030,14);
    }
    function ring(x,y,rx,ry,h,zone) {
      wire(function (u) { return surface(x+rx*Math.cos(TAU*u),y+ry*Math.sin(TAU*u),h); },48,0.012,zone);
    }
    function jaws(c, open) {
      var lift = open ? gap : 0;
      var mid = surface(c.x+(open ? 1.25 : 0),c.y,open ? 0.24+lift : 0.15);
      for (var k=-1;k<=1;k+=2) {
        var hit=M.jawContact(q,c,k);
        var end=surface(hit[0],hit[1],hit[2]+0.064+lift);
        rod(mid,end,0.022,9);
        rod(end,surface(hit[0],hit[1],hit[2]+0.016+lift),0.016,9);
      }
      if (open) shaft(mid);
    }
    if (q.phase) {
      var phase = q.phase;
      if (phase === "lift") {
        ring(0,0,4.6,4.6,0.024,13);
        var hub = surface(q.x,q.y,0.26+gap);
        shaft(hub); rod(hub,surface(q.x,q.y,capHeight(q.x,q.y,false)+0.009+gap),0.012,9);
        return;
      }
      if (phase !== "snare" && !dividing) {
        q.clips.forEach(function (c) { jaws(c,false); });
        var flow=q.flow;
        var active=phase==="clear" || phase==="control" || (phase==="separate" && flow.entered>0);
        if (active || ((phase==="inspect" || phase==="close") && flow.residual>0.003)) {
          var time=flow.time, slope=M.SITES[q.site].skew;
          var amount=Math.min(1,Math.sqrt(flow.pool*0.94));
          if (amount>0.045) {
            var pool=B.nv;
            for (i=0;i<=15;i++) {
              var radB=(i+0.01)/15.01;
              for (j=0;j<=56;j++) {
                a=TAU*j/56;
                var ripple=1+0.09*Math.sin(3*a+0.36*time)+0.056*Math.sin(7*a-time)+0.025*Math.cos(13*a);
                var py=-3.4+radB*4.2*amount*Math.sin(a)*ripple;
                var px=q.vessel-slope*py+radB*3.9*amount*Math.cos(a)*ripple;
                var depth=M.bedHeight(px,py)+0.009+amount*(0.072*(1-radB*radB)+0.007*Math.sin(4*px+time*3+py));
                p=surface(px,py,depth);
                B.vert(p[0],p[1],p[2],0,0,1,px*0.06,py*0.06,depth,1,1,1,1,1,radB,0,11,1);
              }
            }
            B.gridNormals(pool,16,57,{wrap:true,x:function(){return 0;},y:function(){return 0;},z:function(){return 0;}});
            B.grid(pool,16,57);
          }
          var stream=B.nv;
          for (i=0;i<16;i++) {
            var u=i/15, vol=Math.min(1,flow.cells[i]*15);
            var sy=-u*3.7, sx=q.vessel-slope*sy+0.29*Math.sin(7*u-time*1.8)*u;
            for (j=0;j<=8;j++) {
              var v=j/4-1, bx=sx+v*vol*(0.55+0.86*u);
              var z=M.bedHeight(bx,sy)+0.008+vol*(1-v*v)*(0.1+0.06*Math.sin(u*Math.PI));
              p=surface(bx,sy,z);
              B.vert(p[0],p[1],p[2],0,0,1,bx*0.06,sy*0.06,z,1,1,1,1,1,Math.abs(v),0,11,1);
            }
          }
          B.gridNormals(stream,16,9,{wrap:false,x:function(){return 0;},y:function(){return 0;},z:function(){return 0;}});
          B.grid(stream,16,9);
          if (active && phase!=="separate") ring(q.vessel,0,0.29,0.29,0.077,11);
        }
        if (phase === "close") {
          var tx = q.secured ? 1.8 : -1.8;
          ring(tx,3.5,0.38,0.38,0.06,13); ring(tx,-3.5,0.38,0.38,0.06,13);
        }
        if (phase === "close" || phase === "control") jaws({x:q.x,y:q.y,angle:q.angle,span:phase==="close"?7:2.4},true);
        if (phase === "retrieve") {
          var rad = q.width/2;
          ring(q.x,q.y,rad,rad,0.25+gap,9);
          for (var m=-3;m<=3;m++) {
            var off=m*rad/4, chord=Math.sqrt(rad*rad-off*off);
            rod(surface(q.x+off,q.y-chord,0.25+gap),surface(q.x+off,q.y+chord,0.25+gap),0.004,13);
            rod(surface(q.x-chord,q.y+off,0.25+gap),surface(q.x+chord,q.y+off,0.25+gap),0.004,13);
          }
          shaft(surface(q.x,q.y-rad,0.25+gap));
        }
        return;
      }
    }
    function loop(u) {
      var pt = snarePoint(q, TAU*u);
      if (dividing) {
        var cinch = M.cinch(q), wx=pt[0]*cinch, wy=pt[1]*cinch;
        return surface(wx,wy,Math.max(0.035+0.014*progress,M.bedHeight(wx,wy)+0.011)+gap);
      }
      var inside = Math.max(0, 1 - 4 * (pt[0]*pt[0] + pt[1]*pt[1]) / (q.size*q.size));
      return surface(pt[0],pt[1],q.phase ? gap+capHeight(pt[0],pt[1],true)+0.016 : 0.028+rw*0.68*Math.pow(inside,1.45));
    }
    wire(loop,96,0.009,9);
    var tip = loop(0.75);
    if (q.phase) { shaft(tip); return; }
    wire(function (u) { return [lerp(tip[0],0.31,u),lerp(tip[1],-0.46,u),lerp(tip[2],0.28,u)]; },12,0.036,10);
  }

  function buildTube(st, t, opts, B, dec) {
    var rt = M.ROUTES[st.routeId], end = M.routeEnd(rt);
    var sway = 0.012 * breath(t);
    var s0 = Math.ceil((st.s + NEAR) / STEP) * STEP, s1 = rt.id === "colon" ? Math.min(st.s + FAR, end) : st.s + FAR;   // the duodenum runs on past the route end; the colon ends at the caecal pole
    var rings = [];
    // A ring just ahead of the tip, so a collapsed lumen still fills the whole view with wall (no black corners).
    if (s0 - st.s > 0.13) rings.push(st.s + 0.12);
    for (var s = s0; s < s1 - 1e-6; s += STEP) {
      rings.push(s);
      if (st.camera && Math.abs(s-st.findings[0].at)<0.78 && s+STEP<s1) {
        rings.push(s+STEP/3,s+2*STEP/3);
      }
    }
    rings.push(s1);
    if (rings.length < 2) return;
    var cols = NSEG + 1, base = B.nv, centres = [];
    for (var ri = 0; ri < rings.length; ri++) {
      var sa = rings[ri], z = sa - st.s, c = M.ringCentre(st, z), r = M.ringRadius(st, z, sa);
      var cy = c.y + sway * Math.min(1, z / 3);
      var pal = palAt(rt, sa), zone = zoneAt(rt, sa), rn = nomR(rt, sa);
      var obs = M.obscured(st, sa);
      var vstr = zone === 0 ? 0.55 : (zone === 1 ? 0.3 : (zone === 2 ? 0.12 : 0.9));
      if (rt.id === "ogd" && sa < 18) vstr = 0.6;
      centres.push([c.x * z, -cy * z, z]);
      for (var j = 0; j < cols; j++) {
        var th = j / NSEG * TAU, w = wallAt(st, sa, th, t), a = th + M.twist(st), rr = r * w.m;
        // The extra ring at the tip must reach past the octagon's corners (1.17) even in a narrow channel such as the
        // pylorus, or the view shows black around it.
        if (ri === 0 && sa < s0 - 1e-6) rr = Math.max(rr, 1.3);
        var sx = c.x + Math.sin(a) * rr, sy = cy - Math.cos(a) * rr;
        B.vert(sx * z, -sy * z, z, 0, 0, 1, sa, th, rn, -arcOff(rt, sa),
          pal.base[0] / 255, pal.base[1] / 255, pal.base[2] / 255, vstr,
          w.crest, rt.id === "ogd" ? w.valley : obs, zone, rr * z);   // ogd: valley depth between rugae; colon: residue
      }
    }
    var rows = rings.length;
    B.gridNormals(base, rows, cols, {
      wrap: true,
      x: function (r) { return centres[r][0]; }, y: function (r) { return centres[r][1]; }, z: function (r) { return centres[r][2]; }
    });
    B.grid(base, rows, cols);

    // Findings: raised ones as shapes, flat ones as wall decals.
    for (var i = 0; i < st.findings.length; i++) {
      var f = st.findings[i];
      if (!shown(st, f, opts.force)) continue;
      if (f.at < st.s + NEAR || f.at > s1) continue;
      var th0 = clockRad(f.clock);
      if (f.kind === "esoph") { esophDecals(st, f, dec); continue; }
      var fr = wallFrame(st, f.at, th0, t, sway);
      var lift = f.kind === "esoph" ? 1 : 0.96;
      var pp = M.project(st, f.at, f.clock, lift);
      if (!pp) continue;
      var rw = M.findingRadius(st, f, pp) * fr.worldPerScreen;   // lesion radius in scene units
      if (st.snare) { snareScene(B, st, f, t, sway, rw); continue; }
      var dim = M.obscured(st, f.at);
      if (f.kind === "polyp") {
        if (FLAT[f.cls]) { dec.push({ s: f.at, th: th0, hl: rw * 1.05, hw: rw * 1.05, kind: 3, cls: FLAT[f.cls], seed: f.at, x: dim }); continue; }
        // Polyp tissue: the colour of the mucosa around it, a little redder; a low skirt blends its base into the wall.
        var mp = palAt(rt, f.at).base, seed = f.at * 7.3;
        var pc = [mp[0] / 255 * 0.98, mp[1] / 255 * 0.78, mp[2] / 255 * 0.76], skin = [mp[0] / 255, mp[1] / 255 * 0.9, mp[2] / 255 * 0.88];
        if (f.cls === "Is") {
          ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, rw * 1.35, rw * 1.3, rw * 0.32, -rw * 0.12, 4, skin, seed + 1);
          ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, rw, rw * 0.95, rw * 0.72, rw * 0.12, 4, pc, seed);
        } else {
          var stalk = f.cls === "Ip" ? rw * 1.3 : rw * 0.5, sr = f.cls === "Ip" ? rw * 0.46 : rw * 0.6;
          ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, sr * 1.8, sr * 1.8, sr * 0.5, -sr * 0.22, 4, skin, seed + 5);
          ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, sr, sr, stalk / 2, stalk / 2 - rw * 0.05, 4, skin, seed + 3, true);
          ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, rw * 0.9, rw * 0.86, rw * 0.78, stalk + rw * 0.55, 4, pc, seed);
        }
        if (dim > 0.05) dec.push({ s: f.at, th: th0, hl: rw * 1.6, hw: rw * 1.6, kind: 6, cls: 0, seed: f.at, x: dim });
      } else if (f.kind === "ulcer") {
        var fc = FORREST[f.cls] != null ? FORREST[f.cls] : 5;
        dec.push({ s: f.at, th: th0, hl: rw * 1.25, hw: rw * 1.25, kind: 2, cls: fc, seed: f.at, x: 0 });
        if (f.cls === "Ia" || f.cls === "Ib") bleed(st, f, fr, rw, th0, t, sway, B, dec);
        if (f.cls === "IIb") ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, rw * 0.55, rw * 0.48, rw * 0.32, rw * 0.05, 6, [0.32, 0.03, 0.04], f.at);
      }
    }
    // Landmarks that stand off the wall.
    if (rt.id === "ogd") {
      if (70.6 > st.s + NEAR && 70.6 < s1) {
        var pf = wallFrame(st, 70.6, clockRad(9), t, sway), pr = 0.35 * M.ringRadius(st, pf.p.z, 70.6) * pf.p.z / M.radiusAt(rt, 70.6) * 0.6;
        ellipsoid(B, pf.o, pf.tS, pf.b, pf.n, pr * 1.1, pr, pr * 0.7, 0, 7, [0.88, 0.55, 0.46], 3.3);
        // The hooding fold above it and the longitudinal fold below it.
        ellipsoid(B, pf.o, pf.tS, pf.b, pf.n, pr * 2.6, pr * 0.5, pr * 0.32, 0, 2, [0.88, 0.6, 0.42], 4.4);
      }
      var bloodA = 0.6 * (st.bloodLake || 0);
      if (st.s < 58) dec.push({ s: 48, th: clockRad(6), hl: 5.2, hw: 1.6 / 12 * TAU, kind: 5, cls: 0, seed: 1, x: 0.5 });
      if (bloodA > 0.02) dec.push({ s: 50, th: clockRad(6), hl: 7, hw: 1.5 / 12 * TAU, kind: 5, cls: 1, seed: 2, x: bloodA });
    } else {
      if (88.6 > st.s + NEAR && 88.6 < s1) {
        var vf = wallFrame(st, 88.6, clockRad(9), t, sway), vr = 0.45 * M.ringRadius(st, vf.p.z, 88.6) * vf.p.z / M.radiusAt(rt, 88.6);
        ellipsoid(B, vf.o, vf.tS, vf.b, vf.n, vr * 0.9, vr * 0.45, vr * 0.3, 0, 7, [0.94, 0.78, 0.56], 5.5);
        ellipsoid(B, vf.o, vf.tS, vf.b, vf.n, vr * 0.95, vr * 0.18, vr * 0.12, vr * 0.12, 7, [0.6, 0.32, 0.22], 6.1);
      }
      // Appendiceal orifice: a crescent slit high on the pole.
      dec.push({ s: 91.1, th: clockRad(3), hl: 0.32, hw: 0.3, kind: 4, cls: 0, seed: 9, x: 0 });
    }
    // Keep only what fits the shader.
    if (dec.length > NDEC) dec.length = NDEC;
  }

  /* Active bleeding as part of the lit wall. Blood runs from the ulcer base over the wall to the dependent side (6
     o'clock, the patient on the left side) and pools there, darker where it is thick (colours from real fresh and
     pooled blood: HyperKvasir ulcerative colitis grade 3, L 40 to 52 fresh, about 15 pooled). A wash clears the run and
     it creeps back (st.bleedFilm). Forrest Ia also has an arterial jet: a lit, wet stream that rises off the base,
     lengthens with each beat and falls towards the dependent wall, shedding drops. */
  function pulseAt(t) { var ph = (t * 1.2) % 1; return ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) : 0; }
  function bleed(st, f, fr, rw, th0, t, sway, B, dec) {
    var film = st.bleedFilm == null ? 1 : st.bleedFilm, gap = angGap(Math.PI, th0), len = Math.max(0.35, Math.abs(gap));
    var rwall = M.ringRadius(st, fr.p.z, f.at) * fr.p.z, t0 = Math.min(0.6, rw * 1.25 * 0.62 / Math.max(rwall, 1e-3) / len);
    dec.push({ s: f.at, th: th0, hl: 1, hw: len * (gap >= 0 ? 1 : -1), kind: 7, cls: film * (f.cls === "Ia" ? 1 : 0.85), seed: f.at, x: t0 * 0.3 });
    if (f.cls !== "Ia") {
      // Ib: blood wells up over the base as a low glossy bead that swells and settles.
      var sw = 0.75 + 0.25 * Math.sin(t * 1.3);
      ellipsoid(B, fr.o, fr.tS, fr.b, fr.n, rw * 0.42 * sw, rw * 0.36 * sw, rw * 0.12, rw * 0.02, 8, [0.6, 0.05, 0.04], f.at);
      return;
    }
    var o = fr.o, n = fr.n, q = wallScreen(st, f.at, Math.PI, t, sway), dp = [q.x * q.z - o[0], -q.y * q.z - o[1], q.z - o[2]];
    var dn = dp[0] * n[0] + dp[1] * n[1] + dp[2] * n[2], g = [dp[0] - n[0] * dn, dp[1] - n[1] * dn, dp[2] - n[2] * dn];
    g = Math.sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) > rw * 0.3 ? norm(g) : fr.tS;
    var pu = pulseAt(t), Lj = rw * (2.2 + 2.2 * pu);
    function P(u) { var a = Lj * (1.2 * u - 0.25 * u * u), b = Lj * 0.45 * u * u; return [o[0] + n[0] * a + g[0] * b, o[1] + n[1] * a + g[1] * b, o[2] + n[2] * a + g[2] * b]; }
    // One smooth tube along the jet (no beads): rings of 12 round the path, thinning towards the tip.
    var NSJ = 12, NA = 12, col = [0.62, 0.05, 0.04], jb = B.nv;
    for (var k = 0; k <= NSJ; k++) {
      var u = k / NSJ, a0 = P(Math.max(0, u - 0.02)), a1 = P(Math.min(1, u + 0.02)), c = P(u);
      var d = norm([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]]), side = norm(cross(d, n)), up = norm(cross(side, d));
      var rad = rw * (0.26 - 0.12 * u) * (0.8 + 0.4 * pu) * (k === NSJ ? 0.45 : 1);
      for (var j = 0; j <= NA; j++) {
        var an = j / NA * TAU, cs = Math.cos(an), sn = Math.sin(an);
        var nx = side[0] * cs + up[0] * sn, ny = side[1] * cs + up[1] * sn, nz = side[2] * cs + up[2] * sn;
        B.vert(c[0] + nx * rad, c[1] + ny * rad, c[2] + nz * rad, nx, ny, nz, u * 3 + f.at, an, 0, 1, col[0], col[1], col[2], 0, 0, 0, 8, rad);
      }
    }
    B.grid(jb, NSJ + 1, NA + 1);
    for (var di = 0; di < 3; di++) {
      var ud = 1 + ((t * 1.4 + di / 3) % 1) * 0.6, pd = P(ud), rd = rw * 0.1 * (1 - (ud - 1) * 0.8);
      ellipsoid(B, pd, fr.tS, fr.b, n, rd, rd, rd, 0, 8, col, f.at + 9 + di);
    }
  }

  /* Los Angeles erosions as streaks running up from the Z-line, in the same places as the 2D drawing. */
  function esophDecals(st, f, dec) {
    var g = f.cls, streaks;
    if (g === "A") streaks = [{ c: 0, w: 0.22, l: 0.45 }, { c: 4.5, w: 0.18, l: 0.35 }];
    else if (g === "B") streaks = [{ c: 0, w: 0.3, l: 1.3 }, { c: 5, w: 0.22, l: 0.9 }];
    else if (g === "C") streaks = [{ c: 0, w: 1.6, l: 1.6 }, { c: 4.5, w: 0.5, l: 1.2 }, { c: 8, w: 0.35, l: 0.8 }];
    else streaks = [{ c: 0, w: 5, l: 2 }];
    var top = 38.9;
    for (var i = 0; i < streaks.length; i++) {
      var sk = streaks[i];
      dec.push({ s: top - sk.l / 2, th: clockRad(f.clock + sk.c), hl: sk.l / 2 + 0.12, hw: sk.w / 12 * TAU * 1.6, kind: 1, cls: 0, seed: i + f.clock, x: 0 });
    }
  }

  /* Retroflexion: looking back up at the cardia from the gastric body, with the scope's own shaft running into it. */
  function buildRetro(st, t, B) {
    var near = clamp((st.s - 41) / 13, 0, 1), air = clamp(st.air, 0, 1);
    var cr = 0.32 - near * 0.1, ca = M.twist(st);            // cardia size and twist
    // Cardia centre on screen: (0, -0.25) turned by the twist.
    // Real retroflexion (HyperKvasir, GastroHUN): the cardia sits near the top with the shaft entering it from the edge.
    var ccx = Math.sin(ca) * 0.4, ccy = -Math.cos(ca) * 0.4;
    var RO = 26, CO = NSEG + 1, base = B.nv, pal = M.PAL.stomach;
    var rug = 0.12 * clamp(1.35 - air, 0.25, 1);
    for (var i = 0; i < RO; i++) {
      var rho = 1.25 * i / (RO - 1);
      for (var j = 0; j < CO; j++) {
        var th = j / NSEG * TAU;
        var sx = Math.sin(th) * rho, sy = -Math.cos(th) * rho;
        var dx = sx - ccx, dy = sy - ccy, dc = Math.sqrt(dx * dx + dy * dy);
        // A bowl: far in the middle, near at the edge; the cardia stands up as a rosette round the shaft.
        var z = 2.0 + 1.4 * (1 - Math.min(1, rho * rho)) * (1.1 - 0.3 * near);
        var ang = Math.atan2(dx, -dy) - ca;
        // A few irregular folds, mostly along the greater curve (the far side from the cardia), not a ring of spokes.
        var fold = Math.pow(0.5 + 0.5 * Math.cos(5 * ang + 1.4 * Math.sin(3 * ang + 1) + 2 * dc), 6) * (0.35 + 0.65 * smooth((Math.cos(ang) + 0.2) / 1.2)) * smooth((dc - cr * 0.9) / 0.35) * (1 - smooth((dc - 0.9) / 0.4));
        z -= rug * 3 * fold;
        // The cardia: a ring of mucosa standing up round the shaft, gathered into small folds.
        var ros = gauss(dc - cr * 0.95, cr * 0.4) * (0.75 + 0.25 * Math.cos(11 * ang));
        z -= 0.45 * ros;
        z *= 1 + 0.01 * breath(t);
        B.vert(sx * z, -sy * z, z, 0, 0, 1, 41 + dc * 9, th, 2.1, 0,   // th (round the view) wraps cleanly; ang (round the cardia) would seam
          pal.base[0] / 255, pal.base[1] / 255, pal.base[2] / 255, 0.3, Math.max(fold, ros), 0, 1, z * 0.3);
      }
    }
    B.gridNormals(base, RO, CO, { wrap: true, x: function () { return 0; }, y: function () { return 0; }, z: function () { return 0; } });
    B.grid(base, RO, CO);
    // The shaft: from the cardia towards the bottom edge, coming nearer.
    var p0 = [ccx * 2.4, -ccy * 2.4, 2.4];
    var bx = Math.sin(ca) * 1.25, by = -Math.cos(ca) * 1.25;   // screen point beyond the near edge, on the cardia's side
    var p1 = [bx * 0.55, -by * 0.55, 0.55];
    var ax = norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
    var up = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    var u = norm(cross(ax, up)), v = norm(cross(ax, u));
    var L = Math.sqrt(Math.pow(p1[0] - p0[0], 2) + Math.pow(p1[1] - p0[1], 2) + Math.pow(p1[2] - p0[2], 2));
    var NS = 14, NA = 20, sb = B.nv, rad0 = cr * 2.4 * 0.42, rad1 = rad0 * 0.62;
    for (var a = 0; a <= NS; a++) {
      var tt = a / NS, rr = lerp(rad0, rad1, tt);
      for (var b = 0; b <= NA; b++) {
        var an = b / NA * TAU, cs = Math.cos(an), sn = Math.sin(an);
        var px = p0[0] + ax[0] * L * tt + (u[0] * cs + v[0] * sn) * rr;
        var py = p0[1] + ax[1] * L * tt + (u[1] * cs + v[1] * sn) * rr;
        var pz = p0[2] + ax[2] * L * tt + (u[2] * cs + v[2] * sn) * rr;
        B.vert(px, py, pz, -(u[0] * cs + v[0] * sn), -(u[1] * cs + v[1] * sn), -(u[2] * cs + v[2] * sn),
          tt * L * 3, an, 0, 1, 0.08, 0.09, 0.1, 0, 0, 0, 5, rr);
      }
    }
    // Outward normals: the shaft is seen from outside.
    for (var q = sb; q < B.nv; q++) { var o = q * FLOATS; B.v[o + 3] = -B.v[o + 3]; B.v[o + 4] = -B.v[o + 4]; B.v[o + 5] = -B.v[o + 5]; }
    B.grid(sb, NS + 1, NA + 1);
  }

  /* Automatic exposure, as an endoscope processor does: a wide stomach seen from its middle is lit up more than a
     narrow oesophagus with the wall close to the lens. */
  function exposure(st) {
    if (st.retro) return REAL ? 3.2 : 1.25;   // real look: the fundus seen from the body is close and lit (HyperKvasir retroflex L 44)
    var rt = M.ROUTES[st.routeId], z = 1.5, s = Math.min(st.s + z, M.routeEnd(rt) - 0.01);
    var rw = M.ringRadius(st, z, s) * z;
    // Colon: the caecal pole is a wall straight ahead, so gain drops as the tip nears it (else it blows out white).
    if (rt.id === "colon") rw *= clamp((M.routeEnd(rt) - st.s) / 2.2, 0.32, 1);
    // Real look: light falls off steeply, so the processor's gain climbs harder in a wide lumen such as the stomach,
    // stepping down slightly when the tip is steered close to a wall so near mucosa does not blow out.
    if (REAL) {
      var tip = Math.sqrt((st.tipX || 0) * (st.tipX || 0) + (st.tipY || 0) * (st.tipY || 0));
      rw *= (1 + 0.78 * (rt.id === "ogd" ? stomachOpen(s) : 0)) * (1 - 0.28 * clamp(tip, 0, 1) * (rw > 1.0 ? 1 : 0));
      return 1.18 * clamp(Math.pow(rw / 0.85, 2.15), 0.6, 5.2);
    }
    return 1.15 * clamp(Math.pow(rw / 0.85, 1.4), 0.6, 3.2);
  }

  /* ---------- shaders ---------- */
  var VS = [
    "uniform vec3 uFrame; attribute vec3 aPos; attribute vec3 aNrm; attribute vec4 aWall; attribute vec4 aCol; attribute vec4 aMat;",
    "varying vec3 vPos; varying vec3 vNrm; varying vec4 vWall; varying vec4 vCol; varying vec4 vMat;",
    "void main(){",
    "  vPos=aPos; vNrm=aNrm; vWall=aWall; vCol=aCol; vMat=aMat;",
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
    "varying vec3 vPos; varying vec3 vNrm; varying vec4 vWall; varying vec4 vCol; varying vec4 vMat;",
    "uniform vec3 uBed; uniform float uContact, uZline, uFar, uExp, uTime;",
    "uniform vec3 uSq, uGa;",
    "uniform vec3 uL0, uL1;",
    "uniform vec4 uDecA[NDEC]; uniform vec4 uDecB[NDEC];",
    "uniform vec4 uFoamA[4]; uniform vec4 uFoamB;",
    // Real mucosa tiles (real look): albedo and relief for squamous (oesophagus) and gastric lining.
    "uniform float uRelief, uTex, uReal, uCoT; uniform vec4 uPat; uniform vec3 uWb; uniform sampler2D uSqA, uSqH, uGaA, uGaH, uPal, uZb, uRug, uDuo;",
    "#define PI 3.14159265\n#define TAU 6.2831853\n",
    "float h3(vec3 p){ p=fract(p*0.3183099+vec3(0.71,0.113,0.419)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }",
    "float vn(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);",
    "  return mix(mix(mix(h3(i),h3(i+vec3(1.,0.,0.)),f.x),mix(h3(i+vec3(0.,1.,0.)),h3(i+vec3(1.,1.,0.)),f.x),f.y),",
    "             mix(mix(h3(i+vec3(0.,0.,1.)),h3(i+vec3(1.,0.,1.)),f.x),mix(h3(i+vec3(0.,1.,1.)),h3(i+vec3(1.,1.,1.)),f.x),f.y),f.z); }",
    "float fbm(vec3 p){ return 0.5*vn(p)+0.25*vn(p*2.03+3.1)+0.125*vn(p*4.01+7.7)+0.0625*vn(p*8.05+1.3); }",
    // Thin dark lines where a warped noise crosses one half: a vessel network.
    "float vessel(vec3 p, float w){ vec3 q=p+0.55*vec3(vn(p*0.7+5.2),vn(p*0.7+1.7),vn(p*0.7+9.4)); float v=vn(q); float m=smoothstep(0.42,0.62,vn(p*0.45+13.1)); return (1.0-smoothstep(0.0,w,abs(v-0.5)))*m; }",
    // Fade a pattern of frequency f out where it would be smaller than a pixel (no shimmer at a distance).
    "float fadeF(float lod, float f){ return 1.0-smoothstep(0.25,0.7,lod*f); }",
    "void main(){",
    "  float s=vWall.x, th=vWall.y, rn=vWall.z; bool obj=vWall.w>0.5;",
    "  vec3 p= obj ? vWall.xyz : vec3(s*1.0, cos(th)*rn*1.3, sin(th)*rn*1.3);",
    "  float zone=vMat.z; float lod=max(length(dFdx(p)),length(dFdy(p)));",
    "  if(zone>13.5){gl_FragColor=vec4(0.08,0.13,0.15,1.0);return;}",
    "  if(zone>12.5){gl_FragColor=vec4(0.35,0.94,0.9,1.0);return;}",
    "  if(zone>11.5){",
    "    float grain=vn(p*34.0); float edge=smoothstep(0.76,0.99,vMat.x+0.16*(grain-0.5));",
    "    float strand=vn(p*vec3(135.0,21.0,19.0)+grain*2.0);",
    "    float fibril=0.58*grain+0.42*strand;",
    "    vec3 bed=mix(vec3(0.61,0.31,0.25),vec3(1.0,0.91,0.79),fibril);",
    "    if(vWall.w>2.5) bed=mix(vec3(0.09,0.22,0.31),vec3(0.57,0.79,0.79),fibril);",
    "    if(uCoT>0.5){vec2 uv=p.xy*1.45; vec3 textureRatio=texture2D(uDuo,uv).rgb/max(texture2D(uDuo,uv,4.0).rgb,vec3(0.06)); bed*=clamp(dot(textureRatio,vec3(0.333)),0.76,1.22);}",
    "    float pearl=smoothstep(0.58,0.84,strand)*smoothstep(0.37,0.76,grain);",
    "    vec3 rim=mix(vec3(0.56,0.19,0.15),vec3(0.95,0.86,0.73),clamp(vMat.y+0.42*grain,0.0,1.0));",
    "    vec3 surface=mix(bed,rim,edge);",
    "    float wet=pow(abs(dot(normalize(vNrm),normalize(vPos))),18.0);",
    "    gl_FragColor=vec4(surface+0.29*pearl+wet*0.62,1.0);return;}",

    "  if(zone>10.5){",
    "    float sheen=abs(dot(normalize(vNrm),normalize(vPos)));",
    "    float film=vn(vWall.xyz*9.0+vec3(0.0,0.0,uTime*0.38));",
    "    float thin=smoothstep(0.48,1.04,vMat.x+0.14*(film-0.5));",
    "    vec3 blood=mix(vec3(0.24,0.025,0.033),vec3(0.71,0.115,0.085),0.26*film+0.74*thin);",
    "    float wet=0.43*pow(sheen,36.0)*smoothstep(0.41,0.79,film);",
    "    gl_FragColor=vec4(blood+wet+vec3(0.12,0.045,0.02)*(1.0-sheen),1.0);return;}",

    "  if(zone>8.5){",
    "    vec3 n=normalize(vNrm), view=normalize(-vPos); float k=abs(dot(n,view));",
    "    vec3 refl=reflect(-view,n); float strip=pow(max(0.0,1.0-abs(refl.x+0.32*refl.y)),8.0);",
    "    float light=pow(max(0.0,dot(refl,normalize(vec3(-0.24,0.38,-1.0)))),14.0);",
    "    vec3 steel=mix(vec3(0.32,0.18,0.13),vec3(0.65,0.72,0.78),smoothstep(-0.6,0.45,refl.y));",
    "    vec3 sleeve=mix(vec3(0.19,0.27,0.32),vec3(0.86,0.91,0.90),k*k);",
    "    vec3 body=zone>9.5?sleeve:steel*(0.6+0.46*k);",
    "    gl_FragColor=vec4(body+0.32*strip+0.68*light+0.17*pow(k,24.0),1.0);return;}",

    "  float hs= obj ? vMat.w/3.0 : 1.0;",
    "  float wSq=max(0.0,1.0-abs(zone-0.0)), wGa=max(0.0,1.0-abs(zone-1.0)), wDu=max(0.0,1.0-abs(zone-2.0)), wCo=max(0.0,1.0-abs(zone-3.0));",
    "  float wLe=max(0.0,1.0-abs(zone-4.0)), wSh=max(0.0,1.0-abs(zone-5.0)), wCl=max(0.0,1.0-abs(zone-6.0)), wNo=max(0.0,1.0-abs(zone-7.0)), wBl=max(0.0,1.0-abs(zone-8.0));",
    "  vec3 alb=vCol.rgb;",
    "  float vstr=vCol.a;",
    // Tiles repeat a whole number of times round the tube, so there is no seam where th wraps. Sampled outside any
    // branch so the mip level stays right.
    "  float sT= obj ? s : s-min(vWall.w,0.0);",   // texture length along the wall (see arcOff)
    "  vec2 uvS=vec2(sT*0.9, th*(6.0/TAU)), uvG=vec2(sT*0.95, th*(11.0/TAU));",
    "  if(uRelief>0.5 && !obj){ uvS+=0.052*vec2(sin(th*3.0+s*1.7),sin(2.0*th-s*0.78)); uvG+=0.04*vec2(cos(th*4.0+s),sin(th+s*1.2)); }",
    "  vec3 tSq=texture2D(uSqA,uvS).rgb, tGa=texture2D(uGaA,uvG).rgb; float hSq=texture2D(uSqH,uvS).r, hGa=texture2D(uGaH,uvG).r;",
    // Rugae detail (folds run along the tube): the tile against its own blurred mean, so it only adds fold shading.
    "  vec2 uvR=vec2(th*(3.0/TAU), s*0.3); vec3 tRug=texture2D(uRug,uvR).rgb, tRugM=texture2D(uRug,uvR,6.0).rgb;",
    // Duodenal tile: circular folds across the tube (tile horizontal = round the wall), villi as fine grain.
    "  vec2 uvD=vec2(th*(4.0/TAU), sT*0.5); vec3 tDu=texture2D(uDuo,uvD).rgb, tDuM=texture2D(uDuo,uvD,6.0).rgb, tDuF=texture2D(uDuo,uvD,3.0).rgb;",
    // Palisade capillaries run along the tube in the last few cm above the Z-line (the tile's vertical = along s).
    "  vec3 tPal=texture2D(uPal,vec2(th*(8.0/TAU), s*0.7)).rgb; float wPal= uZline>0.0 ? (1.0-smoothstep(0.3,4.5,uZline-s))*step(s,uZline+0.3) : 0.0;",
    "  tSq=mix(tSq,tPal,wPal*0.35);",
    // Large-scale variation that never repeats: paler and pinker patches of real lining.
    "  float mac=fbm(vec3(s*0.45,cos(th)*0.9,sin(th)*0.9)+3.7);",
    "  tSq=mix(tSq*vec3(0.93,0.86,0.88),min(tSq*vec3(1.08,1.12,1.1),vec3(1.0)),smoothstep(0.25,0.75,mac));",
    "  tGa=mix(tGa*vec3(0.9,0.86,0.86),min(tGa*vec3(1.08,1.1,1.08),vec3(1.0)),smoothstep(0.25,0.75,mac));",
    // A real Z-line, unwrapped from a HyperKvasir frame: about 1 cm of squamous above it to 1.5 cm of cardia below.
    "  float zbv=(s-(uZline-0.95))/2.4; float wZb= (uZline>0.0 && zbv>0.0 && zbv<1.0) ? smoothstep(0.0,0.22,zbv)*(1.0-smoothstep(0.65,1.0,zbv)) : 0.0;",
    "  vec3 tZb=texture2D(uZb,vec2(th/TAU,clamp(zbv,0.0,1.0))).rgb;",
    "  bool tex=uTex>0.5 && !obj;",
    // This patient: some have paler, more lavender squamous lining; some a redder stomach.
    "  tSq=mix(tSq,min(tSq*vec3(1.06,1.14,1.16),vec3(1.0)),uPat.x); tGa=mix(tGa,tGa*vec3(1.0,0.86,0.84),uPat.y);",
    "  vec3 cSq= tex ? tSq : uSq, cGa= tex ? tGa : uGa;",
    // Z-line: squamous above, salmon gastric below, along a jagged line with tongues.
    "  if(uZline>0.0 && !obj && abs(s-uZline)<1.2){",
    "    float jag=0.16*(vn(vec3(th*3.0,1.7,0.0))-0.5)+0.12*(vn(vec3(th*9.0,4.1,0.0))-0.5)+0.22*pow(max(0.0,cos(th*3.0+0.7)),6.0);",
    "    float tz=smoothstep(-0.035,0.035,s-(uZline-jag));",
    "    alb=mix(cSq,cGa,tz); wSq=1.0-tz; wGa=tz; vstr=mix(0.55,0.25,tz);",
    "    if(tex && wZb>0.0){ float rz=(tZb.r-tZb.g)/(dot(tZb,vec3(0.333))+0.01); float tz2=smoothstep(0.3,0.5,rz); wSq=mix(wSq,1.0-tz2,wZb); wGa=1.0-wSq; }",
    "  }",
    "  float h=0.0, spec=1.0, shin=70.0, dry=0.0;",
    // Squamous: smooth, glossy, fine branching vessels; palisade vessels just above the Z-line.
    "  if(wSq>0.0 && tex){",
    "    alb=mix(alb,tSq*vec3(1.01,0.98,0.96)*(0.90+0.24*vstr),wSq); h+=wSq*0.06*(hSq-0.5); spec=mix(spec,1.25,wSq); shin=mix(shin,90.0,wSq);",
    // Faint circular ridges of the muscular wall, the rings seen receding into a real lumen.
    "    if(uReal>0.5){ h+=wSq*0.09*pow(0.5+0.5*sin(s*7.0+0.8*sin(th*2.0+s*0.3)),3.0); }",
    "  } else if(wSq>0.0){",
    "    float fine=vessel(p*3.0,0.03)*0.55*fadeF(lod,3.0)+vessel(p*7.0,0.05)*0.3*fadeF(lod,7.0);",
    "    float pal=0.0; if(uZline>0.0){ float pz=(1.0-smoothstep(0.0,2.0,uZline-s))*step(s,uZline+0.05); float pl=vn(vec3(s*0.9,th*16.0,2.0)); pal=pz*(1.0-smoothstep(0.0,0.06,abs(pl-0.5)))*smoothstep(0.35,0.6,vn(vec3(s*2.0,th*5.0,8.0)))*fadeF(lod,4.0); }",
    "    alb=mix(alb,vec3(0.66,0.30,0.36),wSq*vstr*clamp(fine+pal*0.9,0.0,1.0));",
    "    h+=wSq*0.08*fbm(p*9.0)*fadeF(lod,9.0); spec=mix(spec,1.25,wSq); shin=mix(shin,90.0,wSq);",
    "  }",
    // Gastric: areae gastricae (a fine mosaic of grooves), mucus sheen in patches, faint vessels.
    "  if(wGa>0.0 && tex){",
    "    float gaNeck= uZline>0.0 ? smoothstep(39.4,41.4,s) : 1.0;",
    "    vec3 gBase=mix(texture2D(uGaA,uvG,3.5).rgb,tGa,0.25+0.75*gaNeck);",
    "    vec3 gDet=mix(vec3(1.0),tGa/max(texture2D(uGaA,uvG,5.0).rgb,vec3(0.05)),(uFar>50.0?0.85:1.50)*gaNeck); alb=mix(alb,uReal>0.5 ? mix(vec3(0.88,0.70,0.63),gBase*vec3(1.06,1.32,1.26),0.62)*gDet : tGa,wGa); h+=wGa*(uReal>0.5?0.16:0.18)*(hGa-0.5)*(0.25+0.75*gaNeck); float mucus=smoothstep(0.45,0.75,fbm(p*1.6+11.0)); spec=mix(spec,0.95+0.95*mucus,wGa); shin=mix(shin,125.0+115.0*mucus,wGa);",
    // Gastric body only: rugae surface from the tile, fading out before the smooth antrum.
    "    float wRug= uZline>0.0 ? wGa*smoothstep(41.0,43.0,s)*(1.0-smoothstep(51.0,54.5,s)) : 0.0;",
    "    alb*=mix(vec3(1.0),clamp(tRug/max(tRugM,vec3(0.05)),0.6,1.5),wRug*0.7); h+=wRug*0.35*dot(tRug-tRugM,vec3(0.333));",
    "  } else if(wGa>0.0){",
    "    float cell=vn(p*5.0+vn(p*2.0)*1.2); float groove=(1.0-smoothstep(0.02,0.08,abs(cell-0.5)))*fadeF(lod,5.0);",
    "    alb=mix(alb,alb*vec3(0.9,0.82,0.8),wGa*groove*0.25);",
    "    alb*=1.0+wGa*0.08*(vn(p*1.3+4.0)-0.5);",
    "    h-=wGa*0.025*groove; float mucus=smoothstep(0.45,0.75,fbm(p*1.6+11.0)); spec=mix(spec,0.9+0.9*mucus,wGa); shin=mix(shin,60.0+60.0*mucus,wGa);",
    "  }",
    // Duodenal: velvety villi, paler, little shine.
    "  if(wDu>0.0){",
    // Villi: a velvet of pale tips on darker gaps (a fine grain close up), over a coarser mottle.
    "    float fv=fadeF(lod,12.0), fv2=fadeF(lod,60.0); float vil=fbm(p*12.0), tip=smoothstep(0.35,0.75,vn(p*60.0));",
    "    alb=mix(alb,vec3(0.90,0.67,0.57),wDu*0.55); alb*=1.0-wDu*(0.12*vil*fv+0.16*(0.5-tip)*fv2); alb=mix(alb,alb*0.94+0.04,wDu*0.4*(1.0-fv2));",
    "    h+=wDu*0.12*vil*fv; spec=mix(spec,0.45,wDu); shin=mix(shin,28.0,wDu);",
    // Real look: tile detail everywhere in the duodenum; its circular folds only beyond the bulb (D2 from 66 cm).
    "    if(tex){ float wFd= uZline>0.0 ? wDu*smoothstep(65.5,67.5,s) : wDu; vec3 rD=clamp(tDu/max(tDuF,vec3(0.05)),0.6,1.5);",
    "      alb=mix(alb,tDuM*vec3(1.02,0.97,0.93),wDu*0.55); alb*=mix(vec3(1.0),rD,wFd*0.3); h+=wFd*0.9*dot(tDu-tDuF,vec3(0.333)); }",
    "  }",
    // Colonic: a clear network of branching submucosal vessels, glossy.",
    "  if(wCo>0.0 && uCoT>0.5){",
    // Latest look: a synthetic mucosa tile with REAL-Colon surface detail. Only its detail is used, as a
    // ratio to its own blurred colour, so the palette, lighting and prep tint stay the model's.
    "    vec2 uvC=vec2(th*(2.0/TAU), sT*0.25)+0.04*vec2(sin(2.0*sT+th),cos(th*3.0-sT)); vec3 tC=texture2D(uDuo,uvC).rgb, tCM=texture2D(uDuo,uvC,6.0).rgb;",
    "    vec3 rC=clamp(tC/max(tCM,vec3(0.05)),0.55,1.3); float apC=1.0-smoothstep(90.6,91.6,s); alb*=mix(vec3(1.0),rC,wCo*vstr*1.65*apC); h+=wCo*(0.13*dot(tC-tCM,vec3(0.333))*apC+0.012*fbm(p*10.0)*fadeF(lod,10.0));",
    "    if(uRelief>0.5){ float wash=vn(p*vec3(2.1,2.8,2.8)); alb*=mix(vec3(1.05,0.93,0.83),vec3(1.04,1.07,1.03),wash); }",
    "    spec=mix(spec,1.5,wCo); shin=mix(shin,60.0,wCo);",
    "  } else if(wCo>0.0){",
    // Real look: a finer, denser branching tree (real colon vessels are delicate, not thick loops).
    "    float big= uReal>0.5 ? vessel(p*2.3,0.011)*fadeF(lod,2.3) : vessel(p*1.4,0.018)*fadeF(lod,1.4), mid= uReal>0.5 ? vessel(p*4.8,0.022)*fadeF(lod,4.8) : vessel(p*3.2,0.03)*fadeF(lod,3.2), fine=vessel(p*(uReal>0.5?10.0:7.0),0.05)*fadeF(lod,10.0);",
    "    alb=mix(alb,uReal>0.5 ? vec3(0.66,0.27,0.3) : vec3(0.60,0.20,0.27),wCo*vstr*clamp(uReal>0.5 ? big*0.6+mid*0.5+fine*0.3 : big*0.75+mid*0.45+fine*0.25,0.0,1.0));",
    "    h+=wCo*(uReal>0.5?0.012:0.06)*fbm(p*10.0)*fadeF(lod,10.0); spec=mix(spec,1.5,wCo); shin=mix(shin,60.0,wCo);",
    // The very tip of the caecal dome is a single point: its normals ring into a bullseye glint, so it stays matt.
    "  }",
    "  if(wCo>0.0){ float apex=wCo*smoothstep(90.4,91.4,s); spec*=1.0-0.97*apex; h*=1.0-apex; }",
    // Raised lesion (polyp): redder, lobulated, a pit pattern, fewer vessels.
    "  if(wLe>0.0 && uCoT>0.5 && vWall.w>1.5){ vec2 uv=vWall.xy*1.25; vec3 m=texture2D(uDuo,uv).rgb/max(texture2D(uDuo,uv,5.0).rgb,vec3(0.05)); alb*=clamp(1.0+1.5*(m-1.0),0.68,1.26)*vec3(1.06,1.10,1.03); }",
    "  if(wLe>0.0){",
    // Real adenomas (HyperKvasir polyps): pinker and redder than the wall, lobulated, a gyriform pit pattern edged by
    // fine red-brown vessels, small sharp glints rather than one big sheen.
    "    float lob=fbm(p*2.4), pit=vn(p*14.0), gy=vessel(p*4.5,0.1)*fadeF(lod,4.5);",
    "    alb=mix(alb,alb*vec3(1.04,0.84,0.86),wLe*(0.45*lob)); alb*=1.0-wLe*0.12*pit; alb=mix(alb,alb*vec3(0.78,0.52,0.52),wLe*gy*0.55);",
    "    h+=wLe*hs*0.55*lob; spec=mix(spec,uRelief>0.5 ? 0.37 : 1.1,wLe); shin=mix(shin,90.0,wLe);",
    "  }",
    "  if(wSh>0.0){ float band=step(fract(s*0.9),0.05)+step(abs(fract(s*0.9)-0.5),0.01); alb=mix(alb,vec3(0.45),wSh*clamp(band,0.0,1.0)*0.5); spec=mix(spec,0.9,wSh); shin=mix(shin,40.0,wSh); }",
    "  if(wCl>0.0){ alb=mix(alb,vec3(0.25,0.02,0.03)*(0.8+0.4*fbm(p*3.0)),wCl); h+=wCl*hs*0.4*fbm(p*4.0); spec=mix(spec,1.6,wCl); shin=mix(shin,110.0,wCl); }",
    // Fresh blood (the arterial jet, a welling bead): bright red, smooth, very wet.
    "  if(wBl>0.0){ alb=mix(alb,vec3(0.62,0.05,0.04)*(0.85+0.3*vn(p*4.0+uTime)),wBl); h*=1.0-wBl; vstr*=1.0-wBl; spec=mix(spec,2.4,wBl); shin=mix(shin,170.0,wBl); }",
    "  if(wNo>0.0){ alb=mix(alb,alb*(0.92+0.16*vn(p*9.0)),wNo); h+=wNo*hs*0.2*vn(p*5.0); spec=mix(spec,0.6,wNo); shin=mix(shin,40.0,wNo); }",
    "  if(tex && wZb>0.0){ alb=mix(alb,tZb*vec3(1.04,1.01,1.00)*(0.94+0.12*hSq),wZb); }",
    // Fold crests catch a little paler colour.
    "  alb=mix(alb,min(alb*1.12+0.03,vec3(1.0)),vMat.x*(uReal>0.5?0.12+0.3*wCo+0.15*wGa:0.4));",
    // Real look: the valleys between rugae are shadowed (warm reddish shade in the body, deeper into the closed LES/pylorus).
    "  if(uReal>0.5 && !obj && wCo<0.5){ float vy=clamp(vMat.y,0.0,1.0); float pyl=smoothstep(59.5,61.5,s); float lesV=(uZline>0.0)?(1.0-smoothstep(41.0,42.2,s))*smoothstep(37.5,39.0,s):0.0; alb*=1.0-0.82*vy*wSq*smoothstep(37.5,39.0,s); alb*=mix(vec3(1.0),mix(vec3(0.84,0.62,0.56),vec3(0.24,0.14,0.13),max(pyl,lesV*0.85)),vy*wGa*mix(0.46,1.0,max(pyl,lesV))); }",
    // Colon residue: patches of stool and cloudy fluid where the preparation is poor.
    "  if(!obj && vMat.y>0.02 && wCo>0.5){",
    // Soft wet edges: a thin see-through film first, thicker paste inside (no cut-out edge).
    "    float n=fbm(p*1.1+2.0)+0.06*vn(p*9.0); float t0=1.0-vMat.y*0.75; float pch=smoothstep(t0-0.035,t0+0.035,n), thk=smoothstep(t0,t0+0.12,n);",
    "    vec3 stool=mix(vec3(0.50,0.34,0.13),vec3(0.70,0.57,0.28),vn(p*6.0)); stool=mix(stool,vec3(0.62,0.55,0.26),0.35*(1.0-thk));",
    "    alb=mix(alb,stool,pch*(0.55+0.4*thk)); h+=thk*0.45*vn(p*5.0); spec=mix(spec,0.9,pch);",
    "    alb=mix(alb,alb*vec3(0.86,0.72,0.46),vMat.y*0.4);",
    "  }",
    // Decals on the wall: erosions, ulcers, flat lesions, the appendiceal orifice, fluid pools.
    "  if(!obj){",
    "    float rw=max(vMat.w,0.001);",
    "    for(int i=0;i<NDEC;i++){",
    "      vec4 A=uDecA[i]; vec4 B=uDecB[i];",
    "      if(B.x<0.5) continue;",
    "      float dth=mod(th-A.y+PI,TAU)-PI;",
    "      float u=(s-A.x)/A.z;",
    "      bool ang=(B.x<1.5)||(B.x>4.5&&B.x<5.5)||(B.x>6.5);",
    "      float v= ang ? dth/A.w : dth*rw/A.w;",
    "      if(abs(u)>1.6||abs(v)>1.6) continue;",
    "      float nz=vn(vec3(u*3.0+B.z,v*3.0,B.z*1.7));",
    "      if(B.x<1.5){",   // erosion: fibrin centre, red margin, a little sunken, narrowing towards its upper end
    "        float wid=mix(0.3,1.0,clamp((u+1.0)*0.5,0.0,1.0))*sqrt(max(0.05,1.0-0.85*u*u));",
    "        float e=abs(v)/wid+0.3*(nz-0.5)+0.12*(vn(vec3(u*9.0,v*5.0,B.z+3.0))-0.5);",
    "        float inside=(1.0-smoothstep(0.7,1.15,e))*(1.0-smoothstep(0.8,1.1,abs(u)+0.15*(nz-0.5)));",
    "        float core=(1.0-smoothstep(0.3,0.7,e))*inside*smoothstep(0.3,0.55,vn(vec3(u*4.0,v*3.0,B.z+7.0)));",
    "        float ery=(1.0-smoothstep(1.0,1.6,e))*(1.0-smoothstep(0.95,1.3,abs(u)));",
    "        alb=mix(alb,alb*vec3(1.02,0.7,0.7),ery*0.55); alb=mix(alb,vec3(0.84,0.38,0.36),inside*0.7); alb=mix(alb,mix(vec3(0.94,0.91,0.85),vec3(0.86,0.8,0.7),nz),core*0.92);",
    "        h-=0.35*inside; vstr*=1.0-inside;",
    "      } else if(B.x<2.5){",   // ulcer: fibrin base, raised red rim, Forrest stigmata
    "        float d=length(vec2(u,v))+0.12*(nz-0.5);",
    "        float base=1.0-smoothstep(0.62,0.72,d), rim=(1.0-smoothstep(0.72,1.0,d))*smoothstep(0.55,0.72,d), halo=1.0-smoothstep(0.7,1.05,d);",
    "        alb=mix(alb,alb*vec3(1.0,0.55,0.5),halo*0.7);",
    "        vec3 fib=mix(vec3(0.88,0.85,0.72),vec3(0.74,0.66,0.46),vn(vec3(u*6.0,v*6.0,3.0))); fib*=0.85+0.15*vn(vec3(u*15.0,v*15.0,1.0)); fib=mix(fib,vec3(0.55,0.42,0.36),0.35*smoothstep(0.45,0.7,d));",
    "        alb=mix(alb,fib,base); h+=0.35*rim-0.45*base; spec=mix(spec,0.7,base); spec=mix(spec,0.3,rim); shin=mix(shin,30.0,rim);",
    "        float c=B.y; float dc=length(vec2(u,v-0.08));",
    "        if(c<0.5){ float bl=1.0-smoothstep(0.3,0.42,dc+0.1*(nz-0.5)); alb=mix(alb,vec3(0.42,0.02,0.02),bl); spec=mix(spec,1.8,bl); shin=mix(shin,120.0,bl); }",
    "        else if(c<1.5){ float bl=(1.0-smoothstep(0.35,0.5,dc+0.15*(nz-0.5)))+ (1.0-smoothstep(0.08,0.16,abs(v-0.1+0.05*sin(u*9.0))))*step(u,0.0)*step(-1.4,u); alb=mix(alb,vec3(0.5,0.03,0.03),clamp(bl,0.0,1.0)); spec=mix(spec,1.7,clamp(bl,0.0,1.0)); }",
    "        else if(c<2.5){ float vv=1.0-smoothstep(0.12,0.2,dc); alb=mix(alb,vec3(0.55,0.08,0.16),vv); h+=1.1*vv; spec=mix(spec,1.8,vv); shin=mix(shin,120.0,vv); }",
    "        else if(c<3.5){ float cl=1.0-smoothstep(0.45,0.6,dc); alb=mix(alb,vec3(0.3,0.03,0.04),cl); }",
    "        else if(c<4.5){ float sp=smoothstep(0.72,0.8,vn(vec3(u*9.0,v*9.0,7.0)))*base; alb=mix(alb,vec3(0.2,0.1,0.09),sp*0.9); }",
    "        vstr*=1.0-halo;",
    "      } else if(B.x<3.5){",   // flat lesion: IIa raised plaque, IIb pale and flat, IIc red and sunken
    "        float d=length(vec2(u,v))+0.15*(nz-0.5); float inside=1.0-smoothstep(0.85,1.0,d);",
    "        float pit=vn(vec3(u*14.0,v*14.0,B.z));",
    "        if(B.y<1.5){ alb=mix(alb,alb*vec3(1.02,0.86,0.82),inside); h+=inside*(0.45+0.03*pit); }",
    "        else if(B.y<2.5){ alb=mix(alb,mix(alb,vec3(0.95,0.80,0.74),0.5),inside*0.8); h+=inside*0.06*pit; }",
    "        else { float cen=1.0-smoothstep(0.42,0.58,d); alb=mix(alb,alb*vec3(1.0,0.88,0.84),inside); alb=mix(alb,alb*vec3(1.0,0.62,0.62),cen*0.8); h+=inside*0.25-cen*0.55; }",
    "        alb*=1.0-0.08*pit*inside; vstr*=1.0-inside;",
    "      } else if(B.x<4.5 && B.y>0.5){",   // the glottis (real video: a V, apex to the front, between two thick ivory
    // vocal cords, arytenoid mounds at the back ends, a dark trachea with faint rings). The cords part on breathing in.
    "        float op=0.62+0.38*sin(6.2831853*uTime/4.5), tg=clamp((u+0.85)/1.7,0.0,1.0), aa=fwidth(u)+fwidth(v)+0.01;",
    "        float w=0.5*op*tg*sqrt(max(0.0,1.0-pow(tg,14.0))), inb=step(-0.85,u)*step(u,0.85);",
    "        float inn=(1.0-smoothstep(w-aa,w+aa,abs(v)))*inb;",
    "        float wo=0.72*tg*sqrt(max(0.0,1.0-pow(tg,14.0))), cw=wo-w, cord=(1.0-smoothstep(wo-aa,wo+aa,abs(v)))*(1.0-inn)*inb;",
    "        float halo=(1.0-smoothstep(w+cw,w+cw+0.3,abs(v)))*(1.0-cord)*(1.0-inn)*smoothstep(-1.1,-0.75,u)*(1.0-smoothstep(0.85,1.15,u));",
    "        float ary=1.0-smoothstep(0.0,0.34,length(vec2((u-0.92)*0.75,abs(v)-0.4)));",
    "        float ring=0.5+0.5*sin(tg*26.0); vec3 tra=vec3(0.16,0.07,0.065)*(0.55+0.45*ring)*(1.0-0.6*tg);",
    "        alb=mix(alb,mix(vec3(0.9,0.86,0.9),vec3(0.82,0.72,0.74),smoothstep(0.0,max(cw,0.01),abs(v)-w)),cord); alb=mix(alb,tra,inn*0.96); alb*=1.0-0.3*halo*(1.0-ary); alb=mix(alb,min(alb*1.08,vec3(1.0)),ary);",
    "        h+=0.12*cord+0.55*ary-0.9*inn-0.15*halo; spec=mix(spec,0.15,inn); spec=mix(spec,0.35,cord); shin=mix(shin,30.0,cord); dry=max(dry,inn+cord);",
    "      } else if(B.x<4.5){",   // appendiceal orifice: a curved slit with a pale lip
    "        float d=length(vec2(u,v)); float a=atan(v,u);",
    // Real look: a shadowed pink crescent with soft edges, not a black cut (a deep groove threw hard glints).
    "        float arc=(1.0-smoothstep(0.03,0.2,abs(d-0.75)))*smoothstep(-1.9,-1.1,a)*(1.0-smoothstep(1.1,1.9,a));",
    "        alb=mix(alb,alb*vec3(0.5,0.34,0.36),arc); h-=0.12*arc; spec*=1.0-0.8*arc;",
    "        float lip=(1.0-smoothstep(0.08,0.3,abs(d-0.97)))*smoothstep(-1.7,-0.9,a)*(1.0-smoothstep(0.9,1.7,a)); h+=0.08*lip; alb=mix(alb,min(alb*1.08,vec3(1.0)),lip*0.5);",
    "      } else if(B.x<5.5){",   // a pool of fluid on the dependent wall: deepest along its middle, a soft ragged
    // edge with a bright meniscus, the surface flat and mirror-like. Blood is fresh red at the thin edge and near black
    // where deep (real pooled blood: L about 15).
    "        float e=length(vec2(u,v*(1.0+0.35*u*u)))+0.2*(nz-0.5)+0.08*(vn(vec3(u*9.0,v*9.0,B.z))-0.5); float inside=1.0-smoothstep(0.7,1.0,e);",
    "        float deep=1.0-smoothstep(0.3,0.95,e), men=(1.0-smoothstep(0.02,0.07,abs(e-0.78)))*step(0.5,B.y);",
    "        vec3 fl= B.y<0.5 ? (uReal>0.5 ? alb*vec3(0.92,0.95,0.72)+vec3(0.03,0.04,0.0) : vec3(0.78,0.74,0.42)) : mix(vec3(0.5,0.04,0.03),vec3(0.16,0.01,0.008),deep);",
    "        float k=inside*(B.y<0.5 ? B.w : min(1.0,B.w*1.6)); alb=mix(alb,fl,k); h*=1.0-k; vstr*=1.0-k; spec=mix(spec,2.2,k)+men*1.5*B.w; shin=mix(shin,170.0,k);",
    "      } else if(B.x>6.5){",   // blood running from a bleeding ulcer down to the dependent wall, pooling there
    "        float tt=v, du=u*A.z, amt=B.y;",
    "        float mc=0.18*sin(tt*5.0+B.z)*tt, w=0.09+0.24*tt;",
    "        float run=(1.0-smoothstep(w*0.55,w,abs(du-mc)))*smoothstep(B.w,B.w+0.08,tt)*(1.0-smoothstep(amt-0.08,amt,tt));",
    "        float pd=length(vec2(du/(0.2+0.4*amt),(tt-1.0)/0.18))+0.15*(nz-0.5); float pool=(1.0-smoothstep(0.75,1.0,pd))*smoothstep(0.55,0.9,amt);",
    "        float bl=max(run,pool), thick=max(run*0.45,pool*(1.0-0.6*pd));",
    "        alb=mix(alb,mix(vec3(0.62,0.05,0.04),vec3(0.2,0.012,0.01),thick),bl); h*=1.0-bl; vstr*=1.0-bl;",
    "        spec=mix(spec,2.4,bl)*(1.0+0.7*run*(0.5+0.5*sin(tt*14.0-uTime*5.0))); shin=mix(shin,170.0,bl);",
    "      } else {",   // residue over a polyp's base
    "        float d=length(vec2(u,v)); float m2=(1.0-smoothstep(0.6,1.0,d))*B.w; alb=mix(alb,vec3(0.6,0.45,0.15),m2*0.6);",
    "      }",
    "    }",
    "  }",
    // Saliva foam (real video: a carpet of fine white bubbles round the upper oesophagus). Each patch shrinks from its
    // ragged edge as its amount falls. Bubbles are small domes with white walls, so each catches its own glint; far
    // away they merge into a white film.
    "  if(!obj){ float fo=0.0;",
    "    for(int i=0;i<4;i++){ vec4 F=uFoamA[i]; float fa= i==0 ? uFoamB.x : (i==1 ? uFoamB.y : (i==2 ? uFoamB.z : uFoamB.w)); if(fa<0.02) continue;",
    "      float dth=mod(th-F.y+PI,TAU)-PI; float e=length(vec2((s-F.x)/F.z,dth/F.w))+0.5*(fbm(vec3(s*2.2,cos(th)*1.6,sin(th)*1.6)+F.x)-0.5);",
    "      fo=max(fo,1.0-smoothstep(fa*0.95-0.25,fa*0.95,e)); }",
    "    if(fo>0.0){",
    // Two staggered layers of bubbles of mixed size; each pixel takes the bubble it sits deepest in, so they pack.
    "      float fm=1.0+3.0*step(0.5,wGa); float bd=9.0, bdome=0.0, brim=0.0;",
    "      for(int L=0;L<2;L++){ float fl=float(L); vec2 fq=vec2(s*(5.5+3.5*fl),th*((30.0+19.0*fl)*fm/TAU))+fl*vec2(0.37,0.61); fq.y+=0.5*mod(floor(fq.x),2.0); vec2 ci=floor(fq);",
    "        vec2 fc=fract(fq)-0.5-(vec2(h3(vec3(ci,1.3+fl)),h3(vec3(ci,2.9+fl)))-0.5)*0.45; float br=0.26+0.26*h3(vec3(ci,7.0+fl)); float dq=length(fc)/br;",
    "        if(dq<bd){ bd=dq; bdome=sqrt(max(0.0,1.0-dq*dq)); brim=smoothstep(0.72,0.93,dq)*(1.0-smoothstep(0.93,1.04,dq)); } }",
    "      float ff=fadeF(lod,9.0*fm);",
    // A bubble is clear: the wall shows through, a little lighter; its thin wall is bright.
    "      vec3 near=alb*1.13+vec3(0.05,0.045,0.03); near=mix(near,vec3(1.0,0.96,0.9),brim*(0.95-0.35*wGa));",
    "      alb=mix(alb,mix(alb*1.15+vec3(0.06,0.05,0.035),near,ff),fo); h=mix(h,0.5*bdome*ff,fo); vstr*=1.0-0.7*fo;",
    "      spec=mix(spec,1.8,fo); shin=mix(shin,110.0,fo);",
    "    } }",
    // Bump mapping from the height field (surface gradient method), on the geometric normal.
    "  vec3 V=normalize(-vPos);",
    "  vec3 N=normalize(vNrm);",
    "  if(dot(N,V)<0.0 && !obj){ N=-N; }",
    "  vec3 dpdx=dFdx(vPos), dpdy=dFdy(vPos); float dhx=dFdx(h), dhy=dFdy(h);",
    "  vec3 r1=cross(dpdy,N), r2=cross(N,dpdx); float det=dot(dpdx,r1);",
    "  vec3 grad=sign(det)*(dhx*r1+dhy*r2);",
    "  vec3 N0=N;",
    "  float fnDot=abs(det)/max(length(dpdx)*length(dpdy),1e-10);",
    "  float bFade=smoothstep(0.15,0.52,abs(dot(N0,V)))*smoothstep(0.15,0.48,fnDot);",
    "  vec3 gN=grad*0.22*bFade*(1.0-uContact); float gLim=0.6*abs(det); if(length(gN)>gLim) gN*=gLim/max(length(gN),1e-12);",
    "  N=normalize(max(abs(det),1e-10)*N-gN);",
    // The wet film: a finer, stronger relief used only for the specular glints.
    "  vec3 pw= uReal>0.5 ? vec3(p.x*3.0,p.y*10.0,p.z*10.0) : p*9.0;",
    "  float wet=(vn(pw)*0.75+vn(pw*1.35)*0.25)*fadeF(lod,18.0)*(1.0-wSh)*(obj?0.3*(1.0-wLe):1.0)*(1.0-0.95*wCo*uReal); wet+=(wCo*0.6+wGa*2.6)*uReal*smoothstep(0.55,0.8,vn(vec3(p.x*3.0,p.y*7.0,p.z*7.0)))*fadeF(lod,7.0); float dwx=dFdx(wet), dwy=dFdy(wet);",
    "  float wetG=wGa*uReal*(vn(p*4.0)*0.7+vn(p*8.5)*0.3)*fadeF(lod,8.5); float dwgx=dFdx(wetG), dwgy=dFdy(wetG);",
    "  float zDamp=1.0-0.85*clamp(wSq*wGa*4.0,0.0,1.0);",
    "  vec3 gNs=(grad*(0.4-0.32*wGa*uReal)*(1.0-0.15*wGa)*zDamp+sign(det)*((dwx*r1+dwy*r2)*(uReal>0.5?0.06*(1.0-0.96*wGa)*(1.0-0.75*max(wDu,0.8*wCo)):0.06)+(dwgx*r1+dwgy*r2)*0.025))*bFade*(1.0-uContact); float gLimS=0.8*abs(det); if(length(gNs)>gLimS) gNs*=gLimS/max(length(gNs),1e-12);",
    "  vec3 Ns=normalize(max(abs(det),1e-10)*N0-gNs);",
    // Round the pylorus the wall faces the lens: its wet sheen read as white frost there, so it is damped (spec below).
    // Specular anti-aliasing: where the wet normal swings within a pixel (a sharp ulcer rim seen far off), widen and
    // dim the glint, so it reads as a soft sheen instead of crawling white pixels.
    "  float gl2=dot(grad*bFade,grad*bFade)/max(det*det,1e-12); float aa=1.0/(1.0+gl2*0.04);",
    "  float shin0=shin; spec*=aa; shin=mix(24.0,shin,aa);",
    "  float gaPeak=smoothstep(0.56,0.78,vn(p*3.2+2.1))*(0.35+0.65*smoothstep(0.45,0.72,vn(p*8.0+6.3)))*(1.0-0.8*smoothstep(59.3,60.8,s));",
    "  float gaGlint=clamp(vMat.x*1.35+gaPeak*0.95,0.0,1.0)*(1.0-0.65*clamp(vMat.y,0.0,1.0));",
    "  float drop=0.0; if(uReal>0.5 && !obj){ spec*=(1.0-0.8*smoothstep(59.3,60.8,s)*(1.0-smoothstep(61.4,62.2,s)))*1.85*(1.0-0.7*step(s,15.8)*(1.0-dry)*(1.0-wCo))*(1.0-wGa*(0.52-0.75*gaGlint)); drop=0.45*smoothstep(0.84,0.92,vn(p*8.0+1.3))*smoothstep(0.35,0.7,vn(p*1.3+5.0))*fadeF(lod,8.0)*(1.0-wGa)*(1.0-wDu)*(1.0-wCo)*(1.0-dry)*(1.0-0.9*step(s,15.8)); }",
    "  if(uRelief>0.5 && !obj){ float sheen=smoothstep(0.52,0.82,vn(p*3.8)); spec*=mix(0.54,1.16,sheen)*(1.0-0.68*wDu)*(1.0-0.55*wCo); alb=mix(alb,vec3(dot(alb,vec3(0.38,0.45,0.17))),0.14*wCo+0.12*wSq); }",
    "  if(uRelief>0.5 && !obj){ float film=vn(p*vec3(1.8,4.2,4.2)); float furrow=1.0-smoothstep(0.02,0.44,dot(N,V)); alb*=mix(vec3(1.0),vec3(0.89,0.79,0.76),furrow*(0.35+0.65*film)); spec*=0.85+0.46*smoothstep(0.34,0.73,film); }",
    "  if(obj && abs(zone-4.0)<0.01 && vMat.y>0.0 && vWall.w>1.5){ float blanch=smoothstep(0.03,0.5,vMat.y*(0.7+vn(p*36.0))); alb=mix(alb,vec3(0.96,0.85,0.71),blanch); spec*=1.0-0.45*blanch; }",
    "  vec3 a=pow(clamp(alb,0.0,1.0),vec3(2.2));",
    "  a=mix(a,vec3(0.75,0.12,0.09),uContact*0.85);",
    "  vec3 col=vec3(0.0); float hl=0.0;",
    "  for(int k=0;k<2;k++){",
    "    vec3 Lv=(k==0?uL0:uL1)-vPos; float d2=dot(Lv,Lv); vec3 L=Lv*inversesqrt(d2);",
    "    float att= uReal>0.5 ? (wGa>0.01 ? mix(0.9/(0.25+pow(d2,1.3)),1.0/(0.55+pow(d2,1.00)),wGa) : 0.9/(0.25+pow(d2,1.3))) : 1.7/(0.2+d2);",
    "    float ndl=dot(N,L); float wrap=max((ndl+0.3)/1.3,0.0); float sFade=smoothstep(-0.06,0.16,ndl);",
    "    vec3 H=normalize(L+V); float nh=max(dot(Ns,H),0.0);",
    "    float sp=(pow(nh,shin)*0.9+pow(max(dot(N,H),0.0),10.0)*0.06*(1.0-0.85*wGa))*sFade*spec + drop*pow(max(dot(N,H),0.0),6.0)*0.9;",
    "    if(uRelief>0.5 && (wCo>0.01 || wLe>0.01)){ float film=vn(p*11.0); float bead=smoothstep(0.65,0.84,film)*smoothstep(0.32,0.72,vn(p*3.3)); float wetLobe=pow(max(dot(N,H),0.0),18.0); sp+=sFade*(0.11*wetLobe+bead*1.2*pow(nh,5.0)); }",
    "    float sss= uReal>0.5 ? 0.16+0.12*(1.0-max(ndl,0.0)) : 0.22*(1.0-max(ndl,0.0));",
    "    float hlExp=mix(max(shin0*0.52,28.0),max(shin0*1.1,160.0),wGa);",
    "    float hlAtt=mix(min(att*2.2,0.9),min(att*1.2,0.68)*gaGlint,wGa);",
    "    col+=a*wrap*att + vec3(1.0,0.97,0.94)*sp*att*(1.0-0.7*uContact)*(uReal>0.5 ? min(1.0,1.45/uExp)*(1.0-0.38*wGa) : 1.0) + a*mix(vec3(0.9,0.22,0.16),vec3(0.9,0.34,0.26),wGa)*att*sss; hl+=pow(nh,hlExp)*sFade*spec*aa*hlAtt*(1.0-0.7*uContact);",
    "  }",
    "  if(uReal>0.5 && wGa>0.01){ col+=a*vec3(0.92,0.54,0.48)*0.025*wGa*(1.0-0.75*clamp(vMat.y,0.0,1.0)*smoothstep(59.5,61.5,s))/(max(uExp*0.35,1.0)*(1.0+0.06*vPos.z*vPos.z)); }",
    "  if(uReal>0.5 && uZline>0.0 && !obj){ float stS=s-vPos.z; float lesShad=1.0-0.996*smoothstep(39.1,40.3,s)*(1.0-smoothstep(39.7,40.45,stS)); col*=lesShad; hl*=lesShad; }",
    "  if(uRelief>0.5 && !obj){ col+=a*(0.035+0.11*wGa)*vec3(1.0,0.76,0.72)/(max(0.5,uExp)*(1.0+0.075*vPos.z*vPos.z)); col*=1.0+0.55*wGa; hl*=1.0-0.8*wDu-0.55*wCo; }",
    "  if(uRelief>0.5 && !obj){ float pocket=smoothstep(0.12,0.8,vMat.x); float rim=smoothstep(0.08,0.65,dot(N,V)); col*=mix(vec3(0.84,0.75,0.72),vec3(1.05),rim); col*=1.0+0.11*pocket; }",
    "  if(!obj && uBed.x>0.0){float dist=length(vec2(s-uBed.x,(th-3.141593)*rn));float shade=1.0-smoothstep(uBed.y*0.8,uBed.y*1.55,dist);col*=1.0-vec3(0.31,0.47,0.49)*shade*uBed.z;}",
    "  col*=1.0+uContact*0.8;",
    // Real look: light that goes into the mucosa comes back red, so the dimmer the wall the redder it is.
    "  if(uReal>0.5){ float lm=dot(col,vec3(0.4,0.4,0.2))*uExp; vec3 tp=mix(vec3(0.0,0.4,0.45),vec3(0.0,0.38,0.34),wGa); vec3 tint=pow(vec3(clamp(lm*mix(1.1,1.65,wGa),0.02,1.0)),tp); col*=mix(vec3(1.0),tint,mix(0.45,0.42,wGa)); }",
    "  float fz=smoothstep(uFar-6.0+1.0*wGa,uFar-0.8,vPos.z); col= uReal>0.5 ? mix(col,vec3(0.0004,0.00006,0.00005)/max(uExp,1.0),fz*fz) : col*(1.0-fz);",
    // Real look past the real footage (antrum, pylorus, bulb): a white-balance gain towards the colour of the real frames
    // either side (HyperKvasir stomach and D2 are pinker and less orange than the drawn wall: measured chromaticity
    // 0.45/0.28/0.27 and 0.41/0.32/0.27 against drawn 0.56/0.25/0.19 and 0.52/0.28/0.20). Brightness is kept.
    "  if(uReal>0.5 && s>53.0){ float Yc=dot(col,vec3(0.299,0.587,0.114)); vec3 gc=mix(vec3(1.0),mix(vec3(0.81,1.11,1.40),vec3(0.78,1.14,1.36),smoothstep(62.0,64.0,s)),smoothstep(53.0,55.0,s));",
    "    col*=gc; col*=Yc/max(dot(col,vec3(0.299,0.587,0.114)),1e-5); }",
    "  if(uReal>0.5){ col*=uWb; }",
    // A real sensor clips on wet glints: the broad part of the specular burns to white after the tone curve (matched to
    // HyperKvasir Z-line frames: ~0.3% of the view white in a typical frame).
    "  if(uReal>0.5){ float L0=max(dot(col,vec3(0.3,0.5,0.2)),1e-5); float Lt=1.0-exp(-L0*uExp); col=col*(Lt/L0); col=col+max(col-1.0,0.0).r*vec3(0.0,0.35,0.3)*(1.0-0.75*wGa); col+=vec3(1.0,0.99,0.985)*max(hl*min(uExp,1.45)*mix(1.0,0.95,wGa)-0.25+0.02*wGa+0.15*wCo,0.0)*3.0; }",
    "  else { col=vec3(1.0)-exp(-col*uExp); }",
    "  col=pow(col,vec3(1.0/2.2));",
    "  if(abs(zone-4.0)<0.01 && vWall.w>1.5){",
    "    float film=vn(p*37.0); float lum=dot(col,vec3(0.3,0.5,0.2));",
    "    if(vWall.w>2.5){",
    "      float pool=smoothstep(0.48,1.02,vMat.x+0.41*(vn(p*12.0)-0.5));",
    "      vec3 dye=vec3(0.35,0.525,0.545)*clamp(lum*1.76+0.32*(film-0.5),0.4,1.56);",
    "      col=mix(col,dye,pool*(1.0-smoothstep(0.73,0.98,lum))*(1.0-vMat.y));",
    "    }",
    "    col+=0.54*smoothstep(0.66,0.91,film)*smoothstep(0.54,0.85,lum);",
    "  }",
    "  gl_FragColor=vec4(col,1.0);",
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
    "  c=mix(c,b*0.25,0.05*(1.0-lb));",
    // The wall right next to the lens is nearer than the focus, so only the outer rim softens slightly.
    "  float df=smoothstep(0.84,1.0,rr)*0.7;",
    "  if(df>0.05){ vec3 bb=vec3(0.0); for(int i=0;i<8;i++){ float a=float(i)*0.785398+0.3; bb+=texture2D(uS,vUv+uPx*vec2(cos(a),sin(a))*df*2.0).rgb; } c=mix(c,bb*0.125,min(1.0,df*0.3)*(1.0-lb)); }",
    "  vec3 bl=vec3(0.0);",
    // Eight taps on a ring, turned a little each ring, so the bloom is round with no cross.
    "  for(int i=0;i<8;i++){ float a=float(i)*0.785398; bl+=br(uPx*vec2(cos(a),sin(a))*3.0)+0.7*br(uPx*vec2(cos(a+0.39),sin(a+0.39))*7.0)+0.4*br(uPx*vec2(cos(a+0.2),sin(a+0.2))*12.0); }",
    "  c+=bl*0.07*vec3(1.0,0.93,0.9);",
    // A video processor's look: shadows kept deep, highlights rolled towards a warm white.
    "  float lu=(c.r+c.g+c.b)/3.0; c=max(mix(vec3(lu),c,mix(1.22,1.0,smoothstep(0.7,0.95,lu))),0.0);",
    "  c=c+vec3(0.004,0.001,0.002)*(1.0-c);",
    "  c=1.0-(1.0-c)*(1.0-c*0.08);",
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
    "  c+=(hh(gl_FragCoord.xy*0.37+uT)-0.5)*0.025*(0.4+c)*(1.0-smoothstep(0.86,0.99,dot(c,vec3(0.333))));",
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

  function realOn() {
    try { var q = (G.location.search.match(/[?&]endolabreal=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return G.localStorage.getItem("smd_endolab_real") !== "0"; } catch (e) { return true; }
  }
  var TEXV = (G.ENDOLAB_LOADER && G.ENDOLAB_LOADER.V) || "edl3";
  var TEXF = ["tex-sq-albedo.jpg", "tex-sq-height.jpg", "tex-ga-albedo.jpg", "tex-ga-height.jpg", "sq_palisade.jpg", "tex-rugae.jpg", "tex-duo.jpg", "tex-mucosa67.jpg", "zline_band.jpg", "zline_band_2.jpg", "zline_band_3.jpg"];
  // Look "v1" (Lab home: Look > Earlier) loads the tiles from before the Gemini textures; flat tiles switch the fold layers off.
  var V1 = { "tex-mucosa67.jpg":"tex-colon.jpg", "tex-sq-albedo.jpg": "tex-sq-albedo-v1.jpg", "tex-sq-height.jpg": "tex-sq-height-v1.jpg", "sq_palisade.jpg": "sq_palisade-v1.jpg", "tex-rugae.jpg": "tex-flat.jpg", "tex-duo.jpg": "tex-flat.jpg" };
  function reliefOn() {
    try { return realOn() && !lookV1() && G.localStorage.getItem("smd_endolab_relief") !== "0"; }
    catch (e) { return realOn(); }
  }
  function lookV1() { try { return G.localStorage.getItem("smd_endolab_look") === "v1"; } catch (e) { return false; } }
  var NZB = 3;                  // real Z-line bands (the last NZB tiles); each patient gets one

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

  /* create(canvas): returns a view { draw(st, opts), drawDrill(q, opts), dispose() } or null when WebGL is missing. */
  function create(canvas, glIn) {
    RELIEF = reliefOn();
    var gl = glIn;
    try {
      if (!gl) {
        var o = { antialias: true, alpha: false, depth: true, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "default" };
        gl = canvas.getContext("webgl", o) || canvas.getContext("experimental-webgl", o);
      }
      if (!gl || !gl.getExtension("OES_standard_derivatives")) return null;
      var prog = gl.createProgram();
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    } catch (e) { return null; }
    var loc = {}, names = ["aPos", "aNrm", "aWall", "aCol", "aMat"], sizes = [3, 3, 4, 4, 4], offs = [0, 3, 6, 10, 14];
    names.forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); });
    ["uBed", "uFrame", "uContact", "uZline", "uFar", "uExp", "uTime", "uSq", "uGa", "uL0", "uL1"].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    // Arrays by their first element: some WebGL implementations only answer to the [0] form.
    loc.uDecA = gl.getUniformLocation(prog, "uDecA[0]"); loc.uDecB = gl.getUniformLocation(prog, "uDecB[0]");
    loc.uFoamA = gl.getUniformLocation(prog, "uFoamA[0]"); loc.uFoamB = gl.getUniformLocation(prog, "uFoamB");
    var foamA = new Float32Array(NFOAM * 4), foamB = new Float32Array(4);
    var vb = gl.createBuffer(), ib = gl.createBuffer(), B = new Buf();
    var decA = new Float32Array(NDEC * 4), decB = new Float32Array(NDEC * 4);
    var dead = false;
    ["uRelief", "uTex", "uReal", "uCoT", "uPat", "uWb", "uSqA", "uSqH", "uGaA", "uGaH", "uPal", "uZb", "uRug", "uDuo"].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });

    // Real look: four mucosa tiles on units 0 to 3 (a 1 pixel grey stand-in until each loads), and the camera pass.
    var real = realOn(), texs = [], texReady = 0;
    // Sharp tiles on a wall seen at a grazing angle smear into radial streaks without anisotropic filtering.
    var aniso = gl.getExtension("EXT_texture_filter_anisotropic") || gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    for (var ti = 0; ti < TEXF.length; ti++) {
      var tx = gl.createTexture(); texs.push(tx);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    }
    function upload(i, img) {
      if (dead) return;
      gl.bindTexture(gl.TEXTURE_2D, texs[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      gl.generateMipmap(gl.TEXTURE_2D);
      texReady++;
    }
    if (real && G.Image) TEXF.forEach(function (f, i) {
      var img = new G.Image();
      img.onload = function () { upload(i, img); };
      img.src = "/assets/endolab/" + (lookV1() && V1[f] || f) + "?v=" + TEXV;
    });
    var post = null, fbo = null, fTex = null, fDepth = null, fW = 0, fH = 0, quad = null;
    if (real) {
      try {
        post = gl.createProgram();
        gl.attachShader(post, compile(gl, gl.VERTEX_SHADER, PVS)); gl.attachShader(post, compile(gl, gl.FRAGMENT_SHADER, PFS));
        gl.linkProgram(post);
        if (!gl.getProgramParameter(post, gl.LINK_STATUS)) post = null;
      } catch (e) { post = null; }
      if (post) {
        quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        loc.paP = gl.getAttribLocation(post, "aP"); loc.puS = gl.getUniformLocation(post, "uS");
        loc.puPx = gl.getUniformLocation(post, "uPx"); loc.puT = gl.getUniformLocation(post, "uT");
        loc.puRed = gl.getUniformLocation(post, "uRed"); loc.puNbi = gl.getUniformLocation(post, "uNbi");
        loc.puLens = gl.getUniformLocation(post, "uLens"); loc.puDrop = gl.getUniformLocation(post, "uDrop"); loc.puMb = gl.getUniformLocation(post, "uMb");
      }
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
      if (real) gl.clearColor(0.07, 0.015, 0.012, pass ? 0 : 1); else gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var sc = buildScene(st, t, opts, B);
      if (!B.ni) { if (pass) gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
      gl.useProgram(prog);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, B.v.subarray(0, B.nv * FLOATS), gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, B.i.subarray(0, B.ni), gl.DYNAMIC_DRAW);
      for (var k = 0; k < names.length; k++) {
        var l = loc[names[k]]; if (l < 0) continue;
        gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sizes[k], gl.FLOAT, false, FLOATS * 4, offs[k] * 4);
      }
      var sq = M.PAL.oesophagus.base, ga = M.PAL.stomach.base;
      gl.uniform1f(loc.uContact, clamp(st.contact || 0, 0, 1)); gl.uniform1f(loc.uTime, t % 97);
      gl.uniform1f(loc.uZline, st.routeId === "ogd" && !st.retro ? 39.15 : -1);
      var focus = st.snare && wallScreen(st, st.findings[0].at, Math.PI, t, 0.012 * breath(t));
      gl.uniform3f(loc.uBed, focus ? st.findings[0].at : -1, focus ? (st.snare.phase ? 0.248 : st.snare.size*0.044) : 0, focus && st.snare.cut ? 0.32 : 1);
      if (st.camera) gl.uniform3f(loc.uFrame,0,0,st.camera.zoom);
      else gl.uniform3f(loc.uFrame, focus ? focus.x * 0.97 : 0, focus ? -focus.y * 0.97 : 0, focus ? (st.snare.phase ? 1.85 : 12.6 / st.snare.size) : 1);
      gl.uniform1f(loc.uFar, sc.retro ? 99 : FAR);
      var ex = exposure(st), now = opts.now || 0;
      // Motion blur: how far the view moved over one exposure, eased over a couple of frames.
      var p2 = viewPose(st), mn = opts.force || lastNow == null ? [0, 0, 0, 0] : motionBlur(pose, p2, (now - lastNow) / 1000);
      for (var mi = 0; mi < 4; mi++) mb[mi] = mb[mi] * 0.45 + mn[mi] * 0.55;
      pose = p2;
      if (expS == null || opts.force || lastNow == null || !real) expS = ex;
      else expS += (ex - expS) * clamp((now - lastNow) / 1000 * 3.0, 0, 1);
      lastNow = now;
      // This patient and this processor (seeded, so a run looks the same throughout): exposure bias, white balance,
      // lining colour. Real frames vary this much from one patient and one unit to the next.
      var sd = st.seed || 1, hp = function (k) { var x = Math.sin(sd * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
      gl.uniform1f(loc.uExp, expS * (real ? 0.74 + 0.34 * hp(1) : 1));
      gl.uniform4f(loc.uPat, real ? hp(2) : 0, real ? hp(3) : 0, 0, 0);
      gl.uniform3f(loc.uWb, 1, real ? 0.94 + 0.10 * hp(4) : 1, real ? 0.82 + 0.12 * hp(5) : 1);
      var zb = TEXF.length - NZB + ((st.seed || 1) % NZB);
      for (var tu = 0; tu < 8; tu++) { gl.activeTexture(gl.TEXTURE0 + tu); gl.bindTexture(gl.TEXTURE_2D, texs[tu < 5 ? tu : tu === 5 ? zb : tu === 7 && st.routeId === "colon" ? 7 : tu - 1]); }
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(loc.uSqA, 0); gl.uniform1i(loc.uSqH, 1); gl.uniform1i(loc.uGaA, 2); gl.uniform1i(loc.uGaH, 3); gl.uniform1i(loc.uPal, 4); gl.uniform1i(loc.uZb, 5); gl.uniform1i(loc.uRug, 6); gl.uniform1i(loc.uDuo, 7);
      gl.uniform1f(loc.uRelief, RELIEF ? 1 : 0);
      gl.uniform1f(loc.uTex, real && texReady >= TEXF.length ? 1 : 0);
      gl.uniform1f(loc.uCoT, real && texReady >= TEXF.length && st.routeId === "colon" && !lookV1() ? 1 : 0); gl.uniform1f(loc.uReal, real ? 1 : 0);
      gl.uniform3f(loc.uSq, sq[0] / 255, sq[1] / 255, sq[2] / 255);
      gl.uniform3f(loc.uGa, ga[0] / 255, ga[1] / 255, ga[2] / 255);
      gl.uniform3f(loc.uL0, -0.16, -0.1, 0.0);
      gl.uniform3f(loc.uL1, 0.16, -0.1, 0.0);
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
      if (pass) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST);
        gl.useProgram(post);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fTex);
        gl.uniform1i(loc.puS, 0); gl.uniform2f(loc.puPx, 1 / W, 1 / H); gl.uniform1f(loc.puT, (now / 1000) % 97);
        gl.uniform1f(loc.puRed, real ? clamp(st.contact || 0, 0, 1) : 0); gl.uniform1f(loc.puNbi, st.light === "nbi" ? 1 : 0);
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
    function drawDrill(q, opts) {
      var R = G.ENDOLAB_RENDER, st = R.drillState(q);
      draw(st, { now: (opts && opts.now) || 0, force: true });
      return st;
    }
    function dispose() {
      if (dead) return; dead = true;
      try { gl.deleteBuffer(vb); gl.deleteBuffer(ib); gl.deleteProgram(prog); texs.forEach(function (x) { gl.deleteTexture(x); });
        if (post) gl.deleteProgram(post); if (fbo) { gl.deleteFramebuffer(fbo); gl.deleteTexture(fTex); gl.deleteRenderbuffer(fDepth); } if (quad) gl.deleteBuffer(quad); var lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext(); } catch (e) {}
    }
    return { draw: draw, drawDrill: drawDrill, dispose: dispose, gl: gl, real: real, texReady: function () { return texReady; },
      // Whether the last frame went through the camera pass (which also does NBI); without it the page filters the canvas.
      postOk: function () { return lastPass; } };
  }

  var API = { therapyCamera:therapyCamera, therapyPoint:therapyPoint, fieldClear:fieldClear, clearance: clearance, snarePoint: snarePoint, supported: supported, enabled: enabled, realOn: realOn, motionBlur: motionBlur, viewPose: viewPose, TEXF: TEXF, PFS: PFS, create: create, buildScene: buildScene, wallAt: wallAt, wallScreen: wallScreen, NEAR: NEAR, FAR: FAR, STEP: STEP, NSEG: NSEG, FLOATS: FLOATS, NDEC: NDEC, VS: VS, FS: FS };
  G.ENDOLAB_GL1 = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
