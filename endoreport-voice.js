/* endoreport-voice.js - Endoscopy Clinical Reporting: continuous dictation.
   ES5. window.ENDOREPORT_VOICE. Reuses the app's on-device Whisper (SMD_NATIVE.transcribeWhisper); audio never
   leaves the phone and there is no cloud fallback.

   Engines:
   - "whisper-flush": the microphone stays open; what was said so far is transcribed every few seconds without
     stopping. Whole sentences are released; the unfinished end waits for the next piece. Used when the app build's
     Whisper component supports flushing.
   - "whisper-loop": older builds. Recording stops after a short silence, the words are transcribed, and recording
     starts again. Speech during the transcription is not heard; the screen says so.
   - "typed": the clinician types or pastes. Always available.

   Timing: an utterance is "measured" only when the speech engine reports when the speech started on the shared clock.
   The current Whisper component reports text only, so utterances are "none" and photographs are chosen by the
   clinician. A later native build can add { speechStartMs, speechEndMs, epoch } to each event; this file passes them
   through unchanged.

   Microphones: the Whisper component owns the audio session. Built-in microphone and wired headsets work through it.
   Bluetooth microphones (AirPods and similar) need the native change described in the validation document. */
(function (G) {
  "use strict";
  var FLUSH_MS = 4000;

  function nat() { return G.SMD_NATIVE || null; }
  function whisperPresent() { try { return !!(nat() && nat().transcribeWhisper && G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.Whisper); } catch (e) { return false; } }
  function canFlush() { try { return !!(nat() && nat().whisperCanFlush && nat().whisperCanFlush()); } catch (e) { return false; } }
  function langCode(l) { return l === "hi" ? "hi" : (l === "te" ? "te" : (l === "mixed" ? "" : "en")); }
  // Terms that help the model spell endoscopy words. Nothing about the patient goes here.
  var PROMPT = "Endoscopy report. Oesophagus, GE junction, Z line, cardia, fundus, gastric body, incisura, antrum, pylorus, duodenal bulb, D2. " +
    "Caecum, ileocaecal valve, appendiceal orifice, terminal ileum, ascending, transverse, descending, sigmoid colon, rectum. " +
    "Ulcer, erosion, polyp, varices, oesophagitis, Barrett's, Forrest, Los Angeles grade, Paris, Boston score, biopsy, snare, clip, millimetre.";

  // Split into whole sentences; return { done: [..], rest: "..." }.
  function sentences(buf) {
    var out = [], re = /[^.!?।]+[.!?।]+/g, m, last = 0;
    while ((m = re.exec(buf))) { out.push(m[0].trim()); last = re.lastIndex; }
    return { done: out.filter(Boolean), rest: buf.slice(last).trim() };
  }

  function Session(opts) {
    opts = opts || {};
    this.language = opts.language || "en";
    this.model = opts.model || null;
    this.onUtterance = opts.onUtterance || function () {};
    this.onState = opts.onState || function () {};
    this.onError = opts.onError || function () {};
    this.clock = opts.clock || null;
    this.state = "idle"; this.engine = null; this.pending = ""; this.timer = null; this.cancel = null; this.gen = 0;
  }
  Session.prototype.set = function (s, extra) { this.state = s; try { this.onState(s, extra || {}); } catch (e) {} };
  Session.prototype.available = function () { return { whisper: whisperPresent(), flush: whisperPresent() && canFlush(), typed: true }; };
  Session.prototype.start = function (engine) {
    var self = this;
    this.stop();
    var avail = this.available();
    this.engine = engine || (avail.flush ? "whisper-flush" : (avail.whisper ? "whisper-loop" : "typed"));
    if (this.engine === "typed") { this.set("typed"); return this.engine; }
    var gen = ++this.gen;
    function emit(text, d) {
      if (gen !== self.gen) return;
      text = String(text || "").trim(); if (!text) return;
      var timing = timingOf(d);
      self.onUtterance({ text: text, lang: self.language, t0: timing.t0, t1: timing.t1, epoch: timing.epoch, timing: timing.kind, wall: Date.now(), engine: self.engine });
    }
    function begin() {
      if (gen !== self.gen || self.state === "paused") return;
      try {
        self.cancel = nat().transcribeWhisper({
          model: self.model || undefined,
          language: langCode(self.language) || "auto",
          initialPrompt: PROMPT,
          silenceEndpointMs: self.engine === "whisper-loop" ? 900 : 0,
          onStateChange: function (s) { if (gen === self.gen) self.set(s === "recording" ? "listening" : s); },
          onFlush: function (txt, d) {
            if (gen !== self.gen) return;
            var all = (self.pending ? self.pending + " " : "") + txt;
            var sp = sentences(all); self.pending = sp.rest;
            sp.done.forEach(function (s) { emit(s, d); });
          },
          onFinal: function (txt, d) {
            if (gen !== self.gen) return;
            var all = (self.pending ? self.pending + " " : "") + (txt || ""); self.pending = "";
            var sp = sentences(all); sp.done.forEach(function (s) { emit(s, d); }); if (sp.rest) emit(sp.rest, d);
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
    begin();
    return this.engine;
  };
  function timingOf(d) {
    d = d || {};
    var a = Number(d.speechStartMs), b = Number(d.speechEndMs);
    if (isFinite(a) && d.epoch != null) return { t0: a, t1: isFinite(b) ? b : null, epoch: d.epoch, kind: "measured" };
    return { t0: null, t1: null, epoch: null, kind: "none" };
  }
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
    try { nat().stopWhisper(); } catch (e) {}   // what was said before the pause is still transcribed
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
    if (this.engine && this.engine !== "typed") { try { nat().cancelWhisper(); } catch (e) {} }
    this.pending = "";
    this.set("stopped");
  };
  // Typed or pasted text. timing is { t0, epoch } when the caller knows when the words were spoken.
  Session.prototype.feed = function (text, timing) {
    timing = timing || {};
    var t = String(text || "").trim(); if (!t) return;
    var measured = timing.t0 != null && timing.epoch != null;
    this.onUtterance({ text: t, lang: timing.lang || this.language, t0: measured ? timing.t0 : null, t1: timing.t1 != null ? timing.t1 : null, epoch: measured ? timing.epoch : null, timing: measured ? "measured" : "none", wall: Date.now(), engine: "typed" });
  };

  G.ENDOREPORT_VOICE = { Session: Session, whisperPresent: whisperPresent, canFlush: canFlush, sentences: sentences, timingOf: timingOf, PROMPT: PROMPT, FLUSH_MS: FLUSH_MS };
})(typeof window !== "undefined" ? window : this);
