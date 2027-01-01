/* Neûron loader: the only Neûron file loaded at app boot. ES5.
   window.NEURON starts as this small stand-in with the module's public surface (open, openCase, isOpen, back, close).
   The first open injects the engine and lab stylesheets and scripts, in order, all at one ?v= token, then the
   models listed in neuron/models.json (an ordered list: a shared core before the models that use it). neuron.js
   replaces window.NEURON with the real host, and the call that started the load goes through to it.
   On for everyone (PUBLIC below, owner 2026-12-24). Kill switch: localStorage smd_neuron = "0" or ?neuron=0 for this load. */
(function (G) {
  "use strict";
  var V = "nrn18";
  var CSS = ["specialty.css", "specialty-real.css", "otos.css", "otos-labs.css", "neuron.css", "neuron-stroke.css", "neuron-eeg.css", "neuron-nerve.css", "neuron-bedside.css", "neuron-patient.css", "neuron-exam.css"]; // the shared lab parts are drawn by Otós styles; neuron.css sets the colours
  var JS = ["specialty-core.js", "specialty-data.js", "specialty-stage.js", "specialty-shell.js", "specialty-learn.js", "specialty-bank.js",
    "specialty-explore.js", "specialty-tools.js", "specialty-notes.js", "specialty-real.js", "neuron.js", "neuron-bank.js", "neuron-labs.js", "neuron-bedside.js", "neuron-lesion-art.js", "neuron-patient.js", "neuron-lesion.js", "neuron-stroke.js", "neuron-eeg.js", "neuron-nerve.js", "neuron-exam-core.js", "neuron-exam.js", "living-exam.js"];
  var BASE = G.SMD_NEURON_BASE || "/neuron/";
  var loading = null;

  // The owner opened Neûron to everyone on 2026-12-24. The one place to close it again: the home tile asks this function.
  var PUBLIC = true;
  function enabled() {
    try {
      var q = (G.location.search.match(/[?&]neuron=([^&]+)/) || [])[1]; if (q != null) return q === "1" || q === "on" || q === "true";
      var v = G.localStorage.getItem("smd_neuron"); if (v === "0") return false;
      return PUBLIC || v === "1" || !!(G.SMD_isOwner && G.SMD_isOwner());
    } catch (e) { return PUBLIC; }
  }
  function css(href) {
    if (G.document.querySelector('link[data-neuron="' + href + '"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet"; l.href = "/" + href + "?v=" + V; l.setAttribute("data-neuron", href);
    G.document.head.appendChild(l);
  }
  // Scripts added with async = false run in the order they were added, each after the one before. A retry after a
  // failed load re-adds only the scripts that did not load, so no file (neuron.js: createHost) runs twice.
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
        return Promise.all(ids.map(function (id) { return js("neuron-models/" + id + ".js").then(null, function () {}); }));
      });
  }
  function load() {
    if (loading) return loading;
    CSS.forEach(css);
    loading = Promise.all(JS.map(js)).then(models).then(function () {
      var T = G.NEURON;
      if (T && T._syncModels) T._syncModels();
      return T;
    }, function (e) { loading = null; throw e; });
    return loading;
  }
  function fail() { try { if (G.toast) G.toast("Neûron could not load. Check your connection and try again."); } catch (e) {} }
  // Full-screen loader with a medical fact while the files download (smd-loader.js).
  function shown(p) { return G.SMD_LOADER ? G.SMD_LOADER.during(p, "NEURON") : p; }
  function real() { return G.NEURON && G.NEURON !== stub ? G.NEURON : null; }

  var stub = {
    // Loaded but no host (a script failed to run): the same retry message as a failed download.
    open: function () { if (!enabled()) return false; shown(load()).then(function () { var t = real(); if (t) t.open(); else fail(); }, fail); return true; },
    // Review Desk "Read it": false when switched off, as the real openCase answers.
    openCase: function (id) { if (!enabled()) return false; return load().then(function () { var t = real(); if (!t) fail(); return t ? t.openCase(id) : false; }, function () { fail(); return false; }); },
    isOpen: function () { return false; },
    back: function () { return false; },
    close: function () {}
  };
  G.NEURON_LOADER = { load: load, enabled: enabled, V: V, CSS: CSS, JS: JS };
  if (!G.NEURON) G.NEURON = stub;
})(typeof window !== "undefined" ? window : this);
