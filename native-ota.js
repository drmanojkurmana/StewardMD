/* StewardMD — OTA update client (native-ota.js / window.SMD_OTA). Phase 2.
 *
 * Implements the window.SMD_OTA contract home.js's Settings page has been carrying dormant since
 * before the 1 Aug teardown ({available,isAuto,setAuto,currentVersion,check,install}), PLUS a
 * proactive banner (the PUBG/Duolingo pattern the owner asked for) on top of it. Talks to the
 * Phase 1 server (functions/api/ota/[[path]].js) and the @capgo/capacitor-updater plugin.
 *
 * SAFE BY CONSTRUCTION WHILE THE PLUGIN ISN'T THERE YET: `plugin()` returns null until the owner
 * runs `npm install && npx cap sync` and rebuilds natively (the one release Phase 3 needs). Until
 * then every method here degrades to "no update" / a no-op — this file ships inert.
 *
 * Two safety rules carried straight from the 1 Aug incident (see vault/modules/OTA Updates.md):
 *   1. notifyAppReady() fires on EVERY launch, before anything else here runs. Skipping it makes
 *      the plugin auto-rollback — its own footgun, unrelated to the server design but just as real.
 *   2. When the server says the kill switch is on, THIS DEVICE reverts to the builtin bundle via
 *      reset() — the kill switch is enforced here, not just displayed. A device that already
 *      applied a bad release must not sit on it because nobody happened to reopen the admin console.
 *
 * Nothing here ever calls set()/next() without either an explicit user tap (install()) or the
 * user's own opt-in "Automatic updates" toggle (isAuto()) — never silently, matching "full user
 * and my control".
 */
(function () {
  "use strict";
  function isNative() { try { return !!window.SMD_IS_NATIVE; } catch (e) { return false; } }
  function plugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorUpdater) || null; } catch (e) { return null; } }
  function appPlugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) || null; } catch (e) { return null; } }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  var API_BASE = ""; try { API_BASE = window.SMD_API_BASE || ""; } catch (e) {}

  var VKEY = "smd_ota_version", AUTOKEY = "smd_ota_auto", LASTCHECK = "smd_ota_lastcheck";
  function myVersion() { try { return parseInt(localStorage.getItem(VKEY) || "0", 10) || 0; } catch (e) { return 0; } }
  function setMyVersion(v) { try { localStorage.setItem(VKEY, String(v)); } catch (e) {} }
  /* Owner 2026-12-05: "ON OTA BY DEFAULT FOR ALL PHONE AND SHOULD START AUTO DOWNLOAD UNLESS STOPPED ONCE OPENED".
   * Automatic updates are on unless the doctor turns them off in Settings ("0"). Every phone is switched on once
   * (smd_ota_auto_mig1), so an older "0" does not keep a phone behind; after that the Settings choice is respected. */
  try { if (!localStorage.getItem("smd_ota_auto_mig1")) { if (localStorage.getItem(AUTOKEY) === "0") localStorage.removeItem(AUTOKEY); localStorage.setItem("smd_ota_auto_mig1", "1"); } } catch (e) {}
  function isAuto() { try { return localStorage.getItem(AUTOKEY) !== "0"; } catch (e) { return true; } }
  /* A DOWNLOADED UPDATE WAITS FOR A YES (owner 2026-12-18: "When automatic updates are on they should be automatically
   * downloaded in background once app is open and ask can we restart to use new version before restart").
   * The automatic download used to end in next(). The updater applies a next() bundle on its own the moment the app goes
   * to the background (CapacitorUpdaterPlugin.appMovedToBackground -> installNext), so the screen reloaded under the
   * doctor without a word. Now the download only stores the bundle and remembers it here; the app then asks
   * "Restart now / Later". Restart now applies it with set(). Later leaves it for the next time the app starts, when
   * applyReadyAtLaunch() switches to it before anything is on screen. */
  var READYKEY = "smd_ota_ready", LATERKEY = "smd_ota_later_at", LATERN = "smd_ota_later_n";
  function readyGet() { try { var r = JSON.parse(localStorage.getItem(READYKEY) || "null"); return r && r.id && r.version ? r : null; } catch (e) { return null; } }
  function readySet(r) { try { localStorage.setItem(READYKEY, JSON.stringify(r)); } catch (e) {} }
  function readyClear() { try { localStorage.removeItem(READYKEY); localStorage.removeItem(LATERKEY); localStorage.removeItem(LATERN); } catch (e) {} }
  function setAuto(on) { try { localStorage.setItem(AUTOKEY, on ? "1" : "0"); } catch (e) {} }

  // Native build number (the store-release version), NOT the OTA bundle version — used only for
  // the server's minNativeBuild gate. @capacitor/app is already a dependency; matches the exact
  // pattern remote-config.js already uses for this.
  function nativeBuild() {
    return new Promise(function (resolve) {
      var A = appPlugin();
      if (!A || !A.getInfo) { resolve(0); return; }
      A.getInfo().then(function (i) { resolve(Number(i && i.build) || 0); }, function () { resolve(0); });
    });
  }

  // notifyAppReady EVERY launch, before anything else. Fire-and-forget — a missing/broken plugin
  // must never block app boot.
  /* THE UPDATER IS THE TRUTH, NOT LOCALSTORAGE. install() saved the new version number in the .then()
   * AFTER set() - but set() reloads the WebView into the new bundle at once, so that line usually
   * never ran. The phone then booted bundle 132, still remembered 131, showed "4.9", told the server
   * it was on 131, was offered 132 again, and the doctor installed it again, for ever (owner's Pixel 9,
   * 2026-09-25: running 132, saved 131). Every launch now reads the running bundle from the plugin and
   * rewrites the saved number; check() waits for that so it never asks with a stale version. */
  var _truth = Promise.resolve();
  function reconcileVersion() {
    var p = plugin();
    if (!p || !p.current) return Promise.resolve();
    return Promise.resolve(p.current()).then(function (c) {
      var b = (c && c.bundle) || {};
      if (!b.id || b.id === "builtin") { setMyVersion(0); return; }
      var n = parseInt(b.version, 10);
      if (n > 0) setMyVersion(n);
    }, function () {});
  }
  // Is this bundle still stored on the phone, and not marked failed? Resolves the plugin's record or null.
  function storedBundle(id) {
    var p = plugin();
    if (!p || !p.list || !id) return Promise.resolve(null);
    return Promise.resolve(p.list()).then(function (r) {
      var b = ((r && r.bundles) || []).filter(function (x) { return x && x.id === id; })[0];
      return b && !DOOMED_STATUS[String(b.status || "").toLowerCase()] ? b : null;
    }, function () { return null; });
  }
  /* The app has just started (or reloaded) and an update the doctor chose "Later" for is waiting: switch to it now,
   * before they are in the middle of anything. Two failed starts of the same bundle (the updater rolls back a bundle
   * that never reports ready) and it is dropped, so a bad bundle can never loop the app. */
  var _applying = false, _applyingT = null;
  // set() reloads the app; if it ever resolves without doing so, stop holding the question back after 20 s.
  function markApplying() { _applying = true; try { clearTimeout(_applyingT); } catch (e) {} _applyingT = setTimeout(function () { _applying = false; }, 20000); }
  function applyReadyAtLaunch() {
    var r = readyGet(), p = plugin();
    if (!r || !p || !p.set) return;
    if (myVersion() >= Number(r.version) || (r.tries || 0) >= 2) { readyClear(); return; }
    storedBundle(r.id).then(function (b) {
      if (!b) { readyClear(); return; }
      r.tries = (r.tries || 0) + 1; readySet(r);
      markApplying();
      Promise.resolve(p.set({ id: r.id })).then(null, function () { _applying = false; });
    });
  }
  (function callAppReady() {
    if (!isNative()) return;
    var p = plugin();
    if (p && p.notifyAppReady) { try { p.notifyAppReady().catch(function () {}); } catch (e) {} }
    _truth = reconcileVersion();
    _truth.then(applyReadyAtLaunch);
    // Reclaim space from bundles nothing will load again — well after launch, never blocking it.
    setTimeout(function () { try { purgeOld(); } catch (e) {} }, 8000);
  })();

  /* Headers for /api/ota/check: App Check (attested device) + Firebase ID token when signed in.
   * Fail-open — missing either just omits that header so old builds and browsers keep working
   * while OTA_ENFORCE is still off. */
  function otaCheckHeaders() {
    var appTok = Promise.resolve(null);
    try {
      if (window.SMD_APPCHECK && typeof window.SMD_APPCHECK.getToken === "function") {
        appTok = window.SMD_APPCHECK.getToken().catch(function () { return null; });
      }
    } catch (e) {}
    var idTok = Promise.resolve(null);
    try {
      var u = window.SMD_AUTH && window.SMD_AUTH.currentUser;
      if (u && u.getIdToken) idTok = u.getIdToken().catch(function () { return null; });
    } catch (e) {}
    return Promise.all([appTok, idTok]).then(function (pair) {
      var h = {};
      if (pair[0]) h["X-Firebase-AppCheck"] = pair[0];
      if (pair[1]) h["Authorization"] = "Bearer " + pair[1];
      return h;
    }, function () { return {}; });
  }

  function check() {
    if (!isNative() || !plugin()) return Promise.resolve({ status: "unavailable" });
    try { localStorage.setItem(LASTCHECK, String(Date.now())); } catch (e) {}
    return _truth.then(nativeBuild).then(function (build) {
      var v = myVersion();
      var url = API_BASE + "/api/ota/check?version=" + v + "&nativeBuild=" + build;
      return otaCheckHeaders().then(function (headers) {
        return fetch(url, { cache: "no-store", headers: headers });
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (!j || !j.ota) {
          // Server says no update. If it's specifically because the kill switch is on AND we are
          // currently running an OTA bundle (not the builtin), enforce it right here — a device
          // that already took a bad release must not wait for someone to reopen it to find out.
          if (j && j.reason === "disabled" && v > 0) {
            var p = plugin();
            try { if (p && p.reset) p.reset().catch(function () {}); } catch (e) {}
            setMyVersion(0);
            return { status: "uptodate", current: 0, reverted: true };
          }
          return { status: "uptodate", current: v };
        }
        return { status: "available", version: j.version, current: v, zipUrl: j.zipUrl, zipHash: j.zipHash, zipSize: +j.zipSize || 0 };
      }, function () { return { status: "error", error: "network" }; });
    });
  }

  /* ---------- the download meter (owner, 2026-10-14: "show real-time speed and a progress bar so users can wait") ----------
   * The updater plugin reports NO bytes while a single-zip bundle transfers (see install()), so the meter measures the
   * connection itself: a small ranged request to the same bundle URL every couple of seconds gives a real link speed,
   * and the bytes shown are that speed summed over time, capped below 100% until the plugin says the file landed. That
   * makes the MB figure an ESTIMATE and the screen says so. If the plugin ever sends intermediate percentages (the
   * 1 to 69 band, 70 = file landed on iOS) the meter switches to those and drops the "about". No traffic is spent when
   * nobody is watching (the silent auto-update path passes no onProgress). */
  function makeMeter(total, delta) {
    var last = Date.now(), lastPush = 0, speed = 0, est = 0, cappedAt = 0, exact = null, lastOk = Date.now(), hist = [], t0 = Date.now(), samples = 0, err = "", xb = 0, xt = Date.now(), fileFrac = null;
    var m = {
      // Delta mode: the fraction of ALL manifest files the plugin has finished (copied from the device or
      // downloaded). It is the one figure the plugin reports exactly, so the bar follows it.
      files: function (frac) { if (frac >= 0 && frac <= 1) fileFrac = Math.max(fileFrac || 0, frac); },
      sample: function (bytes, ms) {
        if (!(bytes > 0 && ms > 0)) return;
        var s = bytes * 1000 / ms; speed = speed ? speed * 0.6 + s * 0.4 : s; lastOk = Date.now(); samples++; err = "";
      },
      fail: function (code) { err = String(code || "failed").slice(0, 24); },
      // frac is the fraction of the download that has landed. In delta mode it comes from the plugin's own per-file
      // events, so the speed is derived from how fast that fraction moves (no probe traffic needed).
      real: function (frac) {
        if (!(frac >= 0 && frac < 1)) return;
        var nb = frac * total, nt = Date.now();
        if (exact != null && nb > xb && nt > xt) m.sample(nb - xb, nt - xt);
        if (exact == null || nb > xb) { xb = nb; xt = nt; }
        exact = Math.max(exact || 0, frac);
      },
      read: function (now, phase) {
        var dt = Math.max(0, now - last); last = now;
        // "Waiting for the network" only after a measurement has worked and then stopped. A probe that never worked says
        // nothing about the real download (which runs natively), so it must not claim the network is dead. In delta mode
        // events arrive per finished FILE, so one big file is a long, legitimate silence: never call that a stall.
        var stalled = !delta && phase === "download" && samples > 0 && now - lastOk > 20000;
        if (phase === "download" && !stalled && exact == null && total) est = Math.min(total * 0.97, est + speed * dt / 1000);
        /* THE ESTIMATE HAS RUN OUT (owner's iPhone, 2026-12-17: "97%, about 3 s left" for 30+ minutes). The speed comes
         * from the probe, not from the download itself, so once the estimate reaches its 97% ceiling it knows nothing
         * more: the real file can still be far from done. From then on the card must not show a countdown or a near-full
         * percent; it says it is still downloading and for how long. */
        var capped = phase === "download" && exact == null && total > 0 && est >= total * 0.97 - 1;
        if (capped && !cappedAt) cappedAt = now; else if (!capped) cappedAt = 0;
        var bytes = phase !== "download" ? total : (exact != null ? exact * total : est);
        if (now - lastPush >= 1000) { lastPush = now; hist.push(stalled ? 0 : speed); if (hist.length > 90) hist.shift(); }
        var sp = stalled ? 0 : speed;
        return { bytes: bytes, total: total, pct: total ? Math.min(100, Math.round(bytes * 100 / total)) : 0, speed: sp,
          eta: sp > 0 && total && !capped ? Math.max(0, (total - bytes) / sp) : null, est: exact == null, capped: capped, cappedFor: capped ? Math.max(0, now - cappedAt) : 0,
          phase: stalled ? "waiting" : phase, history: hist.slice(), samples: samples, err: err, elapsed: Math.max(0, now - t0), delta: !!delta, fileFrac: fileFrac };
      }
    };
    return m;
  }
  function startProbe(url, total, meter, timeoutMs) {
    var alive = true, ctl = null, timer = null, chunk = 393216;
    var limit = timeoutMs > 0 ? timeoutMs : 8000;
    /* The probe is a plain-text download from /api/ota/probe on the same host as the bundle (n ASCII bytes, no-store).
     * It used to be a ranged request for a piece of the zip itself: that needs a CORS preflight and a binary body,
     * and on the devices that failed (owner, 2026-10-16: the card sat at 0.0 MB, "working it out") no sample ever
     * arrived. Text of a known length survives the native HTTP bridge. The reason a probe fails is kept (meter.fail)
     * and shown on the card instead of being swallowed.
     * On native the fetch must be the RELATIVE /api/ota/probe path, not the absolute bundle URL with its origin
     * swapped: native-bridge.js only routes a relative /api/* URL (or api.stewardmd.in) through the explicit
     * CapacitorHttp plugin request. An absolute stewardmd.in URL falls through to the CapacitorHttp auto-patch,
     * whose GET path on iOS goes through the WKWebView http interceptor; that path is the one native-bridge.js
     * already documents as failing access-control checks on iOS, and it can hang with no settle at all. A hung
     * probe used to mean no sample, no error and no retry, forever, because the 1.5 s loop only ran after a
     * settle and the single shared AbortController was never used as a deadline (CapacitorHttp ignores aborts
     * anyway). So each attempt now gets a fresh controller plus a hard timer that records the failure and
     * retries regardless of whether the fetch ever settles. */
    var probeUrl = String(url).replace(/\/file\/[0-9a-fA-F]+(\?.*)?$/, "/probe");
    var fetchUrl = probeUrl;
    try { if (isNative()) fetchUrl = probeUrl.replace(/^https?:\/\/[^/]+/i, ""); } catch (e) {}
    (function loop() {
      if (!alive) return;
      var t = Date.now(), settled = false;
      try { ctl = typeof AbortController !== "undefined" ? new AbortController() : null; } catch (e) { ctl = null; }
      var opts = { cache: "no-store" };
      if (ctl) opts.signal = ctl.signal;
      timer = setTimeout(function () {
        if (settled || !alive) return; settled = true;
        try { if (ctl) ctl.abort(); } catch (e) {}
        try { meter.fail("probe timed out"); } catch (e) {}
        if (alive) setTimeout(loop, 1500);
      }, limit);
      var done = function () { settled = true; try { clearTimeout(timer); } catch (e) {} if (alive) setTimeout(loop, 1500); };
      try {
        fetch(fetchUrl + "?n=" + chunk + "&t=" + t, opts).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
          .then(function (txt) {
            if (settled) return;
            var ms = Date.now() - t, n = txt ? txt.length : 0;
            if (!n) { try { meter.fail("empty"); } catch (e) {} done(); return; }
            meter.sample(n, ms); chunk = n * 1000 / Math.max(ms, 1) > 1500000 ? 1572864 : 393216; done();
          }, function (e) { if (settled) return; try { if (alive) meter.fail(e && e.message ? e.message : e); } catch (x) {} done(); });
      } catch (e) { try { if (alive) meter.fail(e && e.message ? e.message : e); } catch (x) {} done(); }
    })();
    return function stop() { alive = false; try { clearTimeout(timer); } catch (e) {} try { if (ctl) ctl.abort(); } catch (e) {} };
  }
  function fmtMB(b) { return (Math.round(b / 104857.6) / 10).toFixed(1); }
  function fmtSpeed(b) { return b >= 1048576 ? (Math.round(b / 104857.6) / 10).toFixed(1) + " MB/s" : Math.round(b / 1024) + " KB/s"; }
  function fmtInt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function fmtDur(ms) { var s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + " s" : Math.floor(s / 60) + " min" + (s % 60 >= 30 && s < 600 ? " " + (s % 60) + " s" : ""); }
  function fmtEta(s) { if (s == null) return "downloading"; if (s < 90) return "about " + Math.max(1, Math.round(s)) + " s left"; return "about " + Math.round(s / 60) + " min left"; }

  // install(pending, onProgress): downloads + applies. `immediate` (default true) reloads right
  // away via set() — the right choice for an explicit tap ("Update now" / "Download & install").
  // The silent auto-update path (see maybeAutoApply below) passes immediate:false (next()), so an
  // update queued in the background never yanks the screen out from under an open session.
  /* DELTA FIRST (owner, 2026-10-27: "OTA never shows download status ... why is it 170 MB, it must only contain what is missing").
   * A single-zip download is the WHOLE app every time and, on iOS, the plugin reports no bytes while it runs (CapgoUpdater.swift
   * downloadZip: 0%, nothing, 70%). Manifest mode is the plugin's own delta path: for every file the plugin reuses the copy that
   * shipped inside the app, or one from an earlier OTA bundle, when the sha256 matches, and downloads only the rest, reporting a
   * real event as each file lands. So we hand it the file list (server /api/ota/check?files=1), ask which files are missing, and
   * the card shows the size of THAT, not of the zip. Any failure on this path falls back to the zip, so it can only help. */
  function isIOS() { try { return window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === "ios"; } catch (e) { return false; } }
  function planDelta(p, pending) {
    if (!p.getMissingBundleFiles || !pending.zipUrl) return Promise.resolve(null);
    var origin = String(pending.zipUrl).replace(/\/api\/ota\/file\/[0-9a-fA-F]+.*$/, "");
    return _truth.then(nativeBuild).then(function (build) {
      return otaCheckHeaders().then(function (headers) {
        return fetch(API_BASE + "/api/ota/check?version=" + myVersion() + "&nativeBuild=" + build + "&files=1", { cache: "no-store", headers: headers });
      });
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ota || !j.files || !j.files.length || String(j.version) !== String(pending.version)) return null;
      var size = {}, manifest = [];
      // Prefer the server's download_url (carries ?exp=&sig= when OTA_URL_SECRET is set). The native
      // updater fetches these URLs as-is and cannot add headers, so the query signature is the credential.
      j.files.forEach(function (f) {
        size[f.hash] = +f.size || 0;
        manifest.push({
          file_name: f.path,
          file_hash: f.hash,
          download_url: f.download_url || (origin + "/api/ota/file/" + f.hash)
        });
      });
      return Promise.resolve(p.getMissingBundleFiles({ manifest: manifest })).then(function (m) {
        var miss = (m && m.missing) || [], bytes = 0;
        miss.forEach(function (e) { bytes += size[e.file_hash] || 0; });
        return { manifest: manifest, files: manifest.length, missingN: miss.length, reused: manifest.length - miss.length, bytes: bytes };
      });
    }).then(null, function (e) { try { console.warn("[ota] delta plan failed:", e && e.message); } catch (x) {} return null; });
  }

  /* ONE DOWNLOAD AT A TIME (owner's iPhone, 2026-12-17: the card sat at "97%, about 3 s left" for 30+ minutes on a
   * 294.6 MB update). Automatic updates start a silent download on every open; a tap on "Download and install" (or on
   * the banner) used to start a SECOND full download of the same bundle beside it, so two copies shared one connection
   * and each could run into the updater's own per-try time limit (responseTimeout 900 s in capacitor.config.json) and
   * start again from zero. Now a second request for the version already downloading joins the running download: it
   * gets its own card and meter, and applies the bundle when that one download lands. */
  // When the app was last sent to the background, and a promise for its return to the screen (tryDownload uses both).
  var _hiddenAt = 0;
  function appHidden() { try { return document.visibilityState === "hidden"; } catch (e) { return false; } }
  function wentAwaySince(t) { return appHidden() || (_hiddenAt && _hiddenAt >= t); }
  function whenOnScreen() {
    return new Promise(function (resolve) {
      if (!appHidden()) { setTimeout(resolve, 600); return; }
      var done = false, fin = function () { if (done || appHidden()) return; done = true; try { document.removeEventListener("visibilitychange", fin); } catch (e) {} setTimeout(resolve, 600); };
      try { document.addEventListener("visibilitychange", fin); } catch (e) {}
      try { var A = appPlugin(); if (A && A.addListener) A.addListener("appStateChange", function (st) { if (st && st.isActive) fin(); }); } catch (e) {}
    });
  }
  try { document.addEventListener("visibilitychange", function () { if (appHidden()) _hiddenAt = Date.now(); }); } catch (e) {}
  var _job = null;
  // The job's own meter (see "THE METER BELONGS TO THE DOWNLOAD" in install): one per mode and try, kept while cards come and go.
  function ensureMeter(job) {
    var x = job.ui;
    if (x && x.mode === job.mode && x.attempt === job.attempt) return x;
    if (x && x.stopProbe) { try { x.stopProbe(); } catch (e) {} }
    x = job.ui = { mode: job.mode, attempt: job.attempt, phase: "download", t0: Date.now(), meter: null, stopProbe: null };
    if (job.mode === "delta" && job.plan) { x.meter = makeMeter(job.plan.bytes, true); x.meter.real(0.0001); }   // exact from the first frame
    else x.meter = makeMeter(job.pending.zipSize || 0, false);
    return x;
  }
  function probeOn(job) {
    var x = job.ui;
    if (x && !x.stopProbe && x.mode !== "delta" && x.phase === "download" && job.pending.zipSize && job.views.length) x.stopProbe = startProbe(job.pending.zipUrl, job.pending.zipSize, x.meter);
  }
  function probeOffIfAlone(job) {
    var x = job.ui;
    if (x && x.stopProbe && (!job.views.length || x.phase !== "download")) { try { x.stopProbe(); } catch (e) {} x.stopProbe = null; }
  }
  // The plugin's progress events, read once for the job (not once per card).
  function jobEvent(job, ev) {
    var x = job.ui; if (!x || !x.meter) return;
    var pct = Math.round((ev && ev.percent) || 0), ios = isIOS();
    if (x.mode === "delta") {
      // iOS: 10..70 over ALL manifest files (reused ones count). Android: percent of files, 10..70 clamp, so 70 can
      // arrive early and means nothing; there only the download() promise ends the phase.
      var done = ios ? (pct - 10) / 60 : pct / 100;
      if (pct > 0) x.meter.files(Math.max(0, Math.min(1, done)));
      if (job.plan && pct > 0 && pct < 70 && job.plan.missingN > 0) x.meter.real(Math.max(0, done * job.plan.files - job.plan.reused) / job.plan.missingN);
      if (ios && pct >= 70 && x.phase === "download") x.phase = "install";
    } else {
      if (pct > 0 && pct < 70) x.meter.real(pct / 70);   // Android zip: real percentages; iOS zip: none until 70
      if (pct >= 70 && x.phase === "download") { x.phase = "install"; probeOffIfAlone(job); }   // the file is down; unzip + verify
    }
    job.views.slice().forEach(function (v) { try { v(pct); } catch (e) {} });
  }
  function startJob(p, pending) {
    var job = { version: String(pending.version), pending: pending, mode: "zip", plan: null, attempt: 1, views: [], ui: null, awayRetries: 0 };
    // A new mode or a new try: a fresh meter (a second try starts over from zero), shown on every open card.
    function tell() { if (job.ui) { ensureMeter(job); probeOn(job); } job.views.slice().forEach(function (v) { try { v(0); } catch (e) {} }); }
    var offDl = null;
    try { if (p.addListener) Promise.resolve(p.addListener("download", function (ev) { jobEvent(job, ev); })).then(function (h) { if (_job === job) offDl = h; else { try { h.remove(); } catch (e) {} } }); } catch (e) {}
    // One automatic retry on a transport-class download failure. The plugin verifies the
    // sha256 NATIVELY after fetching, so a connection that drops mid-file surfaces as
    // "Checksum failed", not as a network error — retrying network-only would miss the most
    // common ward-connection failure. The GET is idempotent with the checksum verified on
    // every attempt, so one retry is safe; storage and auth failures still fail fast.
    // The retry starts from zero (the updater keys its partial file by a new random bundle id each try), so the card
    // says it is a second try rather than letting the estimate sit near 100%.
    function tryDownload(retriesLeft) {
      var args = { url: pending.zipUrl, version: String(pending.version) };
      if (job.mode === "delta") args.manifest = job.plan.manifest; else args.checksum = pending.zipHash || undefined;
      var startedAt = Date.now();
      return p.download(args).then(null, function (e) {
        var code = otaCode(e, "download-failed");
        /* LEFT THE APP (owner, 2026-12-19). On iPhone the updater's request is an ordinary one: iOS pauses the app a few
         * seconds after it goes to the background and the request dies with a network error. That is not a bad
         * connection, so it must not use up the retry or show an error: wait until the app is back on screen, then
         * download again. (On Android the download keeps running in the background; it only fails here for real.) */
        if (code !== "storage" && code !== "missing" && job.awayRetries < 20 && wentAwaySince(startedAt)) {
          job.awayRetries++;
          return whenOnScreen().then(function () { job.attempt++; tell(); return tryDownload(retriesLeft); });
        }
        if (retriesLeft > 0 && (code === "network" || code === "checksum")) {
          // The fast host (stewardmd.pages.dev) may be blocked on some hospital networks: retry on the app's own API host.
          if (API_BASE) pending.zipUrl = String(pending.zipUrl).replace(/^https:\/\/[^/]+\.pages\.dev(?=\/api\/ota\/)/, API_BASE);
          job.attempt++; tell();
          return tryDownload(retriesLeft - 1);
        }
        throw e;
      });
    }
    /* SINGLE DOWNLOAD BY DEFAULT (owner, 2026-11-14: "update download takes hours to start ... 235 MB from R2
     * takes 5 s on my network, here 10 min"). The delta path is slow on THIS app before a byte moves:
     * getMissingBundleFiles sha256-hashes every installed file (about 11,900 files, 574 MB) serially at utility
     * priority, the check with files=1 signs one URL per file on the server, and download() then re-hashes
     * every installed file again and fetches each missing file as its own request. The zip is ONE request at
     * full link speed from the edge-cached R2 object, then one unzip. Delta stays available for testing with
     * localStorage smd_ota_delta = "1". */
    var wantDelta = false; try { wantDelta = localStorage.getItem("smd_ota_delta") === "1"; } catch (e) {}
    job.ready = (wantDelta ? planDelta(p, pending) : Promise.resolve(null)).then(function (pl) {
      if (pl && pl.missingN < pl.files) { job.plan = pl; job.mode = "delta"; }   // some files reusable: the delta path is a real saving
    });
    job.promise = job.ready.then(function () {
      // The plugin already retries each file inside a delta download, so a delta failure goes straight to the zip fallback
      // (a second delta attempt here doubled the wait before the fallback even started).
      return tryDownload(job.mode === "delta" ? 0 : 1).then(null, function (e) {
        if (job.mode !== "delta") throw e;
        // The delta path failed (a file 404, a hash mismatch, a dropped link). The zip is the proven path: use it.
        try { console.warn("[ota] delta download failed, falling back to the zip:", e && e.message); } catch (x) {}
        job.mode = "zip"; job.plan = null; job.attempt = 1; tell();
        return tryDownload(1);
      });
    });
    var clear = function () {
      if (_job === job) _job = null;
      try { if (job.ui && job.ui.stopProbe) job.ui.stopProbe(); } catch (e) {}
      try { if (offDl && offDl.remove) offDl.remove(); } catch (e) {} offDl = null;
    };
    job.promise.then(clear, clear);
    return job;
  }

  // install(pending, onProgress): downloads + applies. `immediate` (default true) reloads right
  // away via set() — the right choice for an explicit tap ("Update now" / "Download & install").
  // The silent auto-update path (see maybeAutoApply below) passes immediate:false (next()), so an
  // update queued in the background never yanks the screen out from under an open session.
  function install(pending, onProgress, immediate) {
    var p = plugin();
    if (!p || !p.download || !pending || !pending.zipUrl) return Promise.resolve({ ok: false, error: "unavailable" });
    // This version is already downloaded and waiting (the automatic download finished): no second download.
    var rd = readyGet();
    if (rd && String(rd.version) === String(pending.version)) {
      return storedBundle(rd.id).then(function (b) {
        if (!b) { readyClear(); return install(pending, onProgress, immediate); }
        var imm0 = immediate; if (typeof imm0 === "function") { try { imm0 = imm0() === true ? true : "ready"; } catch (e) { imm0 = "ready"; } }
        if (imm0 === "ready") return { ok: true, ready: true, bundle: b };
        if (onProgress) { try { onProgress(100, "Restarting to finish\u2026", null); } catch (e) {} }
        return applyNow(rd);
      });
    }
    var job = _job && _job.version === String(pending.version) ? _job : (_job = startJob(p, pending));
    var tick = null;
    /* WHAT THE BAR CAN KNOW (owner, 2026-09-27: "progress didn't show 0 to 100 but restarted and
     * updated"). Read from @capgo/capacitor-updater 8.5x: for a single-zip bundle iOS emits 0% when the
     * request opens, then NOTHING while the bytes transfer, then 70% once the whole file has landed.
     * (Android does report real zip percentages, in steps of 10.) The delta path (planDelta) emits one event per
     * finished file, mapped to 10..70 on iOS, so it gets a real bar. The zip path keeps the speed-probe estimate.
     *
     * THE METER BELONGS TO THE DOWNLOAD, NOT TO THE PAGE (owner's Android, 2026-12-19: "Once I switch app or go back to
     * app home page it stops downloading"). The download itself runs natively and never depended on the Software update
     * page, but each page kept its own meter: leaving the page threw it away, and coming back showed "Check for
     * updates" and then a fresh card at 0%, which looks exactly like a download that stopped and started over. The
     * meter, its phase and the plugin's progress events now live on the job, so a card opened later picks up the same
     * download at the same point. The speed probe only runs while some card is on screen (it is extra traffic). */
    var ios = isIOS();
    function u() { return job.ui; }
    function mbOf(n) { return n ? (Math.round(n / 104857.6) / 10) + " MB" : ""; }
    function say(pct) {
      var x = u();
      if (!onProgress || !x) return;
      var secs = Math.round((Date.now() - x.t0) / 1000), mb = mbOf(x.mode === "delta" ? job.plan.bytes : job.pending.zipSize);
      var label = x.phase === "download" ? "Downloading update" + (mb ? " (" + mb + ")" : "") + "\u2026 " + secs + "s"
        : x.phase === "install" ? "Installing\u2026"
        : "Restarting to finish\u2026";
      var info = null;
      if (x.meter) {
        info = x.meter.read(Date.now(), x.phase); info.attempt = job.attempt;
        if (x.mode === "delta") { info.full = job.pending.zipSize || 0; info.files = job.plan.missingN; info.reused = job.plan.reused; info.allFiles = job.plan.files; }
      }
      try { onProgress(pct, label, info); } catch (e) {}
    }
    function view(pct) { say(pct || 0); }
    if (onProgress) job.views.push(view);
    if (onProgress && job.ui) { probeOn(job); say(0); }   // joining a running download: the card shows where it already is
    else if (onProgress) say(0);                         // a card straight away; it stays "measuring" until the plan is known
    function cleanup() {
      try { if (tick) clearInterval(tick); } catch (e) {} tick = null;
      var i = job.views.indexOf(view); if (i >= 0) job.views.splice(i, 1);
      probeOffIfAlone(job);
    }
    return job.ready.then(function () {
      ensureMeter(job);
      if (onProgress) { probeOn(job); say(0); tick = setInterval(function () { if (job.ui && job.ui.phase === "download") say(0); }, 1000); }
      return job.promise;
    }).then(function (bundle) {
        if (job.ui) job.ui.phase = "restart"; say(100);
        cleanup();
        // Content-key rotation (Security 4): while still online, fetch + persist any key id the
        // new bundle needs BEFORE set()/next() reloads into ciphertext the device cannot open.
        var keyReady = Promise.resolve(true);
        try {
          if (window.SMD_CONTENT && typeof window.SMD_CONTENT.ensureKeyForOta === "function") {
            keyReady = window.SMD_CONTENT.ensureKeyForOta(pending).then(function (ok) { return !!ok; }, function () { return false; });
          }
        } catch (e) { keyReady = Promise.resolve(false); }
        return keyReady.then(function () {
          /* immediate may be a function, asked only now that the download has landed: the Software update page passes one
           * that is true while its card is still on screen. A doctor who tapped "Download and install" and then went back
           * to work is not restarted mid-task: the bundle is kept and the usual question asks before restarting. */
          var imm = immediate;
          if (typeof imm === "function") { try { imm = imm(); } catch (e) { imm = "ready"; } if (imm !== true) imm = "ask"; }
          // Download only: keep the bundle and ask before restarting into it (maybeAutoApply -> askRestart).
          if (imm === "ready" || imm === "ask") {
            readySet({ id: bundle.id, version: Number(pending.version), at: Date.now() });
            if (imm === "ask") { try { askRestart(); } catch (e) {} }
            return { ok: true, ready: true, bundle: bundle };
          }
          immediate = imm;
          if (immediate !== false) { markApplying(); readyClear(); }
          var applied = (immediate === false) ? p.next({ id: bundle.id }) : p.set({ id: bundle.id });
          return applied.then(function () {
            setMyVersion(pending.version);
            return { ok: true, immediate: immediate !== false, delta: job.mode === "delta" };
          }, function (e) { _applying = false; return { ok: false, error: otaCode(e, "apply-failed") }; });
        });
      }, function (e) {
        cleanup();
        return { ok: false, error: otaCode(e, "download-failed") };
      });
  }

  /* progressUI(el, opts) -> { update(pct, label, info), done(), fail(msg) }. The shared download card: a bar, "about 41.3 of
   * 101.7 MB", the live link speed with an ETA, and a small speed graph. info is what install() passes as the third
   * argument to onProgress. opts.compact draws only the bar and one line (the update banner). */
  function otpCss() {
    if (document.getElementById("smdOtpCss")) return;
    var s = document.createElement("style"); s.id = "smdOtpCss";
    s.textContent =
      ".otp{--otp-acc:#0e6e63;--otp-bg:rgba(14,110,99,.10);--otp-mut:#5a7184;margin:10px 0;padding:14px;border-radius:14px;background:rgba(255,255,255,.55);border:1px solid rgba(14,110,99,.18);color:inherit}" +
      "body.dark .otp,body.v3-dark .otp{--otp-acc:#2dd4bf;--otp-bg:rgba(45,212,191,.14);--otp-mut:#9db5ae;background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.1)}" +
      ".otp-top{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.otp-ph{font-family:inherit;font-weight:700;font-size:14px;line-height:1.2}.otp-pc{font-family:inherit;font-weight:700;font-size:20px;line-height:1;font-variant-numeric:tabular-nums;color:var(--otp-acc)}" +
      ".otp-bar{position:relative;height:12px;margin:10px 0 8px;border-radius:7px;background:var(--otp-bg);overflow:hidden}" +
      ".otp-bar i{position:absolute;inset:0 auto 0 0;width:0;border-radius:7px;background:var(--otp-acc);transition:width 1s linear;overflow:hidden}" +
      ".otp-bar.live i::after{content:'';position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent);transform:translateX(-100%);animation:otp-shine 1.4s ease-in-out infinite}" +
      "@keyframes otp-shine{to{transform:translateX(100%)}}" +
      ".otp-bar.wait i{opacity:.55}" +
      ".otp-bar.ind i{width:40%;animation:otp-ind 1.1s ease-in-out infinite alternate}" +
      "@keyframes otp-ind{from{left:0}to{left:60%}}" +
      ".otp-row{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px;font-family:inherit;font-weight:600;font-size:12.5px;line-height:1.3;font-variant-numeric:tabular-nums}.otp-mb{white-space:nowrap}.otp-row span:last-child{color:var(--otp-mut);text-align:right}" +
      ".otp-spark{display:block;width:100%;height:46px;margin-top:10px}.otp-spark polyline{fill:none;stroke:var(--otp-acc);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}" +
      ".otp-spark path{fill:var(--otp-bg);stroke:none}.otp-spark text{font-family:inherit;font-weight:600;font-size:9px;fill:var(--otp-mut)}" +
      ".otp-msg{margin:8px 0 0;font-family:inherit;font-weight:500;font-size:13px;line-height:1.4}" +
      ".otp-retry{margin-top:12px;min-height:40px;padding:0 18px;border:0;border-radius:10px;background:var(--otp-acc);color:#fff;font-family:inherit;font-weight:650;font-size:14px;cursor:pointer}" +
      "body.dark .otp-retry,body.v3-dark .otp-retry{color:#06201c}.otp-retry:disabled{opacity:.6}" +
      ".otp-note{margin:8px 0 0;font-family:inherit;font-weight:500;font-size:11.5px;line-height:1.4;color:var(--otp-mut)}" +
      ".otp.compact{margin:6px 0 0;padding:0;background:none;border:0}.otp.compact .otp-bar{height:6px;margin:6px 0 4px;background:rgba(255,255,255,.25)}.otp.compact .otp-bar i{background:#fff}" +
      ".otp.compact .otp-row{font-size:11.5px}.otp.compact .otp-row span:last-child{color:rgba(255,255,255,.85)}" +
      "@media(prefers-reduced-motion:reduce){.otp-bar i{transition:none}.otp-bar.ind i,.otp-bar.live i::after{animation:none}}";
    (document.head || document.documentElement).appendChild(s);
  }
  function sparkSvg(hist) {
    var W = 240, H = 46, n = hist.length;
    if (n < 2) return "";
    var mx = 1; hist.forEach(function (v) { if (v > mx) mx = v; });
    var pts = hist.map(function (v, i) { return (i * (W - 4) / (n - 1) + 2).toFixed(1) + "," + (H - 6 - (v / mx) * (H - 14)).toFixed(1); });
    return '<svg class="otp-spark" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true"><path d="M2,' + H + " L" + pts.join(" L") + " L" + (W - 2) + "," + H + 'Z"/><polyline points="' + pts.join(" ") + '"/></svg>';
  }
  // What the doctor can do while it downloads. Android: the updater downloads in the background (a system download job).
  // iPhone: the updater's request lives only while the app is on screen; switching apps stops it and it starts again on return.
  function leaveNote() {
    return isIOS()
      ? "You can use the rest of the app while it downloads. Switching to another app stops it, and it starts again by itself when you come back."
      : "You can use the rest of the app or switch to another app. It keeps downloading.";
  }
  function progressUI(el, opts) {
    opts = opts || {};
    if (!el) return { update: function () {}, done: function () {}, fail: function () {} };
    otpCss();
    var compact = !!opts.compact;
    el.hidden = false;
    el.innerHTML = '<div class="otp' + (compact ? " compact" : "") + '" aria-live="off"><div class="otp-top"' + (compact ? ' style="display:none"' : "") + '><b class="otp-ph">Downloading update</b><span class="otp-pc"></span></div>' +
      '<div class="otp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Update download"><i></i></div>' +
      '<div class="otp-row"><span class="otp-mb">Starting…</span><span class="otp-sp"></span></div><div class="otp-gr"></div>' +
      (compact ? "" : '<p class="otp-note">' + leaveNote() + ' MB and speed are estimates from your connection.</p>') + "</div>";
    var q = function (c) { return el.querySelector(c); };
    var lastAnn = 0;
    return {
      update: function (pct, label, info) {
        if (!info) return;
        var bar = q(".otp-bar"), ph = q(".otp-ph");
        var noSample = info.phase === "download" && info.samples === 0 && info.est;
        // Delta: the bar is the share of MISSING bytes that has landed (90% of files done can still be half the
        // data). Until the first missing byte lands (the plugin is first copying files the device already has),
        // the bar runs its moving stripe and the line counts the files the plugin reports, so it is never a
        // frozen "0.0 MB" (owner, 2026-11-14, iPad).
        var ff = info.delta && info.phase === "download" ? info.fileFrac : null;
        var preDelta = info.delta && info.phase === "download" && !(info.bytes >= 52429);   // 0.05 MB: below what the card can show
        var shown = info.pct;
        if (info.phase === "install") { ph.textContent = "Installing"; q(".otp-mb").textContent = fmtMB(info.total) + " MB downloaded"; q(".otp-sp").textContent = "verifying and unpacking"; }
        else if (info.phase === "restart") { ph.textContent = "Restarting"; q(".otp-mb").textContent = "Update ready"; q(".otp-sp").textContent = "reopening the app"; }
        else if (info.phase === "waiting") { ph.textContent = "Waiting for the network"; q(".otp-mb").textContent = (info.est ? "about " : "") + fmtMB(info.bytes) + " of " + fmtMB(info.total) + " MB"; q(".otp-sp").textContent = "no data coming through"; }
        else if (info.capped && info.phase === "download") {
          // The estimate has reached its ceiling: no countdown, no near-full percent. Say what is known: the size, that
          // it is still coming, which try this is, and how long it has run.
          ph.textContent = "Still downloading"; q(".otp-mb").textContent = fmtMB(info.total) + " MB update";
          q(".otp-sp").textContent = (info.attempt > 1 ? "second try · " : "") + fmtDur(info.elapsed) + " so far";
        }
        else if (noSample) {
          // No speed measurement has come back yet. Never a bare 0% with "measuring": the update IS downloading
          // (natively); we just cannot see how far. The bar moves on its own, and after 4 s the card shows how
          // long it has run, the size, and why the measurement failed, instead of promising a measurement.
          ph.textContent = "Downloading update"; q(".otp-mb").textContent = fmtMB(info.total) + " MB";
          q(".otp-sp").textContent = info.elapsed > 4000 ? "speed not available · " + Math.round(info.elapsed / 1000) + " s elapsed" + (info.err ? " (" + info.err + ")" : "") : "measuring your connection…";
        }
        else {
          ph.textContent = info.delta ? "Downloading changes" : info.attempt > 1 ? "Downloading again" : "Downloading update"; q(".otp-mb").textContent = (info.est ? "about " : "") + fmtMB(info.bytes) + " of " + fmtMB(info.total) + " MB"; q(".otp-sp").textContent = (info.speed ? fmtSpeed(info.speed) + " · " : "") + fmtEta(info.eta);
          if (preDelta) {
            var all = info.allFiles || 0, doneN = ff != null ? Math.min(all, Math.round(ff * all)) : 0;
            q(".otp-sp").textContent = doneN > 0 ? "reusing " + fmtInt(doneN) + " of " + fmtInt(all) + " files on this device" : "starting · " + Math.round(info.elapsed / 1000) + " s";
          }
          // Delta install: say plainly that this is only what changed, and how it compares with the whole app.
          var nt = q(".otp-note");
          if (nt && info.delta && !nt.getAttribute("data-d")) { nt.setAttribute("data-d", "1"); nt.setAttribute("data-o", nt.textContent); nt.textContent = "Only what changed since your version is downloaded: " + info.files + " file" + (info.files === 1 ? "" : "s") + ", " + fmtMB(info.total) + " MB instead of the full " + fmtMB(info.full) + " MB. " + leaveNote(); }
          // Fell back to the whole zip: the "only what changed" note is no longer true, so put the original note back.
          else if (nt && !info.delta && nt.getAttribute("data-d")) { nt.textContent = nt.getAttribute("data-o") || ""; nt.removeAttribute("data-d"); nt.removeAttribute("data-o"); }
        }
        var unknown = noSample || !!(info.capped && info.phase === "download");
        q(".otp-pc").textContent = unknown ? "" : shown + "%";
        if (el.__pct) el.__pct(unknown ? null : shown);
        bar.classList.toggle("wait", info.phase === "waiting");
        bar.classList.toggle("ind", !!(unknown || preDelta));
        bar.classList.toggle("live", info.phase === "download" && !unknown && !preDelta);
        bar.firstChild.style.width = unknown || preDelta ? "40%" : shown + "%";
        if (preDelta) bar.setAttribute("aria-valuetext", "Preparing the update");
        if (unknown) { try { bar.removeAttribute("aria-valuenow"); } catch (e) {} bar.setAttribute("aria-valuetext", noSample ? "Downloading update, speed not available" : "Still downloading, " + fmtDur(info.elapsed) + " so far"); } else { bar.setAttribute("aria-valuenow", String(shown)); bar.setAttribute("aria-valuetext", info.phase === "download" && info.est ? "about " + shown + " percent, estimated" : shown + " percent"); }
        if (!compact) { var g = q(".otp-gr"); if (g) g.innerHTML = sparkSvg(info.history || []); }
        var now = Date.now(); if (now - lastAnn > 15000) { lastAnn = now; try { el.firstChild.setAttribute("aria-live", "polite"); setTimeout(function () { try { el.firstChild.setAttribute("aria-live", "off"); } catch (e) {} }, 1200); } catch (e) {} }
      },
      done: function () { var b = q(".otp-bar"); if (b) { try { b.classList.toggle("ind", false); } catch (e) {} b.firstChild.style.width = "100%"; b.setAttribute("aria-valuenow", "100"); b.setAttribute("aria-valuetext", "100 percent"); } var p = q(".otp-pc"); if (p) p.textContent = "100%"; },
      /* fail() hides the card (the banner's compact meter). fail(message, retry) keeps it and turns it into a plain error
       * with a Try again button, so a failed download never looks like a frozen one. */
      fail: function (msg, retry) {
        if (!msg || compact) { el.hidden = true; el.innerHTML = ""; return; }
        el.hidden = false;
        el.innerHTML = '<div class="otp otp-err" role="alert"><div class="otp-top"><b class="otp-ph">Download didn\u2019t finish</b></div>' +
          '<p class="otp-msg"></p>' + (retry ? '<button type="button" class="otp-retry">Try again</button>' : "") + "</div>";
        q(".otp-msg").textContent = msg;
        var b = q(".otp-retry"); if (b) b.addEventListener("click", function () { b.disabled = true; try { retry(); } catch (e) {} });
      }
    };
  }

  /* NEVER hand a native error message to the UI. @capgo/capacitor-updater is given the bundle's
   * zipUrl, and its failures routinely quote that URL back - so "Install failed - <message>" printed
   * our OTA endpoint on a screen any user, or anyone over their shoulder, can read. Map to a short
   * stable CODE the UI phrases itself, and keep the detail in the console for debugging. */
  function otaCode(e, fallback) {
    var raw = String((e && (e.message || e.code)) || "");
    try { if (raw) console.warn("[ota] " + fallback + ":", raw); } catch (x) {}
    if (/checksum|hash|integrity/i.test(raw)) return "checksum";
    /* "timed out" (two words) is how the plugin phrases its OWN download cap — matching only the
     * one-word "timeout" sent every cancelled bundle down to the generic fallback, so the screen
     * read "download-failed" for what was plainly a slow connection (owner's iPhone, 2026-09-18). */
    if (/network|timed?[ -]?out|offline|connection|unreachable|dns/i.test(raw)) return "network";
    if (/space|storage|disk|quota/i.test(raw)) return "storage";
    if (/403|401|unauthor|forbidden/i.test(raw)) return "unauthorized";
    if (/404|not ?found/i.test(raw)) return "missing";
    return fallback;
  }

  /* THE VERSION THE DOCTOR READS. The server counts releases as a monotonic integer (…93, 94, 95)
   * because rollback has to republish an old bundle under a NEW number. Nobody says "I'm on 94" out
   * loud, so the app shows a plain decimal ladder instead: one tenth per release, rolling over at
   * .9 — 1.2, 1.3 … 1.9, 2.0, 2.1. LADDER_BASE is the server version labelled LADDER_BASE_TENTHS;
   * moving the base re-labels every release at once, so don't, unless renumbering is the intent.
   * The built-in bundle that ships inside the native build is the rung below the first OTA: the
   * 2026-09-18 native release is 1.2, and the first OTA that lands on top of it is 1.3. */
  var LADDER_BASE = 95, LADDER_BASE_TENTHS = 13, BUILTIN_TENTHS = LADDER_BASE_TENTHS - 1;
  function tenthsToLabel(t) { if (t < 0) t = 0; return Math.floor(t / 10) + "." + (t % 10); }
  function versionLabel(v) {
    v = Number(v) || 0;
    return v > 0 ? tenthsToLabel(LADDER_BASE_TENTHS + (v - LADDER_BASE)) : tenthsToLabel(BUILTIN_TENTHS);
  }

  /* Reclaim the space a FAILED download leaves behind — a 48MB bundle unpacks to ~123MB of loose
   * files, and autoDeletePrevious only drops the one bundle just replaced, so repeated failures
   * piled up copies nothing will ever load.
   *
   * Deletes strictly by STATUS, never by "isn't the current one". current() returns {bundle,native}
   * with NO handle on what next() has queued, so a keep-list built from it would eventually eat a
   * bundle the silent auto-update path had lined up for the next restart. 'pending' (queued by
   * next()), 'downloading' (in flight) and 'success' (usable) are all left alone.
   * Fire-and-forget: reclaiming space must never be able to fail a launch. */
  var DOOMED_STATUS = { error: 1, deleted: 1 };
  function purgeOld() {
    var p = plugin();
    if (!p || !p.list || !p.delete) return Promise.resolve({ removed: 0 });
    return p.list().then(function (r) {
      var doomed = ((r && r.bundles) || []).filter(function (b) {
        if (!b || !b.id || b.id === "builtin") return false;
        if (DOOMED_STATUS[String(b.status || "").toLowerCase()]) return true;
        /* A 'pending' bundle OLDER than the one running is a leftover from an earlier auto-update: the
         * Pixel 9 carried bundle 127 as pending while running 132. Nothing should ever switch back to it.
         * A NEWER pending bundle is what next() queued for the next restart, and is kept. */
        var n = parseInt(b.version, 10), cur = myVersion();
        return String(b.status || "").toLowerCase() === "pending" && n > 0 && cur > 0 && n < cur;
      });
      return Promise.all(doomed.map(function (b) {
        return p.delete({ id: b.id }).then(function () { return 1; }, function () { return 0; });
      })).then(function (oks) {
        var n = oks.reduce(function (a, b) { return a + b; }, 0);
        try { if (n) console.info("[ota] purged " + n + " failed bundle(s)"); } catch (e) {}
        return { removed: n };
      });
    }, function () { return { removed: 0 }; });
  }

  window.SMD_OTA = {
    available: function () { return isNative() && !!plugin(); },
    isAuto: isAuto, setAuto: setAuto,
    currentVersion: function () { var v = myVersion(); return v > 0 ? v : null; },
    versionLabel: function (v) { return versionLabel(arguments.length ? v : myVersion()); },
    purgeOld: purgeOld,
    reconcile: function () { _truth = reconcileVersion(); return _truth; },
    check: check, install: install, progressUI: progressUI,
    // The update downloading right now ({version, pending}) or null: the Software update page reattaches its card to it.
    downloading: function () { return _job ? { version: _job.version, pending: _job.pending } : null; }, _meter: makeMeter, _startProbe: startProbe,
    // The downloaded update waiting for a restart ({id, version}) or null; restartNow() applies it; askRestart(true) shows the question.
    ready: function () { return readyGet(); }, restartNow: function () { return applyNow(); }, askRestart: askRestart,
    _askSituation: function (force) { return askSituation(force); }, _askReset: function () { _askBannerShown = false; },
    _applyReadyAtLaunch: applyReadyAtLaunch,
  };

  // ---- The banner (the part home.js's dormant Settings row never had) -----------------------
  // A single persistent, dismissible bar — not a toast (which auto-hides). Shown only when an
  // update is genuinely ready to apply; never for "checking" or "up to date" states.
  var _bannerPending = null, _bannerEl = null, _bannerWait = null;   // _bannerWait: retry timer while home is not up yet
  function injectCSS() {
    if (document.getElementById("smdOtaCss")) return;
    var s = document.createElement("style"); s.id = "smdOtaCss";
    s.textContent =
      /* Owner, 2026-11-14 (iPad screenshot: a full-width slab over the tools, "0.0 of 132.5 MB, working it
       * out"): a compact floating card, centred, never wider than 440 px, lifted clear of the tab bar. The
       * icon becomes a progress ring while it downloads; the percent sits beside the title. */
      "@property --otp-p{syntax:'<number>';inherits:false;initial-value:0}" +
      "#smdOtaBanner{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));z-index:100060;width:min(440px,calc(100% - 24px));box-sizing:border-box;" +
      "background:linear-gradient(160deg,#0d6358,#0A4D46);color:#fff;border-radius:20px;padding:12px 12px 12px 14px;display:flex;align-items:center;gap:12px;" +
      "border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px -14px rgba(4,40,36,.55),0 2px 6px rgba(4,40,36,.18);font-family:var(--sans,-apple-system,system-ui,sans-serif);" +
      "opacity:0;transform:translate(-50%,16px) scale(.98);transition:opacity .22s ease,transform .32s cubic-bezier(.32,.72,0,1);pointer-events:none}" +
      "body:has(.rnav-tabbar) #smdOtaBanner{bottom:calc(env(safe-area-inset-bottom) + 92px)}" +
      "#smdOtaBanner.on{opacity:1;transform:translate(-50%,0) scale(1);pointer-events:auto}" +
      "#smdOtaBanner .ic{position:relative;flex:0 0 40px;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;--otp-p:0;" +
      "background:conic-gradient(#7ee8d6 calc(var(--otp-p)*1%),rgba(255,255,255,.16) 0);transition:--otp-p 1s linear}" +
      "#smdOtaBanner .ic::before{content:'';position:absolute;inset:3px;border-radius:50%;background:#0b5850}" +
      "#smdOtaBanner .ic svg{position:relative;width:20px;height:20px}" +
      "#smdOtaBanner .tx{flex:1;min-width:0}" +
      "#smdOtaBanner .tt{display:flex;align-items:baseline;justify-content:space-between;gap:8px}" +
      "#smdOtaBanner b{display:block;font-family:inherit;font-weight:650;font-size:14.5px;line-height:1.25;letter-spacing:-.005em}" +
      "#smdOtaBanner .pc{font-family:inherit;font-weight:650;font-size:14px;line-height:1;font-variant-numeric:tabular-nums;color:#a8f0e3}" +
      "#smdOtaBanner .sub{display:block;font-family:inherit;font-weight:500;font-size:12px;line-height:1.35;opacity:.82;margin-top:2px}" +
      "#smdOtaBanner button{border:none;border-radius:999px;font-family:inherit;font-weight:650;font-size:13px;min-height:36px;padding:0 15px;cursor:pointer;flex:0 0 auto;-webkit-tap-highlight-color:transparent}" +
      "#smdOtaBanner .go{background:#fff;color:#0A554D}" +
      "#smdOtaBanner .go:active,#smdOtaBanner .later:active{transform:scale(.96)}" +
      "#smdOtaBanner .later{background:none;color:#fff;opacity:.8;padding:0 10px}" +
      "#smdOtaBanner.busy .go{display:none}" +
      "#smdOtaBanner .otp.compact .otp-bar{height:5px;margin:8px 0 5px;border-radius:3px}" +
      "#smdOtaBanner .otp.compact .otp-row{font-size:11.5px;opacity:.92}" +
      "@media(prefers-reduced-motion:reduce){#smdOtaBanner,#smdOtaBanner .ic{transition:none}}";
    document.head.appendChild(s);
  }
  function showBanner(pending) {
    _bannerPending = pending;
    /* Not over the splash, the intro or the sign-in gate. Reported from internal testing with this
     * banner and the notification ask stacked on the PRE-LOGIN screen, clipping each other's text.
     * window.SMD_PROMPT_OK (home.js) is the single definition of "signed in and actually on home".
     * If it is not available, fall through and behave exactly as before rather than suppressing an
     * update notice forever. Re-checked on a timer, so the banner appears as soon as home is up. */
    try {
      /* SMD_PROMPT (home.js) also makes it wait its turn behind the notification and offline-download
       * asks and the calm period after Home appears, so nothing lands stacked on the doctor. */
      var wait = function () {
        if (typeof window.SMD_PROMPT_OK === "function" && !window.SMD_PROMPT_OK()) return true;
        return !!(window.SMD_PROMPT && !window.SMD_PROMPT.try("ota", "notice"));
      };
      if (wait()) {
        if (!_bannerWait) {
          _bannerWait = setInterval(function () {
            if (wait()) return;
            try { clearInterval(_bannerWait); } catch (e2) {}
            _bannerWait = null;
            showBanner(_bannerPending);
          }, 1500);
        }
        return;
      }
    } catch (e) {}
    injectCSS();
    if (!_bannerEl) {
      _bannerEl = document.createElement("div"); _bannerEl.id = "smdOtaBanner";
      _bannerEl.setAttribute("role", "status");
      _bannerEl.innerHTML = '<span class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/></svg></span>' +
        '<span class="tx"><span class="tt"><b>Update ready</b><span class="pc"></span></span><span class="sub">New version, ready to install</span></span>' +
        '<button class="later" type="button">Later</button><button class="go" type="button">Update now</button>';
      document.body.appendChild(_bannerEl);
      _bannerEl.querySelector(".later").addEventListener("click", hideBanner);
      _bannerEl.querySelector(".go").addEventListener("click", function () {
        var btn = _bannerEl.querySelector(".go"); btn.textContent = "Updating…"; btn.disabled = true;
        // While it downloads: the title says so, the ring and the percent follow the bar, and Later becomes Hide
        // (the download carries on; the app reopens itself when it is done).
        _bannerEl.classList.add("busy"); _bannerEl.querySelector("b").textContent = "Updating StewardMD";
        var lat = _bannerEl.querySelector(".later"); lat.textContent = "Hide";
        // Compact meter under the banner text while it downloads.
        var sub = _bannerEl.querySelector(".sub"), host = _bannerEl.querySelector(".otp-host");
        if (!host) { host = document.createElement("span"); host.className = "otp-host"; host.style.display = "block"; sub.parentNode.appendChild(host); }
        var ring = _bannerEl.querySelector(".ic"), pcEl = _bannerEl.querySelector(".pc");
        host.__pct = function (v) { pcEl.textContent = v == null ? "" : v + "%"; ring.style.setProperty("--otp-p", v == null ? 0 : v); };
        var pu = progressUI(host, { compact: true }); sub.style.display = "none";
        // set() itself reloads the WebView on success — nothing left to do here but handle failure.
        // Phrase it from the failure CODE (same vocabulary as the Settings screen): a connection
        // drop and a full disk need different actions, and a bare "try again" never says which.
        install(_bannerPending, function (pct, label, info) { if (info) pu.update(pct, label, info); }, true).then(function (res) {
          if (!res.ok) {
            pu.fail(); sub.style.display = "";
            btn.textContent = "Update now"; btn.disabled = false;
            _bannerEl.classList.remove("busy"); _bannerEl.querySelector("b").textContent = "Update ready"; lat.textContent = "Later"; host.__pct(null);
            var code = res && res.error;
            toast(code === "network" ? "Download failed: check connection and try again" :
              code === "storage" ? "Not enough space to download the update" :
              code === "checksum" ? "Update didn't verify: try again later" :
              code === "missing" ? "That update is no longer available" :
              "Couldn't apply the update: try again later");
          }
        });
      });
    }
    requestAnimationFrame(function () { _bannerEl.classList.add("on"); });
  }
  function hideBanner() { if (_bannerEl) _bannerEl.classList.remove("on"); _bannerPending = null; try { if (window.SMD_PROMPT) window.SMD_PROMPT.done("ota"); } catch (e) {} }

  // Restart into the waiting update now (the doctor said yes). set() reloads the app into it straight away.
  function applyNow(r) {
    var p = plugin();
    r = r || readyGet();
    if (!p || !p.set || !r) return Promise.resolve({ ok: false, error: "unavailable" });
    markApplying();
    return Promise.resolve(p.set({ id: r.id })).then(function () {
      readyClear(); setMyVersion(r.version);
      return { ok: true, immediate: true };
    }, function (e) { _applying = false; return { ok: false, error: otaCode(e, "apply-failed") }; });
  }

  /* "StewardMD 94.9 is ready. Restart now / Later". Never restarts without a tap. Later: the update is used the next
   * time the app starts, and the question comes back at most once a day while it waits.
   * Owner (2026-12-18), shown the three looks: "Use as per situation". askSituation() picks one:
   *   - wait, show nothing: he is typing, dictating, recording a scribe session or watching a video;
   *   - "card" (centred): he asked for it himself (askRestart(true)), or he already said Later once, so it is not missed;
   *   - "sheet" (bottom): the first ask, on Home with nothing else open;
   *   - "banner" (top, blocks nothing, slides away by itself after BANNER_MS): he is inside a screen (a case, a quiz,
   *     a module). Once per app session; after that the question waits for Home.
   * Every look still takes its turn through SMD_PROMPT (one prompt at a time, a calm moment first, never on the
   * sign-in gate). localStorage smd_ota_ask_style forces one look (tests and pictures only). */
  var _askEl = null, _askWait = null, _askBannerShown = false, ASK_AGAIN_MS = 24 * 60 * 60 * 1000, BANNER_MS = 10000,
    ASK_STYLES = { card: 1, sheet: 1, banner: 1 };
  function askForced() {
    try { var v = localStorage.getItem("smd_ota_ask_style"); if (v && ASK_STYLES[v]) return v; } catch (e) {}
    return null;
  }
  // Busy: a question now would interrupt him, so it waits until he stops.
  function askBusy() {
    try {
      var a = document.activeElement;
      if (a && a !== document.body && (a.isContentEditable || /^(TEXTAREA|SELECT)$/.test(a.tagName) ||
        (a.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(a.type || "")))) return true;
      if (document.querySelector('.smdv-sheet[data-state="recording"],.smdv-sheet[data-state="listening"],.smdv-sheet[data-state="transcribing"]')) return true;
      if (window.SMD_AMBIENT && typeof SMD_AMBIENT.live === "function" && SMD_AMBIENT.live()) return true;
      var media = document.querySelectorAll("video,audio");
      for (var i = 0; i < media.length; i++) { var m = media[i]; if (!m.paused && !m.ended && m.readyState > 2) return true; }
    } catch (e) {}
    return false;
  }
  // Home with nothing open on top of it: the home layer is up and the middle of the screen belongs to it.
  function askOnHome() {
    try {
      var h = document.getElementById("homeV2");
      if (!h || !h.classList.contains("on")) return false;
      if (h.querySelector(".v3-screen.on,.hv-casepanel.on")) return false;
      var x = Math.round(window.innerWidth / 2), y = Math.round(window.innerHeight / 2);
      var at = document.elementFromPoint(x, y);
      return !!(at && h.contains(at));
    } catch (e) { return false; }
  }
  function laterCount() { try { return parseInt(localStorage.getItem(LATERN) || "0", 10) || 0; } catch (e) { return 0; } }
  // Which look fits right now, or null to wait.
  function askSituation(force) {
    var f = askForced(); if (f) return f;
    if (force) return "card";   // he asked for it himself: show it now, wherever he is
    if (askBusy()) return null;
    if (askOnHome()) return laterCount() > 0 ? "card" : "sheet";
    return _askBannerShown ? null : "banner";
  }
  function askCss() {
    if (document.getElementById("smdOtaAskCss")) return;
    var D = function (sel) { return "body.dark " + sel + ",body.v3-dark " + sel + ",html.dark " + sel; };
    var s = document.createElement("style"); s.id = "smdOtaAskCss";
    s.textContent =
      /* shared: system font, glass surface, real icon, pill buttons */
      "#smdOtaAsk{position:fixed;inset:0;z-index:100070;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif;-webkit-font-smoothing:antialiased;color:#000;opacity:0;transition:opacity .28s ease}" +
      "#smdOtaAsk.on{opacity:1}" +
      "#smdOtaAsk .oa-box{position:relative;background:rgba(250,250,252,.94);-webkit-backdrop-filter:blur(50px) saturate(180%);backdrop-filter:blur(50px) saturate(180%);box-shadow:0 0 0 .5px rgba(0,0,0,.06),0 24px 60px -18px rgba(0,0,0,.32);transition:transform .42s cubic-bezier(.32,.72,0,1)}" +
      "#smdOtaAsk .oa-ic{display:block;flex:none;width:60px;height:60px;border-radius:13.5px;background:#fff center/cover no-repeat url(apple-touch-icon.png);box-shadow:0 0 0 .5px rgba(0,0,0,.12),0 4px 12px -4px rgba(0,0,0,.22)}" +
      "#smdOtaAsk h2{margin:0;font-size:20px;line-height:1.2;font-weight:600;letter-spacing:-.02em}" +
      "#smdOtaAsk p{margin:4px 0 0;font-size:15px;line-height:1.35;letter-spacing:-.01em;color:rgba(60,60,67,.62)}" +
      "#smdOtaAsk .oa-err{color:#d70015}" +
      "#smdOtaAsk button{border:0;margin:0;font-family:inherit;font-size:17px;line-height:1.2;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s ease,opacity .15s ease}" +
      "#smdOtaAsk button:active{transform:scale(.97);opacity:.85}" +
      "#smdOtaAsk button[disabled]{opacity:.55}" +
      "#smdOtaAsk button:focus{outline:none}#smdOtaAsk button:focus-visible{box-shadow:0 0 0 3px rgba(0,122,255,.35)}" +
      "#smdOtaAsk .oa-go{min-height:50px;border-radius:999px;padding:0 22px;background:#007aff;color:#fff;font-weight:600}" +
      "#smdOtaAsk .oa-later{min-height:50px;border-radius:999px;padding:0 22px;background:rgba(120,120,128,.14);color:#000;font-weight:500}" +
      D("#smdOtaAsk") + "{color:#fff}" +
      D("#smdOtaAsk .oa-box") + "{background:rgba(36,36,38,.94);box-shadow:0 0 0 .5px rgba(255,255,255,.1),0 24px 60px -18px rgba(0,0,0,.6)}" +
      D("#smdOtaAsk p") + "{color:rgba(235,235,245,.6)}" +
      D("#smdOtaAsk .oa-err") + "{color:#ff6961}" +
      D("#smdOtaAsk .oa-go") + "{background:#0a84ff}" +
      D("#smdOtaAsk .oa-later") + "{background:rgba(120,120,128,.28);color:#fff}" +
      /* card: centred, icon on top, stacked buttons */
      "#smdOtaAsk.oa-card{display:grid;place-items:center;padding:24px;background:rgba(0,0,0,.24)}" +
      "#smdOtaAsk.oa-card .oa-box{width:min(320px,100%);border-radius:30px;padding:28px 20px 20px;text-align:center;transform:scale(.94)}" +
      "#smdOtaAsk.oa-card.on .oa-box{transform:none}" +
      "#smdOtaAsk.oa-card .oa-ic{width:64px;height:64px;border-radius:14.5px;margin:0 auto 16px}" +
      "#smdOtaAsk.oa-card p{margin:6px 8px 0}" +
      "#smdOtaAsk.oa-card .oa-bt{display:flex;flex-direction:column-reverse;gap:8px;margin-top:22px}" +
      "#smdOtaAsk.oa-card .oa-later{background:none;color:#007aff;font-weight:400}" +
      D("#smdOtaAsk.oa-card .oa-later") + "{background:none;color:#0a84ff}" +
      /* sheet: floats at the bottom, icon beside the text, buttons side by side */
      "#smdOtaAsk.oa-sheet{display:flex;align-items:flex-end;justify-content:center;padding:0 10px max(10px,env(safe-area-inset-bottom));background:rgba(0,0,0,.18)}" +
      "#smdOtaAsk.oa-sheet .oa-box{width:min(440px,100%);border-radius:34px;padding:22px 20px 20px;transform:translateY(calc(100% + 24px))}" +
      "#smdOtaAsk.oa-sheet.on .oa-box{transform:none}" +
      "#smdOtaAsk.oa-sheet .oa-tx{display:flex;align-items:center;gap:14px}" +
      "#smdOtaAsk.oa-sheet .oa-tw{min-width:0}" +
      "#smdOtaAsk.oa-sheet .oa-bt{display:flex;gap:10px;margin-top:20px}" +
      "#smdOtaAsk.oa-sheet .oa-bt button{flex:1 1 0}" +
      "@media(min-width:700px){#smdOtaAsk.oa-sheet{padding-bottom:max(24px,env(safe-area-inset-bottom))}}" +
      /* banner: slim glass banner at the top; no dimming, the screen behind stays usable */
      "#smdOtaAsk.oa-banner{inset:0 0 auto 0;display:flex;justify-content:center;padding:max(8px,calc(env(safe-area-inset-top) + 4px)) 8px 0;pointer-events:none}" +
      "#smdOtaAsk.oa-banner .oa-box{pointer-events:auto;width:min(440px,100%);border-radius:26px;padding:12px 8px 12px 12px;display:flex;align-items:center;gap:12px;transform:translateY(-130%)}" +
      "#smdOtaAsk.oa-banner.on .oa-box{transform:none}" +
      "#smdOtaAsk.oa-banner .oa-ic{width:48px;height:48px;border-radius:11px}" +
      "#smdOtaAsk.oa-banner .oa-tx{flex:1 1 auto;min-width:0}" +
      "#smdOtaAsk.oa-banner h2{font-size:15px;line-height:1.25;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "#smdOtaAsk.oa-banner p{margin-top:1px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      "#smdOtaAsk.oa-banner .oa-err{white-space:normal}" +
      "#smdOtaAsk.oa-banner .oa-bt{display:flex;align-items:center;gap:2px;flex:none}" +
      "#smdOtaAsk.oa-banner .oa-go{min-height:48px;padding:0 18px;font-size:15px}" +
      "#smdOtaAsk.oa-banner .oa-later{order:2;width:48px;min-height:48px;padding:0;background:none;display:grid;place-items:center;color:rgba(60,60,67,.6)}" +
      "#smdOtaAsk.oa-banner .oa-later svg{width:14px;height:14px}" +
      D("#smdOtaAsk.oa-banner .oa-later") + "{background:none;color:rgba(235,235,245,.6)}" +
      "@media(prefers-reduced-motion:reduce){#smdOtaAsk,#smdOtaAsk .oa-box{transition:none!important}}";
    document.head.appendChild(s);
  }
  function askRestart(force) {
    var r = readyGet();
    if (!r || _applying || _askEl) return;
    if (!force) { try { var lt = parseInt(localStorage.getItem(LATERKEY) || "0", 10); if (lt && Date.now() - lt < ASK_AGAIN_MS) return; } catch (e) {} }
    if (force) { showAsk(r, askSituation(true)); return; }
    var st = null;
    try {
      var gate = function () {   // true = not now: sign-in gate up, he is busy, or another prompt has the turn
        if (typeof window.SMD_PROMPT_OK === "function" && !window.SMD_PROMPT_OK()) return true;
        st = askSituation(force); if (!st) return true;
        return !!(window.SMD_PROMPT && !window.SMD_PROMPT.try("ota", "notice"));
      };
      if (gate()) {
        if (!_askWait) _askWait = setInterval(function () { if (!readyGet()) { clearInterval(_askWait); _askWait = null; return; } if (gate()) return; try { clearInterval(_askWait); } catch (e2) {} _askWait = null; showAsk(readyGet(), st); }, 1500);
        return;
      }
    } catch (e) {}
    if (st) showAsk(r, st);
  }
  function showAsk(r, st) {
    if (_askEl || _applying) return;
    askCss();
    var ver = versionLabel(r.version), banner = st === "banner", hideT = null;
    if (banner) _askBannerShown = true;
    var el = document.createElement("div"); el.id = "smdOtaAsk"; el.className = "oa-" + st;
    var title = banner ? "Update ready" : "StewardMD " + ver + " is ready";
    var line = banner ? "StewardMD " + ver : "Restart now to use it, or it opens the next time you start the app.";
    var goLbl = banner ? "Restart" : "Restart now";
    el.innerHTML = '<div class="oa-box" role="alertdialog"' + (banner ? "" : ' aria-modal="true"') + ' aria-labelledby="smdOtaAskT" aria-describedby="smdOtaAskD">' +
      '<span class="oa-ic" aria-hidden="true"></span>' +
      '<div class="oa-tx"><h2 id="smdOtaAskT">' + title + '</h2>' +
      '<p id="smdOtaAskD">' + line + '</p><p class="oa-err" role="alert" hidden></p></div>' +
      '<div class="oa-bt"><button type="button" class="oa-later"' + (banner ? ' aria-label="Later"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 2l10 10M12 2 2 12"/></svg>' : '>Later') + '</button>' +
      '<button type="button" class="oa-go">' + goLbl + '</button></div></div>';
    if (!banner) {   // card and sheet: the icon sits with the text block
      var box = el.querySelector(".oa-box"), ic = el.querySelector(".oa-ic"), tx = el.querySelector(".oa-tx");
      if (st === "sheet") { tx.insertBefore(ic, tx.firstChild); var wrap = document.createElement("div"); wrap.className = "oa-tw"; while (tx.childNodes.length > 1) wrap.appendChild(tx.childNodes[1]); tx.appendChild(wrap); }
      else { box.insertBefore(ic, box.firstChild); }
    }
    document.body.appendChild(el); _askEl = el;
    var go = el.querySelector(".oa-go"), later = el.querySelector(".oa-later");
    function close() {
      if (hideT) { clearTimeout(hideT); hideT = null; }
      el.classList.remove("on");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
      _askEl = null; try { if (window.SMD_PROMPT) window.SMD_PROMPT.done("ota"); } catch (e) {}
    }
    later.addEventListener("click", function () { try { localStorage.setItem(LATERKEY, String(Date.now())); localStorage.setItem(LATERN, String(laterCount() + 1)); } catch (e) {} close(); });
    go.addEventListener("click", function () {
      if (hideT) { clearTimeout(hideT); hideT = null; }
      go.disabled = true; later.disabled = true; go.textContent = "Restarting\u2026";
      applyNow(r).then(function (res) {
        if (res.ok) return;   // set() is reloading the app into the new version
        go.disabled = false; later.disabled = false; go.textContent = goLbl;
        var er = el.querySelector(".oa-err"); er.hidden = false;
        er.textContent = "Couldn't restart now. The new version opens the next time you start the app.";
      });
    });
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add("on"); }); });
    // The banner leaves by itself, like a notification, so it never sits over the screen's own top bar. That is not a
    // Later: the question comes back on Home.
    if (banner) {
      var arm = function () { if (hideT) clearTimeout(hideT); hideT = setTimeout(function () { hideT = null; if (_askEl === el && !go.disabled) { close(); askRestart(); } }, BANNER_MS); };
      el.querySelector(".oa-box").addEventListener("pointerdown", function () { if (hideT) { clearTimeout(hideT); hideT = null; } });
      el.querySelector(".oa-box").addEventListener("pointerup", arm);
      arm();
    }
  }

  /* Automatic updates on: download quietly in the background as soon as the app opens (one download; a tap in Settings
   * joins it), then ask before restarting. Off: the banner offers the update and nothing downloads until a tap. */
  function maybeAutoApply(pending) {
    if (!isAuto()) { showBanner(pending); return; }
    install(pending, null, "ready").then(function (res) { if (res.ok) askRestart(); else showBanner(pending); });
  }

  var CHECK_COOLDOWN_MS = 30 * 60 * 1000;   // checks on returning to the app: at most once per 30 min (every cold open checks)
  function dueForBackgroundCheck() {
    try { var t = parseInt(localStorage.getItem(LASTCHECK) || "0", 10); return !t || (Date.now() - t) > CHECK_COOLDOWN_MS; } catch (e) { return true; }
  }
  function backgroundCheck(force) {
    if (!isNative() || !plugin() || (force !== true && !dueForBackgroundCheck())) return;
    check().then(function (r) { if (r && r.status === "available") maybeAutoApply({ version: r.version, zipUrl: r.zipUrl, zipHash: r.zipHash, zipSize: r.zipSize || 0 }); });
  }

  try {
    if (isNative()) {
      setTimeout(function () { backgroundCheck(true); }, 4000);   // every open: clear of the boot burst, then check and download
      var A = appPlugin();
      if (A && A.addListener) A.addListener("appStateChange", function (st) { if (st && st.isActive) backgroundCheck(); else _hiddenAt = Date.now(); });
    }
  } catch (e) {}
})();
