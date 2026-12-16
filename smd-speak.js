/* smd-speak.js: the app's one text-to-speech voice. window.SMD_SPEAK. ES5.
   Standard voice is Phonon 31M (owner 2026-11-17), the on-device neural voice the lessons use (prep-voice.js,
   window.PREP_VOICE). Outside PrepNucleus this file loads prep-voice.js itself. Speech never waits for the model:
   while Phonon is not ready (first use downloads it once in the background, about 64 MB, then it works offline)
   the native TextToSpeech plugin speaks, else the WebView's speechSynthesis. Code Blue keeps its own instant system
   voice on purpose (codeblue-audio.js): a resuscitation cue must never wait for a model.
   API: unlock() (call inside the tap that starts speech, iOS needs it for audio), say(text, { rate }) -> Promise
   resolved when spoken (rejected only when nothing can speak), stop(), speaking(), engine() "phonon"|"native"|"system"|"".
   say(text, { natural: true, onProgress }) reads the way PrepNucleus Voice mode does (prep-play.js speak/prepareVoice),
   for a long read such as a CliniX presentation script (owner 2026-12-16): it WAITS for Phonon (a voice saved before
   loads quietly; a first download reports onProgress(0..1), then onProgress(null) when done), text is shaped by the
   lessons' sayChunks and the system voice is the lessons' bestVoice when PrepNucleus is loaded, a sentence Phonon
   stalls on is tried once more and a second failure moves the rest of the read to the system voice (one voice per read). */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* Sentences of at most max characters (Phonon renders a sentence at a time; long ones stall). */
  function chunks(text, max) {
    max = max || 220;
    var t = String(text || "").replace(/\*\*|__/g, "").replace(/\s+/g, " ").trim(), out = [];
    if (!t) return out;
    (t.match(/[^.!?;:]+[.!?;:]*\s*/g) || [t]).forEach(function (s) {
      s = s.trim(); if (!s) return;
      while (s.length > max) { var cut = s.lastIndexOf(" ", max); if (cut < 40) cut = max; out.push(s.slice(0, cut).trim()); s = s.slice(cut).trim(); }
      if (s) out.push(s);
    });
    return out;
  }
  // Which voice reads a natural read, prep-play.js voiceChoice: Phonon when ready and fast enough, "wait" while it loads.
  function voiceChoice(v) {
    if (!v || !v.available) return "system";
    if (v.state === "error") return "system";
    if (v.state === "ready") return v.usable ? "phonon" : "system";
    return "wait";
  }
  // No sentence may hang a read: the spoken time plus rendering slack (prep-play.js sayWatchdogMs).
  function watchdogMs(text, rate) { var ms = 6000 + String(text || "").length * 150 / (rate > 0 ? rate : 1); return ms > 60000 ? 60000 : ms; }
  var PURE = { chunks: chunks, voiceChoice: voiceChoice, watchdogMs: watchdogMs };
  if (NODE) { module.exports = PURE; return; }

  var tok = 0, busy = false, used = "", bgStarted = false;
  function V() { try { return G.PREP_VOICE || null; } catch (e) { return null; } }
  function nativeTts() { try { var C = G.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.TextToSpeech || null; } catch (e) { return null; } }
  // Outside PrepNucleus PREP_VOICE is not loaded yet: load it once (prep-voice.js guards against a second copy).
  function ensureVoice() {
    if (V() || G.SMD_PREP_VOICE === false) return;
    try {
      if (G.document.querySelector('script[src*="prep-voice.js"]')) return;
      var s = G.document.createElement("script");
      s.src = "/prep-voice.js?v=" + ((G.PREP_LOADER && G.PREP_LOADER.V) || "speak1");
      G.document.head.appendChild(s);
    } catch (e) {}
  }
  // PREP_VOICE once prep-voice.js has run (it may still be loading on the first tap), or null after ms.
  function whenVoice(ms) {
    ensureVoice();
    if (V() || G.SMD_PREP_VOICE === false) return Promise.resolve(V());
    return new Promise(function (res) {
      var t0 = Date.now();
      (function poll() { if (V() || Date.now() - t0 >= ms) { res(V()); return; } setTimeout(poll, 80); })();
    });
  }
  // Phonon in the background: load a voice downloaded before, else download it once; this speech goes on meanwhile.
  function warm() {
    var v = V();
    if (!v || bgStarted || !v.available || !v.available()) return;
    bgStarted = true;
    try { (v.saved && v.saved() ? v.init() : v.download()).catch(function () {}); } catch (e) {}
  }
  function phononReady() { var v = V(); try { return !!(v && v.usable && v.usable()); } catch (e) { return false; } }

  function unlock() { ensureVoice(); var v = V(); try { if (v && v.unlock) v.unlock(); } catch (e) {} warm(); }
  function stop() {
    tok++; busy = false;
    try { var v = V(); if (v && v.stop) v.stop(); } catch (e) {}
    try { var T = nativeTts(); if (T && T.stop) T.stop().catch(function () {}); } catch (e) {}
    try { if (G.speechSynthesis) G.speechSynthesis.cancel(); } catch (e) {}
  }
  function sysSay(text, rate) {
    var T = nativeTts();
    if (T && T.speak) { used = "native"; return T.speak({ text: text, lang: "en-IN", rate: rate || 1, pitch: 1, volume: 1, category: "playback" }); }
    if (G.speechSynthesis && G.SpeechSynthesisUtterance) {
      used = "system";
      return new Promise(function (res) {
        var u = new G.SpeechSynthesisUtterance(text); u.lang = "en-IN"; u.rate = rate || 1;
        u.onend = res; u.onerror = function () { res(); };
        G.speechSynthesis.speak(u);
      });
    }
    return Promise.reject(new Error("no voice"));
  }
  function say(text, opts) {
    opts = opts || {};
    ensureVoice(); warm();
    stop();
    var my = tok, parts = chunks(text), rate = opts.rate || 1;
    if (!parts.length) return Promise.resolve();
    busy = true;
    var i = 0;
    function next() {
      if (my !== tok) return Promise.resolve();
      if (i >= parts.length) { busy = false; return Promise.resolve(); }
      var s = parts[i++], v = V();
      if (phononReady()) {
        used = "phonon";
        try { if (v.prefetch && parts[i]) v.prefetch(parts[i]); } catch (e) {}
        return v.say(s, rate).then(next, function () { return my === tok ? sysSay(s, rate).then(next) : null; });
      }
      return sysSay(s, rate).then(next);
    }
    return next().then(function () { if (my === tok) busy = false; }, function (e) { if (my === tok) busy = false; throw e; });
  }
  /* ---------- natural read: PrepNucleus Voice mode's reader ---------- */
  function lessonPure() { try { return (G.PREP_LESSONS && G.PREP_LESSONS._pure) || null; } catch (e) { return null; } }
  function sayChunksOf(text) { var P = lessonPure(); try { if (P && P.sayChunks) return P.sayChunks(text); } catch (e) {} return chunks(text); }
  var sysIx = null;
  function sysVoiceIx(T) {
    var P = lessonPure();
    if (!P || !P.bestVoice || !T.getSupportedVoices) return Promise.resolve(-1);
    if (sysIx !== null) return Promise.resolve(sysIx);
    return T.getSupportedVoices().then(function (r) { sysIx = P.bestVoice(r && r.voices); return sysIx; }, function () { return -1; });
  }
  function webVoicePick() { var P = lessonPure(); try { var vs = G.speechSynthesis.getVoices ? G.speechSynthesis.getVoices() : [], i = P && P.bestVoice ? P.bestVoice(vs) : -1; return i >= 0 ? vs[i] : null; } catch (e) { return null; } }
  // One sentence on the system voice (the lessons' bestVoice where PrepNucleus is loaded). Never rejects.
  function sysPart(text, rate, alive) {
    return new Promise(function (res) {
      var done = false, wd = setTimeout(fin, watchdogMs(text, rate) + 4000);
      function fin() { if (done) return; done = true; clearTimeout(wd); res(); }
      try {
        var T = nativeTts();
        if (T && T.speak) {
          used = "native";
          sysVoiceIx(T).then(function (vi) {
            if (!alive()) return fin();
            var o = { text: text, lang: "en-IN", rate: rate || 1, pitch: 1, volume: 1, category: "playback" };
            if (vi >= 0) o.voice = vi;
            return T.speak(o);
          }).then(fin, fin);
          return;
        }
        if (G.speechSynthesis && G.SpeechSynthesisUtterance) {
          used = "system";
          var u = new G.SpeechSynthesisUtterance(text), wv = webVoicePick();
          u.lang = "en-IN"; u.rate = rate || 1; if (wv) { u.voice = wv; u.lang = wv.lang || u.lang; }
          u.onend = fin; u.onerror = fin;
          G.speechSynthesis.speak(u);
          return;
        }
      } catch (e) {}
      setTimeout(fin, 30);
    });
  }
  function natural(text, opts) {
    stop();
    var my = tok, rate = opts.rate || 1, parts = sayChunksOf(text), prog = typeof opts.onProgress === "function" ? opts.onProgress : null;
    var alive = function () { return my === tok; };
    if (!parts.length) return Promise.resolve();
    if (!nativeTts() && !(G.speechSynthesis && G.SpeechSynthesisUtterance) && G.SMD_PREP_VOICE === false) return Promise.reject(new Error("no voice"));
    busy = true;
    var usePhonon = false;
    function prepare(v) {
      var snap = v ? { available: !!(v.available && v.available()), state: v.state ? v.state() : "", usable: !!(v.usable && v.usable()) } : null;
      var c = voiceChoice(snap);
      if (c !== "wait") return Promise.resolve(c === "phonon");
      // A first download shows its progress; a voice saved on the phone loads quietly (prep-play.js prepareVoice).
      var show = !!prog && !(v.saved && v.saved());
      if (show) { try { prog(v.progress ? v.progress() : 0); } catch (e) {} }
      return v.download(show ? function (p) { if (alive()) { try { prog(p); } catch (e) {} } } : null).then(function () {
        return !!(v.usable && v.usable());
      }, function () { return false; });
    }
    function readPart(i) {
      if (!alive()) return Promise.resolve();
      if (i >= parts.length) return Promise.resolve();
      var part = parts[i], v = V();
      var nextUp = function () { return new Promise(function (r) { setTimeout(r, i + 1 >= parts.length ? 0 : 120); }).then(function () { return readPart(i + 1); }); };
      if (!usePhonon || !v || !(v.usable && v.usable())) return sysPart(part, rate, alive).then(nextUp);
      used = "phonon";
      try { if (parts[i + 1] && v.prefetch) v.prefetch(parts[i + 1], rate); } catch (e) {}
      // One voice per read: a stalled sentence is tried once more on Phonon; a second failure moves the rest to the system voice.
      function attempt(n) {
        return new Promise(function (res) {
          var over = false, wd = setTimeout(function () { try { v.stop(); } catch (e) {} bad(); }, watchdogMs(part, rate));
          function ok() { if (over) return; over = true; clearTimeout(wd); res(true); }
          function bad() { if (over) return; over = true; clearTimeout(wd); res(false); }
          try { v.say(part, rate).then(ok, bad); } catch (e) { bad(); }
        }).then(function (fine) {
          if (fine || !alive()) return;
          if (n < 1) return attempt(n + 1);
          usePhonon = false;
          return sysPart(part, rate, alive);
        });
      }
      return attempt(0).then(nextUp);
    }
    return whenVoice(5000).then(function (v) {
      if (!alive()) return;
      return prepare(v).then(function (ok) {
        if (prog) { try { prog(null); } catch (e) {} }
        if (!alive()) return;
        usePhonon = !!ok;
        try { if (ok && v.unlock) v.unlock(); } catch (e) {}   // re-prime <audio> (the tap's own unlock() may have run before prep-voice.js had loaded)
        return readPart(0);
      });
    }).then(function () { if (my === tok) busy = false; }, function (e) { if (my === tok) busy = false; throw e; });
  }
  function sayAny(text, opts) { return opts && opts.natural ? natural(text, opts) : say(text, opts); }

  // load(): fetch prep-voice.js ahead of a tap (no model download), so that tap's unlock() reaches Phonon's <audio>.
  G.SMD_SPEAK = { load: ensureVoice, unlock: unlock, say: sayAny, stop: stop, speaking: function () { return busy; }, engine: function () { return used; }, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
