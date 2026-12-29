/* lazy-boot.js - smd_lazy_boot: load feature module scripts on first open, not at app launch. ES5.
 * Loaded WITHOUT defer in <head>, right after fastup-lazy.js, before any module block.
 *
 * Flag: smd_lazy_boot (DEFAULT ON since owner 2026-12-13; ?lazyboot=0 turns it off).
 *   ?lazyboot=1|0 or ?smd_lazy_boot=1|0 overrides localStorage.smd_lazy_boot ("1"|"0").
 *   Per-module kill switch: localStorage smd_lazy_boot_<name> = "0" or ?lazyboot_<name>=0
 *   (that module loads eagerly at boot again).
 *
 * When OFF (?lazyboot=0): SMD_LAZY_BOOT.block(name, srcs) document.write()s the exact same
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

  // Default ON for people (owner 2026-12-13). Headless/automated browsers (CI harnesses that call module
  // internals at page load) default OFF; an explicit ?lazyboot= or localStorage value always wins.
  var FLAG = readFlag(["lazyboot", "smd_lazy_boot"], "smd_lazy_boot");
  var AUTOMATED = false;
  try { AUTOMATED = !!(G.navigator && (G.navigator.webdriver || /HeadlessChrome/.test(G.navigator.userAgent || ""))); } catch (e3) {}
  var ON = FLAG === null ? !AUTOMATED : FLAG === "1";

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
      runAfterLoad(name);
    }, function (e) {
      m.loading = null;
      throw e;
    });
    return m.loading;
  }

  // name: the module, so the cover shows the loader that fits it (smd-loader.js MODULE_KIND).
  function shown(p, name) {
    try {
      return (G.SMD_LOADER && G.SMD_LOADER.during) ? G.SMD_LOADER.during(p, name) : p;
    } catch (e) { return p; }
  }

  function toast(msg) {
    try {
      if (G.toast) G.toast(msg);
      else if (G.SMD_TOAST && G.SMD_TOAST.show) G.SMD_TOAST.show(msg);
    } catch (e) {}
  }

  function openWith(name, fn, label) {
    return shown(load(name), name).then(function () {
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
    function forward(method, useLoader, targetGlobal) {
      var gname = targetGlobal || primary;
      var fn = function () {
        var args = arguments;
        var p = load(mod);
        if (useLoader) p = shown(p, mod);
        return p.then(function () {
          var real = G[gname];
          // lazyparity1: a module may fill in the stub object itself (atlas.js: G.ATLAS = G.ATLAS || {}), and an alias
          // global the real code never defines (SMD_FUNDX, SMD_FOLLOWCARE) stays the stub; use the real method either way.
          if (real === stub && G[primary] && G[primary] !== stub) real = G[primary];
          var m = real && real[method];
          if (typeof m === "function" && m !== fn && !(m.__lbForward)) {
            return m.apply(real, args);
          }
          throw new Error(label + " did not start");
        }).then(null, function (err) {
          if (useLoader) toast(label + " could not load. Check your connection and try again.");
          else throw err;
        });
      };
      fn.__lbForward = true;
      return fn;
    }
    stub.open = forward((extra && extra.primaryMethod) || "open", true);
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

  function installSub(mod, globalName, methods, label, syncProps) {
    if (G[globalName]) return G[globalName];
    var stub = {
      __lazyBoot: true,
      isOpen: function () { return false; },
      close: function () {}
    };
    (methods || ["open"]).forEach(function (m) {
      stub[m] = function () {
        var args = arguments;
        return shown(load(mod), mod).then(function () {
          var real = G[globalName];
          if (real && real !== stub && typeof real[m] === "function") {
            return real[m].apply(real, args);
          }
          throw new Error(label + " did not start");
        }).then(null, function () {
          toast(label + " could not load. Check your connection and try again.");
        });
      };
    });
    if (syncProps) {
      Object.keys(syncProps).forEach(function (k) { stub[k] = syncProps[k]; });
    }
    G[globalName] = stub;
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
        // A topic from PrepNucleus (clinix-bridge.js), before CliniX has loaded this session.
        openTopic: function (id, o) {
          if (!stub.isOn() || !id) return false;
          shown(load("clinix"), "clinix").then(function () {
            var real = G.CLINIX;
            if (real && real !== stub && real.openTopic) real.openTopic(id, o);
          }).then(null, function () { toast("CliniX could not load. Check your connection and try again."); });
          return true;
        },
        openDeep: function (id) {
          if (!stub.isOn() || !Object.prototype.hasOwnProperty.call(DEEP_LINKS, id)) return false;
          shown(load("clinix"), "clinix").then(function () {
            var real = G.CLINIX;
            if (real && real !== stub && real.openDeep) real.openDeep(id);
          }).then(null, function () { toast("CliniX could not load. Check your connection and try again."); });
          return true;
        }
      }
    });
    onSignout("clinix", function () {
      ["smd_clinix_skills_v1", "smd_clinix_pos_v1", "smd_clinix_log_v1", "smd_clinix_practicals_v1", "smd_clinix_habit_v1", "smd_clinix_hs_v1", "smd_clinix_rs_v1"].forEach(function (k) {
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
          return shown(load("queue"), "queue").then(function () {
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
          return shown(load("clinic"), "clinic").then(function () {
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

  /* ---- Wave 2 module stubs (heavy clinical & infra modules) ---- */

  STUBS.ward = function () {
    installOpeners("ward", ["WARD"], "Inpatient ward");
    installSub("ward", "DISCHARGE", ["open"], "Discharge summary");
  };

  STUBS.icu = function () {
    installOpeners("icu", ["ICU"], "ICU", {
      asyncMethods: [
        "handleJoinUrl", "resume", "openLabWatch", "openDischarge", "ingestReferral",
        "openUnits", "openWard", "selectUnitByKey", "addWardPatientToRoster",
        "ingestFromWard", "ingestWardHistory", "ingestWardImaging", "beginPatientImport"
      ],
      syncProps: {
        curView: function () { return null; },
        state: function () { return null; },
        listPatients: function () { return []; }
      }
    });
    asyncProxy("icu", "ICU", ["listCasesForMyCases"]);
    try {
      if (/[?&]icujoin=[^&]+/.test((G.location && G.location.search) || "")) {
        onReady(function () { load("icu"); });
      }
    } catch (e) {}
  };

  STUBS.onco_dose = function () {};

  STUBS.opd_emr = function () {
    installOpeners("opd_emr", ["OPDEMR"], "Patient EMR", {
      primaryMethod: "openProfile",
      asyncMethods: ["openProfile"],
      syncProps: { _state: function () { return null; } }
    });
  };

  STUBS.onco = function () {
    installOpeners("onco", ["SMD_ONCOHOME"], "ONCQIS", {
      syncProps: { foreground: function () {} }
    });
    installSub("onco", "SMD_ONCOTREE", ["open"], "OncoTree");
    installSub("onco", "SMD_ONCOSTAGING", ["openList", "open"], "Cancer Staging");
    installSub("onco", "SMD_PROTOSHEET", ["open"], "Oncology Protocol");
    installSub("onco", "SMD_PROTOMAKER", ["open"], "Protocol Maker");
    try {
      if (/[?&]oncohome=1\b/.test((G.location && G.location.search) || "") && readBoolFlag(["oncohome"], "smd_onco_home", false)) {
        onReady(function () { G.SMD_ONCOHOME && G.SMD_ONCOHOME.open(); });
      }
    } catch (e) {}
  };

  STUBS.calculators = function () {
    // Calculators other files add with MEDCALC.register (the neonatal scores) are kept here and handed to the real
    // MEDCALC when it loads, so they stay in search and the calculator list (lazyparity1).
    var pendingCalcs = [];
    installOpeners("calculators", ["MEDCALC"], "Calculators", {
      primaryMethod: "openList",
      asyncMethods: ["openList", "open"],
      syncProps: {
        register: function (c) {
          if (!c || !c.id) return false;
          for (var i = 0; i < pendingCalcs.length; i++) if (pendingCalcs[i].id === c.id) return false;
          pendingCalcs.push(c);
          try { G.MEDCALC._calcs.push(c); } catch (e) {}
          return true;
        },
        _calcs: [],
        list: function () { return []; },
        get: function () { return null; },
        find: function () { return null; },
        run: function () { return null; }
      }
    });
    whenLoaded("calculators", function () {
      var M = G.MEDCALC;
      if (!M || M.__lazyBoot || typeof M.register !== "function") return;
      pendingCalcs.forEach(function (c) { try { M.register(c); } catch (e) {} });
      pendingCalcs = [];
    });
  };

  STUBS.drugs_ddi = function () {
    installOpeners("drugs_ddi", ["MEDDRUGS"], "Drug Interactions", {
      primaryMethod: "openList",
      asyncMethods: ["openList", "openInteractions"],
      syncProps: {
        _list: [],
        searchIndex: function () { return []; },
        isKnownGeneric: function () { return false; },
        findByName: function () { return null; },
        match: function () { return []; }
      }
    });
    installSub("drugs_ddi", "MEDLIST", ["open"], "Medication list");
    if (!G.INTERACTIONS) {
      G.INTERACTIONS = { __lazyBoot: true, checkInteractions: function () { return null; } };
    }
  };

  STUBS.rx = function () {
    installOpeners("rx", ["SMD_RX"], "Prescription pad", {
      asyncMethods: ["open", "openPad", "openVerify"],
      syncProps: { getClinic: function () { return {}; } }
    });
    installSub("rx", "SMD_RXCHOICE_UI", ["open"], "RxChoice", {
      available: function () { return false; }
    });
    installSub("rx", "SMD_WA_SHARE", ["openConfirm", "shareHtmlPdf"], "WhatsApp Share", {
      on: function () { return readBoolFlag(["washare"], "smd_wa_share", false); }
    });
  };

  STUBS.voice = function () {
    installOpeners("voice", ["SMD_VOICE"], "Voice intake", {
      primaryMethod: "openDialog",
      asyncMethods: ["openDialog"],
      syncProps: {
        available: function () { return {}; }
      }
    });
  };

  STUBS.workspaces = function () {
    var WS_REG = [
      { id: "internal_medicine", name: "Internal Medicine" },
      { id: "surgery", name: "Surgery" },
      { id: "ent", name: "ENT" },
      { id: "ophthalmology", name: "Ophthalmology" },
      { id: "obstetrics_gynaecology", name: "Obstetrics & Gynaecology" },
      { id: "urology", name: "Urology" },
      { id: "dentistry_omfs", name: "Dentistry / OMFS" },
      { id: "paediatrics", name: "Paediatrics" }
    ];
    function wsActive() {
      try {
        var one = G.sessionStorage && G.sessionStorage.getItem("smd_ws_oneshot");
        if (one) return one;
      } catch (e) {}
      try {
        var raw = G.localStorage && G.localStorage.getItem("stewardmd_ws_" + currentUid());
        var p = raw ? JSON.parse(raw) : null;
        return (p && p.defaultClinicalWorkspace) || "internal_medicine";
      } catch (e2) { return "internal_medicine"; }
    }
    function wsStartActiveCase() {
      if (wsActive() === "internal_medicine") return false;
      openWith("workspaces", function () {
        if (G.SMD_WS && !G.SMD_WS.__lazyBoot && G.SMD_WS.startActiveCase) G.SMD_WS.startActiveCase();
      }, "Workspaces");
      return true;
    }
    installOpeners("workspaces", ["SMD_WS"], "Workspaces", {
      asyncMethods: ["openInCase", "openSpecialty"],
      syncProps: {
        active: wsActive,
        registry: WS_REG,
        startActiveCase: wsStartActiveCase,
        suggest: function () { return null; }
      }
    });
  };

  STUBS.specialty_kits = function () {
    var KIT_LABELS = {
      obgyn: "Obstetrics & Gynaecology", paediatrics: "Paediatrics", orthopaedics: "Orthopaedics",
      emergency: "Emergency Medicine", ophthalmology: "Ophthalmology", ent: "ENT",
      dermatology: "Dermatology", psychiatry: "Psychiatry", dental: "Dentistry & OMFS",
      anaesthesia: "Anaesthesia & Critical Care", "general-surgery": "General Surgery",
      cardiology: "Cardiology", pulmonology: "Pulmonology", neurology: "Neurology",
      "nephrology-urology": "Nephrology & Urology", "diabetes-endocrine": "Diabetes & Endocrinology",
      "gastro-hepatology": "Gastroenterology & Hepatology", rheumatology: "Rheumatology",
      geriatrics: "Geriatrics", palliative: "Palliative Care", rehabilitation: "Rehabilitation",
      "community-medicine": "Community & Family Medicine", forensic: "Forensic Medicine",
      "cancer-screening": "Oncology & Screening"
    };
    function mySpec() {
      try { return (G.localStorage && G.localStorage.getItem("smd_my_specialty")) || ""; } catch (e) { return ""; }
    }
    function myLbl() {
      var id = mySpec();
      return id ? (KIT_LABELS[id] || id) : "";
    }
    installOpeners("specialty_kits", ["SMD_KITS"], "Specialty Kits", {
      asyncMethods: ["openHostSheet"],
      bgMethods: ["loadKits", "loadGrowth"],
      syncProps: {
        on: function () { return (G.SMD_KITS_FLAGS && G.SMD_KITS_FLAGS.on) ? G.SMD_KITS_FLAGS.on() : readBoolFlag(["kits"], "smd_specialty_kits", true); },
        mySpecialty: mySpec,
        myLabel: myLbl,
        GROWTH_V: "g1"
      }
    });
  };

  STUBS.clinical_docs = function () {
    installOpeners("clinical_docs", ["SMD_DOCS"], "Clinical Documents");
  };

  STUBS.review_desk = function () {
    installOpeners("review_desk", ["SMD_REVIEW"], "Review Desk", {
      asyncMethods: ["openBulletins"]
    });
  };

  STUBS.bulletins = function () {
    if (!G.SMD_BULLETINS) {
      G.SMD_BULLETINS = {
        __lazyBoot: true,
        html: function () { return ""; },
        flagOn: function () { return readBoolFlag(["bulletins"], "smd_kb_bulletins", true); }
      };
    }
    if (!G.SMD_BULLETINS_DESK) {
      G.SMD_BULLETINS_DESK = {
        __lazyBoot: true,
        probe: function () {
          return load("bulletins").then(function () {
            return (G.SMD_BULLETINS_DESK && !G.SMD_BULLETINS_DESK.__lazyBoot && G.SMD_BULLETINS_DESK.probe)
              ? G.SMD_BULLETINS_DESK.probe()
              : false;
          }, function () { return false; });
        },
        html: function () { return ""; },
        pendingTotal: function () { return 0; },
        reset: function () {}
      };
    }
  };

  STUBS.mail = function () {
    var OWNERS = ["drmanojkurmana@gmail.com", "mkkmanojkumar0@gmail.com", "kdiwakar45@gmail.com"];
    function mailEnabled() {
      if (!readBoolFlag(["mail"], "smd_mail", true)) return false;
      try {
        var u = G.SMD_AUTH && G.SMD_AUTH.currentUser;
        var em = String((u && u.email) || "").toLowerCase();
        return OWNERS.indexOf(em) >= 0;
      } catch (e) { return false; }
    }
    var stub = installOpeners("mail", ["SMD_MAIL"], "Mail", {
      syncProps: {
        enabled: mailEnabled,
        checkUnread: function () {
          if (!mailEnabled()) return Promise.resolve(0);
          return load("mail").then(function () {
            return (G.SMD_MAIL && G.SMD_MAIL !== stub && G.SMD_MAIL.checkUnread) ? G.SMD_MAIL.checkUnread() : 0;
          }, function () { return 0; });
        }
      }
    });
  };

  STUBS.kits_share = function () {
    var stub = installOpeners("kits_share", ["SMD_SHARE"], "Colleagues", {
      primaryMethod: "openInbox",
      asyncMethods: ["openInbox", "openAdd"],
      syncProps: {
        openFromPush: function (d) {
          if (!readBoolFlag(["share"], "smd_kits_share", true) || !d) return false;
          shown(load("kits_share"), "kits_share").then(function () {
            var real = G.SMD_SHARE;
            if (real && real !== stub && real.openFromPush) real.openFromPush(d);
          }).then(null, function () { toast("Colleagues could not load. Check your connection and try again."); });
          return true;
        }
      }
    });
  };

  STUBS.dose_calc = function () {
    installOpeners("dose_calc", ["SMD_DOSECALC"], "Dose Calculator");
    installSub("dose_calc", "SMD_RENAL_DOSE", ["open"], "Renal Dose");
  };

  STUBS.adult_ref = function () {
    installOpeners("adult_ref", ["SMD_ADULT_REF"], "Adult normal values");
  };

  STUBS.govschemes = function () {
    installOpeners("govschemes", ["SMD_GOVSCHEMES"], "Scheme Search");
  };

  STUBS.electrolytes = function () {
    installOpeners("electrolytes", ["ELYTE"], "Electrolyte correction");
  };

  /* Knowledge Library tabs owned by lazy modules (kbtabs1). ipathway.js and kb-protocols.js each add their own
   * tab button to the Knowledge Library strip when they load. With lazy boot on, nothing loaded them until the
   * tab was tapped, and the tab never appeared, so iPathway and Protocols vanished (2026-12-13 to 2026-12-20).
   * This adds the same buttons, in the same places, while the module is still a stub; a tap loads the module
   * and opens it. Once loaded, the module's own ensureTab finds the button and takes over its clicks. */
  var kbTabDefs = [];
  var kbTabWired = false;
  var refTries = 0;
  function kbTabsFill() {
    var body = D && D.getElementById("sbrefBody"); if (!body) return false;
    var tabs = body.querySelector(".sbref-tabs"); if (!tabs) return true;
    kbTabDefs.forEach(function (t) {
      if (!G[t.global] || !G[t.global].__lazyBoot) return;        // real module loaded: it owns its tab
      if (t.on && !t.on()) return;
      if (tabs.querySelector("[" + t.attr + "]")) return;
      var b = D.createElement("button");
      b.type = "button"; b.className = "sbref-tab"; b.setAttribute(t.attr, "");
      b.innerHTML = t.html();
      var first = tabs.firstElementChild;
      if (t.afterFirst && first && first.nextSibling) tabs.insertBefore(b, first.nextSibling); else tabs.appendChild(b);
      tabs.classList.add("kbp-5");
    });
    var sc = tabs.scrollWidth > tabs.clientWidth + 1;
    tabs.classList.toggle("can-scroll", sc);
    return true;
  }
  function kbTab(def) {
    kbTabDefs.push(def);
    if (kbTabWired || !D || typeof D.addEventListener !== "function" || typeof D.getElementById !== "function") return;
    kbTabWired = true;
    D.addEventListener("click", function (e) {
      var t = e.target; if (!t || !t.closest) return;
      for (var i = 0; i < kbTabDefs.length; i++) {
        var d = kbTabDefs[i], stub = G[d.global];
        if (stub && stub.__lazyBoot && t.closest("[" + d.attr + "]")) { e.preventDefault(); stub.open(); return; }
      }
    });
    // A deep link, search hit or tab button that calls SB.openRef("ipathway" | "protocols") before the module
    // loaded would reach app.js, which has no such page. Route it to the stub, which loads and opens the module.
    (function wrapRef() {
      var SB = G.SB;
      if (!SB || typeof SB.openRef !== "function") { if (refTries++ < 120) setTimeout(wrapRef, 250); return; }
      if (SB.__smdLbKbWrapped) return;
      var orig = SB.openRef;
      SB.__smdLbKbWrapped = true;
      SB.openRef = function (tab) {
        for (var i = 0; i < kbTabDefs.length; i++) {
          var d = kbTabDefs[i], stub = G[d.global];
          if (d.ref === tab && stub && stub.__lazyBoot && (!d.on || d.on())) { stub.open(); return; }
        }
        return orig.apply(this, arguments);
      };
    })();
    var tries = 0;
    (function wire() {
      var body = D.getElementById("sbrefBody");
      if (!body || !G.MutationObserver) { if (tries++ < 120) setTimeout(wire, 250); return; }
      new G.MutationObserver(function () { try { kbTabsFill(); } catch (e) {} }).observe(body, { childList: true });
      try { kbTabsFill(); } catch (e2) {}
    })();
  }

  STUBS.ipathway = function () {
    installOpeners("ipathway", ["SMD_IPATHWAY"], "Interactive pathways");
    try { kbTab({ global: "SMD_IPATHWAY", ref: "ipathway", attr: "data-ip-tab", afterFirst: true, html: function () { return "iPathway"; } }); } catch (e) {}
  };

  STUBS.kb_protocols = function () {
    installOpeners("kb_protocols", ["SMD_KBPROTO"], "Clinical Protocols", {
      bgMethods: ["loadIndex", "loadProtocol"],
      syncProps: {
        index: function () { return null; }
      }
    });
    try {
      kbTab({
        global: "SMD_KBPROTO", ref: "protocols", attr: "data-kbp-tab",
        on: function () { try { return !G.SMD_KBPROTO_FLAGS || G.SMD_KBPROTO_FLAGS.on(); } catch (e) { return true; } },
        html: function () { var i = ""; try { i = (G.ICONS && G.ICONS.get) ? G.ICONS.get("list") : ""; } catch (e) {} return i + " Protocols"; }
      });
    } catch (e) {}
  };

  STUBS.fig_viewer = function () {
    installSub("fig_viewer", "SMD_FIG", ["openFig"], "Interactive figures", {
      matchText: function () { return []; },
      forArticle: function () { return []; }
    });
    installSub("fig_viewer", "SMD_ILEARN", ["render"], "Interactive Learn");
    installOpeners("fig_viewer", ["SMD_IMGLIB"], "Image Library", {
      syncProps: {
        enabled: function () { return readBoolFlag(["imglib"], "smd_imglib", true); },
        redrawFigsOn: function () { return readBoolFlag(["redrawfigs"], "smd_redraw_figs", true); },
        redrawLinksFor: function (bucket, id) {
          if (!readBoolFlag(["redrawfigs"], "smd_redraw_figs", true)) return Promise.resolve([]);
          return load("fig_viewer").then(function () {
            return G.SMD_IMGLIB && G.SMD_IMGLIB.redrawLinksFor ? G.SMD_IMGLIB.redrawLinksFor(bucket, id) : [];
          }, function () { return []; });
        }
      }
    });
    asyncProxy("fig_viewer", "SMD_IMGLIB", ["inline", "strip"]);
  };

  STUBS.icd = function () {
    installOpeners("icd", ["SMD_ICD"], "ICD Search", {
      asyncMethods: ["openCode", "pick"],
      bgMethods: ["localSearch"]
    });
  };

  STUBS.antibiogram = function () {
    installOpeners("antibiogram", ["ABG"], "Antibiogram");
  };

  STUBS.onboard = function () {
    installOpeners("onboard", ["SMD_TOUR"], "App tour", {
      primaryMethod: "start",
      asyncMethods: ["start", "replay", "welcome", "app", "icu", "guide"],
      syncProps: {
        maybeAuto: function () {}
      }
    });
    if (!G.SMD_OB2) {
      G.SMD_OB2 = {
        __lazyBoot: true,
        preActive: function () { return false; },
        active: function () { return false; },
        returning: function () { return true; }
      };
    }
    onSignout("onboard", function () {
      ["smd_ob2_pre_done", "smd_ob2_pre_v1", "smd_ob2_returning"].forEach(function (k) {
        try { G.localStorage && G.localStorage.removeItem(k); } catch (e) {}
      });
      try { G.sessionStorage && G.sessionStorage.removeItem("smd_ob2_pre_done"); } catch (e) {}
    });
  };

  function isReturningUser() {
    try {
      return !!(G.localStorage && (G.localStorage.getItem("stewardmd_account") || G.localStorage.getItem("stewardmd_guest_used")));
    } catch (e) { return false; }
  }

  /* lazyparity1: modules whose functions other screens call synchronously while they render (the drug page's
   * renal dose and dose calculator buttons, the Home dose tile check) load at boot, as before 2026-12-13. */
  var EAGER = { dose_calc: true };

  function block(name, srcs, opts) {
    if (!modOn(name) || !STUBS[name] || EAGER[name]) {
      writeTags(srcs);
      return;
    }
    if (name === "onboard") {
      var q = ""; try { q = (G.location && G.location.search) || ""; } catch (e) {}
      if (!isReturningUser() || /[?&](?:tour|ob2)=1\b/.test(q)) {
        writeTags(srcs);
        return;
      }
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

  /* lazyparity1: nothing is sacrificed for a faster start.
   * - whenLoaded(name, fn): run fn once a lazy module's real code is in (at once if it already is, or was never lazy).
   * - asyncProxy: a few promise-returning methods that other screens call (Knowledge Base pictures, My Cases' ICU
   *   list) load their module and answer, instead of being missing on the stub.
   * - Idle preload: once the first screen is up and the phone is idle, every lazy module loads in the background, one
   *   at a time, so every function other screens look for (ICU in My Cases and Connect EMR, voice and WhatsApp rows in
   *   Settings, digest counts, watch rounds) is there within seconds of launch, exactly as before lazy boot.
   *   Kill switch: ?lazyidle=0 or localStorage smd_lazy_idle = "0" (modules then load only on first open). */
  var afterLoad = {};
  function whenLoaded(name, fn) {
    var m = mods[name];
    if (!m || m.loaded) { try { fn(); } catch (e) {} return; }
    (afterLoad[name] = afterLoad[name] || []).push(fn);
  }
  function runAfterLoad(name) {
    var l = afterLoad[name]; if (!l) return;
    delete afterLoad[name];
    l.forEach(function (fn) { try { fn(); } catch (e) {} });
  }
  function asyncProxy(mod, globalName, methods) {
    var stub = G[globalName];
    if (!stub || !stub.__lazyBoot) return;
    methods.forEach(function (meth) {
      if (typeof stub[meth] === "function") return;
      stub[meth] = function () {
        var args = arguments;
        return load(mod).then(function () {
          var real = G[globalName];
          if (real && !real.__lazyBoot && typeof real[meth] === "function") return real[meth].apply(real, args);
          return undefined;
        });
      };
    });
  }
  var IDLE_FIRST = ["dose_calc", "fig_viewer", "calculators", "drugs_ddi", "icu", "voice", "rx", "kits_share", "followcare", "queue", "clinic", "kb_protocols", "ipathway"];
  var IDLE_SKIP = { onboard: true };
  function idleOn() {
    return ON && readFlag(["lazyidle", "smd_lazy_idle"], "smd_lazy_idle") !== "0";
  }
  function idlePreload() {
    if (!idleOn()) return;
    var order = IDLE_FIRST.filter(function (n) { return mods[n]; });
    Object.keys(mods).forEach(function (n) { if (order.indexOf(n) < 0) order.push(n); });
    order = order.filter(function (n) { return !IDLE_SKIP[n]; });
    var i = 0;
    function idle(fn) {
      if (typeof G.requestIdleCallback === "function") G.requestIdleCallback(fn, { timeout: 2000 });
      else setTimeout(fn, 250);
    }
    function next() {
      if (i >= order.length) return;
      var n = order[i++];
      var m = mods[n];
      if (!m || m.loaded) { idle(next); return; }
      load(n).then(function () { idle(next); }, function () { idle(next); });
    }
    idle(next);
  }
  if (G.addEventListener) {
    G.addEventListener("load", function () { setTimeout(idlePreload, 2500); });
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
    whenLoaded: whenLoaded,
    stats: stats,
    _mods: mods,
    _stubs: STUBS
  };
})(typeof window !== "undefined" ? window : this);
