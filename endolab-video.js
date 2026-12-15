/* Endoscopy Lab real-video colon. ES5.
   The colonoscopy view is drawn from frames of one real colonoscopy (REAL-Colon 001-011, CC BY 4.0; list and lumen
   centres in assets/endolab/rc.json). Insertion depth picks the frame through each segment's frame range; the frame is
   moved so its own lumen sits where the model's lumen is, turned with the twist and grown as the scope goes in, and
   cross-faded into the next. Landmarks, polyps, taps and scoring stay with the model and the 2D renderer.
   Flag: localStorage smd_endolab_video = "0" turns it off (the 3D or 2D drawn wall comes back). */
(function (G) {
  "use strict";
  var M = G.ENDOLAB_MODEL;
  // Per route: frame list file, image prefix, frame order (rev: frames[0] is the deepest point), and the model
  // segment ids under another name in the frame list. OGD frames run from the top of the oesophagus down.
  var CFG = {
    colon: { json: "rc.json", pre: "rc-", rev: true, alias: {} },
    ogd: { json: "og.json", pre: "og-", rev: false, alias: { goj: "zline", body: "stomach" } }
  };
  var D = {}, loading = {}, cache = {}, ver = "", data = null, cur = "";

  function on() { try { return G.localStorage.getItem("smd_endolab_video") !== "0"; } catch (e) { return true; } }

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
  // The depth range the frames cover: outside it (OGD pharynx, antrum, duodenum) the drawn view is used.
  function covers(d, segs, s, rev, alias) { var k = knotsOf(d, segs, rev, alias); return s >= k[0][0] && s <= k[k.length - 1][0]; }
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
    if (!c || D[route] || loading[route] || typeof G.fetch !== "function") return;
    loading[route] = true; ver = v || "";
    G.fetch("/assets/endolab/" + c.json + "?v=" + ver).then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.frames && d.frames.length > 1) D[route] = d; }, function () {})
      .then(function () { loading[route] = false; });
  }
  // Point data, the image cache and the prefix at the route being drawn.
  function pick(route) { if (cur !== route) { cache = {}; cur = route; } data = D[route] || null; return data; }
  function img(i) {
    if (!data || i < 0 || i >= data.frames.length) return null;
    var im = cache[i];
    if (!im) { im = cache[i] = new G.Image(); im.decoding = "async"; im.src = "/assets/endolab/" + CFG[cur].pre + ("00" + i).slice(-3) + ".jpg?v=" + ver; }
    return im.complete && im.naturalWidth ? im : null;
  }
  // Keep about 20 frames around the scope decoded; drop the rest so memory stays small on old phones.
  function keep(i) {
    for (var k = i - 6; k <= i + 12; k++) img(k);
    for (var key in cache) if (cache.hasOwnProperty(key) && Math.abs(key - i) > 24) delete cache[key];
  }

  // OGD: real frames when every finding has a real decal patch (esoph); lesions with no patch (ulcer) stay drawn.
  function hasDrawnOnly(st) {
    if (!st.findings || !st.findings.length) return false;
    for (var i = 0; i < st.findings.length; i++) if (st.findings[i].kind !== "esoph") return true;
    return false;
  }
  function active(st) {
    var c = CFG[st.routeId], d = D[st.routeId];
    if (!on() || !c || !d || st.retro) return false;
    if (st.routeId === "ogd" && hasDrawnOnly(st)) return false;
    return c.rev || covers(d, M.ROUTES[st.routeId].segments, st.s, c.rev, c.alias);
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
  function drawFrame(ctx, im, fr, px, py, tq, S, cx, cy, R) {
    var q = clampPos(fr, px, py, tq, S, cx, cy, R);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(tq); ctx.drawImage(im, -q.fx * S, -q.fy * S, S, S); ctx.restore();
  }

  // Frame index, cross-fade state, lumen screen position and target rotation for state st.
  function frameStep(d, st, cx, cy, R) {
    var rc = CFG[st.routeId], segs = M.ROUTES[st.routeId].segments, u = idxAt(d, segs, st.s, rc.rev, rc.alias), n = d.frames.length;
    // Step only between clear frames (no stool, jet, blur or red-out); the rest of the video is passed over.
    var i = Math.floor(u), j = Math.min(i + 1, n - 1);
    while (i > 0 && d.frames[i].clear === false) i--;
    while (j < n - 1 && d.frames[j].clear === false) j++;
    var f = j > i ? Math.max(0, Math.min(1, (u - i) / (j - i))) : 0;
    var c = M.ringCentre(st, 6), px = cx + c.x * R * 0.8, py = cy + c.y * R * 0.8, S0 = R * 2.2;
    // Turn the frame so its own lumen lies where the model's lumen is: the coach and the picture then agree on which
    // way to steer. With no lumen in the frame, or the model's lumen centred, it turns with the twist alone.
    var fr = d.frames[i], tq = M.twist(st), lm = Math.sqrt(c.x * c.x + c.y * c.y);
    if (fr && fr.lumen && fr.cx != null) {
      var fdx = fr.cx - 0.5, fdy = fr.cy - 0.5, fm = Math.sqrt(fdx * fdx + fdy * fdy);
      if (fm > 0.06 && lm > 0.08) tq = Math.atan2(c.y, c.x) - Math.atan2(fdy, fdx);
    }
    var p = rc.rev ? 1 - f : f, di = rc.rev ? i : j, si = rc.rev ? j : i;
    return { i: i, j: j, p: p, rev: rc.rev, px: px, py: py, tq: tq, di: di, si: si, fd: d.frames[di], fs: d.frames[si], Sd: S0 * (0.98 + 0.12 * p), Ss: S0 * (1.1 + 0.12 * p) };
  }

  // Screen positions [{id, x, y}] of any annotated landmarks ("ao", "icv") on the frame now shown.
  function landmarks(st, cx, cy, R) {
    if (!active(st)) return [];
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
      pick(st.routeId);
      var sp = frameStep(data, st, cx, cy, R);
      keep(sp.i);
      var a = img(sp.i), b = sp.j > sp.i ? img(sp.j) : null;
      if (!a && !b) return false;
      var deep = sp.rev ? a : b, shal = sp.rev ? b : a;
      // Ease towards the new angle (shortest way round) so a frame change never spins the picture.
      var prev = st.vidRot == null ? sp.tq : st.vidRot, dq = Math.atan2(Math.sin(sp.tq - prev), Math.cos(sp.tq - prev));
      var tq = st.vidRot = prev + dq * 0.18;
      ctx.fillStyle = "#1a0806"; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      // p runs 0 to 1 as the scope goes in from the shallower frame to the deeper one; the deeper frame grows to full
      // size as it is reached, the shallower one keeps growing as it is left behind and dissolves away.
      var w = Math.max(0, Math.min(1, (sp.p - 0.35) / 0.3)); w = w * w * (3 - 2 * w);   // a short dissolve mid-step
      if (shal) drawFrame(ctx, shal, sp.fs, sp.px, sp.py, tq, sp.Ss, cx, cy, R);
      if (deep) { ctx.globalAlpha = shal ? w : 1; drawFrame(ctx, deep, sp.fd, sp.px, sp.py, tq, sp.Sd, cx, cy, R); ctx.globalAlpha = 1; }
      return true;
    };
  }

  var API = { on: on, load: load, active: active, base: base, landmarks: landmarks, idxAt: idxAt, use: function (d, route) { D[route || "colon"] = d; } };
  G.ENDOLAB_VIDEO = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
