/* StewardMD onboarding flow (onboard-flow.js). window.SMD_FLOW. ES5, no dependencies.
   Owner, 2026-12-05: "Doesnt feel like opening app to end of onboarding everything transitioning well. Its like just
   cutoff from intro to storyboard." Chosen: dots morph between screens; one splash only, in the black story style
   with the logo made of dots; the antibiotic resistance intro kept as it is.

   One full-screen canvas above everything (pointer-events none) carries dots across a handover:
     releaseEl(el)  the screen that is leaving turns into dots where its text and buttons were; they drift
     land(el)       the dots in flight fly into the next screen's layout, and the screen fades in under them
     take(n)        the story engine takes the dots in flight as its own particles (they become the first shape)
     release(pts)   the story hands its particles back when it ends
   Dots nobody lands fade out by themselves. Off with localStorage smd_ob_flow = "0", and under reduced motion
   (every screen then simply appears, as before). Signed-in users never see any of this: no splash dots, no
   onboarding. */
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
  var PURE = { rng: rng, samplePts: samplePts, maskPts: maskPts };
  if (NODE) { module.exports = PURE; return; }

  var D = G.document;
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
  function colorOf(el) {
    try { var c = G.getComputedStyle(el).color; if (c && c !== "rgba(0, 0, 0, 0)") return c; } catch (e) {}
    return darkPhone() ? "#f2f2f0" : "#141414";
  }

  /* ---------- the veil: one canvas, the dots in flight ---------- */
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
        var age = now - p.t0;
        if (p.m === "drift") {            // leaving: a slow outward drift, upward, fading after a beat
          p.vx *= Math.pow(0.965, dt); p.vy = p.vy * Math.pow(0.965, dt) - 0.035 * dt;
          p.a = age < p.life * 0.45 ? 1 : Math.max(0, 1 - (age - p.life * 0.45) / (p.life * 0.55));
          if (age > p.life) p.dead = true;
        } else if (p.m === "home" || p.m === "hold") {   // arriving: a spring into the target, staggered
          if (now >= p.at) { var k = 0.085 * dt, dmp = Math.pow(0.8, dt); p.vx = (p.vx + (p.tx - p.x) * k) * dmp; p.vy = (p.vy + (p.ty - p.y) * k) * dmp; }
          else { p.vx *= 0.96; p.vy *= 0.96; }
          if (p.m === "home") {
            var near = Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) < 3;
            if (near && !p.arr) p.arr = now;
            p.a = p.arr ? Math.max(0, 1 - (now - p.arr) / 260) : 1;
            if ((p.arr && now - p.arr > 260) || age > 1700) p.dead = true;
          } else p.a = 1;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.dead || p.a <= 0) continue;
        live++;
        ctx.globalAlpha = p.a; ctx.fillStyle = p.c;
        var sz = p.s || 2, wob = p.m === "hold" ? 0.6 * Math.sin(t / 900 + p.j) : 0;
        ctx.fillRect(p.x - sz / 2 + wob, p.y - sz / 2 - wob, sz, sz);
      }
      ctx.globalAlpha = 1;
      if (!live) { kill(); return; }
      V.raf = G.requestAnimationFrame(tick);
    }
    V.raf = G.requestAnimationFrame(tick);
  }
  function alive() { if (!V) return []; return V.P.filter(function (p) { return !p.dead; }); }

  // Visible boxes of a screen: its headings, text, buttons and pictures (the shape a reader sees).
  var SEL = "h1,h2,h3,h4,p,li,button,a,img,canvas,svg,input,label,.ob2-chip,.ob2-card,.k-card,.ip-stat-num,.ip-stat-label,.ip-amr-head,.ip-amr-desc,.ip-together";
  function rectsOf(el) {
    var out = [], W = G.innerWidth, H = G.innerHeight;
    if (!el || !el.getBoundingClientRect) return out;
    var list = el.querySelectorAll(SEL);
    for (var i = 0; i < list.length && out.length < 90; i++) {
      var b = list[i].getBoundingClientRect();
      if (b.width < 4 || b.height < 4 || b.bottom < 0 || b.top > H || b.right < 0 || b.left > W) continue;
      if (list[i].closest && list[i].closest("[hidden],.ip-hidden")) continue;
      out.push({ x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(W, b.right) - Math.max(0, b.left), h: Math.min(H, b.bottom) - Math.max(0, b.top) });
    }
    if (!out.length) { var r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push({ x: r.left + r.width * 0.2, y: r.top + r.height * 0.3, w: r.width * 0.6, h: r.height * 0.4 }); }
    return out;
  }
  function budget() { return Math.min(G.innerWidth, G.innerHeight) < 360 ? 520 : 820; }

  /* ---------- API ---------- */
  // Dots in flight from given points: [[x, y], ...]; they drift and fade unless something lands them.
  function release(pts, color, o) {
    if (!on() || !pts || !pts.length || !D.body) return;
    var v = veil(), r = rng(pts.length + 3), now = G.performance.now(), life = (o && o.life) || 1150, c = color || (darkPhone() ? "#f2f2f0" : "#141414");
    var step = Math.max(1, Math.ceil(pts.length / budget()));
    for (var i = 0; i < pts.length; i += step) {
      var a = r() * 6.283, sp = 0.4 + r() * 1.4;
      v.P.push({ x: pts[i][0], y: pts[i][1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6, m: "drift", t0: now, life: life * (0.8 + r() * 0.4), c: pts[i][2] || c, a: 1, s: 2, j: r() * 6.28 });
    }
    loop();
  }
  // The leaving screen, as dots where it was. The caller hides or removes the element.
  function releaseEl(el, o) {
    if (!on() || !el) return;
    var pts = samplePts(rectsOf(el), budget(), 11), c = colorOf(el.querySelector("h1,h2,.ip-amr-head,p") || el);
    release(pts, c, o);
  }
  // The arriving screen: the dots in flight fly into its layout; it fades in under them.
  function land(el) {
    if (!on() || !el || !V) return false;
    var P = alive().filter(function (p) { return p.m === "drift" || p.m === "hold"; });
    if (!P.length) return false;
    var tg = samplePts(rectsOf(el), P.length, 23), now = G.performance.now(), r = rng(P.length), c = colorOf(el.querySelector("h1,h2,.ip-amr-head") || el);
    if (!tg.length) return false;
    for (var i = 0; i < P.length; i++) {
      var t = tg[i % tg.length], p = P[i];
      p.m = "home"; p.tx = t[0]; p.ty = t[1]; p.at = now + r() * 220; p.t0 = now; p.arr = 0; p.c = c;
    }
    try {
      el.style.transition = "none"; el.style.opacity = "0";
      void el.offsetWidth;
      el.style.transition = "opacity .45s cubic-bezier(.23,1,.32,1) .3s"; el.style.opacity = "1";
      G.setTimeout(function () { el.style.transition = ""; el.style.opacity = ""; }, 820);
    } catch (e) {}
    loop();
    return true;
  }
  // The story takes the dots in flight as its first particles.
  function take(n) {
    var P = alive().filter(function (p) { return p.m === "drift"; }), out = [];
    for (var i = 0; i < P.length && out.length < n; i++) { out.push([P[i].x, P[i].y]); P[i].dead = true; }
    return out;
  }

  /* The stage: one plain backdrop in the story colour behind every onboarding screen, so nothing of the page
     underneath (the landing, Home) shows while one screen hands over to the next. Off fades it out. */
  function stage(show, from) {
    var st = D.getElementById("smdFlowStage");
    if (!show) { if (st) { st.classList.remove("on"); G.setTimeout(function () { if (st.parentNode && !st.classList.contains("on")) st.parentNode.removeChild(st); }, 420); } return; }
    if (!D.body) return;
    if (!st) { st = D.createElement("div"); st.id = "smdFlowStage"; st.setAttribute("aria-hidden", "true"); st.setAttribute("data-no-motion", ""); D.body.appendChild(st); void st.offsetWidth; }
    st.classList.toggle("light", !darkPhone());
    if (from === "teal") {     // opaque at once, in the splash teal, so the hand-off from the splash is seamless
      st.style.transition = "none"; st.classList.add("teal", "on"); void st.offsetWidth; st.style.transition = "";
      G.requestAnimationFrame(function () { G.requestAnimationFrame(function () { st.classList.remove("teal"); }); });
    } else st.classList.add("on");
  }

  /* ---------- the splash: the logo, made of dots (guests only) ---------- */
  var SPLASH = { pts: null };
  function splash() {
    var s = D.getElementById("smdBootSplash");
    if (!s || !on() || G.__smdBootPersonal) return;
    try { if (G.localStorage.getItem("stewardmd_account")) return; } catch (e) {}
    var dark = (function () { try { return !!(G.matchMedia && G.matchMedia("(prefers-color-scheme: dark)").matches); } catch (e) { return true; } })();
    s.classList.add("sbs-dots");   // the brand's dark teal in both themes (owner, 2026-12-05); it fades into the story colour later
    var stage = s.querySelector(".sbs-logo-stage"); if (!stage) return;
    var img = new G.Image();
    img.onload = function () {
      if (!s.parentNode || s.classList.contains("sbs-hide")) return;
      var w = 120, h = Math.round(120 * img.height / img.width) || 120, c = D.createElement("canvas"); c.width = w; c.height = h;
      var x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h);
      var data; try { data = x.getImageData(0, 0, w, h).data; } catch (e) { return; }
      var go = function () {
        if (!s.parentNode || s.classList.contains("sbs-hide")) return;
        var b = stage.getBoundingClientRect(), tg = maskPts(data, w, h, b.left + b.width / 2, b.top + b.height / 2, b.width, 2);
        if (!tg.length) return;
        var v = veil(), r = rng(5), now = G.performance.now(), ink = "#f2f2f0", acc = "#5fd6c3";
        var step = Math.max(1, Math.ceil(tg.length / 900));
        for (var i = 0; i < tg.length; i += step) {
          v.P.push({ x: r() * v.W, y: r() * v.H, vx: 0, vy: 0, tx: tg[i][0], ty: tg[i][1], m: "hold", at: now + Math.hypot(tg[i][0] - v.W / 2, tg[i][1] - v.H / 2) * 1.2 + r() * 160, t0: now, c: i % 9 === 0 ? acc : ink, a: 1, s: 2, j: r() * 6.28 });
        }
        s.classList.add("sbs-dots-on");
        loop();
      };
      // Start when the splash is on screen (the native launch surface hands off with .sbs-visible).
      var n = 0; (function wait() { if (s.classList.contains("sbs-visible") || ++n > 8) go(); else G.setTimeout(wait, 60); })();
    };
    img.src = "/logo.png";
    // The splash lifts (faded or removed): the logo's dots let go, for the intro to catch.
    var iv = G.setInterval(function () {
      if (s.parentNode && !s.classList.contains("sbs-hide")) return;
      G.clearInterval(iv);
      alive().forEach(function (p) { if (p.m === "hold") { var a = Math.random() * 6.283, sp = 0.6 + Math.random() * 1.6; p.m = "drift"; p.t0 = G.performance.now(); p.life = 1300; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; } });
    }, 50);
  }
  var TEAL = "radial-gradient(125% 90% at 50% 18%,#0d5049 0%,#08302b 55%,#061f1c 100%)";
  var CSS = "#smdBootSplash.sbs-dots{background:" + TEAL + "!important}" +
    "#smdBootSplash.sbs-dots::before{display:none!important}" +
    "#smdBootSplash.sbs-dots .sbs-logo-stage{width:150px;height:150px}" +
    "#smdBootSplash.sbs-dots .sbs-logo-stage>*{display:none!important}" +
    "#smdBootSplash.sbs-dots .sbs-bar,#smdBootSplash.sbs-dots .sbs-tag{display:none!important}" +
    "#smdBootSplash.sbs-dots .sbs-word{color:#f2f2f0;opacity:0;transform:translateY(6px);transition:opacity .5s ease .9s,transform .6s cubic-bezier(.23,1,.32,1) .9s}" +
    "#smdBootSplash.sbs-dots .sbs-word span{color:#5fd6c3}" +
    "#smdBootSplash.sbs-dots.sbs-dots-on .sbs-word{opacity:1;transform:none}" +
    "#smdBootSplash.sbs-dots .sbs-by{color:rgba(242,242,240,.6)}" +
    "#smdBootSplash.sbs-dots .sbs-maik-light{display:none!important}#smdBootSplash.sbs-dots .sbs-maik-dark{display:block!important}" +
    "#introPoster.ip-out{pointer-events:none}" +
    "#smdFlowStage{position:fixed;inset:0;z-index:2147481900;background:#0a0a0a;opacity:0;transition:opacity .35s ease;pointer-events:none}" +
    "#smdFlowStage.light{background:#f6f5f2}#smdFlowStage.on{opacity:1;pointer-events:auto}" +
    // From the splash: the stage starts in the splash teal and fades into the story colour (white or black).
    "#smdFlowStage::before{content:'';position:absolute;inset:0;background:" + TEAL + ";opacity:0;transition:opacity 1.1s cubic-bezier(.4,0,.2,1)}" +
    "#smdFlowStage.teal::before{opacity:1;transition:none}";
  if (D && D.head && !D.getElementById("smdFlowCss")) { var st = D.createElement("style"); st.id = "smdFlowCss"; st.textContent = CSS; D.head.appendChild(st); }
  try { splash(); } catch (e) {}

  G.SMD_FLOW = { on: on, stage: stage, release: release, releaseEl: releaseEl, land: land, take: take, _pure: PURE, _veil: function () { return V; } };
})(typeof window !== "undefined" ? window : this);
