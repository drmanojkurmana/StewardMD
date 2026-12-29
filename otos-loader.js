/* Otós loader: the only Otós file loaded at app boot. ES5.
   window.OTOS starts as this small stand-in with the module's public surface (open, openCase, isOpen, back, close).
   The first open injects the engine and Otós stylesheets and scripts, in order, all at one ?v= token, then the
   models listed in otos/models.json (an ordered list: a shared core before the models that use it). otos.js
   replaces window.OTOS with the real host, and the call that started the load goes through to it.
   Kill switch (same rule as the home tile in home.js): localStorage smd_otos = "0" or ?otos=0 for this load. */
(function (G) {
  "use strict";
  var V = "oto18";
  var CSS = ["specialty.css", "specialty-real.css", "otos.css", "otos-labs.css"];
  var JS = ["specialty-core.js", "specialty-data.js", "specialty-stage.js", "specialty-real.js", "specialty-shell.js", "specialty-learn.js", "specialty-bank.js",
    "specialty-explore.js", "specialty-tools.js", "specialty-notes.js", "otos.js", "otos-labs.js", "otos-hearing.js", "otos-hearcheck.js", "otos-vertigo.js", "head-pose.js", "otos-live.js", "otos-ear.js", "otos-scope.js", "living-exam.js"];
  var BASE = G.SMD_OTOS_BASE || "/otos/";
  var loading = null;

  function enabled() {
    try { var q = (G.location.search.match(/[?&]otos=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true"; return G.localStorage.getItem("smd_otos") !== "0"; } catch (e) { return true; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-otos="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-otos", href);
    G.document.head.appendChild(l);
  }
  // Scripts added with async = false run in the order they were added, each after the one before. A retry after a
  // failed load re-adds only the scripts that did not load, so no file (otos.js: createHost) runs twice.
  var done = {};
  function js(src) {
    if (done[src]) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = G.document.createElement("script");
      s.src = "/" + src + "?v=" + V; s.async = false;
      s.onload = function () { done[src] = 1; res(); }; s.onerror = function () { rej(new Error(src)); };
      G.document.head.appendChild(s);
    });
  }
  function models() {
    return G.fetch(BASE + "models.json").then(function (r) { return r.ok ? r.json() : { models: [] }; }, function () { return { models: [] }; })
      .then(function (m) {
        var ids = ((m && m.models) || []).filter(function (id) { return /^[a-z0-9-]+$/.test(id); });
        return Promise.all(ids.map(function (id) { return js("otos-models/" + id + ".js").then(null, function () {}); }));
      });
  }
  function load() {
    if (loading) return loading;
    CSS.forEach(css);
    loading = Promise.all(JS.map(js)).then(models).then(function () {
      var T = G.OTOS;
      if (T && T._syncModels) T._syncModels();
      return T;
    }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("Otós could not load. Check your connection and try again."); } catch (e) {} }
  // Full-screen loader with a medical fact while the files download (smd-loader.js).
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "OTOS") : p; }
  function real() { return G.OTOS && G.OTOS !== stub ? G.OTOS : null; }

  var stub = {
    // Loaded but no host (a script failed to run): the same retry message as a failed download.
    open: function () { if (!enabled()) return false; shown(load()).then(function () { var t = real(); if (t) t.open(); else fail(); }, fail); return true; },
    // Review Desk "Read it": false when switched off, as the real openCase answers.
    openCase: function (id) { if (!enabled()) return false; return load().then(function () { var t = real(); if (!t) fail(); return t ? t.openCase(id) : false; }, function () { fail(); return false; }); },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  G.OTOS_LOADER = { load: load, enabled: enabled, V: V, CSS: CSS, JS: JS };
  if (!G.OTOS) G.OTOS = stub;
})(typeof window !== "undefined" ? window : this);
