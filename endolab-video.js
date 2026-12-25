/* Endoscopy Lab real-video colon. ES5.
   The colonoscopy view is drawn from frames of one real colonoscopy (REAL-Colon 001-011, CC BY 4.0; list and lumen
   centres in assets/endolab/rc.json). Insertion depth picks the frame through each segment's frame range; the frame is
   moved so its own lumen sits where the model's lumen is, turned with the twist and grown as the scope goes in, and
   cross-faded into the next. Landmarks, polyps, taps and scoring stay with the model and the 2D renderer.
   Kill switch: localStorage smd_endolab_video = "off". endolab.js shows or hides it with show(): cases open in 3D, the Real view button switches. */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL;
  // Per route: frame list file, image prefix, frame order (rev: frames[0] is the deepest point), and the model
  // segment ids under another name in the frame list. OGD frames run from the top of the oesophagus down.
  var CFG = {
    colon: { json: "rc.json", pre: "rc-", rev: true, alias: {} },
    ogd: { json: "og.json", pre: "og-", rev: false, alias: { goj: "zline", body: "stomach" } }
  };
  var D = {}, loading = {}, cache = {}, ver = "", data = null, cur = "", last = null;

  var hidden = false;
  function on() { if (hidden) return false; try { return G.localStorage.getItem("smd_endolab_video") !== "off"; } catch (e) { return true; } }

  // Fractional frame index for insertion depth s; segment ranges are index ranges. rev (default true): frames[0] is
  // the deepest point (colon); false: frames[0] is the shallowest (OGD).
  function knotsOf(d, segs, rev, alias) {
    var n = d.frames.length, knots = [];
    rev = rev !== false; alias = alias || {};
    for (var i = 0; i < segs.length; i++) {
      var r = d.segments && d.segments[alias[segs[i].id] || segs[i].id];
      if (r && r.length === 2 && r[1] >= r[0]) { knots.push([segs[i].from, rev ? r[1] : r[0]]); knots.push([segs[i].to, rev ? r[0] : r[1]]); }
    }
    if (knots.length < 2) { var a = segs[0].from, b = segs[segs.length - 1].to; knots = rev ? [[a, n - 1], [b, 0]] : [[a, 0], [b, n - 1]]; }
    knots.sort(function (p, q) { return p[0] - q[0]; });
    return knots;
  }
  // The depth range the frames cover: outside it the drawn view is used.
  // Covered = inside a model segment that has frames (OGD: every segment from the pharynx to D2). With no segment data,
  // the whole span.
  function covers(d, segs, s, rev, alias) {
    var any = false; alias = alias || {};
    for (var i = 0; i < segs.length; i++) {
      var r = d.segments && d.segments[alias[segs[i].id] || segs[i].id];
      if (r && r.length === 2 && r[1] >= r[0]) { any = true; if (s >= segs[i].from && s <= segs[i].to) return true; }
    }
    if (any) return false;
    var k = knotsOf(d, segs, rev, alias); return s >= k[0][0] && s <= k[k.length - 1][0];
  }
  function idxAt(d, segs, s, rev, alias) {
    var n = d.frames.length, knots = knotsOf(d, segs, rev, alias);
    if (s <= knots[0][0]) return knots[0][1];
    for (var k = 1; k < knots.length; k++) if (s <= knots[k][0]) {
      var p = knots[k - 1], q = knots[k], t = q[0] > p[0] ? (s - p[0]) / (q[0] - p[0]) : 1;
      return Math.max(0, Math.min(n - 1, p[1] + (q[1] - p[1]) * t));
    }
    return knots[knots.length - 1][1];
  }

  function load(v, route) {
    route = route || "colon"; var c = CFG[route];
    if (route === "ogd") loadLx(v);
    if (!c || D[route] || loading[route] || typeof G.fetch !== "function") return;
    loading[route] = true; ver = v || "";
    G.fetch("/assets/endolab/" + c.json + "?v=" + ver).then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.frames && d.frames.length > 1) D[route] = d; }, function () {})
      .then(function () { loading[route] = false; if (D[route]) loadFlow(D[route], c.pre, v); });
  }
  // How the wall moves between frames, and the frames to pass over because the endoscopist was going backwards. Only used
  // with the living wall (endolab-live.js); without it every clear frame is shown as before.
  function loadFlow(d, pre, v) {
    if (!G.ENDOLAB_LIVE || !G.ENDOLAB_LIVE.ready()) return;
    G.fetch("/assets/endolab/" + pre + "flow.json?v=" + (v || "")).then(function (r) { return r.json(); })
      .then(function (w) { useFlow(d, w); }, function () {});
  }
  function useFlow(d, w) {
    if (!w || !w.f || w.f.length !== d.frames.length) return;
    d.flow = w;
    for (var i = 0; i < w.skip.length; i++) d.frames[w.skip[i]].skip = true;
  }
  // Point data, the image cache and the prefix at the route being drawn.
  function pick(route) { if (cur !== route) { cache = {}; cur = route; last = null; } data = D[route] || null; return data; }
  function img(i) {
    if (!data || i < 0 || i >= data.frames.length) return null;
    var im = cache[i];
    if (!im) { im = cache[i] = new G.Image(); im.decoding = "async"; im.src = "/assets/endolab/" + CFG[cur].pre + ("00" + i).slice(-3) + ".jpg?v=" + ver; }
    return im.complete && im.naturalWidth ? im : null;
  }
  // The shown frames on either side of fractional index u: clear ones (no stool, jet, blur or red-out), none passed over.
  function stepAt(d, u) {
    var n = d.frames.length, i = Math.floor(u), j = Math.min(i + 1, n - 1);
    while (i > 0 && (d.frames[i].clear === false || d.frames[i].skip)) i--;
    while (j < n - 1 && (d.frames[j].clear === false || d.frames[j].skip)) j++;
    return { i: i, j: j, f: j > i ? Math.max(0, Math.min(1, (u - i) / (j - i))) : 0 };
  }
  // Keep the frames from 3 cm behind the scope to 6 cm ahead decoded, by depth: the next clip may sit anywhere in the
  // list. The rest are dropped, so memory stays small on old phones. In retroflexion the neighbours in the list are kept.
  function keep(i, st) {
    var want = {}, k;
    if (st) for (k = -3; k <= 6; k += 0.5) { var q = stepAt(data, idxAt(data, M.ROUTES[cur].segments, st.s + k, CFG[cur].rev, CFG[cur].alias)); want[q.i] = want[q.j] = 1; }
    else for (k = i - 6; k <= i + 12; k++) want[k] = 1;
    for (k in want) if (want.hasOwnProperty(k)) img(+k);
    for (k in cache) if (cache.hasOwnProperty(k) && !want[k] && Math.abs(k - i) > 12) delete cache[k];
  }

  /* Real lesion clips (assets/endolab/lx.json, lx-<key>-NN.jpg): a short far-to-near run of frames of one real lesion,
     shown in place of the route video while the scope closes on an OGD finding. Each frame is placed so its marked
     lesion sits where the model projects the finding, so a tap on the picture is a tap on the finding. Pasted patches
     were rejected (owner review 2026-12-16); a finding with no clip keeps the drawn view. */
  var LX = null, lxLoading = false, lxCache = {}, NEAR = 0.6, FAR = 8;
  function loadLx(v) {
    if (LX || lxLoading || typeof G.fetch !== "function") return;
    lxLoading = true;
    G.fetch("/assets/endolab/lx.json?v=" + (v || "")).then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.clips) LX = d; }, function () {})
      .then(function () { lxLoading = false; });
  }
  // A duodenal ulcer (past the pylorus, 62.5 cm) uses its "-bulb" clip when one is loaded.
  // Look "v1" (Lab home: Look > Earlier) shows the earlier clip ("-v1") where one is kept, and no bulb clips.
  function lookV1() { try { return G.localStorage.getItem("smd_endolab_look") === "v1"; } catch (e) { return false; } }
  function clipKey(f) {
    var k = f.kind === "esoph" ? "la-" + f.cls : (f.kind === "ulcer" ? "f-" + f.cls : null), cl = LX && LX.clips;
    if (!k || !cl) return k;
    if (lookV1()) return cl[k + "-v1"] ? k + "-v1" : k;
    return f.kind === "ulcer" && f.at >= 62.5 && cl[k + "-bulb"] ? k + "-bulb" : k;
  }
  function clipOf(f) {
    var k = clipKey(f), c = k && LX && LX.clips ? LX.clips[k] : null;
    return c && c.frames && c.frames.length ? c : null;
  }
  // The finding whose clip is on screen now, or null.
  function lesionFor(st) {
    if (!on() || st.retro || st.routeId !== "ogd" || !st.findings) return null;
    for (var i = 0; i < st.findings.length; i++) {
      var f = st.findings[i], z = f.at - st.s;
      if (!f.hidden && z >= NEAR && z <= FAR && clipOf(f)) return f;
    }
    return null;
  }
  function allClipped(st) {
    for (var i = 0; i < st.findings.length; i++) if (!clipOf(st.findings[i])) return false;
    return true;
  }
  function lxImg(key, i) {
    var id = key + "-" + ("0" + i).slice(-2), im = lxCache[id];
    if (!im) { im = lxCache[id] = new G.Image(); im.decoding = "async"; im.src = "/assets/endolab/lx-" + id + ".jpg?v=" + ver; }
    return im.complete && im.naturalWidth ? im : null;
  }
  // A looping clip as a muted inline video (kill switch: localStorage smd_endolab_lxvideo = "0") (drawn to the canvas, so it is hidden off screen). It pauses itself
  // when no longer drawn. Returns the video once it has a frame, else null (the still loop frames are used).
  var lxVids = {};
  function vidOn() { try { return G.localStorage.getItem("smd_endolab_lxvideo") !== "0"; } catch (e) { return true; } }
  function lxVid(name) {
    var v = lxVids[name];
    if (v === undefined) {
      v = null;
      try {
        v = G.document.createElement("video");
        v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto";
        v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true");
        v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
        v.src = "/assets/endolab/" + name + "?v=" + ver;
        G.document.body.appendChild(v);
      } catch (e) { v = null; }
      lxVids[name] = v;
    }
    if (!v) return null;
    if (v.paused) { var pr = v.play(); if (pr && pr.then) pr.then(null, function () {}); }
    clearTimeout(v._idle); v._idle = setTimeout(function () { v.pause(); }, 400);
    return v.readyState >= 2 && v.videoWidth ? v : null;
  }
  // Clip frame index u (fractional) and where each frame goes: lesion point on the finding's projection, turned so
  // the frame's lumen-to-lesion direction matches the model's, grown until the square covers the view.
  function lesionStep(st, f, cx, cy, R) {
    var c = clipOf(f), n = c.frames.length, z = f.at - st.s;
    var u = Math.max(0, Math.min(n - 1, (FAR - z) / (FAR - NEAR) * (n - 1)));
    var p = M.project(st, f.at, f.clock, f.kind === "esoph" ? 1 : 0.96) || { x: 0, y: 0 };
    var lc = M.ringCentre(st, 6), mAng = Math.atan2(p.y - lc.y, p.x - lc.x);
    return { c: c, n: n, u: u, qx: cx + p.x * R, qy: cy + p.y * R, mAng: mAng, grow: n > 1 ? u / (n - 1) : 1 };
  }
  // Frame size stays close to the route video's (no zooming in to force the fit); the lesion goes on the finding's
  // projection when the square still covers the view there, otherwise the frame is pulled in and the lesion sits
  // nearer the middle. Taps are scored on where the lesion is drawn (lesionPoint), so picture and score agree.
  function placeLesion(fr, ls, tq, cx, cy, R) {
    var lx = fr.les ? fr.les[0] : 0.5, ly = fr.les ? fr.les[1] : 0.5, co = Math.cos(tq), si = Math.sin(tq);
    // The real look's octagon reaches 1.17 R at its corners (endolab-render viewPath), the plain circle 1.02 R:
    // the turned square must cover that, or a corner of the view shows through as a dark wedge.
    var oct = !!(G.ENDOLAB_GL && G.ENDOLAB_GL.realOn && G.ENDOLAB_GL.realOn()), Rc = R * (oct ? 1.17 : 1.02);
    var S = Math.max(R * 2.15 * (1 + 0.1 * ls.grow), 2 * Rc + R * 0.04), qx = ls.qx, qy = ls.qy;
    var ox = (0.5 - lx) * S, oy = (0.5 - ly) * S, icx = qx + ox * co - oy * si, icy = qy + ox * si + oy * co;
    var d = Math.sqrt((icx - cx) * (icx - cx) + (icy - cy) * (icy - cy)), lim = Math.max(0, S / 2 - Rc);
    if (d > lim && d > 0) { var k = lim / d; qx -= (icx - cx) * (1 - k); qy -= (icy - cy) * (1 - k); }
    return { x: qx, y: qy, lx: lx, ly: ly, S: S, r: (fr.r || 0.08) * S };
  }
  function lesionAngle(fr, ls, st) {
    if (fr && fr.lumen && fr.cx != null && fr.les) {
      var fdx = fr.les[0] - fr.cx, fdy = fr.les[1] - fr.cy;
      if (fdx * fdx + fdy * fdy > 0.004) return ls.mAng - Math.atan2(fdy, fdx);
    }
    return M.twist(st);
  }
  function clock() { return G.performance && G.performance.now ? G.performance.now() : new Date().getTime(); }
  // A clip with "loop" {n, fps, ux, uy, ur, lx, ly, s0, s1, seq?} plays lx-<key>-loop-NN.jpg in time (a live spurt), cut with the
  // same far-to-near crop as its still frames (lesion at ux, uy in the loop image; crop side s0 far to s1 near). seq is the
  // frame order of one cycle (default 0..n-1); neighbours cross-fade. Until every loop frame has loaded, the stills show.
  // A clip with "wash" {video, ux, uy, ur, s0, s1} plays that video once when the trainee washes at the lesion (water on an
  // adherent clot that stays put), over the stills, fading back to them at the end. Same crop rule as "loop".
  function washVid(st, f, w) {
    var v = lxVids[w.video], ws = st.lxWash;
    if (v === undefined) { lxVid(w.video); v = lxVids[w.video]; if (v) { v.loop = false; v.pause(); } }   // preload while the lesion shows
    if (!v) return null;
    if (st.washing > 0 && (!ws || ws.id !== f.id || ws.done)) {
      try { v.currentTime = 0; } catch (e) {}
      var pr = v.play(); if (pr && pr.then) pr.then(null, function () {});
      ws = st.lxWash = { id: f.id, done: false };
    }
    if (!v || !ws || ws.id !== f.id || ws.done) return null;
    if (v.ended || (v.duration && v.currentTime >= v.duration - 0.05)) { ws.done = true; return null; }
    clearTimeout(v._idle); v._idle = setTimeout(function () { v.pause(); if (st.lxWash) st.lxWash.done = true; }, 400);
    return v.readyState >= 2 && v.videoWidth ? v : null;
  }
  function drawLoop(ctx, st, f, ls, cx, cy, R, lpW, vidW) {
    var lp = lpW || ls.c.loop, key = clipKey(f) + "-loop", ok = true, vid = vidW || (lp.video && vidOn() ? lxVid(lp.video) : null);
    if (!vid) { for (var p = 0; p < lp.n; p++) if (!lxImg(key, p)) ok = false; }
    if (!ok) return false;
    var seq = lp.seq || null, len = seq ? seq.length : lp.n, ph = (clock() * lp.fps / 1000) % len, k0 = Math.floor(ph);
    var im = vid || lxImg(key, seq ? seq[k0] : k0), im2 = vid || lxImg(key, seq ? seq[(k0 + 1) % len] : (k0 + 1) % len), fa = ph - k0, W = vid ? vid.videoWidth : im.naturalWidth;
    var t = ls.n > 1 ? ls.u / (ls.n - 1) : 1, side = lp.s0 + (lp.s1 - lp.s0) * t, a = 0.5 + 0.35 * t;
    // same crop as the still frames (scripts: gem2lx), so the hand-over from stills is seamless
    var x0 = 0.5 * (1 - a) + lp.ux * a - side / 2, y0 = 0.5 * (1 - a) + lp.uy * a - side / 2;
    var fr = { les: [(lp.ux - x0) / side, (lp.uy - y0) / side], r: lp.ur / side, lumen: false };
    if (lp.lx != null) { var lu = (lp.lx - x0) / side, lv = (lp.ly - y0) / side; if (lu > 0.05 && lu < 0.95 && lv > 0.05 && lv < 0.95) { fr.lumen = true; fr.cx = lu; fr.cy = lv; } }
    var tqT = lesionAngle(fr, ls, st), prev = st.vidRot == null ? tqT : st.vidRot, dq = Math.atan2(Math.sin(tqT - prev), Math.cos(tqT - prev));
    var tq = st.vidRot = prev + dq * 0.18, q = placeLesion(fr, ls, tq, cx, cy, R);
    var al = 1;
    if (vidW) { var dur = vid.duration || 6; al = Math.max(0, Math.min(1, (dur - vid.currentTime) / 0.6, vid.currentTime / 0.25)); }
    else { ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
    ctx.save(); ctx.globalAlpha = al; ctx.translate(q.x, q.y); ctx.rotate(tq);
    ctx.drawImage(im, x0 * W, y0 * W, side * W, side * W, -q.lx * q.S, -q.ly * q.S, q.S, q.S);
    if (im2 !== im && fa > 0.01) { ctx.globalAlpha = fa; ctx.drawImage(im2, x0 * W, y0 * W, side * W, side * W, -q.lx * q.S, -q.ly * q.S, q.S, q.S); ctx.globalAlpha = 1; }
    ctx.restore();
    st.lxPt = { id: f.id, x: (q.x - cx) / R, y: (q.y - cy) / R, r: q.r / R };
    return true;
  }
  function drawLesion(ctx, st, f, cx, cy, R) {
    var ls = lesionStep(st, f, cx, cy, R), key = clipKey(f), i = Math.floor(ls.u), j = Math.min(i + 1, ls.n - 1);
    if (ls.c.loop && drawLoop(ctx, st, f, ls, cx, cy, R)) return true;
    for (var k = Math.max(0, i - 2); k <= Math.min(ls.n - 1, i + 3); k++) lxImg(key, k);
    var a = lxImg(key, i), b = j > i ? lxImg(key, j) : null;
    if (!a && !b) return false;
    var fa = ls.c.frames[i], tqT = lesionAngle(fa, ls, st);
    var prev = st.vidRot == null ? tqT : st.vidRot, dq = Math.atan2(Math.sin(tqT - prev), Math.cos(tqT - prev));
    var tq = st.vidRot = prev + dq * 0.18;
    ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    var w = Math.max(0, Math.min(1, (ls.u - i - 0.35) / 0.3)); w = w * w * (3 - 2 * w);
    var pairs = [[a, fa, 1], [b, ls.c.frames[j], a ? w : 1]], lead = null;
    for (var m = 0; m < 2; m++) {
      var im = pairs[m][0], fr = pairs[m][1]; if (!im) continue;
      var q = placeLesion(fr, ls, tq, cx, cy, R);
      if (pairs[m][2] >= 0.5 || !lead) lead = q;
      ctx.save(); ctx.globalAlpha = pairs[m][2]; ctx.translate(q.x, q.y); ctx.rotate(tq);
      ctx.drawImage(im, -q.lx * q.S, -q.ly * q.S, q.S, q.S); ctx.restore();
    }
    ctx.globalAlpha = 1;
    var wv = ls.c.wash && vidOn() ? washVid(st, f, ls.c.wash) : null;
    if (wv) { var keep = st.lxPt; drawLoop(ctx, st, f, ls, cx, cy, R, ls.c.wash, wv); st.lxPt = keep; }
    if (lead) st.lxPt = { id: f.id, x: (lead.x - cx) / R, y: (lead.y - cy) / R, r: lead.r / R };
    return true;
  }
  // Where the lesion of finding f is drawn now, in view units (-1..1), or null when no clip shows it.
  function lesionPoint(st, f) {
    var p = st.lxPt;
    return p && f && p.id === f.id && lesionFor(st) === f ? p : null;
  }

  function active(st) {
    var c = CFG[st.routeId], d = D[st.routeId];
    if (!on() || !c) return false;
    if (st.retro) return !!retroRange(st);
    if (st.routeId === "ogd" && st.findings && st.findings.length) {
      if (lesionFor(st)) return true;
      if (!allClipped(st)) return false;   // no real clip for this lesion: keep the drawn view
    }
    if (!d) return false;
    return c.rev || covers(d, M.ROUTES[st.routeId].segments, st.s, c.rev, c.alias);
  }

  // Retroflexion frames: the cardia while a real endoscopist turns round the shaft, in order of the turn. Null when none.
  function retroRange(st) {
    var d = D[st.routeId], r = st.routeId === "ogd" && d && d.segments ? d.segments.retro : null;
    return r && r.length === 2 && r[1] > r[0] ? r : null;
  }
  // The twist picks the frame, so the wall turns round the shaft as in the clip; pulling back (lower s) brings it closer.
  // shortcut: the clip holds one sweep, so past 90 degrees either way it plays back; a full-turn clip would lift that.
  function retroIdx(r, tq) { return r[0] + (r[1] - r[0]) * (0.5 + Math.asin(Math.sin(tq)) / Math.PI); }
  var NOLIFE = { bx: 0, by: 0, pul: 0, pa: 0, ring: 2, ringA: 0 };
  /* The living wall: one moving picture between frames sp.i and sp.j. The scope glides to a stop: the depth shown
     trails the model's by about 0.15 s. */
  // The nearest colon polyp in view, for the living wall to raise out of itself. st.wallId: the one drawn there.
  var PARIS = { Is: 1, Ip: 2, Isp: 3, IIa: 4, IIb: 5, IIc: 6 };
  function wallLesion(st) {
    var best = null;
    (st.findings || []).forEach(function (f) {
      var z = f.at - st.s;
      if (f.kind !== "polyp" || !PARIS[f.cls] || z < 0.3 || z > 9 || (best && best.at < f.at)) return;
      if (f.hidden && !st.force && !M.findingVisible(st, f)) return;
      best = f;
    });
    var p = best && M.project(st, best.at, best.clock, 0.96); if (!p || !p.onScreen) return null;
    var c = M.ringCentre(st, p.z), hid = M.obscured(st, best.at);
    return { id: best.id, x: p.x, y: p.y, r: M.findingRadius(st, best, p), ox: p.x - c.x, oy: p.y - c.y, kind: PARIS[best.cls], seed: best.at % 7,
      lit: Math.max(0.3, Math.min(1, 1.15 / (1 + Math.pow(p.z / 4.5, 2)))) * (1 - 0.6 * hid) };
  }
  /* The 3D view's own polyp drawn over the frame: the same model in both views. gl3: the running 3D view, or null. */
  var gl3 = null, tones = {};
  function models(v) { gl3 = v && v.overlay ? v : null; }
  // Mean colour of a frame round a point (fx, fy, 0 to 1), from an 8 x 8 copy made once per picture.
  function toneAt(im, fx, fy) {
    var t = tones[im.src];
    if (!t) {
      try { var c = G.document.createElement("canvas"); c.width = c.height = 8; var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0, 8, 8); t = x.getImageData(0, 0, 8, 8).data; } catch (e) { t = []; }
      tones[im.src] = t;
    }
    if (!t.length) return null;
    var X = Math.max(0, Math.min(6.999, fx * 8 - 0.5)), Y = Math.max(0, Math.min(6.999, fy * 8 - 0.5)), i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, o = [0, 0, 0];
    for (var k = 0; k < 3; k++) { var q = function (a, b) { return t[((j + b) * 8 + i + a) * 4 + k] / 255; }; o[k] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v; }
    return o;
  }
  function drawLive(ctx, st, cx, cy, R) {
    st.wallId = null;
    var LV = G.ENDOLAB_LIVE; if (!LV || !LV.ready()) return false;
    var t = clock() / 1000, dt = Math.max(0, Math.min(0.1, t - (st.vidT || t))), prev = st.vidS;
    if (prev == null || Math.abs(prev - st.s) > 4) prev = st.s;
    var v = Object.create(st); v.s = prev + (st.s - prev) * (1 - Math.exp(-dt / 0.15));
    var rt = M.ROUTES[st.routeId], rc = CFG[st.routeId];
    if (!covers(data, rt.segments, v.s, rc.rev, rc.alias)) v.s = st.s;
    st.vidS = v.s; st.vidT = t;
    var sp = frameStep(data, v, cx, cy, R), A = data.frames[sp.i], B = data.frames[sp.j], fl = data.flow;
    keep(sp.i, v);
    var a = img(sp.i), b = sp.j > sp.i ? img(sp.j) : null;
    if (!a && !b) return false;
    if ((a && A.up) || (b && B.up)) st.medium = "AI simulation";
    last = { im: a || b, fr: a ? A : B };
    if (!a) { a = b; A = B; b = null; }
    var mid = function (fr) { return fr.lumen && fr.cx != null ? [fr.cx, fr.cy] : [0.5, 0.5]; }, q = LV.still(), seg = M.segAt(rt, v.s);
    var lf = q ? NOLIFE : LV.life(st.routeId, seg.id, v.s, t);
    if (!A.lumen && !B.lumen) lf.ringA = 0;   // no lumen in view: a squeeze would draw a circle on a bare wall
    var fw = b && fl ? fl.f[sp.i] : null, f = sp.f;
    // At a cut the picture being left behind is the one that grows; in the colon that is the later frame in the list.
    if (b && !fw && rc.rev) { var sw = a; a = b; b = sw; sw = A; A = B; B = sw; f = 1 - f; }
    var le = wallLesion(st), own = null, over = le && gl3 && le.kind;
    if (over) for (var n = 0; n < st.findings.length; n++) if (st.findings[n].id === le.id) own = st.findings[n];
    var ok = LV.draw(ctx, { lesion: le, flat: !!own, a: a, b: b, flow: fw, n: fl ? fl.n : 0, f: f, cA: mid(A), cB: mid(B), L: [(sp.px - cx) / R, (sp.py - cy) / R],
      S: A.up ? sp.Sd / R : 2.35, tq: M.twist(st), zoom: 0.16, life: lf, air: st.air, t: q ? 0 : t }, cx, cy, R);
    if (ok && own) {
      // Where the polyp lies on the picture: from the lumen outwards, turned back into the frame.
      var S = A.up ? sp.Sd / R : 2.35, tq = M.twist(st), ex = (le.x - (sp.px - cx) / R) / S, ey = (le.y - (sp.py - cy) / R) / S, cA = mid(A);
      var rgb = toneAt(a, cA[0] + ex * Math.cos(tq) + ey * Math.sin(tq), cA[1] - ex * Math.sin(tq) + ey * Math.cos(tq)) || [0.55, 0.3, 0.24], m = Math.sqrt(le.ox * le.ox + le.oy * le.oy), brk = 0.35 + 0.65 * Math.min(1, m), dark = 1 - 0.6 * M.obscured(st, own.at);
      var done = false; try { done = gl3.overlay(ctx, st, own, [rgb[0] * dark, rgb[1] * dark, rgb[2] * dark], [-lf.bx * brk, -lf.by * brk]); } catch (e) { gl3 = null; }
      if (!done) LV.draw(ctx, { lesion: le, a: a, b: b, flow: fw, n: fl ? fl.n : 0, f: f, cA: mid(A), cB: mid(B), L: [(sp.px - cx) / R, (sp.py - cy) / R], S: S, tq: tq, zoom: 0.16, life: lf, air: st.air, t: q ? 0 : t }, cx, cy, R);
    }
    if (ok && le) st.wallId = le.id;
    return ok;
  }
  function drawRetroReal(ctx, st, cx, cy, R) {
    var r = retroRange(st); if (!r) return false;
    pick(st.routeId);
    var u = retroIdx(r, M.twist(st)), i = Math.floor(u), j = Math.min(i + 1, r[1]), f = Math.max(0, Math.min(1, (u - i - 0.35) / 0.3));   // a short dissolve mid-step, so a resting view is one sharp frame
    keep(i);
    var a = img(i), b = j > i ? img(j) : null;
    if (!a && !b) return false;
    var S = R * (2.6 - 0.45 * Math.max(0, Math.min(1, (st.s - 42) / 18)));
    var LV = G.ENDOLAB_LIVE, fl = data.flow;
    if (LV && LV.ready() && a) {
      // In retroflexion there is no lumen to steer to: the tip and the hand move the whole picture a little.
      var h = st.hand || { x: 0, y: 0 };
      if (LV.draw(ctx, { a: a, b: b, flow: fl && b ? fl.f[i] : null, n: fl ? fl.n : 0, f: u - i, cA: [0.5, 0.5], cB: [0.5, 0.5], L: [-0.25 * st.tipX - h.x, -0.25 * st.tipY - h.y], S: S / R, tq: 0,
        zoom: 0, life: LV.still() ? NOLIFE : LV.life(st.routeId, "body", st.s, clock() / 1000), air: st.air, t: LV.still() ? 0 : clock() / 1000, lumen: false }, cx, cy, R)) return true;
    }
    ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    if (a) drawFrame(ctx, a, null, cx, cy, 0, S, cx, cy, R);
    if (b && f > 0) { ctx.globalAlpha = a ? f : 1; drawFrame(ctx, b, null, cx, cy, 0, S, cx, cy, R); ctx.globalAlpha = 1; }
    return true;
  }

  // One frame: its lumen centre (fx, fy of the image) goes to screen point (px, py), turned by tq, size S.
  function clampPos(fr, px, py, tq, S, cx, cy, R) {
    var fx = fr && fr.lumen && fr.cx != null ? fr.cx : 0.5, fy = fr && fr.lumen && fr.cy != null ? fr.cy : 0.5;
    // Where the image centre lands; pull it back so the square always covers the view.
    var ox = (0.5 - fx) * S, oy = (0.5 - fy) * S, c = Math.cos(tq), s = Math.sin(tq);
    var icx = px + ox * c - oy * s, icy = py + ox * s + oy * c, dx = icx - cx, dy = icy - cy, d = Math.sqrt(dx * dx + dy * dy), lim = S / 2 - R * 1.05;
    if (d > lim && d > 0) { var k = Math.max(0, lim) / d; px -= dx * (1 - k); py -= dy * (1 - k); }
    return { x: px, y: py, fx: fx, fy: fy, c: c, s: s };
  }
  function drawFrame(ctx, im, fr, px, py, tq, S, cx, cy, R, at) {
    var q = clampPos(fr, px, py, tq, S, cx, cy, R);
    if (at) { q.x = at.x; q.y = at.y; }
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(tq); ctx.drawImage(im, -q.fx * S, -q.fy * S, S, S); ctx.restore();
  }

  // Frame index, cross-fade state, lumen screen position and target rotation for state st.
  function frameStep(d, st, cx, cy, R) {
    var rc = CFG[st.routeId], segs = M.ROUTES[st.routeId].segments, u = idxAt(d, segs, st.s, rc.rev, rc.alias);
    var q = stepAt(d, u), i = q.i, j = q.j, f = q.f;
    var c = M.ringCentre(st, 6), px = cx + c.x * R * 0.8, py = cy + c.y * R * 0.8, fr = d.frames[i];
    // Throat frames ("up"): a case starts (frame 8) with the larynx in the middle and the opening low in the view, room to
    // look into each pyriform fossa; steering down or going on brings the opening to the middle.
    var k = fr && fr.up ? fr.t + f : 0, S0 = R * (fr && fr.up ? 2.45 + 0.5 * Math.min(1, k / 8) : 2.2);
    if (fr && fr.up) py += 0.6 * c.y * R * Math.max(0, Math.min(1, (11 - k) / 3));
    // Turn the frame so its own lumen lies where the model's lumen is: the coach and the picture then agree on which
    // way to steer. The throat only turns with the twist, so the larynx stays the right way up. With no lumen in the frame, or the model's lumen centred, it turns with the twist alone.
    var tq = M.twist(st), lm = Math.sqrt(c.x * c.x + c.y * c.y);
    if (fr && fr.lumen && fr.cx != null && !fr.up) {
      var fdx = fr.cx - 0.5, fdy = fr.cy - 0.5, fm = Math.sqrt(fdx * fdx + fdy * fdy);
      if (fm > 0.06 && lm > 0.08) tq = Math.atan2(c.y, c.x) - Math.atan2(fdy, fdx);
    }
    var p = rc.rev ? 1 - f : f, di = rc.rev ? i : j, si = rc.rev ? j : i;
    if (fr && fr.up) return { i: i, j: j, f: f, p: p, rev: rc.rev, px: px, py: py, tq: tq, di: di, si: si, fd: d.frames[di], fs: d.frames[si], Sd: S0 * 1.04, Ss: S0 * 1.04 };   // these frames carry their own zoom
    return { i: i, j: j, f: f, p: p, rev: rc.rev, px: px, py: py, tq: tq, di: di, si: si, fd: d.frames[di], fs: d.frames[si], Sd: S0 * (0.98 + 0.12 * p), Ss: S0 * (1.1 + 0.12 * p) };
  }

  // Screen positions [{id, x, y}] of any annotated landmarks ("ao", "icv") on the frame now shown.
  function landmarks(st, cx, cy, R) {
    if (!active(st) || lesionFor(st)) return [];
    var d = D[st.routeId]; if (!d) return [];
    if (cx == null) { cx = 0; cy = 0; R = 1; }
    var sp = frameStep(d, st, cx, cy, R);
    var tq = st.vidRot != null ? st.vidRot : sp.tq;
    var showDeep = sp.p >= 0.5, fr = showDeep ? sp.fd : sp.fs, S = showDeep ? sp.Sd : sp.Ss;
    if (!fr) return [];
    var q = clampPos(fr, sp.px, sp.py, tq, S, cx, cy, R), out = [], ids = ["ao", "icv"];
    for (var k = 0; k < ids.length; k++) {
      var id = ids[k], pt = fr[id];
      if (!pt || pt.length < 2) continue;
      var lx = (pt[0] - q.fx) * S, ly = (pt[1] - q.fy) * S;
      out.push({ id: id, x: q.x + lx * q.c - ly * q.s, y: q.y + lx * q.s + ly * q.c });
    }
    return out;
  }

  // The base layer for ENDOLAB_RENDER.draw: returns true when a real frame was painted.
  function base(st) {
    return function (ctx, cx, cy, R) {
      if (!active(st)) return false;
      if (st.retro) {
        var ok = drawRetroReal(ctx, st, cx, cy, R);
        if (ok) st.medium = "Video + simulation";
        return ok;
      }
      var lf = lesionFor(st);
      if (lf && drawLesion(ctx, st, lf, cx, cy, R)) {
        st.medium = clipOf(lf).ai ? "AI simulation" : "Clinical clip";
        return true;
      }
      if (!D[st.routeId] || (st.routeId === "ogd" && !covers(D.ogd, M.ROUTES.ogd.segments, st.s, false, CFG.ogd.alias))) return false;
      pick(st.routeId);
      st.medium = "Video + simulation";
      if (drawLive(ctx, st, cx, cy, R)) return true;
      var sp = frameStep(data, st, cx, cy, R);
      keep(sp.i, st);
      var a = img(sp.i), b = sp.j > sp.i ? img(sp.j) : null;
      if (!a && !b) {   // not loaded yet: hold the last picture, never flash the drawn wall
        if (!last) return false;
        ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
        st.medium = "Frame pending";
        drawFrame(ctx, last.im, last.fr, sp.px, sp.py, sp.tq, sp.Sd, cx, cy, R); return true;
      }
      if ((a && data.frames[sp.i].up) || (b && data.frames[sp.j].up)) st.medium = "AI simulation";
      last = { im: a || b, fr: data.frames[a ? sp.i : sp.j] };
      var deep = sp.rev ? a : b, shal = sp.rev ? b : a;
      // Ease towards the new angle (shortest way round) so a frame change never spins the picture.
      var prev = st.vidRot == null ? sp.tq : st.vidRot, dq = Math.atan2(Math.sin(sp.tq - prev), Math.cos(sp.tq - prev));
      var tq = st.vidRot = prev + dq * 0.18;
      ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      // p runs 0 to 1 as the scope goes in from the shallower frame to the deeper one; the deeper frame grows to full
      // size as it is reached, the shallower one keeps growing as it is left behind and dissolves away.
      var w = Math.max(0, Math.min(1, (sp.p - 0.35) / 0.3)); w = w * w * (3 - 2 * w);   // a short dissolve mid-step
      // Throat: both frames of a dissolve put the opening on the same point, or it would show double.
      var at = null;
      if (sp.fd && sp.fd.up && sp.fs && sp.fs.up) {
        var qs = clampPos(sp.fs, sp.px, sp.py, tq, sp.Ss, cx, cy, R), qd = clampPos(sp.fd, sp.px, sp.py, tq, sp.Sd, cx, cy, R);
        at = { x: qs.x + (qd.x - qs.x) * w, y: qs.y + (qd.y - qs.y) * w };
      }
      if (shal) drawFrame(ctx, shal, sp.fs, sp.px, sp.py, tq, sp.Ss, cx, cy, R, at);
      if (deep) { ctx.globalAlpha = shal ? w : 1; drawFrame(ctx, deep, sp.fd, sp.px, sp.py, tq, sp.Sd, cx, cy, R, at); ctx.globalAlpha = 1; }
      return true;
    };
  }

  var API = { models: models, toneAt: toneAt, on: on, show: function (v) { hidden = !v; }, load: load, active: active, base: base, landmarks: landmarks, idxAt: idxAt, retroIdx: retroIdx, lesionFor: lesionFor, lesionPoint: lesionPoint,
    use: function (d, route) { if (route === "lx") LX = d; else if (/-flow$/.test(route || "")) useFlow(D[route.slice(0, -5)], d); else D[route || "colon"] = d; } };
  G.ENDOLAB_VIDEO = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
