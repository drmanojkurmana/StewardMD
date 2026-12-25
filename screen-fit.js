/* StewardMD - screen-fit.js: every screen always fills the phone or iPad screen exactly.
 *
 * Owner 2026-12-17 (RadioAnatome, CT brain): "Sometimes I use radioanatome in full screen and come back the screen
 * gets distorted ... upper lower white gaps like when we minimise and maximise window" and "make sure the app always
 * locked in fit to screen" for every module, so it never feels like a web page.
 *
 * The white bands are the page behind the app (html background) showing around a screen that is smaller than the
 * glass or shifted off it. What leaves a screen like that:
 *   1. The Fullscreen API. Capacitor's Android WebView cancels a fullscreen request at once
 *      (BridgeWebChromeClient.onShowCustomView), and iOS shows its own banner; either way the page is laid out for one
 *      size and comes back at another (the same bug kardia-unbrand.js and surgx-screens.js work around).
 *   2. A screen animation that stopped part way: a page that grows out of its tile (clip-path), a modal that springs
 *      from scale(.94), a page that sinks away (translate). If the app is sent to the background or the screen size
 *      changes mid-animation, a "fill: forwards" or an inline transform can stay on a full-screen layer.
 *   3. The whole page bouncing or stretching past its edge (iOS rubber band, Android stretch).
 *   4. Sizes measured during a size change (rotation, full screen, coming back from the background) and never again.
 *
 * What this does (kill switch: localStorage smd_fit_screen = "0", or ?fitscreen=0):
 *   - In the app, element full screen is the app's own: requestFullscreen() just reports success and fires
 *     fullscreenchange, so nothing in the WebView changes size (video players keep their own button).
 *   - html and body never bounce or stretch (overscroll-behavior: none); inner lists still scroll as before.
 *   - After every size change, full screen change, rotation, return from the background or page show, once the screen
 *     has settled: the app zoom is applied again, a full-screen layer left smaller than the glass by a stopped
 *     animation gets its leftover transform / clip / finished animation removed, an orphaned animation copy
 *     (data-pm-ghost) is removed, and one resize event is sent so every module (RadioAnatome's image, the 3D canvas) measures itself again.
 *   - A tap also checks the top screen (at most every 1.5 s) and repairs the same leftovers.
 * It never touches a layer that is animating, a layer pushed off the screen on purpose (a drawer or a slide), a card or
 * sheet (less than half the screen), anything while a finger is down or the keyboard is up.
 * window.SMD_FIT = { check(), log, seam } for debugging on the phone. */
(function () {
  "use strict";

  /* ================= pure (unit tested) ================= */
  // Empty bands between a layer and the screen. r and the screen are in the same units.
  function gaps(r, vw, vh) { return { top: r.top, left: r.left, right: vw - r.right, bottom: vh - r.bottom }; }
  // A layer meant to fill the screen that is smaller than it, with an empty band on at least one side.
  // false for a layer pushed past an edge (a drawer or a slide: that is on purpose) and for anything under half the
  // screen (a card or a sheet, not a screen).
  function isShrunk(r, vw, vh, tol) {
    tol = tol == null ? 3 : tol;
    if (!r || !(vw > 0) || !(vh > 0) || !(r.width > 0) || !(r.height > 0)) return false;
    var g = gaps(r, vw, vh);
    if (g.top < -tol || g.left < -tol || g.right < -tol || g.bottom < -tol) return false;
    if (r.width * r.height < vw * vh * 0.5) return false;
    return g.top > tol || g.left > tol || g.right > tol || g.bottom > tol;
  }
  // A fixed layer whose CSS asks for the whole screen (inset: 0).
  function fillsByCss(cs) {
    return !!cs && cs.position === "fixed" && px0(cs.top) && px0(cs.right) && px0(cs.bottom) && px0(cs.left);
  }
  function px0(v) { return v === "0px" || v === "0"; }
  // An inline transform that moves or shrinks (not empty, none or an identity).
  function movesOrShrinks(t) {
    t = String(t == null ? "" : t).replace(/\s+/g, "");
    if (!t || t === "none") return false;
    return !/^((translate(3d|X|Y)?\((0(px|%)?,?)+\))|(scale(3d)?\((1,?)+\))|(matrix\(1,0,0,1,0,0\)))+$/.test(t);
  }
  // Inline styles a stopped animation can leave behind that make a full-screen layer smaller or move it.
  // -> list of { prop, value } to clear.
  function residue(style) {
    var out = [];
    if (!style) return out;
    if (movesOrShrinks(style.transform)) out.push({ prop: "transform", value: style.transform });
    if (style.scale && style.scale !== "none" && style.scale !== "1") out.push({ prop: "scale", value: style.scale });
    if (style.translate && style.translate !== "none" && !/^0(px)?( 0(px)?)*$/.test(String(style.translate).trim())) out.push({ prop: "translate", value: style.translate });
    var clip = style.clipPath || style.webkitClipPath;
    if (clip && clip !== "none" && !/^inset\(0(px)?( 0(px)?)*( round 0(px)?)?\)$/.test(String(clip).trim())) out.push({ prop: "clipPath", value: clip });
    return out;
  }
  // The layer's rect relative to the screen probe, so both are in the same units whatever the app zoom does to rects.
  function relRect(r, p) {
    return { top: r.top - p.top, left: r.left - p.left, right: r.right - p.left, bottom: r.bottom - p.top, width: r.width, height: r.height };
  }
  // Off switch: ?fitscreen=0 or localStorage smd_fit_screen = "0".
  function flagOn(search, stored) {
    var q = (String(search || "").match(/[?&]fitscreen=([^&]+)/) || [])[1];
    if (q != null) return !(q === "0" || q === "off" || q === "false");
    return stored !== "0";
  }
  // When the screen is measured again after a trigger (ms).
  var SETTLE = [0, 160, 480, 1100, 2600];
  var GHOST_MAX_MS = 2500;   // the longest a motion copy lives by design is about 1.8 s (smd-motion face: 320 + 1500)

  var seam = { gaps: gaps, isShrunk: isShrunk, fillsByCss: fillsByCss, movesOrShrinks: movesOrShrinks, residue: residue,
    relRect: relRect, flagOn: flagOn, SETTLE: SETTLE, GHOST_MAX_MS: GHOST_MAX_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined" || typeof document === "undefined") return;

  /* ================= browser ================= */
  var G = window, D = document;
  var stored = null; try { stored = G.localStorage.getItem("smd_fit_screen"); } catch (e) {}
  if (!flagOn(G.location && G.location.search, stored)) return;
  if (G.SMD_FIT) return;

  function isNative() {
    try { var C = G.Capacitor; return !!(C && (typeof C.isNativePlatform === "function" ? C.isNativePlatform() : (C.platform && C.platform !== "web"))); } catch (e) { return false; }
  }

  /* 1. Element full screen is the app's own (the WebView never changes size for it). */
  function shimFullscreen() {
    var on = null;
    function fire() {
      ["fullscreenchange", "webkitfullscreenchange"].forEach(function (n) { try { D.dispatchEvent(new Event(n)); } catch (e) {} });
    }
    function req() { on = this; fire(); return Promise.resolve(); }
    function ex() { if (on) { on = null; fire(); } return Promise.resolve(); }
    try {
      var EP = G.Element && G.Element.prototype; if (!EP) return;
      EP.requestFullscreen = req; EP.webkitRequestFullscreen = req;
      D.exitFullscreen = ex; D.webkitExitFullscreen = ex;
      ["fullscreenEnabled", "webkitFullscreenEnabled"].forEach(function (k) { Object.defineProperty(D, k, { get: function () { return true; }, configurable: true }); });
      ["fullscreenElement", "webkitFullscreenElement"].forEach(function (k) { Object.defineProperty(D, k, { get: function () { return on && on.isConnected ? on : null; }, configurable: true }); });
    } catch (e) {}
  }
  if (isNative()) shimFullscreen();

  /* 2. The page itself never bounces or stretches. */
  try {
    var css = D.createElement("style");
    css.id = "smdFitCss";
    css.textContent = "html,body{overscroll-behavior:none}" +
      "#smdFitProbe{position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1;contain:strict}";
    (D.head || D.documentElement).appendChild(css);
  } catch (e) {}

  /* 3. Measure and repair. */
  var log = [], probe = null, ghostSeen = new WeakMap(), down = 0, timers = [], seq = 0;
  function note(o) { o.at = Date.now(); log.push(o); if (log.length > 40) log.shift(); }
  function probeRect() {
    if (!probe || !probe.isConnected) {
      probe = D.createElement("div");
      probe.id = "smdFitProbe";
      probe.setAttribute("aria-hidden", "true"); probe.setAttribute("data-no-motion", ""); probe.setAttribute("data-fit-ignore", "");
      if (!D.body) return null;
      D.body.appendChild(probe);
    }
    var r = probe.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  }
  var EDIT = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]),textarea,select,[contenteditable=''],[contenteditable=true]";
  function typing() { var a = D.activeElement; try { return !!(a && a.matches && a.matches(EDIT)); } catch (e) { return false; } }
  function busy() { return down > 0 || typing(); }
  function running(el) {
    try { return el.getAnimations ? el.getAnimations().some(function (a) { return a.playState === "running" || a.playState === "pending"; }) : false; } catch (e) { return false; }
  }
  // Full-screen layers that are on screen: direct children of body, fixed, inset 0, shown.
  function layers() {
    var out = [], kids = D.body ? D.body.children : [];
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (/^(SCRIPT|STYLE|LINK|META|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) continue;
      if (el.hasAttribute("data-fit-ignore") || el.hasAttribute("data-pm-ghost")) continue;
      var cs; try { cs = G.getComputedStyle(el); } catch (e) { continue; }
      if (cs.display === "none" || cs.visibility === "hidden" || (parseFloat(cs.opacity) || 0) < 0.02) continue;
      if (!fillsByCss(cs)) continue;
      out.push(el);
    }
    return out;
  }
  // Undo what a stopped animation left on a layer. -> what was cleared, or null when it is still animating.
  function repair(el) {
    if (running(el)) return null;
    var done = [];
    residue(el.style).forEach(function (x) { done.push(x.prop + ":" + x.value); el.style[x.prop] = ""; if (x.prop === "clipPath") el.style.webkitClipPath = ""; });
    try {
      (el.getAnimations ? el.getAnimations() : []).forEach(function (a) {
        var f = a.effect && a.effect.getTiming ? a.effect.getTiming().fill : "";
        if (a.playState === "finished" && (f === "forwards" || f === "both")) { done.push("animation:" + (a.id || a.animationName || "web")); a.cancel(); }
      });
    } catch (e) {}
    if (done.length) void el.offsetWidth;   // lay it out again now
    return done;
  }
  // Motion copies left behind by a stopped close (they are inert pictures of an old screen).
  function sweepGhosts(now) {
    var gs = D.querySelectorAll("body > [data-pm-ghost]"), n = 0;
    for (var i = 0; i < gs.length; i++) {
      var g = gs[i], seen = ghostSeen.get(g);
      if (!seen) { ghostSeen.set(g, now); continue; }
      if (now - seen >= GHOST_MAX_MS && !running(g)) { try { g.parentNode.removeChild(g); n++; } catch (e) {} }
    }
    if (n) note({ ghostsRemoved: n });
    return n;
  }
  // One measure-and-repair pass. -> true when something was put right.
  function check(why) {
    if (!D.body || busy()) return false;
    var p = probeRect(); if (!p) return false;
    var fixed = false, ls = layers(), now = Date.now();
    for (var i = 0; i < ls.length; i++) {
      var el = ls[i], r = relRect(el.getBoundingClientRect(), p);
      if (!isShrunk(r, p.width, p.height)) continue;
      var what = repair(el);
      if (what && what.length) {
        fixed = true;
        var after = relRect(el.getBoundingClientRect(), p);
        note({ why: why, layer: el.id || el.className || el.tagName, cleared: what, gapsBefore: gaps(r, p.width, p.height), gapsAfter: gaps(after, p.width, p.height) });
      }
    }
    if (sweepGhosts(now)) fixed = true;
    return fixed;
  }
  var _sending = false;
  function sendResize(why) {
    _sending = true;
    try { G.dispatchEvent(new Event("resize")); } catch (e) {}
    _sending = false;
    note({ resizeSent: why });
  }
  function rezoom() { try { if (G.SMD_ZOOM && typeof G.SMD_ZOOM.apply === "function") G.SMD_ZOOM.apply(); } catch (e) {} }
  // A trigger: measure again as the screen settles. resize events come in bursts, so a new one restarts the run.
  function schedule(why) {
    timers.forEach(clearTimeout); timers = [];
    var id = ++seq, sizeAt = (G.innerWidth || 0) + "x" + (G.innerHeight || 0), repaired = false;
    SETTLE.forEach(function (ms, k) {
      timers.push(setTimeout(function () {
        if (id !== seq) return;
        if (busy()) return;
        if (k === 1) rezoom();
        if (check(why)) repaired = true;
        var size = (G.innerWidth || 0) + "x" + (G.innerHeight || 0);
        // Modules size themselves on resize: after anything but a plain resize (which they already heard), or after a
        // repair, or when the size moved on after their last resize, tell them once the screen has settled.
        if (k === 2 && (why !== "resize" || repaired)) { sendResize(why); sizeAt = size; }
        else if (k > 2 && (size !== sizeAt || (repaired && k === SETTLE.length - 1))) { sendResize(why); sizeAt = size; repaired = false; }
      }, ms));
    });
  }

  G.addEventListener("resize", function () { if (!_sending) schedule("resize"); });
  G.addEventListener("orientationchange", function () { schedule("rotate"); });
  G.addEventListener("pageshow", function () { schedule("pageshow"); });
  ["fullscreenchange", "webkitfullscreenchange"].forEach(function (n) { D.addEventListener(n, function () { schedule("fullscreen"); }); });
  D.addEventListener("webkitendfullscreen", function () { schedule("fullscreen"); }, true);   // iPhone video player
  D.addEventListener("visibilitychange", function () { down = 0; if (D.visibilityState === "visible") schedule("visible"); });
  try {
    var App = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.App;
    if (App && App.addListener) App.addListener("appStateChange", function (s) { if (s && s.isActive) schedule("resume"); });
  } catch (e) {}
  // A tap checks the top screen too (cheap, at most every 1.5 s), for a leftover no size event announced.
  var tapAt = 0;
  D.addEventListener("pointerdown", function () { down++; }, true);
  function up() {
    down = Math.max(0, down - 1);
    var now = Date.now(); if (down || now - tapAt < 1500) return;
    tapAt = now;
    setTimeout(function () { if (check("tap")) sendResize("tap"); }, 400);
  }
  D.addEventListener("pointerup", up, true);
  D.addEventListener("pointercancel", up, true);
  G.addEventListener("blur", function () { down = 0; });

  G.SMD_FIT = { check: function () { return check("manual"); }, log: log, seam: seam };
})();
