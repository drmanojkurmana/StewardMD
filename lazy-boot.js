/* lazy-boot.js - smd_lazy_boot: load feature module scripts on first open, not at app launch. ES5.
 * Loaded WITHOUT defer in <head>, right after fastup-lazy.js, before any module block.
 *
 * Flag: smd_lazy_boot (DEFAULT OFF: owner tests on phone first).
 *   ?lazyboot=1|0 or ?smd_lazy_boot=1|0 overrides localStorage.smd_lazy_boot ("1"|"0").
 *   Per-module kill switch: localStorage smd_lazy_boot_<name> = "0" or ?lazyboot_<name>=0
 *   (that module loads eagerly at boot again).
 *
 * When OFF (default): SMD_LAZY_BOOT.block(name, srcs) document.write()s the exact same
 * <script src="..." defer></script> tags at the exact same spot in index.html, and installs
 * no stubs. Nothing at boot changes.
 *
 * When ON: nothing for the module loads at boot; a tiny stand-in stub covers the module's
 * public surface (plus sign-out wipes and flag checks), and the first open / deep link /
 * search hit / notification tap / MaiK action loads the module's scripts in listed order
 * (async = false) behind SMD_LOADER, then forwards to the real implementation.
 */
(function (G) {
  "use strict";
  var D = G.document;
  var mods = {};
  var done = {};
  var deferredFiles = 0;

  function readFlag(queries, key) {
    var i, m, q, v;
    for (i = 0; i < queries.length; i++) {
      try {
        m = (G.location && G.location.search || "").match(new RegExp("[?&]" + queries[i] + "=([^&]+)"));
        q = m && m[1];
        if (q === "1" || q === "true" || q === "on") return "1";
        if (q === "0" || q === "false" || q === "off") return "0";
      } catch (e) {}
    }
    try {
      v = G.localStorage && G.localStorage.getItem(key);
      if (v === "1" || v === "0") return v;
    } catch (e2) {}
    return null;
  }

  var ON = readFlag(["lazyboot", "smd_lazy_boot"], "smd_lazy_boot") === "1";

  function modOn(name) {
    if (!ON) return false;
    return readFlag(["lazyboot_" + name, "smd_lazy_boot_" + name], "smd_lazy_boot_" + name) !== "0";
  }

  function writeTags(srcs) {
    var h = "", i;
    for (i = 0; i < srcs.length; i++) {
      h += '<script src="' + String(srcs[i]).replace(/"/g, "&quot;") + '" defer><\/script>';
    }
    D.write(h);
  }

  function baseSrc(src) {
    return String(src || "").split("?")[0];
  }

  function css(href, mod) {
    if (!D || !D.head) return;
    if (D.querySelector('link[data-lazyboot="' + href + '"]')) return;
    var l = D.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    l.setAttribute("data-lazyboot", href);
    if (mod) l.setAttribute("data-lazyboot-mod", mod);
    D.head.appendChild(l);
  }

  // Scripts added with async = false run in the order they were added. Deduplicate by base path
  // so shared scripts or retries never execute twice.
  function script(src) {
    var base = baseSrc(src);
    if (done[base]) return Promise.resolve();
    try {
      if (D.querySelector && D.querySelector('script[src^="' + base + '"]')) {
        done[base] = 1;
        return Promise.resolve();
      }
    } catch (e) {}
    return new Promise(function (res, rej) {
      var s = D.createElement("script");
      s.src = src;
      s.async = false;
      s.onload = function () { done[base] = 1; res(); };
      s.onerror = function () { rej(new Error("load " + src)); };
      (D.head || D.documentElement).appendChild(s);
    });
  }

  function load(name) {
    var m = mods[name];
    if (!m) return Promise.resolve();
    if (m.loaded) return Promise.resolve();
    if (m.loading) return m.loading;
    var t0 = Date.now();
    var depP = m.deps && m.deps.length ? Promise.all(m.deps.map(load)) : Promise.resolve();
    m.loading = depP.then(function () {
      if (m.css && m.css.length) m.css.forEach(function (h) { css(h, name); });
      return Promise.all(m.srcs.map(script));
    }).then(function () {
      m.loaded = true;
      try {
        (G.SMD_LAZY_BOOT_LOG = G.SMD_LAZY_BOOT_LOG || []).push({ mod: name, files: m.srcs.length, ms: Date.now() - t0 });
      } catch (e) {}
      if (typeof m.onLoad === "function") {
        try { m.onLoad(); } catch (e2) {}
      }
    }, function (e) {
      m.loading = null;
      throw e;
    });
    return m.loading;
  }

  function shown(p) {
    try {
      return (G.SMD_LOADER && G.SMD_LOADER.during) ? G.SMD_LOADER.during(p) : p;
    } catch (e) { return p; }
  }

  function toast(msg) {
    try {
      if (G.toast) G.toast(msg);
      else if (G.SMD_TOAST && G.SMD_TOAST.show) G.SMD_TOAST.show(msg);
    } catch (e) {}
  }

  function openWith(name, fn, label) {
    return shown(load(name)).then(function () {
      return typeof fn === "function" ? fn() : undefined;
    }).then(null, function () {
      if (label) toast(label + " could not load. Check your connection and try again.");
    });
  }

  function readBoolFlag(queryKeys, lsKey, defVal) {
    var i, m, q, v;
    for (i = 0; i < queryKeys.length; i++) {
      try {
        m = (G.location && G.location.search || "").match(new RegExp("[?&]" + queryKeys[i] + "=([^&]+)"));
        q = m && m[1];
        if (q === "1" || q === "on" || q === "true") return true;
        if (q === "0" || q === "false" || q === "off") return false;
      } catch (e) {}
    }
    try {
      v = G.localStorage && G.localStorage.getItem(lsKey);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch (e2) {}
    return !!defVal;
  }

  function currentUid() {
    try {
      var raw = G.localStorage && G.localStorage.getItem("stewardmd_account");
      var a = raw ? JSON.parse(raw) : null;
      return (a && (a.uid || a.email)) || "guest";
    } catch (e) { return "guest"; }
  }

  function onSignout(modName, fn) {
    if (!G.addEventListener) return;
    ["smd:signout", "smd-signout", "signout", "smd:logout"].forEach(function (ev) {
      try {
        G.addEventListener(ev, function () {
          if (mods[modName] && mods[modName].loaded) return;
          try { fn(); } catch (e) {}
        });
      } catch (e2) {}
    });
  }

  function delIdb(name) {
    try { if (G.indexedDB && G.indexedDB.deleteDatabase) G.indexedDB.deleteDatabase(name); } catch (e) {}
  }

  function onReady(fn) {
    if (!D) return;
    if (D.readyState === "loading" && D.addEventListener) D.addEventListener("DOMContentLoaded", fn);
    else setTimeout(fn, 0);
  }

  function installOpeners(mod, globals, label, extra) {
    var primary = globals[0];
    var stub = {
      __lazyBoot: true,
      isOpen: function () { return false; },
      back: function () { return false; },
      close: function () {}
    };
    function forward(method, useLoader) {
      return function () {
        var args = arguments;
        var p = load(mod);
        if (useLoader) p = shown(p);
        return p.then(function () {
          var real = G[primary];
          if (real && real !== stub && typeof real[method] === "function") {
            return real[method].apply(real, args);
          }
          throw new Error(label + " did not start");
        }).then(null, function () {
          if (useLoader) toast(label + " could not load. Check your connection and try again.");
        });
      };
    }
    stub.open = forward("open", true);
    if (extra) {
      if (extra.asyncMethods) {
        extra.asyncMethods.forEach(function (m) {
          stub[m] = forward(m, true);
        });
      }
      if (extra.bgMethods) {
        extra.bgMethods.forEach(function (m) {
          stub[m] = forward(m, false);
        });
      }
      if (extra.syncProps) {
        Object.keys(extra.syncProps).forEach(function (k) {
          stub[k] = extra.syncProps[k];
        });
      }
    }
    globals.forEach(function (g) {
      if (!G[g]) G[g] = stub;
    });
    return stub;
  }

  /* ---- Wave 1 module stubs (stand in for public surfaces until first open) ---- */
  var STUBS = {};

  STUBS.atlas = function () {
    installOpeners("atlas", ["ATLAS"], "RadioAnatome");
  };

  STUBS.ophthalmos = function () {
    installOpeners("ophthalmos", ["OPHTHALMOS"], "Ophthalm\u00f3s");
  };

  STUBS.fundx = function () {
    installOpeners("fundx", ["FUNDX", "SMD_FUNDX"], "FundX AI", {
      syncProps: {
        enabled: function () { return readBoolFlag(["fundx"], "smd_fundx", true); }
      }
    });
  };

  STUBS.kardiox = function () {
    installOpeners("kardiox", ["KARDIOX", "SMD_KARDIOX"], "KardiQ X", {
      asyncMethods: ["openLearn"],
      syncProps: {
        isOn: function () { return readBoolFlag(["kardiox"], "smd_kardiox", false); },
        learnOn: function () { return readBoolFlag(["kxlearn"], "smd_kardiox_learn", true); }
      }
    });
    onSignout("kardiox", function () {
      delIdb("kardiox");
      delIdb("kardiox-keys");
    });
  };

  STUBS.thorex = function () {
    installOpeners("thorex", ["THOREX", "SMD_THOREX"], "ThoreX AI", {
      syncProps: {
        isOn: function () { return readBoolFlag(["thorex"], "smd_thorex", false); }
      }
    });
    onSignout("thorex", function () {
      delIdb("thorex");
      delIdb("thorex-keys");
    });
  };

  STUBS.sknx = function () {
    function dXa() {
      try { return !!(G.SMD_XACCESS && G.SMD_XACCESS.isActiveCached && G.SMD_XACCESS.isActiveCached("sknx")); } catch (e) { return false; }
    }
    function dPlan() {
      try { return !!(G.SMD_PRO && G.SMD_PRO.hasEarlyAccess && G.SMD_PRO.hasEarlyAccess()); } catch (e) { return false; }
    }
    installOpeners("sknx", ["SKNX", "SMD_SKNX"], "SknX AI", {
      syncProps: {
        isOn: function () { return readBoolFlag(["sknx"], "smd_sknx", true) && (dXa() || dPlan()); }
      }
    });
    onSignout("sknx", function () {
      try { G.localStorage && G.localStorage.removeItem("smd_sknx_history_v1"); } catch (e) {}
    });
  };

  STUBS.clinix = function () {
    var DEEP_LINKS = { "tokos-osce": "obgyn-osce", "narke-osce": "anaesthesia-osce" };
    var stub = installOpeners("clinix", ["CLINIX", "SMD_CLINIX"], "CliniX", {
      syncProps: {
        DEEP_LINKS: DEEP_LINKS,
        isOn: function () { return readBoolFlag(["clinix"], "smd_clinix", true); },
        load: function () {
          return load("clinix").then(function () {
            return (G.CLINIX && G.CLINIX !== stub && G.CLINIX.load) ? G.CLINIX.load() : true;
          });
        },
        openDeep: function (id) {
          if (!stub.isOn() || !Object.prototype.hasOwnProperty.call(DEEP_LINKS, id)) return false;
          shown(load("clinix")).then(function () {
            var real = G.CLINIX;
            if (real && real !== stub && real.openDeep) real.openDeep(id);
          }).then(null, function () { toast("CliniX could not load. Check your connection and try again."); });
          return true;
        }
      }
    });
    onSignout("clinix", function () {
      ["smd_clinix_skills_v1", "smd_clinix_pos_v1", "smd_clinix_log_v1", "smd_clinix_practicals_v1"].forEach(function (k) {
        try { G.localStorage && G.localStorage.removeItem(k); } catch (e) {}
      });
    });
  };

  STUBS.surgx = function () {
    installOpeners("surgx", ["SURGX", "SMD_SURGX"], "SURGX", {
      syncProps: {
        isOn: function () { return readBoolFlag(["surgx"], "smd_surgx", true); }
      }
    });
    // Preserve signout-fix.js confirmNoteLoss() and wipe() while SURGX is unloaded.
    if (!G.SMD_SURGX_STORE) {
      G.SMD_SURGX_STORE = {
        __lazyBoot: true,
        uid: currentUid,
        listNotes: function () {
          try {
            var raw = G.localStorage && G.localStorage.getItem("smd_surgx_notes_" + currentUid());
            var arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr : [];
          } catch (e) { return []; }
        },
        wipe: function () {
          var ls = G.localStorage;
          if (!ls) return;
          var u = currentUid(), pre = "smd_surgx_note_" + u + "_", kill = [], i, k;
          try {
            for (i = 0; i < ls.length; i++) {
              k = ls.key(i);
              if (k && (k.indexOf(pre) === 0 || k === "smd_surgx_notes_" + u || k === "smd_surgx_" + u || k === "smd_surgx_k_" + u || k === "smd_surgx_k_" + u + "_s")) {
                kill.push(k);
              }
            }
            kill.forEach(function (key) { try { ls.removeItem(key); } catch (e) {} });
          } catch (e2) {}
        }
      };
      onSignout("surgx", function () {
        if (G.SMD_SURGX_STORE && G.SMD_SURGX_STORE.__lazyBoot) G.SMD_SURGX_STORE.wipe();
      });
    }
    if (!G.SMD_SURGX_BACKUP) {
      G.SMD_SURGX_BACKUP = {
        __lazyBoot: true,
        status: function () {
          var at = 0;
          try { at = Number(G.localStorage && G.localStorage.getItem("smd_surgx_bk_at_" + currentUid())) || 0; } catch (e) { at = 0; }
          return { hasBackup: at > 0, lastBackupAt: at, lastBackupAtText: "" };
        }
      };
    }
    try {
      var sgxM = (G.location && G.location.search || "").match(/[?&]sgx=([^&]+)/);
      if (sgxM && sgxM[1] && readBoolFlag(["surgx"], "smd_surgx", true)) {
        onReady(function () { G.SURGX && G.SURGX.open(decodeURIComponent(sgxM[1])); });
      }
    } catch (e) {}
  };

  STUBS.pglog = function () {
    installOpeners("pglog", ["PGLOG", "SMD_PGLOG"], "NMC Logbook", {
      syncProps: {
        isOn: function () { return readBoolFlag(["pglog"], "smd_pglog", true); }
      }
    });
    if (!G.SMD_PGLOG_STORE) {
      G.SMD_PGLOG_STORE = {
        __lazyBoot: true,
        clearAccount: function () {
          try { G.localStorage && G.localStorage.removeItem("smd_pglog_" + currentUid()); } catch (e) {}
        }
      };
    }
    try {
      var pglM = (G.location && G.location.search || "").match(/[?&]pgl=([^&]+)/);
      if (pglM && pglM[1] && readBoolFlag(["pglog"], "smd_pglog", true)) {
        onReady(function () { G.PGLOG && G.PGLOG.open(decodeURIComponent(pglM[1])); });
      }
    } catch (e) {}
  };

  STUBS.cme = function () {
    var stub = installOpeners("cme", ["CME", "SMD_CME"], "CME tracker", {
      asyncMethods: ["quickLog"],
      bgMethods: ["recordActivity"],
      syncProps: {
        isOn: function () { return readBoolFlag(["cme"], "smd_cme", false); }
      }
    });
    onSignout("cme", function () {
      var u = currentUid();
      ["smd_cme_data_" + u, "smd_cme_k_" + u, "smd_cme_k_" + u + "_s"].forEach(function (k) {
        try { G.localStorage && G.localStorage.removeItem(k); } catch (e) {}
      });
      delIdb("smd_cme_files");
    });
    try {
      var cmeM = (G.location && G.location.search || "").match(/[?&]cmeroute=([^&]+)/);
      if (cmeM && cmeM[1] && stub.isOn()) {
        onReady(function () { G.CME && G.CME.open(decodeURIComponent(cmeM[1])); });
      }
    } catch (e) {}
  };

  STUBS.followcare = function () {
    installOpeners("followcare", ["FollowCare", "SMD_FOLLOWCARE"], "FollowCare", {
      asyncMethods: ["openEnroll", "openDetail", "maitri", "openActions"],
      syncProps: {
        enabled: function () { return readBoolFlag(["fc"], "smd_followcare", true); },
        actionsEnabled: function () { return readBoolFlag(["fc", "fcactions"], "smd_followcare_actions", true); }
      }
    });
  };

  STUBS.queue = function () {
    installOpeners("queue", ["QUEUE"], "OPD Queue", {
      bgMethods: ["refresh"]
    });
    if (!G.SMD_PATIENTREG) {
      var regStub = {
        __lazyBoot: true,
        open: function () {
          var args = arguments;
          return shown(load("queue")).then(function () {
            var real = G.SMD_PATIENTREG;
            if (real && real !== regStub && real.open) return real.open.apply(real, args);
            throw new Error("Patient check-in did not start");
          }).then(null, function () { toast("Patient check-in could not load. Check your connection and try again."); });
        }
      };
      G.SMD_PATIENTREG = regStub;
    }
    try {
      if (/[?&]queue=1\b/.test((G.location && G.location.search) || "")) {
        var qOn = (G.SMD_QUEUE_FLAGS && G.SMD_QUEUE_FLAGS.on) ? G.SMD_QUEUE_FLAGS.on() : readBoolFlag(["q"], "smd_opd_queue", true);
        if (qOn) onReady(function () { G.QUEUE && G.QUEUE.open(); });
      }
    } catch (e) {}
  };

  STUBS.clinic = function () {
    installOpeners("clinic", ["SMD_CLINIC"], "My Clinic", {
      syncProps: {
        flagOn: function () { return readBoolFlag(["clinic"], "smd_personal_clinic", true); }
      }
    });
    if (!G.SMD_SHARED) {
      var sharedStub = {
        __lazyBoot: true,
        flagOn: function () { return readBoolFlag(["shared"], "smd_shared_clinic", false); },
        open: function () {
          var args = arguments;
          return shown(load("clinic")).then(function () {
            var real = G.SMD_SHARED;
            if (real && real !== sharedStub && real.open) return real.open.apply(real, args);
            throw new Error("Shared Clinic did not start");
          }).then(null, function () { toast("Shared Clinic could not load. Check your connection and try again."); });
        },
        close: function () {}
      };
      G.SMD_SHARED = sharedStub;
    }
    try {
      if (/[?&]shared=1\b/.test((G.location && G.location.search) || "")) {
        onReady(function () { G.SMD_SHARED && G.SMD_SHARED.open(); });
      }
    } catch (e) {}
  };

  function block(name, srcs, opts) {
    if (!modOn(name) || !STUBS[name]) {
      writeTags(srcs);
      return;
    }
    opts = opts || {};
    mods[name] = {
      name: name,
      srcs: srcs.slice(),
      deps: opts.deps ? opts.deps.slice() : [],
      css: opts.css ? opts.css.slice() : [],
      onLoad: opts.onLoad || null,
      loading: null,
      loaded: false
    };
    deferredFiles += srcs.length;
    try { STUBS[name](); } catch (e) {}
  }

  function stats() {
    var keys = Object.keys(mods), loaded = 0, i;
    for (i = 0; i < keys.length; i++) if (mods[keys[i]].loaded) loaded++;
    return { on: ON, modules: keys, lazyCount: keys.length, loadedCount: loaded, deferredFiles: deferredFiles };
  }

  G.SMD_LAZY_BOOT = {
    on: ON,
    enabled: function () { return ON; },
    modOn: modOn,
    block: block,
    load: load,
    open: openWith,
    isLazy: function (n) { return !!mods[n]; },
    loaded: function (n) { return !mods[n] || mods[n].loaded; },
    stats: stats,
    _mods: mods,
    _stubs: STUBS
  };
})(typeof window !== "undefined" ? window : this);
