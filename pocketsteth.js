/* pocketsteth.js - PocketSteth inside CliniX (lazy-loaded on row tap).
 * Single global: SMD_POCKETSTETH. All UI scoped under #clinixRoot .ps-*.
 * ES5 only. Raw recordings are never altered; filtered views are labelled.
 * No network calls, no motion sensors, no auto-start, no moving-average filters. */
(function (G) {
  "use strict";

  var STANDING_LINE = "For learning only. A quiet or clear recording does not rule out heart disease.";
  var BT_WARNING = "Sound arrives late over Bluetooth. Do not time it against a pulse.";
  var BT_SPEAKER_WARNING = "Use earphones, not a Bluetooth speaker.";
  var CLEAN_WARN = "Quiet parts are turned down. This can hide a continuous murmur, so listen to the original too.";
  var CLEAN_CHIP = "May hide a continuous murmur";
  var MISSING_PLUGIN_MSG = "This needs the newest version of the app.";
  var NON_BUILTIN_MIC_MSG = "This is not the phone's own mic";
  var LIMITING_WARN_MSG = "Too loud for a true comparison. Turn the gain down.";
  var REVIEW_GAIN_HINT = "Turn up gain to hear";
  var SHARE_RAW_WARN = "The original also holds voices and room sounds.";
  var RECORD_MAX_SEC = 20;
  var MIC_COMPARE_SEC = 6;
  var LONG_RUN_SEC = 1800;
  var SESSION_STALE_MS = 30 * 60 * 1000;
  var TRACE_RATE = 200;
  var TRACE_WINDOW_SEC = 4;
  var TRACE_BUF_LEN = TRACE_RATE * TRACE_WINDOW_SEC;
  var RULER_H = 18;
  var MAX_GAIN_DB = 60;
  var GAIN_MIN = 0;
  var GAIN_MAX = 60;
  var GAIN_STEP = 6;
  var ZOOM_STEPS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
  var TIME_ZOOM_STEPS = [1, 2, 4, 8];

  var QUALITY_TEXT = {
    checking: "Checking",
    good: "Good contact",
    weak: "Weak: check the mic edge is on the skin",
    noisy: "Noisy: hold still, light even pressure",
    clipping: "Too loud: ease off"
  };

  var FILTER_LABEL = {
    raw: "Original sound",
    clean: "Cleaned",
    bell: "Filtered: Bell",
    diaphragm: "Filtered: Diaphragm",
    wide: "Filtered: Wide"
  };

  var FILTER_SHORT = {
    raw: "Original",
    clean: "Clean",
    bell: "Bell",
    diaphragm: "Diaphragm",
    wide: "Wide"
  };

  var EDGE_TEXT = {
    bottom: "Bottom edge",
    front: "Front, near the earpiece",
    back: "Back, near the camera",
    top: "Top edge",
    unknown: "Check phone edge"
  };

  var SOURCE_LABEL = {
    measurement: "Measurement (iOS)",
    unprocessed: "Unprocessed",
    voice_recognition: "Voice recognition",
    "default": "Default (no effects)"
  };

  // Front-view orientation: person's right sits on the viewer's left.
  var SITES = [
    { id: "aortic", name: "Aortic", loc: "2nd right space by the breastbone", px: 42.2, py: 36.1, posture: "sitting" },
    { id: "pulmonary", name: "Pulmonary", loc: "2nd left space by the breastbone", px: 59.1, py: 36.1, posture: "sitting" },
    { id: "tricuspid", name: "Tricuspid", loc: "Lower left breastbone edge", px: 58.4, py: 72.9, posture: "supine" },
    { id: "mitral", name: "Mitral", loc: "5th left space, midclavicular line", px: 73, py: 82.6, posture: "left_lateral" }
  ];

  var SITE_ORDER = { aortic: 0, pulmonary: 1, tricuspid: 2, mitral: 3 };

  var POSTURES = [
    { id: "sitting", img: "sitting", name: "Sitting" },
    { id: "supine", img: "supine", name: "Lying flat" },
    { id: "left_lateral", img: "side", name: "On left side" }
  ];

  var PREPARE_ITEMS = [
    "Case off",
    "Bare skin",
    "Quiet room",
    "Wipe the phone",
    "Light even pressure",
    "Not on a rib"
  ];

  /* Pure helpers (exported for test/pocketsteth.test.mjs) */

  function clampGain(db) {
    var n = Number(db);
    if (!isFinite(n)) return 0;
    var snapped = Math.round(n / GAIN_STEP) * GAIN_STEP;
    if (snapped < GAIN_MIN) return GAIN_MIN;
    if (snapped > GAIN_MAX) return GAIN_MAX;
    return snapped;
  }

  function stepZoom(current, delta) {
    var idx = ZOOM_STEPS.indexOf(current);
    if (idx < 0) idx = 0;
    var next = idx + (delta > 0 ? 1 : -1);
    if (next < 0) next = 0;
    if (next >= ZOOM_STEPS.length) next = ZOOM_STEPS.length - 1;
    return ZOOM_STEPS[next];
  }

  function stepTimeZoom(current, delta) {
    var idx = TIME_ZOOM_STEPS.indexOf(current);
    if (idx < 0) idx = 0;
    var next = idx + (delta > 0 ? 1 : -1);
    if (next < 0) next = 0;
    if (next >= TIME_ZOOM_STEPS.length) next = TIME_ZOOM_STEPS.length - 1;
    return TIME_ZOOM_STEPS[next];
  }

  function fitAmpZoom(mins, maxs) {
    var a = mins || [], b = maxs || [];
    var n = Math.max(a.length, b.length);
    var peak = 0, i, v;
    for (i = 0; i < n; i++) {
      if (i < a.length) {
        v = Math.abs(Number(a[i]) || 0);
        if (isFinite(v) && v > peak) peak = v;
      }
      if (i < b.length) {
        v = Math.abs(Number(b[i]) || 0);
        if (isFinite(v) && v > peak) peak = v;
      }
    }
    if (peak <= 0) return 1;
    var target = 0.9 / peak;
    var chosen = 1;
    for (i = 0; i < ZOOM_STEPS.length; i++) {
      if (ZOOM_STEPS[i] <= target) chosen = ZOOM_STEPS[i];
    }
    return chosen;
  }

  function computeCompareScales(tracesById, ids, fitEach) {
    var out = {}, list = ids || [], i, id, tr;
    if (fitEach) {
      for (i = 0; i < list.length; i++) {
        id = list[i];
        tr = tracesById && tracesById[id];
        out[id] = tr ? fitAmpZoom(tr.min, tr.max) : 1;
      }
      return out;
    }
    var allMin = [], allMax = [];
    for (i = 0; i < list.length; i++) {
      tr = tracesById && tracesById[list[i]];
      if (!tr) continue;
      if (tr.min) allMin = allMin.concat(tr.min);
      if (tr.max) allMax = allMax.concat(tr.max);
    }
    var shared = fitAmpZoom(allMin, allMax);
    for (i = 0; i < list.length; i++) out[list[i]] = shared;
    return out;
  }

  function postureName(id) {
    for (var i = 0; i < POSTURES.length; i++) {
      if (POSTURES[i].id === id) return POSTURES[i].name;
    }
    return id ? String(id) : "Not recorded";
  }

  function isSessionStale(lastIso, nowMs) {
    if (!lastIso) return false;
    var t = Date.parse(lastIso);
    if (isNaN(t)) return false;
    var now = typeof nowMs === "number" ? nowMs : Date.now();
    return (now - t) > SESSION_STALE_MS;
  }

  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  function fmtBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b >= 1048576) return (b / 1048576).toFixed(1) + " MB";
    if (b >= 1024) return Math.round(b / 1024) + " KB";
    return b + " B";
  }

  function fmtDate(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso || "");
      var hh = d.getHours(), mm = d.getMinutes();
      return d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear() + " " +
        (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
    } catch (e) {
      return String(iso || "");
    }
  }

  function siteById(id) {
    for (var i = 0; i < SITES.length; i++) if (SITES[i].id === id) return SITES[i];
    return SITES[3];
  }

  function siteName(id) {
    for (var i = 0; i < SITES.length; i++) if (SITES[i].id === id) return SITES[i].name;
    return id ? String(id) : "Unknown site";
  }

  function edgeText(edge) {
    return EDGE_TEXT[edge] || EDGE_TEXT.unknown;
  }

  function qualityText(state) {
    return QUALITY_TEXT[state] || QUALITY_TEXT.checking;
  }

  function filterLabel(filter) {
    return FILTER_LABEL[filter] || FILTER_LABEL.bell;
  }

  function isBluetooth(output) {
    return !!(output && output.type === "bluetooth");
  }

  function isDelayedOutput(output) {
    return !!(output && (output.type === "bluetooth" || output.type === "hearing"));
  }

  function isHeadphoneRoute(output) {
    return !!(output && output.canMonitor);
  }

  function defaultSource(sources) {
    var list = sources || [], i, pref = ["measurement", "unprocessed", "voice_recognition", "default"], p;
    for (p = 0; p < pref.length; p++) {
      for (i = 0; i < list.length; i++) {
        if (list[i].id === pref[p] && list[i].supported) return list[i].id;
      }
    }
    for (i = 0; i < list.length; i++) if (list[i].supported) return list[i].id;
    return "default";
  }

  function makeSessionId() {
    var rnd = Math.floor(Math.random() * 0xffff).toString(16);
    return "sess-" + Date.now().toString(36) + "-" + rnd;
  }

  // Deterministic anonymous short code so sittings never carry personal names.
  function anonSessionCode(sessionId) {
    var s = String(sessionId || "default");
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    var hex = (h & 0xffff).toString(16).toUpperCase();
    while (hex.length < 4) hex = "0" + hex;
    return "S-" + hex;
  }

  function groupRecordings(recordings) {
    var map = {}, order = [], i, r, sid, g;
    var list = (recordings || []).slice();
    for (i = 0; i < list.length; i++) {
      r = list[i];
      if (!r) continue;
      sid = r.sessionId || "unsorted";
      if (!map[sid]) {
        g = { sessionId: sid, code: anonSessionCode(sid), latest: r.createdAt || "", items: [] };
        map[sid] = g;
        order.push(g);
      }
      map[sid].items.push(r);
      if ((r.createdAt || "") > map[sid].latest) map[sid].latest = r.createdAt || "";
    }
    order.sort(function (a, b) {
      if (a.latest > b.latest) return -1;
      if (a.latest < b.latest) return 1;
      return 0;
    });
    for (i = 0; i < order.length; i++) {
      order[i].items.sort(function (a, b) {
        var sa = Object.prototype.hasOwnProperty.call(SITE_ORDER, a.site) ? SITE_ORDER[a.site] : 99;
        var sb = Object.prototype.hasOwnProperty.call(SITE_ORDER, b.site) ? SITE_ORDER[b.site] : 99;
        if (sa !== sb) return sa - sb;
        if ((a.createdAt || "") > (b.createdAt || "")) return -1;
        if ((a.createdAt || "") < (b.createdAt || "")) return 1;
        return 0;
      });
    }
    return order;
  }

  // Holds incoming trace batches until delayMs elapses so sound and trace line up while monitoring.
  function createDelayBuffer(delayMs) {
    var delay = Math.max(0, Number(delayMs) || 0);
    var queue = [];
    return {
      push: function (batch, nowMs) {
        if (!batch) return;
        var t = (typeof nowMs === "number") ? nowMs : Date.now();
        queue.push({ at: t + delay, batch: batch });
      },
      drain: function (nowMs) {
        var t = (typeof nowMs === "number") ? nowMs : Date.now();
        var out = [];
        while (queue.length && queue[0].at <= t) out.push(queue.shift().batch);
        return out;
      },
      setDelay: function (ms) {
        delay = Math.max(0, Number(ms) || 0);
      },
      getDelay: function () { return delay; },
      pending: function () { return queue.length; },
      clear: function () { queue.length = 0; }
    };
  }

  // Counts discrete tap peaks from rawPeak batches with cooldown to avoid double counting one tap.
  function createPeakCounter(threshold, cooldownMs) {
    var thr = typeof threshold === "number" ? threshold : 0.32;
    var cd = typeof cooldownMs === "number" ? cooldownMs : 220;
    var count = 0, lastAt = -1e9, maxPeak = 0, lastPeak = 0, armed = true;
    return {
      update: function (rawPeak, nowMs) {
        var p = Number(rawPeak) || 0;
        var t = typeof nowMs === "number" ? nowMs : Date.now();
        lastPeak = p;
        if (p > maxPeak) maxPeak = p;
        if (p < thr * 0.55) armed = true;
        if (p >= thr && armed && (t - lastAt) >= cd) {
          count++;
          lastAt = t;
          armed = false;
          return true;
        }
        return false;
      },
      get: function () { return { count: count, maxPeak: maxPeak, lastPeak: lastPeak }; },
      reset: function () { count = 0; lastAt = -1e9; maxPeak = 0; lastPeak = 0; armed = true; }
    };
  }

  function errorMessage(code) {
    switch (code) {
      case "NO_PERMISSION":
        return "Microphone access is turned off. Open Phone Settings, choose StewardMD, and turn on Microphone.";
      case "NO_HEADPHONES":
        return "Connect wired or Bluetooth headphones for live listening. You can record first without headphones.";
      case "INPUT_UNAVAILABLE":
        return "The chosen microphone is not available right now. Pick another microphone and try again.";
      case "BUSY":
        return "Audio is busy. Stop any other recording or call, then try again.";
      case "STORAGE_FULL":
        return "Phone storage is full. Delete old recordings or free space on the phone before recording.";
      case "MISSING_PLUGIN":
        return MISSING_PLUGIN_MSG;
      case "ENGINE":
      default:
        return "The audio engine could not start. Close any other audio app and try again.";
    }
  }

  function interruptMessage(reason, hasRecording, errorCode) {
    if (errorCode === "STORAGE_FULL") {
      return hasRecording
        ? "The phone is full. The part recorded was kept."
        : "The phone is full. Recording stopped.";
    }
    if (reason === "call") {
      return hasRecording
        ? "Stopped because a call arrived. The recording was saved."
        : "Stopped because a call arrived.";
    }
    if (reason === "headphones_removed") {
      return hasRecording
        ? "Headphones were unplugged, so live sound stopped. The recording was saved."
        : "Headphones were unplugged, so live listening stopped.";
    }
    if (reason === "background") {
      return hasRecording
        ? "Stopped when the app went to the background. The recording was saved."
        : "Stopped when the app went to the background.";
    }
    return hasRecording
      ? "Stopped unexpectedly. The recording was saved."
      : "Stopped unexpectedly.";
  }

  function numOrNull(v) {
    return (typeof v === "number" && isFinite(v)) ? v : null;
  }

  function fmtMsOrNotReported(v) {
    return (typeof v === "number" && isFinite(v)) ? Math.round(v) + " ms" : "Not reported";
  }

  function sumThreeLatency(inputMs, outputMs, pipelineMs) {
    if (typeof inputMs === "number" && isFinite(inputMs) &&
        typeof outputMs === "number" && isFinite(outputMs) &&
        typeof pipelineMs === "number" && isFinite(pipelineMs)) {
      return inputMs + outputMs + pipelineMs;
    }
    return null;
  }

  function formatBenchReport(info) {
    info = info || {};
    var out = info.output || {};
    var tot = sumThreeLatency(info.inputLatencyMs, info.outputLatencyMs, info.pipelineMs);
    var lines = [
      "PocketSteth phase 0 check",
      "Model: " + (info.model || "unknown"),
      "OS: " + (info.os || "unknown"),
      "Output: " + (out.name || "none") + " (" + (out.type || "none") + ")",
      "Active mic: " + (info.activeInput || "Not reported") + (info.activeInputBuiltin === false ? " (" + NON_BUILTIN_MIC_MSG + ")" : ""),
      "Mic check phone peaks: " + (info.micPhonePeaks != null ? info.micPhonePeaks : "not run") + " (max " + fmtPeak(info.micPhoneMax) + ")",
      "Mic check earphone peaks: " + (info.micEarPeaks != null ? info.micEarPeaks : "not run") + " (max " + fmtPeak(info.micEarMax) + ")",
      "Delay (reported by the phone, not measured): input " + fmtMsOrNotReported(info.inputLatencyMs) + ", output " + fmtMsOrNotReported(info.outputLatencyMs) + ", our buffer " + fmtMsOrNotReported(info.pipelineMs) + ", total " + fmtMsOrNotReported(tot),
      "Long run: " + (info.longSeconds != null ? info.longSeconds + " s" : "not run") +
        ", underruns " + (info.longUnderruns != null ? info.longUnderruns : "-") +
        ", overruns " + (info.longOverruns != null ? info.longOverruns : "-") +
        ", drift " + (info.longDriftMs != null ? info.longDriftMs + " ms" : "-") +
        ", limiter hits " + (info.longLimiterHits != null ? info.longLimiterHits : "-"),
      "Knock check limiter hits: " + (info.knockLimiterHits != null ? info.knockLimiterHits : "not run") + " (max raw peak " + fmtPeak(info.knockMaxPeak) + ")"
    ];
    return lines.join("\n");
  }

  function fmtPeak(v) { return (typeof v === "number" && isFinite(v)) ? v.toFixed(2) : "-"; }
  function fmtMs(v) { return fmtMsOrNotReported(v); }
  function sumLatency(a, b) {
    if (typeof a === "number" && isFinite(a) && typeof b === "number" && isFinite(b)) return a + b;
    return null;
  }

  function preferredMicKey(model) {
    return "smd_ps_mic_" + String(model || "default").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  }

  function savePreferredMic(model, inputId) {
    try {
      if (G.localStorage && inputId) G.localStorage.setItem(preferredMicKey(model), String(inputId));
    } catch (e) {}
  }

  function loadPreferredMic(model) {
    try { return G.localStorage ? G.localStorage.getItem(preferredMicKey(model)) : null; } catch (e) { return null; }
  }

  /* Plugin bridge */

  function getPlugin() {
    try {
      var cap = G.Capacitor;
      if (cap && cap.Plugins && cap.Plugins.PocketSteth) return cap.Plugins.PocketSteth;
      if (G.PocketStethPlugin) return G.PocketStethPlugin;
      return null;
    } catch (e) {
      return null;
    }
  }

  /* Murmur check module (pocketsteth-murmur.js, lazy-loaded on first tap) */ // pocketsteth

  // Hidden until checked on adult phone recordings: it learned from children's digital-stethoscope recordings. // pocketsteth
  var MURMUR_ON = false; // pocketsteth
  function getMurmur() { try { return G.SMD_POCKETSTETH_MURMUR || null; } catch (e) { return null; } } // pocketsteth
  var murmurLoading = null; // pocketsteth
  function loadMurmur() { // pocketsteth
    if (getMurmur()) return Promise.resolve(getMurmur()); // pocketsteth
    if (murmurLoading) return murmurLoading; // pocketsteth
    murmurLoading = new Promise(function (res, rej) { // pocketsteth
      var s = document.createElement("script"); // pocketsteth
      s.src = "/pocketsteth-murmur.js?v=psm1"; // pocketsteth
      s.async = false; // pocketsteth
      s.onload = function () { res(getMurmur()); }; // pocketsteth
      s.onerror = function () { murmurLoading = null; rej(new Error("load pocketsteth-murmur.js")); }; // pocketsteth
      document.head.appendChild(s); // pocketsteth
    }); // pocketsteth
    return murmurLoading; // pocketsteth
  } // pocketsteth
  function sessionSiteRecordings(rec) { // pocketsteth
    var latest = {}, order = []; // pocketsteth
    (S.recordings || []).forEach(function (r) { // pocketsteth
      if (!rec || r.sessionId !== rec.sessionId || !r.site) return; // pocketsteth
      if (!latest[r.site]) order.push(r.site); // pocketsteth
      if (!latest[r.site] || String(r.createdAt) > String(latest[r.site].createdAt)) latest[r.site] = r; // pocketsteth
    }); // pocketsteth
    if (rec && !latest[rec.site]) { latest[rec.site] = rec; order.push(rec.site); } // pocketsteth
    return order.map(function (site) { // pocketsteth
      var r = latest[site]; // pocketsteth
      return { id: r.id, site: r.site, siteName: siteName(r.site) }; // pocketsteth
    }); // pocketsteth
  } // pocketsteth
  function murmurCardHtml(rec) { // pocketsteth
    var M = getMurmur(); // pocketsteth
    if (M) return M.cardHtml(rec, sessionSiteRecordings(rec).length); // pocketsteth
    return '<section class="ps-card ps-murmur"><h2 class="ps-sec-h">Check this recording</h2>' + // pocketsteth
      '<p class="ps-meta">Check this recording on this phone. First use downloads the model once (77 MB). Recordings stay on the phone.</p>' + // pocketsteth
      '<div class="ps-btn-row" style="margin-top:10px">' + // pocketsteth
      '<button type="button" class="ps-btn ps-btn--sm ps-btn--primary" data-act="ps-murmur-one">Check recording</button></div></section>'; // pocketsteth
  } // pocketsteth
  function startMurmur(allSites) { // pocketsteth
    var rec = S.reviewRec; // pocketsteth
    if (!rec) return; // pocketsteth
    loadMurmur().then(function (M) { // pocketsteth
      if (!M) { toast("Could not load the check. Try again."); return; } // pocketsteth
      var recs = allSites ? sessionSiteRecordings(rec) // pocketsteth
        : [{ id: rec.id, site: rec.site, siteName: siteName(rec.site) }]; // pocketsteth
      M.startAnalyse(recs, getPlugin(), rec.id, function () { rerender(true); }); // pocketsteth
      rerender(true); // pocketsteth
    }, function () { toast("Could not load the check. Check your connection and try again."); }); // pocketsteth
  } // pocketsteth

  /* Module state */

  var X = null;
  var cssDone = false;
  var listenerHandles = [];
  var listenersWiredFor = null;
  var lifecycleWired = false;
  var rafId = 0;
  var timerTick = 0;
  var startToken = 0;
  var ringMin = new Array(TRACE_BUF_LEN);
  var ringMax = new Array(TRACE_BUF_LEN);
  var ringHead = 0;
  var ringCount = 0;
  var delayBuf = createDelayBuffer(0);
  var phoneCounter = createPeakCounter(0.32, 220);
  var earCounter = createPeakCounter(0.32, 220);
  var reviewDrag = { active: false, pinchDist: 0 };

  function resetRing() {
    for (var i = 0; i < TRACE_BUF_LEN; i++) { ringMin[i] = 0; ringMax[i] = 0; }
    ringHead = 0;
    ringCount = 0;
    delayBuf.clear();
  }
  resetRing();

  function blankState() {
    return {
      view: "setup",
      viewStack: [],
      pluginMissing: false,
      loaded: false,
      banner: null,          // { kind: "warn"|"bad"|"ok", title, msg, code, recId }
      permissionRefused: false,
      mode: "record",        // "record" | "live"
      site: "mitral",
      posture: "left_lateral",
      filter: "bell",
      gainDb: 18,
      graphZoom: 1,
      inputId: "",
      source: "",
      inputs: [],
      sources: [],
      model: "",
      os: "",
      output: { name: "No headphones", type: "none", canMonitor: false },
      sessionId: makeSessionId(),
      lastRecAtIso: null,
      consentOk: false,
      preferredMic: null,
      // Active capture
      starting: false,
      startPurpose: "",
      running: false,
      monitoring: false,
      limiting: false,
      activeInput: "",
      activeInputBuiltin: null,
      runPurpose: "main",    // "main" | "compare" | "mic-phone" | "mic-ear" | "delay" | "long" | "knock"
      runStartMs: 0,
      runMaxSec: RECORD_MAX_SEC,
      elapsedSec: 0,
      inputLatencyMs: null,
      outputLatencyMs: null,
      pipelineMs: null,
      qualityState: "checking",
      qualityScore: 0,
      // Review
      recordings: [],
      recordingsLoaded: false,
      reviewRec: null,
      reviewFilter: "bell",
      reviewTrace: null,     // { min:[], max:[], durationSec }
      reviewZoom: 1,
      reviewAmpZoom: 1,
      reviewRate: 1,
      reviewLoop: false,
      reviewGainDb: 0,
      reviewGainChanged: false,
      reviewPlaying: false,
      reviewPosSec: 0,
      shareOpen: false,
      shareFilter: "bell",
      confirmDeleteId: null,
      confirmDeleteAll: false,
      // Compare two saved sites
      compareIds: [],
      compareTraces: {},
      compareFitEach: false,
      // Compare mics flow
      micStep: 0,
      micResults: [],        // [{ input, rec, trace, qualityState, qualityScore }]
      // Bench checks
      benchTab: "list",      // "list" | "mic" | "delay" | "long" | "knock"
      benchMicPhase: "phone",
      benchPhone: { count: 0, maxPeak: 0, lastPeak: 0 },
      benchEar: { count: 0, maxPeak: 0, lastPeak: 0 },
      benchDelay: { inputMs: null, outputMs: null, pipelineMs: null },
      benchLong: { seconds: 0, underruns: 0, overruns: 0, ringFillMs: 0, delayDriftMs: 0, limiterHits: 0, activeInput: "", activeOutput: "" },
      benchKnock: { limiterHits: 0, maxPeak: 0, seconds: 0 },
      benchCopied: "",
      benchCopyText: ""
    };
  }

  var S = blankState();

  /* Helpers */

  function esc(s) {
    if (X && X.esc) return X.esc(s);
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function ic(n) {
    if (X && X.ic) return X.ic(n);
    return '<span class="material-symbols-rounded" aria-hidden="true">' + esc(n) + "</span>";
  }

  function haptic(k) { try { if (X && X.haptic) X.haptic(k); } catch (e) {} }
  function toast(m) { try { if (X && X.toast) X.toast(m); } catch (e) {} }

  function injectCss() {
    if (cssDone || !G.document || !G.document.head) return;
    cssDone = true;
    if (G.document.querySelector('link[href^="/pocketsteth.css"]')) return;
    var l = G.document.createElement("link");
    l.rel = "stylesheet";
    l.href = "/pocketsteth.css?v=ps8";
    G.document.head.appendChild(l);
  }

  function scrollTop() {
    try {
      var h = G.document && G.document.getElementById("clinixScroll");
      if (h) h.scrollTop = 0;
    } catch (e) {}
  }

  function currentHost() {
    return G.document ? G.document.getElementById("clinixScroll") : null;
  }

  function rerender(keepScroll) {
    var h = currentHost();
    if (!h) return;
    var prev = 0;
    if (keepScroll) { try { prev = h.scrollTop || 0; } catch (e) {} }
    render(h, X);
    if (keepScroll) { try { h.scrollTop = prev; } catch (e) {} }
  }

  function isActiveScreen() {
    try {
      if (G.CLINIX && G.CLINIX.isOpen && !G.CLINIX.isOpen()) return false;
      return !!(X && X.top ? X.top() === "ps" : true);
    } catch (e) { return true; }
  }

  function isStartStillValid(tok) {
    if (tok !== startToken) return false;
    if (G.document && G.document.hidden) return false;
    return isActiveScreen();
  }

  function cancelPendingStart() {
    startToken++;
    S.starting = false;
    S.startPurpose = "";
  }

  function startNewPerson(goToSetup) {
    if (S.starting || S.running || S.reviewPlaying) stop();
    S.sessionId = makeSessionId();
    S.lastRecAtIso = null;
    S.consentOk = false;
    S.site = "mitral";
    S.posture = siteById("mitral").posture;
    S.banner = { kind: "ok", title: "New person", msg: "Sitting " + anonSessionCode(S.sessionId) + ". Ask the person for consent before recording." };
    if (goToSetup) {
      S.view = "setup";
      S.viewStack = [];
    }
    rerender(false);
    scrollTop();
  }

  function latestRecIsoForSession(sid) {
    var latest = S.lastRecAtIso || null;
    for (var i = 0; i < S.recordings.length; i++) {
      var r = S.recordings[i];
      if (!r || r.sessionId !== sid || !r.createdAt) continue;
      if (!latest || r.createdAt > latest) latest = r.createdAt;
    }
    return latest;
  }

  function maybeRotateStaleSession() {
    var lastIso = latestRecIsoForSession(S.sessionId);
    if (isSessionStale(lastIso, Date.now())) {
      S.sessionId = makeSessionId();
      S.lastRecAtIso = null;
      S.consentOk = false;
      S.site = "mitral";
      S.posture = siteById("mitral").posture;
      return true;
    }
    return false;
  }

  function pushView(v) {
    if (S.view !== v) S.viewStack.push(S.view);
    S.view = v;
    S.banner = null;
    S.shareOpen = false;
    S.confirmDeleteId = null;
    S.confirmDeleteAll = false;
    rerender(false);
    scrollTop();
  }

  function hasAndroidSources() {
    for (var i = 0; i < S.sources.length; i++) {
      if (S.sources[i].id !== "measurement" && S.sources[i].supported) return true;
    }
    return false;
  }

  function activeInputObj() {
    for (var i = 0; i < S.inputs.length; i++) {
      if (S.inputs[i].id === S.inputId) return S.inputs[i];
    }
    return S.inputs[0] || null;
  }

  function findRecording(id) {
    for (var i = 0; i < S.recordings.length; i++) {
      if (S.recordings[i].id === id) return S.recordings[i];
    }
    return null;
  }

  function outputLabel() {
    var o = S.output || { name: "No headphones", type: "none", canMonitor: false };
    if (!o.name || o.type === "none") return "No headphones";
    if (o.type === "speaker") return "Phone speaker (not for live listening)";
    return o.name;
  }

  function outputRouteSub() {
    var o = S.output || { type: "none", canMonitor: false };
    if (o.canMonitor && o.type === "bluetooth") return "Ready for live listening (Bluetooth delay applies)";
    if (o.canMonitor && o.type === "hearing") return "Ready for live listening (delay applies)";
    if (o.canMonitor) return "Ready for live listening";
    return "Record first, then play back";
  }

  /* Plugin lifecycle & event listeners */

  function removeListeners() {
    for (var i = 0; i < listenerHandles.length; i++) {
      try { if (listenerHandles[i] && listenerHandles[i].remove) listenerHandles[i].remove(); } catch (e) {}
    }
    listenerHandles = [];
    listenersWiredFor = null;
  }

  function wireListeners(p) {
    if (!p || !p.addListener || listenersWiredFor === p) return;
    removeListeners();
    listenersWiredFor = p;
    var pairs = [
      ["trace", onTraceEvent],
      ["quality", onQualityEvent],
      ["stats", onStatsEvent],
      ["routeChanged", onRouteChanged],
      ["interrupted", onInterrupted],
      ["playback", onPlaybackEvent]
    ];
    for (var i = 0; i < pairs.length; i++) {
      try {
        var h = p.addListener(pairs[i][0], pairs[i][1]);
        if (h && typeof h.then === "function") {
          h.then(function (resolved) { listenerHandles.push(resolved); }, function () {});
        } else if (h) {
          listenerHandles.push(h);
        }
      } catch (e) {}
    }
  }

  function wireLifecycle() {
    if (lifecycleWired || !G.document || !G.addEventListener) return;
    lifecycleWired = true;
    G.document.addEventListener("visibilitychange", function () {
      if (!G.document.hidden && isActiveScreen() && S.view === "setup") lookForEarphones();
      if (G.document.hidden && (S.starting || S.running || S.reviewPlaying)) {
        stopFromBackground();
      }
    });
    G.addEventListener("pagehide", function () {
      if (S.starting || S.running || S.reviewPlaying) stopFromBackground();
    });
    G.addEventListener("resize", function () {
      if (!isActiveScreen()) return;
      drawLiveCanvas();
      drawReviewCanvas();
      drawCompareCanvases();
    });
  }

  function stopFromBackground() {
    var wasRec = S.running && S.runPurpose === "main" && S.mode === "record";
    stop().then(function (rec) {
      if (rec) {
        S.banner = { kind: "ok", title: "Recording stopped and saved", msg: interruptMessage("background", true), recId: rec.id };
      } else if (wasRec) {
        S.banner = { kind: "warn", title: "Stopped in background", msg: interruptMessage("background", false) };
      }
      if (isActiveScreen()) rerender(true);
    });
  }

  function onTraceEvent(ev) {
    if (!ev || !S.running) return;
    var now = Date.now();
    if (S.runPurpose === "mic-phone") {
      phoneCounter.update(ev.rawPeak, now);
      S.benchPhone = phoneCounter.get();
      updateBenchMicDom();
    } else if (S.runPurpose === "mic-ear") {
      earCounter.update(ev.rawPeak, now);
      S.benchEar = earCounter.get();
      updateBenchMicDom();
    } else if (S.runPurpose === "knock") {
      var pk = Number(ev.rawPeak) || 0;
      if (pk > S.benchKnock.maxPeak) S.benchKnock.maxPeak = pk;
      updateBenchKnockDom();
    }
    if (S.monitoring && delayBuf.getDelay() > 0) {
      delayBuf.push(ev, now);
    } else {
      appendTraceBatch(ev);
    }
  }

  function appendTraceBatch(ev) {
    var mins = ev.min || [];
    var maxs = ev.max || [];
    var n = Math.min(mins.length, maxs.length);
    for (var i = 0; i < n; i++) {
      ringMin[ringHead] = Number(mins[i]) || 0;
      ringMax[ringHead] = Number(maxs[i]) || 0;
      ringHead = (ringHead + 1) % TRACE_BUF_LEN;
      if (ringCount < TRACE_BUF_LEN) ringCount++;
    }
  }

  function onQualityEvent(ev) {
    if (!ev || !S.running) return;
    S.qualityState = ev.state || "checking";
    S.qualityScore = typeof ev.score === "number" ? Math.max(0, Math.min(1, ev.score)) : 0;
    updateQualityDom();
  }

  function onStatsEvent(ev) {
    if (!ev || !S.running) return;
    if (ev.activeInput) S.activeInput = ev.activeInput;
    if (typeof ev.activeInputBuiltin === "boolean") S.activeInputBuiltin = ev.activeInputBuiltin;
    if (typeof ev.inputLatencyMs === "number" || ev.inputLatencyMs === null) {
      S.inputLatencyMs = numOrNull(ev.inputLatencyMs);
    }
    if (typeof ev.outputLatencyMs === "number" || ev.outputLatencyMs === null) {
      S.outputLatencyMs = numOrNull(ev.outputLatencyMs);
    }
    if (typeof ev.pipelineMs === "number" || ev.pipelineMs === null) {
      S.pipelineMs = numOrNull(ev.pipelineMs);
    }
    if (typeof ev.limiting === "boolean") {
      S.limiting = ev.limiting;
      updateLimitingDom();
    }
    if (S.runPurpose === "mic-phone" || S.runPurpose === "mic-ear") {
      updateBenchMicDom();
    }
    // Some phones report no delay until the sound has been running for a second.
    if (S.runPurpose === "delay") {
      S.benchDelay = { inputMs: S.inputLatencyMs, outputMs: S.outputLatencyMs, pipelineMs: S.pipelineMs };
    }
    if (S.runPurpose === "long") {
      S.benchLong = {
        seconds: ev.seconds || 0,
        underruns: ev.underruns || 0,
        overruns: ev.overruns || 0,
        ringFillMs: ev.ringFillMs || 0,
        delayDriftMs: ev.delayDriftMs || 0,
        limiterHits: ev.limiterHits || 0,
        activeInput: ev.activeInput || "",
        activeOutput: ev.activeOutput || ""
      };
      updateBenchLongDom();
    } else if (S.runPurpose === "knock") {
      S.benchKnock.limiterHits = ev.limiterHits || 0;
      S.benchKnock.seconds = ev.seconds || 0;
      updateBenchKnockDom();
    }
  }

  function onRouteChanged(ev) {
    if (!ev) return;
    var prevCanMonitor = isHeadphoneRoute(S.output);
    if (ev.output) S.output = ev.output;
    if (ev.activeInput) S.activeInput = ev.activeInput;
    if (typeof ev.activeInputBuiltin === "boolean") S.activeInputBuiltin = ev.activeInputBuiltin;
    if (typeof ev.monitoring === "boolean") S.monitoring = ev.monitoring;
    if (S.view === "review" && !prevCanMonitor && isHeadphoneRoute(S.output)) {
      S.reviewGainDb = GAIN_MIN;
      S.reviewGainChanged = false;
      if (S.reviewPlaying && getPlugin() && getPlugin().setGain) {
        getPlugin().setGain({ gainDb: GAIN_MIN }).catch(function () {});
      }
    }
    if (isActiveScreen()) {
      var btEl = G.document && G.document.getElementById("psBtWarn");
      if (btEl) btEl.hidden = !(S.monitoring && isDelayedOutput(S.output));
      var btSpEl = G.document && G.document.getElementById("psBtSpeakerWarn");
      if (btSpEl) btSpEl.hidden = !(S.monitoring && isBluetooth(S.output));
      if (S.view === "setup" || S.view === "review") rerender(true);
    }
  }

  function onInterrupted(ev) {
    clearTimers();
    cancelPendingStart();
    var purpose = S.runPurpose;
    var mode = S.mode;
    S.running = false;
    S.monitoring = false;
    S.limiting = false;
    var rec = ev && ev.recording ? ev.recording : null;
    var reason = (ev && ev.reason) || "other";
    var errCode = (ev && ev.error) || "";
    if (rec) {
      prependRecording(rec);
    }
    if (reason === "completed" && !errCode) {
      S.banner = null;
      if (purpose === "compare") {
        finishCompareMicResult(rec);
        return;
      }
      if (purpose === "main" && mode === "record" && rec) {
        openReviewForRec(rec, false);
        return;
      }
      if (isActiveScreen()) rerender(false);
      return;
    }
    if (rec) {
      S.reviewRec = rec;
      S.reviewFilter = rec.filter || "bell";
    }
    if (errCode === "STORAGE_FULL") {
      S.banner = {
        kind: "bad",
        title: "Phone storage is full",
        msg: interruptMessage(reason, !!rec, "STORAGE_FULL"),
        code: "STORAGE_FULL",
        recId: rec ? rec.id : null
      };
    } else {
      S.banner = {
        kind: reason === "headphones_removed" ? "warn" : "bad",
        title: reason === "call" ? "Call interrupted" : reason === "headphones_removed" ? "Headphones unplugged" : reason === "background" ? "Stopped in background" : "Audio interrupted",
        msg: interruptMessage(reason, !!rec, errCode),
        recId: rec ? rec.id : null
      };
    }
    if (S.view === "capture") {
      if (rec) {
        openReviewForRec(rec, true);
        return;
      }
      S.view = "setup";
    }
    if (isActiveScreen()) rerender(false);
  }

  function onPlaybackEvent(ev) {
    if (!ev) return;
    S.reviewPlaying = !!ev.playing;
    if (typeof ev.positionSec === "number") S.reviewPosSec = ev.positionSec;
    updatePlaybackDom();
    drawReviewCanvas();
  }

  function prependRecording(rec) {
    if (!rec || !rec.id) return;
    if (rec.sessionId === S.sessionId && rec.createdAt) {
      if (!S.lastRecAtIso || rec.createdAt > S.lastRecAtIso) S.lastRecAtIso = rec.createdAt;
    }
    for (var i = 0; i < S.recordings.length; i++) {
      if (S.recordings[i].id === rec.id) { S.recordings[i] = rec; return; }
    }
    S.recordings.unshift(rec);
  }

  /* Load device inputs, output route, and saved recordings */

  function refreshDevice() {
    var p = getPlugin();
    if (!p) {
      S.pluginMissing = true;
      S.loaded = true;
      return Promise.resolve(false);
    }
    S.pluginMissing = false;
    wireListeners(p);
    var pIn = p.listInputs ? p.listInputs() : Promise.resolve({ inputs: [], sources: [], model: "", os: "" });
    var pOut = p.getOutput ? p.getOutput() : Promise.resolve({ name: "No headphones", type: "none", canMonitor: false });
    var pRec = p.listRecordings ? p.listRecordings() : Promise.resolve({ recordings: [] });
    return Promise.all([pIn, pOut, pRec]).then(function (res) {
      var info = res[0] || {};
      S.inputs = info.inputs || [];
      S.sources = info.sources || [];
      S.model = info.model || "";
      S.os = info.os || "";
      S.preferredMic = loadPreferredMic(S.model);
      if (!S.inputId) {
        if (S.preferredMic && findInput(S.preferredMic)) S.inputId = S.preferredMic;
        else if (S.inputs.length) S.inputId = S.inputs[0].id;
      }
      if (!S.source) S.source = defaultSource(S.sources);
      S.output = res[1] || { name: "No headphones", type: "none", canMonitor: false };
      S.recordings = (res[2] && res[2].recordings) || [];
      S.recordingsLoaded = true;
      S.loaded = true;
      maybeRotateStaleSession();
      return true;
    }, function (err) {
      S.loaded = true;
      S.banner = { kind: "bad", title: "Could not read audio devices", msg: errorMessage(err && err.code) };
      return false;
    });
  }

  // Earphones that are connected but idle are only visible once the app has claimed them.
  function claimEarphones() {
    var p = getPlugin();
    if (!p || !p.prepareOutput) return Promise.resolve(isHeadphoneRoute(S.output));
    return p.prepareOutput().then(function (o) {
      S.output = o || S.output;
      return isHeadphoneRoute(S.output);
    }, function () { return isHeadphoneRoute(S.output); });
  }

  function lookForEarphones() {
    if (S.mode !== "live" || S.starting || S.running) return;
    S.lookingEarphones = true;
    rerender(true);
    claimEarphones().then(function () {
      S.lookingEarphones = false;
      if (S.mode !== "live" || !isActiveScreen()) releaseEarphones();
      if (isActiveScreen() && S.view === "setup") rerender(true);
    });
  }

  function releaseEarphones() {
    var p = getPlugin();
    if (p && p.releaseOutput && !S.starting && !S.running) p.releaseOutput().catch(function () {});
  }

  function findInput(id) {
    for (var i = 0; i < S.inputs.length; i++) if (S.inputs[i].id === id) return S.inputs[i];
    return null;
  }

  /* Timers & canvas animation */

  function clearTimers() {
    if (rafId) {
      try { if (G.cancelAnimationFrame) G.cancelAnimationFrame(rafId); } catch (e) {}
      rafId = 0;
    }
    if (timerTick) {
      clearInterval(timerTick);
      timerTick = 0;
    }
  }

  function startRunLoops() {
    clearTimers();
    timerTick = setInterval(function () {
      if (!S.running) { clearTimers(); return; }
      S.elapsedSec = Math.max(0, (Date.now() - S.runStartMs) / 1000);
      updateTimerDom();
      // Heart sound is faint at 1x. Fit once, unless the user already chose a zoom; the number stays on screen.
      if (!S.graphZoomSet && S.runPurpose === "main" && S.elapsedSec >= 2 && ringCount) fitLiveZoom();
      // Native owns maxSeconds and emits interrupted reason=completed; keep a 1.5 s fallback only.
      if (S.runMaxSec > 0 && S.elapsedSec >= S.runMaxSec + 1.5) {
        handleMaxDurationReached();
      }
    }, 200);
    if (G.requestAnimationFrame) {
      var step = function () {
        rafId = 0;
        if (!S.running) return;
        if (S.monitoring && delayBuf.getDelay() > 0) {
          var ready = delayBuf.drain(Date.now());
          for (var i = 0; i < ready.length; i++) appendTraceBatch(ready[i]);
        }
        drawLiveCanvas();
        rafId = G.requestAnimationFrame(step);
      };
      rafId = G.requestAnimationFrame(step);
    }
  }

  function fitLiveZoom() {
    S.graphZoomSet = true;
    var fmin = [], fmax = [];
    var sIdx = (ringHead - ringCount + TRACE_BUF_LEN) % TRACE_BUF_LEN;
    for (var fi = 0; fi < ringCount; fi++) {
      var ri = (sIdx + fi) % TRACE_BUF_LEN;
      fmin.push(ringMin[ri]);
      fmax.push(ringMax[ri]);
    }
    S.graphZoom = fitAmpZoom(fmin, fmax);
    var fzv = G.document && G.document.getElementById("psGZoomVal");
    if (fzv) fzv.textContent = S.graphZoom + "x";
    var fzl = G.document && G.document.getElementById("psLiveScaleLbl");
    if (fzl) fzl.textContent = "Scale: " + S.graphZoom + "x";
    drawLiveCanvas();
  }

  function handleMaxDurationReached() {
    var purpose = S.runPurpose;
    if (purpose === "compare") {
      finishCompareMicStep();
      return;
    }
    if (purpose === "main" && S.mode === "record") {
      stopAndReview();
      return;
    }
    if (purpose === "delay" || purpose === "long" || purpose === "mic-phone" || purpose === "mic-ear" || purpose === "knock") {
      stop().then(function () {
        if (isActiveScreen()) rerender(true);
      });
    }
  }

  /* Canvas drawing (flat colours, DPR-scaled, zero glow/gradient) */

  function cssToken(el, name, fallback) {
    try {
      var v = G.getComputedStyle(el).getPropertyValue(name);
      return (v && v.trim()) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function fitCanvas(cv) {
    var dpr = Math.min(3, G.devicePixelRatio || 1);
    var cw = cv.clientWidth || 300;
    var ch = cv.clientHeight || 160;
    var w = Math.max(1, Math.round(cw * dpr));
    var h = Math.max(1, Math.round(ch * dpr));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    return { dpr: dpr, w: w, h: h };
  }

  /* Time scale along the foot of a trace: a long mark each step, short marks between, seconds in figures. */
  function drawRuler(ctx, w, h, dpr, dur, step, grid, ink, label) {
    var line = Math.max(1, Math.round(dpr)), minor = step / 5, count = Math.round(dur / minor);
    ctx.fillStyle = grid;
    ctx.fillRect(0, Math.round(h / 2), w, line);
    ctx.fillRect(0, h, w, line);
    for (var i = 1; i * minor < dur && i <= count; i++) {
      var x = Math.round((i * minor / dur) * w), major = i % 5 === 0;
      if (major) ctx.fillRect(x, 0, line, h);
      ctx.fillStyle = major ? ink : grid;
      ctx.fillRect(x, h, line, (major ? 7 : 4) * dpr);
      ctx.fillStyle = grid;
    }
    if (!label) return;
    ctx.fillStyle = ink;
    ctx.font = Math.round(10.5 * dpr) + "px -apple-system, system-ui, sans-serif";
    ctx.textAlign = "left";
    for (var s = step; s < dur - step * 0.4; s += step) {
      ctx.fillText(String(Math.round(s * 10) / 10), (s / dur) * w + 4 * dpr, h + 14 * dpr);
    }
  }

  function drawLiveCanvas() {
    var cv = G.document && G.document.getElementById("psLiveCanvas");
    if (!cv || !cv.getContext || !cv.clientWidth) return;
    var sz = fitCanvas(cv);
    var ctx = cv.getContext("2d");
    var w = sz.w, h = sz.h, mid = h / 2, dpr = sz.dpr;
    var acc = cssToken(cv, "--ps-acc", "#004e64");
    var grid = cssToken(cv, "--ps-line", "#cbd5e1");
    var muted = cssToken(cv, "--ps-muted", "#64748b");

    ctx.clearRect(0, 0, w, h);

    h -= RULER_H * dpr;
    mid = h / 2;
    drawRuler(ctx, w, h, dpr, TRACE_WINDOW_SEC, 1, grid, muted, false);

    if (ringCount === 0) {
      ctx.fillStyle = muted;
      ctx.font = Math.round(12 * dpr) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Waiting for sound...", w / 2, mid - 12 * dpr);
      return;
    }

    var gain = S.graphZoom || 1;
    var maxAmp = (h / 2) - (6 * dpr);
    var startIdx = (ringHead - ringCount + TRACE_BUF_LEN) % TRACE_BUF_LEN;
    var offsetCols = TRACE_BUF_LEN - ringCount;

    ctx.fillStyle = acc;
    var pxStep = Math.max(1, Math.round(dpr));
    for (var px = 0; px < w; px += pxStep) {
      var b0 = Math.floor((px / w) * TRACE_BUF_LEN);
      var b1 = Math.max(b0 + 1, Math.floor(((px + pxStep) / w) * TRACE_BUF_LEN));
      var lo = 0, hi = 0, has = false;
      for (var b = b0; b < b1; b++) {
        if (b < offsetCols) continue;
        var ri = (startIdx + (b - offsetCols)) % TRACE_BUF_LEN;
        var mn = ringMin[ri], mx = ringMax[ri];
        if (!has || mn < lo) lo = mn;
        if (!has || mx > hi) hi = mx;
        has = true;
      }
      if (!has) continue;
      var yTop = mid - Math.max(-1, Math.min(1, hi * gain)) * maxAmp;
      var yBot = mid - Math.max(-1, Math.min(1, lo * gain)) * maxAmp;
      var bh = Math.max(dpr, yBot - yTop);
      ctx.fillRect(px, yTop, pxStep, bh);
    }
  }

  function drawStaticTrace(cv, trace, posSec, zoomX, ampZoom) {
    if (!cv || !cv.getContext || !trace) return;
    var parentW = (cv.parentElement && cv.parentElement.clientWidth) || cv.clientWidth || 300;
    var targetCssW = Math.max(parentW, Math.round(parentW * (zoomX || 1)));
    cv.style.width = targetCssW > parentW ? targetCssW + "px" : "100%";
    var sz = fitCanvas(cv);
    var ctx = cv.getContext("2d");
    var w = sz.w, h = sz.h, mid = h / 2, dpr = sz.dpr;
    var acc = cssToken(cv, "--ps-acc", "#004e64");
    var grid = cssToken(cv, "--ps-line", "#cbd5e1");
    var mark = cssToken(cv, "--ps-warn", "#8a5410");
    var ink = cssToken(cv, "--ps-muted", "#64748b");

    ctx.clearRect(0, 0, w, h);
    h -= RULER_H * dpr;
    mid = h / 2;

    // Figures never closer than about 44 px, whatever the length or zoom.
    var dur = Math.max(0.1, Number(trace.durationSec) || 20);
    var steps = [0.5, 1, 2, 5, 10], secStep = 10;
    for (var k = 0; k < steps.length; k++) {
      if ((steps[k] / dur) * (w / dpr) >= 44) { secStep = steps[k]; break; }
    }
    drawRuler(ctx, w, h, dpr, dur, secStep, grid, ink, true);

    var mins = trace.min || [];
    var maxs = trace.max || [];
    var n = Math.min(mins.length, maxs.length);
    if (n === 0) return;

    var gain = ampZoom && ampZoom > 0 ? ampZoom : 1;
    var maxAmp = (h / 2) - (8 * dpr);
    var barW = Math.max(1, Math.round(dpr));
    ctx.fillStyle = acc;
    for (var px = 0; px < w; px += barW) {
      var i0 = Math.floor((px / w) * n);
      var i1 = Math.max(i0 + 1, Math.floor(((px + barW) / w) * n));
      var lo = 0, hi = 0;
      for (var i = i0; i < i1 && i < n; i++) {
        if (i === i0 || mins[i] < lo) lo = mins[i];
        if (i === i0 || maxs[i] > hi) hi = maxs[i];
      }
      var yTop = mid - Math.max(-1, Math.min(1, hi * gain)) * maxAmp;
      var yBot = mid - Math.max(-1, Math.min(1, lo * gain)) * maxAmp;
      var bh = Math.max(dpr, yBot - yTop);
      ctx.fillRect(px, yTop, barW, bh);
    }

    if (typeof posSec === "number" && posSec >= 0) {
      var pxHead = Math.round(Math.max(0, Math.min(1, posSec / dur)) * w);
      ctx.fillStyle = mark;
      ctx.fillRect(Math.max(0, pxHead - Math.round(dpr)), 0, Math.max(2, Math.round(2 * dpr)), h);
    }
  }

  function drawReviewCanvas() {
    var cv = G.document && G.document.getElementById("psReviewCanvas");
    if (!cv || !S.reviewTrace) return;
    drawStaticTrace(cv, S.reviewTrace, S.reviewPosSec, S.reviewZoom, S.reviewAmpZoom || 1);
  }

  function drawCompareCanvases() {
    if (!G.document) return;
    var scales = computeCompareScales(S.compareTraces, S.compareIds, S.compareFitEach);
    var nodes = G.document.querySelectorAll("#clinixRoot canvas.ps-cmp-canvas[data-id]");
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-id");
      if (id && S.compareTraces[id]) {
        var sc = scales[id] || 1;
        drawStaticTrace(nodes[i], S.compareTraces[id], -1, 1, sc);
        var lbl = G.document.getElementById("psCmpScale-" + id);
        if (lbl) lbl.textContent = "Scale: " + sc + "x";
      }
    }
    var mnodes = G.document.querySelectorAll("#clinixRoot canvas.ps-mic-trace");
    for (var j = 0; j < mnodes.length; j++) {
      var idx = Number(mnodes[j].getAttribute("data-idx"));
      var mr = S.micResults[idx];
      if (mr && mr.trace) {
        var mz = fitAmpZoom(mr.trace.min, mr.trace.max);
        drawStaticTrace(mnodes[j], mr.trace, -1, 1, mz);
      }
    }
  }

  /* Targeted DOM updates to avoid full rerender while recording/playing */

  function updateQualityDom() {
    var box = G.document && G.document.getElementById("psQualityBox");
    var txt = G.document && G.document.getElementById("psQualityText");
    var bar = G.document && G.document.getElementById("psQualityFill");
    if (!box || !txt || !bar) return;
    box.className = "ps-quality ps-quality--" + S.qualityState;
    txt.textContent = qualityText(S.qualityState);
    bar.style.transform = "scaleX(" + S.qualityScore + ")";
  }

  function updateTimerDom() {
    var el = G.document && G.document.getElementById("psTimer");
    if (!el) return;
    if (S.runPurpose === "main" && S.mode === "record") {
      var left = Math.max(0, Math.ceil(S.runMaxSec - S.elapsedSec));
      el.textContent = left;
      var run = G.document.getElementById("psRunFill");
      if (run) run.style.transform = "scaleX(" + Math.min(1, S.elapsedSec / S.runMaxSec) + ")";
    } else if (S.runPurpose === "compare") {
      var cLeft = Math.max(0, Math.ceil(MIC_COMPARE_SEC - S.elapsedSec));
      el.textContent = cLeft;
    } else {
      el.textContent = fmtTime(S.elapsedSec);
    }
  }

  function updatePlaybackDom() {
    var btn = G.document && G.document.getElementById("psPlayBtn");
    var tm = G.document && G.document.getElementById("psPlayTime");
    if (btn) {
      btn.setAttribute("aria-label", S.reviewPlaying ? "Pause playback" : "Play recording");
      btn.innerHTML = ic(S.reviewPlaying ? "pause" : "play_arrow");
    }
    if (tm && S.reviewRec) {
      tm.textContent = fmtTime(S.reviewPosSec) + " / " + fmtTime(S.reviewRec.durationSec);
    }
  }

  function updateLimitingDom() {
    var el = G.document && G.document.getElementById("psLimitWarn");
    if (el) el.hidden = !S.limiting;
  }

  function updateBenchMicDom() {
    var p = G.document && G.document.getElementById("psMicPhoneCount");
    var pm = G.document && G.document.getElementById("psMicPhoneMax");
    var e = G.document && G.document.getElementById("psMicEarCount");
    var em = G.document && G.document.getElementById("psMicEarMax");
    var act = G.document && G.document.getElementById("psActiveMicVal");
    var warn = G.document && G.document.getElementById("psNonBuiltinWarn");
    if (p) p.textContent = String(S.benchPhone.count);
    if (pm) pm.textContent = fmtPeak(S.benchPhone.maxPeak);
    if (e) e.textContent = String(S.benchEar.count);
    if (em) em.textContent = fmtPeak(S.benchEar.maxPeak);
    if (act) act.textContent = S.activeInput || "Not reported";
    if (warn) warn.hidden = S.activeInputBuiltin !== false;
  }

  function updateBenchLongDom() {
    var b = S.benchLong;
    var map = {
      psLongSec: fmtTime(b.seconds),
      psLongUnder: String(b.underruns),
      psLongOver: String(b.overruns),
      psLongDrift: b.delayDriftMs + " ms",
      psLongRing: b.ringFillMs + " ms",
      psLongLimit: String(b.limiterHits)
    };
    for (var id in map) {
      if (!Object.prototype.hasOwnProperty.call(map, id)) continue;
      var el = G.document && G.document.getElementById(id);
      if (el) el.textContent = map[id];
    }
  }

  function updateBenchKnockDom() {
    var l = G.document && G.document.getElementById("psKnockLimit");
    var m = G.document && G.document.getElementById("psKnockMax");
    if (l) l.textContent = String(S.benchKnock.limiterHits);
    if (m) m.textContent = fmtPeak(S.benchKnock.maxPeak);
  }

  /* Plugin actions */

  function startMainCapture() {
    var p = getPlugin();
    if (!p) { S.pluginMissing = true; rerender(false); return; }
    if (S.starting || S.running) return;
    S.banner = null;
    if (maybeRotateStaleSession()) {
      S.banner = {
        kind: "warn",
        title: "New sitting started",
        msg: "More than 30 minutes passed. Sitting " + anonSessionCode(S.sessionId) + " started. Ask the person for consent again."
      };
      rerender(true);
      return;
    }
    if (S.mode === "record" && !S.consentOk) {
      S.banner = { kind: "warn", title: "Confirm consent first", msg: "Tick the box after asking the person before recording." };
      rerender(true);
      return;
    }
    var tok = ++startToken;
    var reqMode = S.mode;
    var reqFilter = S.filter;
    var reqSite = siteById(S.site);
    var reqPosture = S.posture || reqSite.posture;
    var reqSessionId = S.sessionId;
    var reqInputId = S.inputId || (S.inputs[0] && S.inputs[0].id) || "";
    var reqSource = S.source || defaultSource(S.sources);
    S.starting = true;
    S.startPurpose = "main";
    rerender(true);

    var permP = p.requestPermission ? p.requestPermission() : Promise.resolve({ granted: true });
    permP.then(function (res) {
      if (!isStartStillValid(tok)) {
        if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
        return;
      }
      if (!res || !res.granted) {
        S.starting = false;
        S.startPurpose = "";
        S.permissionRefused = true;
        S.banner = { kind: "bad", title: "Microphone permission refused", msg: errorMessage("NO_PERMISSION"), code: "NO_PERMISSION" };
        rerender(true);
        return;
      }
      S.permissionRefused = false;
      // Live listening always starts at the lowest gain (0 dB).
      if (reqMode === "live") S.gainDb = GAIN_MIN;
      resetRing();
      S.qualityState = "checking";
      S.qualityScore = 0;
      S.limiting = false;
      return p.start({
        mode: reqMode,
        inputId: reqInputId,
        source: reqSource,
        filter: reqFilter,
        gainDb: S.gainDb,
        maxSeconds: reqMode === "record" ? RECORD_MAX_SEC : 0,
        meta: {
          sessionId: reqSessionId,
          site: reqSite.id,
          posture: reqPosture
        }
      }).then(function (started) {
        if (!isStartStillValid(tok)) {
          if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
          if (p.stop) p.stop().catch(function () {});
          return;
        }
        S.starting = false;
        S.startPurpose = "";
        S.running = true;
        S.runPurpose = "main";
        S.monitoring = !!started.monitoring;
        S.activeInput = started.activeInput || reqInputId;
        S.activeInputBuiltin = typeof started.activeInputBuiltin === "boolean" ? started.activeInputBuiltin : null;
        S.inputLatencyMs = numOrNull(started.inputLatencyMs);
        S.outputLatencyMs = numOrNull(started.outputLatencyMs);
        S.pipelineMs = numOrNull(started.pipelineMs);
        S.runStartMs = Date.now();
        S.elapsedSec = 0;
        S.runMaxSec = reqMode === "record" ? RECORD_MAX_SEC : 0;
        delayBuf.setDelay(S.monitoring ? (S.outputLatencyMs || 0) : 0);
        S.graphZoom = 1;
        S.graphZoomSet = false;
        S.viewStack.push("setup");
        S.view = "capture";
        rerender(false);
        scrollTop();
        startRunLoops();
      });
    }).catch(function (err) {
      if (tok !== startToken) return;
      S.starting = false;
      S.startPurpose = "";
      var code = (err && err.code) || "ENGINE";
      if (code === "NO_PERMISSION") S.permissionRefused = true;
      S.banner = { kind: code === "NO_HEADPHONES" ? "warn" : "bad", title: code === "NO_HEADPHONES" ? "Headphones required" : "Could not start", msg: errorMessage(code), code: code };
      rerender(true);
    });
  }

  function stop() {
    clearTimers();
    cancelPendingStart();
    var p = getPlugin();
    var wasRunning = S.running;
    S.running = false;
    S.monitoring = false;
    S.limiting = false;
    S.reviewPlaying = false;
    if (!p) return Promise.resolve(null);
    if (!wasRunning) releaseEarphones();
    var pr1 = p.stopPlayback ? p.stopPlayback().catch(function () {}) : Promise.resolve();
    var pr2 = (wasRunning && p.stop) ? p.stop().then(function (res) {
      var rec = res && res.recording ? res.recording : null;
      if (rec) prependRecording(rec);
      return rec;
    }, function () { return null; }) : Promise.resolve(null);
    return Promise.all([pr1, pr2]).then(function (res) { return res[1]; });
  }

  function openReviewForRec(rec, keepBanner) {
    if (!rec) return;
    S.reviewRec = rec;
    S.reviewFilter = S.reviewPref || rec.filter || S.filter || "bell"; // keeps the view last chosen
    S.reviewZoom = 1;
    S.reviewAmpZoom = 1;
    S.reviewPosSec = 0;
    S.reviewPlaying = false;
    S.reviewTrace = null;
    S.shareOpen = false;
    S.confirmDeleteId = null;
    S.confirmDeleteAll = false;
    if (isHeadphoneRoute(S.output)) {
      S.reviewGainDb = GAIN_MIN;
      S.reviewGainChanged = false;
    } else {
      S.reviewGainDb = 18;
      S.reviewGainChanged = true;
    }
    if (!keepBanner) S.banner = null;
    S.view = "review";
    rerender(false);
    scrollTop();
    loadReviewTrace(rec.id, S.reviewFilter, true);
  }

  function stopAndReview() {
    var mode = S.mode;
    stop().then(function (rec) {
      if (mode === "record" && rec) {
        openReviewForRec(rec, false);
      } else {
        S.view = "setup";
        S.viewStack = [];
        rerender(false);
        scrollTop();
        if (mode === "live") lookForEarphones();
      }
    });
  }

  function loadReviewTrace(id, filter, fitOnLoad) {
    var p = getPlugin();
    if (!p || !p.getTrace || !id) return Promise.resolve(null);
    return p.getTrace({ id: id, filter: filter, points: 480 }).then(function (tr) {
      if (S.reviewRec && S.reviewRec.id === id && S.reviewFilter === filter) {
        S.reviewTrace = tr;
        if (fitOnLoad) {
          S.reviewAmpZoom = fitAmpZoom(tr.min, tr.max);
          updateReviewScaleDom();
        }
        drawReviewCanvas();
      }
      return tr;
    }, function () { return null; });
  }

  function updateReviewScaleDom() {
    var z = (S.reviewAmpZoom || 1) + "x";
    var v1 = G.document && G.document.getElementById("psRAmpZoomVal");
    var v2 = G.document && G.document.getElementById("psReviewScaleLbl");
    if (v1) v1.textContent = z;
    if (v2) v2.textContent = "Scale: " + z;
  }

  function restartPlaybackKeepPos(p) {
    if (!S.reviewPlaying || !p || !S.reviewRec) return;
    p.play({
      id: S.reviewRec.id,
      filter: S.reviewFilter,
      gainDb: S.reviewGainDb,
      rate: S.reviewRate,
      loop: S.reviewLoop,
      fromSec: S.reviewPosSec
    }).catch(function () {});
  }

  function toggleReviewPlay() {
    var p = getPlugin();
    if (!p || !S.reviewRec) return;
    if (S.reviewPlaying) {
      if (p.stopPlayback) p.stopPlayback().catch(function () {});
      S.reviewPlaying = false;
      updatePlaybackDom();
      return;
    }
    var from = S.reviewPosSec >= (S.reviewRec.durationSec - 0.1) ? 0 : S.reviewPosSec;
    p.play({
      id: S.reviewRec.id,
      filter: S.reviewFilter,
      gainDb: S.reviewGainDb,
      rate: S.reviewRate,
      loop: S.reviewLoop,
      fromSec: from
    }).then(function () {
      S.reviewPlaying = true;
      updatePlaybackDom();
    }, function (err) {
      S.banner = { kind: "bad", title: "Playback failed", msg: errorMessage(err && err.code) };
      rerender(true);
    });
  }

  function loadCompareTraces() {
    var p = getPlugin();
    if (!p || !p.getTrace) return;
    S.compareIds.forEach(function (id) {
      if (S.compareTraces[id]) return;
      p.getTrace({ id: id, filter: "bell", points: 320 }).then(function (tr) {
        S.compareTraces[id] = tr;
        drawCompareCanvases();
      }, function () {});
    });
  }

  /* Compare mics guided flow */

  function startCompareMicStep() {
    var p = getPlugin();
    if (!p || S.micStep >= S.inputs.length || S.starting || S.running) return;
    if (!S.consentOk) {
      S.banner = { kind: "warn", title: "Confirm consent first", msg: "Tick the box after asking the person before recording." };
      rerender(true);
      return;
    }
    var inp = S.inputs[S.micStep];
    var tok = ++startToken;
    S.starting = true;
    S.startPurpose = "compare";
    rerender(true);
    var permP = p.requestPermission ? p.requestPermission() : Promise.resolve({ granted: true });
    permP.then(function (res) {
      if (!isStartStillValid(tok)) {
        if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
        return;
      }
      if (!res || !res.granted) {
        S.starting = false;
        S.startPurpose = "";
        S.permissionRefused = true;
        S.banner = { kind: "bad", title: "Microphone permission refused", msg: errorMessage("NO_PERMISSION"), code: "NO_PERMISSION" };
        rerender(true);
        return;
      }
      resetRing();
      S.qualityState = "checking";
      S.qualityScore = 0;
      return p.start({
        mode: "record",
        inputId: inp.id,
        source: S.source || defaultSource(S.sources),
        filter: "bell",
        gainDb: 18,
        maxSeconds: MIC_COMPARE_SEC,
        meta: { sessionId: S.sessionId, site: S.site, posture: S.posture || siteById(S.site).posture }
      }).then(function (started) {
        if (!isStartStillValid(tok)) {
          if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
          if (p.stop) p.stop().catch(function () {});
          return;
        }
        S.starting = false;
        S.startPurpose = "";
        S.running = true;
        S.runPurpose = "compare";
        S.monitoring = false;
        S.activeInput = (started && started.activeInput) || inp.id;
        S.activeInputBuiltin = (started && typeof started.activeInputBuiltin === "boolean") ? started.activeInputBuiltin : null;
        S.runStartMs = Date.now();
        S.runMaxSec = MIC_COMPARE_SEC;
        S.elapsedSec = 0;
        rerender(true);
        startRunLoops();
      });
    }).catch(function (err) {
      if (tok !== startToken) return;
      S.starting = false;
      S.startPurpose = "";
      S.banner = { kind: "bad", title: "Could not start mic check", msg: errorMessage(err && err.code) };
      rerender(true);
    });
  }

  function finishCompareMicResult(rec) {
    var inp = S.inputs[S.micStep];
    var qState = S.qualityState;
    var qScore = S.qualityScore;
    var p = getPlugin();
    var trP = (p && p.getTrace && rec) ? p.getTrace({ id: rec.id, filter: "bell", points: 260 }) : Promise.resolve(null);
    trP.then(function (tr) {
      S.micResults[S.micStep] = { input: inp, rec: rec, trace: tr, qualityState: qState, qualityScore: qScore };
      S.micStep++;
      rerender(false);
      drawCompareCanvases();
    });
  }

  function finishCompareMicStep() {
    stop().then(function (rec) {
      finishCompareMicResult(rec);
    });
  }

  /* Bench checks */

  function startBenchRun(purpose, mode, maxSec) {
    var p = getPlugin();
    if (!p || S.starting || S.running) return;
    S.banner = null;
    var tok = ++startToken;
    S.starting = true;
    S.startPurpose = purpose;
    rerender(true);
    var permP = p.requestPermission ? p.requestPermission() : Promise.resolve({ granted: true });
    permP.then(function (res) {
      if (!isStartStillValid(tok)) {
        if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
        return;
      }
      if (!res || !res.granted) {
        S.starting = false;
        S.startPurpose = "";
        S.permissionRefused = true;
        S.banner = { kind: "bad", title: "Microphone permission refused", msg: errorMessage("NO_PERMISSION"), code: "NO_PERMISSION" };
        rerender(true);
        return;
      }
      resetRing();
      if (purpose === "mic-phone") { phoneCounter.reset(); S.benchPhone = phoneCounter.get(); }
      if (purpose === "mic-ear") { earCounter.reset(); S.benchEar = earCounter.get(); }
      if (purpose === "knock") S.benchKnock = { limiterHits: 0, maxPeak: 0, seconds: 0 };
      return p.start({
        mode: mode,
        inputId: S.inputId || (S.inputs[0] && S.inputs[0].id) || "",
        source: S.source || defaultSource(S.sources),
        filter: "wide",
        gainDb: mode === "live" ? GAIN_MIN : 18,
        maxSeconds: maxSec,
        meta: { sessionId: S.sessionId, site: "mitral", posture: S.posture || "supine" }
      }).then(function (started) {
        if (!isStartStillValid(tok)) {
          if (tok === startToken) { S.starting = false; S.startPurpose = ""; }
          if (p.stop) p.stop().catch(function () {});
          return;
        }
        S.starting = false;
        S.startPurpose = "";
        S.activeInput = (started && started.activeInput) || "";
        S.activeInputBuiltin = (started && typeof started.activeInputBuiltin === "boolean") ? started.activeInputBuiltin : null;
        S.benchDelay = {
          inputMs: numOrNull(started && started.inputLatencyMs),
          outputMs: numOrNull(started && started.outputLatencyMs),
          pipelineMs: numOrNull(started && started.pipelineMs)
        };
        S.running = true;
        S.runPurpose = purpose;
        S.monitoring = !!(started && started.monitoring);
        S.runStartMs = Date.now();
        S.runMaxSec = maxSec;
        S.elapsedSec = 0;
        rerender(true);
        startRunLoops();
      });
    }).catch(function (err) {
      if (tok !== startToken) return;
      S.starting = false;
      S.startPurpose = "";
      S.banner = { kind: "bad", title: "Check could not start", msg: errorMessage(err && err.code) };
      rerender(true);
    });
  }

  function copyBenchResults() {
    var text = formatBenchReport({
      model: S.model,
      os: S.os,
      output: S.output,
      activeInput: S.activeInput,
      activeInputBuiltin: S.activeInputBuiltin,
      micPhonePeaks: S.benchPhone.count,
      micPhoneMax: S.benchPhone.maxPeak,
      micEarPeaks: S.benchEar.count,
      micEarMax: S.benchEar.maxPeak,
      inputLatencyMs: S.benchDelay.inputMs,
      outputLatencyMs: S.benchDelay.outputMs,
      pipelineMs: S.benchDelay.pipelineMs,
      longSeconds: S.benchLong.seconds || null,
      longUnderruns: S.benchLong.seconds ? S.benchLong.underruns : null,
      longOverruns: S.benchLong.seconds ? S.benchLong.overruns : null,
      longDriftMs: S.benchLong.seconds ? S.benchLong.delayDriftMs : null,
      longLimiterHits: S.benchLong.seconds ? S.benchLong.limiterHits : null,
      knockLimiterHits: S.benchKnock.seconds ? S.benchKnock.limiterHits : null,
      knockMaxPeak: S.benchKnock.maxPeak || null
    });
    S.benchCopyText = text;
    if (G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
      G.navigator.clipboard.writeText(text).then(function () {
        S.benchCopied = "Copied";
        toast("Results copied");
        rerender(true);
      }, function () {
        S.benchCopied = "Select the text below to copy";
        rerender(true);
      });
    } else {
      S.benchCopied = "Select the text below to copy";
      rerender(true);
    }
  }

  /* Rendering helpers */

  function header(title, sub) {
    if (X && X.header) return X.header(title, sub);
    return '<header class="cx-head"><div class="cx-head-txt"><div class="cx-head-title">' + esc(title) + "</div></div></header>";
  }

  function bannerHtml() {
    if (!S.banner) return "";
    var b = S.banner;
    var ico = b.kind === "ok" ? "check_circle" : b.kind === "warn" ? "warning" : "error";
    var acts = "";
    if (b.code === "NO_HEADPHONES") {
      acts += '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-mode" data-id="record">Record instead</button>';
    }
    if (b.code === "NO_PERMISSION") {
      acts += '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-retry-perm">Check permission</button>';
    }
    if (b.code === "STORAGE_FULL") {
      acts += '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-nav" data-id="recordings">Open recordings</button>';
    }
    if (b.recId) {
      acts += '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-open-rec" data-id="' + esc(b.recId) + '">Open recording</button>';
    }
    acts += '<button type="button" class="ps-link" data-act="ps-dismiss-banner">Dismiss</button>';
    return '<div class="ps-banner ps-banner--' + esc(b.kind || "warn") + '" role="alert">' +
      ic(ico) +
      '<div class="ps-banner-body">' +
      '<span class="ps-banner-title">' + esc(b.title) + "</span>" +
      '<span>' + esc(b.msg) + "</span>" +
      '<div class="ps-banner-acts">' + acts + "</div>" +
      "</div></div>";
  }

  // A made-up person drawn from the shared 3D patient. px, py: place on the picture in %, from its landmarks (tools/pocketsteth).
  function chestHtml() {
    var h = '<img class="ps-chest-img" src="/assets/pocketsteth/chest.webp" width="1024" height="806" alt="Front of a bare chest">';
    for (var i = 0; i < SITES.length; i++) {
      var s = SITES[i];
      h += '<button type="button" class="ps-pin" style="left:' + s.px + "%;top:" + s.py + '%" data-act="ps-site" data-id="' + esc(s.id) +
        '" aria-pressed="' + (S.site === s.id ? "true" : "false") + '" aria-label="' + esc(s.name + ": " + s.loc) + '"><span>' + esc(s.name.charAt(0)) + "</span></button>";
    }
    return '<div class="ps-chest" role="group" aria-label="Chest site map">' + h +
      '<span class="ps-chest-side ps-chest-side--r">Right</span><span class="ps-chest-side ps-chest-side--l">Left</span></div>';
  }

  function letterHtml(site) {
    return '<span class="ps-letter" aria-hidden="true">' + esc(siteName(site).charAt(0)) + "</span>";
  }

  // One mark per 6 dB step, filled up to the present gain.
  function gainScaleHtml(id, db) {
    return '<div class="ps-scale" aria-hidden="true"><i id="' + id + '" style="transform:scaleX(' + (db / MAX_GAIN_DB) + ')"></i></div>';
  }

  function setGainScale(id, db) {
    var el = G.document && G.document.getElementById(id);
    if (el && el.style) el.style.transform = "scaleX(" + (db / MAX_GAIN_DB) + ")";
  }

  function consentHtml(id) {
    var need = S.banner && S.banner.title === "Confirm consent first";
    return '<label class="ps-consent' + (need ? " ps-consent--need" : "") + '" for="' + id + '">' +
      '<input id="' + id + '" type="checkbox" data-act="ps-consent"' + (S.consentOk ? " checked" : "") + ">" +
      "<span>The microphone also hears the room. Ask the person first.</span></label>";
  }

  function phoneEdgeSvg(edge) {
    var line = '<line class="ps-phone-edge" x1="42" y1="146" x2="98" y2="146"></line>';
    var skin = '<line class="ps-phone-skin" x1="20" y1="154" x2="120" y2="154"></line>' +
      '<text x="70" y="168" font-size="11" fill="currentColor" text-anchor="middle">Bottom edge</text>';
    if (edge === "top") {
      line = '<line class="ps-phone-edge" x1="42" y1="22" x2="98" y2="22"></line>';
      skin = '<line class="ps-phone-skin" x1="20" y1="14" x2="120" y2="14"></line>' +
        '<text x="70" y="168" font-size="11" fill="currentColor" text-anchor="middle">Top edge</text>';
    } else if (edge === "front") {
      line = '<line class="ps-phone-edge" x1="52" y1="36" x2="88" y2="36"></line>';
      skin = '<text x="70" y="54" font-size="11" fill="currentColor" text-anchor="middle">Front earpiece</text>';
    } else if (edge === "back") {
      line = '<circle class="ps-phone-edge" cx="56" cy="42" r="10" fill="none"></circle>';
      skin = '<text x="70" y="68" font-size="11" fill="currentColor" text-anchor="middle">Back camera area</text>';
    }
    return '<svg class="ps-phone-svg" viewBox="0 0 140 172" role="img" aria-label="Phone edge: ' + esc(edgeText(edge)) + '">' +
      '<rect class="ps-phone-body" x="34" y="20" width="72" height="128" rx="14"></rect>' +
      line + skin +
      "</svg>";
  }

  /* Screens */

  function renderMissing(host) {
    host.innerHTML = header("PocketSteth", "Phone microphone") +
      '<div class="ps"><div class="ps-card ps-empty">' +
      ic("system_update") +
      "<h2>" + esc(MISSING_PLUGIN_MSG) + "</h2>" +
      "<p>This version of StewardMD can't record. PocketSteth will work once you install the next update from the App Store or Play Store.</p>" +
      '<button type="button" class="ps-btn" data-act="ps-exit">Back to CliniX</button>' +
      "</div></div>";
  }

  function renderSetup(host) {
    var modeRec = S.mode === "record";
    var liveBlocked = !modeRec && !isHeadphoneRoute(S.output);
    var isStarting = S.starting && S.startPurpose === "main";
    var ctaLabel = isStarting ? "Starting" : (modeRec ? "Start recording" : "Start listening");
    var h = header("PocketSteth", "For learning only") + '<div class="ps">';
    h += bannerHtml();

    h += '<div class="ps-session-bar">' +
      '<span class="ps-meta">Sitting <strong class="ps-num">' + esc(anonSessionCode(S.sessionId)) + "</strong></span>" +
      '<button type="button" class="ps-link ps-link--acc" data-act="ps-new-person">New person</button>' +
      "</div>";

    h += '<div class="ps-seg" role="group" aria-label="Mode">' +
      '<button type="button" data-act="ps-mode" data-id="record" aria-pressed="' + (modeRec ? "true" : "false") + '">Record</button>' +
      '<button type="button" data-act="ps-mode" data-id="live" aria-pressed="' + (!modeRec ? "true" : "false") + '">Listen live</button>' +
      "</div>";

    var cur = siteById(S.site);
    h += '<section class="ps-card ps-card--hero">' +
      '<div class="ps-chest-layout">' +
      '<div class="ps-chest-wrap">' + chestHtml() + "</div>" +
      '<div class="ps-site-side"><h2 class="ps-site-now">' + esc(cur.name) + '</h2><p class="ps-site-loc">' + esc(cur.loc) + "</p>" +
      '<div class="ps-site-grid" role="group" aria-label="Choose chest site">';
    for (var i = 0; i < SITES.length; i++) {
      var st = SITES[i];
      h += '<button type="button" class="ps-site-btn" data-act="ps-site" data-id="' + esc(st.id) + '" aria-label="' + esc(st.name + ": " + st.loc) + '" aria-pressed="' + (S.site === st.id ? "true" : "false") + '">' +
        esc(st.name) + "</button>";
    }
    h += '</div></div></div></section>' +
      '<section class="ps-block"><h2 class="ps-sec-h">Posture</h2>' +
      '<div class="ps-poses" role="group" aria-label="Choose posture">';
    for (var po = 0; po < POSTURES.length; po++) {
      var pos = POSTURES[po];
      h += '<button type="button" data-act="ps-posture" data-id="' + esc(pos.id) + '" aria-pressed="' + (S.posture === pos.id ? "true" : "false") + '"><img src="/assets/pocketsteth/' + pos.img + '.webp" width="420" height="315" alt="">' +
        "<span>" + esc(pos.name) + "</span></button>";
    }
    h += "</div></section>";

    h += '<section class="ps-block"><h2 class="ps-sec-h">Microphone and sound</h2><div class="ps-list">' +
      '<div role="group" aria-label="Choose microphone">';
    if (S.inputs.length === 0) {
      h += '<p class="ps-meta ps-list-note">No built-in microphone reported yet.</p>';
    } else {
      for (var m = 0; m < S.inputs.length; m++) {
        var inp = S.inputs[m];
        var isSel = inp.id === S.inputId;
        var saved = S.preferredMic && S.preferredMic === inp.id;
        h += '<button type="button" class="ps-opt-row" data-act="ps-input" data-id="' + esc(inp.id) + '" aria-pressed="' + (isSel ? "true" : "false") + '">' +
          ic("mic") +
          '<span class="ps-opt-row-txt"><b>' + esc(inp.name) + "</b><span>" + esc(edgeText(inp.edge)) + "</span></span>" +
          (saved ? '<span class="ps-opt-mark">Saved</span>' : "") +
          '<span class="ps-opt-check">' + (isSel ? ic("check") : "") + "</span>" +
          "</button>";
      }
    }
    h += "</div>";

    if (hasAndroidSources()) {
      h += '<div class="ps-list-note"><h3 class="ps-meta">Sound source (Android)</h3>' +
        '<div class="ps-seg ps-seg--wrap" role="group" aria-label="Sound source">';
      for (var si = 0; si < S.sources.length; si++) {
        var src = S.sources[si];
        if (src.id === "measurement") continue;
        h += '<button type="button" data-act="ps-source" data-id="' + esc(src.id) + '" aria-pressed="' + (S.source === src.id ? "true" : "false") + '"' + (src.supported ? "" : " disabled") + ">" +
          esc(SOURCE_LABEL[src.id] || src.id) + "</button>";
      }
      h += "</div></div>";
    }

    h += '<div class="ps-route">' +
      ic(isHeadphoneRoute(S.output) ? (isBluetooth(S.output) ? "bluetooth_audio" : "headphones") : "headset_off") +
      '<div class="ps-route-txt"><b>' + esc(outputLabel()) + "</b><span>" + esc(outputRouteSub()) + "</span></div>" +
      "</div></div></section>";

    if (liveBlocked) {
      h += '<div class="ps-banner ps-banner--warn" role="status">' + ic("headset_off") +
        '<div class="ps-banner-body"><span class="ps-banner-title">' + (S.lookingEarphones ? "Looking for your earphones" : "No earphones found") + "</span>" +
        "<span>Put them in and make sure they are connected to this phone, not to a computer or tablet. Live listening never plays through the loudspeaker.</span>" +
        '<div class="ps-banner-acts"><button type="button" class="ps-btn ps-btn--sm" data-act="ps-pick-output">Choose earphones</button>' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-look-output">Look again</button></div></div></div>';
    }

    h += '<section class="ps-block"><h2 class="ps-sec-h">Before you start</h2>' +
      '<ul class="ps-prep">';
    for (var pi = 0; pi < PREPARE_ITEMS.length; pi++) {
      h += "<li>" + esc(PREPARE_ITEMS[pi]) + "</li>";
    }
    h += "</ul></section>";

    h += '<section class="ps-block"><div class="ps-list">' +
      '<button type="button" class="ps-nav-row" data-act="ps-nav" data-id="mics">' +
      ic("compare_arrows") + '<span class="ps-nav-row-txt"><b>Compare mics</b><span>Record 6 s on each phone edge and choose</span></span>' + ic("chevron_right") + "</button>" +
      '<button type="button" class="ps-nav-row" data-act="ps-nav" data-id="recordings">' +
      ic("library_music") + '<span class="ps-nav-row-txt"><b>Recordings</b><span>' + S.recordings.length + " saved on this phone" + "</span></span>" + ic("chevron_right") + "</button>" +
      '<button type="button" class="ps-nav-row" data-act="ps-nav" data-id="checks">' +
      ic("tune") + '<span class="ps-nav-row-txt"><b>Phone checks</b><span>Test this phone and earphones</span></span>' + ic("chevron_right") + "</button>" +
      "</div></section>";

    h += '<div class="ps-dock">' + consentHtml("psConsentBox") +
      '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-start"' + (isStarting ? " disabled" : "") + ">" +
      ic(isStarting ? "hourglass_top" : (modeRec ? "fiber_manual_record" : "hearing")) +
      "<span>" + esc(ctaLabel) + "</span></button></div></div>";

    host.innerHTML = h;
  }

  function renderCapture(host) {
    var st = siteById(S.site);
    var inp = activeInputObj();
    var modeRec = S.mode === "record";
    var h = header(modeRec ? "Recording" : "Listening live", st.name + " site") + '<div class="ps">';
    h += bannerHtml();

    h += '<div class="ps-notice">' + esc(STANDING_LINE) + "</div>";

    var showBt = (S.monitoring || !modeRec) && isDelayedOutput(S.output);
    var showBtSp = (S.monitoring || !modeRec) && isBluetooth(S.output);
    h += '<div id="psBtWarn" class="ps-banner ps-banner--warn" role="status"' + (showBt ? "" : " hidden") + ">" +
      ic("bluetooth_audio") + '<div class="ps-banner-body"><span>' + esc(BT_WARNING) + "</span></div></div>";
    h += '<div id="psBtSpeakerWarn" class="ps-banner ps-banner--warn" role="status"' + (showBtSp ? "" : " hidden") + ">" +
      ic("headphones") + '<div class="ps-banner-body"><span>' + esc(BT_SPEAKER_WARNING) + "</span></div></div>";

    h += '<section class="ps-screen">' +
      '<div class="ps-screen-top">' + letterHtml(S.site) +
      '<div class="ps-screen-id"><b>' + esc(st.name) + "</b><span>" + esc(inp ? edgeText(inp.edge) : "Phone mic") + "</span></div>" +
      '<div class="ps-timer"><span id="psTimer">' + (modeRec ? Math.max(0, Math.ceil(S.runMaxSec - S.elapsedSec)) : fmtTime(S.elapsedSec)) + "</span>" +
      (modeRec ? "<small>s left</small>" : "") + "</div></div>" +
      '<canvas id="psLiveCanvas" class="ps-canvas" role="img" aria-label="Live sound trace"></canvas>' +
      (modeRec ? '<div class="ps-run" aria-hidden="true"><i id="psRunFill" style="transform:scaleX(' + Math.min(1, S.elapsedSec / S.runMaxSec) + ')"></i></div>' : "") +
      '<div class="ps-view-label"><span><strong>' + esc(filterLabel(S.filter)) + '</strong> <span id="psLiveScaleLbl" class="ps-num">Scale: ' + S.graphZoom + "x</span></span><span>" + esc(outputLabel()) + "</span></div>" +
      '<div id="psQualityBox" class="ps-quality ps-quality--' + esc(S.qualityState) + '" role="status" aria-live="polite">' +
      '<span id="psQualityText">' + esc(qualityText(S.qualityState)) + "</span>" +
      '<div class="ps-scale" aria-hidden="true"><i id="psQualityFill" style="transform:scaleX(' + S.qualityScore + ')"></i></div>' +
      "</div></section>";

    h += '<div class="ps-seg" role="group" aria-label="Filter view">';
    ["bell", "diaphragm", "wide"].forEach(function (f) {
      h += '<button type="button" data-act="ps-filter" data-id="' + f + '" aria-pressed="' + (S.filter === f ? "true" : "false") + '">' + esc(FILTER_SHORT[f]) + "</button>";
    });
    h += "</div>";

    h += '<div class="ps-steppers ps-steppers--card">' +
      '<div class="ps-stepper"><span class="ps-stepper-lbl">Listening gain</span><div class="ps-stepper-ctl">' +
      '<button type="button" class="ps-stepper-btn" data-act="ps-gain" data-id="-6" aria-label="Decrease gain">' + ic("remove") + "</button>" +
      '<span id="psGainVal" class="ps-stepper-val">' + S.gainDb + " dB</span>" +
      '<button type="button" class="ps-stepper-btn" data-act="ps-gain" data-id="6" aria-label="Increase gain">' + ic("add") + "</button>" +
      "</div>" + gainScaleHtml("psGainScale", S.gainDb) + '<p id="psLimitWarn" class="ps-limit-warn" role="status" aria-live="polite"' + (S.limiting ? "" : " hidden") + ">" + esc(LIMITING_WARN_MSG) + "</p></div>" +
      '<div class="ps-stepper"><span class="ps-stepper-lbl">Graph zoom</span><div class="ps-stepper-ctl">' +
      '<button type="button" class="ps-stepper-btn" data-act="ps-gzoom" data-id="-1" aria-label="Zoom out graph">' + ic("remove") + "</button>" +
      '<span id="psGZoomVal" class="ps-stepper-val">' + S.graphZoom + "x</span>" +
      '<button type="button" class="ps-stepper-btn" data-act="ps-gzoom" data-id="1" aria-label="Zoom in graph">' + ic("add") + "</button>" +
      '</div><button type="button" class="ps-fit-btn" data-act="ps-gzoom-fit">Fit</button></div></div>';

    h += '<div class="ps-dock">' +
      '<button type="button" class="ps-btn ps-btn--stop" data-act="ps-stop">' + ic("stop") + "<span>Stop</span></button>" +
      "</div></div>";

    host.innerHTML = h;
    drawLiveCanvas();
  }

  function renderReview(host) {
    var r = S.reviewRec;
    if (!r) {
      S.view = "recordings";
      renderRecordings(host);
      return;
    }
    var h = header("Review", siteName(r.site) + " · " + anonSessionCode(r.sessionId)) + '<div class="ps">';
    h += bannerHtml();
    h += '<div class="ps-notice">' + esc(STANDING_LINE) + "</div>";

    var ampZ = S.reviewAmpZoom || 1;
    var showGainHint = isHeadphoneRoute(S.output) && !S.reviewGainChanged && S.reviewGainDb === 0;
    h += '<section class="ps-card ps-card--unit"><div class="ps-screen">' +
      '<div class="ps-screen-top">' + letterHtml(r.site) +
      '<div class="ps-screen-id"><b>' + esc(siteName(r.site)) + "</b><span>Saved automatically</span></div>" +
      '<div class="ps-timer"><span id="psPlayTime">' + fmtTime(S.reviewPosSec) + " / " + fmtTime(r.durationSec) + "</span></div></div>" +
      '<div class="ps-graph-wrap">' + (S.reviewFilter === "clean" ? '<span class="ps-graph-chip">' + esc(CLEAN_CHIP) + "</span>" : "") +
      '<div id="psReviewScroll" class="ps-review-scroll">' +
      '<canvas id="psReviewCanvas" class="ps-review-canvas" role="img" aria-label="Saved recording trace. Tap or drag to move playhead."></canvas>' +
      "</div></div>" +
      '<div class="ps-view-label">' +
      '<strong>' + esc(filterLabel(S.reviewFilter)) + '</strong><span id="psReviewScaleLbl" class="ps-num">Scale: ' + ampZ + "x</span>" +
      "</div></div>" +
      '<div class="ps-unit-body"><div class="ps-playbar">' +
      '<div class="ps-playbar-main">' +
      '<button id="psPlayBtn" type="button" class="ps-playbtn" data-act="ps-play" aria-label="' + (S.reviewPlaying ? "Pause playback" : "Play recording") + '">' + ic(S.reviewPlaying ? "pause" : "play_arrow") + "</button>" +
      '<button type="button" class="ps-tog" data-act="ps-loop" aria-pressed="' + (S.reviewLoop ? "true" : "false") + '">' + ic("repeat") + "<span>Loop</span></button>" +
      '<button type="button" class="ps-tog" data-act="ps-rate" aria-pressed="' + (S.reviewRate === 0.5 ? "true" : "false") + '"><span>0.5x</span></button>' +
      "</div>" +
      "</div>" +
      '<div class="ps-steppers">' +
      '<div class="ps-stepper"><span class="ps-stepper-lbl">Listening gain</span><div class="ps-stepper-ctl">' +
      '<button type="button" class="ps-stepper-btn" data-act="ps-rgain" data-id="-6" aria-label="Decrease listening gain">' + ic("remove") + "</button>" +
      '<span id="psRGainVal" class="ps-stepper-val">' + S.reviewGainDb + " dB</span>" +
      '<button type="button" class="ps-stepper-btn" data-act="ps-rgain" data-id="6" aria-label="Increase listening gain">' + ic("add") + "</button>" +
      "</div>" + gainScaleHtml("psRGainScale", S.reviewGainDb) + '<p id="psRGainHint" class="ps-hint"' + (showGainHint ? "" : " hidden") + ">" + esc(REVIEW_GAIN_HINT) + "</p></div>" +
      '<div class="ps-stepper"><span class="ps-stepper-lbl">Graph zoom</span><div class="ps-stepper-ctl">' +
      '<button type="button" class="ps-stepper-btn" data-act="ps-azoom" data-id="-1" aria-label="Zoom out trace height">' + ic("remove") + "</button>" +
      '<span id="psRAmpZoomVal" class="ps-stepper-val">' + ampZ + "x</span>" +
      '<button type="button" class="ps-stepper-btn" data-act="ps-azoom" data-id="1" aria-label="Zoom in trace height">' + ic("add") + "</button>" +
      '</div><button type="button" class="ps-fit-btn" data-act="ps-azoom-fit">Fit</button></div>' +
      '<div class="ps-stepper"><span class="ps-stepper-lbl">Time zoom</span><div class="ps-stepper-ctl">' +
      '<button type="button" class="ps-stepper-btn" data-act="ps-rzoom" data-id="-1" aria-label="Zoom out time">' + ic("remove") + "</button>" +
      '<span class="ps-stepper-val">' + S.reviewZoom + "x</span>" +
      '<button type="button" class="ps-stepper-btn" data-act="ps-rzoom" data-id="1" aria-label="Zoom in time">' + ic("add") + "</button></div></div>" +
      "</div></div></section>";

    h += '<div class="ps-seg ps-seg--5" role="group" aria-label="Recording view">';
    ["clean", "bell", "diaphragm", "wide", "raw"].forEach(function (f) {
      h += '<button type="button" data-act="ps-rfilter" data-id="' + f + '" aria-pressed="' + (S.reviewFilter === f ? "true" : "false") + '">' + esc(FILTER_SHORT[f]) + "</button>";
    });
    h += "</div>";
    if (S.reviewFilter === "clean") h += '<p class="ps-limit-warn" role="status" style="margin:0 0 12px">' + esc(CLEAN_WARN) + "</p>";

    if (MURMUR_ON) h += murmurCardHtml(r); // pocketsteth
    h += '<div class="ps-sec" style="margin:0 0 10px">' +
      '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-again">' + ic("replay") + "<span>Record again</span></button></div>" +
      '<div class="ps-btn-row">' +
      '<button type="button" class="ps-btn" data-act="ps-share">' + ic("share") + "<span>Share</span></button>" +
      '<button type="button" class="ps-btn ps-btn--danger" data-act="ps-del-ask" data-id="' + esc(r.id) + '">' + ic("delete") + "<span>Delete</span></button>" +
      "</div>";

    if (S.shareOpen) {
      var shRaw = S.shareFilter === "raw";
      h += '<div class="ps-share-panel" role="dialog" aria-label="Share recording">' +
        '<p class="ps-share-title">Choose what to share</p>' +
        '<div class="ps-seg ps-seg--5" role="group" aria-label="Share view">';
      ["clean", "bell", "diaphragm", "wide", "raw"].forEach(function (f) {
        h += '<button type="button" data-act="ps-share-pick" data-id="' + f + '" aria-pressed="' + (S.shareFilter === f ? "true" : "false") + '">' + esc(FILTER_SHORT[f]) + "</button>";
      });
      h += "</div>";
      if (shRaw) {
        h += '<p class="ps-limit-warn" role="alert">' + esc(SHARE_RAW_WARN) + "</p>";
      } else if (S.shareFilter === "clean") {
        h += '<p class="ps-limit-warn" role="alert">' + esc(CLEAN_WARN) + "</p>";
      }
      h += '<div class="ps-btn-row" style="margin-top:10px">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-share-cancel">Cancel</button>' +
        '<button type="button" class="ps-btn ps-btn--sm ps-btn--primary" data-act="ps-share-confirm">' + esc(shRaw ? "Share original" : "Share filtered") + "</button>" +
        "</div></div>";
    }

    if (S.confirmDeleteId === r.id) {
      h += '<div class="ps-confirm" role="alertdialog" aria-label="Confirm delete">' +
        "<p>Delete this recording from the phone?</p>" +
        '<div class="ps-btn-row">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-del-cancel">Cancel</button>' +
        '<button type="button" class="ps-btn ps-btn--sm ps-btn--danger" data-act="ps-del-confirm" data-id="' + esc(r.id) + '">Delete recording</button>' +
        "</div></div>";
    }

    h += '<section class="ps-block"><h2 class="ps-sec-h">Details</h2><dl class="ps-list ps-dl">' +
      "<div><dt>Sitting code</dt><dd>" + esc(anonSessionCode(r.sessionId)) + "</dd></div>" +
      "<div><dt>Posture</dt><dd>" + esc(postureName(r.posture)) + "</dd></div>" +
      "<div><dt>Recorded</dt><dd>" + esc(fmtDate(r.createdAt)) + "</dd></div>" +
      "<div><dt>Duration</dt><dd>" + esc(fmtTime(r.durationSec)) + " (" + esc(fmtBytes(r.bytes)) + ")</dd></div>" +
      "<div><dt>Quality</dt><dd>" + esc(qualityText(r.quality)) + "</dd></div>" +
      "<div><dt>Microphone</dt><dd>" + esc(r.input || "unknown") + "</dd></div>" +
      "<div><dt>Sample rate</dt><dd>" + esc((r.sampleRate || 48000) + " Hz, " + (r.bits || 24) + "-bit") + "</dd></div>" +
      "</dl></section></div>";

    host.innerHTML = h;
    wireReviewCanvas();
    drawReviewCanvas();
  }

  function wireReviewCanvas() {
    var cv = G.document && G.document.getElementById("psReviewCanvas");
    if (!cv) return;
    function scrubTo(clientX) {
      if (!S.reviewRec) return;
      var rect = cv.getBoundingClientRect();
      var frac = Math.max(0, Math.min(1, (clientX - rect.left) / (rect.width || 1)));
      S.reviewPosSec = frac * (Number(S.reviewRec.durationSec) || 20);
      updatePlaybackDom();
      drawReviewCanvas();
    }
    cv.addEventListener("pointerdown", function (e) {
      if (e.isPrimary === false) return;
      reviewDrag.active = true;
      scrubTo(e.clientX);
    });
    cv.addEventListener("pointermove", function (e) {
      if (!reviewDrag.active) return;
      scrubTo(e.clientX);
    });
    cv.addEventListener("pointerup", function () {
      if (!reviewDrag.active) return;
      reviewDrag.active = false;
      if (S.reviewPlaying && getPlugin() && S.reviewRec) {
        getPlugin().play({
          id: S.reviewRec.id,
          filter: S.reviewFilter,
          gainDb: S.reviewGainDb,
          rate: S.reviewRate,
          loop: S.reviewLoop,
          fromSec: S.reviewPosSec
        }).catch(function () {});
      }
    });
    cv.addEventListener("touchstart", function (e) {
      if (e.touches && e.touches.length === 2) {
        reviewDrag.pinchDist = touchDist(e.touches[0], e.touches[1]);
      }
    }, { passive: true });
    cv.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches.length === 2 && reviewDrag.pinchDist > 0) {
        var d = touchDist(e.touches[0], e.touches[1]);
        if (d > reviewDrag.pinchDist * 1.25) {
          reviewDrag.pinchDist = d;
          S.reviewZoom = stepTimeZoom(S.reviewZoom, 1);
          drawReviewCanvas();
        } else if (d < reviewDrag.pinchDist * 0.8) {
          reviewDrag.pinchDist = d;
          S.reviewZoom = stepTimeZoom(S.reviewZoom, -1);
          drawReviewCanvas();
        }
      }
    }, { passive: true });
    cv.addEventListener("touchend", function () { reviewDrag.pinchDist = 0; }, { passive: true });
  }

  function touchDist(a, b) {
    var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function renderRecordings(host) {
    var groups = groupRecordings(S.recordings);
    var h = header("Recordings", S.recordings.length + " saved on this phone") + '<div class="ps">';
    h += bannerHtml();

    h += '<div class="ps-session-bar">' +
      '<span class="ps-meta">Current sitting <strong class="ps-num">' + esc(anonSessionCode(S.sessionId)) + "</strong></span>" +
      '<button type="button" class="ps-link ps-link--acc" data-act="ps-new-person">New person</button>' +
      "</div>";

    if (groups.length === 0) {
      h += '<div class="ps-card ps-empty">' + ic("library_music") +
        "<h2>No recordings yet</h2>" +
        "<p>Record a chest site from Set up and it will appear here, grouped by sitting.</p>" +
        '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-nav" data-id="setup">Go to Set up</button>' +
        "</div></div>";
      host.innerHTML = h;
      return;
    }

    if (S.compareIds.length === 2) {
      h += '<div class="ps-btn-row" style="margin-bottom:12px">' +
        '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-nav" data-id="compare">' + ic("compare") + "<span>Compare 2 selected</span></button>" +
        '<button type="button" class="ps-btn" data-act="ps-cmp-clear">Clear selection</button>' +
        "</div>";
    } else if (S.compareIds.length === 1) {
      h += '<p class="ps-meta" style="margin-bottom:12px">Select one more recording to compare two sites side by side.</p>';
    }

    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      h += '<section class="ps-block"><h2 class="ps-sec-h">Sitting ' + esc(grp.code) + "<small>" + esc(fmtDate(grp.latest)) + '</small></h2><div class="ps-list">';
      for (var i = 0; i < grp.items.length; i++) {
        var r = grp.items[i];
        var picked = S.compareIds.indexOf(r.id) >= 0;
        h += '<div class="ps-rec-row">' +
          '<button type="button" class="ps-rec-open" data-act="ps-open-rec" data-id="' + esc(r.id) + '">' + letterHtml(r.site) +
          '<span class="ps-nav-row-txt"><b>' + esc(siteName(r.site)) + "</b>" +
          "<span>" + esc(filterLabel(r.filter) + " · " + qualityText(r.quality)) + '</span></span><span class="ps-rec-len ps-num">' + esc(fmtTime(r.durationSec)) + "</span>" +
          "</button>" +
          '<button type="button" class="ps-rec-pick" data-act="ps-cmp-pick" data-id="' + esc(r.id) + '" aria-pressed="' + (picked ? "true" : "false") + '" aria-label="Select ' + esc(siteName(r.site)) + ' to compare">' +
          ic(picked ? "check" : "compare") + "</button></div>";
      }
      h += "</div></section>";
    }

    h += '<div class="ps-sec">' +
      '<button type="button" class="ps-btn ps-btn--danger ps-btn--full" data-act="ps-delall-ask">' + ic("delete_sweep") + "<span>Delete all recordings</span></button>" +
      "</div>";

    if (S.confirmDeleteAll) {
      h += '<div class="ps-confirm" role="alertdialog" aria-label="Confirm delete all">' +
        "<p>Delete all " + S.recordings.length + " recordings from this phone?</p>" +
        '<div class="ps-btn-row">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-delall-cancel">Cancel</button>' +
        '<button type="button" class="ps-btn ps-btn--sm ps-btn--danger" data-act="ps-delall-confirm">Delete all</button>' +
        "</div></div>";
    }
    h += "</div>";
    host.innerHTML = h;
  }

  function renderCompare(host) {
    var scales = computeCompareScales(S.compareTraces, S.compareIds, S.compareFitEach);
    var h = header("Compare sites", "One above the other") + '<div class="ps">';
    h += '<div class="ps-notice">' + esc(STANDING_LINE) + "</div>";
    h += '<div class="ps-seg" role="group" aria-label="Compare scale">' +
      '<button type="button" data-act="ps-cmp-scale" data-id="same" aria-pressed="' + (!S.compareFitEach ? "true" : "false") + '">Same scale</button>' +
      '<button type="button" data-act="ps-cmp-scale" data-id="each" aria-pressed="' + (S.compareFitEach ? "true" : "false") + '">Fit each</button>' +
      "</div>";
    for (var i = 0; i < S.compareIds.length; i++) {
      var r = findRecording(S.compareIds[i]);
      if (!r) continue;
      var sc = scales[r.id] || 1;
      h += '<section class="ps-card ps-card--unit"><div class="ps-screen">' +
        '<div class="ps-screen-top">' + letterHtml(r.site) + '<div class="ps-screen-id"><b>' + esc(siteName(r.site)) + "</b><span>" + esc(anonSessionCode(r.sessionId)) + "</span></div>" +
        '<div class="ps-timer">' + esc(fmtTime(r.durationSec)) + "</div></div>" +
        '<div class="ps-graph-wrap"><canvas class="ps-cmp-canvas" data-id="' + esc(r.id) + '" role="img" aria-label="Trace for ' + esc(siteName(r.site)) + '"></canvas></div>' +
        '<div class="ps-view-label"><span><strong>' + esc(filterLabel("bell")) + '</strong> <span id="psCmpScale-' + esc(r.id) + '" class="ps-num">Scale: ' + sc + 'x</span></span><span>' + esc(qualityText(r.quality)) + "</span></div></div>" +
        '<div class="ps-unit-body ps-btn-row">' +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-cmp-play" data-id="' + esc(r.id) + '">' + ic("play_arrow") + "<span>Play</span></button>" +
        '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-open-rec" data-id="' + esc(r.id) + '">Open in Review</button>' +
        "</div></section>";
    }
    h += '<button type="button" class="ps-btn ps-btn--full" data-act="ps-cmp-stop">' + ic("stop") + "<span>Stop playback</span></button></div>";
    host.innerHTML = h;
    loadCompareTraces();
    drawCompareCanvases();
  }

  function renderMics(host) {
    var h = header("Compare mics", "Pick the clearest edge") + '<div class="ps">';
    h += bannerHtml();

    if (S.inputs.length < 2) {
      h += '<div class="ps-card ps-empty">' + ic("mic") +
        "<h2>One microphone available</h2>" +
        "<p>This phone exposes only one microphone to apps, so there is nothing to compare.</p>" +
        '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-nav" data-id="setup">Back to Set up</button>' +
        "</div></div>";
      host.innerHTML = h;
      return;
    }

    if (S.micStep < S.inputs.length) {
      var inp = S.inputs[S.micStep];
      h += '<section class="ps-card">' +
        '<div class="ps-scope-top"><span class="ps-scope-title">Mic ' + (S.micStep + 1) + " of " + S.inputs.length + ": " + esc(inp.name) + "</span>" +
        (S.running && S.runPurpose === "compare" ? '<span class="ps-timer"><span id="psTimer">' + Math.max(0, Math.ceil(MIC_COMPARE_SEC - S.elapsedSec)) + "</span><small>s left</small></span>" : "") +
        "</div>" +
        '<p class="ps-meta" style="margin-bottom:8px">Turn the phone so this edge touches bare skin: <strong>' + esc(edgeText(inp.edge)) + "</strong>.</p>" +
        '<div class="ps-phone-wrap">' + phoneEdgeSvg(inp.edge) + "</div>";
      if (S.running && S.runPurpose === "compare") {
        h += '<div class="ps-screen"><canvas id="psLiveCanvas" class="ps-canvas" role="img" aria-label="Live microphone trace"></canvas></div>' +
          '<div class="ps-sec"><button type="button" class="ps-btn ps-btn--stop" data-act="ps-mic-stop">' + ic("stop") + "<span>Stop</span></button></div>";
      } else {
        if (!S.consentOk) {
          h += consentHtml("psMicConsent");
        }
        var micStarting = S.starting && S.startPurpose === "compare";
        h += '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-mic-rec"' + (micStarting ? " disabled" : "") + ">" +
          ic(micStarting ? "hourglass_top" : "fiber_manual_record") + "<span>" + (micStarting ? "Starting" : "Record 6 s") + "</span></button>";
      }
      h += "</section></div>";
      host.innerHTML = h;
      if (S.running && S.runPurpose === "compare") drawLiveCanvas();
      return;
    }

    h += '<p class="ps-meta" style="margin-bottom:12px">Listen or compare both traces, then choose the microphone to save for ' + esc(S.model || "this phone") + ".</p>";
    for (var i = 0; i < S.micResults.length; i++) {
      var res = S.micResults[i];
      if (!res) continue;
      var mz = res.trace ? fitAmpZoom(res.trace.min, res.trace.max) : 1;
      h += '<section class="ps-card ps-card--unit"><div class="ps-screen">' +
        '<div class="ps-screen-top"><div class="ps-screen-id"><b>' + esc(res.input.name) + "</b><span>" + esc(edgeText(res.input.edge)) + "</span></div></div>" +
        '<div class="ps-graph-wrap"><canvas class="ps-cmp-canvas ps-mic-trace" data-idx="' + i + '" role="img" aria-label="Trace for ' + esc(res.input.name) + '"></canvas></div>' +
        '<div class="ps-view-label"><strong>' + esc(qualityText(res.qualityState)) + '</strong><span class="ps-num">Scale: ' + mz + "x</span></div></div>" +
        '<div class="ps-unit-body ps-btn-row">' +
        (res.rec ? '<button type="button" class="ps-btn ps-btn--sm" data-act="ps-cmp-play" data-id="' + esc(res.rec.id) + '">' + ic("play_arrow") + "<span>Play</span></button>" : "") +
        '<button type="button" class="ps-btn ps-btn--sm ps-btn--primary" data-act="ps-mic-choose" data-id="' + esc(res.input.id) + '">Choose this mic</button>' +
        "</div></section>";
    }
    h += '<button type="button" class="ps-btn ps-btn--full" data-act="ps-mic-restart">Run again</button></div>';
    host.innerHTML = h;
    drawCompareCanvases();
  }

  function renderChecks(host) {
    var h = header("Phone checks", "Test this phone and earphones") + '<div class="ps">';
    h += bannerHtml();

    if (S.benchTab === "mic") {
      var isP = S.running && S.runPurpose === "mic-phone";
      var isE = S.running && S.runPurpose === "mic-ear";
      var spP = S.starting && S.startPurpose === "mic-phone";
      var spE = S.starting && S.startPurpose === "mic-ear";
      h += '<section class="ps-card"><div class="ps-scope-top"><span class="ps-scope-title">Mic check</span></div>' +
        '<p class="ps-meta">Runs live through headphones (no recording saved). Tap the phone mic 10 times, then tap the earphone 10 times.</p>' +
        '<p class="ps-meta" style="margin-top:6px">Active mic: <strong id="psActiveMicVal">' + esc(S.activeInput || "Not reported") + "</strong></p>" +
        '<p id="psNonBuiltinWarn" class="ps-limit-warn" role="alert"' + (S.activeInputBuiltin === false ? "" : " hidden") + ">" + esc(NON_BUILTIN_MIC_MSG) + "</p>" +
        '<div class="ps-stats-grid">' +
        '<div class="ps-stat"><div class="ps-stat-k">Phone mic peaks</div><div id="psMicPhoneCount" class="ps-stat-v">' + S.benchPhone.count + '</div><div class="ps-meta">Max <span id="psMicPhoneMax">' + fmtPeak(S.benchPhone.maxPeak) + "</span></div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Earphone peaks</div><div id="psMicEarCount" class="ps-stat-v">' + S.benchEar.count + '</div><div class="ps-meta">Max <span id="psMicEarMax">' + fmtPeak(S.benchEar.maxPeak) + "</span></div></div>" +
        "</div>" +
        '<div class="ps-btn-row" style="margin-top:12px">' +
        (isP ? '<button type="button" class="ps-btn ps-btn--stop" data-act="ps-bench-stop">Stop phone step</button>'
             : '<button type="button" class="ps-btn" data-act="ps-bench-mic-phone"' + ((S.running || S.starting) ? " disabled" : "") + ">" + (spP ? "Starting" : "Tap phone mic (10x)") + "</button>") +
        (isE ? '<button type="button" class="ps-btn ps-btn--stop" data-act="ps-bench-stop">Stop earphone step</button>'
             : '<button type="button" class="ps-btn" data-act="ps-bench-mic-ear"' + ((S.running || S.starting) ? " disabled" : "") + ">" + (spE ? "Starting" : "Tap earphone (10x)") + "</button>") +
        "</div>" +
        '<button type="button" class="ps-link" data-act="ps-bench-back" style="margin-top:8px">All checks</button></section>';
    } else if (S.benchTab === "delay") {
      var tot = sumThreeLatency(S.benchDelay.inputMs, S.benchDelay.outputMs, S.benchDelay.pipelineMs);
      var spD = S.starting && S.startPurpose === "delay";
      h += '<section class="ps-card"><div class="ps-scope-top"><span class="ps-scope-title">Delay</span></div>' +
        '<p class="ps-meta">Runs live through headphones. Values below are reported by the phone, not measured.</p>' +
        '<div class="ps-stats-grid">' +
        '<div class="ps-stat"><div class="ps-stat-k">Input latency</div><div class="ps-stat-v">' + fmtMsOrNotReported(S.benchDelay.inputMs) + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Output latency</div><div class="ps-stat-v">' + fmtMsOrNotReported(S.benchDelay.outputMs) + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Our buffer</div><div class="ps-stat-v">' + fmtMsOrNotReported(S.benchDelay.pipelineMs) + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Total</div><div class="ps-stat-v">' + fmtMsOrNotReported(tot) + "</div></div>" +
        "</div>" +
        '<p class="ps-meta" style="margin-top:10px">Total is shown only when all three values are reported.</p>' +
        '<div class="ps-btn-row" style="margin-top:12px"><button type="button" class="ps-btn ps-btn--primary" data-act="ps-bench-delay"' + ((S.running || S.starting) ? " disabled" : "") + ">" + (spD ? "Starting" : "Read reported delay") + "</button></div>" +
        '<button type="button" class="ps-link" data-act="ps-bench-back" style="margin-top:8px">All checks</button></section>';
    } else if (S.benchTab === "long") {
      var isL = S.running && S.runPurpose === "long";
      var spL = S.starting && S.startPurpose === "long";
      h += '<section class="ps-card"><div class="ps-scope-top"><span class="ps-scope-title">Long run (30 min live)</span></div>' +
        '<p class="ps-meta">Requires headphones. Tracks dropouts, drift, and limiter hits over 30 minutes.</p>' +
        '<div class="ps-stats-grid">' +
        '<div class="ps-stat"><div class="ps-stat-k">Elapsed</div><div id="psLongSec" class="ps-stat-v">' + fmtTime(S.benchLong.seconds) + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Underruns</div><div id="psLongUnder" class="ps-stat-v">' + S.benchLong.underruns + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Overruns</div><div id="psLongOver" class="ps-stat-v">' + S.benchLong.overruns + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Delay drift</div><div id="psLongDrift" class="ps-stat-v">' + S.benchLong.delayDriftMs + " ms</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Ring fill</div><div id="psLongRing" class="ps-stat-v">' + S.benchLong.ringFillMs + " ms</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Limiter hits</div><div id="psLongLimit" class="ps-stat-v">' + S.benchLong.limiterHits + "</div></div>" +
        "</div>" +
        '<div style="margin-top:12px">' +
        (isL ? '<button type="button" class="ps-btn ps-btn--stop" data-act="ps-bench-stop">Stop long run</button>'
             : '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-bench-long"' + ((S.running || S.starting) ? " disabled" : "") + ">" + (spL ? "Starting" : "Start 30-min live run") + "</button>") +
        "</div>" +
        '<button type="button" class="ps-link" data-act="ps-bench-back" style="margin-top:8px">All checks</button></section>';
    } else if (S.benchTab === "knock") {
      var isK = S.running && S.runPurpose === "knock";
      var spK = S.starting && S.startPurpose === "knock";
      h += '<section class="ps-card"><div class="ps-scope-top"><span class="ps-scope-title">Knock check</span></div>' +
        '<p class="ps-meta">Runs live through headphones (no recording saved). Tap the phone gently on a table to check limiter hits.</p>' +
        '<div class="ps-stats-grid">' +
        '<div class="ps-stat"><div class="ps-stat-k">Limiter hits</div><div id="psKnockLimit" class="ps-stat-v">' + S.benchKnock.limiterHits + "</div></div>" +
        '<div class="ps-stat"><div class="ps-stat-k">Max raw peak</div><div id="psKnockMax" class="ps-stat-v">' + fmtPeak(S.benchKnock.maxPeak) + "</div></div>" +
        "</div>" +
        '<div style="margin-top:12px">' +
        (isK ? '<button type="button" class="ps-btn ps-btn--stop" data-act="ps-bench-stop">Stop knock check</button>'
             : '<button type="button" class="ps-btn ps-btn--primary" data-act="ps-bench-knock"' + ((S.running || S.starting) ? " disabled" : "") + ">" + (spK ? "Starting" : "Start knock check") + "</button>") +
        "</div>" +
        '<button type="button" class="ps-link" data-act="ps-bench-back" style="margin-top:8px">All checks</button></section>';
    } else {
      h += '<div class="ps-list">' +
        '<button type="button" class="ps-nav-row" data-act="ps-bench-open" data-id="mic">' + ic("touch_app") + '<span class="ps-nav-row-txt"><b>Mic check</b><span>Tap phone mic 10 times, then earphone 10 times</span></span>' + ic("chevron_right") + "</button>" +
        '<button type="button" class="ps-nav-row" data-act="ps-bench-open" data-id="delay">' + ic("schedule") + '<span class="ps-nav-row-txt"><b>Delay</b><span>Input, output, and our buffer (reported by the phone, not measured)</span></span>' + ic("chevron_right") + "</button>" +
        '<button type="button" class="ps-nav-row" data-act="ps-bench-open" data-id="long">' + ic("timer") + '<span class="ps-nav-row-txt"><b>Long run</b><span>30-minute live run stats</span></span>' + ic("chevron_right") + "</button>" +
        '<button type="button" class="ps-nav-row" data-act="ps-bench-open" data-id="knock">' + ic("vibration") + '<span class="ps-nav-row-txt"><b>Knock</b><span>Tap on table and count limiter hits</span></span>' + ic("chevron_right") + "</button>" +
        "</div>";
    }

    h += '<div class="ps-sec">' +
      '<button type="button" class="ps-btn ps-btn--full" data-act="ps-copy-results">' + ic("content_copy") + "<span>Copy results</span></button>" +
      (S.benchCopied ? '<p class="ps-meta" style="margin-top:6px;text-align:center">' + esc(S.benchCopied) + "</p>" : "") +
      (S.benchCopyText ? '<textarea class="ps-copy-box" readonly aria-label="Bench check report">' + esc(S.benchCopyText) + "</textarea>" : "") +
      "</div></div>";
    host.innerHTML = h;
  }

  /* Public API */

  function open(ctx) {
    X = ctx || X;
    injectCss();
    wireLifecycle();
    S.view = "setup";
    S.viewStack = [];
    S.banner = null;
    if (X && X.go) X.go("ps");
    refreshDevice().then(function () {
      if (isActiveScreen()) rerender(false);
    });
  }

  function render(host, ctx) {
    X = ctx || X;
    injectCss();
    wireLifecycle();
    if (!host) return;
    if (S.pluginMissing || (!S.loaded && !getPlugin())) {
      renderMissing(host);
      return;
    }
    if (!S.loaded) {
      host.innerHTML = header("PocketSteth", "Loading") + '<div class="ps"><div class="ps-card"><p class="ps-meta">Reading phone audio setup...</p></div></div>';
      refreshDevice().then(function () {
        if (isActiveScreen()) rerender(false);
      });
      return;
    }
    if (S.view === "capture") renderCapture(host);
    else if (S.view === "review") renderReview(host);
    else if (S.view === "recordings") renderRecordings(host);
    else if (S.view === "compare") renderCompare(host);
    else if (S.view === "mics") renderMics(host);
    else if (S.view === "checks") renderChecks(host);
    else renderSetup(host);
  }

  function back() {
    var wasRec = S.running && S.runPurpose === "main" && S.mode === "record";
    var wasStarting = S.starting;
    if (S.starting || S.running || S.reviewPlaying) {
      stop().then(function (rec) {
        if (wasRec && rec) {
          S.banner = { kind: "ok", title: "Recording stopped and saved", msg: "You left while recording. The recording was kept.", recId: rec.id };
        }
        if (isActiveScreen()) rerender(false);
      });
    }
    if (S.view === "checks" && S.benchTab !== "list") {
      S.benchTab = "list";
      rerender(false);
      return true;
    }
    if (S.viewStack.length > 0) {
      S.view = S.viewStack.pop();
      rerender(false);
      scrollTop();
      return true;
    }
    if (S.view !== "setup") {
      S.view = "setup";
      rerender(false);
      scrollTop();
      return true;
    }
    if (wasStarting) return false;
    return false;
  }

  function act(action, el, ctx) {
    X = ctx || X;
    if (action.indexOf("ps-") !== 0) return false;
    var id = el ? el.getAttribute("data-id") : "";
    var p = getPlugin();
    haptic("tap");

    switch (action) {
      case "ps-murmur-one": // pocketsteth
        startMurmur(false); // pocketsteth
        return true; // pocketsteth
      case "ps-murmur-all": // pocketsteth
        startMurmur(true); // pocketsteth
        return true; // pocketsteth
      case "ps-exit":
        stop();
        if (X && X.back) X.back();
        return true;
      case "ps-dismiss-banner":
        S.banner = null;
        rerender(true);
        return true;
      case "ps-mode":
        S.mode = id === "live" ? "live" : "record";
        S.banner = null;
        rerender(true);
        if (S.mode === "live") lookForEarphones();
        else releaseEarphones();
        return true;
      case "ps-look-output":
        lookForEarphones();
        return true;
      case "ps-pick-output":
        if (p && p.showOutputPicker) p.showOutputPicker().catch(function () { toast("Open Bluetooth in Settings to connect them"); });
        return true;
      case "ps-new-person":
        startNewPerson(true);
        return true;
      case "ps-site":
        S.site = id;
        S.posture = siteById(id).posture;
        rerender(true);
        return true;
      case "ps-posture":
        S.posture = id;
        rerender(true);
        return true;
      case "ps-input":
        S.inputId = id;
        rerender(true);
        return true;
      case "ps-source":
        S.source = id;
        rerender(true);
        return true;
      case "ps-consent":
        S.consentOk = !!(el && el.checked);
        if (S.banner && S.banner.title === "Confirm consent first") S.banner = null;
        rerender(true);
        return true;
      case "ps-retry-perm":
        if (p && p.requestPermission) {
          p.requestPermission().then(function (r) {
            if (r && r.granted) { S.permissionRefused = false; S.banner = null; }
            else S.banner = { kind: "bad", title: "Microphone permission refused", msg: errorMessage("NO_PERMISSION"), code: "NO_PERMISSION" };
            rerender(true);
          });
        }
        return true;
      case "ps-start":
        startMainCapture();
        return true;
      case "ps-stop":
        stopAndReview();
        return true;
      case "ps-filter":
        S.filter = id;
        if (p && p.setFilter && S.running) p.setFilter({ filter: id }).catch(function () {});
        rerender(true);
        return true;
      case "ps-gain": {
        var ng = clampGain(S.gainDb + (Number(id) || 0));
        S.gainDb = ng;
        if (p && p.setGain && S.running) p.setGain({ gainDb: ng }).catch(function () {});
        var gv = G.document && G.document.getElementById("psGainVal");
        if (gv) gv.textContent = ng + " dB";
        setGainScale("psGainScale", ng);
        return true;
      }
      case "ps-gzoom": {
        S.graphZoom = stepZoom(S.graphZoom, Number(id) || 0);
        S.graphZoomSet = true;
        var zv = G.document && G.document.getElementById("psGZoomVal");
        if (zv) zv.textContent = S.graphZoom + "x";
        var zl = G.document && G.document.getElementById("psLiveScaleLbl");
        if (zl) zl.textContent = "Scale: " + S.graphZoom + "x";
        drawLiveCanvas();
        return true;
      }
      case "ps-gzoom-fit":
        fitLiveZoom();
        return true;
      case "ps-nav":
        if (S.starting || S.running || S.reviewPlaying) stop();
        if (id === "mics") { S.micStep = 0; S.micResults = []; }
        if (id === "checks") { S.benchTab = "list"; S.benchCopied = ""; }
        if (id === "recordings" && p && p.listRecordings) {
          p.listRecordings().then(function (r) {
            S.recordings = (r && r.recordings) || [];
            if (S.view === "recordings") rerender(true);
          }, function () {});
        }
        if (id === "compare") { S.compareFitEach = false; loadCompareTraces(); }
        pushView(id);
        return true;
      case "ps-open-rec": {
        var rec = findRecording(id);
        if (!rec) return true;
        if (S.starting || S.running || S.reviewPlaying) stop();
        S.viewStack.push(S.view);
        openReviewForRec(rec, false);
        return true;
      }
      case "ps-play":
        toggleReviewPlay();
        return true;
      case "ps-loop":
        S.reviewLoop = !S.reviewLoop;
        restartPlaybackKeepPos(p);
        rerender(true);
        return true;
      case "ps-rate":
        S.reviewRate = S.reviewRate === 0.5 ? 1 : 0.5;
        restartPlaybackKeepPos(p);
        rerender(true);
        return true;
      case "ps-rgain": {
        var rgn = clampGain(S.reviewGainDb + (Number(id) || 0));
        S.reviewGainDb = rgn;
        S.reviewGainChanged = true;
        if (p && p.setGain && S.reviewPlaying) p.setGain({ gainDb: rgn }).catch(function () {});
        var rgv = G.document && G.document.getElementById("psRGainVal");
        if (rgv) rgv.textContent = rgn + " dB";
        setGainScale("psRGainScale", rgn);
        var rgh = G.document && G.document.getElementById("psRGainHint");
        if (rgh) rgh.hidden = true;
        return true;
      }
      case "ps-rzoom":
        S.reviewZoom = stepTimeZoom(S.reviewZoom, Number(id) || 0);
        rerender(true);
        return true;
      case "ps-azoom":
        S.reviewAmpZoom = stepZoom(S.reviewAmpZoom || 1, Number(id) || 0);
        updateReviewScaleDom();
        drawReviewCanvas();
        return true;
      case "ps-azoom-fit":
        if (S.reviewTrace) S.reviewAmpZoom = fitAmpZoom(S.reviewTrace.min, S.reviewTrace.max);
        updateReviewScaleDom();
        drawReviewCanvas();
        return true;
      case "ps-rfilter":
        S.reviewFilter = id;
        S.reviewPref = id;
        if (S.reviewRec) loadReviewTrace(S.reviewRec.id, id, true);
        restartPlaybackKeepPos(p);
        rerender(true);
        return true;
      case "ps-again":
        stop();
        maybeRotateStaleSession();
        S.view = "setup";
        S.viewStack = [];
        rerender(false);
        return true;
      case "ps-share":
        if (S.reviewRec) {
          S.shareOpen = true;
          // Always default share to a filtered view, never the original raw sound.
          S.shareFilter = S.reviewFilter === "raw"
            ? ((S.reviewRec.filter && S.reviewRec.filter !== "raw") ? S.reviewRec.filter : "bell")
            : S.reviewFilter;
          rerender(true);
        }
        return true;
      case "ps-share-pick":
        S.shareFilter = id;
        rerender(true);
        return true;
      case "ps-share-cancel":
        S.shareOpen = false;
        rerender(true);
        return true;
      case "ps-share-confirm":
        if (p && p.share && S.reviewRec) {
          var chosenFilter = S.shareFilter || "bell";
          S.shareOpen = false;
          p.share({ id: S.reviewRec.id, filter: chosenFilter }).catch(function (err) {
            S.banner = { kind: "bad", title: "Could not share", msg: errorMessage(err && err.code) };
            rerender(true);
          });
          rerender(true);
        }
        return true;
      case "ps-del-ask":
        S.confirmDeleteId = id;
        rerender(true);
        return true;
      case "ps-del-cancel":
        S.confirmDeleteId = null;
        rerender(true);
        return true;
      case "ps-del-confirm":
        if (p && p.deleteRecording) {
          var delRec = findRecording(id);
          p.deleteRecording({ id: id }).then(function () {
            S.recordings = S.recordings.filter(function (x) { return x.id !== id; });
            S.compareIds = S.compareIds.filter(function (cid) { return cid !== id; });
            S.confirmDeleteId = null;
            S.reviewRec = null;
            S.view = "recordings";
            rerender(false);
          }, function () {
            var label = delRec ? (siteName(delRec.site) + " (" + anonSessionCode(delRec.sessionId) + ", " + fmtDate(delRec.createdAt) + ")") : ("Recording " + id);
            S.confirmDeleteId = null;
            S.banner = { kind: "bad", title: "Could not delete recording", msg: label + " was not deleted. It is still in the list." };
            rerender(true);
          });
        }
        return true;
      case "ps-delall-ask":
        S.confirmDeleteAll = true;
        rerender(true);
        return true;
      case "ps-delall-cancel":
        S.confirmDeleteAll = false;
        rerender(true);
        return true;
      case "ps-delall-confirm":
        if (p && p.deleteRecording) {
          var snapshot = S.recordings.slice();
          var remaining = [];
          var failedNames = [];
          var chain = Promise.resolve();
          snapshot.forEach(function (x) {
            chain = chain.then(function () {
              return p.deleteRecording({ id: x.id }).then(function () {}, function () {
                remaining.push(x);
                failedNames.push(siteName(x.site) + " (" + anonSessionCode(x.sessionId) + ")");
              });
            });
          });
          chain.then(function () {
            var remIds = {};
            for (var ri = 0; ri < remaining.length; ri++) remIds[remaining[ri].id] = true;
            S.recordings = remaining;
            S.compareIds = S.compareIds.filter(function (cid) { return !!remIds[cid]; });
            S.confirmDeleteAll = false;
            if (remaining.length > 0) {
              var detail = failedNames.length <= 3 ? " (" + failedNames.join(", ") + ")" : "";
              S.banner = {
                kind: "bad",
                title: "Some recordings could not be deleted",
                msg: remaining.length + " remain" + detail + "."
              };
            } else {
              S.banner = null;
            }
            rerender(false);
          });
        }
        return true;
      case "ps-cmp-scale":
        S.compareFitEach = id === "each";
        rerender(true);
        drawCompareCanvases();
        return true;
      case "ps-cmp-pick": {
        var idx = S.compareIds.indexOf(id);
        if (idx >= 0) S.compareIds.splice(idx, 1);
        else if (S.compareIds.length < 2) S.compareIds.push(id);
        else S.compareIds = [S.compareIds[1], id];
        rerender(true);
        return true;
      }
      case "ps-cmp-clear":
        S.compareIds = [];
        rerender(true);
        return true;
      case "ps-cmp-play":
        if (p && p.play) {
          p.play({ id: id, filter: "bell", gainDb: 24, rate: 1, loop: false, fromSec: 0 }).catch(function () {});
        }
        return true;
      case "ps-cmp-stop":
        if (p && p.stopPlayback) p.stopPlayback().catch(function () {});
        return true;
      case "ps-mic-rec":
        startCompareMicStep();
        return true;
      case "ps-mic-stop":
        finishCompareMicStep();
        return true;
      case "ps-mic-choose":
        S.inputId = id;
        S.preferredMic = id;
        savePreferredMic(S.model, id);
        S.banner = { kind: "ok", title: "Microphone saved", msg: "Saved for " + (S.model || "this phone") + "." };
        S.view = "setup";
        S.viewStack = [];
        rerender(false);
        return true;
      case "ps-mic-restart":
        S.micStep = 0;
        S.micResults = [];
        rerender(false);
        return true;
      case "ps-bench-open":
        S.benchTab = id;
        rerender(false);
        return true;
      case "ps-bench-back":
        if (S.starting || S.running) stop();
        S.benchTab = "list";
        rerender(false);
        return true;
      case "ps-bench-mic-phone":
        startBenchRun("mic-phone", "live", 30);
        return true;
      case "ps-bench-mic-ear":
        startBenchRun("mic-ear", "live", 30);
        return true;
      case "ps-bench-delay":
        startBenchRun("delay", "live", 3);
        return true;
      case "ps-bench-long":
        startBenchRun("long", "live", LONG_RUN_SEC);
        return true;
      case "ps-bench-knock":
        startBenchRun("knock", "live", 30);
        return true;
      case "ps-bench-stop":
        stop().then(function () { rerender(true); });
        return true;
      case "ps-copy-results":
        copyBenchResults();
        return true;
      default:
        return false;
    }
  }

  var API = {
    open: open,
    render: render,
    act: act,
    back: back,
    stop: stop,
    _state: function () { return S; },
    _reset: function () { clearTimers(); cancelPendingStart(); removeListeners(); resetRing(); S = blankState(); },
    _pure: {
      STANDING_LINE: STANDING_LINE,
      BT_WARNING: BT_WARNING,
      BT_SPEAKER_WARNING: BT_SPEAKER_WARNING,
      MISSING_PLUGIN_MSG: MISSING_PLUGIN_MSG,
      NON_BUILTIN_MIC_MSG: NON_BUILTIN_MIC_MSG,
      LIMITING_WARN_MSG: LIMITING_WARN_MSG,
      REVIEW_GAIN_HINT: REVIEW_GAIN_HINT,
      SHARE_RAW_WARN: SHARE_RAW_WARN,
      QUALITY_TEXT: QUALITY_TEXT,
      FILTER_LABEL: FILTER_LABEL,
      EDGE_TEXT: EDGE_TEXT,
      SOURCE_LABEL: SOURCE_LABEL,
      SITES: SITES,
      POSTURES: POSTURES,
      PREPARE_ITEMS: PREPARE_ITEMS,
      clampGain: clampGain,
      stepZoom: stepZoom,
      stepTimeZoom: stepTimeZoom,
      fitAmpZoom: fitAmpZoom,
      computeCompareScales: computeCompareScales,
      postureName: postureName,
      isSessionStale: isSessionStale,
      fmtTime: fmtTime,
      fmtBytes: fmtBytes,
      fmtMsOrNotReported: fmtMsOrNotReported,
      sumThreeLatency: sumThreeLatency,
      siteById: siteById,
      siteName: siteName,
      edgeText: edgeText,
      qualityText: qualityText,
      filterLabel: filterLabel,
      isBluetooth: isBluetooth,
      isDelayedOutput: isDelayedOutput,
      isHeadphoneRoute: isHeadphoneRoute,
      defaultSource: defaultSource,
      anonSessionCode: anonSessionCode,
      groupRecordings: groupRecordings,
      createDelayBuffer: createDelayBuffer,
      createPeakCounter: createPeakCounter,
      errorMessage: errorMessage,
      interruptMessage: interruptMessage,
      formatBenchReport: formatBenchReport,
      preferredMicKey: preferredMicKey,
      savePreferredMic: savePreferredMic,
      loadPreferredMic: loadPreferredMic
    }
  };

  G.SMD_POCKETSTETH = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
