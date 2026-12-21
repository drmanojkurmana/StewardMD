/* fastup-lazy.js - FASTUP 1.2: load a module's scripts the first time it is opened, not at every launch. ES5.
 * vault/plans/FASTUP.md. Loaded WITHOUT defer in <head>, before any module block.
 *
 * index.html lists each lazy module's scripts once, in an inline call:
 *   <script>(window.SMD_LAZY ? SMD_LAZY.block : fallback)("research", ["/research-a.js?v=1", ...])</script>
 * Flag OFF (smd_fastup_lazy = "0" or smd_fastup = "0"), a per-module kill switch, or this file missing: block() document.write()s the very same
 * <script defer> tags at the very same place, so the page is what it was before FASTUP.
 * Flag ON: nothing loads at boot; the module's stub (below) stands in for its public surface, and the first
 * call injects the scripts in their listed order (async=false) behind the full-screen loader, then forwards.
 *
 * Flag: ?fastuplazy=1|0 or localStorage smd_fastup_lazy = "1"|"0"; else the umbrella ?fastup= / smd_fastup.
 * DEFAULT ON (owner 2026-12-06: "merge and deploy with default on"); smd_fastup = "0" turns every item off.
 * Kill switch per module: localStorage smd_fastup_lazy_<name> = "0" (that module loads at boot again). */
(function (G) {
  "use strict";
  var D = G.document;
  var mods = {};

  function read(q, key) {
    try { var m = (G.location.search.match(new RegExp("[?&]" + q + "=([^&]+)")) || [])[1]; if (m === "1" || m === "0") return m; } catch (e) {}
    try { var v = G.localStorage.getItem(key); if (v === "1" || v === "0") return v; } catch (e2) {}
    return null;
  }
  var own = read("fastuplazy", "smd_fastup_lazy");
  var ON = own ? own === "1" : read("fastup", "smd_fastup") !== "0";   // own flag, else the FASTUP umbrella (DEFAULT ON, owner 2026-12-06)
  function modOn(name) { return ON && read("fastuplazy_" + name, "smd_fastup_lazy_" + name) !== "0"; }

  function writeTags(srcs) {
    var h = "";
    for (var i = 0; i < srcs.length; i++) h += '<script src="' + String(srcs[i]).replace(/"/g, "&quot;") + '" defer><\/script>';
    D.write(h);
  }

  function block(name, srcs) {
    if (!modOn(name) || !STUBS[name]) { writeTags(srcs); return; }
    mods[name] = { srcs: srcs.slice(), loading: null, loaded: false };
    try { STUBS[name](); } catch (e) {}
  }

  // Scripts added with async = false run in the order they were added. A retry re-adds only what failed.
  var done = {};
  function script(src) {
    if (done[src]) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = D.createElement("script");
      s.src = src; s.async = false;
      s.onload = function () { done[src] = 1; res(); };
      s.onerror = function () { rej(new Error("load " + src)); };
      D.head.appendChild(s);
    });
  }
  function load(name) {
    var m = mods[name];
    if (!m) return Promise.resolve();                     // not lazy (flag off): already on the page
    if (m.loaded) return Promise.resolve();
    if (m.loading) return m.loading;
    var t0 = Date.now();
    m.loading = Promise.all(m.srcs.map(script)).then(function () {
      m.loaded = true;
      try { (G.SMD_LAZY_LOG = G.SMD_LAZY_LOG || []).push({ mod: name, files: m.srcs.length, ms: Date.now() - t0 }); } catch (e) {}
    }, function (e) { m.loading = null; throw e; });
    return m.loading;
  }
  function shown(p, name) { try { return G.SMD_LOADER && G.SMD_LOADER.during ? G.SMD_LOADER.during(p, name) : p; } catch (e) { return p; } }
  function toast(msg) { try { if (G.toast) G.toast(msg); else if (G.SMD_TOAST && G.SMD_TOAST.show) G.SMD_TOAST.show(msg); } catch (e) {} }
  function idle(fn, ms) { if (G.requestIdleCallback) G.requestIdleCallback(fn, { timeout: ms || 4000 }); else setTimeout(fn, 200); }

  /* ---- stubs: each stands in for the public surface other files use while the module is not loaded ---- */
  var STUBS = {};

  // ResearchMD (71 files, ~4 MB). Used from outside only by home.js: SMD_RESEARCH.open() and SMD_RMD_MARK.svg().
  // research.js reuses this object (G.SMD_RESEARCH = G.SMD_RESEARCH || {}) and replaces open/mark/SMD_RMD_MARK.
  STUBS.research = function () {
    var PATHS = ["M0 0h110v589H0z", "M135 0h122a175 175 0 0 1 0 350H135v-85h122a90 90 0 0 0 0-180H135z",
      "M135 372h60l140 217h-60z", "M250 372h80l140 217h-80z"];
    function mark(height, cls) {                           // same output as research.js rmdMarkSvg
      var w = Math.round(height * 470 / 589 * 100) / 100;
      var h = '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 470 589" aria-hidden="true" focusable="false" width="' + w + '" height="' + height + '" style="display:block;width:' + w + 'px;height:' + height + 'px">';
      for (var i = 0; i < PATHS.length; i++) h += '<path fill="currentColor" stroke="none" d="' + PATHS[i] + '"/>';
      return h + '</svg>';
    }
    var R = G.SMD_RESEARCH = G.SMD_RESEARCH || {};
    G.SMD_RMD_MARK = { svg: mark };
    function stubOpen(opts) {
      return shown(load("research"), "research").then(function () {
        var S = G.SMD_RESEARCH;
        try { delete S.__lazy; } catch (e) {}
        if (S && S.open && S.open !== stubOpen) return S.open(opts);
        throw new Error("ResearchMD did not start");
      }).then(null, function () { toast("ResearchMD could not load. Try again."); });
    }
    R.open = stubOpen; R.__lazy = true;
    // research.js drains the offline queue on "online"; while it is not loaded, do that only if work is queued.
    if (G.addEventListener) G.addEventListener("online", function () {
      if (mods.research && mods.research.loaded) return;
      var raw = null; try { raw = G.localStorage.getItem("smd_research_state_v1"); } catch (e) {}
      if (!raw || raw.indexOf('"offlineQueue":[{') < 0) return;
      idle(function () { load("research").then(function () { try { if (G.SMD_RESEARCH.drainQueue) G.SMD_RESEARCH.drainQueue(); } catch (e) {} }, function () {}); });
    });
  };

  // Stand-ins for modules whose outside surface is a few globals with open(): open() loads the module, then calls the
  // real open (each file replaces its global with the real object). isOpen() is false and close() a no-op meanwhile.
  function openers(mod, globals, label) {
    globals.forEach(function (g) {
      if (G[g]) return;
      var stub = { __lazy: true, isOpen: function () { return false; }, close: function () {} };
      stub.open = function () {
        var args = arguments;
        return shown(load(mod), mod).then(function () {
          var real = G[g];
          if (real && real.open && real !== stub) return real.open.apply(real, args);
          throw new Error(label + " did not start");
        }).then(null, function () { toast(label + " could not load. Try again."); });
      };
      G[g] = stub;
    });
  }

  // Code Blue (11 files). Opened from Home, ICU, KardiA practice and the watch (CodeBlueLive / Trainer / ECG / Sheet
  // .open). A running code is restored inside open(), not at boot. It is an emergency tool, so once the app is
  // idle after launch it loads anyway: off the startup path, but ready before anyone taps it.
  STUBS.codeblue = function () {
    openers("codeblue", ["CodeBlueLive", "CodeBlueTrainer", "CodeBlueECG", "CodeBlueSheet"], "Code Blue");
    function warm() { setTimeout(function () { idle(function () { load("codeblue").then(null, function () {}); }, 8000); }, 2500); }
    if (D.readyState === "complete") warm(); else if (G.addEventListener) G.addEventListener("load", warm);
  };

  // Insulin calculator (7 files). Its only outside use is Home's tile: INSULIN.open().
  STUBS.insulin = function () { openers("insulin", ["INSULIN"], "The insulin calculator"); };

  // lazyparity1: once the app is up and idle, ResearchMD and the insulin calculator load in the background too, so every
  // function other screens look for (thesis reminders, MaiK research actions, the offline queue) is there within seconds,
  // as before. Kill switch: ?lazyidle=0 or localStorage smd_lazy_idle = "0".
  (function () {
    if (read("lazyidle", "smd_lazy_idle") === "0") return;
    function warmAll() {
      setTimeout(function () {
        ["insulin", "research"].forEach(function (n, i) {
          setTimeout(function () { idle(function () { if (mods[n] && !mods[n].loaded) load(n).then(null, function () {}); }, 8000); }, 4000 + i * 3000);
        });
      }, 2500);
    }
    if (D.readyState === "complete") warmAll(); else if (G.addEventListener) G.addEventListener("load", warmAll);
  })();

  // Shared flag check for every FASTUP item: own flag (?fastup<item>= / smd_fastup_<item>) wins, else the umbrella.
  G.SMD_FASTUP = { on: function (item) { var v = read("fastup" + item, "smd_fastup_" + item); return v ? v === "1" : read("fastup", "smd_fastup") !== "0"; } };

  var API = { on: ON, block: block, load: load, isLazy: function (n) { return !!mods[n]; }, loaded: function (n) { return !mods[n] || mods[n].loaded; },
    _stubs: STUBS };
  G.SMD_LAZY = API;
})(window);
