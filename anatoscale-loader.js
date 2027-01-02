/* AnatoScale loader: the only AnatoScale file loaded at app boot. ES5.
   window.ANATOSCALE starts as this small stand-in with the public surface
   (open, openOrgan, openMolecule, isOpen, back, close, enabled).
   The first open injects anatoscale.css and dynamically imports anatoscale.mjs.
   Flag: smd_anatoscale (default ON; ?anatoscale=0 or localStorage smd_anatoscale = "0" disables). */
(function (G) {
  "use strict";
  var V = "as14-uiaudit1";
  var loading = null;

  function enabled() {
    try {
      var q = (G.location && G.location.search ? G.location.search.match(/[?&]anatoscale=([^&]+)/) : null);
      if (q && q[1] != null) return q[1] === "1" || q[1] === "on" || q[1] === "true";
      return G.localStorage.getItem("smd_anatoscale") !== "0";
    } catch (e) { return true; }
  }

  function css() {
    if (G.document.querySelector('link[data-anatoscale]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet";
    l.href = "/anatoscale.css?v=" + V;
    l.setAttribute("data-anatoscale", "1");
    G.document.head.appendChild(l);
  }

  // Dynamic import() via Function keeps this file valid on engines without module syntax.
  function importModule(src) {
    try { return (new Function("u", "return import(u)"))(src); }
    catch (e) { return Promise.reject(e); }
  }

  function load() {
    if (loading) return loading;
    css();
    loading = importModule("/anatoscale.mjs?v=" + V).then(function () {
      var A = G.ANATOSCALE;
      if (!A || A === stub) throw new Error("AnatoScale did not start");
      return A;
    }, function (e) {
      loading = null;
      throw e;
    });
    return loading;
  }

  function fail() {
    try {
      if (G.toast) G.toast("AnatoScale could not load. Check your connection and try again.");
    } catch (e) {}
  }

  function shown(p) {
    return G.SMD_LOADER ? G.SMD_LOADER.during(p, "ANATOSCALE") : p;
  }

  function real() {
    return G.ANATOSCALE && G.ANATOSCALE !== stub ? G.ANATOSCALE : null;
  }

  function go(fn) {
    if (!enabled()) { try { if (G.toast) G.toast("AnatoScale is off on this device."); } catch (e) {} return false; }
    shown(load()).then(function () {
      var a = real();
      if (a) fn(a);
      else fail();
    }, fail);
    return true;
  }

  var stub = {
    open: function (opts) { return go(function (a) { a.open(opts); }); },
    openOrgan: function (id, opts) { return go(function (a) { a.openOrgan(id, opts); }); },
    openMolecule: function (id, opts) { return go(function (a) { a.openMolecule(id, opts); }); },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {},
    enabled: enabled
  };

  G.ANATOSCALE_LOADER = { load: load, enabled: enabled, V: V };
  if (!G.ANATOSCALE) G.ANATOSCALE = stub;
})(typeof window !== "undefined" ? window : this);
