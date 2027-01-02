/* Narkē patient audio guide: the anaesthetist picks a language and a script at the bedside and the phone reads it
   to the patient or parent, one sentence at a time, with the sentence highlighted. ES5.
   Scripts: narke/guide/patient-audio.json (six languages, review "ai_drafted" shows the draft line).
   Voice: English goes through window.SMD_SPEAK, the app's one voice: the on-device Phonon model (English only), with
   the phone's voice speaking until the model is ready, so speech never waits. The other five languages use the phone's
   own text to speech: the native TextToSpeech plugin in the app (the Android WebView has no speechSynthesis), else
   window.speechSynthesis. No patient text leaves the phone; the only downloads are the JSON from the app bundle and,
   once, the Phonon model that SMD_SPEAK fetches for every English reader. Pause is a stop that keeps the sentence;
   play starts that sentence again.
   Flag (default off): localStorage smd_narke_patient_audio = "1", or ?narke_audio=1 for one load. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);
  var FLAG = "smd_narke_patient_audio";

  // Sentences of one paragraph: ends at . ! ? and the danda (। ॥); the closing mark stays with its sentence.
  function split(text) {
    var t = String(text || "").replace(/\s+/g, " ").trim();
    if (!t) return [];
    return (t.match(/[^.!?।॥]+(?:[.!?।॥]+|$)/g) || [t]).map(function (s) { return s.trim(); }).filter(function (s) { return !!s; });
  }
  // A voice whose lang matches the BCP 47 tag ("hi-IN"), else one for the same language ("bn-BD" for "bn-IN"), else null.
  function pickVoice(voices, tag) {
    function n(x) { return String(x || "").replace(/_/g, "-").toLowerCase(); }
    var want = n(tag), base = want.split("-")[0], i, list = voices || [];
    for (i = 0; i < list.length; i++) if (n(list[i].lang) === want) return list[i];
    for (i = 0; i < list.length; i++) if (n(list[i].lang).split("-")[0] === base) return list[i];
    return null;
  }
  function flagOn(store, search) {
    var q = (String(search || "").match(/[?&]narke_audio=([^&]+)/) || [])[1];
    if (q != null) return q === "1" || q === "on" || q === "true";
    try { return !!store && store.getItem(FLAG) === "1"; } catch (e) { return false; }
  }
  var PURE = { split: split, pickVoice: pickVoice, flagOn: flagOn, FLAG: FLAG };
  if (NODE) { module.exports = PURE; return; }
  G.NARKE_AUDIO = PURE;

  /* ================= browser ================= */
  var host = G.NARKE;
  if (!host || !host.registerSim || !host._internal || !G.document) return;
  var I = host._internal, st = host._st, A = I.ACTIONS, esc = I.esc;
  function on() { var ls = null; try { ls = G.localStorage; } catch (e) {} return flagOn(ls, G.location && G.location.search); }
  if (!on()) return;

  function T(en, hi) { return { en: en, hi: hi }; }
  var STR = {
    title: T("Patient audio guide", "मरीज़ के लिए ऑडियो गाइड"), sub: T("Read aloud at the bedside", "बेडसाइड पर पढ़कर सुनाएँ"),
    line: T("Consent and fasting scripts in 6 languages", "6 भाषाओं में सहमति और उपवास की बातें"),
    back: T("Back to Test", "टेस्ट पर वापस"),
    draft: T("Draft text, awaiting clinical and language review", "ड्राफ़्ट टेक्स्ट, क्लिनिकल और भाषा समीक्षा बाकी"),
    lede: T("Choose the language and the script, then press Play and hold the phone towards the patient. The words stay on screen, so you can also read them out.",
      "भाषा और विषय चुनें, फिर Play दबाएँ और फ़ोन मरीज़ की ओर रखें। शब्द स्क्रीन पर रहते हैं, ताकि आप उन्हें पढ़कर भी सुना सकें।"),
    lang: T("Language", "भाषा"), script: T("Script", "विषय"),
    checking: T("Checking this phone's voice…", "फ़ोन की आवाज़ जाँची जा रही है…"),
    noVoice: T("This phone has no {x} voice, so only the text is shown. To add one on iPhone: Settings, Accessibility, Spoken Content, Voices. On Android: Settings, search for Text to speech, then install the {x} voice data.",
      "इस फ़ोन में {x} की आवाज़ नहीं है, इसलिए सिर्फ़ टेक्स्ट दिख रहा है। iPhone पर जोड़ने के लिए: Settings, Accessibility, Spoken Content, Voices। Android पर: Settings में Text to speech खोजें, फिर {x} की voice data इंस्टॉल करें।"),
    noEngine: T("This phone cannot read aloud here. Read the text to the patient.", "यह फ़ोन यहाँ पढ़कर नहीं सुना सकता। टेक्स्ट मरीज़ को पढ़कर सुनाएँ।"),
    count: T("Sentence {i} of {n}", "वाक्य {i} / {n}"),
    play: T("Play", "चलाएँ"), pause: T("Pause", "रोकें"), prev: T("Previous sentence", "पिछला वाक्य"), next: T("Next sentence", "अगला वाक्य"),
    again: T("Repeat this sentence", "यह वाक्य फिर सुनाएँ"), controls: T("Playback", "प्लेबैक"), speed: T("Speed", "गति"),
    slow: T("0.75x, slower", "0.75x, धीमा"), normal: T("1x, normal", "1x, सामान्य"),
    loading: T("Loading the scripts…", "विषय लोड हो रहे हैं…"),
    loadErr: T("The scripts did not load. Close Anaesthetica and open it again.", "विषय लोड नहीं हुए। एनेस्थेटिका बंद करके फिर खोलें।"),
    retry: T("Try again", "फिर कोशिश करें"),
    sources: T("References", "संदर्भ")
  };
  function tx(o) { return esc(I.t(o)); }
  function sx(o, v) { return tx(o).replace(/\{(\w+)\}/g, function (m, k) { return v && v[k] != null ? esc(v[k]) : m; }); }

  var PK = "smd_narke_audio_prefs";
  var S = { data: null, err: false, lang: "en", script: "consent-adult", rate: 1, i: 0, playing: false, ended: false, tok: 0, voice: null, flat: [] };
  (function () { try { var p = JSON.parse(I.ls().getItem(PK)) || {}; if (p.lang) S.lang = p.lang; if (p.script) S.script = p.script; if (p.rate === 0.75) S.rate = 0.75; } catch (e) {} })();
  function savePrefs() { try { I.ls().setItem(PK, JSON.stringify({ lang: S.lang, script: S.script, rate: S.rate })); } catch (e) {} }

  function langOf(id) { var L = (S.data && S.data.languages) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return L[0]; }
  function scriptOf(id) { var L = (S.data && S.data.scripts) || []; for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return L[0]; }
  function paras() { var sc = scriptOf(S.script); return (sc && sc.text && sc.text[S.lang]) || []; }

  /* ---------- speech ---------- */
  function nativeTts() { try { var C = G.Capacitor; return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.TextToSpeech || null; } catch (e) { return null; } }
  function webTts() { return G.speechSynthesis && G.SpeechSynthesisUtterance ? G.speechSynthesis : null; }
  function webVoices() { try { return webTts().getVoices() || []; } catch (e) { return []; } }
  // true: a voice for the tag; false: none; "none": nothing can speak on this phone.
  function checkVoice(tag) {
    var N = nativeTts(), W = webTts();
    if (N && N.isLanguageSupported) return N.isLanguageSupported({ lang: tag }).then(function (r) { return !!(r && r.supported); }, function () { return false; });
    if (!W) return Promise.resolve("none");
    if (webVoices().length) return Promise.resolve(!!pickVoice(webVoices(), tag));
    // Chrome fills the voice list after a moment.
    return new Promise(function (res) {
      var done = false;
      function fin() { if (done) return; done = true; try { W.removeEventListener("voiceschanged", fin); } catch (e) {} res(!!pickVoice(webVoices(), tag)); }
      try { W.addEventListener("voiceschanged", fin); } catch (e) {}
      setTimeout(fin, 1500);
    });
  }
  // One sentence; resolves when it has been spoken. A watchdog ends a sentence whose end event never comes.
  function sayOne(text, tag, rate) {
    var N = nativeTts();
    if (N && N.speak) return N.speak({ text: text, lang: tag, rate: rate, pitch: 1, volume: 1, category: "playback" });
    var W = webTts();
    if (!W) return Promise.reject(new Error("no voice"));
    return new Promise(function (res, rej) {
      var u = new G.SpeechSynthesisUtterance(text), v = pickVoice(webVoices(), tag), over = false;
      var wd = setTimeout(fin, 6000 + text.length * 150 / rate);
      function fin() { if (over) return; over = true; clearTimeout(wd); res(); }
      u.lang = v && v.lang ? v.lang : tag; if (v) u.voice = v; u.rate = rate;
      u.onend = fin;
      u.onerror = function (e) { if (over) return; over = true; clearTimeout(wd); if (e && (e.error === "interrupted" || e.error === "canceled")) res(); else rej(e); };
      W.speak(u);
    });
  }
  // English uses the app's shared voice (Phonon on device); Phonon has no Indian languages, so they keep the phone voice.
  function shared() { return S.lang === "en" && G.SMD_SPEAK && G.SMD_SPEAK.say ? G.SMD_SPEAK : null; }
  function hush() {
    S.tok++; S.playing = false;
    try { if (G.SMD_SPEAK && G.SMD_SPEAK.stop) G.SMD_SPEAK.stop(); } catch (e) {}
    try { var N = nativeTts(); if (N && N.stop) N.stop().catch(function () {}); } catch (e) {}
    try { var W = webTts(); if (W) W.cancel(); } catch (e) {}
  }
  function play(i) {
    hush();
    if (S.voice === false || S.voice === "none" || !S.flat.length) { sync(); return; }
    S.i = Math.max(0, Math.min(S.flat.length - 1, i)); S.playing = true; S.ended = false;
    var my = S.tok, tag = langOf(S.lang).tts, SP = shared();
    if (SP) try { SP.unlock(); } catch (e) {}   // inside the tap: iOS needs it for Phonon's audio element
    // The first sentence starts inside the tap (iOS speechSynthesis needs that); the rest follow after a short gap.
    (function step() {
      if (my !== S.tok) return;
      sync();
      (SP ? SP.say(S.flat[S.i], { rate: S.rate }) : sayOne(S.flat[S.i], tag, S.rate)).then(function () {
        if (my !== S.tok) return;
        if (S.i < S.flat.length - 1) { S.i++; setTimeout(step, 350); } else { S.playing = false; S.ended = true; sync(); }
      }, function () {
        if (my !== S.tok) return;
        S.playing = false; S.voice = false; render();
      });
    })();
  }

  /* ---------- screen ---------- */
  function rm() { return G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  function icon(n, flip) { var s = I.ico(n); return s ? '<span class="nka-i' + (flip ? " sp-flip" : "") + '" aria-hidden="true">' + s + "</span>" : ""; }
  function voiceNote() {
    if (S.voice === "none") return esc(I.t(STR.noEngine));
    if (S.voice === false) { var L = langOf(S.lang); return sx(STR.noVoice, { x: I.lang() === "hi" ? L.hi : L.en }); }
    if (S.voice === null) return tx(STR.checking);
    return "";
  }
  function playLabel() { return I.t(S.playing ? STR.pause : STR.play); }
  function render(focusSel) {
    st.view = "nka"; st.again = function (f) { render(typeof f === "string" ? f : null); };
    st.onLeave = hush;
    var top = I.top(I.t(STR.back), tx(STR.title), tx(STR.sub), I.langBtn());
    if (!S.data) {
      I.paint(top + '<div class="sp-scroll sp-pad"><div class="sp-col">' + (S.err
        ? '<div class="sp-err" role="alert"><p>' + tx(STR.loadErr) + '</p><button type="button" class="sp-btn sec" data-act="nka-retry">' + tx(STR.retry) + "</button></div>"
        : '<p class="sp-small" role="status">' + tx(STR.loading) + "</p>") + "</div></div>");
      return;
    }
    var d = S.data, L = langOf(S.lang), sc = scriptOf(S.script), k = 0;
    S.lang = L.id; S.script = sc.id;
    var body = paras().map(function (p) {
      return "<p>" + split(p).map(function (s) { return '<span class="nka-s" data-i="' + (k++) + '">' + esc(s) + "</span>"; }).join(" ") + "</p>";
    }).join("");
    S.flat = []; paras().forEach(function (p) { S.flat = S.flat.concat(split(p)); });
    if (S.i >= S.flat.length) S.i = 0;
    var langs = d.languages.map(function (x) {
      return '<button type="button" class="nka-opt" data-act="nka-lang" data-l="' + esc(x.id) + '" aria-pressed="' + (x.id === L.id) + '" lang="' + esc(x.id) + '">' + esc(x.name) + "</button>";
    }).join("");
    var scripts = d.scripts.map(function (x) {
      return '<button type="button" class="nka-opt nka-sc" data-act="nka-script" data-s="' + esc(x.id) + '" aria-pressed="' + (x.id === sc.id) + '"><b>' + tx(x.title) + "</b><small>" + tx(x["for"]) + "</small></button>";
    }).join("");
    var note = voiceNote();
    var html = top + '<div class="sp-scroll sp-pad nka-view"><div class="sp-col">' +
      (d.review === "ai_drafted" ? '<p class="nka-draft" role="note">' + tx(STR.draft) + "</p>" : "") +
      '<p class="nka-lede">' + tx(STR.lede) + "</p>" +
      '<h2 class="sp-h3" id="nkaLangH">' + tx(STR.lang) + '</h2><div class="nka-seg" role="group" aria-labelledby="nkaLangH">' + langs + "</div>" +
      '<h2 class="sp-h3" id="nkaScrH">' + tx(STR.script) + '</h2><div class="nka-list" role="group" aria-labelledby="nkaScrH">' + scripts + "</div>" +
      '<p class="nka-voice' + (S.voice === false || S.voice === "none" ? " bad" : "") + '" role="status">' + note + "</p>" +
      '<section class="nka-now" aria-live="polite" aria-atomic="true"><span class="nka-count"></span><p class="nka-cur" lang="' + esc(L.id) + '"></p></section>' +
      '<div class="nka-text" lang="' + esc(L.id) + '"><h2 class="nka-h">' + esc((sc.title && sc.title[L.id]) || I.t(sc.title)) + "</h2>" + body + "</div>" +
      '<details class="nka-src"><summary>' + tx(STR.sources) + "</summary><ul>" + (d.sources || []).map(function (s) { return "<li>" + esc(s.label) + "</li>"; }).join("") + "</ul></details>" +
      "</div></div>" +
      '<div class="sp-foot nka-foot"><div class="nka-ctl" role="group" aria-label="' + tx(STR.controls) + '">' +
      '<button type="button" class="nka-ib" data-act="nka-prev" aria-label="' + tx(STR.prev) + '">' + (icon("chev", true) || "‹") + "</button>" +
      '<button type="button" class="sp-btn pri nka-play" data-act="nka-play" aria-label="' + esc(playLabel()) + '">' + icon(S.playing ? "pause" : "play") + '<span class="nka-pl">' + esc(playLabel()) + "</span></button>" +
      '<button type="button" class="nka-ib" data-act="nka-next" aria-label="' + tx(STR.next) + '">' + (icon("chev") || "›") + "</button>" +
      '<button type="button" class="nka-ib" data-act="nka-again" aria-label="' + tx(STR.again) + '">' + (icon("replay") || "↺") + "</button></div>" +
      '<div class="nka-speed" role="group" aria-label="' + tx(STR.speed) + '">' +
      '<button type="button" class="nka-opt" data-act="nka-rate" data-r="0.75" aria-pressed="' + (S.rate === 0.75) + '" aria-label="' + tx(STR.slow) + '">0.75x</button>' +
      '<button type="button" class="nka-opt" data-act="nka-rate" data-r="1" aria-pressed="' + (S.rate === 1) + '" aria-label="' + tx(STR.normal) + '">1x</button></div></div>';
    I.paint(html, focusSel || null);
    sync(true);
    if (S.voice === null) {
      var lang = S.lang;
      (shared() ? Promise.resolve(true) : checkVoice(L.tts)).then(function (ok) {
        if (lang !== S.lang || st.view !== "nka") return;
        S.voice = ok;
        var el = I.root().querySelector(".nka-voice");
        if (el) { el.innerHTML = voiceNote(); el.classList.toggle("bad", ok !== true); }
        sync(true);
      });
    }
  }
  // Highlight, live line, counter and buttons, without repainting the screen (focus stays where it is).
  function sync(quiet) {
    var R = I.root(); if (!R || st.view !== "nka") return;
    var n = S.flat.length, cur = null;
    Array.prototype.forEach.call(R.querySelectorAll(".nka-s"), function (el) {
      var hit = +el.getAttribute("data-i") === S.i;
      el.classList.toggle("on", hit);
      if (hit) { el.setAttribute("aria-current", "true"); cur = el; } else el.removeAttribute("aria-current");
    });
    var c = R.querySelector(".nka-count"), p = R.querySelector(".nka-cur");
    if (c) c.textContent = I.t(STR.count).replace("{i}", I.fmt(S.i + 1)).replace("{n}", I.fmt(n));
    if (p) p.textContent = S.flat[S.i] || "";
    var pb = R.querySelector(".nka-play");
    if (pb) { pb.setAttribute("aria-label", playLabel()); pb.innerHTML = icon(S.playing ? "pause" : "play") + '<span class="nka-pl">' + esc(playLabel()) + "</span>"; }
    var pv = R.querySelector("[data-act=nka-prev]"), nx = R.querySelector("[data-act=nka-next]");
    var mute = S.voice === false || S.voice === "none", ag = R.querySelector("[data-act=nka-again]");
    if (pb) pb.disabled = mute;
    if (ag) ag.disabled = mute;
    if (pv) pv.disabled = S.i <= 0;
    if (nx) nx.disabled = S.i >= n - 1;
    if (cur && !quiet) try { cur.scrollIntoView({ block: "nearest", behavior: rm() ? "auto" : "smooth" }); } catch (e) {}
  }

  function load() {
    S.err = false;
    I.getJSON("guide/patient-audio.json").then(function (d) { S.data = d; if (st.view === "nka") render(); }, function () { S.err = true; if (st.view === "nka") render(); });
  }
  function warm() { var SP = shared(); if (SP && SP.load) try { SP.load(); } catch (e) {} }
  function open() { I.leave(); S.i = 0; S.ended = false; S.voice = null; warm(); render(); if (!S.data) load(); }

  A["nka-retry"] = function () { load(); render(); };
  A["nka-lang"] = function (b) { var l = b.getAttribute("data-l"); if (l === S.lang) return; hush(); S.lang = l; S.i = 0; S.voice = null; savePrefs(); warm(); render('[data-act=nka-lang][data-l="' + l + '"]'); };
  A["nka-script"] = function (b) { var s = b.getAttribute("data-s"); if (s === S.script) return; hush(); S.script = s; S.i = 0; savePrefs(); render('[data-act=nka-script][data-s="' + s + '"]'); };
  A["nka-play"] = function () { if (S.playing) { hush(); sync(true); } else play(S.ended ? 0 : S.i); };
  A["nka-prev"] = function () { if (S.i <= 0) return; if (S.playing) play(S.i - 1); else { S.i--; S.ended = false; sync(); } };
  A["nka-next"] = function () { if (S.i >= S.flat.length - 1) return; if (S.playing) play(S.i + 1); else { S.i++; S.ended = false; sync(); } };
  A["nka-again"] = function () { play(S.i); };
  A["nka-rate"] = function (b) {
    S.rate = +b.getAttribute("data-r") === 0.75 ? 0.75 : 1; savePrefs();
    Array.prototype.forEach.call(I.root().querySelectorAll("[data-act=nka-rate]"), function (x) { x.setAttribute("aria-pressed", String(+x.getAttribute("data-r") === S.rate)); });
    if (S.playing) play(S.i);
  };

  host.registerSim({ id: "patient-audio", title: STR.title, sub: STR.sub, icon: "mic", level: "mbbs",
    line: function () { return tx(STR.line); }, open: open });
  host._patientAudio = { open: open, S: S, STR: STR };
})(typeof window !== "undefined" ? window : this);
