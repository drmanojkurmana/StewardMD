/* Endoscopy Clinical Reporting loader: the only file of the module loaded at app boot (with endoreport-flags.js). ES5.
   window.ENDOREPORT starts as this small stand-in. The first open injects endoreport.css and the module files, in order,
   at one ?v= token, under the full-screen loader; endoreport.js replaces window.ENDOREPORT and the call goes through.
   Off unless the clinical flag smd_endoreport is on (endoreport-flags.js, default off). When off, open() does nothing
   and the Endoscopy Lab hub shows no entry. */
(function (G) {
  "use strict";
  var V = "erp12-evlogo1-v22_1";
  var CSS = ["endoreport.css", "endovision.css"];
  var JS = ["endoreport-model.js", "endoreport-sync.js", "endoreport-store.js", "endoreport-capture.js", "endoreport-voice.js", "endoreport-pdf.js", "endoreport.js"];
  var loading = null, done = {};

  function enabled() {
    try { var F = G.SMD_ENDOREPORT_FLAGS; return !!(F && F.bool("smd_endoreport")); } catch (e) { return false; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-endoreport="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-endoreport", href);
    G.document.head.appendChild(l);
  }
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
    loading = Promise.all(JS.map(js)).then(function () { return G.ENDOREPORT; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("EndoScribe could not load. Check your connection and try again."); } catch (e) {} }
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "ENDOREPORT") : p; }
  function real() { return G.ENDOREPORT && G.ENDOREPORT !== stub ? G.ENDOREPORT : null; }

  var stub = {
    open: function (opts) { if (!enabled()) return false; shown(load()).then(function () { var t = real(); if (t) t.open(opts); else fail(); }, fail); return true; },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  G.ENDOREPORT_LOADER = { load: load, enabled: enabled, V: V, CSS: CSS, JS: JS };
  if (!G.ENDOREPORT) G.ENDOREPORT = stub;
})(typeof window !== "undefined" ? window : this);
