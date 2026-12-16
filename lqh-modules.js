/* StewardMD - lqh-modules.js: the melting content on other modules' home screens (window.SMD_LQH_MODULES), on the
 * engine in liquid-header.js (SMD_LIQUID.content).
 *
 * Owner, 2026-12-16: "Ship it and add this to all supported modules", with his earlier rule "add this effect to existing
 * screens without changing them". So no module file is touched and nothing on a screen is restyled: at rest every
 * screen looks exactly as it did. Only scrolling is new: as a block of the screen (its own header block, a card, a row)
 * reaches the top of the screen (under the status bar, or under the screen's own sticky header), its words fade, and a
 * block with its own background turns to clear liquid that is drawn up in thin strands into a pool at the top edge.
 * Scrolling back runs it backwards. Nothing snaps and taps are unchanged.
 *
 * How it finds a screen: each module below opens as its own overlay (#<module>Root) with one scrolling panel. This file
 * watches for those overlays, and while the module's home screen is showing (its own marker is in the overlay) it hands
 * the panel to the engine. Screens deeper in a module are left alone.
 *
 * Added after "Do and ship all" (2026-12-16): Home (its main scroll), MaiK (older messages only, never the newest question
 * and answer), OPD Queue (the queue list, which the module repaints every 8 s), Ward list (the ward list tab of Ward Sync)
 * and ResearchMD (the projects list, its main pane). Each is unchanged at rest and has its own off switch.
 *
 * Off switches: localStorage smd_liquid_header = "0" (every melting screen), or smd_liquid_<key> = "0" for one module
 * (keys below). Reduced motion: words still fade, no liquid is drawn. */
(function (G) {
  "use strict";

  /* The modules. root: the overlay. scroller: its scrolling panel. home: a node that is only there on the home screen
   * (looked for in the whole overlay); null when the overlay has one screen. open: a class the overlay carries only
   * while it is open (for overlays that stay on the page, slid away, when closed). busy: a node that means "leave the
   * screen alone now" (Home while its tiles are being rearranged). keep(panel): blocks that never melt (MaiK: the
   * newest question and its answer, the message being read). */
  var MODULES = [
    { key: "clinix", name: "CliniX", root: "#clinixRoot", scroller: "#clinixScroll, .cx-scroll", home: ".cx-hero" },
    { key: "kardiox", name: "KardiQ X", root: "#kardioxRoot", scroller: "#kxScroll", home: ".kx-landing" },
    { key: "thorex", name: "ThoreX", root: "#thorexRoot", scroller: "#txScroll", home: ".tx-landing" },
    { key: "pglog", name: "PG Logbook", root: "#pglogRoot", scroller: "#pglogScroll", home: ".pgl-head > .pgl-close:first-child" },
    { key: "surgx", name: "SURGX", root: "#surgxRoot", scroller: "#surgxScroll", home: ".sgx-hero" },
    { key: "sknx", name: "SknX", root: "#sknxRoot", scroller: "#sknxScroll, .sknx-scroll", home: ".sknx-capture" },
    { key: "oncqis", name: "ONCQIS", root: "#smdOncoHome", scroller: ".oh-body", home: null },
    { key: "clinic", name: "My Clinic", root: "#smdClinic", scroller: ".pc-scroll", home: ".pc-top-acts" },
    // Owner, 2026-12-16 "Do and ship all": the screens first left out.
    { key: "home", name: "Home", root: "#homeV2", scroller: ".v3-main", home: null, open: "on", busy: ".reordering" },
    { key: "maik", name: "MaiK", root: "#maikSheet", scroller: "#maikBody", home: null, open: "on", keep: maikKeep },
    { key: "opd", name: "OPD Queue", root: "#smdQueue", scroller: ".q-canvas", home: null, open: "on" },
    { key: "ward", name: "Ward list", root: "#ghisPanel", scroller: "#ghisWard", home: null, open: "open" },
    { key: "research", name: "ResearchMD", root: "#researchMD", scroller: ".rmd-shell-body", home: ".rmd-shell-brand" }
  ];

  /* MaiK: the newest question (the last "you" bubble) and everything after it (its action row, the answer, even while it
   * is still coming in, and its follow-ups) stay as they are, so the message being read never melts. Older messages melt
   * as they pass under the top bar. */
  function maikKeep(sc) {
    var kids = sc.children, out = [], last = -1;
    for (var i = kids.length - 1; i >= 0; i--) {
      var c = kids[i].className;
      if (typeof c === "string" && /(^|\s)maik-b(\s|$)/.test(c) && /(^|\s)you(\s|$)/.test(c)) { last = i; break; }
    }
    if (last < 0) for (var j = kids.length - 1; j >= 0; j--) {
      var c2 = kids[j].className;
      if (typeof c2 === "string" && /(^|\s)maik-b(\s|$)/.test(c2)) { last = j; break; }
    }
    if (last >= 0) for (var k = last; k < kids.length; k++) out.push(kids[k]);
    return out;
  }

  var MAX_ITEMS = 120;

  function L() { return G.SMD_LIQUID; }
  function flag(k) { try { return localStorage.getItem(k) !== "0"; } catch (e) { return true; } }
  function enabled(m) { var l = L(); return !!(l && l.content && l.on && l.on() && flag("smd_liquid_" + m.key)); }

  function cs(el) { try { return G.getComputedStyle(el); } catch (e) { return null; } }
  function hasBg(el) {
    var s = cs(el); if (!s) return false;
    var c = s.backgroundColor;
    return s.backgroundImage !== "none" || !(c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c));
  }

  /* The screen's own sticky header inside the panel (KardiQ X, ThoreX, PG Logbook, SknX ...): a node stuck at the top.
   * Returns { h: how far its bottom sits under the panel's top, els: the header nodes }. */
  function stickyHeader(sc) {
    var out = { h: 0, els: [] }, sr = sc.getBoundingClientRect(), z = zoomOf(sc, sr);
    (function walk(el, depth) {
      for (var i = 0; i < el.children.length; i++) {
        var k = el.children[i], s;
        if (k.__lqhHost || !(k.offsetHeight > 0) || !(s = cs(k))) continue;
        if (s.position === "sticky") {
          var t = parseFloat(s.top);
          if (t >= 0 && t <= 1) {
            var r = k.getBoundingClientRect();
            if ((r.top - sr.top) / z < 8) { out.h = Math.max(out.h, (r.bottom - sr.top) / z); out.els.push(k); }
          }
          continue;
        }
        if (depth < 2) walk(k, depth + 1);
      }
    })(sc, 0);
    return out;
  }

  /* The Display setting zooms the page; some engines then report rects in zoomed px while layout px are not. The panel's
   * own rect against its own height is the conversion on any engine (the engine does the same). */
  function zoomOf(sc, sr) {
    var k = sc.offsetHeight > 0 && sr.height > 0 ? sr.height / sc.offsetHeight : 1;
    return k > 0.3 && k < 4 && Math.abs(k - 1) >= 0.002 ? k : 1;
  }

  // The status bar's height (env(safe-area-inset-top)), read once from a probe.
  var safeTop = null;
  function statusBar() {
    if (safeTop != null) return safeTop;
    var d = G.document, p = d.createElement("div");
    p.style.cssText = "position:fixed;top:0;left:0;width:1px;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
    d.body.appendChild(p);
    safeTop = p.offsetHeight || 0;
    p.parentNode.removeChild(p);
    return safeTop;
  }

  /* The blocks that melt: the panel's own blocks, opening up plain wrappers (no background of their own, holding two or
   * more blocks, taller than a band) so each card, tile and row melts by itself. Sticky, fixed and floating nodes stay. */
  function blocks(sc, skip) {
    var out = [];
    (function walk(el, depth) {
      for (var i = 0; i < el.children.length && out.length < MAX_ITEMS; i++) {
        var k = el.children[i], s;
        if (k.__lqhHost || skip.indexOf(k) >= 0 || !(k.offsetHeight > 0) || !(s = cs(k))) continue;
        if (s.position === "fixed" || s.position === "absolute" || s.position === "sticky" || s.display === "none") continue;
        // A node that already has a mask of its own (a picture faded at its edge) keeps it: an inline mask would replace it.
        if ((s.maskImage && s.maskImage !== "none") || (s.webkitMaskImage && s.webkitMaskImage !== "none")) continue;
        if (depth < 4 && k.children.length >= 2 && !hasBg(k) && k.offsetHeight > 140) walk(k, depth + 1);
        else out.push(k);
      }
    })(sc, 0);
    return out;
  }

  /* One module's overlay: watch it, and keep an engine on its panel while the home screen shows. */
  function watch(m, root) {
    var W = { m: m, root: root, ctl: null, hdr: { h: 0, els: [] }, t: 0, t2: 0, mo: null, ro: null };
    root.__lqhMod = W;
    function panel() { try { return root.querySelector(m.scroller); } catch (e) { return null; } }
    function isHome() {
      if (m.open && !root.classList.contains(m.open)) return false;
      try { if (m.busy && root.querySelector(m.busy)) return false; } catch (e) {}
      if (!m.home) return true;
      try { return !!root.querySelector(m.home); } catch (e) { return false; }
    }
    function drop() { if (W.ctl) { W.ctl.destroy(); W.ctl = null; } }
    function observeSizes(sc) {
      if (!W.ro) return;
      W.ro.disconnect();
      W.ro.observe(sc);
      for (var i = 0; i < sc.children.length && i < 40; i++) if (!sc.children[i].__lqhHost) W.ro.observe(sc.children[i]);
    }
    function sync() {
      W.t = 0;
      if (!root.isConnected) { stop(); return; }
      var sc = panel();
      if (!enabled(m) || !sc || !isHome()) { drop(); return; }
      if (W.ctl && W.ctl.scroller !== sc) drop();
      if (!W.ctl) {
        W.ctl = L().content({
          scroller: sc,
          top: function () {
            W.hdr = stickyHeader(sc);
            if (W.hdr.h > 0) return W.hdr.h;
            var r = sc.getBoundingClientRect();
            return Math.max(0, statusBar() - r.top / zoomOf(sc, r));
          },
          items: function () {
            var skip = W.hdr.els;
            if (m.keep) try { skip = skip.concat(m.keep(sc)); } catch (e) {}
            return blocks(sc, skip);
          },
          active: isHome
        });
      } else W.ctl.measure();
      observeSizes(sc);
    }
    // Content changes settle over a few frames (an entry animation, a late image): measure soon, then once more.
    function soon() {
      if (!W.t) W.t = setTimeout(sync, 80);
      clearTimeout(W.t2); W.t2 = setTimeout(sync, 480);
    }
    function ours(rec) {
      var n = rec.target;
      while (n && n !== root) { if (n.__lqhHost) return true; n = n.parentNode; }
      if (rec.type === "childList") {
        var all = Array.prototype.slice.call(rec.addedNodes).concat(Array.prototype.slice.call(rec.removedNodes));
        return all.length > 0 && all.every(function (x) { return x.__lqhHost; });
      }
      return false;
    }
    W.mo = new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) if (!ours(recs[i])) {
        // The module redrew its whole screen (OPD Queue repaints every 8 s): take the new panel before it is painted.
        if (W.ctl && W.ctl.scroller !== panel()) { clearTimeout(W.t); sync(); }
        soon(); return;
      }
    });
    W.mo.observe(root, { childList: true, subtree: true });
    W.mo2 = new MutationObserver(soon);
    W.mo2.observe(root, { attributes: true, attributeFilter: ["hidden", "class", "style", "aria-hidden"] });
    if (typeof ResizeObserver !== "undefined") W.ro = new ResizeObserver(soon);
    G.addEventListener("resize", soon, { passive: true });
    function stop() {
      drop();
      clearTimeout(W.t); clearTimeout(W.t2);
      if (W.mo) W.mo.disconnect(); if (W.mo2) W.mo2.disconnect(); if (W.ro) W.ro.disconnect();
      G.removeEventListener("resize", soon);
      root.__lqhMod = null;
    }
    W.sync = sync; W.stop = stop;
    soon();
    return W;
  }

  var watchers = [];
  function scan() {
    var d = G.document;
    // An overlay a module took off the page: let its watcher go.
    watchers = watchers.filter(function (w) { if (w.root.isConnected) return true; w.stop(); return false; });
    for (var i = 0; i < MODULES.length; i++) {
      var m = MODULES[i], el = d.querySelector(m.root);
      if (el && !el.__lqhMod) watchers.push(watch(m, el));
    }
  }

  function boot() {
    if (!L() || !L().content) return;
    scan();
    // The overlays are added to the page when a module first opens.
    new MutationObserver(scan).observe(G.document.body, { childList: true });
  }

  G.SMD_LQH_MODULES = {
    MODULES: MODULES, blocks: blocks, stickyHeader: stickyHeader, scan: scan,
    // For the debugger and tests: the engine on a module's panel, if it is on.
    of: function (key) {
      for (var i = 0; i < MODULES.length; i++) if (MODULES[i].key === key) {
        var el = G.document.querySelector(MODULES[i].root);
        return el && el.__lqhMod ? el.__lqhMod.ctl : null;
      }
      return null;
    }
  };

  if (G.document.readyState === "loading") G.document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
