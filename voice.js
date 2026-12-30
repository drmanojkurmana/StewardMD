/* StewardMD — MaiK Scribe: voice intake → AI extract → review → autofill.
 * ===========================================================================
 * window.SMD_VOICE — a reusable capability shared by the ICU dashboard, MaiK, and the
 * Clinical Reasoning workspace. Speak → transcript → in-app AI extracts structured data
 * → clinician REVIEWS → fields/findings autofill. Nothing is auto-applied.
 *
 *   SMD_VOICE.listen({onPartial,onFinal,onError,onState}) → { engine, mode, stop }
 *   SMD_VOICE.stop()
 *   SMD_VOICE.openDialog({ target:"reasoning"|"icu", kind?, onApply? })
 *
 * Capture engine order: native device STT (SMD_NATIVE.transcribe, audio stays on device)
 * → Web Speech API (Android WebView/Chrome) → AI STT (MediaRecorder → /api/ai/transcribe).
 * Extraction: SMD_AI.extract → /api/ai/extract (never invents values or finding keys).
 * Review: reasoning → removable finding chips + DX.addFindings; ICU → ICU.reviewVoice →
 * ingestFromWard (conflict-safe, tagged source:"Voice").
 * ======================================================================== */
(function () {
  "use strict";

  // Shared inline-SVG icon accessor (window.ICONS catalog); text-safe fallback for load-order safety.
  function vcIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }

  function isIOS() { return /iP(hone|ad|od)/i.test(navigator.userAgent || "") || (/Macintosh/.test(navigator.userAgent || "") && (navigator.maxTouchPoints || 0) > 1); }   // iPadOS sends a Mac user agent
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function blobToDataURL(b) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(b); }); }

  // Clinical Dictation (on-device Whisper) is ON by default on native builds (web is inert: gated by
  // the native-plugin check below). Since 2026-12-16 the MaiK Scribe sheet picks it by itself (no
  // Fast/Clinical buttons) and downloads the device's model in the background; models are removed in
  // Settings > Voice models. Users can still opt out by setting smd_whisper_clinical_dictation="0".
  function whisperFlagOn() { try { var v = localStorage.getItem("smd_whisper_clinical_dictation"); return v !== "0" && v !== "false"; } catch (e) { return true; } }
  // Available only when the REAL native Whisper plugin is registered AND the flag is enabled.
  // NOTE: gate on Capacitor.Plugins.Whisper — NOT on SMD_NATIVE.transcribeWhisper, which is a JS
  // wrapper that exists on every native build (so it wrongly showed Clinical on Android, where the
  // whisper.cpp plugin isn't built → every Clinical tap failed with "clinical-unavailable"). This
  // hides the Clinical selector on any platform that lacks the plugin (web only, as of 2026-08-23 -
  // both iOS and Android register WhisperPlugin natively now).
  function whisperPluginPresent() {
    try { var P = window.Capacitor && window.Capacitor.Plugins; return !!(P && P.Whisper && typeof P.Whisper.startTranscribe === "function"); } catch (e) { return false; }
  }
  function whisperAvailable() { return whisperPluginPresent() && whisperFlagOn(); }

  // Default recognition language for Clinical Dictation. Whisper has no region locales, so English
  // is "en"; the INDIAN-ENGLISH flavour + medical accuracy come from the initial_prompt below and
  // the multilingual model. We force "en" rather than the device locale, so a phone set to Hindi /
  // a regional language does NOT make Whisper decode the wrong language for English dictation.
  var WHISPER_LANG = "en";
  // Clinical model key (must exist in native-bridge WHISPER_MODELS). PLATFORM-SPECIFIC:
  //  • iOS keeps small.en (~181 MB) — best accuracy; the Metal GPU transcribes it in ~1-2 s.
  //  • Android uses base (~57 MB) — the CPU-only build runs small.en at ~7 s/clip, which is too
  //    slow; base is ~2-3x faster (~2.5-3.5 s) and still accurate for English clinical dictation
  //    (helped by the medical initial_prompt below). Forced "en" keeps the multilingual base English.
  function isAndroidNative() {
    try { var C = window.Capacitor; return !!(C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform) === "android"); } catch (e) { return false; }
  }
  // Steward Voice tiers — smd_voice_tiers gates the multilingual upgrade. OFF (default) keeps the
  // original hosted small.en/base models byte-for-byte; flip ON only AFTER host-whisper-models.sh
  // publishes the tier files (small-q8_0 / large-v3-turbo-q5_0 / telugu-small-q8_0) + a native rebuild.
  //   BASE     : Whisper Small INT8 (multilingual) for every language
  //   PRO      : Small INT8 (en/hi/auto) + verified Telugu Small INT8 (te)
  //   ULTIMATE : Large-v3-Turbo Q5 (en/hi/auto) + verified Telugu Small INT8 (te)
  function tiersFlagOn() { try { return localStorage.getItem("smd_voice_tiers") !== "0"; } catch (e) { return true; } }
  /* AUTOMATIC MODEL BY DEVICE (owner 2026-12-16: "Audio Model as per device: small processor and ram use
   * base, where as good one gets better models automatically"). Nobody picks a tier any more:
   *   - iPhone / iPad with 7 GB of memory or more (iPhone 15 Pro and later, M-series iPads): "ultimate",
   *     which routes English / Hindi to the large-v3-turbo weights (Metal makes them fast there).
   *   - every other device, Android included (its CPU build already sends "ultimate" to small), and any
   *     device whose memory could not be read: "base". Unknown memory never upgrades.
   * Memory comes from the native Llama / Mlx plugin's available().totalMemory (ProcessInfo.physicalMemory),
   * read once at load and cached, so the synchronous pickModel() is right from the next launch on.
   * A manual choice still exists, quietly, in Settings > Voice models (smd_voice_tier_mode = "manual").
   * "pro" carried the same models as "base", so a stored "pro" now reads as "base". */
  var TIER_MODE_KEY = "smd_voice_tier_mode", TIER_AUTO_CACHE = "smd_voice_tier_auto";
  var ULTIMATE_MIN_BYTES = 7e9;   // 8 GB devices report about 7.5 to 8.6e9; 6 GB ones about 5.6 to 6.4e9
  function tierManual() { try { return localStorage.getItem(TIER_MODE_KEY) === "manual"; } catch (e) { return false; } }
  // Pure: what a device should run. dev = { platform: "ios"|"android"|"web", totalMemory: bytes|0 }.
  function tierForDevice(dev) {
    dev = dev || {};
    if (dev.platform !== "ios") return "base";
    var t = Number(dev.totalMemory) || 0;
    return t >= ULTIMATE_MIN_BYTES ? "ultimate" : "base";
  }
  var _autoTier = null;
  function autoTier() {
    if (_autoTier) return _autoTier;
    try { var c = localStorage.getItem(TIER_AUTO_CACHE); if (c === "ultimate" || c === "base") return c; } catch (e) {}
    return "base";
  }
  function capPlatform() { try { var C = window.Capacitor; return C ? (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform) || "web" : "web"; } catch (e) { return "web"; } }
  function refreshDeviceTier() {
    var P = null; try { P = window.Capacitor && window.Capacitor.Plugins; } catch (e) {}
    var src = P && ((P.Llama && P.Llama.available) ? P.Llama : (P.Mlx && P.Mlx.available) ? P.Mlx : null);
    var plat = capPlatform();
    var p = src ? Promise.resolve().then(function () { return src.available(); }).then(function (a) { return Number(a && a.totalMemory) || 0; }, function () { return 0; }) : Promise.resolve(0);
    return p.then(function (mem) {
      _autoTier = tierForDevice({ platform: plat, totalMemory: mem });
      try { if (plat !== "web") localStorage.setItem(TIER_AUTO_CACHE, _autoTier); } catch (e) {}
      return { tier: _autoTier, platform: plat, totalMemory: mem };
    });
  }
  function voiceTier() {
    if (tierManual()) { try { return localStorage.getItem("smd_voice_tier") === "ultimate" ? "ultimate" : "base"; } catch (e) { return "base"; } }
    return autoTier();
  }
  // Hindi with English medical words, on every tier. smd_voice_hi_model = "0" goes back to the multilingual model.
  var HI_MODEL = "hindi-small-q8_0";
  function hiModelOn() { try { return localStorage.getItem("smd_voice_hi_model") !== "0"; } catch (e) { return true; } }
  // Kannada and Tamil. OFF until their files are published: smd_voice_kn_ta = "1" turns both on.
  var SOUTH = { kn: "kannada-small-q8_0", ta: "tamil-small-q8_0" };
  function southOn() { try { return localStorage.getItem("smd_voice_kn_ta") === "1"; } catch (e) { return false; } }
  // The multilingual weights — the only model safe to decode with language "auto" (the single-language
  // specialists misdetect and emit invalid UTF-8). Used by the Auto first-chunk language probe.
  var PROBE_MODEL = "small-q8_0";
  // English only: the models trained on Indian medical speech. Auto and the language probe keep the
  // multilingual files. smd_voice_en_med = "0" goes back to the previous English models.
  var EN_MED = "small-med2-q8_0", EN_MED_BIG = "large-v3-turbo-med2-q5_0";
  function enMedOn() { try { return localStorage.getItem("smd_voice_en_med") !== "0"; } catch (e) { return true; } }
  // One model for every language, always decoded with "en" (it was trained that way; the tag does not pick the language it writes).
  // It takes Auto, Hindi, Telugu, Tamil and Kannada. English picked by hand keeps its own model, which is better at English.
  // Used only once its file is on the phone; until then every language keeps its old route. smd_voice_one = "0" turns it off.
  var ONE_MODEL = "one-small-q8_0", _oneReady = false;
  var MINI_KEY = "mai-voice-mini", MINI_USE_KEY = "smd_mai_voice_mini_use", _miniReady = false;
  function miniApi() { return window.SMD_MAI_VOICE_MINI || null; }
  function miniUseOn() { try { return localStorage.getItem(MINI_USE_KEY) === "1"; } catch (e) { return false; } }
  function setMiniUse(on) { try { localStorage.setItem(MINI_USE_KEY, on ? "1" : "0"); } catch (e) {} }
  // Mai-Voice V2 Live: the bigger live model, on the phone's graphics chip. Same switch as Mini ("1" Mini, "v2" this one), so only one can be on.
  var V2_KEY = "mai-voice-v2-live", _v2Ready = false;
  // Only on 8 GB iPhones (the "ultimate" class): the page reaches about 1.5 GB while it listens, and iOS closed it at 2 GB on an iPhone 15 Pro. Smaller phones keep Mini.
  function v2Api() { var V = window.SMD_MAI_VOICE_V2_LIVE; return V && V.supported && autoTier() === "ultimate" ? V : null; }
  function v2UseOn() { try { return localStorage.getItem(MINI_USE_KEY) === "v2"; } catch (e) { return false; } }
  function setV2Use(on) { try { localStorage.setItem(MINI_USE_KEY, on ? "v2" : "0"); } catch (e) {} }
  function checkV2() {
    var V = window.SMD_MAI_VOICE_V2_LIVE;
    if (!V) return Promise.resolve(_v2Ready = false);
    // iOS closed the app for memory while this model was busy: go back to the usual model instead of doing it again.
    if (V.diedLastTime) { V.diedLastTime = false; if (v2UseOn()) { setV2Use(false); try { if (localStorage.getItem("smd_maik_scribe_engine") === V2_KEY) localStorage.removeItem("smd_maik_scribe_engine"); } catch (e) {} (window.toast || function () {})("Mai-Voice V2 Live used too much memory last time, so it is off. You can turn it on again in Settings."); } }
    return V.ready.then(function (ok) { return ok ? V.isInstalled() : false; }).then(function (ok) { return (_v2Ready = !!ok); }, function () { return (_v2Ready = false); });
  }
  function v2Active() { return !!(v2Api() && v2UseOn() && _v2Ready); }
  // The live model picked for dictation, Mini or V2, or null.
  function livePick() { return v2UseOn() && v2Api() ? LIVE.v2 : miniUseOn() && miniApi() ? LIVE.mini : null; }
  var LIVE = {
    mini: { id: "mini", key: MINI_KEY, name: "Mai-Voice Mini", mb: 134, tag: "EN · HI · TE · TA · KN · live streaming", api: miniApi, check: checkMini, using: miniUseOn, use: setMiniUse, ready: function (v) { if (v !== undefined) _miniReady = v; return _miniReady; } },
    v2: { id: "v2", key: V2_KEY, name: "Mai-Voice V2 Live", mb: 260, tag: "EN · HI · TE · TA · KN · live streaming, more accurate", api: v2Api, check: checkV2, using: v2UseOn, use: setV2Use, ready: function (v) { if (v !== undefined) _v2Ready = v; return _v2Ready; } }
  };
  function checkMini() {
    var M = miniApi();
    if (!(M && M.isInstalled)) return Promise.resolve(_miniReady = false);
    return M.isInstalled().then(function (ok) { return (_miniReady = !!ok); }, function () { return (_miniReady = false); });
  }
  function miniActive() { return !!(miniApi() && miniUseOn() && _miniReady); }
  function oneModelOn() { try { return localStorage.getItem("smd_voice_one") !== "0"; } catch (e) { return true; } }
  function checkOne() {
    var N = window.SMD_NATIVE;
    if (!(oneModelOn() && N && N.whisperModelInstalled)) return Promise.resolve(_oneReady);
    return N.whisperModelInstalled(ONE_MODEL).then(function (r) { return (_oneReady = !!(r && r.installed)); }, function () { return _oneReady; });
  }
  // The model this phone should have for a language, on the phone yet or not.
  function wantModel(lang) { return oneModelOn() && lang !== "en" ? ONE_MODEL : whisperModel(lang); }
  function whisperModel(lang) {
    if (_oneReady && oneModelOn() && lang !== "en") return ONE_MODEL;
    // Hindi specialist (flag-gated, every tier): mirrors the Telugu route. Placed FIRST so it wins
    // over both the tiers-off and tiers-on en/hi branches below.
    if (lang === "hi" && hiModelOn()) return HI_MODEL;
    if (SOUTH.hasOwnProperty(lang) && southOn()) return SOUTH[lang];
    if (!tiersFlagOn()) {
      // Telugu / Auto → the Telugu SPECIALIST even without the tiers flag. MEASURED: the multilingual
      // small hallucinates repeated-syllable garbage on Telugu, while the specialist transcribes Telugu
      // correctly AND still decodes English — so a Telugu (or auto/unknown) opening is captured cleanly
      // instead of producing garbage that then corrupts the EMR extract. (Was: te/auto → small-q8_0,
      // which broke Telugu whenever smd_voice_tiers was off — e.g. after an app-data reset.) Falls back
      // to small-q8_0 natively if the specialist isn't installed. en/hi → English/multilingual small.
      if (lang === "te" || !lang || lang === "auto") return "telugu-small-q8_0";
      if (lang !== "en") return "small-q8_0";                    // other non-English → multilingual small
      return isAndroidNative() ? "small-q8_0" : "small.en-q5_1"; // en: Android multilingual small, iOS English small
    }
    var tier = voiceTier();
    // Telugu ALWAYS routes to the Telugu specialist (every tier) — never the en/hi Whisper. This is the
    // "route through BOTH models" the clinic wants: Telugu speech to the Telugu model, en/hi to Whisper.
    if (lang === "te") return "telugu-small-q8_0";
    // Unknown language (Auto, before the first chunk is detected): open on the Telugu specialist on EVERY
    // tier. MEASURED (real Telugu consult audio): the multilingual small hallucinates repeated-syllable
    // garbage on Telugu, while the specialist transcribes it near-perfectly.
    // CORRECTION (measured on the shipped q8_0 weights): the specialist does NOT safely "auto-detect"
    // — decoding it with language "auto" produces invalid UTF-8 (the U+FFFD wall seen on device).
    // listen() below pins the decode language to "te" whenever this model is chosen.
    if (!lang || lang === "auto") return "telugu-small-q8_0";
    if (lang === "en" && enMedOn()) return tier === "ultimate" && !isAndroidNative() ? EN_MED_BIG : EN_MED;
    // English / Hindi:
    // large-v3-turbo (~547MB) is Metal-fast on iOS but too slow on the Android CPU-only build, so
    // Android's Ultimate tier decodes en/hi on small-q8_0 too (still multilingual, ~252MB).
    if (tier === "ultimate" && !isAndroidNative()) return "large-v3-turbo-q5_0";
    return "small-q8_0";     // base + pro (+ Android ultimate): multilingual Whisper Small INT8
  }
  // Which model keys each tier needs (for the Settings download dashboard). The Hindi specialist is
  // listed on every tier alongside the Telugu one, but tierModels() drops it while smd_voice_hi_model
  // is off — otherwise the dashboard would offer a download for a file that is not hosted yet.
  var TIER_MODELS = {
    base: [EN_MED, "small-q8_0", "telugu-small-q8_0", HI_MODEL],   // BASE now carries the Telugu specialist too, so Telugu routes to it (dual-model)
    pro: [EN_MED, "small-q8_0", "telugu-small-q8_0", HI_MODEL],
    ultimate: [EN_MED_BIG, "large-v3-turbo-q5_0", "telugu-small-q8_0", HI_MODEL]
  };
  function tierModels(tier) {
    if (_oneReady && oneModelOn()) return [tier === "ultimate" ? EN_MED_BIG : EN_MED, ONE_MODEL].filter(modelShown);
    var l = TIER_MODELS[tier]; if (!l) return [];
    return (southOn() ? l.concat(SOUTH.kn, SOUTH.ta) : l).concat(ONE_MODEL).filter(modelShown);   // until it is on the phone, the others are still in use
  }
  function modelShown(k) { return (k !== ONE_MODEL || oneModelOn()) && (k !== HI_MODEL || hiModelOn()) && ((k !== EN_MED && k !== EN_MED_BIG) || enMedOn()); }
  // User-facing branding ONLY — never expose the underlying engine/quant names.
  var MODEL_META = {
    "one-small-q8_0":      { label: "StewardVoice · All languages", tag: "HI · TE · TA · KN · EN, mixed talk", mb: 252 },
    "small-med2-q8_0":     { label: "StewardVoice · Medical English", tag: "EN, Indian medical speech", mb: 252 },
    "large-v3-turbo-med2-q5_0": { label: "StewardVoice · Medical English Ultra", tag: "EN, Indian medical speech", mb: 547 },
    "small-q8_0":          { label: "StewardVoice · Multilingual", tag: "EN · HI · TE", mb: 252 },
    "telugu-small-q8_0":   { label: "StewardVoice · Telugu", tag: "తెలుగు specialist", mb: 252 },
    "large-v3-turbo-q5_0": { label: "StewardVoice · Ultra", tag: "EN · HI, highest accuracy", mb: 547 },
    // Size is the same q8_0 small geometry as the Telugu specialist; confirm against the published
    // file when it lands (see the TODO in native-bridge.js WHISPER_MODELS).
    "hindi-small-q8_0":    { label: "StewardVoice · Hindi", tag: "हिंदी specialist", mb: 252 },
    "kannada-small-q8_0":  { label: "StewardVoice · Kannada", tag: "ಕನ್ನಡ specialist", mb: 254 },
    "tamil-small-q8_0":    { label: "StewardVoice · Tamil", tag: "தமிழ் specialist", mb: 254 },
    // The hands-free quiz listener (option A to D, next, repeat, stop). Owner 2026-12-16: no module names on voice models.
    "tiny-q5_1":           { label: "Hands-free quiz listener", tag: "Quiz commands", mb: 31 },
    "small.en-q5_1":       { label: "StewardVoice · English", tag: "EN", mb: 181 },
    "mai-voice-mini":      { label: "Mai-Voice Mini", tag: "EN · HI · TE · TA · KN · live streaming", mb: 134, mini: true },
    "mai-voice-v2-live":   { label: "Mai-Voice V2 Live", tag: "EN · HI · TE · TA · KN · live streaming, more accurate", mb: 260, mini: true }
  };
  // Short branded code for the diagnostic line (still hides the real engine).
  var MODEL_CODE = { "one-small-q8_0": "SV-One", "small-med2-q8_0": "SV-Med", "large-v3-turbo-med2-q5_0": "SV-Med-Ultra", "small-q8_0": "SV-Multi", "telugu-small-q8_0": "SV-Telugu", "large-v3-turbo-q5_0": "SV-Ultra", "small.en-q5_1": "SV-EN", "tiny-q5_1": "SV-Tiny", "hindi-small-q8_0": "SV-Hindi", "kannada-small-q8_0": "SV-Kannada", "tamil-small-q8_0": "SV-Tamil", "mai-voice-mini": "Mai-Voice Mini", "mai-voice-v2-live": "Mai-Voice V2 Live" };

  // Whisper `initial_prompt` — primes the decoder for Indian-English CLINICAL dictation so accented
  // English + drug/organism/lab terms are recognised. Built by REUSE: a high-yield medical seed
  // (antibiotics/vasopressors/organisms/labs/units that are frequently misheard) plus the app's own
  // drug names from window.MEDDRUGS._list. Capped well under Whisper's ~224-token prompt budget so it
  // biases without truncation. Pure hint — the doctor still edits the transcript before import.
  // LANGUAGE-AWARE: this English primer is only ever used for English. MEASURED: forced onto
  // Telugu/Hindi/auto decoding it suppresses the target language (Telugu came out empty/garbled).
  //
  // NON-ENGLISH priming (smd_voice_prompt_multi, DEFAULT OFF — unmeasured). Drug names only, in Latin
  // script, with NO English sentence: the measured failure was an English SENTENCE primer steering the
  // decoder back to English and suppressing Telugu output. A bare comma-separated term list biases the
  // vocabulary without asserting a language. Deliberately SHORT (far under Whisper's ~224-token prompt
  // budget) — a long list is itself a language signal. Unverified on device, hence off by default.
  var MULTI_PRIMER = [
    "paracetamol", "amoxicillin", "azithromycin", "ceftriaxone", "cefixime", "metronidazole",
    "amlodipine", "telmisartan", "atenolol", "atorvastatin", "metformin", "glimepiride", "insulin",
    "pantoprazole", "ondansetron", "ibuprofen", "diclofenac", "prednisolone", "salbutamol",
    "levothyroxine", "furosemide", "clopidogrel", "ivermectin", "albendazole", "iron folic acid"
  ].join(", ");
  function multiPromptOn() { try { return localStorage.getItem("smd_voice_prompt_multi") === "1"; } catch (e) { return false; } }
  function buildInitialPrompt(lang) {
    if (lang && lang !== "en") return multiPromptOn() ? MULTI_PRIMER : "";
    var seed = [
      "piperacillin-tazobactam", "meropenem", "cefoperazone-sulbactam", "ceftriaxone", "cefepime",
      "amikacin", "gentamicin", "vancomycin", "teicoplanin", "colistin", "polymyxin B", "linezolid",
      "doxycycline", "azithromycin", "levofloxacin", "metronidazole", "fluconazole", "caspofungin",
      "noradrenaline", "norepinephrine", "adrenaline", "vasopressin", "dobutamine", "dopamine",
      "hydrocortisone", "insulin", "furosemide", "heparin", "enoxaparin",
      "Escherichia coli", "Klebsiella pneumoniae", "Pseudomonas aeruginosa", "Acinetobacter baumannii",
      "Staphylococcus aureus", "Enterococcus", "Candida",
      "creatinine", "urea", "potassium", "sodium", "chloride", "bicarbonate", "haemoglobin", "platelets",
      "total leucocyte count", "bilirubin", "lactate", "procalcitonin", "C-reactive protein",
      "arterial blood gas", "SpO2", "oxygen saturation",
      "acute kidney injury", "chronic kidney disease", "septic shock", "community-acquired pneumonia",
      "urinary tract infection", "diabetic ketoacidosis",
      "milligrams", "grams", "q6h", "q8h", "q12h", "once daily", "twice daily", "three times daily", "intravenous"
    ];
    try {
      var list = (window.MEDDRUGS && window.MEDDRUGS._list) || [];
      var have = {}; seed.forEach(function (s) { have[s.toLowerCase()] = 1; });
      for (var i = 0; i < list.length && seed.length < 90; i++) {
        var g = list[i] && list[i].generic;
        if (g && !have[g.toLowerCase()]) { have[g.toLowerCase()] = 1; seed.push(g); }
      }
    } catch (e) {}
    return "Clinical case dictation in Indian English. Terms include " + seed.join(", ") + ".";
  }

  /* ------------------------------ capture ------------------------------ */
  // CORRUPT-TRANSCRIPT GUARD. Whisper emits byte-level BPE fragments; when the decoder is forced into
  // the wrong language (e.g. auto-detect on a single-language fine-tune) it produces byte sequences
  // that are not valid UTF-8, and the native layer repairs each bad byte to U+FFFD (the "◇?" wall).
  // Such a transcript is pure noise, and the scribe prompt tells the LLM to "reconstruct the intended
  // clinical meaning" from garbled ASR -> it CONFABULATES a plausible consultation that then folds
  // into the EMR. Patient safety: drop the chunk at the source instead, so nothing downstream (the
  // VoiceNote display, the accumulated transcript, the LLM extract, the saved note) ever sees it.
  function garbledRatio(t) {
    t = String(t || ""); if (!t.length) return 0;
    return t.replace(/[^�]/g, "").length / t.length;
  }
  // >=20% replacement chars over a non-trivial string = decoder garbage, not speech. A clean
  // transcript has none, so this never trips on real Telugu/Hindi/English text.
  function isGarbled(t) { t = String(t || "").trim(); return t.length >= 8 && garbledRatio(t) >= 0.2; }
  // What the models write when nobody speaks, on app versions whose native build cannot answer with nothing. The whole
  // chunk must be one of these; a phrase inside real speech is never touched.
  var QUIET = /^(you|\([^()]*\)|प्राप्त|प्रादेशिक समाचार.*|प्राप्त अनुभाग ने इसे.*|इसके साथ हमारे पास प्रधानमंत्री ने इसे बदलने जा रहे हैं|इसके बाद उन्हें अपने प्रत्यक्ष और अपने विशेष अनुभागों को देखते हैं)[.।!?]*$/i;
  function isQuietText(t) { t = String(t || "").trim(); return QUIET.test(t) || /^[.,!?।…\s-]+$/.test(t); }   // or only punctuation
  // REPEAT GUARD. Whisper can get stuck and write one phrase over and over ("a lot of them, a lot of them, ...").
  // A phrase of 2 to 8 words said 4+ times in a row, or one word 6+ times, is kept once. Anything with a digit is
  // left alone: "1 1 1 1" can be a dose.
  function cutRepeats(t) {
    var w = String(t || "").split(/\s+/).filter(Boolean), out = [], cut = false, i = 0;
    var k = w.map(function (x) { return x.toLowerCase().replace(/[.,;:!?\u0964]+$/, ""); });
    function run(at, n) {
      var r = 1, j;
      for (;; r++) { for (j = 0; j < n; j++) if (at + r * n + j >= k.length || k[at + r * n + j] !== k[at + j]) return r; }
    }
    while (i < w.length) {
      var n, r = 0;
      for (n = 1; n <= 8; n++) { r = run(i, n); if (r >= (n === 1 ? 6 : 4) && !/[0-9\u0966-\u096f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef]/.test(k.slice(i, i + n).join(""))) break; }
      if (n > 8) { out.push(w[i++]); continue; }
      out = out.concat(w.slice(i, i + n)); cut = true; i += r * n;
      for (var m = 0; i + m < k.length && m < n - 1 && k[i + m] === k[i - n + m]; m++) {}
      if (i + m === k.length) i += m;   // the loop stopped in the middle of the phrase
    }
    return cut ? out.join(" ") : t;
  }
  // Wrap a transcript callback so a garbled chunk is swallowed (never forwarded downstream).
  function dropGarbled(fn) {
    if (typeof fn !== "function") return fn;
    var out = fn; fn = function (t) { var z = [].slice.call(arguments); if (typeof t === "string") z[0] = cutRepeats(t); return out.apply(this, z); };
    return function (t) { if (isQuietText(t)) { var q = [].slice.call(arguments); q[0] = ""; return fn.apply(this, q); } if (isGarbled(t)) { try { console.warn("[SV] dropped garbled chunk", garbledRatio(t)); } catch (e) {} return; } 
      var a = [].slice.call(arguments), M = window.SMD_VOICEMEDENGLISH; if (M && typeof t === "string") a[0] = M.fix(t);   // blood, not బ్లడ్
      return fn.apply(this, a); };
  }

  var _active = null;   // { engine, mode:'stream'|'record', stop, onDevice? }
  /* Edge A1.2 (flag smd_speech_ondevice, default ON since 2026-10-01, owner; "0" = kill switch). The OS recognizers behind "Fast" dictation
   * (SFSpeechRecognizer, Android SpeechRecognizer) and Web Speech MAY send audio to Apple/Google.
   * With the flag ON: noCloud callers REQUIRE the on-device recognizer (else "stt-unavailable-ondevice",
   * never the cloud) and skip Web Speech; other callers PREFER it, and the engine label says which ran
   * ("On-device" only when it really is). Flag "0": the old behaviour (and the old, unproven label). */
  function speechOnDeviceOn() { try { var v = localStorage.getItem("smd_speech_ondevice"); return v !== "0" && v !== "false"; } catch (e) { return true; } }
  // App language codes ("en" | "hi" | "te" | "auto", or a full tag) -> an OS recognizer locale. "auto" and
  // unset mean the device language; "en" keeps the device's English variant (en-IN, en-US...).
  function nativeLang(l) {
    if (!l || l === "auto") return undefined;
    if (l.indexOf("-") > 0) return l;
    var dev = navigator.language || "";
    return l === "en" && dev.indexOf("en") === 0 ? dev : l + "-IN";
  }
  function stop() { if (_active && _active.stop) { try { _active.stop(); } catch (e) {} } _active = null; }

  function listen(opts) {
    opts = opts || {};
    stop();
    // Mai-Voice Mini (on-device WASM streaming) runs on both iOS and Android when enabled and downloaded.
    var wantV2 = opts.engine === V2_KEY || opts.model === V2_KEY || (v2Active() && !opts.model && (!opts.engine || opts.engine === "clinical"));
    var wantMini = opts.engine === MINI_KEY || opts.model === MINI_KEY ||
      (opts.engine === "clinical" && miniActive() && !opts.model) ||
      (!opts.engine && miniActive());
    if (wantV2 || wantMini) {
      var M = wantV2 ? v2Api() : miniApi(), liveName = (wantV2 ? LIVE.v2.name : LIVE.mini.name) + " (on-device)";
      if (M && typeof M.startStream === "function") {
        try {
          var mh = M.startStream({
            silenceEndpointMs: Number(opts.silenceEndpointMs) || 0,
            onPartial: dropGarbled(opts.onPartial),
            onFinal: dropGarbled(opts.onFinal),
            onFlush: dropGarbled(opts.onFlush),
            onError: opts.onError,
            onDownloadProgress: opts.onDownloadProgress,
            onState: function (s) { if (opts.onState) opts.onState(s, liveName); }
          });
          _active = {
            engine: liveName,
            mode: "stream",
            stop: (mh && typeof mh.stop === "function") ? function () { return mh.stop(); } : function () {},
            flush: (mh && typeof mh.flush === "function") ? function () { return mh.flush(); } : undefined,
            flushLive: (mh && typeof mh.flushLive === "function") ? function () { return mh.flushLive(); } : undefined
          };
          return _active;
        } catch (e) { /* fall through to error */ }
      }
      if (opts.onError) opts.onError("clinical-unavailable");
      return null;
    }
    // CLINICAL DICTATION (on-device Whisper) — only when explicitly requested via engine:"clinical"
    // AND available (native plugin + flag). Never auto-falls-back to cloud; on failure it signals
    // "clinical-unavailable" so the UI can OFFER Fast Dictation. Fast path below is untouched.
    if (opts.engine === "clinical") {
      if (whisperAvailable()) {
        try {
          var reqLang = opts.language || WHISPER_LANG;
          var wModel = opts.model || whisperModel(reqLang);
          // LANGUAGE/MODEL COHERENCE. whisper.cpp treats language "auto" as *auto-detection*
          // (src/whisper.cpp: language==nullptr || "auto" || detect_language -> whisper_lang_auto_detect).
          // The Telugu specialist is a SINGLE-LANGUAGE fine-tune, so its detection head is unreliable:
          // it can land on the wrong language token and the decoder then emits invalid-UTF-8 byte-BPE
          // garbage (U+FFFD wall) instead of Telugu. Auto routes to that specialist (whisperModel()),
          // so pin the decode language to the language the weights were actually fine-tuned for.
          var decodeLang = wModel === ONE_MODEL ? "en" : (wModel === "telugu-small-q8_0" && (!opts.language || opts.language === "auto")) ? "te" : reqLang;
          var wstop = window.SMD_NATIVE.transcribeWhisper({
            language: decodeLang, model: wModel, initialPrompt: opts.initialPrompt || buildInitialPrompt(reqLang), generalHint: !opts.initialPrompt,
            // "te" above is pinned only because of the Telugu specialist. If that file is missing and the
            // native side falls back to the multilingual model, decode "auto" there (the one model where it
            // is safe): forcing Telugu onto English speech in the multilingual model is what ran so slowly
            // that the sheet gave up with "Transcription took too long" (owner's iPad, 2026-12-16).
            fallbackLanguage: decodeLang !== reqLang ? (reqLang || "auto") : undefined,
            silenceEndpointMs: Number(opts.silenceEndpointMs) || 0,   // >0 = auto-stop on end-of-speech (MaiK Ask)
            onPartial: dropGarbled(opts.onPartial), onFinal: dropGarbled(opts.onFinal),
            // CONTINUOUS CAPTURE: a segment transcribed while the mic stays open (see flush below).
            // Same corrupt-decoder guard as onFinal — a flushed chunk reaches the EMR the same way.
            onFlush: dropGarbled(opts.onFlush),
            onError: opts.onError, onDownloadProgress: opts.onDownloadProgress,
            onStateChange: function (s) { if (opts.onState) opts.onState(s, "Clinical (on-device)"); }
          });
          _active = { engine: "Clinical (on-device)", mode: "record", stop: (typeof wstop === "function") ? wstop : function () { try { window.SMD_NATIVE.stopWhisper && window.SMD_NATIVE.stopWhisper(); } catch (e) {} } };
          // Only exposed when THIS build's plugin actually has flushTranscribe, so callers can just
          // test `session.flush` — on every older binary there is nothing to call and they chunk as before.
          try { if (window.SMD_NATIVE.whisperCanFlush && window.SMD_NATIVE.whisperCanFlush()) _active.flush = function () { window.SMD_NATIVE.flushWhisper(); }; } catch (e) {}
          try {
            if (window.SMD_NATIVE.whisperCanFlushAtPause && window.SMD_NATIVE.whisperCanFlushAtPause()) {
              if (wModel === ONE_MODEL) _active.flushAtPause = function () { window.SMD_NATIVE.flushWhisperAtPause(); };
              // Live dictation: a sentence is written as soon as the doctor pauses, or after 8 s without a pause.
              _active.flushLive = function () { window.SMD_NATIVE.flushWhisperAtPause({ minMs: 2000, maxMs: 8000, pauseMs: 450 }); };
            }
          } catch (e) {}
          if (opts.onState) opts.onState("preparing", _active.engine);
          return _active;
        } catch (e) { /* plugin threw (unavailable) — do NOT auto-cloud */ }
      }
      if (opts.onError) opts.onError("clinical-unavailable");
      return null;
    }
    // 1) Native device STT (default on iOS/Android) — audio never leaves the device.
    if (window.SMD_NATIVE && typeof window.SMD_NATIVE.transcribe === "function") {
      try {
        var strict = speechOnDeviceOn();
        var nopts = { onPartial: opts.onPartial, onFinal: opts.onFinal, onError: opts.onError };
        if (strict) {
          nopts.language = nativeLang(opts.language);   // the doctor's pick, not navigator.language (undefined = device language)
          nopts.onDevice = opts.noCloud ? "require" : "prefer";
          nopts.onError = function (e) { if (opts.onError) opts.onError(e === "on-device-unavailable" ? "stt-unavailable-ondevice" : e); };
          nopts.onMode = function (m) {
            if (!_active || _active.native !== true) return;
            _active.onDevice = !!(m && m.onDevice);
            _active.engine = _active.onDevice ? "On-device" : "Device speech (cloud)";
            if (opts.onState) opts.onState("listening", _active.engine);
            if (opts.onMode) { try { opts.onMode(m); } catch (e) {} }
          };
        }
        var stopFn = window.SMD_NATIVE.transcribe(nopts);
        _active = { engine: strict ? "Device speech" : "On-device", native: true, mode: "stream", stop: (typeof stopFn === "function") ? stopFn : function () { try { window.SMD_NATIVE.stopTranscribe && window.SMD_NATIVE.stopTranscribe(); } catch (e) {} } };
        if (opts.onState) opts.onState("listening", _active.engine);
        return _active;
      } catch (e) { /* fall through */ }
    }
    // 2) Web Speech API (Android WebView / Chrome). iOS WKWebView/Safari does NOT support it → skip.
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    // Web Speech in an Android WebView is Google's cloud recognizer: never for noCloud callers (flag ON).
    if (SR && !isIOS() && !(opts.noCloud && speechOnDeviceOn())) {
      try {
        var rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || "en-US";
        var finalTxt = "";
        rec.onresult = function (ev) {
          var interim = "";
          for (var i = ev.resultIndex; i < ev.results.length; i++) { var r = ev.results[i]; if (r.isFinal) finalTxt += r[0].transcript + " "; else interim += r[0].transcript; }
          if (opts.onPartial) opts.onPartial((finalTxt + interim).trim());
        };
        rec.onerror = function (ev) { if (opts.onError) opts.onError((ev && ev.error) || "speech-error"); };
        rec.onend = function () { if (opts.onFinal) opts.onFinal(finalTxt.trim()); };
        rec.start();
        _active = { engine: speechOnDeviceOn() ? "Browser speech (cloud)" : "On-device (browser)", mode: "stream", stop: function () { try { rec.stop(); } catch (e) {} } };
        if (opts.onState) opts.onState("listening", _active.engine);
        return _active;
      } catch (e) { /* fall through */ }
    }
    // On-device-only callers (the ambient consultation scribe) must never ship audio to the cloud
    // recorder below: if no on-device engine was available, report unavailable and stop.
    if (opts.noCloud) { if (opts.onError) opts.onError(speechOnDeviceOn() ? "stt-unavailable-ondevice" : "stt-unavailable"); return null; }
    // The clinician chose the Local (or KB-only) answer engine (2026-09-11): audio may not go to a
    // cloud AI transcriber either, whatever the network says. Same signal as noCloud, named so the
    // UI can say WHY and offer Clinical dictation (Whisper, on the phone) instead.
    try {
      var ME = window.SMD_MAIK_ENGINE;
      if (ME && ME.cloudAllowed && !ME.cloudAllowed()) {
        // "offline" = the clinician chose Cloud and simply has no connection; do not tell them to switch.
        if (opts.onError) opts.onError((ME.policyReason && ME.policyReason() === "offline") ? "stt-unavailable-offline" : "stt-unavailable-local");
        return null;
      }
    } catch (e) {}
    // 3) AI STT fallback — record mic, transcribe on stop via /api/ai/transcribe.
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder) {
      var chunks = [], mr = null, stream = null, stopped = false, recT0 = 0;
      _active = { engine: "AI", mode: "record", stop: function () { if (stopped) return; stopped = true; try { if (mr && mr.state !== "inactive") mr.stop(); } catch (e) {} } };
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
        stream = s; mr = new MediaRecorder(s);
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
          try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
          var blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
          if (opts.onState) opts.onState("transcribing", "AI");
          blobToDataURL(blob).then(function (dataUrl) {
            (window.SMD_AI && window.SMD_AI.transcribe ? window.SMD_AI.transcribe(dataUrl, { durationMs: recT0 ? Date.now() - recT0 : 0 }) : Promise.resolve({ error: "no-ai" })).then(function (res) {
              if (res && res.transcript != null && !res.error) { if (opts.onFinal) opts.onFinal(String(res.transcript)); }
              else if (opts.onError) opts.onError((res && res.error) || "transcription-failed");
              if (opts.onState) opts.onState("idle", "AI");
            });
          });
        };
        mr.start(); recT0 = Date.now();
        if (opts.onState) opts.onState("recording", "AI");
      }).catch(function () { if (opts.onError) opts.onError("mic-denied"); if (opts.onState) opts.onState("idle", "AI"); });
      return _active;
    }
    if (opts.onError) opts.onError("no-voice-engine");
    return null;
  }

  /* ------------------------------ dialog ------------------------------- */
  var ICU_KINDS = [["monitor", "Vitals"], ["labs", "Labs"], ["abg", "ABG"], ["ventilator", "Ventilator"]];
  var root = null;
  function close() { if (root) { stop(); root.classList.remove("on"); setTimeout(function () { if (root && !root.classList.contains("on")) { root.remove(); root = null; } }, 200); } }

  /* MaiK Scribe sheet (owner 2026-12-16: "Remove big buttons ... Audio Model as per device ... keep it
   * premium simple and classic UI"). One round mic, the text, one primary button. No engine, tier or
   * model buttons: the engine and the model are chosen for the device (see engineFor() below and
   * voiceTier() above), the model downloads by itself in the background, and the language is one
   * quiet text button that opens a small picker. The engine/model in use is still recorded for
   * device debugging, on the sheet's data-sv attribute and the console, never on screen. */
  var SCRIBE_LANG_KEY = "smd_scribe_lang";
  var LANGS = [["en", "English"], ["auto", "Auto"], ["hi", "हिंदी"], ["te", "తెలుగు"]];
  function langs() { return southOn() ? LANGS.concat([["kn", "ಕನ್ನಡ"], ["ta", "தமிழ்"]]) : LANGS; }
  function langName(l) { for (var L = langs(), i = 0; i < L.length; i++) if (L[i][0] === l) return L[i][1]; return "English"; }
  function savedLang() { try { var l = localStorage.getItem(SCRIBE_LANG_KEY); return langs().some(function (x) { return x[0] === l; }) ? l : "en"; } catch (e) { return "en"; } }
  function deviceNoun() {
    var ua = navigator.userAgent || "";
    if (/iPad/i.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return "iPad";
    if (/iPhone|iPod/i.test(ua)) return "iPhone";
    return "phone";
  }
  // Background model download, shared by the sheet and Settings so one model never downloads twice.
  var _dlProm = {}, _dlPct = {};
  function ensureModel(key, onProgress) {
    var N = window.SMD_NATIVE;
    if (!(N && N.downloadWhisperModel)) return Promise.reject(new Error("whisper-unavailable"));
    if (_dlProm[key]) { if (onProgress) _dlProm[key]._subs.push(onProgress); return _dlProm[key]; }
    _dlInFlight[key] = true; _dlPct[key] = 0;
    var subs = onProgress ? [onProgress] : [];
    var p = N.downloadWhisperModel(key, { onProgress: function (v) { _dlPct[key] = v || 0; subs.forEach(function (f) { try { f(v || 0); } catch (e) {} }); } })
      .then(function (r) { _dlInFlight[key] = false; delete _dlProm[key]; return key === ONE_MODEL ? checkOne().then(function () { return r; }) : r; },
            function (e) { _dlInFlight[key] = false; delete _dlProm[key]; throw e; });
    p._subs = subs;
    _dlProm[key] = p;
    return p;
  }
  // May the sheet start a big download on its own? Not when the owner turned it off, and not when the
  // phone says it is on mobile data or in data saver. iOS reports no connection type: allowed there.
  function autoDownloadOK() {
    try { if (localStorage.getItem("smd_voice_autodl") === "0") return false; } catch (e) {}
    try { var c = navigator.connection; if (c && (c.saveData || c.type === "cellular")) return false; } catch (e) {}
    return true;
  }
  // iPhones and iPads do not tell the page whether they are on Wi-Fi, so there a big download needs the doctor's tap.
  function onWifiForSure() { try { var c = navigator.connection; return !!(c && c.type && c.type !== "cellular" && c.type !== "unknown") && autoDownloadOK(); } catch (e) { return false; } }
  // Pure: which engine a dictation uses. Exposed for tests.
  //   - no on-device model plugin (or flag off): the phone's own speech ("fast").
  //   - Hindi, Telugu or Auto: only the on-device model decodes these ("clinical").
  //   - English on iPhone / iPad: the on-device model once it is on the device (medical words, accents),
  //     the phone's own live speech until then. English on Android: the phone's own live speech, because
  //     the CPU-only model is slow there (several seconds a clip).
  function scribeEngine(s) {
    s = s || {};
    if (s.force) return s.force;
    if (!s.whisper) return "fast";
    if (s.lang && s.lang !== "en") return "clinical";
    if (s.android) return "fast";
    return s.ready ? "clinical" : "fast";
  }
  // Pure: how long to wait for a transcript after the doctor stops, in ms, from the seconds of audio
  // the decoder has to read. Was a fixed 45 s, which a long clip (or a slow language) overran while
  // the decode was still going: "Transcription took too long". Exposed for tests.
  function decodeWaitMs(sec) {
    sec = Math.max(0, Number(sec) || 0);
    return { soft: Math.round(Math.max(15, 12 + 0.5 * sec) * 1000), hard: Math.round(Math.min(180, Math.max(45, 20 + 2.5 * sec)) * 1000) };
  }
  // Continuous capture inside the sheet: transcribe every 20 s while the mic stays open, so stopping only
  // decodes the last few seconds. Needs a native build with flushTranscribe and is unproven on a device,
  // so it is OFF until the owner turns it on ("1").
  // The Scribe sheet writes while the doctor talks, on builds that can cut at a pause. smd_dictation_live = "0" = write after Stop, as before.
  function dictationLiveOn() { try { return localStorage.getItem("smd_dictation_live") !== "0"; } catch (e) { return true; } }
  function scribeFlushOn() { try { return localStorage.getItem("smd_scribe_flush") === "1"; } catch (e) { return false; } }
  var SV_ICON = {
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" class="smdv-fill"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>'
  };

  function openDialog(opts) {
    opts = opts || {};
    var target = (opts.target === "icu" || opts.target === "text") ? opts.target : "reasoning";
    injectCSS();
    stop();
    if (root) root.remove();
    root = document.createElement("div");
    root.className = "smdv"; root.id = "smdvSheet";
    var hasW = whisperAvailable();
    var android = isAndroidNative();
    var dictLang = hasW ? savedLang() : "en";
    var noun = deviceNoun();
    var kindSel = target === "icu"
      ? '<div class="smdv-kinds" role="group" aria-label="What you are dictating">' + ICU_KINDS.map(function (k, i) { return '<button type="button" class="smdv-kind' + (i === 0 ? " on" : "") + '" data-kind="' + k[0] + '" aria-pressed="' + (i === 0) + '">' + esc(k[1]) + '</button>'; }).join("") + '</div>'
      : "";
    var langBtn = hasW
      ? '<button type="button" class="smdv-langbtn" id="smdvLangBtn" aria-expanded="false" aria-controls="smdvLangs"><span class="smdv-sr">Language: </span><span id="smdvLangName">' + esc(langName(dictLang)) + '</span>' + SV_ICON.chev + '</button>'
      : "";
    var langMenu = hasW
      ? '<div class="smdv-langs" id="smdvLangs" role="radiogroup" aria-label="Dictation language" hidden>' +
          langs().map(function (l) { return '<button type="button" class="smdv-lang' + (l[0] === dictLang ? " on" : "") + '" role="radio" aria-checked="' + (l[0] === dictLang) + '" data-lang="' + l[0] + '">' + esc(l[1]) + '</button>'; }).join("") +
        '</div>'
      : "";
    // Voice model, opposite the language (owner 2026-12-16: "Give model selection option too on other side
    // opposite to english"). Same choice as Settings > Voice models: Automatic (default) / Standard / Best.
    // iOS only, like Settings: Android always runs the Standard models.
    var mChoices = sheetModelChoices(hasW, android);
    var showModel = mChoices.length > 0;
    var modelBtn = showModel
      ? '<button type="button" class="smdv-langbtn smdv-modelbtn" id="smdvModelBtn" aria-expanded="false" aria-controls="smdvModels"><span class="smdv-sr">Voice model: </span><span id="smdvModelName">' + esc(modelLabel()) + '</span>' + SV_ICON.chev + '</button>'
      : "";
    var modelMenu = showModel
      ? '<div class="smdv-langs smdv-models" id="smdvModels" role="radiogroup" aria-label="Voice model" hidden>' +
          mChoices.map(function (m) { var on = sheetTierChoice() === m[0]; return '<button type="button" class="smdv-lang smdv-model' + (on ? " on" : "") + '" role="radio" aria-checked="' + on + '" data-model="' + m[0] + '"' + (LIVE[m[0]] ? ' aria-label="' + LIVE[m[0]].name + '"' : "") + '>' + esc(m[1]) + '</button>'; }).join("") +
        '</div>'
      : "";
    root.innerHTML =
      '<div class="smdv-scrim" data-act="close"></div>' +
      '<div class="smdv-sheet" role="dialog" aria-modal="true" aria-labelledby="smdvTtl">' +
        '<div class="smdv-grab" aria-hidden="true"></div>' +
        '<div class="smdv-hd"><h2 class="smdv-ttl" id="smdvTtl">MaiK Scribe</h2><button type="button" class="smdv-x" data-act="close" aria-label="Close">' + SV_ICON.close + '</button></div>' +
        '<p class="smdv-sub">' + (target === "icu" ? "Speak this patient’s vitals, labs, ABG or ventilator settings." : target === "text" ? "Speak your question or notes, then add the text to the chat." : "Describe your patient in plain speech: symptoms, signs and key numbers.") + '</p>' +
        kindSel +
        '<div class="smdv-stage">' +
          '<button type="button" class="smdv-mic" id="smdvRec" aria-label="Start dictation"><span class="smdv-arc" aria-hidden="true"></span>' + SV_ICON.mic + '</button>' +
          '<div class="smdv-status" id="smdvEng" aria-live="polite">Tap to speak</div>' +
          '<div class="smdv-hint" id="smdvHint" aria-live="polite"></div>' +
        '</div>' +
        '<label class="smdv-sr" for="smdvTa">Transcript</label>' +
        '<textarea class="smdv-ta" id="smdvTa" rows="4" placeholder="Your words appear here. You can edit them."></textarea>' +
        langMenu + modelMenu +
        (langBtn || modelBtn ? '<div class="smdv-opts">' + langBtn + modelBtn + '</div>' : "") +
        '<div class="smdv-ft">' +
          '<button type="button" class="smdv-extract" id="smdvExtract" disabled>' + (target === "text" ? "Use this text" : "Extract &amp; fill") + '</button>' +
        '</div>' +
        '<p class="smdv-disc" id="smdvDisc"></p>' +
        '<div class="smdv-review" id="smdvReview"></div>' +
      '</div>';
    document.body.appendChild(root);
    requestAnimationFrame(function () { if (root) root.classList.add("on"); });

    var sheet = root.querySelector(".smdv-sheet");
    var ta = root.querySelector("#smdvTa");
    var recBtn = root.querySelector("#smdvRec");
    var engEl = root.querySelector("#smdvEng");
    var hintEl = root.querySelector("#smdvHint");
    var discEl = root.querySelector("#smdvDisc");
    var extractBtn = root.querySelector("#smdvExtract");
    var reviewEl = root.querySelector("#smdvReview");
    var langMenuEl = root.querySelector("#smdvLangs");
    var langBtnEl = root.querySelector("#smdvLangBtn");
    var modelMenuEl = root.querySelector("#smdvModels");
    var modelBtnEl = root.querySelector("#smdvModelBtn");
    var kind = target === "icu" ? "monitor" : "reasoning";
    var recording = false, base = "";
    var force = null;                         // set only when an engine fails: "fast" for the rest of this sheet
    var inst = {};                            // model key -> installed (filled in below)
    var dlNote = "";                          // the quiet "getting the voice model ready" line

    // The routed model, or one that can stand in while it downloads.
    function enModelKeys() { return [whisperModel("en"), "large-v3-turbo-q5_0", PROBE_MODEL].filter(function (k, i, a) { return a.indexOf(k) === i; }); }
    function readyFor(lang) {
      // The native side falls back to an installed multilingual model when the routed one is missing,
      // so English is ready when either is on the device.
      var keys = lang === "en" ? enModelKeys() : [whisperModel(lang), PROBE_MODEL];
      for (var i = 0; i < keys.length; i++) if (inst[keys[i]]) return true;
      return false;
    }
    function engineFor() {
      if (force) return force;
      if (livePick()) return livePick().key;
      return scribeEngine({ force: force, whisper: hasW, lang: dictLang, android: android, ready: readyFor("en") });
    }
    function diagText() {
      var e = engineFor();
      if (e === MINI_KEY || e === V2_KEY) return MODEL_CODE[e] + " · live streaming";
      if (e === "clinical") return "StewardVoice · " + voiceTier() + " · " + (MODEL_CODE[whisperModel(dictLang)] || whisperModel(dictLang)) + " · " + dictLang;
      return "Device speech · " + dictLang;
    }
    function updateDiag() { try { sheet.setAttribute("data-sv", diagText()); } catch (e) {} }
    function paintDisc() {
      if (!discEl) return;
      var where = (engineFor() === "clinical" || livePick()) ? "on this " + noun : "on this " + noun + " when it can";
      discEl.textContent = (target === "text"
        ? "Your voice becomes text " + where + ". Nothing is sent until you tap Use this text."
        : "Your voice becomes text " + where + ". MaiK reads only the text, and nothing is added until you review it.");
    }
    function setHint(t) { if (hintEl) hintEl.textContent = t || ""; }
    function quietLine() { return lastState === "idle" || lastState === "" ? dlNote : null; }

    // What is already on the device, then the background download of the model this device should run.
    // Only the model for the language in use: one download at a time, never two big ones at once.
    function wantKeys() { var k = wantModel(dictLang); return k ? [k] : []; }
    function checkInstalled() {
      var N = window.SMD_NATIVE;
      if (!(hasW && N && N.whisperModelInstalled)) return Promise.resolve();
      var keys = enModelKeys().concat([whisperModel(dictLang), wantModel(dictLang)]).filter(function (x, i, a) { return a.indexOf(x) === i; });
      return Promise.all(keys.map(function (k) {
        return N.whisperModelInstalled(k).then(function (r) { inst[k] = !!(r && r.installed); }, function () {});
      })).then(checkOne).then(function () { updateDiag(); paintDisc(); });
    }
    function autoDownload() {
      if (!hasW || !autoDownloadOK() || livePick()) return;   // a live model is in use: no big download it does not need
      wantKeys().forEach(function (key) {
        if (inst[key] || !WHISPER_MB(key)) return;
        if (key === ONE_MODEL && readyFor(dictLang) && !onWifiForSure()) {   // dictation works already: never spend mobile data on the better voice
          dlNote = "A faster voice is ready: Settings, Voice models. " + WHISPER_MB(key) + " MB, best on Wi-Fi.";
          if (root && quietLine() !== null) setHint(dlNote);
          return;
        }
        // English on Android dictates with the phone's own speech, so it never needs a download.
        if (android && key === whisperModel("en") && dictLang === "en") return;
        var label = "Getting the voice model for this " + noun + " ready";
        function show(v) {
          if (livePick()) return;   // Mini or V2 Live was picked meanwhile: this line would hide its own message
          dlNote = label + ", " + Math.round((v || 0) * 100) + "%";
          if (root && quietLine() !== null) setHint(dlNote);
        }
        show(_dlPct[key] || 0);
        ensureModel(key, show).then(function () {
          inst[key] = true; if (livePick()) return;
          dlNote = "";
          if (root && quietLine() !== null) setHint("Voice model ready.");
          updateDiag(); paintDisc();
        }, function () {
          if (livePick()) return;
          dlNote = "";
          if (root && quietLine() !== null) setHint("");
        });
      });
    }
    function WHISPER_MB(key) { return (MODEL_META[key] && MODEL_META[key].mb) || 0; }
    updateDiag(); paintDisc();
    checkInstalled().then(autoDownload);

    function refreshExtract() { extractBtn.disabled = !ta.value.trim(); }
    ta.addEventListener("input", function () { base = ta.value; refreshExtract(); });

    // One small menu open at a time: the language list or the model list, each under its own button.
    function setMenu(menu, btn, open) {
      if (!menu || !btn) return;
      menu.hidden = !open; btn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) { var on = menu.querySelector(".smdv-lang.on"); if (on) try { on.focus(); } catch (e) {} }
    }
    function setLangMenu(open) { if (open) setMenu(modelMenuEl, modelBtnEl, false); setMenu(langMenuEl, langBtnEl, open); }
    function setModelMenu(open) { if (open) setMenu(langMenuEl, langBtnEl, false); setMenu(modelMenuEl, modelBtnEl, open); }
    root.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (langMenuEl && !langMenuEl.hidden) { setLangMenu(false); try { langBtnEl.focus(); } catch (x) {} }
      else if (modelMenuEl && !modelMenuEl.hidden) { setModelMenu(false); try { modelBtnEl.focus(); } catch (x) {} }
      else close();
    });
    root.addEventListener("click", function (e) {
      if (e.target.closest("#smdvLangBtn")) { setLangMenu(langMenuEl.hidden); return; }
      if (e.target.closest("#smdvModelBtn")) { setModelMenu(modelMenuEl.hidden); return; }
      var b = e.target.closest("[data-act],[data-kind],[data-lang],[data-model]"); if (!b) return;
      var md = b.getAttribute("data-model");
      if (md) {
        if (recording) { stop(); recording = false; clearTimers(); paint("idle"); }
        setSheetTier(md);
        [].forEach.call(root.querySelectorAll(".smdv-model"), function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
        var mn = root.querySelector("#smdvModelName"); if (mn) mn.textContent = modelLabel();
        setModelMenu(false);
        force = null;                      // a new model gets a fresh try
        if (LIVE[md] && LIVE[md].api()) {
          var lv = LIVE[md];
          // Only the model still picked may write the line under the mic (a quick change from Mini to V2 Live left Mini's words there).
          var say = function (note, hint) { if (livePick() !== lv) return; dlNote = note; if (quietLine() !== null) setHint(hint || note); };
          say("");
          lv.check().then(function (have) {
            if (livePick() !== lv) return;
            if (have) { say("", lv.name + " ready."); updateDiag(); paintDisc(); return; }
            say("Downloading " + lv.name + "…");
            lv.api().download({ onProgress: function (p) { say("Downloading " + lv.name + " " + Math.round((p || 0) * 100) + "%…"); } })
              .then(function () { lv.ready(true); say("", lv.name + " ready."); updateDiag(); paintDisc(); })
              .catch(function () { say(lv.name + " download failed. Tap to retry."); });
          });
        } else {
          checkInstalled().then(autoDownload);
        }
        updateDiag(); paintDisc();
        return;
      }
      if (b.getAttribute("data-act") === "close") return close();
      var kk = b.getAttribute("data-kind");
      if (kk) { kind = kk; [].forEach.call(root.querySelectorAll(".smdv-kind"), function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); return; }
      var lg = b.getAttribute("data-lang");
      if (lg) {
        if (recording) { stop(); recording = false; clearTimers(); paint("idle"); }
        dictLang = lg;
        try { localStorage.setItem(SCRIBE_LANG_KEY, lg); } catch (x) {}
        [].forEach.call(root.querySelectorAll(".smdv-lang"), function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on); });
        var nm = root.querySelector("#smdvLangName"); if (nm) nm.textContent = langName(lg);
        setLangMenu(false);
        if (lg !== "en") force = null;     // a non-English pick always needs the on-device model
        checkInstalled().then(autoDownload);
        updateDiag(); paintDisc();
      }
    });

    // ── Record → transcribe state machine. Record-mode engines (the on-device model, the server
    // recorder) capture until the doctor taps again, THEN transcribe, so: (a) confirm listening with a
    // live timer, (b) cap the duration, (c) say "Writing it down" after the tap instead of snapping to
    // idle, (d) say when nothing was heard, and (e) wait in proportion to the clip, not a fixed 45 s. ──
    var activeMode = null, elapsed = 0, sinceFlush = 0, timerId = null, autoStopId = null, fallbackId = null, txGuardId = null, txSoftId = null, flushId = null, lastState = "";
    var flushing = false, live = false;   // live: each sentence appears after a pause, while the doctor keeps talking
    function maxRecMs() { return flushing ? 180000 : 90000; }
    function clearTimers() {
      if (timerId) clearInterval(timerId); if (autoStopId) clearTimeout(autoStopId);
      if (fallbackId) clearTimeout(fallbackId); if (txGuardId) clearTimeout(txGuardId);
      if (txSoftId) clearTimeout(txSoftId); if (flushId) clearInterval(flushId);
      timerId = autoStopId = fallbackId = txGuardId = txSoftId = flushId = null;
    }
    function fmt(s) { var m = Math.floor(s / 60), ss = s % 60; return m + ":" + (ss < 10 ? "0" : "") + ss; }
    function micLook(look, label) {
      recBtn.className = "smdv-mic" + (look ? " " + look : "");
      recBtn.innerHTML = '<span class="smdv-arc" aria-hidden="true"></span>' + (look === "live" ? SV_ICON.stop : SV_ICON.mic);
      recBtn.setAttribute("aria-label", label);
      recBtn.disabled = look === "busy";
    }
    function paint(state, engine, note) {
      lastState = state;
      if (sheet) sheet.setAttribute("data-state", state);
      if (state === "recording") {
        micLook("live", "Stop and write it down");
        engEl.textContent = "Recording " + fmt(elapsed);
        setHint(live ? "Your words appear after each pause. Tap when you are done." : "Tap when you are done.");
      } else if (state === "listening") {   // stream engines: the words appear live as you speak
        micLook("live", "Stop dictation");
        engEl.textContent = "Listening";
        setHint("Speak now. Tap to stop.");
      } else if (state === "transcribing") {
        micLook("busy", "Writing it down");
        engEl.textContent = "Writing it down";
        setHint(note || "");
      } else if (state === "downloading") {
        micLook("busy", "Getting the voice model ready");
        engEl.textContent = "Getting the voice model ready";
        setHint(note || "First use only. You can type meanwhile.");
      } else if (state === "preparing") {
        micLook("busy", "Getting ready");
        engEl.textContent = "Getting ready";
        setHint("");
      } else if (state === "empty") {
        micLook("", "Start dictation");
        engEl.textContent = "Didn’t catch that";
        setHint(note || "Tap the mic and try again.");
      } else {   // idle
        micLook("", "Start dictation");
        engEl.textContent = "Tap to speak";
        setHint(note != null && note !== "" ? note : dlNote);
      }
    }
    var setState = paint;   // listen()'s onState and the other handlers call setState(...)
    function startRecTimer() {
      if (timerId || !recording) return;
      paint("recording");
      timerId = setInterval(function () { if (!recording) return; elapsed++; sinceFlush++; paint("recording"); }, 1000);
      if (!autoStopId) autoStopId = setTimeout(function () { if (recording) finishRecording(); }, maxRecMs());
    }
    function stopRecTimer() { if (timerId) { clearInterval(timerId); timerId = null; } if (autoStopId) { clearTimeout(autoStopId); autoStopId = null; } if (flushId) { clearInterval(flushId); flushId = null; } }
    // Map whatever the native engine reports into our display + timer.
    function onEngineState(s, engine) {
      s = String(s || "").toLowerCase();
      if (/download/.test(s)) { stopRecTimer(); paint("downloading", engine); }
      else if (/prepar|load|init/.test(s)) { stopRecTimer(); paint("preparing", engine); }
      else if (/transcrib|process|decod/.test(s)) { stopRecTimer(); if (lastState !== "transcribing") paint("transcribing", engine); }
      else if (/record|listen|captur|speak/.test(s)) { startRecTimer(); }
    }
    function finishRecording() {   // the doctor tapped the mic again, or the duration cap was reached
      if (!recording) return;
      recording = false; stopRecTimer(); if (fallbackId) { clearTimeout(fallbackId); fallbackId = null; }
      stop();
      if (activeMode === "record") {
        paint("transcribing");
        var w = decodeWaitMs(sinceFlush);
        txSoftId = setTimeout(function () { if (lastState === "transcribing") setHint("Longer recordings take a little more time."); }, w.soft);
        // Safety net only: the decode is NOT cancelled, so a transcript that lands later is still added.
        txGuardId = setTimeout(function () { if (lastState === "transcribing") paint("idle", null, "This is taking longer than usual. Your words will appear here when ready, or tap the mic to try again."); }, w.hard);
      } else { paint("idle"); }   // stream engines already delivered the text live
    }
    function append(t) {
      t = t ? String(t).trim() : "";
      if (!t) return false;
      base = ((base ? base + " " : "") + t).trim(); ta.value = base; refreshExtract();
      return true;
    }
    function errText(err, engine) {
      return (err === "mic-denied" || err === "mic-permission-denied") ? "Microphone access is off. Turn it on in Settings, StewardMD, Microphone." :
        (err === "recording-failure" || err === "transcription-failure") ? "Couldn’t start recording. Close other apps using the mic, then tap to try again." :
        err === "model-download-failed" ? "The voice model didn’t download. Tap to try again, or type." :
        err === "model-unpublished" ? "That language model isn’t available yet. Pick English or Auto." :
        (err === "model-corrupted" || err === "model-missing") ? "The voice model needs to download again. Tap to try again." :
        (err === "insufficient-storage" || err === "low-memory") ? "Not enough free space for the voice model. Free some space, or type." :
        err === "no-voice-engine" ? "Speech isn’t available on this device. You can type instead." :
        // stt-unavailable is emitted by listen(). Every code this file can emit names itself here: the
        // Rx pad used to keep a SECOND copy of this mapping, and two copies drift.
        err === "stt-unavailable" ? "Dictation isn’t available on this build of the app." :
        err === "stt-unavailable-ondevice" ? "This phone can't recognise speech without sending the audio off the device. Pick a language to use the on-device voice model, or type." :
        // Local answer engine selected: audio may not go to a cloud transcriber (2026-09-11).
        err === "stt-unavailable-local" ? "Cloud dictation is off while the on-device answer engine is selected. Pick a language to use the on-device voice model, or switch the answer engine to MaiK Cloud in Settings." :
        err === "stt-fallback-exhausted" ? "Your dictation credits are used up. The on-device voice model is free and unlimited." :
        err === "stt-fallback-signin" ? "Sign in and verify your mobile number to use cloud dictation. The on-device voice model is free." :
        err === "stt-unavailable-offline" ? "No connection for cloud dictation. The on-device voice model works offline." :
        err === "clinical-unavailable" ? "The on-device voice model isn’t ready. Tap to speak with the " + noun + "’s own speech." :
        "Couldn’t capture audio. Tap to try again.";
    }

    recBtn.addEventListener("click", function () {
      if (recording) { finishRecording(); return; }
      if (lastState === "transcribing" || lastState === "preparing" || lastState === "downloading") return;
      setLangMenu(false);
      base = ta.value ? ta.value.trim() : "";
      recording = true; activeMode = null; elapsed = 0; sinceFlush = 0; flushing = live = false; clearTimers();
      var eng = engineFor();
      var wantModel = eng === "clinical" ? whisperModel(dictLang) : null;
      // A model this sheet is still downloading: wait for it rather than starting a second transfer.
      if (eng === "clinical" && !readyFor(dictLang) && _dlProm[wantModel]) {
        recording = false;
        paint("idle", null, dlNote || "Getting the voice model ready. You can type meanwhile.");
        return;
      }
      paint(eng === "clinical" ? "preparing" : "listening", "");
      updateDiag();
      try { console.info("[MaiK Scribe] " + diagText()); } catch (e) {}
      var handle = listen({
        engine: eng,                           // "fast" (stream) | "clinical" (on-device model, record→transcribe)
        language: dictLang,                    // en | auto | hi | te
        onPartial: function (t) { ta.value = (base ? base + " " : "") + t; refreshExtract(); },
        onFlush: function (t) { sinceFlush = 0; if (append(t)) ta.scrollTop = ta.scrollHeight; },  // written down while the mic stays open
        onFinal: function (t) {
          clearTimers(); recording = false;
          if (append(t)) paint("idle", null, "");
          else if (ta.value.trim()) paint("idle", null, "");
          else { refreshExtract(); paint("empty"); }
        },
        onDownloadProgress: function (p) { paint("downloading", null, Math.round((p || 0) * 100) + "%. First use only. You can type meanwhile."); },
        onError: function (err) {
          clearTimers(); recording = false;
          // The on-device model could not run for English: dictate with the phone's own speech instead.
          if (eng === "clinical" && dictLang === "en" && /clinical-unavailable|model-|insufficient-storage|low-memory/.test(String(err))) force = "fast";
          if (err === "clinical-unavailable") force = "fast";
          updateDiag(); paintDisc();
          paint("idle", null, errText(err, eng));
        },
        onState: onEngineState
      });
      activeMode = handle && handle.mode;   // 'record' (on-device model / server) | 'stream' (phone speech)
      if (!handle) { recording = false; if (lastState !== "idle") paint("idle"); return; }
      if (activeMode === "stream") paint("listening", handle.engine);
      else if (activeMode === "record") {
        // If the model is installed the native side starts capturing at once. This makes sure the doctor
        // sees "Recording" and the timer even if the engine reports no state (unless a download or
        // prepare state has taken over).
        fallbackId = setTimeout(function () {
          if (recording && !timerId && lastState !== "downloading" && lastState !== "transcribing") startRecTimer();
        }, 2000);
        if (typeof handle.flushLive === "function" && dictationLiveOn()) {
          flushing = live = true;
          flushId = setInterval(function () { if (recording && timerId) { try { handle.flushLive(); } catch (e) {} } }, 500);
        } else if (typeof handle.flush === "function" && scribeFlushOn()) {
          flushing = true;
          flushId = setInterval(function () { if (recording && timerId) { sinceFlush = 0; try { handle.flush(); } catch (e) {} } }, 20000);
        }
      }
    });

    extractBtn.addEventListener("click", function () {
      var transcript = ta.value.trim(); if (!transcript) return;
      stop(); recording = false; clearTimers(); setState("idle");
      if (target === "text") { if (opts.onText) { try { opts.onText(transcript); } catch (e) {} } close(); return; }
      extractBtn.disabled = true; extractBtn.textContent = "Extracting…";
      var catalog = (target === "reasoning" && window.DX && window.DX.findingCatalog) ? window.DX.findingCatalog() : null;
      (window.SMD_AI && window.SMD_AI.extract ? window.SMD_AI.extract(transcript, kind, catalog) : Promise.resolve({ error: "no-ai" }))
        .then(function (res) {
          extractBtn.textContent = "Extract & fill";
          if (!res || res.error) { reviewEl.innerHTML = '<div class="smdv-err">' + esc((res && res.message && (res.error === "LOCAL_CAPABILITY_REQUIRED" || res.error === "kb-only")) ? res.message : errMsg(res && res.error)) + '</div>'; extractBtn.disabled = false; return; }
          if (target === "reasoning") reviewReasoning(res, catalog, reviewEl, opts);
          else reviewIcu(res, kind, opts);
        });
    });
    try { recBtn.focus({ preventScroll: true }); } catch (e) {}
  }
  function errMsg(e) {
    if (e === "ai-off") return "AI is not available on this build.";
    if (e === "quota") return "AI usage limit reached. Try again later.";
    if (e === "server" || e === "no-ai") return "The extraction service is unavailable right now.";
    return "Couldn’t extract: " + (e || "unknown error");
  }

  /* --------- reasoning review: removable finding chips + unmatched --------- */
  function reviewReasoning(res, catalog, reviewEl, opts) {
    var labelOf = {}; (catalog || []).forEach(function (c) { labelOf[c.key] = c.label; });
    var keys = (res.findings || []).slice();
    var unmatched = res.unmatched || [];
    var pt = res.patient || null;
    if (!keys.length && !unmatched.length) { reviewEl.innerHTML = '<div class="smdv-err">No findings recognised. Try rephrasing, or add them by hand.</div>'; return; }
    function render() {
      var chips = keys.map(function (k) { return '<span class="smdv-chip" data-k="' + esc(k) + '">' + esc(labelOf[k] || k) + '<button class="smdv-chip-x" data-rm="' + esc(k) + '" aria-label="Remove ' + esc(labelOf[k] || k) + '">' + SV_ICON.close + '</button></span>'; }).join("");
      reviewEl.innerHTML =
        (pt && (pt.age || pt.sex) ? '<div class="smdv-pt">Patient: ' + esc([pt.age ? pt.age + "y" : "", pt.sex || ""].filter(Boolean).join(" ")) + '</div>' : "") +
        '<div class="smdv-rv-h">Findings heard (' + keys.length + '). Remove any that are wrong.</div>' +
        '<div class="smdv-chips">' + (chips || '<span class="smdv-muted">none</span>') + '</div>' +
        (unmatched.length ? '<div class="smdv-rv-h">Heard but not matched, add by hand if needed:</div><div class="smdv-unm">' + unmatched.map(function (u) { return '<span class="smdv-unmatched">' + esc(u) + '</span>'; }).join("") + '</div>' : "") +
        '<button class="smdv-apply" id="smdvApply"' + (keys.length ? "" : " disabled") + '>Add ' + keys.length + ' finding' + (keys.length === 1 ? "" : "s") + ' to reasoning</button>';
      [].forEach.call(reviewEl.querySelectorAll("[data-rm]"), function (b) { b.addEventListener("click", function () { var k = b.getAttribute("data-rm"); keys = keys.filter(function (x) { return x !== k; }); render(); }); });
      var ap = reviewEl.querySelector("#smdvApply");
      if (ap) ap.addEventListener("click", function () {
        var added = (window.DX && window.DX.addFindings) ? window.DX.addFindings(keys) : 0;
        if (opts && opts.onApply) { try { opts.onApply(keys, pt); } catch (e) {} }
        close();
        try { (window.toast || function () {})("Added " + added + " finding" + (added === 1 ? "" : "s") + ". Differential updated."); } catch (e) {}
      });
    }
    render();
  }

  /* --------- ICU review: hand extracted fields to the ICU review sheet --------- */
  function reviewIcu(res, kind, opts) {
    var fields = res.fields || {};
    if (!Object.keys(fields).length) { var rv = root && root.querySelector("#smdvReview"); if (rv) rv.innerHTML = '<div class="smdv-err">No values recognised for this category. Try again or type them in.</div>'; return; }
    close();
    if (window.ICU && typeof window.ICU.reviewVoice === "function") window.ICU.reviewVoice(fields, kind);
    else if (opts && opts.onApply) opts.onApply(fields, kind);
    else try { (window.toast || function () {})("Voice values captured. Open the ICU dashboard to review."); } catch (e) {}
  }

  /* ------------------------------ styles ------------------------------- */
  function injectCSS() {
    if (document.getElementById("smdv-css")) return;
    var s = document.createElement("style"); s.id = "smdv-css";
    s.textContent = [
      // MaiK Scribe sheet: calm, classic, few controls (owner 2026-12-16). Its own colour tokens, so the
      // app's theme variables cannot repaint it into the old look; dark mode is set below.
      ".smdv{position:fixed;inset:0;z-index:17000;font-family:var(--sans,-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,system-ui,sans-serif);opacity:0;transition:opacity .22s ease;pointer-events:none;-webkit-tap-highlight-color:transparent}",
      ".smdv.on{opacity:1;pointer-events:auto}",
      ".smdv-scrim{position:absolute;inset:0;background:rgba(12,14,16,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}",
      ".smdv-sheet{--sv-bg:#fbfaf7;--sv-card:#ffffff;--sv-ink:#1c1b19;--sv-sub:#6b6965;--sv-hair:rgba(28,27,25,.12);--sv-hair2:rgba(28,27,25,.06);--sv-accent:#0f766e;--sv-accent-ink:#ffffff;--sv-accent-text:#0f766e;--sv-live:#b42318;--sv-serif:Georgia,'Iowan Old Style','Times New Roman',serif;" +
        "position:absolute;left:0;right:0;bottom:0;margin:0 auto;max-width:640px;box-sizing:border-box;max-height:92vh;max-height:92dvh;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:var(--sv-bg);color:var(--sv-ink);border-radius:22px 22px 0 0;padding:8px 22px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -1px 0 var(--sv-hair),0 -18px 48px rgba(0,0,0,.18);transform:translateY(24px);transition:transform .28s cubic-bezier(.2,.8,.2,1)}",
      ".smdv.on .smdv-sheet{transform:none}",
      "@media (min-width:700px){.smdv-sheet{bottom:max(24px,env(safe-area-inset-bottom));border-radius:22px;padding-bottom:22px;box-shadow:0 0 0 .5px var(--sv-hair),0 24px 64px rgba(0,0,0,.22)}.smdv-grab{display:none}}",
      ".smdv-grab{width:36px;height:5px;border-radius:3px;background:var(--sv-hair);margin:2px auto 8px}",
      ".smdv-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
      ".smdv-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:6px}",
      ".smdv-ttl{margin:0;font:400 23px/1.2 var(--sv-serif);letter-spacing:-.005em;color:var(--sv-ink)}",
      ".smdv-x{position:relative;flex:0 0 auto;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:0;border-radius:50%;background:var(--sv-hair2);color:var(--sv-sub);cursor:pointer;padding:0}",
      ".smdv-x::after{content:'';position:absolute;inset:-6px}",
      ".smdv-x svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}",
      ".smdv-sub{margin:6px 0 0;font:400 14.5px/1.45 var(--sans);color:var(--sv-sub)}",
      ".smdv-kinds{display:flex;margin:16px 0 0;padding:2px;border-radius:10px;background:var(--sv-hair2);box-shadow:inset 0 0 0 .5px var(--sv-hair)}",
      ".smdv-kind{flex:1 1 0;min-width:0;min-height:36px;border:0;border-radius:8px;background:none;color:var(--sv-ink);font:500 13.5px var(--sans);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px;transition:background-color .18s ease}",
      ".smdv-kind.on{background:var(--sv-card);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.04)}",
      ".smdv-stage{display:flex;flex-direction:column;align-items:center;padding:22px 0 16px}",
      ".smdv-mic{position:relative;width:76px;height:76px;border:0;border-radius:50%;background:var(--sv-accent);color:var(--sv-accent-ink);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;box-shadow:0 1px 2px rgba(0,0,0,.12),0 8px 22px -8px rgba(15,118,110,.55);transition:transform .15s ease,background-color .2s ease}",
      ".smdv-mic:active{transform:scale(.96)}",
      ".smdv-mic:focus-visible{outline:2px solid var(--sv-accent);outline-offset:4px}",
      ".smdv-mic svg{width:30px;height:30px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}",
      ".smdv-mic svg .smdv-fill{fill:currentColor;stroke:none}",
      ".smdv-mic.live{background:var(--sv-live);box-shadow:0 1px 2px rgba(0,0,0,.12),0 8px 22px -8px rgba(180,35,24,.6)}",
      ".smdv-mic.live::before{content:'';position:absolute;inset:-7px;border-radius:50%;border:1.5px solid var(--sv-live);opacity:0;animation:smdvring 1.6s ease-out infinite}",
      "@keyframes smdvring{0%{transform:scale(.92);opacity:.55}100%{transform:scale(1.22);opacity:0}}",
      ".smdv-mic.busy{background:var(--sv-card);color:var(--sv-sub);box-shadow:0 0 0 .5px var(--sv-hair);cursor:default}",
      ".smdv-mic:disabled{opacity:1}",
      ".smdv-arc{position:absolute;inset:-5px;border-radius:50%;border:1.5px solid transparent;pointer-events:none}",
      ".smdv-mic.busy .smdv-arc{border-top-color:var(--sv-accent);animation:smdvspin 1s linear infinite}",
      "@keyframes smdvspin{to{transform:rotate(360deg)}}",
      ".smdv-status{margin-top:14px;font:400 18px/1.3 var(--sv-serif);color:var(--sv-ink);text-align:center;font-variant-numeric:tabular-nums}",
      ".smdv-hint{margin-top:4px;min-height:19px;max-width:440px;font:400 13px/1.45 var(--sans);color:var(--sv-sub);text-align:center}",
      "@media (prefers-reduced-motion:reduce){.smdv,.smdv-sheet,.smdv-mic{transition:none!important}.smdv-mic.live::before{animation:none!important;opacity:.4}.smdv-mic.busy .smdv-arc{animation-duration:3s!important}}",
      ".smdv-ta{display:block;width:100%;box-sizing:border-box;min-height:104px;border:0;border-radius:14px;padding:13px 15px;font:400 16px/1.5 var(--sans);background:var(--sv-card);color:var(--sv-ink);box-shadow:inset 0 0 0 .5px var(--sv-hair),0 1px 2px rgba(0,0,0,.03);resize:vertical;outline:none;-webkit-appearance:none;appearance:none}",
      ".smdv-ta::placeholder{color:var(--sv-sub);opacity:.75}",
      ".smdv-ta:focus{box-shadow:inset 0 0 0 1.5px var(--sv-accent)}",
      ".smdv-langs{display:flex;margin:12px 0 0;padding:2px;border-radius:10px;background:var(--sv-hair2);box-shadow:inset 0 0 0 .5px var(--sv-hair)}",
      ".smdv-models{flex-wrap:wrap}",
      ".smdv-langs[hidden]{display:none}",
      ".smdv-lang{flex:1 1 0;min-width:0;min-height:36px;border:0;border-radius:8px;background:none;color:var(--sv-ink);font:500 14px var(--sans);cursor:pointer;padding:0 4px;white-space:nowrap}",
      ".smdv-models .smdv-lang{flex:1 1 auto;padding:0 10px}",
      ".smdv-lang.on{background:var(--sv-card);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.04)}",
      ".smdv-opts{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:8px}",
      ".smdv-modelbtn{margin-left:auto;padding:0 2px 0 6px}",
      ".smdv-ft{display:flex;align-items:center;gap:12px;margin-top:10px}",
      ".smdv-langbtn{display:inline-flex;align-items:center;gap:3px;min-height:44px;padding:0 6px 0 2px;border:0;background:none;color:var(--sv-sub);font:500 15px var(--sans);cursor:pointer;white-space:nowrap}",
      ".smdv-langbtn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .18s ease}",
      ".smdv-langbtn[aria-expanded='true'] svg{transform:rotate(180deg)}",
      ".smdv-extract{flex:1 1 auto;width:100%;min-width:148px;min-height:46px;padding:0 24px;border:0;border-radius:999px;background:var(--sv-accent);color:var(--sv-accent-ink);font:600 15.5px var(--sans);letter-spacing:.005em;cursor:pointer;transition:opacity .2s ease,transform .15s ease}",
      ".smdv-extract:active{transform:scale(.98)}",
      ".smdv-extract:disabled{opacity:.38;cursor:default;transform:none}",
      ".smdv-disc{margin:14px 0 0;padding-top:12px;border-top:.5px solid var(--sv-hair);font:400 12.5px/1.5 var(--sans);color:var(--sv-sub)}",
      ".smdv-review{margin-top:6px}",
      ".smdv-review:empty{display:none}",
      ".smdv-err{margin-top:10px;background:rgba(180,35,24,.07);box-shadow:inset 0 0 0 .5px rgba(180,35,24,.3);color:var(--sv-live);border-radius:12px;padding:11px 13px;font:500 13.5px/1.5 var(--sans)}",
      ".smdv-rv-h{font:600 13.5px var(--sans);color:var(--sv-ink);margin:14px 0 8px}",
      ".smdv-pt{font:600 13.5px var(--sans);color:var(--sv-accent-text);margin-top:12px}",
      ".smdv-chips{display:flex;flex-wrap:wrap;gap:7px}",
      ".smdv-chip{display:inline-flex;align-items:center;gap:4px;background:var(--sv-card);color:var(--sv-ink);box-shadow:inset 0 0 0 .5px var(--sv-hair);border-radius:999px;padding:4px 4px 4px 12px;font:500 13.5px var(--sans)}",
      ".smdv-chip-x{position:relative;display:flex;align-items:center;justify-content:center;border:0;background:var(--sv-hair2);color:var(--sv-sub);width:24px;height:24px;border-radius:50%;cursor:pointer;padding:0}",
      ".smdv-chip-x::after{content:'';position:absolute;inset:-8px}",
      ".smdv-chip-x svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}",
      ".smdv-unm{display:flex;flex-wrap:wrap;gap:6px}",
      ".smdv-unmatched{background:transparent;border:1px dashed var(--sv-hair);color:var(--sv-sub);border-radius:8px;padding:4px 9px;font:500 12.5px var(--sans)}",
      ".smdv-muted{color:var(--sv-sub);font:500 13px var(--sans)}",
      ".smdv-apply{width:100%;min-height:48px;margin-top:14px;border:0;border-radius:999px;background:var(--sv-accent);color:var(--sv-accent-ink);font:600 15.5px var(--sans);cursor:pointer}",
      ".smdv-apply:disabled{opacity:.38;cursor:default}",
      "body:is(.dark,.v3-dark) .smdv-sheet{--sv-bg:#15181b;--sv-card:#1d2125;--sv-ink:#eceae6;--sv-sub:#9c9a95;--sv-hair:rgba(255,255,255,.14);--sv-hair2:rgba(255,255,255,.07);--sv-accent:#0f766e;--sv-accent-ink:#ffffff;--sv-accent-text:#5ec2b3;--sv-live:#e5484d;box-shadow:0 -1px 0 var(--sv-hair),0 -18px 48px rgba(0,0,0,.5)}",
      "body:is(.dark,.v3-dark) .smdv-scrim{background:rgba(0,0,0,.6)}",
      "body:is(.dark,.v3-dark) .smdv-kind.on,body:is(.dark,.v3-dark) .smdv-lang.on{background:#3a3f45;box-shadow:none}",
      "body:is(.dark,.v3-dark) .smdv-mic.busy{background:var(--sv-card)}",
      "body:is(.dark,.v3-dark) .smdv-err{background:rgba(229,72,77,.12);box-shadow:inset 0 0 0 .5px rgba(229,72,77,.4);color:#ff8a8d}",
      // Settings dashboard (sidebar) — glass-card, StewardVoice-branded
      ".smdv-ms{font:600 12.5px var(--sans)}",
      ".smdv-ms-note{font:600 12px var(--sans);color:var(--slate-soft,#64748b);padding:10px 12px;border:1px dashed var(--line,#cbd5e1);border-radius:12px;text-align:center}",
      ".smdv-ms-sub{font:600 12px var(--sans);color:var(--slate-soft,#64748b);margin-bottom:10px}.smdv-ms-sub em{font-style:italic;color:var(--slate-soft,#94a3b8)}",
      ".smdv-ms-tiers{display:flex;gap:6px;margin-bottom:12px}",
      ".smdv-ms-tier{flex:1;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--slate,#475569);font:800 11.5px var(--sans);letter-spacing:.03em;padding:7px 6px;border-radius:999px;cursor:pointer;transition:all .15s}",
      ".smdv-ms-tier.on{background:var(--teal,#0f766e);color:#fff;border-color:var(--teal,#0f766e);box-shadow:0 4px 16px -4px var(--teal,#0f766e)}",
      ".smdv-ms-models{display:flex;flex-direction:column;gap:10px}",
      // Categorised model groups. <details> needs a stylesheet for the marker and [open] state.
      ".smdv-grp{border:1px solid var(--line,#e2e8f0);border-radius:12px;overflow:hidden;background:var(--panel,#fff)}",
      ".smdv-grp>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--paper,#f6f7f5)}",
      ".smdv-grp>summary::-webkit-details-marker{display:none}.smdv-grp>summary::marker{content:''}",
      ".smdv-grp>summary:focus-visible{outline:2px solid var(--teal,#0f766e);outline-offset:-2px}",
      ".smdv-grp-cv{display:inline-block;color:var(--slate-soft,#64748b);font-size:10px;transition:transform .15s ease}",
      ".smdv-grp[open]>summary .smdv-grp-cv{transform:rotate(90deg)}",
      ".smdv-grp-tx{flex:1;min-width:0;font:700 12.5px/1.3 var(--sans);color:var(--ink,#0f172a)}",
      ".smdv-grp-nt{display:block;font:500 11px/1.4 var(--sans);color:var(--slate-soft,#64748b);margin-top:2px}",
      ".smdv-grp-badge{flex:0 0 auto;font:700 9.5px/1 var(--sans);color:var(--teal,#0f766e);background:var(--panel,#fff);border:1px solid var(--teal,#0f766e);border-radius:999px;padding:3px 7px}",
      ".smdv-grp>.smdv-card{border:0;border-top:1px solid var(--line,#e2e8f0);border-radius:0}",
      ".smdv-ms-used{font:600 10.5px/1.4 var(--sans);color:var(--slate-soft,#64748b);padding:0 12px 9px}",
      ".smdv-ms-now{color:var(--teal,#0f766e)}",
      ".smdv-card{border:1px solid var(--line,#e2e8f0);border-radius:14px;padding:13px;background:linear-gradient(180deg,var(--bg,#f8fafc) 0%,var(--panel,#fff) 100%)}",
      ".smdv-card.installed{border-color:var(--teal,#0f766e)}",
      ".smdv-card-top{display:flex;align-items:flex-start;gap:10px}",
      ".smdv-card-info{flex:1;min-width:0}",
      ".smdv-card-t{font:700 13.5px var(--sans);color:var(--ink,#0f172a)}",
      ".smdv-card-s{font:600 11px var(--sans);color:var(--slate-soft,#64748b);margin-top:3px}",
      ".smdv-card-tag{color:var(--teal,#0f766e);font-weight:700}",
      ".smdv-st.off{color:#c2410c}.smdv-st.ok{color:var(--teal,#0f766e)}.smdv-st.dl{color:var(--slate,#475569)}.smdv-st.no{color:var(--slate-soft,#64748b);font-weight:500}",
      ".smdv-card-btn{flex:none;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--teal,#0f766e);cursor:pointer}",
      ".smdv-card-btn svg{width:18px;height:18px}",
      ".smdv-card-btn.del{color:#c2410c;border-color:#f0c9b4}",
      ".smdv-prog{display:flex;align-items:center;gap:9px;margin-top:11px}",
      ".smdv-pct{font:700 10.5px ui-monospace,Menlo,monospace;color:var(--slate,#475569);background:var(--bg,#f1f5f9);padding:2px 6px;border-radius:6px;min-width:38px;text-align:center}",
      ".smdv-prog-track{flex:1;height:5px;background:var(--line,#e2e8f0);border-radius:999px;overflow:hidden}",
      ".smdv-prog-track>i{display:block;height:100%;width:0;background:var(--teal,#0f766e);border-radius:999px;box-shadow:0 0 10px var(--teal,#0f766e);transition:width .25s}",
      ".smdv-ms-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}",
      ".smdv-ms-hint{font:600 11px/1.5 var(--sans);color:var(--slate-soft,#64748b)}",
      ".smdv-ms-off{border:none;background:none;color:var(--slate-soft,#94a3b8);font:700 11px var(--sans);text-decoration:underline;text-underline-offset:2px;cursor:pointer;flex:none}",
      ".smdv-mini-card .smdv-card-btn{min-width:44px;min-height:44px;transition:transform 140ms cubic-bezier(0.23,1,0.32,1)}",
      ".smdv-mini-card .smdv-card-btn:active{transform:scale(0.97)}",
      ".smdv-mini-card .smdv-card-btn:disabled{cursor:not-allowed;opacity:.6}",
      ".smdv-mini-card .smdv-card-btn:focus-visible,.smdv-mini-switch:focus-visible{outline:2px solid var(--teal,#0f766e);outline-offset:2px}",
      ".smdv-mini-card .smdv-pct{font-variant-numeric:tabular-nums}",
      ".smdv-mini-card .smdv-prog-track>i{box-shadow:none}",
      ".smdv-mini-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#e2e8f0)}",
      ".smdv-mini-switch{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 12px;border-radius:10px;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--ink,#0f172a);font:600 13px var(--sans);cursor:pointer;transition:transform 140ms cubic-bezier(0.23,1,0.32,1)}",
      ".smdv-mini-switch:active{transform:scale(0.97)}",
      ".smdv-mini-switch[aria-checked='true']{border-color:var(--teal,#0f766e)}",
      ".smdv-mini-track{position:relative;width:32px;height:18px;border-radius:999px;background:var(--slate-soft,#64748b);flex:none}",
      ".smdv-mini-switch[aria-checked='true'] .smdv-mini-track{background:var(--teal,#0f766e)}",
      ".smdv-mini-track>i{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:transform 140ms cubic-bezier(0.23,1,0.32,1)}",
      ".smdv-mini-switch[aria-checked='true'] .smdv-mini-track>i{transform:translateX(14px)}",
      ".smdv-mini-state{font:700 12px var(--sans);color:var(--slate-soft,#475569)}",
      ".smdv-mini-switch[aria-checked='true'] .smdv-mini-state{color:var(--teal,#0f766e)}",
      "@media (hover:hover) and (pointer:fine){.smdv-mini-card .smdv-card-btn:hover,.smdv-mini-switch:hover{border-color:var(--teal,#0f766e)}}",
      "@media (prefers-reduced-motion:reduce){.smdv-mini-card .smdv-card-btn,.smdv-mini-switch,.smdv-mini-track>i{transition:none!important}}"
    ].join("");
    (document.head || document.documentElement).appendChild(s);
  }

  // ── MaiK Scribe · Voice-model dashboard (rendered in the sidebar Settings ▸ Advanced block).
  // Lets the clinician enable tiers, pick Base/Pro/Ultimate, and DOWNLOAD/DELETE each on-device model
  // with a progress %, so first use doesn't depend on dictating (and never needs a dev console). ──
  var MINI_CREDITS = "Voice training credits: SraVaani by ARTPARK, IISc (MIT); FastConformer base by NVIDIA NeMo (Apache-2.0); Whisper by OpenAI; Telugu model by vasista22; recordings from Eka Care, Mozilla Common Voice, Fareez OSCE, and PriMock57, AI4Bharat NPTEL the IndicVoices, Kathbath, Rasa and Rural Women sets by AI4Bharat, ReSpin by IISc, and Hinglish by agarwalayushi (CC BY 4.0); Spoken Tutorial health lessons, IIT Bombay (CC BY-SA 4.0).";
  function modelSettingsHTML() {
    injectCSS();   // the dashboard lives in the sidebar (dialog never opened) — ensure its styles exist
    var hasW = whisperPluginPresent();
    var on = tiersFlagOn(), choice = tierChoice(), noun = deviceNoun();
    var picker = !hasW ? "" : isAndroidNative()
      ? '<div class="smdv-ms-hint smdv-ms-auto" data-smdv-ms-auto>Chosen automatically for this ' + noun + '.</div>'
      : '<div class="smdv-ms-tiers" role="radiogroup" aria-label="Voice model">' +
          [["auto", "Automatic"], ["base", "Standard"], ["ultimate", "Best"]].map(function (t) {
            var sel = on && choice === t[0];
            return '<button type="button" role="radio" aria-checked="' + sel + '" class="smdv-ms-tier' + (sel ? " on" : "") + '" data-smdv-ms-tier="' + t[0] + '">' + t[1] + "</button>";
          }).join("") +
        '</div><div class="smdv-ms-hint smdv-ms-auto" data-smdv-ms-auto>' + esc(tierLine()) + '</div>';
    return '<div class="smdv-ms" data-smdv-ms>' +
      '<div class="smdv-ms-sub">Downloaded on this ' + noun + '</div><div class="smdv-ms-have" data-smdv-ms-have><div class="smdv-ms-note">Checking…</div></div>' +
      '<div class="smdv-ms-sub">Mai-Voice Mini <em>· Live streaming, 5 Indian languages</em></div><div data-smdv-ms-mini></div>' +
      (v2Api() ? '<div class="smdv-ms-sub">Mai-Voice V2 Live <em>· Live streaming, 5 Indian languages, more accurate</em></div><div data-smdv-ms-v2></div>' : "") +
      (hasW
        ? '<div class="smdv-ms-sub">Hands-free quiz <em>· listens for A to D, next, repeat</em></div><div data-smdv-ms-prep></div>' +
          '<div class="smdv-ms-sub">Multilingual voice <em>· English · Hindi · Telugu</em></div>' +
          picker +
          '<div class="smdv-ms-models" data-smdv-ms-models></div>'
        : '<div class="smdv-ms-note">Additional StewardVoice models are available in the iOS app.</div>') +
      '<div class="smdv-ms-foot" data-smdv-ms-foot></div>' +
    '</div>';
  }
  // The Settings choice: "auto" unless a tier was picked by hand.
  function tierChoice() {
    if (!tierManual()) return "auto";
    try { return localStorage.getItem("smd_voice_tier") === "ultimate" ? "ultimate" : "base"; } catch (e) { return "base"; }
  }
  // The sheet's model button: the same choice as Settings, saved the same way.
  var MODEL_CHOICES = [["auto", "Automatic"], ["base", "Standard"], ["ultimate", "Best"]];
  function sheetModelChoices(hasW, android) {
    var live = (miniApi() ? [["mini", "Mini"]] : []).concat(v2Api() ? [["v2", "V2 Live"]] : []);
    if (hasW && !android) return MODEL_CHOICES.concat(live);
    return live.length ? [["auto", "Standard"]].concat(live) : [];
  }
  function sheetTierChoice() { return livePick() ? livePick().id : (tiersFlagOn() ? tierChoice() : "base"); }
  function setSheetTier(t) {
    if (LIVE[t]) { LIVE[t].use(true); return; }
    setMiniUse(false);
    try {
      localStorage.setItem("smd_voice_tiers", "1");
      if (t === "auto") localStorage.setItem(TIER_MODE_KEY, "auto");
      else { localStorage.setItem(TIER_MODE_KEY, "manual"); localStorage.setItem("smd_voice_tier", t === "ultimate" ? "ultimate" : "base"); }
    } catch (e) {}
  }
  // What the button says: the model in use, and "Auto" when the device chose it.
  function modelLabel() {
    if (livePick()) return livePick().name;
    var name = tiersFlagOn() && voiceTier() === "ultimate" ? "Best" : "Standard";
    return tiersFlagOn() && !tierManual() ? "Auto · " + name : name;
  }
  function tierLine() {
    var noun = deviceNoun(), name = voiceTier() === "ultimate" ? "Best" : "Standard";
    if (!tiersFlagOn()) return "Multilingual voice is off.";
    return tierManual() ? name + ", chosen by you. Tap Automatic to let the app choose."
      : name + ", chosen automatically for this " + noun + ".";
  }
  // Which voice models are mid-download. Module scope on purpose: renderModels() rebuilds the cards,
  // so per-card state cannot be trusted to remember an in-flight transfer.
  var _dlInFlight = {};

  function wireModelSettings(container) {
    if (!container) return;
    injectCSS();
    var box = container.querySelector("[data-smdv-ms]"); if (!box) return;
    var modelsEl = box.querySelector("[data-smdv-ms-models]");
    var footEl = box.querySelector("[data-smdv-ms-foot]");
    var N = window.SMD_NATIVE;
    function card(key) {
      var m = MODEL_META[key] || { label: key, tag: "", mb: "?" };
      return '<div class="smdv-card" data-key="' + key + '">' +
        '<div class="smdv-card-top">' +
          '<div class="smdv-card-info"><div class="smdv-card-t">' + m.label + '</div>' +
            '<div class="smdv-card-s">' + (m.tag ? '<span class="smdv-card-tag">' + m.tag + '</span> · ' : "") + '~' + m.mb + ' MB · <b data-st class="smdv-st">checking…</b></div></div>' +
          '<button class="smdv-card-btn dl" data-dl aria-label="Download">' + vcIco("download") + '</button>' +
          '<button class="smdv-card-btn del" data-del aria-label="Delete" style="display:none">' + vcIco("trash") + '</button>' +
        '</div>' +
        '<div class="smdv-prog" data-prog style="display:none"><span class="smdv-pct" data-pct>0%</span><div class="smdv-prog-track"><i data-fill></i></div></div>' +
      '</div>';
    }
    function refreshStatus(key) {
      [].forEach.call(box.querySelectorAll('.smdv-card[data-key="' + key + '"]'), function (el) { refreshCard(el, key); });
    }
    function refreshCard(el, key) {
      var st = el.querySelector("[data-st]"), dl = el.querySelector("[data-dl]"), del = el.querySelector("[data-del]"), prog = el.querySelector("[data-prog]");
      if (!(N && N.whisperModelInstalled)) { st.textContent = "Native app only"; st.className = "smdv-st"; dl.style.display = "none"; return; }
      N.whisperModelInstalled(key).then(function (r) {
        var ok = r && r.installed;
        // "Not downloaded" in quiet grey: it is a choice, not an error (owner 2026-12-16: red "Not installed" on every card read as broken).
        var upd = ok && r.update;   // works as it is, but a better file is out
        st.textContent = upd ? "Update available" : ok ? "Installed" : "Not downloaded"; st.className = "smdv-st " + (ok ? "ok" : "no");
        dl.setAttribute("aria-label", upd ? "Update" : "Download"); dl.style.display = ok && !upd ? "none" : ""; del.style.display = ok ? "" : "none";
        prog.style.display = "none"; el.classList.toggle("installed", !!ok);
      }).catch(function () { st.textContent = "Status unavailable"; });
    }
    var haveEl = box.querySelector("[data-smdv-ms-have]"), prepEl = box.querySelector("[data-smdv-ms-prep]"), miniEl = box.querySelector("[data-smdv-ms-mini]"), v2El = box.querySelector("[data-smdv-ms-v2]");
    var NV_KEY = "prep_voice_have_phonon";   // set by prep-voice.js once the PrepNucleus natural voice is saved
    function nvHave() { try { return localStorage.getItem(NV_KEY) === "1"; } catch (e) { return false; } }
    function miniCardHTML(installed, L) {
      L = L || LIVE.mini;
      var M = L.api(), use = installed && L.using();
      var stText = !M ? "Unavailable on this build" : installed ? "Installed" : "Not downloaded";
      var stCls = !M ? "smdv-st" : installed ? "smdv-st ok" : "smdv-st no";
      return '<div class="smdv-card smdv-mini-card' + (installed ? " installed" : "") + '" data-mini="' + L.id + '" data-key="' + L.key + '">' +
        '<div class="smdv-card-top">' +
          '<div class="smdv-card-info"><div class="smdv-card-t">' + L.name + '</div>' +
            '<div class="smdv-card-s"><span class="smdv-card-tag">' + L.tag + '</span> · ~' + L.mb + ' MB · <b data-st class="' + stCls + '">' + stText + '</b></div></div>' +
          (installed
            ? '<button type="button" class="smdv-card-btn del" data-mini-del aria-label="Delete ' + L.name + '">' + vcIco("trash") + '</button>'
            : (M ? '<button type="button" class="smdv-card-btn dl" data-mini-dl aria-label="Download ' + L.name + '">' + vcIco("download") + '</button>' : "")) +
        '</div>' +
        '<div class="smdv-prog" data-prog style="display:none"><span class="smdv-pct" data-pct>0%</span><div class="smdv-prog-track"><i data-fill></i></div></div>' +
        (installed
          ? '<div class="smdv-mini-actions">' +
              '<button type="button" role="switch" aria-checked="' + (use ? "true" : "false") + '" class="smdv-mini-switch" data-mini-use>' +
                '<span>Use for dictation</span>' +
                '<span class="smdv-mini-track" aria-hidden="true"><i></i></span>' +
                '<span class="smdv-mini-state">' + (use ? "On" : "Off") + '</span>' +
              '</button>' +
            '</div>'
          : "") +
      '</div>';
    }
    function renderMini() {
      if (v2El) { v2El.innerHTML = miniCardHTML(_v2Ready, LIVE.v2); checkV2().then(function (ok) { if (v2El.isConnected !== false) v2El.innerHTML = miniCardHTML(ok, LIVE.v2); }); }
      if (!miniEl) return;
      var M = miniApi();
      if (!(M && M.isInstalled)) { miniEl.innerHTML = miniCardHTML(false); return; }
      miniEl.innerHTML = miniCardHTML(_miniReady);
      M.isInstalled().then(function (ok) {
        _miniReady = !!ok;
        if (!ok && miniUseOn()) setMiniUse(false);
        if (miniEl.isConnected !== false) miniEl.innerHTML = miniCardHTML(_miniReady);
      }, function () {
        if (miniEl.isConnected !== false) miniEl.innerHTML = miniCardHTML(false);
      });
    }
    function nvCard() {
      var have = nvHave();
      return '<div class="smdv-card' + (have ? " installed" : "") + '" data-nv="1"><div class="smdv-card-top"><div class="smdv-card-info"><div class="smdv-card-t">Natural reading voice</div>' +
        '<div class="smdv-card-s"><span class="smdv-card-tag">Read aloud</span> · ~65 MB · <b class="smdv-st ' + (have ? "ok" : "no") + '">' + (have ? "Installed" : "Downloads when Voice mode starts") + "</b></div></div>" +
        (have ? '<button class="smdv-card-btn del" data-delnv aria-label="Delete">' + vcIco("trash") + "</button>" : "") + "</div></div>";
    }
    // Every model on the phone, whatever list it belongs to, with its size and a delete button.
    function renderHave() {
      if (!haveEl) return;
      var keys = Object.keys(MODEL_META).filter(function (k) { return !MODEL_META[k].mini; });
      var M = miniApi();
      var miniCheck = (M && M.isInstalled) ? M.isInstalled().catch(function () { return false; }) : Promise.resolve(false);
      Promise.all([miniCheck, checkV2()].concat(keys.map(function (k) { return N && N.whisperModelInstalled ? N.whisperModelInstalled(k).catch(function () { return {}; }) : Promise.resolve({}); }))).then(function (rs) {
        var miniOk = !!rs[0], v2Ok = !!rs[1]; _miniReady = miniOk;
        var wRs = rs.slice(2);
        var on = keys.filter(function (k, i) { return wRs[i] && wRs[i].installed; });
        var mb = on.reduce(function (t, k) { return t + (MODEL_META[k].mb || 0); }, 0) + (miniOk ? 134 : 0) + (v2Ok ? 260 : 0) + (nvHave() ? 65 : 0);
        haveEl.innerHTML = (on.length || miniOk || v2Ok || nvHave() ? (v2Ok ? miniCardHTML(true, LIVE.v2) : "") + (miniOk ? miniCardHTML(true) : "") + on.map(card).join("") + (nvHave() ? nvCard() : "") + '<div class="smdv-ms-used">About ' + mb + " MB in all</div>"
          : '<div class="smdv-ms-note">No voice models downloaded yet.</div>');
        on.forEach(refreshStatus);
      });
    }
    function renderPrep() { if (prepEl) { prepEl.innerHTML = card("tiny-q5_1") + nvCard(); refreshStatus("tiny-q5_1"); } }
    /* CATEGORISED VOICE MODELS (owner, 2026-09-20: "voice model section make it well organised
     * rather than long page ... categorise and sub categorise ... without deleting any info").
     *
     * The tier selector above still decides which tier is ACTIVE - that is a setting and it stays.
     * What changes is the list below it: it used to show only the active tier's models, so the
     * other models existed but were unreachable without switching tiers first, and there was no way
     * to see what a tier would cost before choosing it. Every model is now listed under the job it
     * does, with the tiers that use it named on the row, so nothing is hidden and nothing is lost.
     *
     * Groups are derived from TIER_MODELS, not hand-written: a model added there appears here, and
     * the "used by" line cannot drift out of sync with the tiers.
     */
    var VOICE_GROUPS = [
      { key: "everyday", title: "Everyday dictation",
        note: "The default for ward rounds and clinic notes.",
        keys: [ONE_MODEL, EN_MED, "small-q8_0"] },
      { key: "accuracy", title: "Highest accuracy",
        note: "Bigger download, best on difficult audio and accents.",
        keys: [EN_MED_BIG, "large-v3-turbo-q5_0"] },
      { key: "language", title: "Language specialist",
        note: "Loaded alongside the main model when you dictate in this language.",
        keys: ["telugu-small-q8_0"] },
    ];
    /** Which tiers include this model, so a row states where it is used. */
    function tiersUsing(key) {
      return Object.keys(TIER_MODELS).filter(function (t) { return (TIER_MODELS[t] || []).indexOf(key) !== -1; });
    }

    function renderModels() {
      if (!modelsEl) {
        if (footEl) footEl.innerHTML = '<div class="smdv-ms-note">' + MINI_CREDITS + '</div>';
        return;
      }
      if (!tiersFlagOn()) {
        modelsEl.innerHTML = '<div class="smdv-ms-note">Tap Automatic above to turn on multilingual voice.</div>';
        footEl.innerHTML = ""; return;
      }
      var tier = voiceTier();
      // tierModels(), not TIER_MODELS directly: it hides a model whose weights are not published yet
      // (the Hindi specialist behind smd_voice_hi_model), so the settings screen can never offer a
      // download that would fail closed. Same reason `shown()` filters the group and Other lists.
      var activeKeys = tierModels(tier);
      var shown = modelShown;
      var placed = {}, blocks = VOICE_GROUPS.map(function (g) {
        var keys = g.keys.filter(function (k) { return MODEL_META[k] && shown(k); });
        keys.forEach(function (k) { placed[k] = 1; });
        return { g: g, keys: keys };
      });
      // Nothing may be dropped if TIER_MODELS gains a model no group claims.
      var rest = Object.keys(MODEL_META).filter(function (k) { return !MODEL_META[k].mini && !placed[k] && shown(k) && tiersUsing(k).length; });
      if (rest.length) blocks.push({ g: { key: "other", title: "Other models", note: "" }, keys: rest });

      modelsEl.innerHTML = blocks.filter(function (b) { return b.keys.length; }).map(function (b) {
        // Open the groups this tier actually uses; the rest stay collapsed but reachable.
        var inUse = b.keys.some(function (k) { return activeKeys.indexOf(k) !== -1; });
        var body = b.keys.map(function (k) {
          // One plain sentence (owner 2026-12-16). Tier names are gone from this screen: the device picks.
          var mine = activeKeys.indexOf(k) !== -1;
          return card(k) +
            '<div class="smdv-ms-used">' + (mine ? '<b class="smdv-ms-now">In use on this ' + deviceNoun() + '</b>' : "Not needed on this " + deviceNoun() + " right now") + '</div>';
        }).join("");
        return '<details class="smdv-grp"' + (inUse ? " open" : "") + '>' +
          '<summary>' +
            '<span class="smdv-grp-cv" aria-hidden="true">▸</span>' +
            '<span class="smdv-grp-tx">' + b.g.title +
              (b.g.note ? '<span class="smdv-grp-nt">' + b.g.note + '</span>' : "") + '</span>' +
            (inUse ? '<span class="smdv-grp-badge">in use</span>' : "") +
          '</summary>' + body + '</details>';
      }).join("");

      footEl.innerHTML = '<span class="smdv-ms-hint">Downloads once over Wi-Fi.</span><button class="smdv-ms-off" data-smdv-ms-off>Turn off</button>' +
        '<div class="smdv-ms-note">' + MINI_CREDITS + '</div>';
      // Status is fetched for EVERY listed model, not just the active tier's, so a collapsed group
      // already shows "Installed" when the clinician opens it.
      blocks.forEach(function (b) { b.keys.forEach(refreshStatus); });
    }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-smdv-ms-tier],[data-smdv-ms-off],[data-dl],[data-del],[data-delnv],[data-mini-dl],[data-mini-del],[data-mini-use]"); if (!b) return;
      var mel = b.closest(".smdv-card"), L = LIVE[mel && mel.getAttribute("data-mini")] || LIVE.mini;
      if (b.hasAttribute("data-mini-dl")) {
        var M = L.api();
        if (!(M && M.download)) { (window.toast || function () {})(L.name + " is unavailable on this build."); return; }
        var mprog = mel && mel.querySelector("[data-prog]"), mpct = mel && mel.querySelector("[data-pct]"), mfill = mel && mel.querySelector("[data-fill]"), mst = mel && mel.querySelector("[data-st]");
        b.style.display = "none";
        if (mprog) mprog.style.display = "";
        if (mst) { mst.textContent = "Downloading…"; mst.className = "smdv-st dl"; }
        M.download({ onProgress: function (p) { var v = Math.round((p || 0) * 100); if (mpct) mpct.textContent = v + "%"; if (mfill) mfill.style.width = v + "%"; } })
          .then(function () { L.ready(true); L.use(true); (window.toast || function () {})(L.name + " ready."); renderMini(); renderHave(); })
          .catch(function (err) {
            try { console.error("[" + L.name + "] download failed", err); } catch (e2) {}
            if (mprog) mprog.style.display = "none";
            b.style.display = "";
            var code = err && err.code;
            var msg = code === "storage-full" ? "Not enough storage. Free space and tap to retry"
              : (code === "sha256-mismatch" || code === "size-mismatch" || code === "bad-hash" || code === "bad-size") ? "File check failed. Tap to retry"
              : "Download failed. Check connection and tap to retry";
            if (mst) { mst.textContent = msg; mst.className = "smdv-st off"; }
          });
        return;
      }
      if (b.hasAttribute("data-mini-use")) {
        L.use(!L.using());
        renderMini(); renderHave();
        return;
      }
      if (b.hasAttribute("data-mini-del")) {
        var Md = L.api();
        if (!window.confirm("Delete " + L.name + " (~" + L.mb + " MB)? You can download it again anytime.")) return;
        if (Md && Md.remove) Md.remove().then(function () { L.ready(false); if (L.using()) L.use(false); renderMini(); renderHave(); (window.toast || function () {})(L.name + " removed."); }).catch(function () {});
        return;
      }
      var t = b.getAttribute("data-smdv-ms-tier");
      if (t) {   // a choice turns multilingual voice ON: Automatic follows the device, the others are fixed
        try {
          localStorage.setItem("smd_voice_tiers", "1");
          if (t === "auto") localStorage.setItem(TIER_MODE_KEY, "auto");
          else { localStorage.setItem(TIER_MODE_KEY, "manual"); localStorage.setItem("smd_voice_tier", t); }
        } catch (e2) {}
        [].forEach.call(box.querySelectorAll(".smdv-ms-tier"), function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
        paintAutoLine(); renderModels(); return;
      }
      if (b.hasAttribute("data-smdv-ms-off")) {
        try { localStorage.setItem("smd_voice_tiers", "0"); } catch (e2) {}
        [].forEach.call(box.querySelectorAll(".smdv-ms-tier"), function (x) { x.classList.remove("on"); x.setAttribute("aria-checked", "false"); });
        paintAutoLine(); renderModels(); return;
      }
      if (b.hasAttribute("data-delnv")) {
        if (!window.confirm("Delete the natural reading voice? Voice mode downloads it again when needed.")) return;
        var PV = window.PREP_VOICE;
        (PV && PV.remove ? PV.remove() : Promise.resolve(localStorage.removeItem(NV_KEY))).then(function () { (window.toast || function () {})("Natural voice removed."); renderHave(); renderPrep(); }, function () { renderHave(); renderPrep(); });
        return;
      }
      var el = b.closest(".smdv-card"); if (!el) return; var key = el.getAttribute("data-key");
      if (b.hasAttribute("data-dl")) {
        if (!(N && N.downloadWhisperModel)) { (window.toast || function () {})("Available in the app."); return; }
        // Guard against a SECOND transfer of the same model. The button is hidden below, but
        // renderModels() rebuilds the cards from scratch (on a tier change, or a status refresh) and
        // restores it mid-download - so the click itself has to check. The native downloader now
        // refuses duplicates too; this just avoids the pointless round trip and the confusing toast.
        // ensureModel() shares one transfer per model with the MaiK Scribe sheet, which may already be
        // fetching this model in the background: a second tap follows that transfer instead.
        var already = !!_dlInFlight[key];
        var prog = el.querySelector("[data-prog]"), pct = el.querySelector("[data-pct]"), fill = el.querySelector("[data-fill]"), st = el.querySelector("[data-st]");
        b.style.display = "none"; prog.style.display = ""; st.textContent = "Downloading…"; st.className = "smdv-st dl";
        if (already) (window.toast || function () {})("Already downloading this model.");
        ensureModel(key, function (p) { var v = Math.round((p || 0) * 100); pct.textContent = v + "%"; fill.style.width = v + "%"; })
          .then(function () { if (!already) (window.toast || function () {})("StewardVoice model ready."); refreshStatus(key); renderHave(); })
          .catch(function () { prog.style.display = "none"; b.style.display = ""; st.textContent = "Download failed. Tap to retry"; st.className = "smdv-st off"; });
        return;
      }
      if (b.hasAttribute("data-del")) {
        if (!window.confirm("Delete this StewardVoice model? It will re-download when needed.")) return;
        if (N && N.deleteWhisperModel) N.deleteWhisperModel(key).then(function () { refreshStatus(key); renderHave(); (window.toast || function () {})("Model removed."); }).catch(function () {});
        return;
      }
    });
    function paintAutoLine() { var a = box.querySelector("[data-smdv-ms-auto]"); if (a && !isAndroidNative()) a.textContent = tierLine(); }
    // The device's memory may be read after this screen first paints (cold start): repaint when it is.
    refreshDeviceTier().then(function () { if (box.isConnected) { paintAutoLine(); renderModels(); } }, function () {});
    renderModels(); renderPrep(); renderMini(); renderHave();
  }

  window.SMD_VOICE = { listen: listen, stop: stop, openDialog: openDialog, modelSettingsHTML: modelSettingsHTML, wireModelSettings: wireModelSettings,
    oneModelReady: function () { return _oneReady && oneModelOn(); },                // the model for every language is on the phone
    miniAvailable: function () { return !!(miniApi() && _miniReady); },
    miniUseOn: miniUseOn,
    setMiniUse: setMiniUse,
    checkMini: checkMini,
    // Mini and V2 Live side by side for the other screens: { api, check, using, use, ready, name, key, mb }.
    live: LIVE, livePick: livePick,
    // Fetch it in the background, only when this is Wi-Fi for sure. The recorder calls this after a consultation, never during one.
    prepareOneModel: function () {
      if (!whisperAvailable() || !oneModelOn() || !onWifiForSure()) return Promise.resolve(false);
      return checkOne().then(function (have) { return have || ensureModel(ONE_MODEL).then(function () { return _oneReady; }); }).catch(function () { return false; });
    },
    pickModel: function (lang) { return v2Active() ? V2_KEY : miniActive() ? MINI_KEY : whisperModel(lang); }, // which on-device model a language routes to (tier-aware)
    modelCode: function (k) { return MODEL_CODE[k] || k; },                          // branded short code (SV-Telugu / SV-Ultra / …)
    probeModel: function () { return PROBE_MODEL; },                                 // multilingual weights: the only ones safe to decode with "auto"
    tierModels: function (t) { return tierModels(t || voiceTier()); },               // model keys a tier needs, minus anything not published yet
    initialPrompt: function (lang) { return buildInitialPrompt(lang); },             // decoder priming per language (exposed for tests)
    isGarbled: isGarbled, isQuietText: isQuietText, cutRepeats: cutRepeats,   // corrupt-decoder guard (exposed for tests)
    tierForDevice: tierForDevice,                                                    // pure: which tier a device runs (exposed for tests)
    refreshDeviceTier: refreshDeviceTier,                                            // re-read device memory; resolves { tier, platform, totalMemory }
    voiceTier: voiceTier,                                                            // the tier in use now (automatic unless chosen in Settings)
    scribeEngine: scribeEngine,                                                      // pure: which engine the Scribe sheet uses (exposed for tests)
    decodeWaitMs: decodeWaitMs,                                                      // pure: how long the sheet waits for a transcript (exposed for tests)
    ensureModel: ensureModel,                                                        // shared background download of one model
    available: function () { return { native: !!(window.SMD_NATIVE && window.SMD_NATIVE.transcribe), webspeech: !!(window.SpeechRecognition || window.webkitSpeechRecognition) && !isIOS(), aistt: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder), whisper: whisperAvailable(), mini: !!(miniApi() && _miniReady) }; } };
  // Read this device's memory once at start-up, so the tier (and the model the first-launch download
  // offers) matches the device from the first dictation on. Plugins register after this file loads on
  // some builds, so try again shortly if the first read found nothing.
  try {
    checkOne();
    checkMini();
    checkV2();
    refreshDeviceTier().then(function (r) {
      if (r && !r.totalMemory && r.platform !== "web") setTimeout(function () { try { refreshDeviceTier(); } catch (e) {} }, 4000);
    }, function () {});
  } catch (e) {}
})();
