/* StewardMD — keyboard-aware screens (keyboard-aware.js).
 *
 * When the keyboard opens:
 *   1. the focused field glides into the visible area if the keyboard (or the notch) is covering it;
 *   2. a bar pinned to the bottom of the screen (a composer, a Save/Next footer) rides up above the
 *      keyboard instead of hiding behind it, and settles back when the keyboard closes;
 *   3. `--smd-kb` (px) is published on <html> for any CSS that wants it.
 *
 * It only ever acts on what is STILL covered ~450ms after the keyboard appears, so screens that
 * already manage the keyboard themselves (onboarding, PrepNucleus, phone verify, profile setup,
 * reasoning) are left alone: after their own handling nothing is covered and this does nothing.
 * Uses window.visualViewport (the part the user can see); a no-op where it does not exist or where
 * the web view itself resizes (then the viewport shrinks with the keyboard and nothing is covered).
 * Kill switch: localStorage smd_kb_aware=0.
 *
 * iOS accessory bar: WKWebView shows a form-accessory bar (^ v tick) above the keyboard with the
 * app background behind it, leaving a dark band between composer and keyboard. Hidden via the
 * Capacitor Keyboard plugin (setAccessoryBarVisible false) at boot and on first focus, guarded so
 * it is a no-op until a native build ships the plugin. Opt back in: localStorage smd_accessory_bar=1. */
(function () {
  "use strict";
  // How much of the layout viewport the keyboard covers.
  function overlap(innerH, vvH, vvTop) { return Math.max(0, Math.round(innerH - (vvH + vvTop))); }
  // The scroll delta that puts a covered field in the middle of the visible band; 0 when it is fine.
  function scrollDelta(rect, visTop, visBottom, margin) {
    margin = margin == null ? 12 : margin;
    if (rect.top >= visTop + margin && rect.bottom <= visBottom - margin) return 0;
    var mid = (visTop + visBottom) / 2, fieldMid = (rect.top + rect.bottom) / 2;
    return Math.round(fieldMid - mid);
  }
  // A pinned footer/composer: sits on the bottom edge, is wide and short.
  function isBottomBar(r, vw, vh) { return r.bottom >= vh - 4 && r.bottom <= vh + 2 && r.width >= vw * 0.6 && r.height >= 36 && r.height <= 170; }
  // Is the field wholly on the screen and inside the part of its page that scrolls?
  function inView(r, vh, clip) { var t = Math.max(0, clip ? clip.top : 0), b = Math.min(vh, clip ? clip.bottom : vh); return r.top >= t - 2 && (r.bottom <= b + 2 || r.height > b - t); }
  var seam = { inView: inView, overlap: overlap, scrollDelta: scrollDelta, isBottomBar: isBottomBar };
  if (typeof module !== "undefined" && module.exports) module.exports = seam;
  if (typeof window === "undefined") return;
  try { if (localStorage.getItem("smd_kb_aware") === "0") return; } catch (e) {}
  window.SMD_KB_SEAM = seam;

  // Hide the iOS WKWebView form-accessory bar (^ v tick). Native iOS only; no-op elsewhere and
  // until @capacitor/keyboard ships in a store build (OTA alone cannot add a native plugin).
  var barHidden = false, barPending = false;
  function hideAccessoryBar() {
    if (barHidden || barPending) return;
    try { if (localStorage.getItem("smd_accessory_bar") === "1") return; } catch (e) {}
    try {
      var C = window.Capacitor;
      if (!C || !C.Plugins || !C.Plugins.Keyboard || !C.Plugins.Keyboard.setAccessoryBarVisible) return;
      if (C.isPluginAvailable && !C.isPluginAvailable("Keyboard")) return;
      var plat = C.getPlatform ? C.getPlatform() : "";
      if (plat && plat !== "ios") return;
      barPending = true;
      var r = C.Plugins.Keyboard.setAccessoryBarVisible({ isVisible: false });
      if (r && r.then) r.then(function () { barHidden = true; barPending = false; },
                              function () { barPending = false; });
      else { barHidden = true; barPending = false; }
    } catch (e) { barPending = false; }
  }
  hideAccessoryBar();

  var EDIT = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]),textarea,[contenteditable=''],[contenteditable=true]";
  var moved = [];     // [{ el, prev }] bars we lifted
  var settleT = 0, kb = 0;
  function vv() { return window.visualViewport || null; }
  function reduced() { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }

  function layerOf(el) { var n = el; while (n.parentElement && n.parentElement !== document.body) n = n.parentElement; return n; }
  function scroller(el) {
    for (var n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if ((cs.overflowY === "auto" || cs.overflowY === "scroll") && n.scrollHeight > n.clientHeight + 2) return n;
    }
    return document.scrollingElement;
  }
  function nudgeField() {
    var f = document.activeElement, v = vv(); if (!f || !f.matches || !f.matches(EDIT) || !v) return;
    var d = scrollDelta(f.getBoundingClientRect(), v.offsetTop, v.offsetTop + v.height, 12);
    if (!d) return;
    var sc = scroller(f); if (!sc) return;
    try { sc.scrollTo({ top: sc.scrollTop + d, behavior: reduced() ? "auto" : "smooth" }); } catch (e) { sc.scrollTop += d; }
  }
  function liftBars(px) {
    var f = document.activeElement; if (!f || !f.closest) return;
    var layer = layerOf(f), all = layer.querySelectorAll("*"), vw = innerWidth, vh = innerHeight;
    for (var i = 0; i < all.length && i < 1800; i++) {
      var el = all[i];
      if (moved.some(function (m) { return m.el === el || m.el.contains(el); })) continue;
      var cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "absolute" && cs.position !== "sticky") continue;
      if (cs.transform !== "none" || el.hasAttribute("data-kb-managed")) continue;      // someone else moves it
      if (!isBottomBar(el.getBoundingClientRect(), vw, vh)) continue;
      if (!el.querySelector("button,input,textarea,[contenteditable],a[href]") && !el.matches(EDIT)) continue;
      moved.push({ el: el, prev: { t: el.style.transform, tr: el.style.transition } });
      el.style.transition = reduced() ? "none" : "transform .28s cubic-bezier(.32,.72,0,1)";
      el.style.transform = "translate3d(0," + (-px) + "px,0)";
    }
  }
  function lowerBars() {
    moved.forEach(function (m) {
      m.el.style.transform = "translate3d(0,0,0)";
      setTimeout(function () { m.el.style.transform = m.prev.t; m.el.style.transition = m.prev.tr; }, 320);
    });
    moved = [];
  }

  function onVV() {
    var v = vv(); if (!v) return;
    var px = overlap(innerHeight, v.height, v.offsetTop);
    document.documentElement.style.setProperty("--smd-kb", px + "px");
    clearTimeout(settleT);
    if (px < 60) { if (kb >= 60) { kb = 0; lowerBars(); } kb = px; return; }
    var rising = kb < 60; kb = px;
    // Wait for the keyboard animation and for any module that handles it itself, then act on what is still covered.
    settleT = setTimeout(function () {
      var v2 = vv(); if (!v2) return;
      var px2 = overlap(innerHeight, v2.height, v2.offsetTop);
      if (px2 < 60) return;
      liftBars(px2);
      nudgeField();
    }, rising ? 450 : 200);
  }
  document.addEventListener("focusin", function (e) {
    hideAccessoryBar();   // retry every focus until native confirms (plugin registers late / OTA-first)
    if (!e.target || !e.target.matches || !e.target.matches(EDIT)) return;
    if (kb >= 60) setTimeout(nudgeField, 120);    // moving between fields with the keyboard already up
  }, true);
  if (vv()) { vv().addEventListener("resize", onVV); vv().addEventListener("scroll", onVV); }

  // The app's own web view gets shorter when the keyboard opens (and again when the iPad is turned with it open): nothing is
  // "covered" then, but the field being typed in can be left below the new bottom edge. Bring it back once the size settles.
  var fitT = 0, lastH = window.innerHeight;
  window.addEventListener("resize", function () {
    var h = window.innerHeight, shorter = h < lastH - 100; lastH = h;
    if (!shorter && !fitT) return;
    clearTimeout(fitT);
    fitT = setTimeout(function () {
      fitT = 0;
      var f = document.activeElement; if (!f || !f.matches || !f.matches(EDIT)) return;
      var r = f.getBoundingClientRect(); if (!r.width || (inView(r, window.innerHeight, clipOf(f)) && !under(f, r))) return;
      try { f.scrollIntoView({ block: "center", inline: "nearest" }); } catch (e) { f.scrollIntoView(); }   // at once: the keyboard is already moving
      unslip(f);
    }, 260);
  });
  // Is a bar that stays at the top or bottom lying over the field?
  function under(f, r) {
    var h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height, 60) / 2);
    if (!h || f.contains(h) || h.contains(f) || (f.parentElement && f.parentElement.contains(h))) return false;
    return !(h.closest && h.closest("label") && h.closest("label").contains(f));
  }
  // Scrolling a field into view can also shove a full-screen page that is only clipped, which takes its title bar off the top.
  function unslip(f) {
    for (var n = f.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      if (!n.scrollTop) continue;
      var cs = getComputedStyle(n);
      if (cs.overflowY === "hidden" && cs.position === "fixed") n.scrollTop = 0;
    }
  }
  function clipOf(f) { var sc = scroller(f); if (!sc || sc === document.scrollingElement) return null; var r = sc.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
})();
