/* endoreport-voice.js - Endoscopy Clinical Reporting: continuous dictation.
   ES5. window.ENDOREPORT_VOICE. Reuses the app's on-device Whisper (SMD_NATIVE.transcribeWhisper); audio never
   leaves the phone and there is no cloud fallback.

   Engines:
   - "live": English only. Apple's on-device streaming recogniser (Whisper plugin liveStart, iOS 26+): words show
     as they are spoken (onPartial), settled text becomes utterances, and the microphone level drives the meter
     (onLevel). No model download of ours. If it cannot start on this phone, the session moves to Whisper by itself.
   - "whisper-flush": the microphone stays open; what was said so far is transcribed every few seconds without
     stopping. Whole sentences are released; the unfinished end waits for the next piece. Used when the app build's
     Whisper component supports flushing.
   - "whisper-loop": older builds. Recording stops after a short silence, the words are transcribed, and recording
     starts again. Speech during the transcription is not heard; the screen says so.
   - "typed": the clinician types or pastes. Always available.

   Timing: an utterance is "measured" only when the speech engine reports when the speech started AND that time can be
   put on the capture clock. Builds whose Whisper component reports text only give "none", and the clinician chooses
   the photograph. Builds with the endoscopy native change (session option timing: true) report times on the phone's
   uptime clock (clock: "uptime"), per whisper segment where available. This file reads that clock through clockNow
   a few times, keeps the reading with the shortest round trip, and maps speech times onto the capture clock. A speech
   time from before the capture clock's last restart, from the future, or with no good clock reading stays "none".
   Only the first sentence of a timed piece is timed: later sentences in the same piece would inherit a start time
   that is too early, so they go to the tray instead.

   Microphones: the Whisper component owns the audio session. Built-in microphone and wired headsets always work.
   Bluetooth headsets (AirPods and similar) are offered only by builds with the native change, and only when the
   clinician turns them on (allowBluetooth), because hands-free Bluetooth lowers the phone's playback quality. */
(function (G) {
  "use strict";
  var FLUSH_MS = 3000;

  function nat() { return G.SMD_NATIVE || null; }
  function liveW() { try { var W = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.Whisper; return W && typeof W.liveStart === "function" && typeof W.addListener === "function" ? W : null; } catch (e) { return null; } }
  // The live recogniser falls back to US English for a locale it lacks, so Hindi, Telugu and mixed stay on Whisper.
  function livePresent(lang) { return !!liveW() && (lang || "en") === "en"; }
  function appLivePick() {
    try {
      var V = G.SMD_VOICE, L = V && V.livePick && V.livePick();
      return (L && L.api && L.api() && L.ready && L.ready() && typeof L.api().startStream === "function") ? L : null;
    } catch (e) { return null; }
  }
  function whisperPresent() { try { return !!(nat() && nat().transcribeWhisper && G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.Whisper); } catch (e) { return false; } }
  function canFlush() { try { return !!(nat() && nat().whisperCanFlush && nat().whisperCanFlush()); } catch (e) { return false; } }
  function voiceModels() {
    var registry = (nat() || {}).WHISPER_MODELS || {};
    return Object.keys(registry).filter(function (key) {
      var m = registry[key];
      return key && m && m.file && m.sha256 && !m.unpublished;
    }).map(function (key) {
      var m = registry[key];
      return { key: key, language: m.onlyLanguage || "",
        label: (m.label || key) + (m.bytes ? " · " + Math.ceil(m.bytes / 1000000) + " MB" : "") };
    });
  }
  function langCode(l) { return l === "hi" ? "hi" : (l === "te" ? "te" : (l === "mixed" ? "" : "en")); }
  // Terms that help the model spell endoscopy words. Nothing about the patient goes here.
  var PROMPT = "Endoscopy report. Oesophagus, GE junction, Z line, cardia, fundus, gastric body, incisura, antrum, pylorus, duodenal bulb, D2. " +
    "Caecum, ileocaecal valve, appendiceal orifice, terminal ileum, ascending, transverse, descending, sigmoid colon, rectum. " +
    "Ulcer, erosion, polyp, varices, oesophagitis, Barrett's, Forrest, Los Angeles grade, Paris, Boston score, biopsy, snare, clip, millimetre.";

  // Split into whole sentences; return { done: [..], rest: "..." }.
  function sentences(buf) {
    var out = [], last = 0;
    for (var i=0; i<buf.length; i++) {
      if (!/[.!?।]/.test(buf.charAt(i))) continue;
      if (buf.charAt(i)==="." && /[0-9]/.test(buf.charAt(i-1)) &&
          (i+1===buf.length || /[0-9]/.test(buf.charAt(i+1)))) continue;
      while (/[.!?।]/.test(buf.charAt(i+1))) i++;
      out.push(buf.slice(last,i+1).trim()); last=i+1;
    }
    return { done: out.filter(Boolean), rest: buf.slice(last).trim() };
  }

  function Session(opts) {
    opts = opts || {};
    this.language = opts.language || "en";
    this.model = opts.model || null;
    this.onUtterance = opts.onUtterance || function () {};
    this.onState = opts.onState || function () {};
    this.onError = opts.onError || function () {};
    this.onPartial = opts.onPartial || function () {};   // words heard but not settled yet ("" clears)
    this.onLevel = opts.onLevel || function () {};       // microphone level 0..1 (live engine only)
    this.onProgress = opts.onProgress || function () {}; // speech model download 0..1 (Whisper only)
    this.subs = []; this.liveFailed = false; this.appLiveFailed = false; this.appLiveHandle = null;
    this.clock = opts.clock || null;         // the capture pipeline's Clock, when there is video
    this.allowBluetooth = !!opts.allowBluetooth;
    this.inputUID = opts.inputUID || null;
    this.map = null;                          // { offset, rtt } uptime ms -> clock ms, from syncClock
    this.pend = null;                         // { text, timing } unfinished sentence carried to the next piece
    this.state = "idle"; this.engine = null; this.timer = null; this.cancel = null; this.gen = 0;
  }
  Session.prototype.set = function (s, extra) { this.state = s; try { this.onState(s, extra || {}); } catch (e) {} };
  Session.prototype.available = function () { return { appLive: !!appLivePick() && !this.appLiveFailed, live: livePresent(this.language) && !this.liveFailed, whisper: whisperPresent(), flush: whisperPresent() && canFlush(), typed: true }; };
  Session.prototype.start = function (engine) {
    var self = this;
    this.stop();
    var avail = this.available();
    // If the clinician explicitly picked Mai-Voice V2.2 or Mini and it is installed, use it first.
    // Otherwise Whisper writes the report (more accurate on medical words, takes the vocabulary prompt); Apple live only when Whisper is absent.
    this.engine = engine || (avail.appLive ? "mai-voice-live" : (avail.flush ? "whisper-flush" : (avail.whisper ? "whisper-loop" : (avail.live ? "live" : "typed"))));
    if (this.engine === "typed") { this.set("typed"); return this.engine; }
    var gen = ++this.gen;
    function emit(text, timing) {
      if (gen !== self.gen) return;
      text = String(text || "").trim(); if (!text) return;
      timing = timing || NONE;
      self.onUtterance({ text: text, lang: self.language, t0: timing.t0, t1: timing.t1, epoch: timing.epoch, timing: timing.kind, wall: Date.now(), engine: self.engine });
    }
    // One transcribed piece (a flush, a final, or one whisper segment): release whole sentences, carry the rest.
    function piece(text, timing, final) {
      var carry = self.pend; self.pend = null;
      var all = (carry && carry.text ? carry.text + " " : "") + String(text || "");
      if (carry && /[0-9]\.$/.test(carry.text) && /^[0-9]/.test(String(text || ""))) {
        all = carry.text + text;
      }
      var startTiming = carry && carry.text ? carry.timing : timing;
      if (carry && carry.timing && timing && timing.kind==="measured" && carry.timing.epoch!==timing.epoch) startTiming=NONE;
      var sp = sentences(all);
      sp.done.forEach(function (s, i) { emit(s, i === 0 ? startTiming : NONE); });
      if (sp.rest) {
        var restTiming = sp.done.length ? NONE : startTiming;
        if (final) emit(sp.rest, restTiming); else self.pend = { text: sp.rest, timing: restTiming };
      }
      if (gen === self.gen) { try { self.onPartial(self.pend ? self.pend.text : ""); } catch (e) {} }
    }
    if (this.engine === "mai-voice-live") {
      var L = appLivePick(), openedL = false;
      var fallBackL = function () {
        if (gen !== self.gen) return;
        self.appLiveFailed = true;
        self.appLiveHandle = null;
        self.start(whisperPresent() ? (canFlush() ? "whisper-flush" : "whisper-loop") : (livePresent(self.language) && !self.liveFailed ? "live" : "typed"));
      };
      if (!L) { fallBackL(); return this.engine; }
      this.set("starting");
      try {
        self.appLiveHandle = L.api().startStream({
          onState: function (s) {
            if (gen !== self.gen) return;
            if (s === "listening") { openedL = true; self.set("listening"); }
            else if (s === "downloading") self.set("downloading");
          },
          onPartial: function (t) { if (gen === self.gen) { try { self.onPartial(String(t || "")); } catch (e) {} } },
          onFlush: function (t) { if (gen === self.gen) piece(String(t || ""), NONE, false); },
          onFinal: function (t) { if (gen === self.gen) piece(String(t || ""), NONE, true); },
          onError: function (code) {
            if (gen !== self.gen) return;
            var cs = String(code || "error");
            if (!openedL && !/permission|denied/i.test(cs)) return fallBackL();
            self.set("error", { code: cs });
            try { self.onError(errorText(cs)); } catch (e) {}
          }
        });
      } catch (e) { fallBackL(); }
      return this.engine;
    }
    if (this.engine === "live") {
      var W = liveW(), opened = false;
      var on = function (ev, fn) { try { self.subs.push(W.addListener(ev, function (d) { if (gen === self.gen) fn(d || {}); })); } catch (e) {} };
      // Could not open on this phone (older iOS, no recogniser): carry on with Whisper rather than stop.
      var fallBack = function () {
        if (gen !== self.gen) return;
        self.liveFailed = true;
        self.start(whisperPresent() ? (canFlush() ? "whisper-flush" : "whisper-loop") : "typed");
      };
      on("liveState", function (d) {
        if (d.state === "listening") { opened = true; self.set("listening"); }
        else if (d.state === "downloading") self.set("downloading");
        else if (d.state === "interrupted") self.set("interrupted");
      });
      on("liveText", function (d) {
        var t = String(d.text || "");
        if (d.final) piece(t, NONE, true); else { try { self.onPartial(t); } catch (e) {} }
      });
      on("liveLevel", function (d) { try { self.onLevel(Math.max(0, Math.min(1, Number(d.level) || 0))); } catch (e) {} });
      on("liveError", function (d) {
        var code = String(d.code || "error");
        if (!opened && !/permission|denied/i.test(code)) return fallBack();
        self.set("error", { code: code });
        try { self.onError(errorText(code)); } catch (e) {}
      });
      this.set("starting");
      try {
        W.liveStart({ locale: "en-IN" }).then(null, function (e) {
          var code = String((e && e.code) || "start-failed");
          if (gen !== self.gen) return;
          if (/permission|denied/i.test(code)) { self.set("error", { code: code }); try { self.onError(errorText(code)); } catch (x) {} return; }
          fallBack();
        });
      } catch (e) { fallBack(); }
      return this.engine;
    }
    function deliver(txt, d, final) {
      if (gen !== self.gen) return;
      var segs = d && d.segments && d.segments.length ? d.segments : null;
      if (segs) {
        for (var i = 0; i < segs.length; i++) piece(segs[i].text, self.timing(segs[i], d), final && i === segs.length - 1);
      } else piece(txt, self.timing(d, d), final);
    }
    function begin() {
      if (gen !== self.gen || self.state === "paused") return;
      try {
        self.cancel = nat().transcribeWhisper({
          model: self.model || undefined,
          requireModel: !!self.model,
          language: langCode(self.language) || "auto",
          initialPrompt: PROMPT,
          silenceEndpointMs: self.engine === "whisper-loop" ? 900 : 0,
          timing: !!self.clock,
          allowBluetooth: self.allowBluetooth,
          inputUID: self.inputUID || undefined,
          onStateChange: function (s) { if (gen === self.gen) self.set(s === "recording" ? "listening" : s); },
          onDownloadProgress: function (p) { if (gen === self.gen) { try { self.onProgress(p); } catch (e) {} } },
          onPartial: function (t) { if (gen === self.gen && t) { try { self.onPartial((self.pend ? self.pend.text + " " : "") + t); } catch (e) {} } },
          onFlush: function (txt, d) { deliver(txt, d, false); },
          onFinal: function (txt, d) {
            if (gen !== self.gen) return;
            deliver(txt || "", d, true);
            if (self.state !== "paused" && self.state !== "stopped" && self.engine === "whisper-loop") G.setTimeout(begin, 50);
          },
          onError: function (code) {
            if (gen !== self.gen) return;
            self.set("error", { code: code });
            try { self.onError(errorText(code)); } catch (e) {}
          }
        });
      } catch (e) { self.set("error", { code: "whisper-unavailable" }); try { self.onError(errorText("whisper-unavailable")); } catch (x) {} return; }
      if (self.engine === "whisper-flush") {
        if (self.timer) G.clearInterval(self.timer);
        self.timer = G.setInterval(function () { if (gen === self.gen && self.state === "listening") { try { nat().flushWhisper(); } catch (e) {} } }, FLUSH_MS);
      }
    }
    this.set("starting");
    if (this.clock) this.syncClock();
    begin();
    return this.engine;
  };
  var NONE = { t0: null, t1: null, epoch: null, kind: "none" };
  // Times already on the shared clock (typed input with a known time, or a test harness).
  function timingOf(d) {
    d = d || {};
    if (d.clock === "uptime") return NONE;           // needs the clock mapping: Session.prototype.timing
    var a=d.speechStartMs, b=d.speechEndMs;
    if (typeof a!=="number" || a<0 || (b!=null && (typeof b!=="number" || !isFinite(b) || b<a))) return NONE;
    if (isFinite(a) && d.epoch != null) return { t0: a, t1: b!=null ? b : null, epoch: d.epoch, kind: "measured" };
    return NONE;
  }
  // Uptime times (ms) onto the capture clock. map: { offset }, clock: the pipeline Clock.
  // seg: { t0Ms, t1Ms } for a whisper segment, or the event itself ({ speechStartMs, speechEndMs }).
  function mapUptime(seg, map, clock) {
    if (!seg || !map || !clock) return NONE;
    var a=seg.t0Ms!=null ? seg.t0Ms : seg.speechStartMs, b=seg.t1Ms!=null ? seg.t1Ms : seg.speechEndMs;
    if (typeof a!=="number" || !isFinite(a) || a<0 || typeof map.offset!=="number" || !isFinite(map.offset) ||
        (b!=null && (typeof b!=="number" || !isFinite(b) || b<a))) return NONE;
    var t0=a+map.offset, t1=b==null ? null : b+map.offset, now=clock.now();
    var since = clock.lastRestart ? clock.lastRestart.t : -Infinity;
    if (t0<0 || t0 < since || t0 > now + 250 || (t1!=null && t1>now+250)) return NONE;    // spoken before the stream (re)started, or a bad mapping
    return { t0: t0, t1: t1, epoch: clock.epoch, kind: "measured" };
  }
  Session.prototype.timing = function (seg, d) {
    if (d && d.clock === "uptime") return this.clock ? mapUptime(seg, this.map, this.clock) : NONE;
    return timingOf(d);
  };
  // Read the native uptime clock a few times; keep the reading with the shortest round trip (at most 40 ms).
  Session.prototype.syncClock = function (tries) {
    var self = this, clock = this.clock, n = tries || 4, best = null;
    if (!clock || !nat() || typeof nat().whisperClock !== "function") return Promise.resolve(null);
    function one(left) {
      var before = clock.now();
      return nat().whisperClock().then(function (r) {
        var after = clock.now(), u = Number(r && r.uptimeMs), rtt = after - before;
        if (isFinite(u) && (!best || rtt < best.rtt)) best = { offset: (before + after) / 2 - u, rtt: rtt };
        return left > 1 ? one(left - 1) : best;
      });
    }
    return one(n).then(function (b) {
      self.map = b && b.rtt <= 40 ? b : null;
      return self.map;
    }).catch(function () { self.map = null; return null; });
  };
  Session.prototype.timed = function () { return !!(this.clock && this.map); };
  function errorText(code) {
    var c = String(code || "");
    if (/permission|denied/i.test(c)) return "Microphone permission is off for StewardMD. Turn it on in Settings.";
    if (c === "model-unpublished") return "That speech model is not available yet. Choose the standard multilingual model.";
    if (/download/.test(c)) return "The speech model could not download. Connect to Wi-Fi and try again.";
    if (c === "whisper-unavailable") return "On-device dictation is not part of this app build. Type the findings instead.";
    return "Dictation stopped. Tap Resume to listen again.";
  }
  Session.prototype.pause = function () {
    if (this.engine === "typed") { this.set("paused"); return; }
    this.set("paused");
    if (this.timer) { G.clearInterval(this.timer); this.timer = null; }
    if (this.engine === "mai-voice-live") { if (this.appLiveHandle && this.appLiveHandle.stop) { try { this.appLiveHandle.stop(); } catch (e) {} } this.appLiveHandle = null; try { this.onPartial(""); } catch (e) {} return; }
    if (this.engine === "live") { this.dropLive(); return; }
    try { nat().stopWhisper(); } catch (e) {}   // what was said before the pause is still transcribed
  };
  Session.prototype.dropLive = function () {
    var subs = this.subs; this.subs = [];
    subs.forEach(function (s) { try { if (s && typeof s.remove === "function") s.remove(); else if (s && typeof s.then === "function") s.then(function (h) { try { if (h && h.remove) h.remove(); } catch (e) {} }); } catch (e) {} });
    var W = liveW(); try { if (W && W.liveStop) W.liveStop(); } catch (e) {}
    try { this.onPartial(""); this.onLevel(0); } catch (e) {}
  };
  Session.prototype.resume = function () {
    if (this.state !== "paused") return;
    if (this.engine === "typed") { this.set("typed"); return; }
    this.state = "resuming";
    this.start(this.engine);
  };
  Session.prototype.stop = function () {
    this.gen++;
    if (this.timer) { G.clearInterval(this.timer); this.timer = null; }
    if (this.engine === "mai-voice-live") { if (this.appLiveHandle && this.appLiveHandle.stop) { try { this.appLiveHandle.stop(); } catch (e) {} } this.appLiveHandle = null; try { this.onPartial(""); } catch (e) {} }
    else if (this.engine === "live" || this.subs.length) this.dropLive();
    else if (this.engine && this.engine !== "typed") { try { nat().cancelWhisper(); } catch (e) {} }
    this.pend = null;
    this.set("stopped");
  };
  // Typed or pasted text. timing is { t0, epoch } when the caller knows when the words were spoken.
  Session.prototype.feed = function (text, timing) {
    timing = timing || {};
    var t = String(text || "").trim(); if (!t) return;
    var measured = timing.t0 != null && timing.epoch != null;
    this.onUtterance({ text: t, lang: timing.lang || this.language, t0: measured ? timing.t0 : null, t1: timing.t1 != null ? timing.t1 : null, epoch: measured ? timing.epoch : null, timing: measured ? "measured" : "none", wall: Date.now(), engine: "typed" });
  };

  // Microphones the phone offers now, for the microphone choice. [] on builds that cannot list them.
  function inputs() { try { return (nat() && nat().whisperInputs) ? nat().whisperInputs() : Promise.resolve([]); } catch (e) { return Promise.resolve([]); } }
  function canTime() { try { var W = G.Capacitor.Plugins.Whisper; return !!(W && typeof W.clockNow === "function"); } catch (e) { return false; } }
  G.ENDOREPORT_VOICE = { voiceModels: voiceModels, Session: Session, livePresent: livePresent, whisperPresent: whisperPresent, canFlush: canFlush, canTime: canTime, inputs: inputs, sentences: sentences, timingOf: timingOf, mapUptime: mapUptime, PROMPT: PROMPT, FLUSH_MS: FLUSH_MS };
})(typeof window !== "undefined" ? window : this);
