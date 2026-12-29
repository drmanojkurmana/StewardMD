/* AnatoMotion loader: the only AnatoMotion file loaded at app boot. ES5.
   window.ANATOMOTION starts as this small stand-in with the public surface (open, openMuscle, isOpen, back, close, enabled).
   The first open adds anatomotion.css and imports anatomotion.mjs (an ES module that brings three.js from vendor/three/),
   both at the ?v= token below; anatomotion.mjs replaces window.ANATOMOTION with the real module and the call that started
   the load goes through to it. Opened from the Home tile (its own module home) and from the RadioAnatome catalog card.
   Kill switch (same rule as the Home tile in home.js and the RadioAnatome card): localStorage smd_anatomotion = "0"
   or ?anatomotion=0 for this load. Default ON while the app is in testing (owner decision 2026-12-18). */
(function (G) {
  "use strict";
  var V = "am16-refw1";
  var loading = null;

  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]anatomotion=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_anatomotion") !== "0";
    } catch (e) { return true; }
  }
  function css() {
    if (G.document.querySelector('link[data-anatomotion]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/anatomotion.css?v=" + V; l.setAttribute("data-anatomotion", "1");
    G.document.head.appendChild(l);
  }
  // Dynamic import() is written through Function so this file still parses on an engine without module syntax.
  function importModule(src) {
    try { return (new Function("u", "return import(u)"))(src); } catch (e) { return Promise.reject(e); }
  }
  function load() {
    if (loading) return loading;
    css();
    loading = importModule("/anatomotion.mjs?v=" + V).then(function () {
      var A = G.ANATOMOTION;
      if (!A || A === stub) throw new Error("AnatoMotion did not start");
      return A;
    }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("AnatoMotion could not load. Check your connection and try again."); } catch (e) {} }
  // Full-screen loader with a medical fact while the files download (smd-loader.js), never a spinner.
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "ANATOMOTION") : p; }
  function real() { return G.ANATOMOTION && G.ANATOMOTION !== stub ? G.ANATOMOTION : null; }
  function go(fn) {
    if (!enabled()) return false;
    shown(load()).then(function () { var a = real(); if (a) fn(a); else fail(); }, fail);
    return true;
  }

  var stub = {
    open: function (opts) { return go(function (a) { a.open(opts); }); },
    openMuscle: function (id, opts) { return go(function (a) { a.openMuscle(id, opts); }); },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {},
    enabled: enabled
  };
  G.ANATOMOTION_LOADER = { load: load, enabled: enabled, V: V };
  if (!G.ANATOMOTION) G.ANATOMOTION = stub;
})(typeof window !== "undefined" ? window : this);
