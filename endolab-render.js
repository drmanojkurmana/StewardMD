/* endolab-render.js - Endoscopy Lab: draws the endoscopic view on a 2D canvas. ES5, no libraries.
   window.ENDOLAB_RENDER = { draw(ctx, st, opts), drawOverlay(ctx, st, opts), drawDrill(ctx, q, size, opts), drillState(q) }.
   draw is the full 2D view (used when WebGL is not available or the 3D view is off); drawOverlay is the layer over
   the 3D view from endolab-gl.js.
   Everything is drawn from ENDOLAB_MODEL: the lumen is a stack of rings, near to far, each placed and sized by
   model.ringCentre and model.ringRadius, so the picture and the tap test (model.project) always agree. Rings sit at
   fixed positions along the route, so they stream past as the scope moves. Lesions are drawn where model.project
   puts them. Seeded noise keeps vessels, glints and residue still between frames. */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL;
  var STEP = 0.25, FAR = 11, NEAR = 0.3;

  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function rgb(c, a) { return a == null ? "rgb(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + ")" : "rgba(" + (c[0] | 0) + "," + (c[1] | 0) + "," + (c[2] | 0) + "," + a + ")"; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function light(z) { return 1 / (1 + Math.pow(z / 3.8, 2)); }

  function palAt(rt, s) {
    if (rt.id === "ogd" && s >= 39.15 && s < 41) return M.PAL.stomach;   // gastric mucosa begins at the Z-line
    return M.PAL[M.segAt(rt, s).pal];
  }
  function shapeR(seg, r, th, sAbs) {
    if (seg.shape === "tri") return r * (1 + 0.11 * Math.cos(3 * th + 0.4));
    if (seg.shape === "slit") return r * (1 + 0.35 * Math.cos(2 * th));
    return r * (1 + 0.025 * Math.sin(5 * th + sAbs));
  }
  function ringPath(ctx, cx, cy, R, c, r, seg, sAbs, jag) {
    ctx.beginPath();
    var n = 40;
    for (var i = 0; i <= n; i++) {
      var th = i / n * Math.PI * 2, rr = shapeR(seg, r, th, sAbs);
      if (jag) rr *= 1 + 0.07 * Math.sin(7 * th + 1.3) + 0.05 * Math.sin(13 * th + 0.2);
      var x = cx + (c.x + Math.sin(th) * rr) * R, y = cy + (c.y - Math.cos(th) * rr) * R;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  function toPx(p, cx, cy, R) { return { x: cx + p.x * R, y: cy + p.y * R }; }

  /* ---------- tunnel ---------- */
  function drawTunnel(ctx, st, cx, cy, R, now) {
    var rt = M.ROUTES[st.routeId], end = M.routeEnd(rt);
    var s0 = Math.ceil((st.s + NEAR) / STEP) * STEP, sFar = Math.min(st.s + FAR, end);
    var capZ = end - st.s;
    // Background: the deep end of the lumen, or a lit blind pole at the end of the colon.
    var p0 = palAt(rt, Math.min(sFar, end - 0.01));
    ctx.fillStyle = rgb(p0.deep); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    var list = [];
    for (var s = sFar; s >= s0 - 1e-6; s -= STEP) list.push(s);
    // Draw from near (large) to far (small): each farther ring paints over the middle of the one before. A wider space
    // beyond a narrow one (the stomach seen through the cardia) can only show through the narrow opening, so a ring is
    // never drawn larger than the nearest narrow ring in front of it.
    var cap = 1e9;
    for (var i = list.length - 1; i >= 0; i--) {
      var sa = list[i], z = sa - st.s;
      var seg = M.segAt(rt, sa), pal = palAt(rt, sa);
      var L = light(z), col = mix(pal.deep, pal.base, L);
      if (z < 1.2 && st.contact > 0.2) col = mix(col, [255, 200, 190], st.contact * 0.35);
      var c = M.ringCentre(st, z), r = Math.min(M.ringRadius(st, z, sa), cap);
      cap = r * 0.985;
      if (r * R < 1.5) continue;
      var jag = rt.id === "ogd" && Math.abs(sa - 39.25) < STEP / 2;
      ringPath(ctx, cx, cy, R, c, r, seg, sa, jag);
      ctx.fillStyle = rgb(col); ctx.fill();
      drawFold(ctx, st, rt, seg, pal, sa, z, c, r, L, cx, cy, R);
      drawTexture(ctx, rt, seg, pal, sa, z, c, r, L, cx, cy, R, st);
    }
    // Lumen hole (the dark far end), unless the colon ends here.
    if (capZ > FAR - 0.5) {
      var zf = Math.min(FAR, capZ), cf = M.ringCentre(st, zf), rf = M.ringRadius(st, zf, st.s + zf);
      var g = ctx.createRadialGradient(cx + cf.x * R, cy + cf.y * R, 0, cx + cf.x * R, cy + cf.y * R, Math.max(2, rf * R * 1.6));
      g.addColorStop(0, "rgba(8,2,4,0.95)"); g.addColorStop(1, "rgba(8,2,4,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + cf.x * R, cy + cf.y * R, Math.max(2, rf * R * 1.6), 0, Math.PI * 2); ctx.fill();
    } else drawPole(ctx, st, rt, capZ, cx, cy, R);
  }
  function drawFold(ctx, st, rt, seg, pal, sa, z, c, r, L, cx, cy, R) {
    if (!seg.folds) return;
    var ph = (sa - seg.from) / seg.folds;
    if (Math.abs(ph - Math.round(ph)) > 0.06) return;
    if (z < 0.9) return;
    var k = Math.round(ph), lw = Math.min(R * 0.035, Math.max(1, r * R * 0.06));
    var hi = rgb(mix(pal.fold, [255, 245, 240], 0.15), Math.min(0.85, 0.2 + L)), sh = rgb(mix(pal.deep, pal.base, 0.35), 0.18 + 0.25 * L);
    var a0 = 0, a1 = Math.PI * 2;
    if (seg.foldKind === "valve") { var side = (k % 2) ? 0 : Math.PI; a0 = side - 1.4; a1 = side + 1.4; }
    if (seg.foldKind === "haustra") { var off = hash(k + sa * 3) * 6.28; a0 = off; a1 = off + 4.6; }
    if (seg.foldKind === "rugae") return;   // gastric folds are drawn lengthwise by drawRugae
    if (seg.foldKind === "circular") { lw *= 0.7; }
    ctx.save(); ctx.lineCap = "round";
    ctx.beginPath(); arcShape(ctx, cx, cy, R, c, r * 0.985, seg, sa, a0, a1); ctx.strokeStyle = sh; ctx.lineWidth = lw * 1.8; ctx.stroke();
    ctx.beginPath(); arcShape(ctx, cx, cy, R, c, r * 1.01, seg, sa, a0, a1); ctx.strokeStyle = hi; ctx.lineWidth = lw; ctx.stroke();
    ctx.restore();
  }
  function arcShape(ctx, cx, cy, R, c, r, seg, sa, a0, a1) {
    var n = 28;
    for (var i = 0; i <= n; i++) {
      var th = a0 + (a1 - a0) * i / n, rr = shapeR(seg, r, th, sa);
      var x = cx + (c.x + Math.sin(th) * rr) * R, y = cy + (c.y - Math.cos(th) * rr) * R;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }
  /* Gastric folds run lengthwise along the greater curve: wavy ridges on the dependent wall from the cardia to the antrum. */
  function drawRugae(ctx, st, cx, cy, R) {
    var rt = M.ROUTES[st.routeId]; if (rt.id !== "ogd") return;
    var sA = Math.max(st.s + 0.5, 41.5), sB = Math.min(st.s + 9, 54.5); if (sB <= sA) return;
    var pal = M.PAL.stomach;
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (var j = -3; j <= 3; j++) {
      var base = 6 + j * 0.55, pts = [];
      for (var s = sA; s <= sB + 1e-6; s += 0.35) {
        var cl = base + 0.18 * Math.sin(s * 1.3 + j * 1.7);
        var p = M.project(st, s, cl, 0.985); if (p) pts.push({ x: cx + p.x * R, y: cy + p.y * R, z: p.z, r: p.r });
      }
      if (pts.length < 2) continue;
      for (var pass = 0; pass < 2; pass++) {
        for (var i = pts.length - 1; i > 0; i--) {
          var q0 = pts[i], q1 = pts[i - 1], L = light(q1.z), w = Math.min(R * 0.05, Math.max(1, q1.r * R * 0.07));
          var wall = mix(pal.deep, pal.base, L);
          ctx.strokeStyle = pass === 0 ? rgb(mix(wall, pal.deep, 0.3)) : rgb(mix(wall, mix(pal.fold, [255, 225, 210], 0.2), 0.3 + 0.6 * L));
          ctx.lineWidth = pass === 0 ? w * 1.7 : w;
          ctx.beginPath(); ctx.moveTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  function drawTexture(ctx, rt, seg, pal, sa, z, c, r, L, cx, cy, R, st) {
    if (z > 7 || r * R < 6) return;
    var key = Math.round(sa / STEP);
    ctx.save();
    if (seg.pal === "duodenum" || seg.id === "caecum") {
      // Fine villous or granular speckle.
      ctx.fillStyle = rgb(mix(pal.base, [255, 230, 200], 0.4), 0.18 * L);
      for (var d = 0; d < 14; d++) {
        var th = hash(key * 31 + d) * 6.283, rr = r * (0.9 + 0.1 * hash(key * 7 + d));
        ctx.fillRect(cx + (c.x + Math.sin(th) * rr) * R, cy + (c.y - Math.cos(th) * rr) * R, 1.4, 1.4);
      }
    } else {
      // Submucosal vessels: thin branching lines in the colon, rectum and lower oesophagus (palisade).
      var n = seg.pal === "stomach" ? 1 : 2;
      ctx.strokeStyle = rgb(pal.vessel, 0.22 * L + 0.05);
      ctx.lineWidth = Math.max(0.6, r * R * 0.012);
      for (var v = 0; v < n; v++) {
        var t0 = hash(key * 13 + v * 3) * 6.283, len = 0.25 + hash(key * 5 + v) * 0.5;
        var palisade = rt.id === "ogd" && sa > 33 && sa < 39.2;
        ctx.beginPath();
        for (var q = 0; q <= 6; q++) {
          var u = q / 6, th2 = palisade ? t0 + 0.04 * Math.sin(u * 9) : t0 + u * len;
          var rr2 = palisade ? r * (1 - u * 0.12) : r * (0.97 + 0.03 * Math.sin(u * 12 + v));
          var x = cx + (c.x + Math.sin(th2) * rr2) * R, y = cy + (c.y - Math.cos(th2) * rr2) * R;
          if (q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    // Light glints on wet mucosa close to the tip.
    if (z < 2.2) {
      ctx.fillStyle = "rgba(255,255,255," + (0.5 * L) + ")";
      for (var gN = 0; gN < 2; gN++) {
        var tg = hash(key * 17 + gN) * 6.283, rg = r * 0.98;
        var gx = cx + (c.x + Math.sin(tg) * rg) * R, gy = cy + (c.y - Math.cos(tg) * rg) * R;
        ctx.beginPath(); ctx.ellipse(gx, gy, Math.max(1, r * R * 0.03), Math.max(0.6, r * R * 0.012), tg, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  /* Caecal pole: the end of the colon, lit, with the triradiate fold, the appendiceal orifice and the ileocaecal valve. */
  function drawPole(ctx, st, rt, capZ, cx, cy, R) {
    if (capZ < 0.3) return;
    var pal = M.PAL.caecum, c = M.ringCentre(st, capZ), r = M.ringRadius(st, capZ, st.s + capZ);
    var col = mix(pal.deep, pal.base, light(capZ) * 0.95);
    var px = cx + c.x * R, py = cy + c.y * R, rr = r * R;
    var g = ctx.createRadialGradient(px, py, 0, px, py, rr * 1.05);
    g.addColorStop(0, rgb(mix(col, [255, 220, 200], 0.08))); g.addColorStop(1, rgb(mix(col, pal.deep, 0.25)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rr * 1.04, 0, Math.PI * 2); ctx.fill();
    // Triradiate fold: a Y of three ridges meeting near the middle.
    ctx.save(); ctx.lineCap = "round";
    for (var k = 0; k < 3; k++) {
      var a = M.twist(st) + k * 2.094 + 0.3;
      ctx.beginPath(); ctx.moveTo(px + Math.sin(a) * rr * 0.12, py - Math.cos(a) * rr * 0.12); ctx.lineTo(px + Math.sin(a) * rr * 0.95, py - Math.cos(a) * rr * 0.95);
      ctx.strokeStyle = rgb(pal.fold, 0.75); ctx.lineWidth = Math.max(1.5, rr * 0.07); ctx.stroke();
      ctx.strokeStyle = rgb(pal.deep, 0.35); ctx.lineWidth = Math.max(0.8, rr * 0.02); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- landmarks drawn on the wall ---------- */
  function drawLandmarks(ctx, st, cx, cy, R, now) {
    var rt = M.ROUTES[st.routeId];
    function at(sAbs, clock, lift) { var p = M.project(st, sAbs, clock, lift); return p ? { p: p, px: toPx(p, cx, cy, R) } : null; }
    if (rt.id === "ogd") {
      // Pylorus: a small round opening with radiating folds at the end of the antrum.
      var zP = 61.6 - st.s;
      if (zP > 0.4 && zP < 9) {
        var c = M.ringCentre(st, zP), r = M.ringRadius(st, zP, 61.6), x = cx + c.x * R, y = cy + c.y * R;
        ctx.save(); ctx.strokeStyle = rgb(M.PAL.stomach.fold, 0.7); ctx.lineWidth = Math.max(1, r * R * 0.12);
        for (var k = 0; k < 8; k++) { var a = k * 0.785 + M.twist(st); ctx.beginPath(); ctx.moveTo(x + Math.sin(a) * r * R * 0.9, y - Math.cos(a) * r * R * 0.9); ctx.lineTo(x + Math.sin(a) * r * R * 1.9, y - Math.cos(a) * r * R * 1.9); ctx.stroke(); }
        ctx.restore();
      }
      // Major papilla on the medial wall of D2.
      var pap = at(70.6, 9, 0.97);
      if (pap && pap.p.onScreen && pap.p.z < 6) {
        var pr = Math.max(2, pap.p.r * R * 0.13);
        var g = ctx.createRadialGradient(pap.px.x - pr * 0.3, pap.px.y - pr * 0.3, 0, pap.px.x, pap.px.y, pr);
        g.addColorStop(0, "rgb(250,200,170)"); g.addColorStop(1, "rgb(196,120,90)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(pap.px.x, pap.px.y, pr, pr * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(90,40,20,0.8)"; ctx.beginPath(); ctx.arc(pap.px.x, pap.px.y + pr * 0.2, Math.max(1, pr * 0.18), 0, Math.PI * 2); ctx.fill();
      }
      // Pool of gastric fluid on the dependent greater curve (patient on the left side).
      if (st.s > 37 && st.s < 55) drawRugae(ctx, st, cx, cy, R);
      if (st.s > 39 && st.s < 60) drawLake(ctx, st, cx, cy, R, Math.max(st.s + 1.2, 42), Math.min(st.s + 6, 54), 6, [190, 200, 120], 0.35);
      if (st.bloodLake) drawLake(ctx, st, cx, cy, R, Math.max(st.s + 1, 41), Math.min(st.s + 7, 66), 6, [90, 8, 10], 0.6 * st.bloodLake);
    } else {
      var icv = at(88.6, 9, 0.98);
      if (icv && icv.p.onScreen && icv.p.z < 7) {
        var w = Math.max(3, icv.p.r * R * 0.42), h = w * 0.35;
        ctx.save(); ctx.translate(icv.px.x, icv.px.y); ctx.rotate(Math.atan2(icv.p.y - M.ringCentre(st, icv.p.z).y, icv.p.x - M.ringCentre(st, icv.p.z).x) + Math.PI / 2);
        ctx.fillStyle = "rgb(236,196,140)"; ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(120,60,30,0.7)"; ctx.lineWidth = Math.max(1, h * 0.25); ctx.beginPath(); ctx.moveTo(-w * 0.7, 0); ctx.quadraticCurveTo(0, h * 0.5, w * 0.7, 0); ctx.stroke();
        ctx.restore();
      }
      var ao = M.project(st, 91.2, 3, 0.35);
      if (ao && ao.onScreen && ao.z < 8) {
        var ap = toPx(ao, cx, cy, R), aw = Math.max(2, M.ringRadius(st, ao.z, 91.2) * R * 0.12);
        ctx.save(); ctx.translate(ap.x, ap.y); ctx.rotate(0.6 + M.twist(st));
        ctx.strokeStyle = "rgba(70,20,20,0.85)"; ctx.lineWidth = Math.max(1, aw * 0.35); ctx.beginPath(); ctx.arc(0, 0, aw, 0.4, 2.7); ctx.stroke();
        ctx.strokeStyle = "rgba(255,220,210,0.5)"; ctx.lineWidth = Math.max(0.8, aw * 0.18); ctx.beginPath(); ctx.arc(0, -aw * 0.15, aw * 1.2, 0.5, 2.6); ctx.stroke();
        ctx.restore();
      }
    }
  }
  function drawLake(ctx, st, cx, cy, R, sA, sB, clock, colr, alpha) {
    if (sB <= sA) return;
    ctx.save();
    var bands = [1.7, 1.35, 1.0];
    for (var k = 0; k < bands.length; k++) {
      var w = bands[k], n = 16, i, s, p;
      ctx.beginPath();
      for (i = 0; i <= n; i++) { s = sA + (sB - sA) * i / n; p = M.project(st, s, clock - w, 0.995); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
      for (i = n; i >= 0; i--) { s = sA + (sB - sA) * i / n; p = M.project(st, s, clock + w, 0.995); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
      ctx.closePath(); ctx.fillStyle = rgb(colr, alpha * 0.4); ctx.fill();
    }
    // A thin light line where the fluid surface meets the wall.
    var e = M.project(st, sA + 0.15, clock, 0.995), e2 = M.project(st, sA + 0.15, clock - 1.6, 0.995), e3 = M.project(st, sA + 0.15, clock + 1.6, 0.995);
    if (e && e2 && e3) { ctx.strokeStyle = "rgba(255,255,240," + (0.35 * alpha) + ")"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx + e2.x * R, cy + e2.y * R); ctx.quadraticCurveTo(cx + e.x * R, cy + e.y * R + 4, cx + e3.x * R, cy + e3.y * R); ctx.stroke(); }
    ctx.restore();
  }
  /* Colon residue: stool patches and cloudy fluid, thinned by washing and suction. */
  function drawResidue(ctx, st, cx, cy, R) {
    if (!st.bbps) return;
    var rt = M.ROUTES[st.routeId];
    var s0 = Math.ceil((st.s + 0.6) / 0.5) * 0.5;
    for (var s = Math.min(st.s + 8, M.routeEnd(rt) - 0.2); s >= s0; s -= 0.5) {
      var amt = M.obscured(st, s); if (amt < 0.05) continue;
      var key = Math.round(s * 2);
      for (var k = 0; k < 3; k++) {
        if (hash(key * 11 + k) > amt * 1.3) continue;
        var cl = hash(key * 3 + k) * 12, p = M.project(st, s, cl, 0.99); if (!p || !p.onScreen) continue;
        var q = toPx(p, cx, cy, R), rr = Math.max(1.5, p.r * R * (0.08 + 0.12 * hash(key + k)));
        ctx.fillStyle = "rgba(" + (120 + 40 * hash(key * 5 + k) | 0) + "," + (80 + 30 * hash(key * 9 + k) | 0) + ",30," + Math.min(0.9, 0.35 + amt * 0.6) + ")";
        ctx.beginPath(); ctx.ellipse(q.x, q.y, rr, rr * 0.6, hash(key + k * 7) * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  /* ---------- lesion decals (lazy PNG patches over real video frames) ---------- */
  var decals = null, decalsLoading = false, decalCache = {};
  function assetVer() { return (G.ENDOLAB_LOADER && G.ENDOLAB_LOADER.V) || ""; }
  function loadDecals() {
    if (decals || decalsLoading || typeof G.fetch !== "function") return;
    decalsLoading = true;
    var v = assetVer();
    G.fetch("/assets/endolab/decals.json" + (v ? "?v=" + v : ""))
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && typeof d === "object") decals = d; }, function () {})
      .then(function () { decalsLoading = false; });
  }
  function decalEntry(file) {
    if (!file) return null;
    var e = decalCache[file];
    if (!e) {
      if (typeof G.Image !== "function") return null;
      var im = new G.Image(), v = assetVer();
      im.decoding = "async";
      im.src = "/assets/endolab/" + file + (v ? "?v=" + v : "");
      e = decalCache[file] = { im: im, mean: null, srcData: null, tintCv: null, tintCtx: null, tintData: null, lastKey: "", prepFailed: false };
    }
    return e.im && e.im.complete && e.im.naturalWidth ? e : null;
  }
  function selectDecal(st, f) {
    if (!decals) { loadDecals(); return null; }
    var list, i, pool, pick;
    if (f.kind === "polyp") {
      list = decals.polyp;
      if (!list || !list.length) return null;
      pool = [];
      for (i = 0; i < list.length; i++) if (list[i].paris === f.cls) pool.push(list[i]);
      if (!pool.length) return null;
      pick = pool[0];
      if (pool.length > 1) {
        var bestD = 1e9, sz = f.sizeMm || 8;
        for (i = 0; i < pool.length; i++) {
          var d = Math.abs((pool[i].sizeMm || 8) - sz);
          if (d < bestD) { bestD = d; pick = pool[i]; }
        }
      }
      return pick;
    }
    if (f.kind === "esoph") {
      list = decals[(f.cls === "C" || f.cls === "D") ? "la-cd" : "la-ab"];
      if (!list || !list.length) return null;
      pool = [];
      for (i = 0; i < list.length; i++) if (list[i].grade === f.cls) pool.push(list[i]);
      if (!pool.length) pool = list;
      return pool[Math.floor(hash((st.seed || 1) * 7 + (f.clock || 0) * 3 + (f.at || 0)) * pool.length) % pool.length];
    }
    if (f.kind === "ulcer") {
      list = decals.ulcer;
      if (!list || !list.length) return null;
      return list[Math.floor(hash((st.seed || 1) * 11 + (f.at || 0)) * list.length) % list.length];
    }
    return null;
  }
  function pickDecal(st, f) {
    var meta = selectDecal(st, f);
    return meta ? decalEntry(meta.file) : null;
  }
  function prepDecal(e) {
    if (e.srcData) return true;
    if (e.prepFailed || !G.document || !G.document.createElement) return false;
    var im = e.im, pw = im.naturalWidth || im.width, ph = im.naturalHeight || im.height;
    if (!pw || !ph) return false;
    try {
      var sc = G.document.createElement("canvas"); sc.width = pw; sc.height = ph;
      var sctx = sc.getContext && sc.getContext("2d");
      if (!sctx) { e.prepFailed = true; return false; }
      sctx.drawImage(im, 0, 0, pw, ph);
      var sd = sctx.getImageData(0, 0, pw, ph);
      var d = sd.data, sr = 0, sg = 0, sb = 0, cnt = 0;
      for (var i = 0; i < d.length; i += 4) if (d[i + 3] >= 64) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; cnt++; }
      e.srcData = sd;
      e.mean = cnt ? [sr / cnt, sg / cnt, sb / cnt] : [190, 120, 110];
      e.tintCv = G.document.createElement("canvas"); e.tintCv.width = pw; e.tintCv.height = ph;
      e.tintCtx = e.tintCv.getContext("2d");
      e.tintData = e.tintCtx ? e.tintCtx.createImageData(pw, ph) : null;
      return !!e.tintData;
    } catch (err) { e.prepFailed = true; return false; }
  }
  function sampleSpot(ctx, qx, qy, size, cx, cy, R) {
    if (typeof ctx.getImageData !== "function" || !ctx.canvas) return null;
    var W = ctx.canvas.width, H = ctx.canvas.height;
    if (!W || !H) return null;
    var sr = Math.max(10, Math.min(40, Math.round(size * 1.15)));
    var x0 = Math.max(0, Math.floor(qx - sr)), y0 = Math.max(0, Math.floor(qy - sr));
    var x1 = Math.min(W, Math.ceil(qx + sr)), y1 = Math.min(H, Math.ceil(qy + sr));
    var sw = x1 - x0, sh = y1 - y0;
    if (sw < 2 || sh < 2) return null;
    var imgd = null;
    try { imgd = ctx.getImageData(x0, y0, sw, sh); } catch (err) { return null; }
    if (!imgd || !imgd.data || !imgd.data.length) return null;
    var data = imgd.data, r2 = (R * 0.92) * (R * 0.92), tr = 0, tg = 0, tb = 0, n = 0;
    for (var py = 0; py < sh; py += 2) {
      var wy = y0 + py - cy;
      for (var px = 0; px < sw; px += 2) {
        var wx = x0 + px - cx;
        if (wx * wx + wy * wy > r2) continue;
        var o = (py * sw + px) * 4, r = data[o], g = data[o + 1], b = data[o + 2];
        if (data[o + 3] < 128 || r + g + b < 36) continue;
        tr += r; tg += g; tb += b; n++;
      }
    }
    return n >= 8 ? [tr / n, tg / n, tb / n] : null;
  }
  function clampGain(v) { return v < 0.75 ? 0.75 : (v > 1.25 ? 1.25 : v); }
  function tintPatch(e, fm) {
    if (!prepDecal(e)) return e.im;
    var gr = Math.round(clampGain(fm[0] / Math.max(16, e.mean[0])) * 40) / 40;
    var gg = Math.round(clampGain(fm[1] / Math.max(16, e.mean[1])) * 40) / 40;
    var gb = Math.round(clampGain(fm[2] / Math.max(16, e.mean[2])) * 40) / 40;
    var key = gr + "," + gg + "," + gb;
    if (e.lastKey !== key) {
      e.lastKey = key;
      var src = e.srcData.data, dst = e.tintData.data;
      for (var i = 0; i < src.length; i += 4) {
        var a = src[i + 3];
        if (!a) { dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0; continue; }
        var r = src[i] * gr, g = src[i + 1] * gg, b = src[i + 2] * gb;
        dst[i] = r > 255 ? 255 : r | 0; dst[i + 1] = g > 255 ? 255 : g | 0; dst[i + 2] = b > 255 ? 255 : b | 0; dst[i + 3] = a;
      }
      e.tintCtx.putImageData(e.tintData, 0, 0);
    }
    return e.tintCv;
  }
  function drawDecal(ctx, e, f, q, size, ang, cx, cy, R) {
    var im = e.im, pw = im.naturalWidth || im.width || 256, ph = im.naturalHeight || im.height || 256;
    var fm = sampleSpot(ctx, q.x, q.y, size, cx, cy, R);
    var src = fm ? tintPatch(e, fm) : im;
    var sc = (size * 2.5) / Math.min(pw, ph), dw = pw * sc, dh = ph * sc;
    var oy = (f.cls === "Ip" || f.cls === "Isp") ? size * 0.15 : 0;
    ctx.translate(q.x, q.y); ctx.rotate(ang + Math.PI / 2);
    ctx.drawImage(src, -dw / 2, -dh / 2 + oy, dw, dh);
  }

  /* ---------- findings ---------- */
  function drawFindings(ctx, st, cx, cy, R, now, force, real) {
    if (real && st.routeId === "ogd") return;   // a real OGD view carries its own lesion clip; drawn ones looked pasted
    for (var i = st.findings.length - 1; i >= 0; i--) {
      var f = st.findings[i];
      if (real && st.wallId === f.id) continue;   // the living wall has already raised this polyp
      if (!force && !M.findingVisible(st, f)) {
        // A lesion not "in view" for marking is still drawn faintly at a distance so the eye can catch it, unless hidden.
        if (f.hidden || f.at - st.s < 0.6 || f.at - st.s > 9 || st.retro) continue;
        if (f.kind === "esoph" && (38.9 - st.s > 7 || 38.9 - st.s < 0.4)) continue;
      }
      var decal = real ? pickDecal(st, f) : null;
      if (decal) {
        var pe = M.project(st, f.at, f.clock, f.kind === "esoph" ? 1 : 0.96); if (!pe || !pe.onScreen) continue;
        var se = M.findingRadius(st, f, pe) * R, qe = toPx(pe, cx, cy, R);
        var ce = M.ringCentre(st, pe.z), ae = Math.atan2(pe.y - ce.y, pe.x - ce.x);
        var dimE = f.kind === "esoph" ? 0 : M.obscured(st, f.at);
        var al = f.kind === "esoph" ? Math.max(0.3, light(pe.z) * 1.2) : Math.max(0.15, light(pe.z) * 1.15 * (1 - dimE * 0.7));
        ctx.save(); ctx.globalAlpha = al; drawDecal(ctx, decal, f, qe, se, ae, cx, cy, R); ctx.restore();
        continue;
      }
      if (f.kind === "esoph") { ctx.save(); ctx.globalAlpha = Math.max(0.3, light(38.9 - st.s) * 1.2); drawEsoph(ctx, st, f, cx, cy, R); ctx.restore(); continue; }
      var p = M.project(st, f.at, f.clock, 0.96); if (!p || !p.onScreen) continue;
      var size = M.findingRadius(st, f, p) * R, q = toPx(p, cx, cy, R);
      var cen = M.ringCentre(st, p.z), ang = Math.atan2(p.y - cen.y, p.x - cen.x);
      var dim = M.obscured(st, f.at);
      ctx.save(); ctx.globalAlpha = Math.max(0.15, light(p.z) * 1.15 * (1 - dim * 0.7));
      if (f.kind === "polyp") drawPolyp(ctx, f, q, size, ang, now);
      else if (f.kind === "ulcer") drawUlcer(ctx, f, q, size, ang, now, st);
      ctx.restore();
    }
  }
  function drawPolyp(ctx, f, q, s, ang, now) {
    ctx.translate(q.x, q.y); ctx.rotate(ang + Math.PI / 2);   // local +y points towards the lumen centre
    var body = [214, 108, 96], hi = [255, 214, 200];
    if (f.cls === "Ip" || f.cls === "Isp") {
      var stalk = f.cls === "Ip" ? s * 1.5 : s * 0.6;
      ctx.fillStyle = rgb([200, 120, 110]); ctx.beginPath(); ctx.ellipse(0, -0.0 * s, s * 0.35, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgb([196, 116, 104]); ctx.lineWidth = f.cls === "Ip" ? s * 0.32 : s * 0.6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, stalk); ctx.stroke();
      dome(ctx, 0, stalk + s * 0.25, s * 0.85, s * 0.75, body, hi);
      lobules(ctx, 0, stalk + s * 0.25, s * 0.8, f.at);
    } else if (f.cls === "Is") {
      shadow(ctx, 0, s * 0.2, s * 1.05, s * 0.7);
      dome(ctx, 0, 0, s, s * 0.72, body, hi); lobules(ctx, 0, 0, s * 0.9, f.at);
    } else if (f.cls === "IIa") {
      plaque(ctx, s * 1.1, s * 0.75, [222, 128, 112], 0.9, f.at);
      ctx.strokeStyle = "rgba(255,230,220,0.55)"; ctx.lineWidth = Math.max(0.8, s * 0.06); ctx.beginPath(); ctx.ellipse(0, -s * 0.05, s * 1.0, s * 0.66, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    } else if (f.cls === "IIb") {
      plaque(ctx, s * 1.15, s * 0.8, [236, 176, 160], 0.55, f.at);
    } else if (f.cls === "IIc") {
      plaque(ctx, s * 1.1, s * 0.78, [226, 140, 120], 0.8, f.at);
      ctx.fillStyle = "rgba(170,40,40,0.75)"; ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.55, s * 0.36, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,225,215,0.5)"; ctx.lineWidth = Math.max(0.8, s * 0.05); ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.6, s * 0.4, 0.2, 0, Math.PI * 2); ctx.stroke();
    } else {
      crater(ctx, s, [238, 232, 210]);
    }
  }
  function dome(ctx, x, y, rx, ry, base, hi) {
    var g = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.35, rx * 0.05, x, y, rx * 1.05);
    g.addColorStop(0, rgb(hi)); g.addColorStop(0.35, rgb(mix(base, hi, 0.35))); g.addColorStop(1, rgb(mix(base, [90, 30, 30], 0.35)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.beginPath(); ctx.ellipse(x - rx * 0.35, y - ry * 0.4, rx * 0.16, ry * 0.08, -0.5, 0, Math.PI * 2); ctx.fill();
  }
  function shadow(ctx, x, y, rx, ry) { ctx.fillStyle = "rgba(60,10,10,0.35)"; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
  function lobules(ctx, x, y, r, seed) {
    ctx.strokeStyle = "rgba(150,60,55,0.35)"; ctx.lineWidth = Math.max(0.6, r * 0.04);
    for (var i = 0; i < 5; i++) { var a = hash(seed * 9 + i) * 6.28, d = r * 0.45 * hash(seed + i * 3); ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, r * 0.22, 0, Math.PI * 1.4); ctx.stroke(); }
  }
  function plaque(ctx, rx, ry, col, a, seed) {
    ctx.beginPath();
    for (var i = 0; i <= 24; i++) { var t = i / 24 * 6.283, w = 1 + 0.08 * Math.sin(t * 5 + seed) + 0.05 * Math.sin(t * 9 + seed * 2); var x = Math.cos(t) * rx * w, y = Math.sin(t) * ry * w; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.closePath(); ctx.fillStyle = rgb(col, a); ctx.fill();
    ctx.fillStyle = "rgba(150,70,60,0.25)";
    for (var k = 0; k < 18; k++) { var tt = hash(seed * 5 + k) * 6.283, dd = hash(seed * 7 + k) * 0.85; ctx.fillRect(Math.cos(tt) * rx * dd, Math.sin(tt) * ry * dd, 1.3, 1.3); }
  }
  function crater(ctx, s, base) {
    ctx.fillStyle = "rgba(200,70,60,0.75)"; ctx.beginPath(); ctx.ellipse(0, 0, s * 1.25, s * 0.85, 0, 0, Math.PI * 2); ctx.fill();   // red halo
    ctx.fillStyle = "rgba(120,30,25,0.5)"; ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 1.05, s * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    var g = ctx.createRadialGradient(0, s * 0.1, 0, 0, s * 0.05, s * 0.9);
    g.addColorStop(0, rgb(base)); g.addColorStop(1, rgb(mix(base, [210, 180, 120], 0.6)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, s * 0.08, s * 0.88, s * 0.58, 0, 0, Math.PI * 2); ctx.fill();
  }
  function drawUlcer(ctx, f, q, s, ang, now, st) {
    ctx.translate(q.x, q.y); ctx.rotate(ang + Math.PI / 2);
    crater(ctx, s, [244, 238, 214]);
    if (f.cls === "Ia") {
      ctx.fillStyle = "rgba(150,10,10,0.8)"; ctx.beginPath(); ctx.ellipse(0, s * 0.1, s * 0.5, s * 0.32, 0, 0, Math.PI * 2); ctx.fill();
      drawBleed(ctx, f, s, now);
    } else if (f.cls === "Ib") {
      ctx.fillStyle = "rgba(170,15,15,0.75)"; ctx.beginPath(); ctx.ellipse(0, s * 0.2, s * 0.6, s * 0.35, 0.3, 0, Math.PI * 2); ctx.fill();
      drawBleed(ctx, f, s, now);
    } else if (f.cls === "IIa") {
      var g = ctx.createRadialGradient(-s * 0.06, s * 0.02, 0, 0, s * 0.08, s * 0.28);
      g.addColorStop(0, "rgb(255,170,170)"); g.addColorStop(0.5, "rgb(170,20,40)"); g.addColorStop(1, "rgb(90,10,30)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, s * 0.08, s * 0.26, 0, Math.PI * 2); ctx.fill();
    } else if (f.cls === "IIb") {
      var g2 = ctx.createRadialGradient(-s * 0.2, -s * 0.1, 0, 0, s * 0.05, s * 0.7);
      g2.addColorStop(0, "rgb(160,40,40)"); g2.addColorStop(0.6, "rgb(95,10,14)"); g2.addColorStop(1, "rgb(60,4,8)");
      ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(s * 0.05, s * 0.05, s * 0.62, s * 0.45, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); ctx.ellipse(-s * 0.15, -s * 0.12, s * 0.14, s * 0.06, -0.4, 0, Math.PI * 2); ctx.fill();
    } else if (f.cls === "IIc") {
      ctx.fillStyle = "rgba(40,20,20,0.85)";
      for (var m = 0; m < 6; m++) { var a = hash(m + 3) * 6.28, dd = hash(m + 9) * s * 0.35; ctx.beginPath(); ctx.ellipse(Math.cos(a) * dd, s * 0.08 + Math.sin(a) * dd * 0.6, s * 0.1, s * 0.07, a, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  /* Active bleeding: a pulsing spurt (Forrest Ia) or an ooze running down from the base (Ib), in the lesion's own frame. */
  function drawBleed(ctx, f, s, now) {
    var t = (now || 0) / 1000;
    if (f.cls === "Ia") {
      // A pulsatile arterial jet: a tapered stream that lengthens with each beat, then breaks into spray.
      var ph = (t * 1.2) % 1, pulse = ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) : 0;
      var L = s * (1.6 + 1.6 * pulse), bend = s * (0.25 + 0.15 * pulse);
      var gr = ctx.createLinearGradient ? ctx.createLinearGradient(0, 0, bend, L) : null;
      if (gr) { gr.addColorStop(0, "rgba(120,0,0,0.95)"); gr.addColorStop(0.6, "rgba(185,10,10,0.85)"); gr.addColorStop(1, "rgba(215,40,30,0)"); }
      ctx.fillStyle = gr || "rgba(170,0,0,0.85)";
      var w0 = s * 0.16, w1 = s * (0.05 + 0.06 * pulse);
      ctx.beginPath(); ctx.moveTo(-w0, s * 0.05);
      ctx.quadraticCurveTo(bend * 0.6 - w1, L * 0.55, bend - w1 * 0.4, L);
      ctx.lineTo(bend + w1 * 0.4, L);
      ctx.quadraticCurveTo(bend * 0.6 + w1, L * 0.55, w0, s * 0.05);
      ctx.closePath(); ctx.fill();
      for (var d = 0; d < 9; d++) {
        var u = (t * 1.4 + d * 0.111) % 1, sp = (d % 3 - 1) * 0.35;
        ctx.fillStyle = "rgba(" + (150 + d * 6) + ",0,0," + (0.75 * (1 - u)) + ")";
        ctx.beginPath(); ctx.arc(bend * (0.6 + u * 0.5) + sp * s * u, L * (0.6 + u * 0.7), Math.max(0.8, s * (0.05 + 0.03 * (d % 3)) * (1 - u * 0.5)), 0, Math.PI * 2); ctx.fill();
      }
    } else if (f.cls === "Ib") {
      ctx.strokeStyle = "rgba(175,10,10,0.8)"; ctx.lineWidth = Math.max(1, s * 0.12); ctx.lineCap = "round";
      var drip = (t * 0.5) % 1;
      for (var k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(k * s * 0.3, s * 0.4); ctx.lineTo(k * s * 0.35, s * (0.9 + 0.8 * ((drip + k * 0.33 + 1) % 1))); ctx.stroke(); }
    }
  }
  /* Los Angeles erosions: streaks running along the oesophagus (radially in the view) above the Z-line. */
  function drawEsoph(ctx, st, f, cx, cy, R) {
    var g = f.cls, streaks;
    if (g === "A") streaks = [{ c: 0, w: 0.22, l: 0.45 }, { c: 4.5, w: 0.18, l: 0.35 }];
    else if (g === "B") streaks = [{ c: 0, w: 0.3, l: 1.3 }, { c: 5, w: 0.22, l: 0.9 }];
    else if (g === "C") streaks = [{ c: 0, w: 1.7, l: 1.6 }, { c: 1.9, w: 1.5, l: 1.05 }, { c: 3.7, w: 1.4, l: 1.35 }, { c: 0.95, w: 1.5, l: 0.5 }, { c: 2.8, w: 1.5, l: 0.5 }];   // grade C: joined across folds
    else streaks = [{ c: 0, w: 5, l: 2 }];
    var top = 38.9;   // breaks run up from the Z-line
    for (var i = 0; i < streaks.length; i++) {
      var sk = streaks[i], cl = f.clock + sk.c, s0 = top, s1 = top - sk.l;
      band(ctx, st, s1, s0, cl - sk.w, cl + sk.w, cx, cy, R, "rgba(200,40,40,0.65)", 1.12);
      band(ctx, st, s1 + 0.08, s0 - 0.05, cl - sk.w * 0.7, cl + sk.w * 0.7, cx, cy, R, "rgba(246,236,200,0.9)", 1);
    }
  }
  function band(ctx, st, sA, sB, cA, cB, cx, cy, R, fill, grow) {
    if (sB - st.s < 1.2) return;
    sA = Math.max(sA, st.s + 1.1);
    ctx.beginPath();
    var n = 10, i, p, s, cl;
    for (i = 0; i <= n; i++) { s = sA + (sB - sA) * i / n; p = M.project(st, s, cA - (grow - 1), 1); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
    for (i = 0; i <= n; i++) { cl = cA + (cB - cA) * i / n; p = M.project(st, sB, cl, 1); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
    for (i = n; i >= 0; i--) { s = sA + (sB - sA) * i / n; p = M.project(st, s, cB + (grow - 1), 1); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
    for (i = n; i >= 0; i--) { cl = cA + (cB - cA) * i / n; p = M.project(st, sA, cl, 1); if (p) ctx.lineTo(cx + p.x * R, cy + p.y * R); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }

  /* ---------- retroflexion: looking back at the cardia with the scope shaft entering it ---------- */
  function drawRetro(ctx, st, cx, cy, R) {
    var pal = M.PAL.stomach;
    var g = ctx.createRadialGradient(cx, cy + R * 0.2, R * 0.05, cx, cy, R * 1.1);
    g.addColorStop(0, rgb(mix(pal.base, [255, 220, 200], 0.15))); g.addColorStop(0.7, rgb(pal.base)); g.addColorStop(1, rgb(pal.deep));
    ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(M.twist(st));
    ctx.lineCap = "round";
    for (var k = 0; k < 7; k++) { ctx.beginPath(); ctx.moveTo(-R * 0.9 + k * R * 0.28, R * 0.95); ctx.quadraticCurveTo(-R * 0.6 + k * R * 0.2, R * 0.3, -R * 0.2 + k * R * 0.07, -R * 0.05); ctx.strokeStyle = rgb(pal.fold, 0.6); ctx.lineWidth = R * 0.05; ctx.stroke(); }
    // Cardia hugging the shaft.
    var near = Math.max(0, Math.min(1, (st.s - 41) / 13));
    var cr = R * (0.32 - near * 0.1);
    ctx.fillStyle = rgb(mix(pal.base, pal.deep, 0.35)); ctx.beginPath(); ctx.ellipse(0, -R * 0.25, cr * 1.15, cr * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    var sg = ctx.createLinearGradient(-cr * 0.5, 0, cr * 0.5, 0);
    sg.addColorStop(0, "rgb(20,22,26)"); sg.addColorStop(0.45, "rgb(78,82,90)"); sg.addColorStop(0.55, "rgb(110,114,122)"); sg.addColorStop(1, "rgb(18,20,24)");
    ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(-cr * 0.55, -R * 0.25); ctx.lineTo(cr * 0.55, -R * 0.25); ctx.lineTo(cr * 0.8, R * 1.1); ctx.lineTo(-cr * 0.8, R * 1.1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(240,240,240,0.5)"; ctx.lineWidth = 1.2;
    for (var m = 0; m < 4; m++) { var yy = -R * 0.1 + m * R * 0.22; ctx.beginPath(); ctx.moveTo(-cr * (0.6 + m * 0.06), yy); ctx.lineTo(cr * (0.6 + m * 0.06), yy); ctx.stroke(); }
    ctx.restore();
  }

  /* ---------- overlays ---------- */
  /* Saliva on the oesophageal wall: frothy clusters of small bubbles fixed to the wall (so they come towards you as
     you advance), mostly on the dependent side. Each bubble is clear with a thin bright rim, a sharp glint towards the
     light and a faint shadow on the far side. */
  /* Bubbles drift slowly on the wet wall and pop: each lasts a while of its own, and suction near the tip pops the
     cluster's bubbles one by one (the model's st.bubbles amount); a popping bubble flashes as a widening ring. */
  function drawSaliva(ctx, st, cx, cy, R) {
    // Seen through a fogged or smeared lens the bubbles blur away with the wall behind them.
    var fogged = st.lens ? Math.min(1, Math.max(st.lens.fog * 1.5, st.lens.smear * 0.6, st.lens.wet * 0.7)) : 0; if (fogged > 0.98) return;
    var SAL = M.SALIVA, t = st.t || 0;
    for (var c = 0; c < SAL.length; c++) {
      var cl = SAL[c], z = cl.at - st.s, amt = st.bubbles ? st.bubbles[c] : 0; if (z < 0.4 || z > 9 || amt <= 0) continue;
      var p = M.project(st, cl.at, cl.clock, 0.97); if (!p || !p.onScreen) continue;
      var q = toPx(p, cx, cy, R), unit = Math.max(1.2, p.r * R * 0.06), fade = Math.max(0, Math.min(1, light(p.z) * 1.4)) * (1 - fogged);
      var cen = M.ringCentre(st, p.z), ang = Math.atan2(p.y - cen.y, p.x - cen.x);
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(ang + Math.PI / 2); ctx.globalAlpha = fade;
      var keep = cl.n * amt;
      for (var i = 0; i < cl.n; i++) {
        var hx = (hash(c * 31 + i * 7.3) - 0.5) * unit * 7, hy = (hash(c * 17 + i * 3.9) - 0.5) * unit * 2.6;
        hx += unit * 0.8 * Math.sin(t * 0.021 + i * 1.7); hy += unit * 0.5 * Math.sin(t * 0.03 + i) + unit * Math.min(1.2, t * 0.0015);
        var br = unit * (0.35 + Math.pow(hash(c * 5 + i * 11.1), 2) * 1.1);
        var tp = 60 + hash(c * 13 + i * 5.1) * 700, pop = (t - tp) / 1.2;   // its own pop time, in sim seconds
        if (i >= keep) pop = Math.max(pop, 1 - (i - keep));                    // suction takes the last ones first
        if (pop >= 1) continue;
        if (pop > 0) {
          ctx.strokeStyle = "rgba(255,250,250," + (0.6 * (1 - pop)) + ")"; ctx.lineWidth = Math.max(0.5, br * 0.1);
          ctx.beginPath(); ctx.arc(hx, hy, br * (1 + pop * 0.9), 0, Math.PI * 2); ctx.stroke();
          continue;
        }
        ctx.fillStyle = "rgba(255,240,240,0.10)"; ctx.beginPath(); ctx.arc(hx, hy, br, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(255,250,250,0.55)"; ctx.lineWidth = Math.max(0.6, br * 0.14); ctx.stroke();
        ctx.strokeStyle = "rgba(90,20,25,0.25)"; ctx.lineWidth = Math.max(0.5, br * 0.12);
        ctx.beginPath(); ctx.arc(hx, hy, br * 1.02, 0.2, 1.6); ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.beginPath(); ctx.arc(hx - br * 0.38, hy - br * 0.4, Math.max(0.6, br * 0.2), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
  /* Foam in the full 2D view (the 3D view draws it as part of the wall): white froth speckled over each patch. */
  function drawFoam(ctx, st, cx, cy, R) {
    if (!st.froth) return;
    ctx.save();
    for (var k = 0; k < M.FOAM.length; k++) {
      var fp = M.FOAM[k], a = st.froth[k]; if (a < 0.02 || fp.at - st.s < 0.5 || fp.at - st.s > 8) continue;
      for (var i = 0; i < 60 * a; i++) {
        var ps = M.project(st, fp.at + (hash(k * 7 + i * 1.3) - 0.5) * 2 * fp.hl, fp.clock + (hash(k * 3 + i * 2.7) - 0.5) * 2 * fp.hw, 0.99);
        if (!ps || !ps.onScreen) continue;
        var q = toPx(ps, cx, cy, R), br = Math.max(0.8, ps.r * R * 0.025 * (0.5 + hash(i + k)));
        ctx.fillStyle = "rgba(245,238,236," + (0.55 * light(ps.z) + 0.2) + ")"; ctx.beginPath(); ctx.arc(q.x, q.y, br, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  /* The lens without the 3D camera pass (which does it properly): fog and smear as milky veils, the wet film, and the
     drop's rim. In the full 2D view (refract true) the drop also shows a magnified piece of the picture behind it. */
  function drawLens(ctx, st, cx, cy, R, refract) {
    var L = st.lens; if (!L) return;
    ctx.save();
    if (L.fog > 0.01) { ctx.fillStyle = "rgba(236,214,206," + (0.55 * Math.min(1, L.fog * 1.3)) + ")"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
    var water = !!(G.ENDOLAB_WATER && G.ENDOLAB_WATER.ready());   // draws its own film and drops
    if (L.wet > 0.01 && !water) { ctx.fillStyle = "rgba(255,240,236," + (0.1 * L.wet) + ")"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
    if (L.smear > 0.02) for (var k = 0; k < 3; k++) {
      var sx = cx + (hash(L.smearSeed * 3 + k) - 0.5) * R * 1.2, sy = cy + (hash(L.smearSeed * 5 + k) - 0.5) * R * 1.2, sr = R * (0.3 + 0.25 * hash(L.smearSeed + k * 7));
      var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      g.addColorStop(0, "rgba(240,226,220," + (0.4 * L.smear) + ")"); g.addColorStop(1, "rgba(240,226,220,0)");
      ctx.fillStyle = g; ctx.fillRect(sx - sr, sy - sr, 2 * sr, 2 * sr);
    }
    var d = L.drop;
    if (d && d.a > 0.02 && !water) {
      var dx = cx + d.x * R, dy = cy + d.y * R, dr = d.r * R;
      ctx.globalAlpha = d.a;
      if (refract && ctx.drawImage) {
        ctx.save(); ctx.beginPath(); ctx.arc(dx, dy, dr, 0, Math.PI * 2); ctx.clip();
        try { ctx.drawImage(ctx.canvas, dx - dr * 0.55, dy - dr * 0.55, dr * 1.1, dr * 1.1, dx - dr, dy - dr, dr * 2, dr * 2); } catch (e) {}
        ctx.restore();
      }
      ctx.lineWidth = Math.max(1, dr * 0.12);
      ctx.strokeStyle = "rgba(60,10,10,0.35)"; ctx.beginPath(); ctx.arc(dx, dy, dr * 0.95, 0.3, 2.8); ctx.stroke();
      ctx.strokeStyle = "rgba(255,250,245,0.6)"; ctx.beginPath(); ctx.arc(dx, dy, dr * 0.85, 3.6, 4.9); ctx.stroke();
    }
    ctx.restore();
  }
  function drawOverlays(ctx, st, cx, cy, R, now, soft, lens, real, src) {
    var WT = G.ENDOLAB_WATER;
    if (!(WT && src && WT.draw(ctx, st, src, cx, cy, R, now || 0)) && st.washing > 0.55) {   // no WebGL: a plain tapering jet
      var sw = Math.sin((now || 0) / 90) * 0.01, jg = ctx.createRadialGradient(cx, cy + R * 0.2, 0, cx, cy + R * 0.2, R);
      jg.addColorStop(0, "rgba(245,248,250,0.75)"); jg.addColorStop(0.15, "rgba(240,246,250,0.4)"); jg.addColorStop(1, "rgba(235,245,255,0.22)");
      ctx.save(); ctx.fillStyle = jg; ctx.beginPath(); ctx.moveTo(cx + R * 0.46, cy + R * 1.1); ctx.lineTo(cx + R * 0.72, cy + R);
      ctx.lineTo(cx + R * (0.08 + sw), cy + R * 0.17); ctx.lineTo(cx + R * (0.01 + sw), cy + R * 0.22); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + R * 0.045, cy + R * 0.2, R * (0.09 + sw), 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (st.contact > 0.05) {
      var ca = soft ? st.contact * 0.45 : st.contact;
      var g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
      g.addColorStop(0, "rgba(232,96,86," + (0.85 * ca) + ")"); g.addColorStop(1, "rgba(150,30,30," + (0.9 * ca) + ")");
      ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }
    if (st.routeId === "ogd" && st.s < 41 && st.s > 18 && !(st.contact > 0.5) && !real) drawSaliva(ctx, st, cx, cy, R);   // a real frame has its own saliva
    if (lens) drawLens(ctx, st, cx, cy, R, lens === "full");
    // Vignette and the round endoscope frame.
    if (real) return;   // a real video frame carries its own vignette
    var v = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
    var vig = G.ENDOLAB_GL && G.ENDOLAB_GL.realOn && G.ENDOLAB_GL.realOn() && soft ? 0.18 : 0.55;   // a real scope's frame is barely vignetted
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0," + vig + ")");
    ctx.fillStyle = v; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  }

  /* ---------- public ---------- */
  // The view's outline: a real video processor shows an octagon (a square with cut corners), the plain look a circle.
  function viewPath(ctx, cx, cy, R) {
    if (!(G.ENDOLAB_GL && G.ENDOLAB_GL.realOn && G.ENDOLAB_GL.realOn())) { ctx.arc(cx, cy, R, 0, Math.PI * 2); return; }
    var a = R, b = R * 0.6, P = [[a, b], [b, a], [-b, a], [-a, b], [-a, -b], [-b, -a], [b, -a], [a, -b]];
    ctx.moveTo(cx + P[0][0], cy + P[0][1]);
    for (var i = 1; i < 8; i++) ctx.lineTo(cx + P[i][0], cy + P[i][1]);
    ctx.closePath();
  }
  function draw(ctx, st, opts) {
    opts = opts || {};
    var W = ctx.canvas.width, H = ctx.canvas.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 * 0.97, now = opts.now || 0;
    ctx.save();
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); viewPath(ctx, cx, cy, R); ctx.clip();
    var real = false; st.force = !!opts.force; st.wallId = null;
    if (st.retro) {
      real = !!(opts.base && opts.base(ctx, cx, cy, R));   // a real retroflexed photo, when the video layer has one
      if (!real) drawRetro(ctx, st, cx, cy, R);
    } else {
      // opts.base paints a real video frame in place of the drawn tunnel (the frame has its own foam and residue).
      real = !!(opts.base && opts.base(ctx, cx, cy, R));
      if (!real) {
        drawTunnel(ctx, st, cx, cy, R, now);
        drawLandmarks(ctx, st, cx, cy, R, now);
        drawFoam(ctx, st, cx, cy, R);
        drawResidue(ctx, st, cx, cy, R);
      }
      drawFindings(ctx, st, cx, cy, R, now, !!opts.force, real);
    }
    drawOverlays(ctx, st, cx, cy, R, now, false, "full", real, ctx.canvas);
    if (opts.marks) drawMarks(ctx, st, opts.marks, cx, cy, R);
    ctx.restore();
  }
  /* The layer drawn over the 3D view on a transparent canvas: the wash jet, bubbles, a light red-out wash, the
     vignette and the marks. opts.src is the 3D canvas, so the water can bend what is behind it. The wall itself, lesions and active bleeding included, comes from ENDOLAB_GL. */
  function drawOverlay(ctx, st, opts) {
    opts = opts || {};
    var W = ctx.canvas.width, H = ctx.canvas.height, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 * 0.97, now = opts.now || 0;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath(); viewPath(ctx, cx, cy, R); ctx.clip();
    drawOverlays(ctx, st, cx, cy, R, now, true, opts.lens ? "veil" : null, false, opts.src);
    if (opts.marks) drawMarks(ctx, st, opts.marks, cx, cy, R);
    ctx.restore();
    // Black outside the view, as on the endoscopy screen.
    ctx.fillStyle = "#000"; ctx.beginPath(); ctx.rect(0, 0, W, H); viewPath(ctx, cx, cy, R); ctx.fill("evenodd");
  }
  function drawMarks(ctx, st, ids, cx, cy, R) {
    for (var i = 0; i < st.findings.length; i++) {
      var f = st.findings[i]; if (ids.indexOf(f.id) < 0 || !M.findingVisible(st, f)) continue;
      var p = M.project(st, f.at, f.clock, 0.96); if (!p) continue;
      var q = toPx(p, cx, cy, R), r = M.findingRadius(st, f, p) * R + 8;
      ctx.strokeStyle = "rgba(120,230,200,0.9)"; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  /* A still close-up for the quick classify drill: the lesion about 2 cm ahead with the lumen centred. */
  function drillState(q) {
    var caseId = q.kind === "polyp" ? "colon-polyps" : (q.kind === "esoph" ? "ogd-la" : "ogd-bleed");
    var st = M.newState(caseId, q.seed || 1);
    var at = q.kind === "polyp" ? 44 : (q.kind === "esoph" ? M.esophAt(q.cls) : 58.5);
    st.findings = [{ id: "q", kind: q.kind, scheme: q.scheme, cls: q.cls, at: at, clock: q.kind === "esoph" ? q.clock : 6, sizeMm: q.kind === "polyp" ? Math.max(9, q.sizeMm) : q.sizeMm, hidden: false }];
    st.s = q.kind === "esoph" ? at - 1.5 : at - (q.kind === "polyp" ? 1.25 : 1.5);
    st.reached = false; st.bloodLake = q.scheme === "forrest" && (q.cls === "Ia" || q.cls === "Ib") ? 0.5 : 0;
    if (st.bbps) { st.bbps = { right: 3, transverse: 3, left: 3 }; st.residue = { right: 0, transverse: 0, left: 0 }; }
    st.clean.oesophagus = 1; st.lens = null; st.froth = null; st.bubbles = null;   // a still is a clean photo
    var b = M.bendAt(M.ROUTES[st.routeId], st.s + 3);
    st.tipX = b.x; st.tipY = b.y + (q.kind === "esoph" ? 0 : 0.3);   // lumen centred, tip angled a little down at the lesion
    return st;
  }
  function drawDrill(ctx, q, opts) { var st = drillState(q); draw(ctx, st, { now: (opts && opts.now) || 0, force: true }); return st; }

  var API = { draw: draw, drawOverlay: drawOverlay, drawDrill: drawDrill, drillState: drillState, useDecals: function (d) { decals = d; decalCache = {}; }, _light: light };
  G.ENDOLAB_RENDER = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
