/* StewardMD onboarding flow (onboard-flow.js). window.SMD_FLOW. ES5, no dependencies.
   Owner, 2026-12-05 (second pass): "Get back StewardMD loading intro back", "what the hell is that mixing", "It should
   disappear from screen like half of the world disappears in Avengers Endgame".
   So: no dot splash (the classic StewardMD splash and the intro logo are back), and no dots mixing into the next
   screen. A screen that leaves turns to dust: it crumbles left to right in small pieces, each piece blows away up
   and to the right and fades out. The next screen is already there underneath and is revealed as the dust goes.

     releaseEl(el)  the leaving screen dissolves into dust (a ghost copy crumbles while the caller removes the real one)
     release(pts)   points (the story's particles) blow away as dust, left to right
     land(el)       kept for callers; nothing gathers any more (no-op)
     take(n)        kept for callers; nothing is carried into the story any more (returns [])
   Off with localStorage smd_ob_flow = "0", and under reduced motion (every screen then simply appears, as before).
   Signed-in users never see any of this. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================= pure ================= */
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  // n points spread over rects ({x,y,w,h}), in proportion to each rect's area (thin rects get a floor so a
  // one-line label still shows).
  function samplePts(rects, n, seed) {
    var r = rng(seed || 7), out = [], tot = 0, wts = [], i;
    for (i = 0; i < rects.length; i++) { var a = Math.max(rects[i].w * rects[i].h, rects[i].w * 10); wts.push(a); tot += a; }
    if (!tot || n <= 0) return out;
    for (i = 0; i < rects.length; i++) {
      var k = Math.round(n * wts[i] / tot), R = rects[i];
      for (var j = 0; j < k; j++) out.push([R.x + r() * R.w, R.y + r() * R.h]);
    }
    return out;
  }
  // The alpha mask of an image as points in a box (cx, cy, size), every `step` pixels.
  function maskPts(data, w, h, cx, cy, size, step) {
    var out = [], sc = size / Math.max(w, h), ox = cx - w * sc / 2, oy = cy - h * sc / 2;
    for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) if (data[(y * w + x) * 4 + 3] > 120) out.push([ox + x * sc, oy + y * sc]);
    return out;
  }
  // When a dust cell lets go, as a fraction of the dissolve: mostly left to right, with a random spread so the screen
  // crumbles in pieces rather than wiping like a curtain.
  function dieAt(col, cols, r) { return 0.6 * (cols > 1 ? col / (cols - 1) : 0) + 0.4 * r; }
  var PURE = { rng: rng, samplePts: samplePts, maskPts: maskPts, dieAt: dieAt };
  if (NODE) { module.exports = PURE; return; }

  var D = G.document;
  var DUR = 1150;      // how long a screen takes to crumble
  function reduced() { try { return !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
  function on() {
    try { if (G.localStorage.getItem("smd_ob_flow") === "0") return false; } catch (e) {}
    return !reduced() && !!(D && D.createElement("canvas").getContext);
  }
  function darkPhone() {
    var b = D.body; if (b && (b.classList.contains("dark") || b.classList.contains("v3-dark"))) return true;
    if (b && b.className) return false;
    try { return !!(G.matchMedia && G.matchMedia("(prefers-color-scheme: dark)").matches); } catch (e) { return false; }
  }
  function solid(c) { return c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c); }
  function colorOf(el) {
    try { var c = G.getComputedStyle(el).color; if (solid(c)) return c; } catch (e) {}
    return darkPhone() ? "#f2f2f0" : "#141414";
  }
  function bgOf(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      try { var c = G.getComputedStyle(n).backgroundColor; if (solid(c)) return c; } catch (e) {}
    }
    return null;
  }

  /* ---------- the veil: one canvas over everything, the dust in flight ---------- */
  var V = null;
  function veil() {
    if (V) return V;
    var cv = D.createElement("canvas"); cv.id = "smdFlowVeil"; cv.setAttribute("aria-hidden", "true"); cv.setAttribute("data-no-motion", "");   // page-motion.js must not ghost or grow into it
    cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483600;pointer-events:none";
    D.body.appendChild(cv);
    V = { cv: cv, ctx: cv.getContext("2d"), P: [], raf: 0, W: 0, H: 0 };
    sizeVeil(); G.addEventListener("resize", sizeVeil);
    return V;
  }
  function sizeVeil() {
    if (!V) return;
    var dpr = Math.min(2, G.devicePixelRatio || 1); V.W = G.innerWidth; V.H = G.innerHeight;
    V.cv.width = Math.round(V.W * dpr); V.cv.height = Math.round(V.H * dpr); V.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function kill() {
    if (!V) return;
    G.cancelAnimationFrame(V.raf); G.removeEventListener("resize", sizeVeil);
    if (V.cv.parentNode) V.cv.parentNode.removeChild(V.cv);
    V = null;
  }
  function loop() {
    if (V.raf) return;
    var last = 0;
    function tick(t) {
      if (!V) return;
      var dt = last ? Math.min(2.5, (t - last) / 16.67) : 1; last = t;
      var ctx = V.ctx, P = V.P, now = G.performance.now(), live = 0;
      ctx.clearRect(0, 0, V.W, V.H);
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; if (p.dead) continue;
        if (now < p.at) { live++; continue; }          // not yet: the piece is still part of the screen
        var age = now - p.at;
        // Dust: carried up and to the right on a wind that grows, with a little swirl; it thins out as it goes.
        var gust = Math.min(1, age / 500);
        p.vx += (0.05 + 0.05 * gust) * dt + Math.sin(p.j + age / 260) * 0.03 * dt;
        p.vy += (-0.035 - 0.03 * gust) * dt + Math.cos(p.j + age / 310) * 0.025 * dt;
        p.vx *= Math.pow(0.985, dt); p.vy *= Math.pow(0.985, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        var f = age / p.life;
        if (f >= 1) { p.dead = true; continue; }
        live++;
        ctx.globalAlpha = p.a0 * (1 - f) * (1 - f * 0.3); ctx.fillStyle = p.c;
        var sz = p.s * (1 - f * 0.55);
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;
      if (!live) { kill(); return; }
      V.raf = G.requestAnimationFrame(tick);
    }
    V.raf = G.requestAnimationFrame(tick);
  }
  function budget() { return Math.min(G.innerWidth, G.innerHeight) < 360 ? 1400 : Math.min(G.innerWidth, G.innerHeight) >= 700 ? 3200 : 2200; }
  function grain(p, x, y, c, at, r, big) {
    p.push({ x: x, y: y, vx: 0.2 + r() * 0.9, vy: -0.15 - r() * 0.7, at: at, life: 900 + r() * 700, c: c, a0: 0.55 + r() * 0.45, s: (big ? 1.6 : 1.1) + r() * (big ? 1.6 : 1.2), j: r() * 6.28 });
  }

  // Visible boxes of a screen with their ink colour: headings, text, buttons and pictures.
  var SEL = "h1,h2,h3,h4,p,li,button,a,img,svg,input,label,.ob2-chip,.ob2-card,.k-card,.ip-appname,.ip-tagline-sub,.ip-quote,.ip-stat-num,.ip-stat-label";
  function inkRects(el) {
    var out = [], W = G.innerWidth, H = G.innerHeight;
    if (!el || !el.querySelectorAll) return out;
    var list = el.querySelectorAll(SEL);
    for (var i = 0; i < list.length && out.length < 140; i++) {
      var n = list[i], b = n.getBoundingClientRect();
      if (b.width < 4 || b.height < 4 || b.bottom < 0 || b.top > H || b.right < 0 || b.left > W) continue;
      if (n.closest && n.closest("[hidden],.ip-hidden")) continue;
      var c = colorOf(n), bg = /^(BUTTON|A)$/.test(n.tagName) || /chip|card/.test(n.className || "") ? bgOf(n) : null;
      out.push({ x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(W, b.right) - Math.max(0, b.left), h: Math.min(H, b.bottom) - Math.max(0, b.top), c: c, bg: bg });
    }
    return out;
  }

  /* ---------- the ghost: a still copy of the leaving screen that crumbles ---------- */
  // The copy sits where the screen was, wrapped in bare copies of its ancestors so the screen's own CSS still applies.
  // Its animations are frozen at their current values (a copy would otherwise replay its entrance).
  function freeze(src, dst) {
    var a = [src], b = [dst];
    if (src.querySelectorAll) { a = a.concat([].slice.call(src.querySelectorAll("*"), 0, 900)); b = b.concat([].slice.call(dst.querySelectorAll("*"), 0, 900)); }
    for (var i = 0; i < a.length && i < b.length; i++) {
      try {
        var cs = G.getComputedStyle(a[i]);
        b[i].style.setProperty("animation", "none", "important"); b[i].style.setProperty("transition", "none", "important");
        b[i].style.setProperty("opacity", cs.opacity, "important");
        if (cs.transform && cs.transform !== "none") b[i].style.setProperty("transform", cs.transform, "important");
        if (a[i].tagName === "CANVAS" && a[i].width && a[i].height) { try { b[i].getContext("2d").drawImage(a[i], 0, 0); } catch (e) {} }
      } catch (e) {}
    }
  }
  function ghostOf(el) {
    var copy = el.cloneNode(true); freeze(el, copy);
    var top = copy;
    for (var n = el.parentElement; n && n !== D.body && n !== D.documentElement; n = n.parentElement) {
      var w = n.cloneNode(false); freeze(n, w); w.appendChild(top); top = w;
    }
    var g = D.createElement("div"); g.className = "smd-dust-ghost"; g.setAttribute("aria-hidden", "true"); g.setAttribute("data-no-motion", ""); g.setAttribute("inert", "");
    g.appendChild(top);
    return g;
  }
  // The ghost's mask: a coarse grid of cells, each cell let go at its own moment (dieAt). Drawn on a small canvas
  // and set as the mask image a few times a second, so the screen crumbles in pieces.
  function crumble(g, cells, t0) {
    var cols = cells.cols, rows = cells.rows, mc = D.createElement("canvas"); mc.width = cols; mc.height = rows;
    var mx = mc.getContext("2d"), lastN = -1;
    function paint() {
      if (!g.parentNode) return;
      var f = (G.performance.now() - t0) / DUR, n = 0;
      mx.clearRect(0, 0, cols, rows); mx.fillStyle = "#000";
      for (var i = 0; i < cells.die.length; i++) if (cells.die[i] > f) { mx.fillRect(i % cols, (i / cols) | 0, 1, 1); n++; }
      if (n !== lastN) {
        lastN = n;
        var u = "url(" + mc.toDataURL() + ")";
        g.style.webkitMaskImage = u; g.style.maskImage = u;
      }
      if (f >= 1 || !n) { if (g.parentNode) g.parentNode.removeChild(g); return; }
      G.setTimeout(paint, 40);
    }
    paint();
  }

  /* ---------- API ---------- */
  // Points (the story's particles: [x, y, colour]) blow away as dust, left to right.
  function release(pts, color, o) {
    if (!on() || !pts || !pts.length || !D.body) return;
    var v = veil(), r = rng(pts.length + 3), now = G.performance.now(), c = color || (darkPhone() ? "#f2f2f0" : "#141414"), W = G.innerWidth || 1;
    var step = Math.max(1, Math.ceil(pts.length / budget()));
    for (var i = 0; i < pts.length; i += step) {
      var x = pts[i][0], y = pts[i][1];
      grain(v.P, x, y, pts[i][2] || c, now + DUR * dieAt(Math.max(0, Math.min(1, x / W)) * 100, 101, r()), r, true);
    }
    loop();
  }
  // The leaving screen turns to dust. The caller may hide or remove the real element straight away.
  function releaseEl(el) {
    if (!on() || !el || !D.body || !el.getBoundingClientRect) return false;
    var W = G.innerWidth, H = G.innerHeight;
    if (!W || !H) return false;
    var cell = Math.max(10, Math.round(Math.min(W, H) / 40)), cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    var r = rng(cols * 31 + rows), die = new Array(cols * rows), i;
    for (i = 0; i < die.length; i++) die[i] = dieAt(i % cols, cols, r());
    var g;
    try { g = ghostOf(el); D.body.appendChild(g); } catch (e) { g = null; }
    var now = G.performance.now(), v = veil(), rects = inkRects(el), bg = bgOf(el), n = budget();
    // Ink dust: every text, button and picture crumbles in its own colour.
    var pts = samplePts(rects, Math.round(n * (bg ? 0.75 : 1)), 11);
    for (i = 0; i < pts.length; i++) {
      var p = pts[i], k = Math.min(cols - 1, (p[0] / cell) | 0) + Math.min(rows - 1, (p[1] / cell) | 0) * cols, rc = null;
      for (var j = 0; j < rects.length; j++) { var R = rects[j]; if (p[0] >= R.x && p[0] <= R.x + R.w && p[1] >= R.y && p[1] <= R.y + R.h) { rc = R; if (R.c) break; } }
      var ink = rc ? (rc.bg && r() < 0.6 ? rc.bg : rc.c) : colorOf(el);
      grain(v.P, p[0], p[1], ink, now + DUR * die[k], r, true);
    }
    // Background dust: a full screen with its own backdrop crumbles too, thinner.
    if (bg) {
      var bn = Math.round(n * 0.25);
      for (i = 0; i < bn; i++) {
        var x = r() * W, y = r() * H, kk = Math.min(cols - 1, (x / cell) | 0) + Math.min(rows - 1, (y / cell) | 0) * cols;
        grain(v.P, x, y, bg, now + DUR * die[kk], r, false);
      }
    }
    if (g) crumble(g, { cols: cols, rows: rows, die: die }, now);
    loop();
    return true;
  }
  // Kept for the screens that call them: nothing gathers into the next screen and nothing is carried into the story.
  function land() { return false; }
  function take() { return []; }

  /* The stage: one plain backdrop in the story colour behind every onboarding screen, so nothing of the page
     underneath (the landing, Home) shows while one screen hands over to the next. Off fades it out. */
  function stage(show) {
    var st = D.getElementById("smdFlowStage");
    if (!show) { if (st) { st.classList.remove("on"); G.setTimeout(function () { if (st.parentNode && !st.classList.contains("on")) st.parentNode.removeChild(st); }, 420); } return; }
    if (!D.body) return;
    if (!st) { st = D.createElement("div"); st.id = "smdFlowStage"; st.setAttribute("aria-hidden", "true"); st.setAttribute("data-no-motion", ""); D.body.appendChild(st); void st.offsetWidth; }
    st.classList.toggle("light", !darkPhone());
    st.classList.add("on");
  }

  var CSS = "#introPoster.ip-out{pointer-events:none}" +
    "#smdFlowStage{position:fixed;inset:0;z-index:2147481900;background:#0a0a0a;opacity:0;transition:opacity .35s ease;pointer-events:none}" +
    "#smdFlowStage.light{background:#f6f5f2}#smdFlowStage.on{opacity:1;pointer-events:auto}" +
    ".smd-dust-ghost{position:fixed;inset:0;z-index:2147483500;pointer-events:none;overflow:hidden;" +
    "-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}" +
    ".smd-dust-ghost>*{pointer-events:none!important}";
  /* Teal onboarding (owner 2026-12-05: "If teal background and white not mixing use the same gradient for storyboard
     too"): every onboarding screen sits on the intro poster's teal gradient, light phone or dark, so the intro and the
     first questions read as one piece. Off with localStorage smd_ob_teal = "0" (the white / black screens come back). */
  var TEAL = "radial-gradient(420px 420px at 100% 0%,rgba(63,199,179,.26) 0%,rgba(63,199,179,0) 70%),radial-gradient(420px 420px at 0% 100%,rgba(240,192,96,.10) 0%,rgba(240,192,96,0) 70%),radial-gradient(120% 90% at 18% 8%,#1a4a42 0%,#0e2e2a 32%,#0d1b26 62%,#0a141c 100%)";
  function tealOn() { try { return G.localStorage.getItem("smd_ob_teal") !== "0"; } catch (e) { return true; } }
  if (D && D.documentElement && tealOn()) D.documentElement.classList.add("smd-ob-teal");
  var BG = "background:" + TEAL + " fixed!important;background-color:#0d1b26!important;";
  CSS += "html.smd-ob-teal #smdFlowStage,html.smd-ob-teal #smdFlowStage.light{" + BG + "}" +
    "html.smd-ob-teal body #ob2Root,html.smd-ob-teal body:not(.dark):not(.v3-dark) #ob2Root{--o-bg:transparent!important;--o-card:rgba(255,255,255,.07)!important;--o-card2:rgba(255,255,255,.11)!important;--o-ink:#f2f2f0!important;--o-mut:rgba(242,242,240,.7)!important;--o-line:rgba(255,255,255,.13)!important;--o-acc:#f2f2f0!important;--o-acc-soft:rgba(255,255,255,.12)!important;--o-on:#0d1b26!important;color-scheme:dark!important;color:#f2f2f0;" + BG + "}" +
    "html.smd-ob-teal #smdStory{" + BG + "color:#f5f3ee}" +
    // Owner 2026-12-05: a chosen option is white on the dark teal, never light green ("gives a vibe coded look",
    // "i dont want this type of light green selection or edges"): every accent here is white with dark ink.
    "html.smd-ob-teal #ob2Root [aria-pressed=true]{--o-acc:#f2f2f0;--o-acc-soft:rgba(255,255,255,.12);--o-on:#0d1b26}" +
    // The theme makes --o-bg / --k-bg transparent, so anything that used them as TEXT on a white fill (the main
    // button, the "You" tag) went blank: give those a real dark ink. Sheets get a solid panel so the screen
    // behind does not bleed through.
    "html.smd-ob-teal #ob2Root .ob2-btn,html.smd-ob-teal #smdCase .k-btn:not(.acc),html.smd-ob-teal #smdDemo .k-btn:not(.acc),html.smd-ob-teal #smdCase .k-opt .you,html.smd-ob-teal #smdDemo .k-opt .you{color:#0d1b26!important}" +
    "html.smd-ob-teal #ob2Root .ob2-sheet{background:rgba(4,14,18,.72)}" +
    "html.smd-ob-teal #ob2Root .ob2-sheet>div{background:#0f2b30!important;border-top-color:rgba(255,255,255,.14)!important;box-shadow:0 -12px 40px rgba(0,0,0,.4)}" +
    "html.smd-ob-teal #ob2Root .ob2-sheet input{background:#163a40!important}" +
    "html.smd-ob-teal #ob2Root .ob2-sheet .ob2-row span.v{color:#f2f2f0}" +
    "html.smd-ob-teal body #smdDemo,html.smd-ob-teal body:not(.dark):not(.v3-dark) #smdDemo,html.smd-ob-teal body #smdCase,html.smd-ob-teal body:not(.dark):not(.v3-dark) #smdCase{--k-bg:transparent!important;--k-s1:rgba(255,255,255,.07)!important;--k-s2:rgba(255,255,255,.11)!important;--k-line:rgba(255,255,255,.12)!important;--k-ink:#f2f2f0!important;--k-mut:rgba(242,242,240,.7)!important;--k-dim:rgba(242,242,240,.5)!important;--k-acc:#f2f2f0!important;--k-acc-ink:#0d1b26!important;color-scheme:dark!important;color:#f2f2f0;" + BG + "}";
  /* iPad (owner 2026-12-05: "All should fit iPad screens too, optimise for iPads too"): the onboarding is laid out for a
     phone column; on a tablet the same column and its text grow by about a third instead of floating small in the middle. */
  CSS += "@media (min-width:700px) and (min-height:700px){" +
    "#ob2Root>.ob2-top,#ob2Root>.ob2-body,#ob2Root>.ob2-foot,#ob2Root>[class*=sheet]{zoom:1.32}" +
    "#smdStory .ss-top,#smdStory .ss-text,#smdStory .ss-bot{zoom:1.38}#smdStory .ss-bot{width:min(100%,600px);margin:0 auto;box-sizing:border-box}" +
    "#smdDemo>*,#smdCase>*{zoom:1.3}" +
    "#smdOb2Pre{zoom:1.15}" +
    "html.smd-splash-v2 #introPoster .ip-phase{zoom:1.45}" +
    "}";
  /* The cover (owner 2026-12-05, video: "the transition with app home page in between"): on a later open the boot splash
     lifts before the onboarding script has started, and Home and the sign-in sheet showed for a moment. When this phone
     is going to see the pre-sign-in onboarding (nobody signed in, not done yet, not turned off), a teal cover goes up at
     once, under the boot splash and the intro poster but over everything else, and stays until the onboarding is on
     screen (onboard-v2.js calls SMD_FLOW.uncover) or, as a safety net, 25 s. */
  function preDue() {
    try {
      var ls = G.localStorage;
      var ss = null; try { ss = G.sessionStorage; } catch (e) {}
        if (ls.getItem("smd_ob2_pre_done") === "keep" || (ss && ss.getItem("smd_ob2_pre_done") === "1") || ls.getItem("smd_ob2") === "0" || /[?&]ob2=0/.test(G.location.search || "")) return false;
      var a = JSON.parse(ls.getItem("stewardmd_account") || "null");
      return !(a && a.type && a.type !== "guest");
    } catch (e) { return false; }
  }
  function uncover() {
    var c = D.getElementById("smdFlowCover"); if (!c) return;
    c.style.opacity = "0"; G.setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 400);
  }
  function cover() {
    if (!D || !D.body || D.getElementById("smdFlowCover") || !preDue()) return;
    var c = D.createElement("div"); c.id = "smdFlowCover"; c.setAttribute("aria-hidden", "true"); c.setAttribute("data-no-motion", "");
    D.body.appendChild(c);
    G.setTimeout(uncover, 25000);
  }
  CSS += "#smdFlowCover{position:fixed;inset:0;z-index:799;background:#0a0a0a;transition:opacity .35s ease;pointer-events:none}" +
    "html.smd-ob-teal #smdFlowCover{" + BG + "}" +
    "body:not(.dark):not(.v3-dark) #smdFlowCover{background:#f6f5f2}html.smd-ob-teal body #smdFlowCover{" + BG + "}";
  if (D && D.head && !D.getElementById("smdFlowCss")) { var st = D.createElement("style"); st.id = "smdFlowCss"; st.textContent = CSS; D.head.appendChild(st); }

  if (D && D.body) cover(); else if (D) D.addEventListener("DOMContentLoaded", cover);
  G.SMD_FLOW = { uncover: uncover, on: on, stage: stage, release: release, releaseEl: releaseEl, land: land, take: take, _pure: PURE, _veil: function () { return V; } };
})(typeof window !== "undefined" ? window : this);
