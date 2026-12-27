/* Endoscopy Lab loader: the only Endoscopy Lab file loaded at app boot. ES5.
   window.ENDOLAB starts as this small stand-in with the module's public surface (open, isOpen, back, close).
   The first open injects endolab.css and the model, 2D renderer, 3D view and screens, in order, all at one ?v= token, under the
   full-screen loader. endolab.js replaces window.ENDOLAB with the real module, and the call that started the load
   goes through to it.
   Kill switch (same rule as the home tile in home.js): localStorage smd_endolab = "0" or ?endolab=0 for this load. */
(function (G) {
  "use strict";
  var V = "edl77-evlogo1-ms1";
  var CSS = ["endolab.css", "endovision.css"];
  var JS = ["endolab-model.js", "endolab-render.js", "endolab-gl.js", "endolab-gl-1.js", "endolab-live.js", "endolab-water.js", "endolab-video.js", "endolab.js"];
  var loading = null, done = {};

  function enabled() {
    try { var q = (G.location.search.match(/[?&]endolab=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return G.localStorage.getItem("smd_endolab") !== "0"; } catch (e) { return true; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-endolab="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-endolab", href);
    G.document.head.appendChild(l);
  }
  // async = false keeps the order: model, then renderer, then screens. A retry re-adds only what did not load.
  function js(src) {
    if (done[src]) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = G.document.createElement("script");
      s.src = "/" + src + "?v=" + V; s.async = false;
      s.onload = function () { done[src] = 1; res(); }; s.onerror = function () { rej(new Error(src)); };
      G.document.head.appendChild(s);
    });
  }
  function load() {
    if (loading) return loading;
    CSS.forEach(css);
    loading = Promise.all(JS.map(js)).then(function () { return G.ENDOLAB; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("EndoVision could not load. Check your connection and try again."); } catch (e) {} }
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "ENDOLAB") : p; }
  function real() { return G.ENDOLAB && G.ENDOLAB !== stub ? G.ENDOLAB : null; }

  var stub = {
    open: function () { if (!enabled()) return false; shown(load()).then(function () { var t = real(); if (t) t.open(); else fail(); }, fail); return true; },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  G.ENDOLAB_LOADER = { load: load, enabled: enabled, V: V, CSS: CSS, JS: JS };
  if (!G.ENDOLAB) G.ENDOLAB = stub;
})(typeof window !== "undefined" ? window : this);
