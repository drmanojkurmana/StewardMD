/* Kardia: the Echo and ECG learning module, a StewardMD specialty host on the specialty engine
   (specialty-*.js). Tabs: Echo Lab, Angio Lab, Learn, Practice, Cases, KardiQ X. Echo Lab, Practice and Cases are
   coming soon (WP8: honest placeholder panels, no fake content). Learn opens the existing Learn ECG
   lesson atlas in place, unchanged (KARDIOX.openLearn). KardiQ X opens the existing AI reading screen,
   still behind SMD_XACCESS.gate("kardiox"), untouched.
   Loaded on first open by kardia-loader.js, which is the only Kardia file the app loads at boot.
   Flag: smd_kardia, DEFAULT OFF for everyone; a tester turns it on per device with ?kardia=1 or
   localStorage smd_kardia = "1" (same tester mechanism as the other module flags, no early-access tier).
   Levels (engine pattern): MBBS free; Resident, Fellow and Sonographer are StewardMD Pro. The free
   preview is the first KARDIA_FREE_LESSONS Learn ECG lessons; everything else is Pro.
   Content stays ai_drafted in the data until clinical review; no draft footer is shown on the learner screen. */
(function (G) {
  "use strict";
  var SP = G.SPECIALTY;
  if (!SP || !SP.createHost) return;

  /* Free preview: the first few Learn ECG lessons. Owner decision 2026-10-25 (about 5 to 10 percent):
     a few Echo Lab views and lessons, and a few Learn ECG lessons. Everything else is Pro. */
  var FREE_LESSONS = 5;
  var FREE_ECHO_PER_AREA = 3;
  var FREE_BANK_QUESTIONS = 20;
  var TABS = ["echo", "angio", "learn", "practice", "cases", "calc", "kardiox"];
  var LEVELS = ["mbbs", "resident", "fellow", "sonographer"];

  function T(en, hi) { return { en: en, hi: hi }; }
  /* Angle readouts, shared with kardia-practice.js (duplicated: practice needs
   * the host, so the host cannot need practice). Negative angles render with a
   * proper minus sign (U+2212) and the degree sign (U+00B0), never "- 180 deg";
   * degText is the screen-reader wording for aria-valuetext. */
  function degStr(v) { var r = Math.round(v); return (r < 0 ? "−" + (-r) : "" + r) + "°"; }
  function degText(v) {
    var r = Math.round(v), a = r < 0 ? -r : r;
    return (r < 0 ? "minus " + a : "" + a) + " " + (a === 1 ? "degree" : "degrees");
  }
  var TAB_T = {
    echo: T("Echo Lab", "इको लैब"), angio: T("AngioLAB", "AngioLAB"), learn: T("Learn", "सीखें"), practice: T("Practice", "अभ्यास"),
    cases: T("Cases", "केस"), calc: T("Calculators", "Calculators"), kardiox: T("KardiQ X", "KardiQ X")
  };
  var TAB_SUB = {
    echo: T("Echo Lab and views", "इको लैब और व्यू"),
    angio: T("Coronary angiography views", "कोरोनरी एंजियोग्राफी व्यू"),
    learn: T("Learn ECG: the ECG atlas and quiz", "Learn ECG: ECG एटलस और प्रश्नोत्तरी"),
    practice: T("Drills and protocols", "ड्रिल और प्रोटोकॉल"),
    cases: T("Whole patient cases", "पूरे मरीज़ के केस"),
    calc: T("Echo calculators and pathways", "Echo calculators and pathways"), kardiox: T("AI ECG reading", "AI ECG रीडिंग")
  };

  var host = SP.createHost({
    id: "kardia", global: "KARDIA", base: G.SMD_KARDIA_BASE || "/kardia/", rootId: "smdKardia", rootClass: "krd-root",
    storeKey: "smd_kardia_v1", prefKey: "smd_kardia_prefs", flag: "smd_kardia",
    title: T("Kardia", "कार्डिया"), subtitle: T("Echo and ECG learning", "इको और ECG सीखना"),
    levels: { free: ["mbbs"] }, sample: true, proFeature: "kardia",
    statusBg: "#06090b", draft: false
  });
  if (SP.features && SP.features.learn) SP.features.learn(host);
  if (SP.features && SP.features.bank) SP.features.bank(host, { id: "mcq", index: "decks/mcq/index.json" });
  var I = host._internal, st = host._st;

  /* The engine's enabled() is a kill switch (absent flag reads ON). Kardia is opt-in: absent flag
     reads OFF, the same tester mechanism (?kardia=1, localStorage "1") as the other module flags. */
  function on() {
    try { if (G.SMD_KARDIA_FLAGS && G.SMD_KARDIA_FLAGS.bool) return !!G.SMD_KARDIA_FLAGS.bool("smd_kardia"); } catch (e) {}
    try {
      var q = (G.location.search.match(/[?&]kardia=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on" || q === "true";
      return G.localStorage.getItem("smd_kardia") !== "0";
    } catch (e) { return true; }
  }

  function tab() { var t = st.prefs && st.prefs.ktab; return TABS.indexOf(t) >= 0 ? t : "echo"; }
  function klevel() { var l = st.prefs && st.prefs.klevel; return LEVELS.indexOf(l) >= 0 ? l : "mbbs"; }
  function levelLockedK(lv) { return lv !== "mbbs" && !I.isPro(); }

  function tabsHtml(cur) {
    return '<div class="krd-tabs" role="tablist" aria-label="' + I.esc(I.t(host.cfg.title)) + '">' + TABS.map(function (id) {
      return '<button type="button" role="tab" class="krd-tab" data-act="ktab" data-t="' + id + '"' +
        ' aria-selected="' + (id === cur) + '">' + I.tx(TAB_T[id]) + "</button>";
    }).join("") + "</div>";
  }

  /* The strip scrolls sideways on a phone, with an edge fade. After
   * every paint, bring the active tab fully into view so a label such
   * as Calculators is never left cut at the edge. Instant when the
   * user prefers reduced motion. */
  function scrollActiveTabIntoView() {
    try {
      var doc = G.document; if (!doc || !doc.querySelector) return;
      var strip = doc.querySelector(".krd-root .krd-tabs");
      var active = strip && strip.querySelector ? strip.querySelector('[aria-selected="true"]') : null;
      if (!active) return;
      var reduce = !!(G.matchMedia && G.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (active.scrollIntoView) active.scrollIntoView({ block: "nearest", inline: "center", behavior: reduce ? "auto" : "smooth" });
      else if (strip) strip.scrollLeft = Math.max(0, active.offsetLeft - 16);
      updateKrdTabFade(strip);
    } catch (e) {}
  }

  /* Right edge fade only while more tabs sit off screen to the right.
   * At the far right the fade is removed so the last label reads clean.
   * Wired once per strip with a passive scroll listener. */
  function updateKrdTabFade(strip) {
    try {
      if (!strip || !strip.style) return;
      var over = (strip.scrollWidth - strip.clientWidth) > 4;
      var atEnd = over && (strip.scrollWidth - strip.clientWidth - strip.scrollLeft) < 4;
      var none = !over || atEnd;
      strip.style.webkitMaskImage = none ? "none" : "";
      strip.style.maskImage = none ? "none" : "";
      if (strip.getAttribute && strip.getAttribute("data-krd-fade") !== "1" && strip.addEventListener) {
        strip.setAttribute("data-krd-fade", "1");
        strip.addEventListener("scroll", function () { updateKrdTabFade(strip); }, { passive: true });
      }
    } catch (e) {}
  }

  function levelsHtml(lv) {
    var seg = LEVELS.map(function (l) {
      var locked = levelLockedK(l);
      var label = l === "mbbs" ? "MBBS" : l === "resident" ? I.s("resident") : l === "fellow" ? "Fellow" : "Sonographer";
      return '<button type="button" data-act="klevel" data-v="' + l + '" aria-pressed="' + (lv === l) + '">' + I.esc(label) +
        (locked ? ' <span class="sp-pro">' + I.ico("lock") + I.s("pro") + "</span>" : "") + "</button>";
    }).join("");
    var note = lv === "mbbs" ? I.s("mbbsSub") : I.s("residentSub");
    return '<div class="sp-levelrow"><div class="sp-seg" role="group" aria-label="' + I.s("level") + '">' + seg + "</div>" +
      '<span class="sp-small">' + note + "</span></div>";
  }

  /* Coming soon: an honest panel. What the trainer will hold, in plain words; no fake lessons,
     no demo buttons, nothing that looks finished before it is. */
  var SOON = {
    echo: {
      icon: "pulse",
      lines: T("Echo Lab opens here: a beating 3D heart with a live ultrasound sector, the ECG strip and the heart sounds running off the same cycle. Target views with a quality score, from parasternal to apical, then knobology, Doppler and measurements with a known right answer.",
        "यहाँ प्रोब लैब खुलेगी: धड़कता 3D दिल, लाइव अल्ट्रासाउंड सेक्टर, ECG स्ट्रिप और हृदय ध्वनियाँ एक ही चक्र पर। पैरास्टर्नल से एपिकल तक लक्ष्य व्यू, फिर नॉबोलॉजी, डॉप्लर और ज्ञात सही उत्तर वाली माप।")
    },
    practice: {
      icon: "target",
      lines: T("Graded drills open here: view acquisition against the clock, measurement and Doppler drills, knobology drills, POCUS protocols, and ECG spot diagnosis.",
        "यहाँ ग्रेडेड ड्रिल खुलेंगी: समय पर व्यू पकड़ना, माप और डॉप्लर ड्रिल, नॉबोलॉजी ड्रिल, POCUS प्रोटोकॉल और ECG स्पॉट निदान।")
    },
    cases: {
      icon: "folder",
      lines: T("Whole patient cases open here: history, examination with heart sounds, ECG, echo acquisition and measurement, a structured report, then diagnosis and management.",
        "यहाँ पूरे मरीज़ के केस खुलेंगे: हिस्ट्री, हृदय ध्वनियों के साथ जाँच, ECG, इको, संरचित रिपोर्ट, फिर निदान और उपचार।")
    }
  };

  function soonHtml(id) {
    var s = SOON[id];
    return '<div class="sp-scroll sp-pad"><div class="sp-col"><div class="krd-soon">' +
      '<div class="krd-soon-hero"><span class="krd-soon-lead" aria-hidden="true">' + I.tile(s.icon) + "</span>" +
      "<div><h2>" + I.tx(TAB_T[id]) + '</h2><p class="krd-soon-sub">' + I.tx(TAB_SUB[id]) + "</p></div></div>" +
      '<p class="krd-note">' + I.ico("info") + "<span><b>" +
      I.tx(T("Coming soon.", "जल्द आ रहा है।")) + "</b> " + I.tx(s.lines) + "</span></p>" +
      '<p class="krd-note">' + I.ico("lock") + "<span>" +
      I.tx(T("This trainer is part of StewardMD Pro.", "यह ट्रेनर StewardMD Pro का हिस्सा है।")) + "</span></p>" +
      "</div></div></div>";
  }

  /* ================= Echo Lab (WP4) =================
   * Design contract (Operate mode, existing Kardia tokens only):
   * purpose: find the target view with the probe. First screenful:
   * target name, live sector, quality score. Composition: one scroll
   * column; target chips in a horizontal scroll row; sector; quality
   * meter and hints; chest map beside the tilt and rock drag strips
   * (stacked under 560px); rotation and TEE sliders; knobs drawer;
   * ECG strip. States: loading (skeleton text), error (retry), empty
   * (no views at this level), simulator loading (schematic sector
   * with a plain note when the renderer is not on the window yet),
   * gyro permission denied, long view names wrap, never truncate.
   * Motion: meter width and drawer only, 140ms on --kd-ease,
   * transform and opacity, off under reduced motion. Every control
   * is a real button or labelled range input, 44px tall, with a
   * visible focus ring from the engine. No new palette, no glow. */
  var FREE_ECHO_VIEWS = ["tte_plax", "tte_psax_papillary", "tte_a4c"];
  /* Short pill labels: the full view name stays in the heading and in
   * each pill accessible name, so no pill ever cuts a word in half. */
  var VIEW_ABBR = {
    tte_plax: "PLAX", tte_psax_av: "PSAX aortic valve", tte_psax_mv: "PSAX mitral valve",
    tte_psax_papillary: "PSAX papillary", tte_psax_apex: "PSAX apex", tte_rv_inflow: "RV inflow",
    tte_rvot_long: "RVOT long axis", tte_pa_bifurcation: "PA bifurcation", tte_a4c: "A4C",
    tte_a5c: "A5C", tte_a2c: "A2C", tte_a3c: "A3C", tte_a4c_rv_focus: "A4C RV focus",
    tte_a4c_coronary_sinus: "A4C coronary sinus", tte_subcostal_4c: "Subcostal 4C",
    tte_subcostal_sax: "Subcostal SAX", tte_subcostal_ivc: "Subcostal IVC",
    tte_subcostal_aorta: "Subcostal aorta", tte_subcostal_bicaval: "Subcostal bicaval",
    tte_suprasternal_arch_lax: "Suprasternal arch", tte_suprasternal_desc_sax: "Descending aorta SAX",
    tte_suprasternal_ductal: "Ductal view", tte_right_parasternal_aorta: "Right parasternal aorta",
    tte_subcostal_hepatic_vein: "Hepatic vein", tte_suprasternal_svc: "Suprasternal SVC",
    tee_me_4c: "ME 4C", tee_me_2c: "ME 2C", tee_me_lax: "ME long axis", tee_me_bicaval: "ME bicaval",
    tee_me_av_sax: "ME aortic SAX", tee_me_av_lax: "ME aortic LAX", tee_tg_mid_sax: "TG mid SAX",
    tee_desc_aorta_sax: "Descending aorta SAX",
    pocus_fast_ruq: "FAST RUQ", pocus_fast_luq: "FAST LUQ", pocus_fast_pelvis: "FAST pelvis",
    pocus_fast_subxiphoid: "FAST subxiphoid", pocus_efast_lung_right: "eFAST lung R",
    pocus_efast_lung_left: "eFAST lung L", pocus_ivc: "IVC collapsibility",
    pocus_blue_upper: "BLUE upper", pocus_blue_lower: "BLUE lower PLAPS",
    pocus_arrest_subxiphoid: "Arrest subxiphoid"
  };
  function viewAbbr(v) { return VIEW_ABBR[v.id] || v.name; }
  var EL = {
    views: null, loading: false, err: false, viewId: null, probe: null,
    geom: null, heart: null, timer: null, unbind: [], knobsOpen: false,
    knobs: { gain: 55, depth: 160, focus: 55, tgc: [50,50,50,50,50,50,50,50], frequencyMHz: 3.0, sectorDeg: 80, dynamicRange: 55, colourGain: 70, colourNyquistMs: 0.6 }, holdSince: null, gyroMsg: "",
    mode: "2d", frozen: false, echolab: null, scanlab: null, pathology: null, pathologyId: "", severity: "", measureUI: null, audioHandle: null, anatomyState: "idle", liveCanvases: null,
    lastCutAt: 0, polys: null, phase: 0,
    labOnce: null, pendingView: null
  };
  /* Stable deep link helpers (kardia-links.js owns the scheme). LINKS may be
   * absent in old sandboxes; every use below falls back to a toast. */
  var LINKS = G.KARDIA_LINKS || null;
  function deepLink(kind, id) {
    try { if (LINKS && LINKS.link) return LINKS.link(kind, id); } catch (e) {}
    return "";
  }
  function copyLink(kind, id) {
    var u = deepLink(kind, id);
    if (!u || !LINKS) { I.toast("Links are not ready. Try again."); return; }
    LINKS.copy(u, function (m) { I.toast(m); });
  }

  /* Text first path (kardia-textfirst.js): Kardia stays usable when
   * 3D cannot run or a lab frame fails or is slow. The 3D probe runs
   * once; a frame gets 20 seconds, then the calm text pane shows
   * instead of a blank frame. The existing error and retry elements
   * (#krdProbeErr, #krdAngioErr) stay; the pane is added below them. */
  var TF = G.KARDIA_TEXTFIRST || null;
  var LAB_TIMEOUT_MS = 20000;
  var TF_FORCE = { echo: false, angio: false };
  var TF_FALLBACK = { echo: false, angio: false };
  function tfHas3D() { try { return TF ? TF.detect3D() : true; } catch (e) { return true; } }
  function tfOffline() { try { return TF ? TF.isOffline() : !!(G.navigator && G.navigator.onLine === false); } catch (e) { return false; } }
  function tfLessons() { try { var W = host._learn && host._learn._w; return W && W.ix ? W.ix.lessons : null; } catch (e) { return null; } }
  /* A lab frame starts on a blank document and a failed load lands on
   * an error document: neither counts as loaded, or the 20 second
   * rule would never fire. Same origin lab pages are always readable
   * when they truly loaded, so an unreadable frame counts as failed. */
  function tfFrameState(frame) {
    try {
      var d = frame && (frame.contentDocument || (frame.contentWindow && frame.contentWindow.document));
      if (!d || !d.URL || d.URL === "about:blank") return "wait";
      if (d.URL.indexOf("chrome-error") === 0) return "fail";
      return "ok";
    } catch (e) { return "fail"; }
  }
  function tfDraftLine() {
    return '<p class="krd-note">' + I.ico("info") + "<span>" +
      I.tx(T("Draft teaching content, to be verified by the owner before clinical use.", "ड्राफ़्ट शिक्षण सामग्री, क्लिनिकल उपयोग से पहले जाँच बाकी है।")) + "</span></p>";
  }
  /* "Toward the right shoulder, about ten o clock." -> "Marker towards the right shoulder, about ten o'clock." */
  function tfMarker(m) {
    m = String(m).replace(/\.\s*$/, "").replace(/\bo clock\b/g, "o'clock");
    m = (m.charAt(0).toLowerCase() + m.slice(1)).replace(/^toward\b/, "towards");
    return "Marker " + m + ".";
  }
  function tfRowHtml(r) {
    var inner = "<b>" + I.esc(r.name) + "</b>" +
      (r.position ? '<span class="krd-text-pos">' + I.esc(r.position) + (r.marker ? ". " + I.esc(tfMarker(r.marker)) : "") + "</span>" : "") +
      (r.system ? '<span class="krd-text-pos">' + I.esc(r.system) + ". " + I.esc(r.angles) + ".</span>" : "") +
      (r.see ? '<span class="krd-text-see">You should see: ' + I.esc(r.see) + ".</span>" : "") +
      (r.lessonId ? '<span class="krd-link">' + I.tx(T("Read the lesson", "पाठ पढ़ें")) + "</span>" : "");
    if (r.lessonId) return '<button type="button" class="krd-text-row" data-act="ktext-lesson" data-l="' + I.esc(r.lessonId) + '" aria-label="' + I.esc("Open the lesson for " + r.name) + '">' + inner + "</button>";
    return '<div class="krd-text-row krd-text-row-plain">' + inner + "</div>";
  }
  function textEchoPaneHtml() {
    var rows = TF ? TF.echoRows(EL.views, tfLessons(), LINKS) : [];
    var head = '<div class="krd-text-pane" id="krdTextEcho"><h3 class="sp-h3">' + I.tx(T("Echo Lab in words", "शब्दों में इको लैब")) + "</h3>" +
      '<p class="sp-small">' + I.tx(T("The 3D lab cannot run on this phone, so the views are listed here. Pick a view to read its lesson. The probe position and what you should see are given for every view.", "इस फ़ोन पर 3D लैब नहीं चल सकती, इसलिए व्यू यहाँ लिखे हैं। किसी व्यू पर टैप करके उसका पाठ पढ़ें।")) + "</p>";
    if (tfOffline() && !EL.views) head += '<p class="sp-small" role="status">' + I.tx(T("Needs internet", "इंटरनेट चाहिए")) + "</p>";
    if (!EL.views) head += '<p class="sp-small" role="status">' + I.tx(T("Loading views.", "व्यू लोड हो रहे हैं।")) + "</p>";
    else if (!rows.length) head += '<p class="sp-small">' + I.tx(T("No echo views yet.", "No echo views yet.")) + "</p>";
    else head += '<div class="krd-text-list">' + rows.map(tfRowHtml).join("") + "</div>";
    head += '<p><button type="button" class="sp-btn sec" data-act="kecho-text-try3d">' + I.tx(T("Try 3D again", "3D फिर से चलाएँ")) + "</button></p>" + tfDraftLine() + "</div>";
    return head;
  }
  function textAngioPaneHtml() {
    var rows = TF ? TF.angioRows(LINKS) : [];
    var head = '<div class="krd-text-pane" id="krdTextAngio"><h3 class="sp-h3">' + I.tx(T("AngioLAB in words", "शब्दों में AngioLAB")) + "</h3>" +
      '<p class="sp-small">' + I.tx(T("The 3D lab cannot run on this phone, so the standard projections are listed here with their gantry angles.", "इस फ़ोन पर 3D लैब नहीं चल सकती, इसलिए मानक प्रोजेक्शन उनके कोणों के साथ यहाँ लिखे हैं।")) + "</p>";
    if (tfOffline()) head += '<p class="sp-small" role="status">' + I.tx(T("Needs internet", "इंटरनेट चाहिए")) + "</p>";
    head += '<div class="krd-text-list">' + rows.map(tfRowHtml).join("") + "</div>" +
      '<p><button type="button" class="sp-btn sec" data-act="kangio-text-try3d">' + I.tx(T("Try 3D again", "3D फिर से चलाएँ")) + "</button></p>" + tfDraftLine() + "</div>";
    return head;
  }

  function echoBase() { return (host.cfg && host.cfg.base) || G.SMD_KARDIA_BASE || "/kardia/"; }

  /* Echo Lab switch (owner 2026-10-26): Probe Lab (EchoSuite, reused with
   * permission) is the default; Scan Lab keeps the existing Kardia lab.
   * Design contract (Operate mode, existing Kardia tokens only): one
   * segmented switch at the top of the Echo Lab, 44px targets, then one
   * full height pane with no second scroll bar. States: loading (plain
   * status line over the pane), error (retry button), offline (the local
   * Probe Lab still loads, so no offline panel is needed), long labels
   * wrap in the pane. Motion: none on the switch beyond the engine
   * segmented colour change, 140ms on --kd-ease, off under reduced
   * motion in the engine. The choice is kept per device in host prefs. */
  /* Owner 2026-10-27: Echo Lab is the Probe Lab only; the Scan Lab switch is removed from the screen (its code stays). */
  function labMode() { return "probe"; }
  function probeLabSrc() { return echoBase() + "probelab/index.html"; }
  function labSwitchHtml() {
    var m = labMode();
    return '<div class="krd-labswitch"><div class="sp-seg" role="group" aria-label="' + I.tx(T("Echo Lab view", "Echo Lab view")) + '">' +
      '<button type="button" data-act="kecho-lab" data-v="probe" aria-pressed="' + (m === "probe") + '">' + I.tx(T("Echo Lab", "इको लैब")) + "</button>" +
      '<button type="button" data-act="kecho-lab" data-v="scan" aria-pressed="' + (m === "scan") + '">' + I.tx(T("Scan Lab", "Scan Lab")) + "</button>" +
      "</div></div>";
  }
  function probeLabHtml() {
    var textFirst = TF && (!tfHas3D() || TF_FALLBACK.echo) && !TF_FORCE.echo;
    if (textFirst && !EL.views && !EL.loading && !EL.err) loadEchoViews();
    return '<div class="krd-probe-wrap">' +
      /* SyncProbe lives in the header beside the language button (mountProbeLab);
       * this row only shows the live link pill while a probe is paired. */
      '<div class="krd-probe-bar"><span class="krd-syncpill" id="krdSyncPill"></span></div>' +
      '<p class="sp-small krd-probe-status" id="krdProbeStatus" role="status">' + I.tx(T("Loading Echo Lab.", "इको लैब लोड हो रही है।")) + "</p>" +
      '<div class="krd-probe-err" id="krdProbeErr" hidden><p class="sp-small" role="alert">' +
      I.tx(T("Echo Lab did not load. Try again.", "इको लैब लोड नहीं हुई। फिर कोशिश करें।")) +
      '</p><button type="button" class="sp-btn sec" data-act="kecho-probe-retry">' + I.s("retry") + "</button></div>" +
      '<iframe id="krdProbeFrame" class="krd-probe-frame" title="' + I.tx(T("Echo Lab", "इको लैब")) + '" src="' + I.esc(probeLabSrc()) + '" scrolling="no"' + (textFirst ? " hidden" : "") + '></iframe>' +
      '<div id="krdTextEchoSlot"' + (textFirst ? "" : " hidden") + ">" + (textFirst ? textEchoPaneHtml() : "") + "</div>" +
      "</div>";
  }
  /* Hide EchoSuite navigation that would leave the Probe Lab, from the
   * Kardia side. The Probe Lab files are not edited. Same origin in the
   * app, so the parent can add a style and a click guard to the frame
   * document. The EchoSuite logo and its About and sources sheet stay. */
  var PROBE_HIDE_CSS = 'a[data-workspace-link="calculators"],a[href="/calculators/"],a[href$="/calculators/"],a[href="/echo-simulator/"],a[href="/learn/"],a[href="/teach/"],a[href="/guides/"],a[href="/agents/"],a[href$="/echo-simulator/"],a[href$="/learn/"],a[href$="/teach/"],a[href$="/guides/"],a[href$="/agents/"]{display:none!important}';
  function injectProbeNav(frame) {
    try {
      var doc = frame && (frame.contentDocument || (frame.contentWindow && frame.contentWindow.document));
      if (!doc || !doc.head) return false;
      if (!doc.getElementById("krdProbeHide")) {
        var style = doc.createElement("style");
        style.id = "krdProbeHide"; style.textContent = PROBE_HIDE_CSS;
        doc.head.appendChild(style);
      }
      if (!doc.getElementById("krdProbeGuard")) {
        var script = doc.createElement("script");
        script.id = "krdProbeGuard";
        script.textContent = "document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a'):null;if(!a)return;var h=a.getAttribute('href')||'';if(h.charAt(0)==='/'&&h.charAt(1)!=='/'){e.preventDefault();e.stopPropagation();}},true);";
        doc.head.appendChild(script);
      }
      return true;
    } catch (e) { return false; }
  }
  /* Size the Probe Lab frame to exactly the space left under the Kardia
   * header on this screen (phone or iPad), so the whole Probe Lab is visible
   * without scrolling. Re-fits on resize, rotation and keyboard. */
  function fitProbeFrame(frame) {
    function fit() {
      if (!frame.isConnected) { G.removeEventListener("resize", fit); return; }
      var vv = G.visualViewport, vh = vv ? vv.height : G.innerHeight;
      var r = frame.getBoundingClientRect(), sc = frame.closest ? (frame.closest(".krd-echo-scroll") || frame.closest(".krd-root")) : null;
      /* Measure from the unscrolled position so the halves stay steady while the column scrolls. */
      var top = r.top + (sc && sc.scrollTop ? sc.scrollTop : 0);
      var h = Math.max(360, Math.floor(vh - top - 8));
      /* Phone: show the whole Probe Lab at full size and let this page
       * scroll it; scrolling inside a frame is unreliable on iOS. */
      if ((G.innerWidth || 0) < 700) {
        try {
          var fd = frame.contentDocument, lab = fd && fd.querySelector ? fd.querySelector(".lab") : null;
          if (fd && fd.documentElement) fd.documentElement.style.setProperty("--kav", h + "px");
          var ch = lab ? Math.ceil(lab.getBoundingClientRect().height) : 0;
          if (ch > 200) h = ch;
          if (lab && !frame._krdRo && G.ResizeObserver) { frame._krdRo = new G.ResizeObserver(function () { fit(); }); frame._krdRo.observe(lab); }
        } catch (e) {}
      }
      frame.style.height = h + "px";
    }
    fit(); G.setTimeout(fit, 300); G.setTimeout(fit, 1200); G.setTimeout(fit, 3000);
    if (frame.addEventListener) frame.addEventListener("load", function () { fit(); G.setTimeout(fit, 800); });
    G.addEventListener("resize", fit);
    if (G.visualViewport) G.visualViewport.addEventListener("resize", fit);
  }
  function mountHeaderSyncProbe(doc) {
    var top = doc.querySelector ? doc.querySelector(".krd-root .sp-top") : null;
    if (!top || top.querySelector(".krd-top-sync")) return;
    var lang = top.querySelector(".sp-lang");
    var b = doc.createElement("button");
    b.type = "button"; b.className = "krd-top-sync"; b.setAttribute("data-act", "kecho-syncprobe");
    b.setAttribute("aria-label", I.tx(T("SyncProbe", "SyncProbe")));
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><rect x="7" y="2.5" width="10" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="18.2" r="1.1" fill="currentColor"/></svg><span>' + I.tx(T("SyncProbe", "SyncProbe")) + "</span>";
    if (lang && lang.parentNode === top) top.insertBefore(b, lang); else top.appendChild(b);
  }
  function mountProbeLab() {
    var doc = G.document; if (!doc || !doc.getElementById) return;
    mountHeaderSyncProbe(doc);
    var frame = doc.getElementById("krdProbeFrame"); if (!frame) return;
    var status = doc.getElementById("krdProbeStatus"), err = doc.getElementById("krdProbeErr");
    var slot = doc.getElementById("krdTextEchoSlot");
    var timer = null;
    function showText() {
      TF_FALLBACK.echo = true;
      if (!EL.views && !EL.loading && !EL.err) loadEchoViews();
      if (timer) { try { G.clearTimeout(timer); } catch (e) {} timer = null; }
      if (frame) frame.hidden = true;
      if (slot) { if (!slot.innerHTML) slot.innerHTML = textEchoPaneHtml(); slot.hidden = false; }
      if (status) status.hidden = true;
    }
    function onLoad() { var fs = tfFrameState(frame); if (fs === "wait") return; if (fs === "fail") { onError(); return; } TF_FALLBACK.echo = false; if (timer) { try { G.clearTimeout(timer); } catch (e) {} timer = null; } if (status) status.hidden = true; if (err) err.hidden = true; injectProbeNav(frame); watchFrameTheme(frame, "probe"); fillFrameWidth(frame); }
    function onError() { if (status) status.hidden = true; if (err) err.hidden = false; showText(); }
    if (TF && !tfHas3D() && !TF_FORCE.echo) { showText(); return; }
    if (frame.addEventListener) { frame.addEventListener("load", onLoad); frame.addEventListener("error", onError); }
    timer = G.setTimeout(function () { if (err) err.hidden = false; showText(); }, LAB_TIMEOUT_MS);
    fitProbeFrame(frame);
    /* A frame that finished before this mount still gets the guard. */
    try { if (frame.contentDocument && frame.contentDocument.readyState === "complete") onLoad(); } catch (e) {}
  }
  function echoViewsForLevel(lv) {
    if (!EL.views) return [];
    return EL.views.views.filter(function (v) { return v.level && v.level.indexOf(lv) >= 0; });
  }
  function echoViewLocked(v, lv, pro) {
    if (pro) return false;
    return !(lv === "mbbs" && FREE_ECHO_VIEWS.indexOf(v.id) >= 0);
  }
  function echoCurrentView() {
    var list = echoViewsForLevel(klevel());
    for (var i = 0; i < list.length; i++) if (list[i].id === EL.viewId) return list[i];
    return list[0] || null;
  }
  function ensureEchoProbe() {
    if (EL.probe) {
      /* Target states derive from the CURRENT views.json: re-point a
       * surviving probe when the catalogue reloaded under it. */
      try {
        if (EL.views && EL.probe.getViews && EL.probe.getViews() !== EL.views) EL.probe.setViews(EL.views);
      } catch (e) {}
      return EL.probe;
    }
    if (!G.KARDIA_PROBE || !EL.views) return EL.probe;
    try {
      if (G.KARDIA_HEART && G.KARDIA_GEOM && !EL.geom) {
        EL.heart = G.KARDIA_HEART.create(G.KARDIA_HEART.presets.normal);
        for (var t = 0; t < 4000; t += 20) EL.heart.step(20);
        EL.geom = G.KARDIA_GEOM.create({ heart: EL.heart, views: EL.views });
      }
    } catch (e) { EL.geom = null; EL.heart = null; }
    EL.probe = G.KARDIA_PROBE.create({ views: EL.views, geom: EL.geom || undefined });
    return EL.probe;
  }
  function startEchoTarget(v, keepProbe) {
    var p = ensureEchoProbe();
    EL.viewId = v.id; EL.holdSince = null;
    if (p && !keepProbe) {
      var s = p.stateForView(v);
      if (s) {
        /* Start a little off target so there is something to find. */
        s.rotationDeg -= 18; s.tiltDeg += 10;
        s.position.x -= 14; s.omniplaneDeg = Math.max(0, s.omniplaneDeg - 15);
        p.setState(s);
      } else p.setState({ window: v.window });
    }
  }
  function loadEchoViews() {
    if (EL.views || EL.loading || EL.err) return;
    EL.loading = true; EL.err = false;
    function done(data) {
      EL.loading = false;
      if (!data || !data.views) { EL.err = true; }
      else {
        EL.views = data;
        try { if (EL.probe && EL.probe.setViews) EL.probe.setViews(data); } catch (e) {}
        var first = echoViewsForLevel(klevel())[0];
        if (first) startEchoTarget(first, false);
      }
      /* A view deep link that arrived before the catalogue: select its
       * target now, or fall back to the list with a spoken reason. */
      if (EL.pendingView && EL.views) {
        var pid = EL.pendingView; EL.pendingView = null;
        if (!applyDeepView(pid)) { EL.labOnce = null; I.toast("That view is not in Kardia."); }
      }
      if (host.isOpen() && tab() === "echo") showTab("echo");
      else if (host.isOpen() && st.view === "kteach") showTeach(TEACH.cur);
    }
    function fail() { EL.loading = false; EL.err = true; if (host.isOpen() && tab() === "echo") showTab("echo"); }
    try {
      if (G.KARDIA_ECHO_VIEWS) { done(G.KARDIA_ECHO_VIEWS); return; }
      if (!G.fetch) { fail(); return; }
      G.fetch(echoBase() + "views.json").then(function (r) { return r.json(); }).then(done, fail);
    } catch (e) { fail(); }
  }

  function levelsMenuHtml(lv) {
    var cur = lv === "mbbs" ? "MBBS" : lv === "resident" ? I.s("resident") : lv === "fellow" ? "Fellow" : "Sonographer";
    return '<details class="krd-levelmenu"><summary aria-label="' + I.s("level") + ": " + I.esc(cur) + '">' + I.s("level") + ": " + I.esc(cur) + "</summary>" +
      '<div class="krd-levelmenu-panel">' + levelsHtml(lv) + "</div></details>";
  }

  function echoProvHtml(v) {
    var p = v && v.provenance ? v.provenance : null;
    if (!p || !p.guideline) return "";
    return '<p class="sp-small krd-src">' + I.tx(T("Source", "स्रोत")) + ": " + I.esc(p.guideline) + ". " +
      I.esc(p.author || "Kardia team (AI drafted)") + ". " +
      I.tx(T("Awaiting review.", "समीक्षा बाकी है।")) + " " +
      I.tx(T("Updated", "अपडेट")) + " " + I.esc(p.date || "2026-11-01") + ".</p>";
  }
  function echoLabHtml() {
    var lv = klevel(), pro = I.isPro();
    var head = "";
    if (EL.err) return head + '<div class="sp-err krd-err" role="alert"><p>' +
      I.tx(T("Echo Lab did not load. Check the connection and try again.", "Echo Lab did not load. Check the connection and try again.")) +
      '</p><button type="button" class="sp-btn pri" data-act="kecho-retry">' + I.ico("refresh") + " " + I.s("retry") + "</button></div>";
    if (!EL.views) {
      if (!EL.loading) loadEchoViews();
      return head + '<div class="krd-skel-wrap" aria-hidden="true"><span class="krd-skel sector"></span><span class="krd-skel line"></span></div><p class="sp-mut" role="status">' + I.tx(T("Loading Echo Lab.", "Loading Echo Lab.")) + "</p>";
    }
    var list = echoViewsForLevel(lv);
    if (!list.length) return head + '<p class="sp-small">' + I.tx(T("No echo views at this level yet.", "No echo views at this level yet.")) + "</p>";
    var cur = echoCurrentView();
    if (!cur || cur.id !== EL.viewId) { EL.viewId = cur.id; }
    if (echoViewLocked(cur, lv, pro)) {
      var free = list.filter(function (v) { return !echoViewLocked(v, lv, pro); })[0];
      if (free) { cur = free; EL.viewId = free.id; }
    }
    var chips = list.map(function (v) {
      var locked = echoViewLocked(v, lv, pro);
      return '<button type="button" class="krd-chip" data-act="kecho-view" data-v="' + I.esc(v.id) + '" aria-pressed="' + (v.id === cur.id) + '" aria-label="' + I.esc(v.name) + '" title="' + I.esc(v.name) + '">' +
        I.esc(viewAbbr(v)) + (locked ? ' <span class="sp-pro">' + I.ico("lock") + I.s("pro") + "</span>" : "") + "</button>";
    }).join("");
    var tee = cur.window === "oesophageal" || cur.window === "gastric";
    var p = ensureEchoProbe();
    var cl = p ? p.clampsFor(cur.window) : null;
    var st8 = p ? p.getState() : null;
    function range(id, label, min, max, step, val, unit) {
      var isDeg = unit === " deg";
      var text = isDeg ? degStr(val) : Math.round(val) + unit;
      var vt = isDeg ? ' aria-valuetext="' + degText(val) + '"' : "";
      return '<div class="krd-ctl"><label for="' + id + '">' + label + ' <span class="krd-ctl-val" id="' + id + 'Val">' + text + '</span></label>' +
        '<input type="range" id="' + id + '" data-krange="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + Math.round(val) + '" aria-label="' + label + '"' + vt + '></div>';
    }
    var controls = "";
    if (tee && st8 && cl) {
      controls = range("krdDepth", I.tx(T("Depth from incisors", "Depth from incisors")), cl.depthCm[0], cl.depthCm[1], 1, st8.depthCm, " cm") +
        range("krdTurn", I.tx(T("Probe shaft turn", "Probe shaft turn")), cl.rotationDeg[0], cl.rotationDeg[1], 1, st8.rotationDeg, " deg") +
        range("krdOmni", I.tx(T("Omniplane angle", "Omniplane angle")), 0, 180, 1, st8.omniplaneDeg, " deg") +
        range("krdFlex", I.tx(T("Flex (anteflex positive)", "Flex (anteflex positive)")), cl.flexDeg[0], cl.flexDeg[1], 1, st8.flexDeg, " deg");
    } else if (st8 && cl) {
      controls = range("krdRot", I.tx(T("Rotation", "Rotation")), cl.rotationDeg[0], cl.rotationDeg[1], 1, st8.rotationDeg, " deg") +
        range("krdTiltR", I.tx(T("Tilt (fan)", "Tilt (fan)")), cl.tiltDeg[0], cl.tiltDeg[1], 1, st8.tiltDeg, " deg") +
        range("krdRockR", I.tx(T("Rock", "Rock")), cl.rockDeg[0], cl.rockDeg[1], 1, st8.rockDeg, " deg");
    }
    var gyroOn = !!(st8 && st8.gyroOn);
    return head +
      '<div id="krdScanLab"></div>' +
      '<div class="krd-syncbar"><span class="krd-syncpill" id="krdSyncPill"></span></div>' +
      '<div class="krd-lab" id="krdLab">' +
      '<div class="krd-chips" role="group" aria-label="' + I.tx(T("Target views", "Target views")) + '">' + chips + "</div>" +
      '<div class="krd-target-row"><h3 class="sp-h3 krd-target-name" id="krdTargetName">' + I.esc(cur.name) + "</h3>" +
      '<button type="button" class="sp-btn sec krd-copylink" data-act="kecho-copylink" aria-label="' +
      I.esc(I.t({ en: "Copy link to view", hi: "Copy link to view" }) + ": " + cur.name) + '">' +
      I.tx(T("Copy link", "Copy link")) + "</button></div>" +
      '<p class="sp-small" id="krdTargetPos">' + I.esc(String(cur.probe.position || "").replace(/\.\s*$/, "")) + ". Marker " + I.esc(String(cur.probe.marker || "").replace(/\.\s*$/, "")) + ".</p>" +
      echoProvHtml(cur) +
      '<div class="krd-sector-wrap kel-sector-stack" id="krdSectorSlot"></div>' +
      '<div class="kel-load" id="krdAnatomyLoad" hidden><p class="sp-small" id="krdAnatomyText" role="status">Loading real anatomy.</p><div class="kel-load-track"><span class="kel-load-fill" id="krdAnatomyFill"></span></div></div>' +
      '<p class="krd-sim-note" id="krdSimNote" role="status"></p>' +
      '<div class="kel-modes" role="group" aria-label="' + I.tx(T("Imaging mode", "Imaging mode")) + '">' +
      [["2d","2D"],["colour","Colour"],["pw","PW"],["cw","CW"],["mmode","M-mode"]].map(function (m) { return '<button type="button" class="kel-mode" data-act="kecho-mode" data-v="' + m[0] + '" aria-pressed="' + (EL.mode === m[0]) + '">' + m[1] + "</button>"; }).join("") + "</div>" +
      '<div class="kel-spec-wrap"><div id="krdSpectrumSlot"></div>' +
      '<p class="sp-small" id="krdSpecReadout" role="status"></p></div>' +
      '<div class="kel-row"><button type="button" class="kel-btn" data-act="kecho-freeze" aria-pressed="' + EL.frozen + '">' + I.tx(T("Freeze", "Freeze")) + '</button>' +
      '<label class="sp-small" for="krdCine">' + I.tx(T("Cine", "Cine")) + '</label><input type="range" class="kel-cine" id="krdCine" data-krange="krdCine" min="0" max="89" step="1" value="0" disabled aria-label="' + I.tx(T("Scroll frozen frames", "Cine")) + '">' +
      '<button type="button" class="kel-btn" data-act="kecho-measure" id="krdMeasureBtn" disabled>' + I.tx(T("Measure", "Measure")) + '</button>' +
      '<button type="button" class="kel-btn" data-act="kecho-listen" id="krdListenBtn">' + I.tx(T("Listen", "Listen")) + '</button>' +
      '<span class="kel-fps" id="krdFps" role="status"></span></div>' +
      '<div class="kel-measure" id="krdMeasure" hidden></div>' +
      ((klevel() !== "mbbs" || I.isPro()) ? '<div class="kel-row"><label class="sp-small" for="krdPathology">' + I.tx(T("Pathology", "Pathology")) + '</label>' +
      '<select class="kel-select" id="krdPathology"><option value="">' + I.tx(T("Normal heart", "Normal heart")) + '</option></select>' +
      '<select class="kel-select" id="krdSeverity" aria-label="' + I.tx(T("Severity", "Severity")) + '"></select></div>' +
      '<p class="sp-small" id="krdPathologyNote" role="status"></p>' : '<p class="sp-small">' + I.tx(T("Pathology is available at Resident level and above, and in Practice.", "Pathology")) + "</p>") +
      '<div class="krd-quality" aria-live="polite"><div class="krd-score-row"><span class="krd-score" id="krdScore">0</span>' +
      '<span class="krd-score-label">' + I.tx(T("quality", "quality")) + '</span>' +
      '<span class="krd-achieved" id="krdAchieved" hidden>' + I.tx(T("View achieved", "View achieved")) + "</span></div>" +
      '<div class="krd-meter" role="meter" aria-label="' + I.tx(T("View quality", "View quality")) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="krdMeter"><span id="krdMeterFill"></span></div>' +
      '<ul class="krd-hints" id="krdHints"></ul>' +
      '<p class="krd-comp" id="krdComp"></p></div>' +
      (tee
        ? '<div class="krd-tee-note"><h3 class="sp-h3">' + I.tx(T("TEE probe", "TEE probe")) + '</h3><p class="sp-small">' +
          I.tx(T("The probe sits in the oesophagus. Set the depth, turn the shaft and the omniplane, and use flex to find the plane.",
            "The probe sits in the oesophagus. Set the depth, turn the shaft and the omniplane, and use flex to find the plane.")) + "</p></div>"
        : '<div class="krd-chest-row"><div class="krd-chest" id="krdChest" data-mm-per-px="0.6" role="application" aria-label="' +
          I.tx(T("Chest map. Drag to slide the probe, twist with two fingers to rotate.", "Chest map. Drag to slide the probe, twist with two fingers to rotate.")) + '">' +
          '<span class="krd-chest-label">' + I.esc(cur.window) + '</span><span class="krd-probe-dot" id="krdProbeDot" aria-hidden="true"><span class="krd-probe-marker"></span></span></div>' +
          '<div class="krd-strip krd-strip-v" id="krdTiltStrip" role="slider" aria-label="' + I.tx(T("Tilt. Drag up or down.", "Tilt. Drag up or down.")) + '" aria-valuemin="-80" aria-valuemax="80" aria-valuenow="0" tabindex="0"><span>Tilt</span></div></div>' +
          '<div class="krd-strip krd-strip-h" id="krdRockStrip" role="slider" aria-label="' + I.tx(T("Rock. Drag left or right.", "Rock. Drag left or right.")) + '" aria-valuemin="-60" aria-valuemax="60" aria-valuenow="0" tabindex="0"><span>Rock</span></div>') +
      '<div class="krd-controls">' + controls + "</div>" +
      '<div class="krd-gyro"><button type="button" class="sp-btn sec" data-act="kecho-syncprobe">' +
        I.tx(T("SyncProbe", "SyncProbe")) + '</button>' +
        '<button type="button" class="sp-btn sec" data-act="kecho-gyro" aria-pressed="' + gyroOn + '">' +
        I.tx(T("Use phone as probe", "Use phone as probe")) + '</button>' +
        '<button type="button" class="sp-btn sec" data-act="kecho-cal" id="krdCalBtn"' + (gyroOn ? "" : " disabled") + '>' +
        I.tx(T("Calibrate", "Calibrate")) + '</button>' +
        '<p class="sp-small" id="krdGyroStatus">' + I.esc(EL.gyroMsg || (gyroOn ? I.tx(T("Phone motion is driving the probe. Hold the phone as the probe and tap Calibrate at the starting pose.", "Phone motion is driving the probe.")) : I.tx(T("Off. Touch controls are in use. Turn this on only if you want to hold the phone as the probe.", "Off. Touch controls are in use.")))) + "</p></div>" +
      '<div class="krd-knobs-head"><button type="button" class="sp-btn sec sp-wide" data-act="kecho-knobs" aria-expanded="' + EL.knobsOpen + '">' +
        I.tx(T("Knobs", "Knobs")) + '</button></div>' +
      '<div class="krd-knobs" id="krdKnobs"' + (EL.knobsOpen ? "" : " hidden") + ">" +
        range("krdGain", I.tx(T("Gain", "Gain")), 0, 100, 1, EL.knobs.gain, "") +
        range("krdDepthK", I.tx(T("Depth", "Depth")), 80, 240, 5, EL.knobs.depth, " mm") +
        range("krdFocus", I.tx(T("Focus", "Focus")), 0, 100, 1, EL.knobs.focus, "") +
        range("krdFreq", I.tx(T("Frequency", "Frequency")), 1.5, 5, 0.5, EL.knobs.frequencyMHz, " MHz") +
        range("krdSectorW", I.tx(T("Sector width", "Sector width")), 40, 100, 5, EL.knobs.sectorDeg, " deg") +
        range("krdDR", I.tx(T("Dynamic range", "Dynamic range")), 30, 80, 5, EL.knobs.dynamicRange, " dB") +
        range("krdColourGain", I.tx(T("Colour gain", "Colour gain")), 0, 100, 1, EL.knobs.colourGain, "") +
        range("krdNyquist", I.tx(T("Colour Nyquist", "Colour Nyquist")), 0.2, 1.2, 0.1, EL.knobs.colourNyquistMs, " m/s") +
        '<div class="kel-tgc">' + EL.knobs.tgc.map(function (v, i) { return range("krdTgc" + i, "TGC " + (i + 1), 0, 100, 1, v, ""); }).join("") + "</div>" +
      "</div>" +
      '<h3 class="sp-h3">' + I.tx(T("ECG", "ECG")) + '</h3>' +
      '<canvas id="krdEcg" width="640" height="90" aria-label="' + I.tx(T("ECG strip, same cardiac cycle as the sector", "ECG strip")) + '"></canvas>' +
      '<p class="krd-note">' + I.ico("info") + "<span>" +
        I.tx(T("Free preview: parasternal long axis, parasternal short axis at the papillary muscles and apical four chamber at MBBS. The rest are part of StewardMD Pro.",
          "Free preview: parasternal long axis, parasternal short axis at the papillary muscles and apical four chamber at MBBS. The rest are part of StewardMD Pro.")) + "</span></p>" +
      "</div>";
  }

  /* One persistent set of live canvases for the whole session. I.paint
   * replaces the root innerHTML on every repaint, so a canvas in that
   * HTML is a new element each time and any GPU or 2D context bound to
   * the previous element keeps drawing into a detached node while the
   * visible canvas stays black. These elements are created once, held
   * here (outside the repainted HTML), and re-attached into the fresh
   * slots after every paint; moving a live element keeps its context
   * and drawing buffer. They are only (re)attached from mountEchoLab,
   * synchronously after the paint, so no frame lands while detached. */
  function ensureLiveCanvases() {
    if (EL.liveCanvases) return EL.liveCanvases;
    var doc = G.document; if (!doc || !doc.createElement) return null;
    function make(id, w, h, label, cls) {
      var c = doc.createElement("canvas");
      c.id = id; c.width = w; c.height = h;
      c.setAttribute("aria-label", label);
      if (cls) c.className = cls;
      return c;
    }
    EL.liveCanvases = {
      sector: make("krdSector", 640, 480, I.tx(T("Ultrasound sector image", "Ultrasound sector image")), ""),
      overlay: make("krdOverlay", 640, 480, I.tx(T("Doppler and measurement overlay. Drag to move the colour box, gate or cursor.", "Doppler overlay")), "kel-overlay"),
      spectrum: make("krdSpectrum", 640, 260, I.tx(T("Doppler spectrum with ECG", "Doppler spectrum")), "")
    };
    EL.liveCanvases.spectrum.hidden = true;
    return EL.liveCanvases;
  }
  function attachLiveCanvases() {
    var live = ensureLiveCanvases(); if (!live) return null;
    var doc = G.document;
    [["sector", "krdSectorSlot"], ["overlay", "krdSectorSlot"], ["spectrum", "krdSpectrumSlot"]].forEach(function (pair) {
      var slot = doc.getElementById(pair[1]), c = live[pair[0]];
      if (!slot || !c) return;
      if (!c.width) c.width = pair[0] === "spectrum" ? 640 : 640;
      if (!c.height) c.height = pair[0] === "spectrum" ? 260 : 480;
      if (c.parentNode !== slot) slot.appendChild(c);
    });
    live.spectrum.hidden = !(EL.mode === "pw" || EL.mode === "cw" || EL.mode === "mmode");
    return live;
  }

  function stopEchoLab() {
    /* Scan Lab paints into the repainted tab DOM, so its instance and
     * render loop must not outlive that DOM: stop it on every leave and
     * let mountEchoLab create a fresh one in the new #krdScanLab root. */
    if (EL.scanlab) { try { EL.scanlab.stop(); } catch (e) {} EL.scanlab = null; }
    if (EL.echolab) { try { EL.echolab.stop(); } catch (e) {} }
    if (EL.audioHandle) { try { EL.audioHandle.stop(); } catch (e) {} EL.audioHandle = null; }
    try { if (G.SMD_CLINIX_AUDIO && G.SMD_CLINIX_AUDIO.stopAll) G.SMD_CLINIX_AUDIO.stopAll(); } catch (e) {}
    if (EL.timer) { try { G.clearInterval(EL.timer); } catch (e) {} EL.timer = null; }
    EL.unbind.forEach(function (fn) { try { fn(); } catch (e) {} });
    EL.unbind = [];
  }
  function ecgValue(phase) {
    /* One beat, phase 0 to 1: small P, sharp QRS, rounded T. */
    function bump(c, w, a) { var d = (phase - c) / w; return a * Math.exp(-d * d); }
    return bump(0.12, 0.03, 0.12) + bump(0.30, 0.008, -0.18) + bump(0.33, 0.006, 1) + bump(0.36, 0.009, -0.28) + bump(0.55, 0.045, 0.22);
  }
  function drawEcgOnly(ec) {
    if (!ec || !ec.getContext) return;
    var ex = ec.getContext("2d"); if (!ex) return;
    var EW = ec.width, EH = ec.height;
    var dark = G.document.body && (G.document.body.classList.contains("dark") || G.document.body.classList.contains("v3-dark"));
    ex.fillStyle = dark ? "#04070a" : "#ffffff"; ex.fillRect(0, 0, EW, EH);
    ex.strokeStyle = dark ? "#3ee07a" : "#0c6b4f"; ex.lineWidth = 2; ex.beginPath();
    var cyc = EL.heart && EL.heart.state ? EL.heart.state().cycleTimeMs / Math.max(1, EL.heart.state().cycleMs || 857) : (Date.now() % 857) / 857;
    for (var x = 0; x < EW; x++) { var ph = (x / EW * 2 + cyc) % 1; var y = EH * 0.62 - ecgValue(ph) * EH * 0.48; if (x === 0) ex.moveTo(x, y); else ex.lineTo(x, y); }
    ex.stroke();
  }
  function drawEchoSector(force) {
    if (EL.echolab && !force) { /* the live renderer owns the sector canvas */ var ec2 = G.document && G.document.getElementById("krdEcg"); if (ec2) drawEcgOnly(ec2); return; }
    if (force && EL.echolab && EL.echolab.debug) { var dbg = null; try { dbg = EL.echolab.debug(); } catch (e) {} if (dbg && dbg.rendererCreated) return; /* one renderer per canvas: never paint over the live renderer */ }
    var cv = G.document && G.document.getElementById("krdSector");
    if (!cv || !cv.getContext) return;
    var ctx = null;
    try { ctx = cv.getContext("2d"); } catch (e) { ctx = null; }
    if (!ctx) return; /* the live renderer owns this canvas */
    var W = cv.width, H = cv.height;
    var dark = G.document.body && (G.document.body.classList.contains("dark") || G.document.body.classList.contains("v3-dark"));
    ctx.fillStyle = dark ? "#04070a" : "#0b1114";
    ctx.fillRect(0, 0, W, H);
    var p = EL.probe, cur = echoCurrentView();
    /* Same sector geometry as KARDIA_US layoutFor: apex centred at
     * the top, radius fills the canvas height (so at sectorDeg the
     * fan over-fills the width and is clipped by the canvas edges,
     * identically at 390 and 820 CSS widths over this fixed canvas),
     * half-angle sectorDeg/2 about the straight-down beam. Everything
     * below is clipped to that sector polygon, nothing paints outside. */
    var depthMm = EL.knobs.depth || 160;
    var halfRad = ((EL.knobs.sectorDeg || 80) / 2) * Math.PI / 180;
    var cx = W / 2, top = Math.min(H - 8, Math.round(H * 0.02) + 4), radius = H - top;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.arc(cx, top, radius, Math.PI / 2 - halfRad, Math.PI / 2 + halfRad);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "#10181d"; ctx.fillRect(0, 0, W, H);
    var drawn = false;
    if (!drawn && EL.geom && p && cur) {
      try {
        var now = Date.now();
        if (now - EL.lastCutAt > 180 || !EL.polys) {
          EL.lastCutAt = now;
          if (EL.heart) { EL.heart.step(90); EL.geom.update(); }
          var pl = p.plane();
          EL.polys = EL.geom.cut(pl.origin, pl.normal, pl.up, 260, 260);
        }
        var gain = 0.45 + EL.knobs.gain / 100;
        /* Cut points are (right, up) mm about the plane origin. The
         * apex sits depth*0.42 along +up from that origin (as in
         * KARDIA_US setProbe({viewId})), so a point's depth along the
         * down beam is depth*0.42 - up, at the US scale radius/depth. */
        var scale = radius / depthMm;
        EL.polys.forEach(function (poly) {
          if (!poly.points || poly.points.length < 2) return;
          var e = poly.acoustic ? poly.acoustic.echogenicity : 0.4;
          if (poly.acoustic && poly.acoustic.isBlood) e = 0.04;
          var g = Math.max(8, Math.min(235, Math.round(e * 235 * gain)));
          ctx.fillStyle = "rgb(" + g + "," + g + "," + Math.min(255, g + 6) + ")";
          ctx.beginPath();
          poly.points.forEach(function (pt, i) {
            var x = cx + pt[0] * scale, y = top + (depthMm * 0.42 - pt[1]) * scale;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.closePath(); ctx.fill();
        });
        drawn = true;
      } catch (e) { drawn = false; }
    }
    if (!drawn) {
      /* Schematic sector: fan outline and chamber arcs, honestly a
       * placeholder picture, labelled below the canvas. */
      ctx.strokeStyle = "rgba(220,235,230,0.55)"; ctx.lineWidth = 1.5;
      for (var i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(cx, top, radius * (0.25 + i * 0.22), Math.PI / 2 - halfRad, Math.PI / 2 + halfRad);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(200,220,215,0.20)";
      ctx.beginPath(); ctx.ellipse(cx - radius * 0.18, top + radius * 0.55, radius * 0.22, radius * 0.34, 0.2, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + radius * 0.22, top + radius * 0.5, radius * 0.17, radius * 0.27, -0.15, 0, 6.29); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(220,235,230,0.7)";
    ctx.beginPath(); ctx.moveTo(cx, top); ctx.arc(cx, top, radius, Math.PI / 2 - halfRad, Math.PI / 2 + halfRad); ctx.closePath(); ctx.stroke();
    var note = G.document.getElementById("krdSimNote");
    if (note) note.textContent = drawn && EL.geom ? "" :
      (G.KARDIA_US ? "" : I.tx(T("Simulator loading. The schematic sector is a placeholder until the live image arrives.", "Simulator loading.")));
    /* ECG strip on the same beat. */
    var ec = G.document.getElementById("krdEcg");
    if (ec && ec.getContext) {
      var ex = ec.getContext("2d"), EW = ec.width, EH = ec.height;
      ex.fillStyle = dark ? "#04070a" : "#ffffff"; ex.fillRect(0, 0, EW, EH);
      ex.strokeStyle = dark ? "#3ee07a" : "#0c6b4f"; ex.lineWidth = 2; ex.beginPath();
      var cyc = EL.heart && EL.heart.state ? EL.heart.state().cycleTimeMs / EL.heart.state().cycleMs : (Date.now() % 857) / 857;
      for (var x = 0; x < EW; x++) {
        var ph = (x / EW * 2 + cyc) % 1;
        var y = EH * 0.62 - ecgValue(ph) * EH * 0.48;
        if (x === 0) ex.moveTo(x, y); else ex.lineTo(x, y);
      }
      ex.stroke();
    }
  }
  function updateEchoLab() {
    var p = EL.probe, cur = echoCurrentView();
    if (!p || !cur) return;
    var doc = G.document, st8 = p.getState();
    var dot = doc.getElementById("krdProbeDot");
    if (dot) {
      var cl = p.clampsFor(cur.window);
      var fx = (st8.position.x - cl.positionX[0]) / Math.max(1, cl.positionX[1] - cl.positionX[0]);
      var fy = (st8.position.y - cl.positionY[0]) / Math.max(1, cl.positionY[1] - cl.positionY[0]);
      dot.style.transform = "translate(" + Math.round(fx * 220 - 110) + "px," + Math.round((1 - fy) * 110 - 55) + "px) rotate(" + Math.round(st8.rotationDeg) + "deg)";
    }
    var r;
    try { r = p.score(cur, { noCut: false }); } catch (e) { r = null; }
    if (!r) return;
    var scoreEl = doc.getElementById("krdScore");
    if (scoreEl) scoreEl.textContent = String(r.score);
    var fill = doc.getElementById("krdMeterFill");
    if (fill) fill.style.width = r.score + "%";
    var meter = doc.getElementById("krdMeter");
    if (meter) meter.setAttribute("aria-valuenow", String(r.score));
    var hints = doc.getElementById("krdHints");
    if (hints) hints.innerHTML = r.hints.slice(0, 4).map(function (h) { return "<li>" + I.esc(h) + "</li>"; }).join("");
    var comp = doc.getElementById("krdComp");
    if (comp) comp.textContent = I.tx(T("Plane " + r.distanceMm + " mm off, angle " + r.angleDeg + "° off, landmarks " + r.landmarksPresent + " of " + r.landmarksTotal + (r.hasForeshortening ? ", foreshortening " + r.foreshorteningMm + " mm" : "") + ".",
      "Plane " + r.distanceMm + " mm off, angle " + r.angleDeg + "° off."));
    var now = Date.now();
    if (r.withinTolerance) { if (!EL.holdSince) EL.holdSince = now; } else EL.holdSince = null;
    var ach = doc.getElementById("krdAchieved");
    if (ach) ach.hidden = !(EL.holdSince && now - EL.holdSince >= 1000);
    /* Sync sliders without stealing focus from the one being used. */
    [["krdRot", st8.rotationDeg], ["krdTiltR", st8.tiltDeg], ["krdRockR", st8.rockDeg],
     ["krdDepth", st8.depthCm], ["krdTurn", st8.rotationDeg], ["krdOmni", st8.omniplaneDeg], ["krdFlex", st8.flexDeg]].forEach(function (pair) {
      var el = doc.getElementById(pair[0]);
      if (el && doc.activeElement !== el) el.value = Math.round(pair[1]);
      var val = doc.getElementById(pair[0] + "Val");
      if (val && doc.activeElement !== el) {
        var isDeg = pair[0] !== "krdDepth";
        val.textContent = isDeg ? degStr(pair[1]) : Math.round(pair[1]) + " cm";
        if (el && isDeg) el.setAttribute("aria-valuetext", degText(pair[1]));
      }
    });
    /* The tilt and rock drag strips are angle sliders for screen readers:
       keep their spoken value in step with the probe, in words. */
    [["krdTiltStrip", st8.tiltDeg], ["krdRockStrip", st8.rockDeg]].forEach(function (strip) {
      var stripEl = doc.getElementById(strip[0]);
      if (stripEl) {
        stripEl.setAttribute("aria-valuenow", String(Math.round(strip[1])));
        stripEl.setAttribute("aria-valuetext", degText(strip[1]));
      }
    });
    drawEchoSector();
  }

  function ensureEchoLab() {
    if (EL.echolab || !G.KARDIA_ECHOLAB) return EL.echolab;
    var p = ensureEchoProbe(); if (!p || !EL.heart || !EL.geom) return null;
    EL.echolab = G.KARDIA_ECHOLAB.create({ doc: G.document, heart: EL.heart, geom: EL.geom, probe: p, knobs: EL.knobs, views: EL.views,
      getView: function () { return echoCurrentView(); },
      onFrameStart: function () { try { var S = G.KARDIA_SYNC; if (S && S.renderLatest) S.renderLatest(true); } catch (e) {} },
      fallbackDraw: function () { drawEchoSector(true); } });
    return EL.echolab;
  }
  function loadPathologyList() {
    var sel = G.document.getElementById("krdPathology"); if (!sel || sel.options.length > 1 || !G.fetch) return;
    var ids = ["aortic_stenosis","mitral_stenosis","mitral_regurgitation","aortic_regurgitation","tricuspid_regurgitation","dilated_cardiomyopathy","lv_hypertrophy","pericardial_effusion","cardiac_tamponade","pulmonary_hypertension"];
    ids.forEach(function (id) {
      G.fetch(echoBase() + "pathology/" + id + ".json").then(function (r) { return r.json(); }).then(function (d) {
        var o = G.document.createElement("option"); o.value = d.id; o.textContent = d.name; sel.appendChild(o);
        EL["path_" + d.id] = d;
        if (d.id === EL.pathologyId) fillSeverity(d);
      }).catch(function () {});
    });
    sel.addEventListener("change", function () { EL.pathologyId = sel.value; var d = EL["path_" + sel.value]; if (d) fillSeverity(d); else applyPathology(); });
    var sev = G.document.getElementById("krdSeverity");
    if (sev) sev.addEventListener("change", function () { EL.severity = sev.value; applyPathology(); });
  }
  function fillSeverity(d) {
    var sev = G.document.getElementById("krdSeverity"); if (!sev) return;
    sev.innerHTML = "";
    Object.keys(d.severities || {}).sort().forEach(function (k) { var o = G.document.createElement("option"); o.value = k; o.textContent = k; sev.appendChild(o); });
    EL.severity = sev.value; applyPathology();
  }
  function applyPathology() {
    var lab = ensureEchoLab(); var note = G.document.getElementById("krdPathologyNote");
    if (!EL.pathologyId) {
      if (EL.heart) EL.heart.setParams(G.KARDIA_HEART ? G.KARDIA_HEART.defaults() : {});
      if (EL.geom && EL.geom.setPathology) EL.geom.setPathology({ wallThicknessScale: 1, chamberDilation: {}, wallMotion: null, effusionMm: 0, leafletThickeningMm: 0, leafletRestriction: 0, vegetation: null, thrombus: null, septalDefect: null });
      if (note) note.textContent = "Normal heart.";
      return;
    }
    var d = EL["path_" + EL.pathologyId]; if (!d || !lab) return;
    lab.applyPathology(d, EL.severity);
    EL.pathology = d;
    if (note) note.textContent = d.name + ", " + EL.severity + ". ECG and sounds follow the same condition. Use Listen.";
  }
  function openMeasure() {
    var box = G.document.getElementById("krdMeasure"); if (!box || !G.KARDIA_MEASURE) return;
    box.hidden = false;
    var lab = ensureEchoLab(); if (!lab) return;
    var isSpec = (EL.mode === "pw" || EL.mode === "cw");
    var truth = EL.heart && G.KARDIA_MEASURE.groundTruth ? G.KARDIA_MEASURE.groundTruth(EL.heart) : {};
    try {
      if (isSpec) {
        EL.measureUI = G.KARDIA_MEASURE.createUI(box, { tool: "peakVelocity", quantity: "PeakVelocity", source: lab.spectrumSource(), truth: truth.PeakVelocity });
      } else {
        EL.measureUI = G.KARDIA_MEASURE.createUI(box, { tool: "simpson", quantity: "EF", source: lab.imageSource(), truth: truth.EF });
      }
    } catch (e) { box.textContent = "Measurement could not open."; }
  }
  function mountEchoLab() {
    stopEchoLab();
    var p = ensureEchoProbe(), cur = echoCurrentView();
    if (!p || !cur) { drawEchoSector(); return; }
    if (p.getState().window !== cur.window || EL.viewId !== cur.id) startEchoTarget(cur, false);
    else if (!EL._mountedFor) startEchoTarget(cur, false);
    EL._mountedFor = cur.id;
    var doc = G.document;
    /* Re-attach the persistent canvases into this paint's slots before
     * anything binds a context or looks them up: the renderer must be
     * created on (and only ever draw into) the element on screen. */
    var live = attachLiveCanvases();
    var chest = doc.getElementById("krdChest");
    if (chest) EL.unbind.push(p.bindTouchSurface(chest, { mmPerPx: 0.6 }));
    var tiltStrip = doc.getElementById("krdTiltStrip");
    if (tiltStrip) EL.unbind.push(p.bindDragControl(tiltStrip, "tilt", { degPerPx: 0.5 }));
    var rockStrip = doc.getElementById("krdRockStrip");
    if (rockStrip) EL.unbind.push(p.bindDragControl(rockStrip, "rock", { degPerPx: 0.5 }));
    if (!EL._changeBound) { EL._changeBound = true; p.onChange(function () { updateEchoLab(); }); }
    doc.querySelectorAll("[data-krange]").forEach(function (el) {
      el.addEventListener("input", function () {
        var id = el.getAttribute("data-krange"), val = parseFloat(el.value);
        var lbl = doc.getElementById(id + "Val");
        if (id === "krdGain") { EL.knobs.gain = val; if (lbl) lbl.textContent = Math.round(val); drawEchoSector(); return; }
        if (id === "krdDepthK") { EL.knobs.depth = val; if (lbl) lbl.textContent = Math.round(val) + " mm"; drawEchoSector(); return; }
        if (id === "krdFocus") { EL.knobs.focus = val; if (lbl) lbl.textContent = Math.round(val); return; }
        if (id === "krdFreq") { EL.knobs.frequencyMHz = val; if (lbl) lbl.textContent = val.toFixed(1) + " MHz"; return; }
        if (id === "krdSectorW") { EL.knobs.sectorDeg = val; if (lbl) lbl.textContent = Math.round(val) + " deg"; return; }
        if (id === "krdDR") { EL.knobs.dynamicRange = val; if (lbl) lbl.textContent = Math.round(val) + " dB"; return; }
        if (id === "krdColourGain") { EL.knobs.colourGain = val; if (lbl) lbl.textContent = Math.round(val); return; }
        if (id === "krdNyquist") { EL.knobs.colourNyquistMs = val; if (lbl) lbl.textContent = val.toFixed(1) + " m/s"; if (EL.echolab) EL.echolab.setMode(EL.mode); return; }
        if (id.indexOf("krdTgc") === 0) { EL.knobs.tgc[parseInt(id.slice(6), 10)] = val; if (lbl) lbl.textContent = Math.round(val); return; }
        if (id === "krdCine") { if (EL.echolab) EL.echolab.setCineBack(89 - val); return; }
        if (id === "krdRot") p.setState({ rotationDeg: val });
        else if (id === "krdTiltR") p.setState({ tiltDeg: val });
        else if (id === "krdRockR") p.setState({ rockDeg: val });
        else if (id === "krdDepth") p.setState({ depthCm: val });
        else if (id === "krdTurn") p.setState({ rotationDeg: val });
        else if (id === "krdOmni") p.setState({ omniplaneDeg: val });
        else if (id === "krdFlex") p.setState({ flexDeg: val });
        if (id === "krdDepth") { if (lbl) lbl.textContent = Math.round(val) + " cm"; }
        else { if (lbl) lbl.textContent = degStr(val); el.setAttribute("aria-valuetext", degText(val)); }
      });
    });
    /* Keyboard on the drag strips: arrows move by two degrees. */
    [["krdTiltStrip", "tiltDeg"], ["krdRockStrip", "rockDeg"]].forEach(function (pair) {
      var el = doc.getElementById(pair[0]);
      if (!el) return;
      el.addEventListener("keydown", function (e) {
        var d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 2 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -2 : 0;
        if (!d) return;
        e.preventDefault();
        var patch = {}; patch[pair[1]] = p.getState()[pair[1]] + d; p.setState(patch);
      });
    });
    st.onLeave = stopEchoLab;
    var lab = ensureEchoLab();
    if (lab) {
      lab.mount(live ? live.sector : doc.getElementById("krdSector"), live ? live.overlay : doc.getElementById("krdOverlay"), live ? live.spectrum : doc.getElementById("krdSpectrum"),
        { specReadout: doc.getElementById("krdSpecReadout"), fps: doc.getElementById("krdFps") });
      lab.setMode(EL.mode);
      if (EL.anatomyState === "idle") {
        EL.anatomyState = "loading";
        var loadBox = doc.getElementById("krdAnatomyLoad"), fill = doc.getElementById("krdAnatomyFill"), txt = doc.getElementById("krdAnatomyText");
        if (loadBox) loadBox.hidden = false;
        lab.loadRealAnatomy(function (done, total) {
          if (fill) fill.style.width = Math.round(done / Math.max(1, total) * 100) + "%";
          if (txt) txt.textContent = "Loading real anatomy. " + done + " of " + total + " chunks.";
        }).then(function (real) {
          EL.anatomyState = real ? "real" : "fallback";
          if (loadBox) loadBox.hidden = real;
          var note = doc.getElementById("krdSimNote");
          if (note && !real) note.textContent = lab.loadNote();
          if (txt && !real) txt.textContent = lab.loadNote();
        });
      }
    }
    loadPathologyList();
    updateEchoLab();
    EL.timer = G.setInterval(function () { EL.lastCutAt = 0; updateEchoLab(); }, 450);
  }

  function learnList() {
    try {
      var C = G.SMD_KARDIOX_CONTENT;
      if (C && C.ecgs && C.ecgs.length) return C.ecgs;
    } catch (e) {}
    return null;
  }

  function lessonRows(list, n) {
    return list.slice(0, n).map(function (e) {
      return I.row("klearn", ' data-id="' + I.esc(e.id) + '"', I.tile("book"), I.esc(e.title),
        e.category ? I.esc(e.category) : "", "");
    }).join("");
  }

  function echoHtml() {
    var W = host._learn && host._learn._w, ix = W && W.ix, lv = klevel(), pro = I.isPro();
    var head = '<h2 class="sp-h2">' + I.tx(T("Echo", "Echo")) + '</h2><p class="sp-small">' +
      I.tx(T("Echo lessons for the level above. The first three lessons in each area are free at MBBS; the rest are part of StewardMD Pro.", "Echo lessons for the level above. The first three lessons in each area are free at MBBS; the rest are part of StewardMD Pro.")) + "</p>";
    if (!ix) {
      if (W && W.err) return head + '<div class="sp-err krd-err" role="alert"><p>' +
        I.tx(T("Echo lessons did not load. Check the connection and try again.", "Echo lessons did not load. Check the connection and try again.")) +
        '</p><button type="button" class="sp-btn pri" data-act="kretry">' + I.ico("refresh") + " " + I.s("retry") + "</button></div>";
      return head + '<p class="sp-mut" role="status">' + I.tx(T("Loading echo lessons.", "Loading echo lessons.")) + "</p>";
    }
    if (!ix.units || !ix.units.length) return head + '<p class="sp-small">' + I.tx(T("No echo lessons yet.", "No echo lessons yet.")) + "</p>";
    var out = head;
    ix.units.forEach(function (u) {
      var ids = (u.lessons || []).filter(function (id) {
        var m = ix.lessons[id];
        return m && m.levels && m.levels.indexOf(lv) >= 0;
      });
      out += '<h3 class="sp-h3">' + I.tx(u.title) + "</h3>";
      if (!ids.length) {
        out += '<p class="sp-small">' + I.tx(T("No lessons at this level in this area.", "No lessons at this level in this area.")) + "</p>";
        return;
      }
      out += '<ul class="sp-rows">' + ids.map(function (id, i) {
        var m = ix.lessons[id], free = pro || (lv === "mbbs" && i < FREE_ECHO_PER_AREA);
        var title = I.esc(I.t(m.title)), line = (m.minutes ? m.minutes + " min" : "") + (free ? "" : " · Pro");
        if (!free) return I.row("kpro", "", I.tile("lock"), title, line, "");
        return I.row("lesson", ' data-l="' + I.esc(id) + '"', I.tile("book"), title, line, "");
      }).join("") + "</ul>";
    });
    return out;
  }

  function practiceHtml() {
    var bank = host._banks && host._banks[0], pro = I.isPro();
    var line = bank ? bank.line() : "";
    var rows = bank ? '<ul class="sp-rows">' + I.row("kbank", ' data-b="' + I.esc(bank.id) + '"', I.tile("list"),
      I.tx(T("Question bank", "Question bank")), I.tx(T("Explained echo questions and the timed exam", "Explained echo questions and the timed exam")), line) + "</ul>" : "";
    var note = pro ? "" : '<div class="krd-note">' + I.ico("lock") + "<span>" +
      I.tx(T("Free preview: the first " + FREE_BANK_QUESTIONS + " bank questions in a study set. The full bank and the timed exam beyond the free try are part of StewardMD Pro.", "Free preview: the first " + FREE_BANK_QUESTIONS + " bank questions in a study set. The full bank and the timed exam beyond the free try are part of StewardMD Pro.")) + "</span></div>";
    var body = bank ? rows + note : '<p class="sp-mut" role="status">' + I.tx(T("Loading questions.", "Loading questions.")) + "</p>";
    return '<div class="sp-scroll sp-pad"><div class="sp-col"><h2 class="sp-h2">' + I.tx(T("Practice", "Practice")) + "</h2>" + body + '<div id="krdPracticeMount"></div><div id="krdRealPatientSlotHost" data-krd-real-patient-slot-host hidden></div>' + "</div></div>";
  }

  function ecgHtml() {
    var list = learnList(), pro = I.isPro();
    var head = '<p class="sp-small">' + I.tx(T("The Learn ECG atlas and quiz, with no AI. Your progress stays in Learn ECG. Atlas pictures need a connection the first time.",
      "बिना AI वाला Learn ECG एटलस और प्रश्नोत्तरी। आपकी प्रगति Learn ECG में रहती है। एटलस की तस्वीरों को पहली बार कनेक्शन चाहिए।")) + "</p>";
    if (!list || !list.length) {
      return '<h2 class="sp-h2">' + I.tx(T("Learn ECG", "Learn ECG")) + "</h2>" + head +
        '<div class="sp-err krd-err" role="alert"><p>' +
        (!list
          ? I.tx(T("Learn ECG did not load. Check the connection and try again.", "Learn ECG लोड नहीं हुआ। कनेक्शन जाँचें और फिर कोशिश करें।"))
          : I.tx(T("No lessons yet. The atlas is being prepared.", "अभी कोई पाठ नहीं है। एटलस तैयार हो रहा है।"))) +
        '</p><button type="button" class="sp-btn pri" data-act="kretry">' + I.ico("refresh") + " " + I.s("retry") + "</button></div>";
    }
    var free = lessonRows(list, FREE_LESSONS);
    var rest = list.length > FREE_LESSONS
      ? '<div class="krd-note">' + I.ico("lock") + "<span>" +
        I.tx(T("Plus " + (list.length - FREE_LESSONS) + " more lessons in the full atlas. The full atlas is part of StewardMD Pro.",
          "पूरे एटलस में " + (list.length - FREE_LESSONS) + " और पाठ। पूरा एटलस StewardMD Pro का हिस्सा है।")) +
        '</span></div><p><button type="button" class="sp-btn sec sp-wide" data-act="kpro">' + I.ico("lock") + " " + I.s("seePro") + "</button></p>"
      : "";
    var openAll = pro
      ? '<p><button type="button" class="sp-btn pri sp-wide" data-act="klearn">' + I.ico("play") + " " +
        I.tx(T("Open the Learn ECG atlas", "Learn ECG एटलस खोलें")) + "</button></p>"
      : "";
    return '<h2 class="sp-h2">' + I.tx(T("Learn ECG", "Learn ECG")) + "</h2>" + head + openAll +
      '<h3 class="sp-h3">' + I.tx(T("Free preview", "मुफ़्त झलक")) + "</h3>" +
      '<ul class="sp-rows" aria-label="' + I.tx(T("Free preview lessons", "मुफ़्त झलक पाठ")) + '">' + free + "</ul>" +
      (pro ? "" : rest);
  }

  function learnHtml() {
    var paths = "";
    try {
      if (G.KARDIA_PATHS) {
        G.KARDIA_PATHS.attach(host);
        G.KARDIA_PATHS.setNavigator(function (f) { showTab("learn", f || null); }, function (t) { showTab(t); }, function () { if (tab() === "cases") showTab("cases"); });
        paths = G.KARDIA_PATHS.learnHtml();
      }
    } catch (e) { paths = ""; }
    if (paths && G.KARDIA_PATHS && G.KARDIA_PATHS.isOpen()) return '<div class="sp-scroll sp-pad"><div class="sp-col">' + paths + "</div></div>";
    return '<div class="sp-scroll sp-pad"><div class="sp-col">' + paths + echoHtml() + teachEntryHtml() + ecgHtml() + "</div></div>";
  }

  /* Teach pack entry on the Learn tab: five 30 minute bedside sessions. */
  function teachEntryHtml() {
    return '<h2 class="sp-h2">' + I.tx(T("For teachers", "For teachers")) + '</h2><ul class="sp-rows">' +
      I.row("kteach", ' data-u=""', I.tile("book"), I.tx(T("Teach pack", "Teach pack")),
        I.tx(T("Five 30 minute bedside sessions with the links to use", "Five 30 minute bedside sessions with the links to use")), "") + "</ul>";
  }
  function teachKindName(k) {
    return k === "view" ? "View" : k === "calc" ? "Calculator" : k === "lesson" ? "Lesson" : "Case";
  }
  function teachLinkRow(l) {
    return I.row("kteach-open", ' data-k="' + I.esc(l.kind) + '" data-id="' + I.esc(l.id) + '"',
      I.tile(l.kind === "view" ? "pulse" : l.kind === "calc" ? "calc" : l.kind === "case" ? "folder" : "book"),
      I.esc(resolveTitle(l.kind, l.id)),
      I.esc(teachKindName(l.kind)) + " · " + I.tx(T("Tap to open", "Tap to open")),
      '<span class="krd-link">' + I.esc(deepLink(l.kind, l.id)) + "</span>");
  }
  function draftNoteHtml() {
    return '<p class="krd-note">' + I.ico("info") + "<span>" +
      I.tx(T("Draft teaching content, to be verified by the owner before clinical use.",
        "Draft teaching content, to be verified by the owner before clinical use.")) + "</span></p>";
  }
  function teachHtml(unitId) {
    var T5 = G.KARDIA_TEACH;
    var head = '<div class="sp-scroll sp-pad"><div class="sp-col krd-teach">';
    if (!T5 || !T5.UNITS || !T5.UNITS.length) {
      return head + '<h2 class="sp-h2">' + I.tx(T("Teach pack", "Teach pack")) + "</h2>" +
        '<p class="sp-small">' + I.tx(T("Teach pack is not ready yet.", "Teach pack is not ready yet.")) + "</p></div></div>";
    }
    var u = unitId ? T5.unitById(unitId) : null;
    if (!u) {
      var rows = T5.UNITS.map(function (x) {
        return I.row("kteach", ' data-u="' + I.esc(x.id) + '"', I.tile("book"), I.esc(I.t(x.name)),
          I.esc(I.t(x.time)) + " · " + x.links.length + " " + I.tx(T("links", "links")), "");
      }).join("");
      return head + '<h2 class="sp-h2">' + I.tx(T("Teach pack", "Teach pack")) + "</h2>" +
        '<p class="sp-small">' + I.tx(T("Five 30 minute bedside sessions. Each lists its aims, the links to open, and a course note to copy.",
          "Five 30 minute bedside sessions. Each lists its aims, the links to open, and a course note to copy.")) + "</p>" +
        '<ul class="sp-rows">' + rows + "</ul>" + draftNoteHtml() + "</div></div>";
    }
    var objs = u.objectives.map(function (o) { return "<li>" + I.tx(o) + "</li>"; }).join("");
    var links = u.links.map(teachLinkRow).join("");
    return head + '<p><button type="button" class="sp-btn sec" data-act="kteach-list">' +
      I.tx(T("All teach units", "All teach units")) + "</button></p>" +
      '<h2 class="sp-h2">' + I.esc(I.t(u.name)) + "</h2>" +
      '<p class="sp-small">' + I.esc(I.t(u.time)) + "</p>" +
      "<p>" + I.tx(u.blurb) + "</p>" +
      '<h3 class="sp-h3">' + I.tx(T("Aims", "Aims")) + '</h3><ul class="krd-teach-objs">' + objs + "</ul>" +
      '<h3 class="sp-h3">' + I.tx(T("Links to use", "Links to use")) + '</h3><ul class="sp-rows">' + links + "</ul>" +
      '<h3 class="sp-h3">' + I.tx(T("Course note", "Course note")) + "</h3><p>" + I.tx(u.desc) + "</p>" +
      '<p><button type="button" class="sp-btn sec" data-act="kteach-copy" data-u="' + I.esc(u.id) + '">' +
      I.tx(T("Copy course note", "Copy course note")) + "</button></p>" +
      draftNoteHtml() + "</div></div>";
  }
  /* Teach pack screen: a Learn sub screen, so the tab bar stays on Learn. */
  function showTeach(unitId, focusSel) {
    /* Warm the title catalogues so linked rows show real names on the next paint. */
    try {
      loadEchoViews();
      if (G.KARDIA_CASES && G.KARDIA_CASES.ensureIndex) G.KARDIA_CASES.ensureIndex();
    } catch (e) {}
    TEACH.cur = unitId || null;
    I.setPref("ktab", "learn");
    st.view = "kteach";
    st.onBack = function () { showTab("learn"); return true; };
    st.again = function (f) { showTeach(TEACH.cur, f || null); };
    I.paint(I.markTop(I.tx(host.cfg.subtitle)) + tabsHtml("learn") + teachHtml(TEACH.cur), focusSel);
    scrollActiveTabIntoView();
  }

  function kardioxHtml() {
    return '<div class="sp-scroll sp-pad"><div class="sp-col">' +
      '<div class="krd-soon-hero"><span class="krd-soon-lead" aria-hidden="true">' + I.tile("bolt") + "</span>" +
      "<div><h2>" + I.tx(TAB_T.kardiox) + '</h2><p class="krd-soon-sub">' + I.tx(TAB_SUB.kardiox) + "</p></div></div>" +
      '<p class="sp-small">' + I.tx(T("AI reading of the ECG. It stays behind its access code until clinical sign-off, exactly as before.",
        "ECG की AI रीडिंग। क्लिनिकल अनुमति तक यह अपने एक्सेस कोड के पीछे ही रहेगी, बिल्कुल पहले जैसी।")) + "</p>" +
      '<p><button type="button" class="sp-btn pri sp-wide" data-act="kx">' +
      I.tx(T("Open KardiQ X", "KardiQ X खोलें")) + "</button></p>" +
      "</div></div>";
  }

  function echoBodyHtml() {
    /* A view deep link opens the scan pane for that exact target, with a
     * plain way back to the Probe Lab. The scan switch stays off the screen. */
    if (EL.labOnce === "scan" && EL.views) {
      return '<div class="sp-scroll krd-echo-scroll"><div class="krd-echo-col">' +
        '<p><button type="button" class="sp-btn sec" data-act="kecho-lab-once">' +
        I.tx(T("Back to Echo Lab", "इको लैब पर वापस")) + "</button></p>" + echoLabHtml() + "</div></div>";
    }
    var pane = labMode() === "probe" ? probeLabHtml() : echoLabHtml();
    return '<div class="sp-scroll krd-echo-scroll"><div class="krd-echo-col">' + pane + "</div></div>";
  }
  /* Angio Lab: the AngioView coronary simulator, whole, in a frame.
   * Phone, tablet and desktop layouts are the ones AngioView ships.
   * The frame fills the tab; the page inside scrolls. */
  function angioSrc() { return echoBase() + "angiolab/index.html"; }
  function angioHtml() {
    var textFirst = TF && (!tfHas3D() || TF_FALLBACK.angio) && !TF_FORCE.angio;
    return '<div class="sp-scroll krd-angio-scroll"><div class="krd-angio-col"><div class="krd-angio-wrap">' +
      '<p class="sp-small krd-angio-status" id="krdAngioStatus" role="status">' + I.tx(T("Loading AngioLAB.", "AngioLAB लोड हो रही है।")) + "</p>" +
      '<div class="krd-angio-err" id="krdAngioErr" hidden><p class="sp-small" role="alert">' +
      I.tx(T("AngioLAB did not load. Try again.", "AngioLAB लोड नहीं हुई। फिर कोशिश करें।")) +
      '</p><button type="button" class="sp-btn sec" data-act="kangio-retry">' + I.s("retry") + "</button></div>" +
      '<iframe id="krdAngioFrame" class="krd-angio-frame" title="AngioLAB" src="' + I.esc(angioSrc()) + '"' + (textFirst ? " hidden" : "") + '></iframe>' +
      '<div id="krdTextAngioSlot"' + (textFirst ? "" : " hidden") + ">" + (textFirst ? textAngioPaneHtml() : "") + "</div>" +
      "</div></div></div>";
  }
  /* The two embedded labs wear Kardia's own palette, light or dark (owner 2026-10-27: "it should look like a part of this app",
   * a black lab on a white page with cut white edges). Their pages are same-origin, so Kardia reads its own tokens from
   * .krd-root and writes them into the frame as a style: AngioLAB's --ink-* ramp and accent, the Probe Lab's --paper/--ink/--rule.
   * Re-applied whenever the app theme flips. */
  function parseColor(v) {
    v = String(v || "").trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
    if (m) { var h = m[1]; if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
    m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(v);
    return m ? [+m[1], +m[2], +m[3]] : null;
  }
  function mixRgb(a, b, f) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * f); }); }
  function rgbTri(c) { return c[0] + " " + c[1] + " " + c[2]; }
  function rgbHex(c) { return "#" + c.map(function (n) { return (n < 16 ? "0" : "") + n.toString(16); }).join(""); }
  function krdTokens() {
    var doc = G.document, root = doc && doc.querySelector ? doc.querySelector(".krd-root") : null;
    if (!root || !G.getComputedStyle) return null;
    var cs = G.getComputedStyle(root), t = {}, names = { bg: "--kd-bg", s1: "--kd-s1", s2: "--kd-s2", line: "--kd-line", text: "--kd-text", mut: "--kd-mut", acc: "--kd-acc" };
    for (var k in names) { t[k] = parseColor(cs.getPropertyValue(names[k])); if (!t[k]) return null; }
    t.dark = (t.bg[0] + t.bg[1] + t.bg[2]) / 3 < 110;
    return t;
  }
  function safeBottomPx() {
    try {
      var d = G.document, el = d.createElement("div");
      el.style.cssText = "position:absolute;visibility:hidden;padding-bottom:env(safe-area-inset-bottom,0px)";
      d.body.appendChild(el); var px = parseFloat(G.getComputedStyle(el).paddingBottom) || 0; d.body.removeChild(el); return Math.round(px);
    } catch (e) { return 0; }
  }
  function angioThemeCss(t, safeB) {
    var ramp = { 950: t.bg, 900: t.s1, 850: t.s2, 800: t.line, 700: mixRgb(t.line, t.mut, 0.25), 600: mixRgb(t.line, t.mut, 0.5), 500: mixRgb(t.line, t.mut, 0.75), 400: t.mut, 300: mixRgb(t.mut, t.text, 0.55), 200: t.text };
    var vars = Object.keys(ramp).map(function (n) { return "--ink-" + n + ":" + rgbTri(ramp[n]); }).join(";");
    return ":root{" + vars + ";--accent:" + rgbTri(t.acc) + ";--accent-dim:" + rgbTri(mixRgb(t.acc, t.bg, 0.45)) + ";--on-accent:" + onAccent(t.acc) + ";color-scheme:" + (t.dark ? "dark" : "light") + "}" +
      "html,body{background:rgb(var(--ink-950))!important;color:rgb(var(--ink-200))}" +
      ".app{padding-bottom:" + safeB + "px!important}";
  }
  /* Text on the accent: dark on a light accent, white on a deep one. */
  function onAccent(c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) > 150 ? "#04160a" : "#ffffff"; }
  function probeThemeCss(t, safeB) {
    return ":root,:root[data-theme=dark]{--paper:" + rgbHex(t.s1) + ";--rule:" + rgbHex(t.line) + ";--muted:" + rgbHex(t.mut) + ";--ink:" + rgbHex(t.text) + ";--krd-bg:" + rgbHex(t.bg) + ";--krd-s2:" + rgbHex(t.s2) + ";--krd-acc:" + rgbHex(t.acc) + ";--krd-on-acc:" + onAccent(t.acc) + ";color:" + rgbHex(t.text) + ";background:" + rgbHex(t.bg) + ";color-scheme:" + (t.dark ? "dark" : "light") + "}" +
      "html,body{background:" + rgbHex(t.bg) + "!important}" +
      "@media (max-width:699px){main{padding-bottom:" + (8 + safeB) + "px!important}}";
  }
  function applyFrameTheme(frame, kind) {
    try {
      var doc = frame && (frame.contentDocument || (frame.contentWindow && frame.contentWindow.document));
      var t = krdTokens();
      if (!doc || !doc.head || !t) return false;
      var safeB = safeBottomPx(), id = "krdFrameTheme", st = doc.getElementById(id);
      if (!st) { st = doc.createElement("style"); st.id = id; doc.head.appendChild(st); }
      st.textContent = kind === "angio" ? angioThemeCss(t, safeB) : probeThemeCss(t, safeB);
      if (kind === "probe") doc.documentElement.setAttribute("data-theme", t.dark ? "dark" : "light");
      doc.documentElement.setAttribute("data-krd-theme", t.dark ? "dark" : "light");
      return true;
    } catch (e) { return false; }
  }
  function watchFrameTheme(frame, kind) {
    var again = function () { applyFrameTheme(frame, kind); };
    again();
    if (frame._krdThemeMo || !G.MutationObserver || !G.document || !G.document.body) return;
    frame._krdThemeMo = new G.MutationObserver(function () { if (!frame.isConnected) { frame._krdThemeMo.disconnect(); return; } again(); });
    frame._krdThemeMo.observe(G.document.body, { attributes: true, attributeFilter: ["class"] });
  }
  /* iOS lays the lab page out narrower than its frame element (a ~20pt blank strip down the right, owner 2026-10-27, twice).
   * Measure the page's own viewport against the box and widen the frame by the shortfall; the box clips the excess. A no-op
   * where the page already fills the box (desktop, iPad). */
  function fillFrameWidth(frame) {
    function fit() {
      if (!frame.isConnected) { G.removeEventListener("resize", fit); return; }
      try {
        var box = frame.parentNode, want = box.clientWidth, fw = frame.contentWindow, de = frame.contentDocument && frame.contentDocument.documentElement;
        if (!want || !fw || !de) return;
        box.style.overflow = "hidden";
        frame.style.maxWidth = "none"; frame.style.flex = "0 0 auto";
        var w = want;
        for (var i = 0; i < 4; i++) {
          frame.style.width = w + "px";
          var got = de.clientWidth || fw.innerWidth || w, d = want - got;
          if (Math.abs(d) < 1) break;
          w = Math.max(want, w + d);
        }
      } catch (e) {}
    }
    fit(); G.setTimeout(fit, 300); G.setTimeout(fit, 1200); G.setTimeout(fit, 3000);
    if (frame.addEventListener) frame.addEventListener("load", function () { fit(); G.setTimeout(fit, 800); });
    G.addEventListener("resize", fit);
  }
  function mountAngioLab() {
    var doc = G.document; if (!doc || !doc.getElementById) return;
    var frame = doc.getElementById("krdAngioFrame"); if (!frame) return;
    var status = doc.getElementById("krdAngioStatus"), err = doc.getElementById("krdAngioErr");
    var slot = doc.getElementById("krdTextAngioSlot");
    var timer = null;
    function showText() {
      TF_FALLBACK.angio = true;
      if (timer) { try { G.clearTimeout(timer); } catch (e) {} timer = null; }
      if (frame) frame.hidden = true;
      if (slot) { if (!slot.innerHTML) slot.innerHTML = textAngioPaneHtml(); slot.hidden = false; }
      if (status) status.hidden = true;
    }
    function onLoad() { var fs = tfFrameState(frame); if (fs === "wait") return; if (fs === "fail") { onError(); return; } TF_FALLBACK.angio = false; if (timer) { try { G.clearTimeout(timer); } catch (e) {} timer = null; } if (status) status.hidden = true; if (err) err.hidden = true; watchFrameTheme(frame, "angio"); fillFrameWidth(frame); }
    function onError() { if (status) status.hidden = true; if (err) err.hidden = false; showText(); }
    if (TF && !tfHas3D() && !TF_FORCE.angio) { showText(); return; }
    if (frame.addEventListener) { frame.addEventListener("load", onLoad); frame.addEventListener("error", onError); }
    timer = G.setTimeout(function () { if (err) err.hidden = false; showText(); }, LAB_TIMEOUT_MS);
    try { if (frame.contentDocument && frame.contentDocument.readyState === "complete") onLoad(); } catch (e) {}
  }
  /* Lab full screen (see the shim in kardia-embed.js and kardia-unbrand.js): the frame reports on/off, Kardia hides its header and tabs. */
  var fsBound = false;
  function setLabFullscreen(on) {
    var root = G.document && G.document.querySelector ? G.document.querySelector(".krd-root") : null;
    if (!root) return;
    root.classList.toggle("krd-fs", !!on);
    G.setTimeout(function () { try { G.dispatchEvent(new G.Event("resize")); } catch (e) {} }, 60);
    G.setTimeout(function () { try { G.dispatchEvent(new G.Event("resize")); } catch (e) {} }, 400);
  }
  function bindLabFullscreen() {
    if (fsBound || !G.addEventListener) return; fsBound = true;
    G.addEventListener("message", function (e) {
      var d = e && e.data; if (!d || typeof d.krdFs !== "boolean") return;
      var f = G.document.querySelectorAll ? G.document.querySelectorAll("#krdProbeFrame,#krdAngioFrame") : [];
      for (var i = 0; i < f.length; i++) if (f[i].contentWindow === e.source) { setLabFullscreen(d.krdFs); return; }
    });
  }
  /* ================= Stable deep links (openDeep) =================
   * One link per view, calculator, lesson and case:
   * stewardmd://kardia/<kind>/<id>. The router (native-bridge.js parses the
   * URL, home.js SMD_openRoute forwards it) ends here. Each kind opens
   * exactly like a tap on that item, with the same Pro lock, so a link
   * never opens what a tap would not. Returns true when the link names an
   * existing item, false for an unknown kind or id. */
  var TEACH = { cur: null };
  var DEEP_KINDS = ["view", "calc", "lesson", "case"];
  function applyDeepView(id) {
    var list = EL.views ? EL.views.views : [], v = null, i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) v = list[i];
    if (!v) return false;
    if (echoViewLocked(v, klevel(), I.isPro())) { I.showPro(); return true; }
    EL.labOnce = "scan"; EL._mountedFor = null;
    startEchoTarget(v, false);
    return true;
  }
  function openDeepView(id) {
    id = String(id == null ? "" : id);
    if (!EL.views) {
      /* Catalogue still loading: hold the target and the scan pane; done() above applies it. */
      EL.pendingView = id; EL.labOnce = "scan";
      loadEchoViews();
      showTab("echo");
      return true;
    }
    var ok = applyDeepView(id);
    showTab("echo");
    if (!ok) I.toast("That view is not in Kardia.");
    return ok;
  }
  function openDeepLesson(id) {
    id = String(id == null ? "" : id);
    var W = host._learn && host._learn._w, m = W && W.ix && W.ix.lessons[id];
    showTab("learn");
    if (!m) { I.toast("That lesson is not in Kardia."); return false; }
    I.ACTIONS.lesson({ getAttribute: function (n) { return n === "data-l" ? id : null; } });
    return true;
  }
  function openDeepCase(id) {
    id = String(id == null ? "" : id);
    if (!G.KARDIA_CASES) { showTab("cases"); I.toast("Cases are not ready yet."); return false; }
    showTab("cases");
    var ok = false;
    try { ok = G.KARDIA_CASES.openCaseById(id); } catch (e) { ok = false; }
    if (!ok) I.toast("That case is not in Kardia.");
    return ok;
  }
  function routeDeep(kind, id) {
    kind = String(kind == null ? "" : kind).toLowerCase();
    id = String(id == null ? "" : id);
    if (DEEP_KINDS.indexOf(kind) < 0 || !id) { I.toast("That link did not match anything in Kardia."); return false; }
    if (kind === "view") return openDeepView(id);
    if (kind === "lesson") return openDeepLesson(id);
    if (kind === "case") return openDeepCase(id);
    /* calc */
    if (!G.KARDIA_CALC) { I.toast("Calculators are not ready yet."); return false; }
    showTab("calc");
    if (G.KARDIA_CALC.openCalc(id)) return true;
    I.toast("That calculator is not in Kardia.");
    return false;
  }
  /* KARDIA.openDeep(kind, id) or KARDIA.openDeep("stewardmd://kardia/calc/lv-ef").
   * Opens Kardia first when it is closed, then routes once the engine data has loaded. */
  function openDeep(a, b) {
    if (!on()) return false;
    var kind = a, id = b;
    if (b == null && typeof a === "string" && a.indexOf("://") >= 0) {
      var p = null;
      try { if (LINKS && LINKS.parse) p = LINKS.parse(a); } catch (e) {}
      if (!p) { if (host.isOpen()) I.toast("That link did not match anything in Kardia."); return false; }
      kind = p.kind; id = p.id;
    }
    if (!host.isOpen()) { S_PENDING_DEEP.kind = kind; S_PENDING_DEEP.id = id; S_PENDING_DEEP.on = true; host.open(); return true; }
    return routeDeep(kind, id);
  }
  var S_PENDING_DEEP = { on: false, kind: "", id: "" };
  function prettyId(id) {
    return String(id).replace(/[_.\-]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  /* Title for a linked item from already loaded data; a readable id when its
   * catalogue has not loaded yet (the loader repaints when it arrives). */
  function resolveTitle(kind, id) {
    try {
      var i, list;
      if (kind === "view" && EL.views) {
        list = EL.views.views;
        for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
      }
      if (kind === "calc" && G.KARDIA_CALC && G.KARDIA_CALC.calcById) {
        var c = G.KARDIA_CALC.calcById(id);
        if (c) return c.name;
      }
      if (kind === "lesson" && host._learn && host._learn._w && host._learn._w.ix) {
        var m = host._learn._w.ix.lessons[id];
        if (m) return I.t(m.title);
      }
      if (kind === "case" && G.KARDIA_CASES && G.KARDIA_CASES._state && G.KARDIA_CASES._state.index) {
        list = G.KARDIA_CASES._state.index.cases || [];
        for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i].title;
      }
    } catch (e) {}
    return prettyId(id);
  }
  function showTab(id, focusSel) {
    bindLabFullscreen(); setLabFullscreen(false);
    if (TABS.indexOf(id) < 0) id = "echo";
    if (id !== "echo") EL.labOnce = null;
    stopEchoLab();
    I.setPref("ktab", id);
    st.view = "hub"; st.again = function (f) { showTab(tab(), f || null); };
    I.leave();
    var lv = klevel();
    if (id === "cases" && G.KARDIA_CASES) {
      G.KARDIA_CASES.attach(host);
      G.KARDIA_CASES.setNavigator(function (f) { showTab("cases", typeof f === "string" ? f : null); });
      var cbody = "";
      try { cbody = G.KARDIA_CASES.html(); } catch (e) { cbody = '<div class="sp-scroll sp-pad"><div class="sp-col"><p class="sp-small" role="status">Cases could not open here. The text lessons still work in Learn.</p></div></div>'; }
      /* A case in progress paints its own top bar and progress; the list keeps the tab chrome. */
      if (G.KARDIA_CASES._state && G.KARDIA_CASES._state.curId) { I.paint(cbody, focusSel); try { if (G.KARDIA_PREMIUM && G.KARDIA_PREMIUM.onTab) G.KARDIA_PREMIUM.onTab(id); } catch (e) {} return; }
      var shelf = "";
      try {
        if (G.KARDIA_PATHS) {
          G.KARDIA_PATHS.attach(host);
          G.KARDIA_PATHS.setNavigator(function (f) { showTab("learn", f || null); }, function (t) { showTab(t); }, function () { if (tab() === "cases") showTab("cases"); });
          shelf = '<div class="sp-scroll sp-pad"><div class="sp-col">' + G.KARDIA_PATHS.casesShelfHtml() + "</div></div>";
        }
      } catch (e) { shelf = ""; }
      I.paint(I.markTop(I.tx(host.cfg.subtitle)) + tabsHtml(id) + shelf + cbody, focusSel);
      scrollActiveTabIntoView();
      try { if (G.KARDIA_PREMIUM && G.KARDIA_PREMIUM.onTab) G.KARDIA_PREMIUM.onTab(id); } catch (e) {}
      return;
    }
    if (id === "angio") {
      I.paint(I.markTop("") + tabsHtml(id) + angioHtml(), focusSel);
      scrollActiveTabIntoView();
      try { if (G.KARDIA_PREMIUM && G.KARDIA_PREMIUM.onTab) G.KARDIA_PREMIUM.onTab(id); } catch (e) {}
      mountAngioLab();
      return;
    }
    if (id === "calc" && G.KARDIA_CALC) {
      G.KARDIA_CALC.attach(host);
      G.KARDIA_CALC.setNavigator(function (arg) { if (arg === "echo") { showTab("echo"); return; } showTab("calc", typeof arg === "string" ? arg : null); });
      var calcBody = "";
      try { calcBody = G.KARDIA_CALC.html(); } catch (e) { calcBody = '<div class="sp-scroll sp-pad"><div class="sp-col"><p class="sp-small" role="status">Calculators could not open here. The text lessons still work in Learn.</p></div></div>'; }
      I.paint(I.markTop(I.tx(host.cfg.subtitle)) + tabsHtml(id) + calcBody, focusSel);
      scrollActiveTabIntoView();
      try { if (G.KARDIA_PREMIUM && G.KARDIA_PREMIUM.onTab) G.KARDIA_PREMIUM.onTab(id); } catch (e) {}
      try { G.KARDIA_CALC.mount(); } catch (e) {}
      return;
    }
    var body = "";
    try { body = id === "learn" ? learnHtml() : id === "practice" ? practiceHtml() : id === "kardiox" ? kardioxHtml() : id === "echo" ? echoBodyHtml() : soonHtml(id); }
    catch (e) { body = '<div class="sp-scroll sp-pad"><div class="sp-col"><p class="sp-small" role="status">This section could not open here. The text lessons still work in Learn.</p></div></div>'; }
    if (id === "echo") { I.paint(I.markTop("") + tabsHtml(id) + body, focusSel); }
    else I.paint(I.markTop(I.tx(host.cfg.subtitle)) + tabsHtml(id) + body, focusSel);
    scrollActiveTabIntoView();
    try { if (G.KARDIA_PREMIUM && G.KARDIA_PREMIUM.onTab) G.KARDIA_PREMIUM.onTab(id); } catch (e) {}
    if (id === "practice" && G.KARDIA_PRACTICE) { try { G.KARDIA_PRACTICE.mount(host); } catch (e) { var pm = G.document && G.document.getElementById ? G.document.getElementById("krdPracticeMount") : null; if (pm) pm.innerHTML = '<p class="sp-small" role="status">Drills could not open here. The text lessons still work in Learn.</p>'; } }
    if (id === "echo" && labMode() === "probe") mountProbeLab();
    else if (id === "echo" && EL.views) mountEchoLab();
    else if (id === "echo" && !EL.err) { loadEchoViews(); drawEchoSectorSoon(); }
  }
  function drawEchoSectorSoon() { /* paint waits for views; nothing to draw yet */ }

  function openKardioX() {
    try { G.localStorage.setItem("smd_kardiox", "1"); } catch (e) {}
    pendingOnClose = null;
    try { if (host.isOpen()) host.close(); } catch (e) {}
    if (G.KARDIOX && G.KARDIOX.open) G.KARDIOX.open();
    else I.toast("KardiQ X AI loading…");
  }

  I.ACTIONS.ktab = function (b) { showTab(b.getAttribute("data-t")); };
  I.ACTIONS.klevel = function (b) {
    var v = b.getAttribute("data-v");
    if (LEVELS.indexOf(v) < 0) return;
    if (v !== klevel() && levelLockedK(v)) { I.showPro(); return; }
    if (v === klevel()) return;
    I.setPref("klevel", v);
    I.setPref("level", v === "mbbs" ? "mbbs" : "resident");
    showTab(tab(), '[data-act=klevel][data-v="' + v + '"]');
  };
  I.ACTIONS.kbank = function (b) {
    var id = b.getAttribute("data-b");
    host._banks.forEach(function (x) { if (x.id === id) x.open(); });
    I.setRet(function () { showTab("practice"); }, "Back to Practice");
  };
  if (host._learn) I.ACTIONS.lnexit = function () { I.leave(); showTab("learn"); };
  I.ACTIONS.klearn = function (b) {
    var id = b.getAttribute && b.getAttribute("data-id");
    try {
      if (G.KARDIOX && G.KARDIOX.openLearn) { G.KARDIOX.openLearn(id || undefined); return; }
    } catch (e) {}
    I.toast("Learn ECG loading…");
  };
  I.ACTIONS.kx = function () {
    try {
      if (G.SMD_XACCESS && G.SMD_XACCESS.gate) { G.SMD_XACCESS.gate("kardiox", openKardioX); return; }
    } catch (e) {}
    openKardioX();
  };
  I.ACTIONS.kpro = function () { I.showPro(); };
  I.ACTIONS.kretry = function () { showTab(tab(), "[data-act=kretry]"); };
  I.ACTIONS["kecho-copylink"] = function () {
    var v = echoCurrentView();
    if (v) copyLink("view", v.id);
  };
  I.ACTIONS["kecho-lab-once"] = function () { EL.labOnce = null; showTab("echo"); };
  I.ACTIONS.kteach = function (b) {
    var u = b && b.getAttribute ? b.getAttribute("data-u") : "";
    showTeach(u || null, '[data-act=kteach][data-u="' + (u || "") + '"]');
  };
  I.ACTIONS["kteach-list"] = function () { showTeach(null, "[data-act=kteach-list]"); };
  I.ACTIONS["kteach-open"] = function (b) {
    routeDeep(b.getAttribute("data-k"), b.getAttribute("data-id"));
  };
  I.ACTIONS["kteach-copy"] = function (b) {
    var T5 = G.KARDIA_TEACH, u = T5 && T5.unitById(b.getAttribute("data-u"));
    if (!u) return;
    var text = I.t(u.name) + ". " + I.t(u.time) + ". " + I.t(u.desc);
    if (LINKS && LINKS.copy) LINKS.copy(text, function (m) { I.toast(m === "Link copied." ? "Course note copied." : m); });
  };
  I.ACTIONS["kecho-retry"] = function () { EL.err = false; EL.views = null; EL.loading = false; showTab("echo", "[data-act=kecho-retry]"); };
  I.ACTIONS["kecho-lab"] = function (b) {
    var v = b.getAttribute("data-v");
    if (v !== "probe" && v !== "scan") return;
    if (v === labMode()) return;
    I.setPref("klab", v);
    showTab("echo", '[data-act=kecho-lab][data-v="' + v + '"]');
  };
  I.ACTIONS["kecho-probe-retry"] = function () { TF_FORCE.echo = false; TF_FALLBACK.echo = false; showTab("echo", "[data-act=kecho-probe-retry]"); };
  I.ACTIONS["kangio-retry"] = function () { TF_FORCE.angio = false; TF_FALLBACK.angio = false; showTab("angio", "[data-act=kangio-retry]"); };
  I.ACTIONS["kecho-text-try3d"] = function () { TF_FORCE.echo = true; TF_FALLBACK.echo = false; showTab("echo", "[data-act=kecho-text-try3d]"); };
  I.ACTIONS["kangio-text-try3d"] = function () { TF_FORCE.angio = true; TF_FALLBACK.angio = false; showTab("angio", "[data-act=kangio-text-try3d]"); };
  I.ACTIONS["ktext-lesson"] = function (b) { var id = b && b.getAttribute ? b.getAttribute("data-l") : ""; if (id) routeDeep("lesson", id); };
  I.ACTIONS["kecho-view"] = function (b) {
    var id = b.getAttribute("data-v");
    var list = echoViewsForLevel(klevel());
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) continue;
      if (echoViewLocked(list[i], klevel(), I.isPro())) { I.showPro(); return; }
      EL._mountedFor = null;
      startEchoTarget(list[i], false);
      showTab("echo", '[data-act=kecho-view][data-v="' + id + '"]');
      return;
    }
  };
  I.ACTIONS["kecho-mode"] = function (b) {
    EL.mode = b.getAttribute("data-v");
    G.document.querySelectorAll("[data-act=kecho-mode]").forEach(function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-v") === EL.mode)); });
    var lab = ensureEchoLab(); if (lab) lab.setMode(EL.mode);
    var spec = G.document.getElementById("krdSpectrum"); if (spec) spec.hidden = !(EL.mode === "pw" || EL.mode === "cw" || EL.mode === "mmode");
  };
  I.ACTIONS["kecho-freeze"] = function (b) {
    EL.frozen = !EL.frozen; b.setAttribute("aria-pressed", String(EL.frozen));
    b.textContent = EL.frozen ? I.tx(T("Live", "Live")) : I.tx(T("Freeze", "Freeze"));
    var lab = ensureEchoLab(); if (lab) lab.setFrozen(EL.frozen);
    var cine = G.document.getElementById("krdCine"); if (cine) cine.disabled = !EL.frozen;
    var mb = G.document.getElementById("krdMeasureBtn"); if (mb) mb.disabled = !EL.frozen;
  };
  I.ACTIONS["kecho-measure"] = function () { openMeasure(); };
  I.ACTIONS["kecho-listen"] = function (b) {
    try {
      if (!G.SMD_CLINIX_AUDIO || !G.SMD_CLINIX_AUDIO.play) { I.toast("Sound is not available."); return; }
      var lab = ensureEchoLab();
      var kind = lab && EL.pathology ? lab.soundKind(EL.pathology) : "s1s2_normal";
      EL.audioHandle = G.SMD_CLINIX_AUDIO.play(kind, { beats: 4 });
      b.setAttribute("aria-pressed", "true");
      G.setTimeout(function () { b.setAttribute("aria-pressed", "false"); }, 4000);
    } catch (e) { I.toast("Sound is not available."); }
  };
  I.ACTIONS["kecho-knobs"] = function (b) {
    EL.knobsOpen = !EL.knobsOpen;
    var panel = G.document.getElementById("krdKnobs");
    if (panel) { panel.hidden = !EL.knobsOpen; b.setAttribute("aria-expanded", String(EL.knobsOpen)); }
  };
  /* SyncProbe (two-phone training): the button opens the SyncProbe role sheet;
     the module paints its link pill into #krdSyncPill and owns the rest. */
  I.ACTIONS["kecho-syncprobe"] = function () {
    try { if (G.KARDIA_SYNCPROBE) G.KARDIA_SYNCPROBE.open(); } catch (e) { I.toast("SyncProbe is not ready yet."); }
  };
  I.ACTIONS["kecho-gyro"] = function (b) {
    var p = ensureEchoProbe();
    if (!p) return;
    if (p.getState().gyroOn) {
      p.disableGyro(); EL.gyroMsg = "";
      showTab("echo", "[data-act=kecho-gyro]"); return;
    }
    p.requestGyroPermission().then(function (ok2) {
      var status = G.document.getElementById("krdGyroStatus");
      if (!ok2) {
        EL.gyroMsg = I.tx(T("Motion permission was not given. Touch controls stay on.", "Motion permission was not given. Touch controls stay on."));
        if (status) status.textContent = EL.gyroMsg;
        return;
      }
      p.enableGyro(); EL.gyroMsg = "";
      showTab("echo", "[data-act=kecho-gyro]");
    }, function () {
      EL.gyroMsg = I.tx(T("Motion is not available on this device. Touch controls stay on.", "Motion is not available on this device. Touch controls stay on."));
      var status = G.document.getElementById("krdGyroStatus");
      if (status) status.textContent = EL.gyroMsg;
    });
  };
  I.ACTIONS["kecho-cal"] = function () {
    var p = ensureEchoProbe();
    if (!p || !p.getState().gyroOn) return;
    /* Calibrate at the pose the phone is in now: the next attitude
     * sample the probe sees becomes the zero. */
    if (p.resetGyroCalibration) p.resetGyroCalibration();
    else p.calibrateGyro({ alpha: 0, beta: 0, gamma: 0 });
    var status = G.document.getElementById("krdGyroStatus");
    if (status) status.textContent = I.tx(T("Calibrated at this pose. Move the phone to move the probe.", "Calibrated at this pose. Move the phone to move the probe."));
  };

  /* Open on the engine host. The engine fetches kardia/tracks.json on first open; the tab screen does
     not need it, so paint after the load settles (first open) or at once ( later opens, config cached).
     Attached after the engine's own handlers, so the tab paint always wins, with no flash. */
  var baseOpen = host.open;
  var baseClose = host.close;
  var pendingOnClose = null;
  /* opts.deep ({kind, id}) routes one stable link after the engine data loads;
     opts.tab opens a specific Kardia tab; opts.onClose runs when Kardia closes. */
  host.open = function (opts) {
    if (!on()) return false;
    pendingOnClose = (opts && typeof opts.onClose === "function") ? opts.onClose : null;
    var r = baseOpen();
    if (!r) { pendingOnClose = null; return r; }
    var L = st.loading;
    if (L && !st.cfg && !st.err) L.then(function () { showReady(opts); }, function () { showReady(opts); });
    else showReady(opts);
    return r;
  };
  host.close = function () {
    var cb = pendingOnClose; pendingOnClose = null;
    var r = baseClose.apply(this, arguments);
    if (cb) { try { cb(); } catch (e) {} }
    return r;
  };
  function showReady(opts) {
    if (!host.isOpen()) return;
    var d = (opts && opts.deep) || (S_PENDING_DEEP.on ? S_PENDING_DEEP : null);
    S_PENDING_DEEP.on = false;
    if (d) { routeDeep(d.kind, d.id); return; }
    if (opts && opts.tab && TABS.indexOf(opts.tab) >= 0) { showTab(opts.tab); return; }
    showTab(tab());
  }

  /* Review Desk style "Read it" hooks and tests read these; the atlas itself stays untouched. */
  /* KARDIA.openDeep(kind, id): the deep link entry, like CLINIX.openDeep. */
  host.openDeep = openDeep;
  host._kardia = { tabs: TABS.slice(), levels: LEVELS.slice(), freeLessons: FREE_LESSONS, freeEchoPerArea: FREE_ECHO_PER_AREA, freeBankQuestions: FREE_BANK_QUESTIONS, on: on, openKardioX: openKardioX,
    openDeep: openDeep, link: function (kind, id) { return deepLink(kind, id); },
    freeEchoViews: FREE_ECHO_VIEWS.slice(),
    textFirst: { has3D: tfHas3D, isOffline: tfOffline, echoRows: function () { return TF ? TF.echoRows(EL.views, tfLessons(), LINKS) : []; }, angioRows: function () { return TF ? TF.angioRows(LINKS) : []; }, timeoutMs: LAB_TIMEOUT_MS },
    angioLab: { get src() { return angioSrc(); } },
    probeLab: {
      get mode() { return labMode(); },
      get src() { return probeLabSrc(); },
      setMode: function (v) { if (v !== "probe" && v !== "scan") return labMode(); I.setPref("klab", v); if (host.isOpen() && tab() === "echo") showTab("echo"); return labMode(); },
      injectNav: injectProbeNav,
      hideCss: PROBE_HIDE_CSS
    },
    echoLab: {
      get views() { return EL.views; },
      get probe() { return ensureEchoProbe(); },
      get viewId() { return EL.viewId; },
      setView: function (id) {
        var list = EL.views ? EL.views.views : [];
        for (var i = 0; i < list.length; i++) if (list[i].id === id) { EL._mountedFor = null; startEchoTarget(list[i], false); if (host.isOpen() && tab() === "echo") showTab("echo"); return true; }
        return false;
      },
      setProbeState: function (s) { var p = ensureEchoProbe(); if (p) { p.setState(s); updateEchoLab(); } return p ? p.getState() : null; },
      suspendLive: function () { var lab = ensureEchoLab(); if (lab && lab.suspend) lab.suspend(); if (EL.scanlab && EL.scanlab.suspend) EL.scanlab.suspend(); if (EL.timer) { try { G.clearInterval(EL.timer); } catch (e) {} EL.timer = null; } return true; },
      resumeLive: function () { var lab = ensureEchoLab(); if (lab && lab.resume) lab.resume(); if (EL.scanlab && EL.scanlab.resume) EL.scanlab.resume(); if (!EL.timer && host.isOpen() && tab() === "echo") EL.timer = G.setInterval(function () { EL.lastCutAt = 0; updateEchoLab(); }, 450); return true; },
      isLiveSuspended: function () { return !!(EL.echolab && EL.echolab.isSuspended && EL.echolab.isSuspended()); },
      getProbeState: function () { var p = ensureEchoProbe(); return p ? p.getState() : null; },
      getScore: function () { var p = ensureEchoProbe(), v = echoCurrentView(); return p && v ? p.score(v) : null; },
      diagnostics: function (id) { var lab = ensureEchoLab(); return lab && lab.diagnostics ? lab.diagnostics(id) : null; },
      get echolab() { return EL.echolab; },
      debug: function () {
        var d = EL.echolab && EL.echolab.debug ? EL.echolab.debug() : null;
        var sector = G.document && G.document.getElementById ? G.document.getElementById("krdSector") : null;
        return {
          rendererCreated: !!(d && d.rendererCreated),
          rendererMode: d ? d.rendererMode : null,
          rendererOnCurrentCanvas: !!(d && d.rendererOnCurrentCanvas),
          sectorConnected: !!(d && d.sectorConnected),
          sectorIsVisibleCanvas: !!(sector && G.document.elementFromPoint && (function () { var r = sector.getBoundingClientRect ? sector.getBoundingClientRect() : null; return !!(r && r.width && G.document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === sector); })()),
          rendererErrors: d ? d.rendererErrors : [],
          geometryMode: d ? d.geometryMode : (EL.geom ? "parametric" : "none"),
          chunksLoaded: d ? d.chunksLoaded : 0,
          loadedParts: d ? d.loadedParts : 0,
          anatomyState: EL.anatomyState,
          lastFrameAt: d ? d.lastFrameAt : 0,
          lastFrameMs: d ? d.lastFrameMs : 0,
          frames: d ? d.frames : 0,
          running: !!(d && d.running),
          hasSectorCanvas: !!sector,
          canvasWidth: d ? d.canvasWidth : (sector ? sector.width : null), canvasHeight: d ? d.canvasHeight : (sector ? sector.height : null),
          clientWidth: d ? d.clientWidth : (sector ? (sector.clientWidth || 0) : null), clientHeight: d ? d.clientHeight : (sector ? (sector.clientHeight || 0) : null),
          devicePixelRatio: d ? d.devicePixelRatio : 1,
          diag: (function () { try { var lab = EL.echolab; if (!lab || !lab.diagnostics) return null; var dg = lab.diagnostics(EL.viewId || "tte_a4c"); if (dg) delete dg.cut; return dg; } catch (e) { return null; } })(),
          hasHeart: !!EL.heart, hasGeom: !!EL.geom, hasProbe: !!EL.probe,
          globals: { us: !!G.KARDIA_US, geom: !!G.KARDIA_GEOM, doppler: !!G.KARDIA_DOPPLER, measure: !!G.KARDIA_MEASURE, heart: !!G.KARDIA_HEART, probe: !!G.KARDIA_PROBE, echolab: !!G.KARDIA_ECHOLAB },
          lastError: d ? d.lastError : ""
        };
      },
      get mode() { return EL.mode; },
      setMode: function (m) { EL.mode = m; var lab = ensureEchoLab(); if (lab) lab.setMode(m); return EL.mode; },
      get knobs() { return EL.knobs; },
      setKnob: function (k, v) { EL.knobs[k] = v; return EL.knobs; },
      applyPathology: function (cond, sev) { var lab = ensureEchoLab(); if (lab) lab.applyPathology(cond, sev); EL.pathology = cond; if (EL.scanlab && EL.scanlab.setPathology) EL.scanlab.setPathology({ id: cond && cond.id, severity: sev }); return lab ? lab.getSpectrum() : null; },
      freeze: function (f) { EL.frozen = !!f; var lab = ensureEchoLab(); if (lab) lab.setFrozen(f); },
      openMeasure: function () { openMeasure(); return EL.measureUI; },
      stateForView: function (id) { var p = ensureEchoProbe(); return p ? p.stateForView(id) : null; }
    } };
})(typeof window !== "undefined" ? window : this);
