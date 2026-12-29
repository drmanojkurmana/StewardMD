/* Ostéon loader: the only Ostéon file the app loads at boot. NEURON_LOADER's twin (neuron-loader.js).
   A stand-in window.OSTEON injects the files below in order on first open, then hands over to the real host.
   V is one cache token for the whole module: bump it here and in the loader's own script tag in index.html.
   On for everyone (PUBLIC below). Kill switch: localStorage smd_osteon = "0", or ?osteon=0 for this load. */
(function (G) {
  "use strict";
  var V = "ost1-refw1";
  var PUBLIC = true; // the module ships only when the owner says so; its cards stay marked as a draft until an orthopaedic surgeon signs off
  var CSS = ["specialty.css", "specialty-real.css", "osteon.css"];
  var JS = ["specialty-core.js", "specialty-data.js", "specialty-stage.js", "specialty-shell.js", "specialty-learn.js", "specialty-bank.js",
    "specialty-explore.js", "specialty-tools.js", "specialty-notes.js", "specialty-real.js", "osteon-core.js", "osteon.js", "osteon-ui.js", "osteon-duty.js", "osteon-bones.js", "osteon-clinic.js",
    "osteon-tools.js", "osteon-measure.js", "osteon-films.js", "osteon-bank.js"];
  var loading = null, done = {};
  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]osteon=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true";
      var s = G.localStorage.getItem("smd_osteon"); return s == null ? PUBLIC : s === "1";
    } catch (e) { return PUBLIC; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-osteon="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-osteon", href);
    G.document.head.appendChild(l);
  }
  // async = false keeps execution in list order although every file downloads at once. A retry after a failed load adds
  // only the scripts that did not load, so no file (osteon.js: createHost) runs twice.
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
    loading = Promise.all(JS.map(js)).then(function () { return G.OSTEON; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("Ostéon could not load. Check your connection and try again."); } catch (e) {} }
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "OSTEON") : p; }
  function real() { return G.OSTEON && G.OSTEON !== stub ? G.OSTEON : null; }
  var stub = {
    // Loaded but no host (a script failed to run): the same retry message as a failed download.
    open: function () { if (!enabled()) return false; shown(load()).then(function () { var t = real(); if (t) t.open(); else fail(); }, fail); return true; },
    openCase: function (id) { if (!enabled()) return false; return load().then(function () { var t = real(); if (!t) fail(); return t ? t.openCase(id) : false; }, function () { fail(); return false; }); },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  G.OSTEON_LOADER = { load: load, enabled: enabled, V: V, CSS: CSS, JS: JS };
  if (!G.OSTEON) G.OSTEON = stub;
})(typeof window !== "undefined" ? window : this);
