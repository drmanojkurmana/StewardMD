/* endoreport.js - Endoscopy Clinical Reporting: the screens. ES5, buildless.
   Loaded on first open by endoreport-loader.js after endoreport-model/sync/store/capture/voice/pdf.js. Replaces the
   loader's stand-in window.ENDOREPORT with { open, isOpen, back, close }.

   A separate module from the Endoscopy Lab simulator: real procedures, real patients, so the rules are stricter.
   - Off unless the clinical flag smd_endoreport is on (endoreport-flags.js, default off).
   - Every screen and every PDF page says the build is not validated for clinical use while
     SMD_ENDOREPORT_FLAGS.CLINICAL_VALIDATED is false (a code constant).
   - One case at a time. Changing case clears the video buffer; a photograph made for one case is refused by another.
   - Nothing reaches the report until the clinician confirms it. Speech never signs. Signing needs the app lock
     (biometrics or PIN), the patient's identity reconfirmed, and the report previewed at its current revision.
   - Leaving the app stops the camera and the microphone; coming back asks for the patient check again.
   - Patient details stay in the encrypted case record. They never go into a URL, a log, a file name or MaiK.
   Screens: hub, new case, capture, review, preview, sign, settings. Layered back: sheet, then screen, then hub. */
(function (G) {
  "use strict";
  var M = G.ENDOREPORT_MODEL, Y = G.ENDOREPORT_SYNC, S = G.ENDOREPORT_STORE, C = G.ENDOREPORT_CAPTURE, V = G.ENDOREPORT_VOICE, P = G.ENDOREPORT_PDF;
  var F = G.SMD_ENDOREPORT_FLAGS;
  var ROOT_ID = "smdEndoreport";
  var VALIDATED = !!(F && F.CLINICAL_VALIDATED);
  var st = {
    view: "hub", c: null, sheet: null, pipe: null, voice: null, settings: null, saveT: 0, urls: {}, tray: [], ask: [],
    previewRev: -1, needCheck: false, maik: null, msg: "", calib: null, lastVoice: "", src: null, busy: false
  };

  /* ---------- helpers ---------- */
  function $(id) { return G.document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function icon(n) { return '<span class="erp-ic" aria-hidden="true">' + n + "</span>"; }
  function toast(t) { try { if (G.toast) { G.toast(t); return; } } catch (e) {} st.msg = t; var m = $("erpMsg"); if (m) { m.textContent = t; m.hidden = false; } }
  function hm(ms) { if (!ms) return ""; var d = new Date(ms); function p(n) { return n < 10 ? "0" + n : "" + n; } return p(d.getDate()) + "/" + p(d.getMonth() + 1) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function root() {
    var el = $(ROOT_ID);
    if (!el) {
      el = G.document.createElement("div");
      el.id = ROOT_ID; el.className = "erp-overlay ev-classic";
      // A rapid close and reopen must not leave the full screen translated offscreen by dialog-motion.
      el.setAttribute("data-own-motion", "");
      el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "EndoScribe");
      el.addEventListener("click", onClick);
      el.addEventListener("change", onChange);
      el.addEventListener("keydown", onKey);
      G.document.body.appendChild(el);
    }
    return el;
  }
  function banner() {
    return VALIDATED ? "" : '<p class="erp-val" role="note">' + icon("science") + "Validation build. Not for clinical use. Every page of every report says so.</p>";
  }
  function paint(html) {
    var el = root();
    el.innerHTML = html + '<p class="erp-msg" id="erpMsg" role="status" aria-live="polite"' + (st.msg ? "" : " hidden") + ">" + esc(st.msg) + "</p>";
    st.msg = "";
    return el;
  }
  function top(backLabel, title, sub, extra) {
    return '<header class="erp-top"><button class="erp-back" data-act="back" aria-label="' + esc(backLabel) + '">' + icon("arrow_back") + "</button>" +
      '<div class="erp-title"><h1>' + esc(title) + "</h1>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + "</div>" + (extra || "") + "</header>" + banner();
  }
  function statusBar(on) {
    try {
      var SB = G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.StatusBar;
      if (on) { if (SB && SB.setStyle) SB.setStyle({ style: "LIGHT" }); if (SB && SB.setBackgroundColor) SB.setBackgroundColor({ color: "#f5f9fd" }); return; }
      if (G.SMD_THEME_REVEAL && G.SMD_THEME_REVEAL.syncSystemUI) G.SMD_THEME_REVEAL.syncSystemUI();
    } catch (e) {}
  }
  function storeOK() { return !!(G.indexedDB && G.crypto && G.crypto.subtle); }
  function patientLine(c) {
    var p = (c && c.patient) || {};
    return [p.name, p.mrn, p.id2, p.ageSex].filter(Boolean).join("  |  ");
  }
  function save() {
    if (!st.c || st.c.status==="signed") return;
    if (st.saveT) G.clearTimeout(st.saveT);
    var c = st.c;
    st.saveT = G.setTimeout(function () { st.saveT = 0; S.saveCase(c).catch(function () { toast("Could not save on this device. Keep the app open and try again."); }); }, 350);
  }
  function saveNow() {
    if (!st.c || st.c.status === "signed") return Promise.resolve();
    if (st.saveT) { G.clearTimeout(st.saveT); st.saveT = 0; }
    return S.saveCase(st.c);
  }
  function dropUrls() { Object.keys(st.urls).forEach(function (k) { try { G.URL.revokeObjectURL(st.urls[k]); } catch (e) {} }); st.urls = {}; }
  function photoUrl(ph) {
    if (st.urls[ph.id]) return Promise.resolve(st.urls[ph.id]);
    var cid = st.c.id;
    return S.getBlob(cid, ph.storeKey).then(function (bytes) {
      if (!bytes || !st.c || st.c.id !== cid) return "";
      var u = G.URL.createObjectURL(new G.Blob([bytes], { type: "image/jpeg" }));
      st.urls[ph.id] = u; return u;
    });
  }
  function fillThumbs() {
    if (!st.c) return;
    var imgs = root().querySelectorAll("img[data-photo]");
    Array.prototype.forEach.call(imgs, function (im) {
      var ph = M.photoById(st.c, im.getAttribute("data-photo")); if (!ph) return;
      photoUrl(ph).then(function (u) { if (u) im.src = u; });
    });
  }

  /* ---------- open, close, back ---------- */
  function open() {
    if (!F || !F.bool("smd_endoreport")) return false;
    var el = root();
    if (!el.classList.contains("on")) { try { st._prevFocus = G.document.activeElement; } catch (e) { st._prevFocus = null; } }
    try { if (G.SMD_hideHome) G.SMD_hideHome(); } catch (e) {}
    el.classList.add("on");
    G.document.body.classList.add("erp-lock");
    statusBar(true);
    G.document.addEventListener("visibilitychange", onVisibility);
    loadSettings().then(function () { return S.purge(); }).then(null, function () {}).then(renderHub);
    return true;
  }
  function close() {
    stopLive();
    if (st.c) { saveNow().catch(function () {}); }
    G.document.removeEventListener("visibilitychange", onVisibility);
    var el = $(ROOT_ID);
    if (el) { el.classList.remove("on"); el.innerHTML = ""; }
    G.document.body.classList.remove("erp-lock");
    statusBar(false);
    dropUrls();
    try { S.forget(); } catch (e) {}
    st.c = null; st.view = "hub"; st.sheet = null; st.tray = []; st.ask = []; st.maik = null; st.needCheck = false;
    try { if (G.SMD_showHome) G.SMD_showHome(); } catch (e) {}
    try { if (st._prevFocus && st._prevFocus.focus) st._prevFocus.focus(); } catch (e) {}
  }
  function isOpen() { var el = $(ROOT_ID); return !!(el && el.classList.contains("on")); }
  function back() {
    if (!isOpen()) return false;
    if (st.signing) return true;
    if (st.sheet) { closeSheet(); return true; }
    if (st.view === "hub") { close(); return true; }
    if (st.view === "live") { leaveLive(); return true; }
    if (st.view === "preview" || st.view === "sign") { renderReview(); return true; }
    if (st.view === "review" && st.c && st.c.status !== "signed" && st.src) { renderLive(); return true; }
    stopLive(); st.c && saveNow().catch(function () {}); st.c = null; dropUrls(); renderHub();
    return true;
  }
  function onVisibility() {
    if (G.document.visibilityState !== "hidden") return;
    // Leaving the app: camera and microphone off, the buffer cleared, and the patient checked again on return.
    if (st.pipe) { st.pipe.stop("hidden"); }
    if (st.voice) { try { st.voice.pause(); } catch (e) {} }
    if (st.c) { st.needCheck = true; saveNow().catch(function () {}); }
  }

  /* ---------- settings (hospital branding and signatory; no patient data) ---------- */
  function loadSettings() {
    return S.getSetting("brand").then(function (b) {
      st.settings = b || {};
      return S.getSetting("calibration");
    }).then(function (cal) { st.settings.calibration = cal || {}; }, function () { st.settings = st.settings || {}; st.settings.calibration = {}; });
  }

  /* ---------- hub ---------- */
  function renderHub() {
    stopLive(); st.view = "hub"; st.c = null; st.sheet = null; st.tray = []; st.ask = []; st.maik = null; dropUrls();
    if (!storeOK()) {
      paint(top("Close", "EndoScribe", "") + '<div class="erp-scroll"><div class="erp-col"><p class="erp-lead">Secure storage is not available on this device, so reports cannot be kept here.</p></div></div>');
      return;
    }
    paint(top("Close EndoScribe", "EndoScribe", "OGD and colonoscopy") +
      '<div class="erp-scroll"><div class="erp-col">' +
      '<div id="erpRecover"></div><div class="erp-over">Create a procedure report</div>' +
      '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="new" data-id="ogd">' + icon("medical_services") + "<span>Upper GI<small>OGD examination</small></span>" + icon("add") + "</button>" +
      '<button class="erp-btn erp-pri" data-act="new" data-id="colon">' + icon("gastroenterology") + "<span>Colonoscopy<small>Lower GI examination</small></span>" + icon("add") + "</button></div>" +
      '<h2 class="erp-h2">Reports on this device</h2><div id="erpList" class="erp-list"><p class="erp-mut">Loading...</p></div>' +
      '<h2 class="erp-h2">Set up</h2><button class="erp-card" data-act="settings"><span class="erp-card-t">' + icon("apartment") + "Hospital, signatory and storage</span>" +
      '<span class="erp-card-b erp-mut">Letterhead and logo for the PDF, your name and registration, and how long drafts are kept.</span></button>' +
      '<p class="erp-small erp-mut">Reports are encrypted on this phone (' + esc(S.mode() === "keychain" ? "key in the iOS Keychain or Android Keystore" : "key held by this device's browser storage") + "). Unsigned drafts are removed after " + S.DRAFT_DAYS + " days.</p>" +
      "</div></div>");
    S.getActive().then(function (a) {
      if (!a || !a.caseId) return;
      var box = $("erpRecover"); if (!box) return;
      box.innerHTML = '<div class="erp-alert">' + icon("restore") + '<div><b>A report was left open.</b><p class="erp-small">You can carry on with it. You will be asked to check the patient again first.</p>' +
        '<button class="erp-btn" data-act="recover" data-id="' + esc(a.caseId) + '">Carry on</button></div></div>';
    }, function () {});
    S.listCases().then(function (rows) {
      var box = $("erpList"); if (!box) return;
      if (!rows.length) { box.innerHTML = '<p class="erp-mut">No reports yet.</p>'; return; }
      box.innerHTML = rows.map(function (r) {
        return '<div class="erp-item"><button class="erp-item-main" data-act="opencase" data-id="' + esc(r.id) + '">' +
          '<span class="erp-item-t">' + esc(r.label || (r.unreadable ? "Cannot be opened on this device" : "Patient not named")) + "</span>" +
          '<span class="erp-item-b">' + (r.procedure === "colon" ? "Colonoscopy" : "OGD") + " · " + (r.status === "signed" ? "Signed" : "Draft") + " · " + esc(hm(r.updated)) + "</span></button>" +
          '<button class="erp-icbtn" data-act="delcase" data-id="' + esc(r.id) + '" aria-label="Delete this report">' + icon("delete") + "</button></div>";
      }).join("");
    }, function () { var box = $("erpList"); if (box) box.innerHTML = '<p class="erp-mut">Reports could not be read on this device.</p>'; });
  }

  /* ---------- new case ---------- */
  function renderNew(proc) {
    st.view = "new"; st.newProc = proc;
    var s = st.settings || {};
    var cloud = F.bool("smd_endoreport_cloud"), net = F.bool("smd_endoreport_net");
    paint(top("Back to reports", proc === "colon" ? "New colonoscopy" : "New OGD", "Patient and procedure") +
      '<form class="erp-scroll" id="erpNewForm" autocomplete="off"><div class="erp-col">' +
      '<p class="erp-small erp-mut">Two identifiers are needed. They stay encrypted on this phone and are printed on the report.</p>' +
      '<h2 class="erp-h2">Patient details</h2>' +
      field("name", "Patient name", "", true) + field("mrn", "Hospital ID (UHID or MRN)", "", true) +
      field("id2", "Second identifier (date of birth or IP number)", "", true) + field("ageSex", "Age and sex", "") +
      '<h2 class="erp-h2">Clinical team</h2>' +
      field("referrer", "Referred by", "") + field("endoscopist", "Endoscopist", s.signatory || "") + field("assistant", "Assistant", "") +
      '<h2 class="erp-h2">Capture settings</h2>' +
      '<label class="erp-check"><input type="checkbox" name="consentImages" checked> Photographs may be stored with this report</label>' +
      (cloud ? '<label class="erp-check"><input type="checkbox" name="cloudDraft"> Let MaiK suggest wording for the draft. Only findings text is sent, never names, IDs, audio or images.</label>' : "") +
      '<h2 class="erp-h2">Language you will dictate in</h2>' +
      seg("lang", [["en", "English"], ["hi", "Hindi"], ["te", "Telugu"], ["mixed", "Mixed"]], "en") +
      '<p class="erp-small erp-mut">The report is always written in English. Words that change meaning in translation are flagged for you to check.</p>' +
      '<h2 class="erp-h2">Pictures from</h2>' +
      seg("source", [["camera", "Phone camera at the monitor"]].concat(net ? [["network", "Network video"]] : []).concat(C.nativeAvailable() ? [["capture", "Capture device"]] : []).concat([["none", "No pictures"]]), "camera") +
      (C.nativeAvailable() ? '<label class="erp-field" id="erpTowerBox" hidden><span>Video input</span><select id="erpTower" name="tower"><option value="">Choose a connected device</option></select></label>' : "") +
      (net ? '<div class="erp-netbox" id="erpNet" hidden>' + field("streamUrl", "Video address on the hospital network (WebRTC)", "") +
        '<p class="erp-small erp-mut">RTSP streams are not supported in this app build. Use a WebRTC address' + (C.nativeAvailable() ? ", a capture device" : "") + " or the phone camera.</p></div>" : "") +
      '<button type="submit" class="erp-btn erp-pri erp-wide">' + icon("play_arrow") + "Start</button>" +
      "</div></form>");
  }
  function field(name, label, value, req) {
    return '<label class="erp-field"><span>' + esc(label) + (req ? ' <b aria-hidden="true">*</b>' : "") + '</span><input name="' + name + '" value="' + esc(value) + '"' + (req ? " required" : "") + ' spellcheck="false" autocapitalize="words"></label>';
  }
  function seg(name, opts, val) {
    return '<div class="erp-seg" role="radiogroup">' + opts.map(function (o) {
      return '<label class="erp-seg-o"><input type="radio" name="' + name + '" value="' + o[0] + '"' + (o[0] === val ? " checked" : "") + "><span>" + esc(o[1]) + "</span></label>";
    }).join("") + "</div>";
  }
  function refreshTower() {
    var select=$("erpTower"); if (!select) return;
    select.options.length=1; select.options[0].text="Looking for capture devices";
    C.towerSources().then(function (sources) {
      if ($("erpTower")!==select) return;
      select.options[0].text=sources.length ? "Choose a capture device" : "No device found. Reconnect and reselect capture.";
      sources.forEach(function (x,i) { select.add(new G.Option(x.name || ("Input "+(i+1)),String(x.id))); });
      if (sources.length===1) select.selectedIndex=1;
    },function () { select.options[0].text="Could not list capture devices"; });
  }
  function submitNew(form) {
    var d = {}; Array.prototype.forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === "checkbox") d[e.name] = e.checked; else if (e.type === "radio") { if (e.checked) d[e.name] = e.value; } else d[e.name] = String(e.value || "").trim(); });
    if (!d.name || !d.mrn || !d.id2) { toast("Enter the patient's name and two identifiers."); return; }
    if (d.source==="capture" && !d.tower) { toast("Choose a connected capture device."); return; }
    if (d.source === "network") {
      var chk = C.parseStreamUrl(d.streamUrl || "");
      if (!chk.ok) { toast(chk.reason); return; }
      if (chk.kind === "rtsp") { toast("RTSP streams are not supported in this app build. Use a WebRTC address" + (C.nativeAvailable() ? ", a capture device" : "") + " or the phone camera."); return; }
    }
    var c = M.newCase({ procedure: st.newProc, cloudDraft: !!d.cloudDraft && F.bool("smd_endoreport_cloud"), consentImages: d.consentImages !== false,
      patient: { name: d.name, mrn: d.mrn, id2: d.id2, ageSex: d.ageSex, label: d.name + " · " + d.mrn },
      author: d.endoscopist });
    c.meta = { referrer: d.referrer, endoscopist: d.endoscopist, assistant: d.assistant, lang: d.lang || "en", source: d.source || "camera", tower:d.source==="capture"?d.tower:null, streamUrl: d.source === "network" ? d.streamUrl : "", date: Date.now() };
    st.busy = true;
    S.createCase(c).then(function () { return S.setActive(c.id); }).then(function () {
      st.busy = false; st.c = c; st.previewRev = -1; st.needCheck = false; st.tray = []; st.ask = [];
      if (c.meta.source === "none") { startVoiceOnly(); return; }
      renderLive();
    }, function () { st.busy = false; toast("The report could not be created on this device."); });
  }

  /* ---------- opening a saved case (and crash recovery) ---------- */
  function openCase(id, recovering) {
    S.loadCase(id).then(function (c) {
      if (!c) { toast("That report is no longer on this device."); S.setActive(null); renderHub(); return; }
      st.c = c; st.previewRev = -1; st.tray = []; st.ask = []; st.maik = null;
      if (c.status === "signed") { renderPreview(); return; }
      if (recovering) { st.needCheck = true; }
      renderReview();
    }, function () { toast("That report could not be opened on this device."); });
  }
  // Ask the clinician to confirm the patient before carrying on after a gap (recovery, or back from another app).
  function patientCheck(next) {
    var c = st.c; if (!c) return;
    openSheet('<h2 class="erp-h2">Is this the patient in the room?</h2><p class="erp-big">' + esc(patientLine(c)) + "</p>" +
      '<p class="erp-small erp-mut">' + (c.procedure === "colon" ? "Colonoscopy" : "OGD") + ", started " + esc(hm(c.createdAt)) + ".</p>" +
      '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="checkyes">Yes, carry on</button><button class="erp-btn" data-act="checkno">No, close it</button></div>', { next: next });
  }

  /* ---------- live capture ---------- */
  function renderLive() {
    var c = st.c; if (!c) return renderHub();
    if (st.needCheck) { st.view = "live"; paintLiveShell(); patientCheck(function () { startSources(); }); return; }
    st.view = "live";
    paintLiveShell();
    startSources();
  }
  function paintLiveShell() {
    var c = st.c;
    var src = (c.meta && c.meta.source) || "camera";
    paint(top("Leave capture", c.procedure === "colon" ? "Colonoscopy" : "OGD", patientLine(c),
      '<button class="erp-finish" data-act="toreview">Review</button>') +
      '<div class="erp-live">' +
      // Viewfinder first: it is what the clinician aims. The outline and the dimmed surround show the part that is kept.
      (src === "none" ? "" : '<section class="erp-vf" aria-label="Camera">' +
        '<div class="erp-stage" id="erpStage"><div class="erp-vid" id="erpVid"></div>' +
        '<svg class="erp-quad" id="erpQuad" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>' +
        '<span class="erp-vf-rec" id="erpVfRec" hidden><i aria-hidden="true"></i>REC</span>' +
        '<p class="erp-guide" id="erpGuide" role="status" aria-live="polite" hidden></p>' +
        '<div class="erp-lost" id="erpLost" hidden>' + icon("videocam_off") + "<span>No picture. Check the monitor and the camera.</span></div></div>" +
        '<div class="erp-shutter-row"><button type="button" class="erp-side" data-act="prevview">' + icon("history") + "<span>Previous view</span></button>" +
        '<button type="button" class="erp-shutter" data-act="capture" aria-label="Capture photo now"><span aria-hidden="true"></span></button>' +
        '<button type="button" class="erp-side" data-act="calibrate">' + icon("crop_free") + "<span>Adjust screen</span></button></div></section>") +
      // The dictation bar: right under the picture, so the clinician sees at a glance whether the phone hears them.
      '<section class="erp-rec" id="erpRec" data-state="starting" aria-label="Dictation">' +
        '<div class="erp-rec-row"><span class="erp-rec-dot" aria-hidden="true"></span>' +
        '<span class="erp-rec-lab" id="erpRecLab" role="status" aria-live="polite">Starting microphone</span>' +
        '<span class="erp-rec-time" id="erpRecTime"></span>' +
        '<span class="erp-meter" id="erpMeter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
        '<span class="erp-rec-sp"></span>' +
        (V.canTime() ? '<button type="button" class="erp-rec-ic" data-act="mic" aria-label="Choose microphone">' + icon("headset_mic") + "</button>" : "") +
        '<button type="button" class="erp-rec-btn" data-act="pausevoice" id="erpPause">' + icon("pause") + "Pause</button></div>" +
        '<p class="erp-rec-live" id="erpLive"></p></section>' +
      '<div class="erp-chips" id="erpChips"></div>' +
      '<div id="erpAsk"></div><div id="erpTray"></div>' +
      '<div class="erp-row2"><button class="erp-btn" data-act="undo">' + icon("undo") + "Undo</button>" +
      '<button class="erp-btn" data-act="toreview">' + icon("checklist") + "Finish</button></div>" +
      '<form class="erp-type" id="erpType"><input id="erpTypeIn" placeholder="Type a finding, for example: antrum, 8 mm ulcer, clean base" autocomplete="off" spellcheck="false"><button class="erp-btn" type="submit">Add</button></form>' +
      '<h2 class="erp-h2">Findings</h2><div id="erpFind" class="erp-find"></div>' +
      '<h2 class="erp-h2">What was heard</h2><ol id="erpHeard" class="erp-heard" reversed></ol>' +
      "</div>");
    paintFindings(); paintHeard(); paintAsk(); paintTray(); paintChips(); paintRec();
  }
  // Recording bar. State words are what the clinician needs to act on; the meter shows the phone hears sound.
  var REC = {
    starting: ["", "Starting microphone"], downloading: ["", "Getting speech ready"], listening: ["on", "Recording"],
    paused: ["warn", "Paused"], interrupted: ["warn", "Paused by the phone (a call or another app)"], resuming: ["", "Starting microphone"],
    error: ["bad", "Microphone stopped"], stopped: ["", "Microphone off"], typed: ["", "Typing only: this build has no dictation"]
  };
  function paintRec() {
    var bar = $("erpRec"); if (!bar) return;
    var v = st.voice, s = v ? v.state : "stopped", r = REC[s] || ["", s];
    bar.setAttribute("data-state", s);
    bar.className = "erp-rec" + (r[0] ? " erp-rec-" + r[0] : "");
    var lab = r[1];
    if (s === "downloading" && st.recPct != null) lab += " " + Math.round(st.recPct * 100) + "%";
    var l = $("erpRecLab"); if (l && l.textContent !== lab) l.textContent = lab;
    var b = $("erpPause");
    if (b) {
      var retry = s === "error" || s === "stopped" || s === "interrupted";
      var html = retry ? icon("mic") + "Try again" : (s === "paused" ? icon("mic") + "Resume" : icon("pause") + "Pause");
      if (b.innerHTML !== html) b.innerHTML = html;
      b.setAttribute("data-act", retry ? "retryvoice" : "pausevoice");
      b.disabled = s === "typed";
    }
    var m = $("erpMeter"); if (m) m.hidden = !(v && v.engine === "live" && s === "listening");
    if (s === "listening" && !st.recAt) st.recAt = Date.now();
    if (s !== "listening") st.recAt = 0;
    if (s !== "listening") paintLevel(0);
    paintRecTime(); paintLiveText();
  }
  function paintRecTime() {
    var t = $("erpRecTime"); if (!t) return;
    var sec = st.recAt ? Math.floor((Date.now() - st.recAt) / 1000) : -1;
    var txt = sec < 0 ? "" : Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2);
    if (t.textContent !== txt) t.textContent = txt;
  }
  // The meter: five bars, each lighting at a higher level. Level from the live engine is RMS (quiet speech ~0.02-0.1).
  function paintLevel(v) {
    var m = $("erpMeter"); if (!m) return;
    var x = Math.min(1, Math.sqrt(Math.max(0, v) * 8)), bars = m.children;
    for (var i = 0; i < bars.length; i++) { var on = x > (i + 0.5) / bars.length; if (bars[i].className !== (on ? "on" : "")) bars[i].className = on ? "on" : ""; }
  }
  // What the phone is hearing now (not settled) after the last settled words; a prompt while nothing has been said.
  function paintLiveText() {
    var p = $("erpLive"); if (!p) return;
    var v = st.voice, s = v ? v.state : "";
    var html;
    if (st.recPartial) html = (st.recLast ? '<span class="erp-rec-last">' + esc(st.recLast) + "</span> " : "") + '<span class="erp-rec-now">' + esc(st.recPartial) + "</span>";
    else if (st.recLast) html = '<span class="erp-rec-last">' + esc(st.recLast) + "</span>";
    else if (s === "listening") html = '<span class="erp-mut">' + (v.engine === "live" ? "Speak now. Your words appear here as you say them." : "Speak now. Your words appear here a few seconds after you say them.") + "</span>";
    else if (s === "downloading") html = '<span class="erp-mut">First use on this phone: the speech model is being set up. Stay on Wi-Fi.</span>';
    else if (s === "error" || s === "stopped") html = '<span class="erp-mut">Nothing is being heard. Tap Try again, or type below.</span>';
    else html = "";
    if (p.innerHTML !== html) p.innerHTML = html;
  }
  function startSources() {
    var c = st.c; if (!c) return;
    var src = (c.meta && c.meta.source) || "camera";
    if (src !== "none" && !st.pipe) {
      var cal = (st.settings.calibration || {})[src==="capture" ? "capture:"+c.meta.tower : src==="network" ? src : "camera"] || null;
      st.det = { mode: cal && cal.quad ? "saved" : "auto", hits: 0, cand: null, at: 0, warn: {} };
      st.pipe = new C.Pipeline({ caseId: c.id, quad: cal && cal.quad, mask: cal && cal.mask, onStatus: function () { paintChips(); detectTick(); paintVf(); }, onFrame: function (f) { var l = $("erpLost"); if (l) l.hidden = !!f; } });
      var spec = src === "network" ? { kind: "whep", url: c.meta.streamUrl, label: "Network video" } :
        (src === "capture" ? { kind: "native", deviceId:c.meta.tower, label: "Capture device" } : { kind: "camera", label: "Phone camera" });
      st.src = spec;
      st.pipe.start(spec).then(function () { mountVideo(); }, function (e) { toast(C.errorText(e)); paintChips(); });
    } else if (st.pipe) { mountVideo(); }
    if (!st.voice) startVoice(); else paintChips();
  }
  function startVoiceOnly() { st.view = "live"; paintLiveShell(); startVoice(); }
  function mountVideo() {
    var box = $("erpVid"); if (!box || !st.pipe || !st.pipe.video) return;
    var v = st.pipe.video; v.className = "erp-video";
    if (v.parentNode !== box) { box.innerHTML = ""; box.appendChild(v); }
    try { v.play(); } catch (e) {}
    fitStage(); drawQuad(); paintVf();
  }
  // The stage takes the camera's own shape (no stretching), capped so the controls stay on screen.
  function fitStage() {
    var s = $("erpStage"), v = st.pipe && st.pipe.video; if (!s || !v || !v.videoWidth) return;
    var ar = v.videoWidth + " / " + v.videoHeight;
    if (s.getAttribute("data-ar") === ar) return;
    s.setAttribute("data-ar", ar); s.style.aspectRatio = ar;
    s.style.setProperty("--vfw", v.videoWidth); s.style.setProperty("--vfh", v.videoHeight);
  }

  /* ---------- finding the monitor in the camera picture ----------
     Phone camera only (network and capture-device feeds are the screen already). Every half second until locked, the
     brightest screen-shaped area is looked for; three matching sightings in a row lock it, and only that area is kept.
     After locking it keeps checking every 1.5 s, so a phone that moves follows the monitor. Corners the clinician set by
     hand, or "use the whole picture", stop the automatic search until they ask for it again. */
  function quadMove(a, b, vw, vh) { var m = 0; for (var i = 0; i < 4; i++) m = Math.max(m, Math.abs(a[i].x - b[i].x) / vw, Math.abs(a[i].y - b[i].y) / vh); return m; }
  function detectTick() {
    var p = st.pipe, d = st.det;
    if (!p || !d || !st.src || st.src.kind !== "camera" || st.calib || d.mode === "manual" || d.mode === "whole") return;
    var v = p.video; if (!v || !v.videoWidth || p.status.state !== "live") return;
    var now = Date.now(); if (now - d.at < (p.quad ? 1500 : 500)) return; d.at = now;
    var vw = v.videoWidth, vh = v.videoHeight, prop = null;
    try { prop = C.proposeCorners(v); } catch (e) { prop = null; }
    if (!prop || prop.confidence < 0.5) { d.hits = 0; d.cand = null; drawQuad(); return; }
    if (p.quad && quadMove(p.quad, prop.quad, vw, vh) < 0.06) { d.hits = 0; d.cand = null; return; }   // still the same screen
    d.hits = d.cand && quadMove(d.cand, prop.quad, vw, vh) < 0.03 ? d.hits + 1 : 1;
    d.cand = prop.quad;
    if (d.hits >= 3) {
      p.quad = prop.quad; p.prevLuma = null; d.mode = "auto"; d.hits = 0; d.cand = null;
      var all = st.settings.calibration || {}; all.camera = { quad: prop.quad, at: now, auto: true };
      st.settings.calibration = all; S.setSetting("calibration", all).catch(function () {});
    }
    drawQuad();
  }
  // On-camera instructions: one line, the one thing to do now. A picture problem shows only after 1.5 s, so a single
  // blurred frame while the scope moves does not flash a warning.
  var TIPS = [["Image is blank", "The monitor looks blank. Check the endoscope is on."], ["Image looks frozen", "The picture looks frozen. Check the endoscope monitor."],
    ["View may be blocked", "Something is in front of the camera."], ["Too bright or glare", "Glare on the monitor. Tilt the phone a little."],
    ["Too dark", "Too dark. Move closer or turn the monitor brightness up."], ["Screen flicker bands", "Flicker bands. Move the phone a little further back."],
    ["Image is blurred", "Blurred. Hold the phone still."]];
  function warnTip(s) {
    var d = st.det || {}, seen = d.warn || (d.warn = {}), w = s.warnings || [], now = Date.now();
    Object.keys(seen).forEach(function (k) { if (w.indexOf(k) < 0) delete seen[k]; });
    for (var i = 0; i < TIPS.length; i++) {
      if (w.indexOf(TIPS[i][0]) < 0) continue;
      if (!seen[TIPS[i][0]]) seen[TIPS[i][0]] = now;
      if (now - seen[TIPS[i][0]] >= 1500) return { tone: "warn", text: TIPS[i][1] };
    }
    return null;
  }
  function vfGuide() {
    var p = st.pipe; if (!p) return null;
    var s = p.status || {}, cam = st.src && st.src.kind === "camera", d = st.det || {};
    if (s.state === "error") return { tone: "bad", text: cam ? "The camera could not start. Allow camera access for StewardMD in Settings, then start again." : "The video could not start. Check the device and start again." };
    if (s.state === "lost") return null;   // the No picture panel says it
    if (s.state !== "live") return { tone: "", text: cam ? "Starting camera" : "Connecting to the video" };
    if (!cam) return warnTip(s) || { tone: "ok", text: "Recording the video feed" };
    if (d.mode === "whole") return { tone: "warn", text: "Recording the whole picture. Tap Adjust screen to keep only the monitor." };
    if (!p.quad) return d.cand ? { tone: "", text: "Monitor found. Hold the phone still." } : { tone: "", text: "Point the camera at the endoscopy monitor. Keep the whole screen in the picture." };
    return warnTip(s) || { tone: "ok", text: "Recording the monitor screen only" };
  }
  function paintVf() {
    var g = $("erpGuide"); if (!g) return;
    fitStage();
    var m = vfGuide(), cls = "erp-guide" + (m && m.tone ? " erp-guide-" + m.tone : "");
    if (g.className !== cls) g.className = cls;
    if (m && g.textContent !== m.text) g.textContent = m.text;
    g.hidden = !m;
    var r = $("erpVfRec"); if (r) r.hidden = !(st.pipe && st.pipe.status.state === "live");
  }
  function startVoice() {
    var c = st.c;
    var mic = micPref();
    var language = (c.meta && c.meta.lang) || "en";
    var key = (st.settings || {}).voiceModel;
    var selected = key && V.voiceModels().filter(function (m) { return m.key === key; })[0];
    if (key && !selected) toast("Saved model unavailable. Using Automatic.");
    if (selected && selected.language && selected.language !== language) {
      toast("The selected model does not support this language. Using Automatic.");
      selected = null;
    }
    st.voice = new V.Session({
      language: language,
      model: selected ? selected.key : null,
      clock: st.pipe ? st.pipe.clock : null,      // speech times go on the capture clock when the build reports them
      allowBluetooth: mic.bt,
      inputUID: mic.uid,
      onUtterance: function (u) { st.recLast = u.text; onUtterance(u); paintLiveText(); },
      onPartial: function (t) { st.recPartial = t || ""; paintLiveText(); },
      onLevel: function (lv) { paintLevel(lv); },
      onProgress: function (p) { st.recPct = p; paintRec(); },
      onState: function () { paintChips(); paintRec(); },
      onError: function (t) { toast(t); paintRec(); }
    });
    st.recPartial = ""; st.recLast = ""; st.recPct = null; st.recAt = 0;
    if (!st.recTick) st.recTick = setInterval(paintRecTime, 1000);
    st.voice.start();
    paintChips(); paintRec();
  }
  function stopLive() {
    if (st.pipe) { try { st.pipe.stop("leave"); } catch (e) {} st.pipe = null; }
    if (st.voice) { try { st.voice.stop(); } catch (e) {} st.voice = null; }
    if (st.recTick) { clearInterval(st.recTick); st.recTick = null; }
    st.src = null; st.calib = null; st.det = null;
  }
  function leaveLive() {
    openSheet('<h2 class="erp-h2">Leave capture?</h2><p>The camera and microphone stop and the last 30 seconds of video are discarded. The report stays as a draft.</p>' +
      '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="leaveyes">Leave</button><button class="erp-btn" data-act="closesheet">Stay</button></div>');
  }

  // One utterance from dictation or typing.
  function onUtterance(u) {
    var c = st.c; if (!c || c.status === "signed") return;
    if (st.needCheck) return;   // nothing is added until the patient is confirmed again
    var res = M.addUtterance(c, u);
    if (!res.utterance) return;
    var multiple=res.effects.filter(function (e) { return e.type==="finding"; }).length>1;
    res.effects.forEach(function (e) { handleEffect(e, res.utterance, multiple); });
    save(); paintFindings(); paintHeard(); paintAsk(); paintTray();
  }
  function handleEffect(e, ut, multiple) {
    if (e.type === "command") return runCommand(e.command);
    if (e.type === "ask") { st.ask.push(e); return; }
    if (e.type === "finding") {
      var f = M.findingById(st.c, e.findingId);
      if (!f || f.polarity !== "present" || !st.pipe) return;
      photoForFinding(f, multiple ? { timing:"none" } : ut);
    }
  }
  function runCommand(cmd) {
    if (cmd === "capture") return captureNow();
    if (cmd === "save_previous") return previousView();
    if (cmd === "pause") { if (st.voice) st.voice.pause(); return; }
    if (cmd === "resume") { if (st.voice) st.voice.resume(); return; }
    if (cmd === "finish") return renderReview();
    if (cmd === "undo") { M.undoLast(st.c); save(); return; }
    if (cmd === "sign") { toast("Reports are never signed by voice. Sign on the review screen."); return; }
  }
  // Pick the photograph for a spoken finding. With measured speech timing the frames around the moment of speaking
  // are ranked and the best one is proposed (still to be confirmed). Without it, the clinician picks from the recent
  // views: this app build does not have timed dictation, so that is what happens today.
  function photoForFinding(f, ut) {
    var p = st.pipe; if (!p) return;
    var r = Y.choose(p.ring, { onset: ut.t0, epoch: ut.epoch, timing: ut.timing, caseId: st.c.id });
    if (r.status === "auto" && r.best) {
      keepFrame(r.best.frame, "auto").then(function (ph) { if (ph) { M.link(st.c, ph.id, f.id, "auto", r.best.score); save(); paintFindings(); } });
      return;
    }
    if (r.status === "none") return;
    var stamp = p.now();
    if (ut.epoch!=null && ut.epoch!==stamp.epoch) return;
    p.pin(stamp.t, stamp.epoch, "tray-" + f.id);
    var frames = p.ring.window(stamp.t - 30000, stamp.t, stamp.epoch);
    var sc = Y.scenes(frames).slice(-4).map(function (s) {
      var best = s.frames.filter(function (x) { return x.metrics && x.metrics.score > 0; }).sort(function (a, b) { return b.metrics.score - a.metrics.score; })[0];
      return best || null;
    }).filter(Boolean).reverse();
    if (r.best) { sc.unshift(r.best.frame); r.alternatives.forEach(function (a) { sc.splice(1, 0, a.frame); }); }
    var seen = [], uniq = sc.filter(function (x) { if (seen.indexOf(x) >= 0) return false; seen.push(x); return true; }).slice(0, 4);
    if (!uniq.length) return;
    st.tray.push({ findingId: f.id, frames: uniq, reason: r.reason, pin: "tray-" + f.id });
  }
  function keepFrame(fr, origin) {
    var c = st.c, p = st.pipe; if (!c || !p) return Promise.resolve(null);
    if (!c.flags.consentImages) { toast("Photographs are off for this report."); return Promise.resolve(null); }
    if (fr.caseId && fr.caseId !== c.id) return Promise.resolve(null);
    var cid = c.id;
    return p.finish(fr).then(function (out) {
      if (!st.c || st.c.id !== cid || !out || !out.blob) return null;
      return out.blob.arrayBuffer().then(function (buf) {
        var key = "img-" + M.randHex(8);
        return S.putBlob(cid, key, new Uint8Array(buf), "jpeg").then(function () {
          if (st.c!==c || st.signing || c.status==="signed") return null;
          var ph = M.addPhoto(st.c, { source: out.origin === "digital" ? "digital" : "monitor-photo", t: fr.t, epoch: fr.epoch, caseId: cid, hash: fr.metrics && fr.metrics.dhash,
            quality: fr.metrics ? { score: fr.metrics.score, warnings: fr.metrics.warnings } : null, crop: { w: out.width, h: out.height }, transform: out.transform, storeKey: key, origin: origin });
          save(); paintTray(); paintFindings();
          return ph;
        });
      });
    }).catch(function () { toast("That frame could not be kept."); return null; });
  }
  function captureNow() {
    if (!st.pipe) return;
    var fr = st.pipe.captureNow();
    if (!fr) { toast("No clear frame yet."); return; }
    keepFrame(fr, "manual").then(function (ph) { if (ph) toast("Photo " + ph.id + " kept. Link it to a finding on the review screen."); });
  }
  function previousView() {
    if (!st.pipe) return;
    var fr = st.pipe.previousView();
    if (!fr) { toast("No earlier view in the last 30 seconds."); return; }
    keepFrame(fr, "manual").then(function (ph) { if (ph) toast("Photo " + ph.id + " kept from the previous view."); });
  }

  function paintChips() {
    var box = $("erpChips"); if (!box) return;
    var out = [];
    // Camera state and picture problems are on the picture itself (paintVf); dictation state is in its bar (paintRec).
    if (st.voice && st.pipe) out.push(chip("", "image_search", st.voice.timed() ? "Photo for each finding: matched to when you spoke" : "Photo for each finding: you choose"));
    box.innerHTML = out.join("");
  }
  function chip(tone, ic, text) { return '<span class="erp-chip ' + (tone ? "erp-" + tone : "") + '">' + icon(ic) + esc(text) + "</span>"; }
  function issueText(f) {
    var map = { "site-missing": "site needed", "site-unclear": "site unclear", "grade-system-unclear": "grading system unclear", "grade-invalid": "grade not valid", "grade-system-mismatch": "grading system does not fit",
      "language-check": "check translation", uncertain: "uncertain", "intervention-planned": "planned, not done", "site-wrong-procedure": "site not in this procedure", corrected: "corrected" };
    return f.issues.map(function (x) { return map[x] || x; });
  }
  function paintFindings() {
    var box = $("erpFind"); if (!box || !st.c) return;
    var live = M.liveFindings(st.c);
    if (!live.length) { box.innerHTML = '<p class="erp-mut erp-small">Say the site and what you see, for example "antrum, single 8 millimetre ulcer, clean base".</p>'; return; }
    box.innerHTML = live.map(function (f) {
      var ph = M.linksOf(st.c, f.id).filter(function (l) { return l.status !== "removed"; }).length;
      var iss = issueText(f);
      return '<button class="erp-fchip ' + (f.status === "confirmed" ? "erp-ok" : (iss.length ? "erp-warn" : "")) + '" data-act="editfinding" data-id="' + f.id + '">' +
        '<span class="erp-fid">' + f.id + "</span><span>" + esc(M.findingSentence(st.c, f)) + "</span>" +
        (f.site ? "" : '<span class="erp-tag">' + esc(M.siteLabel(null)) + "</span>") +
        (iss.length ? '<span class="erp-tag">' + esc(iss.join(", ")) + "</span>" : "") +
        (ph ? '<span class="erp-tag">' + icon("image") + ph + "</span>" : "") + "</button>";
    }).join("");
  }
  function paintHeard() {
    var box = $("erpHeard"); if (!box || !st.c) return;
    box.innerHTML = st.c.utterances.slice(-12).reverse().map(function (u) {
      var orig = u.original && u.original !== u.en ? '<span class="erp-orig">' + esc(u.original) + "</span>" : "";
      var notes = u.notes.map(function (n) { return n.k === "numbers-differ" ? "numbers differ from what was said" : (n.k === "untranslated" ? "not translated: " + n.words.join(", ") : (n.k === "not-current" ? "not about this procedure, ignored" : (n.k === "negation-differs" ? "negation differs" : ""))); }).filter(Boolean);
      return "<li><span>" + esc(u.en) + "</span>" + orig + (notes.length ? '<span class="erp-tag">' + esc(notes.join("; ")) + "</span>" : "") + "</li>";
    }).join("");
  }
  function paintAsk() {
    var box = $("erpAsk"); if (!box || !st.c) return;
    st.ask = st.ask.filter(function (a) { if (!a.findingId) return true; var f = M.findingById(st.c, a.findingId); return f && f.status !== "removed" && f.issues.length; });
    box.innerHTML = st.ask.slice(-2).map(function (a, i) {
      var sug = a.suggest || (a.findingId && M.findingById(st.c, a.findingId) && M.findingById(st.c, a.findingId).siteSuggest);
      return '<div class="erp-alert">' + icon("help") + "<div><b>" + esc((a.findingId ? a.findingId + ": " : "") + a.question) + "</b>" +
        (sug && a.findingId ? '<div class="erp-row2"><button class="erp-btn" data-act="usesuggest" data-id="' + a.findingId + '" data-site="' + esc(sug.site) + '">' + esc(sug.label) + "</button>" +
          '<button class="erp-btn" data-act="editfinding" data-id="' + a.findingId + '">Choose</button></div>' : (a.findingId ? '<button class="erp-btn" data-act="editfinding" data-id="' + a.findingId + '">Fix</button>' : "")) +
        '</div><button class="erp-icbtn" data-act="dismissask" data-id="' + (st.ask.length - Math.min(2, st.ask.length) + i) + '" aria-label="Dismiss">' + icon("close") + "</button></div>";
    }).join("");
  }
  function paintTray() {
    var box = $("erpTray"); if (!box || !st.c) return;
    st.tray = st.tray.filter(function (t) { var f = M.findingById(st.c, t.findingId); return f && f.status !== "removed" && !M.linksOf(st.c, t.findingId).some(function (l) { return l.status !== "removed"; }); });
    if (!st.tray.length) { box.innerHTML = ""; return; }
    var t = st.tray[0], f = M.findingById(st.c, t.findingId);
    box.innerHTML = '<div class="erp-tray"><p><b>Photo for ' + esc(f.id) + "</b> " + esc(M.findingSentence(st.c, f)) + "</p>" +
      '<p class="erp-small erp-mut">Pick the view that shows it. Newest first.</p><div class="erp-thumbs">' +
      t.frames.map(function (fr, i) { return '<button class="erp-thumb" data-act="pickframe" data-id="' + i + '"><img alt="View ' + (i + 1) + '" id="erpTF' + i + '"></button>'; }).join("") +
      '</div><button class="erp-btn" data-act="skiptray">No good view</button></div>';
    t.frames.forEach(function (fr, i) {
      var im = $("erpTF" + i); if (!im || !fr.blob) return;
      var u = G.URL.createObjectURL(fr.blob); im.onload = function () { G.URL.revokeObjectURL(u); }; im.src = u;
    });
  }
  function pickFrame(i) {
    var t = st.tray[0]; if (!t) return;
    var fr = t.frames[i]; if (!fr) return;
    st.tray.shift();
    if (st.pipe) st.pipe.unpin(t.pin);
    keepFrame(fr, "manual").then(function (ph) { if (ph) { M.link(st.c, ph.id, t.findingId, "manual"); save(); paintFindings(); paintTray(); } });
  }

  /* ---------- screen corners ---------- */
  function calibrate() {
    var p = st.pipe; if (!p || !p.video || !p.video.videoWidth) { toast("Wait for the picture, then set the corners."); return; }
    var prop = C.proposeCorners(p.video);
    var vw = p.video.videoWidth, vh = p.video.videoHeight;
    var q = prop ? prop.quad : [{ x: vw * 0.1, y: vh * 0.1 }, { x: vw * 0.9, y: vh * 0.1 }, { x: vw * 0.9, y: vh * 0.9 }, { x: vw * 0.1, y: vh * 0.9 }];
    st.calib = { quad: q, vw: vw, vh: vh, drag: -1, found: !!prop };
    drawQuad();
    openSheet('<h2 class="erp-h2">Adjust screen</h2><p>' + (prop ? "The monitor was found. Drag a corner if it is off, then save. Only the area inside is recorded." : "The monitor was not found. Drag the four corners onto the monitor's picture, then save. Only the area inside is recorded.") + "</p>" +
      '<p class="erp-small erp-mut">Hold the phone still. Focus and exposure are locked where the phone allows it.</p>' +
      '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="savecorners">Save corners</button><button class="erp-btn" data-act="clearcorners">Use the whole picture</button></div>' +
      (st.src && st.src.kind === "camera" ? '<button class="erp-btn erp-wide" data-act="redetect">' + icon("center_focus_strong") + "Find the screen again</button>" : ""), { calib: true });
  }
  function drawQuad() {
    var svg = $("erpQuad"); if (!svg) return;
    var p = st.pipe, cal = st.calib, cand = !cal && p && !p.quad && st.det && st.det.cand;
    var q = cal ? cal.quad : (p && (p.quad || cand));
    var vw = cal ? cal.vw : (p && p.video && p.video.videoWidth), vh = cal ? cal.vh : (p && p.video && p.video.videoHeight);
    if (!q || !vw) { if (svg.innerHTML) svg.innerHTML = ""; return; }
    var pts = q.map(function (pt) { return (pt.x / vw * 100).toFixed(2) + "," + (pt.y / vh * 100).toFixed(2); });
    // Locked: everything outside the screen is dimmed, so the clinician sees exactly what is kept. Searching: a dashed guess.
    var dim = !cal && !cand ? '<path class="erp-qdim" fill-rule="evenodd" d="M0,0H100V100H0Z M' + pts.join(" L") + 'Z"/>' : "";
    svg.innerHTML = dim + '<polygon points="' + pts.join(" ") + '" class="erp-qpoly' + (cand ? " erp-qcand" : "") + '"/>' + (cal ? q.map(function (pt, i) { return '<circle cx="' + (pt.x / vw * 100).toFixed(2) + '" cy="' + (pt.y / vh * 100).toFixed(2) + '" r="3.2" class="erp-qdot" data-corner="' + i + '"/>'; }).join("") : "");
    svg.classList.toggle("erp-edit", !!cal);
  }
  function cornerPointer(ev) {
    var cal = st.calib, svg = $("erpQuad"); if (!cal || !svg) return;
    var r = svg.getBoundingClientRect(); if (!r.width) return;
    var x = (ev.clientX - r.left) / r.width * cal.vw, y = (ev.clientY - r.top) / r.height * cal.vh;
    if (ev.type === "pointerdown") {
      var best = -1, bd = 1e9;
      cal.quad.forEach(function (pt, i) { var d = Math.pow((pt.x - x) / cal.vw, 2) + Math.pow((pt.y - y) / cal.vh, 2); if (d < bd) { bd = d; best = i; } });
      if (bd < 0.02) { cal.drag = best; try { svg.setPointerCapture(ev.pointerId); } catch (e) {} ev.preventDefault(); }
      return;
    }
    if (ev.type === "pointermove" && cal.drag >= 0) { cal.quad[cal.drag] = { x: Math.max(0, Math.min(cal.vw, x)), y: Math.max(0, Math.min(cal.vh, y)) }; drawQuad(); ev.preventDefault(); return; }
    if (ev.type === "pointerup" || ev.type === "pointercancel") cal.drag = -1;
  }
  function saveCorners(clear) {
    var p = st.pipe, cal = st.calib; st.calib = null;
    var key = st.src && st.src.kind === "whep" ? "network" : (st.src && st.src.kind === "native" ? "capture:"+st.src.deviceId : "camera");
    var all = st.settings.calibration || {};
    if (clear) { delete all[key]; if (p) p.quad = null; if (st.det) st.det.mode = "whole"; }
    else if (cal && Y.quadArea(cal.quad) > 0.05 * cal.vw * cal.vh) { all[key] = { quad: cal.quad, at: Date.now() }; if (p) { p.quad = cal.quad; p.prevLuma = null; } if (st.det) st.det.mode = "manual"; }
    else { toast("Those corners are too close together."); }
    st.settings.calibration = all;
    S.setSetting("calibration", all).catch(function () {});
    closeSheet(); drawQuad(); paintChips(); paintVf();
  }
  // Back to automatic: forget the hand-set corners and look for the monitor again.
  function redetect() {
    var p = st.pipe; st.calib = null;
    if (p) { p.quad = null; p.prevLuma = null; }
    st.det = { mode: "auto", hits: 0, cand: null, at: 0, warn: {} };
    var all = st.settings.calibration || {}; delete all.camera; st.settings.calibration = all;
    S.setSetting("calibration", all).catch(function () {});
    closeSheet(); drawQuad(); paintVf();
  }

  /* ---------- finding editor ---------- */
  function editFinding(id) {
    var c = st.c, f = M.findingById(c, id); if (!f) return;
    var sites = M.TEMPLATES[c.procedure].sites.concat(c.procedure === "ogd" ? ["oesophagus", "stomach", "duodenum"] : ["colon"]);
    var obs = Object.keys(M.OBS_BY_KEY);
    var cls = f.classification && f.classification.system ? f.classification.system + ":" + f.classification.grade : "";
    var sysOpts = ['<option value="">None</option>'];
    Object.keys(M.SYSTEMS).forEach(function (k) {
      var s = M.SYSTEMS[k], seen = {};
      Object.keys(s.norm || {}).forEach(function (raw) { var g = s.norm[raw]; if (seen[g]) return; seen[g] = 1; var v = k + ":" + g; sysOpts.push('<option value="' + esc(v) + '"' + (v === cls ? " selected" : "") + ">" + esc(s.l + " " + g) + "</option>"); });
    });
    var photos = M.linksOf(c, f.id).filter(function (l) { return l.status !== "removed"; });
    var hist = f.history.length ? '<details class="erp-how"><summary>Changes (' + f.history.length + ")</summary><ul>" + f.history.map(function (h) { return "<li>" + esc(h.field) + ": " + esc(JSON.stringify(h.from)) + " to " + esc(JSON.stringify(h.to)) + " (" + esc(h.by) + ")</li>"; }).join("") + "</ul></details>" : "";
    var said = f.utteranceIds.map(function (uid) { var u = c.utterances.filter(function (x) { return x.id === uid; })[0]; return u ? "<li>" + esc(u.original) + (u.original !== u.en ? " <i>(" + esc(u.en) + ")</i>" : "") + "</li>" : ""; }).join("");
    openSheet('<h2 class="erp-h2">' + esc(f.id) + " · " + esc(M.findingSentence(c, f)) + "</h2>" +
      (said ? '<p class="erp-small erp-mut">What was said:</p><ul class="erp-said">' + said + "</ul>" : "") +
      (f.issues.length ? '<p class="erp-warnline">' + esc(issueText(f).join(", ")) + "</p>" : "") +
      '<div class="erp-grid2">' +
      sel("fe_site", "Site", sites.map(function (k) { return [k, M.siteLabel(k)]; }), f.site || "", true) +
      sel("fe_obs", "Finding", obs.map(function (k) { return [k, M.obsLabel(k)]; }), f.observation) +
      sel("fe_pol", "Present", [["present", "Present"], ["absent", "Absent"]], f.polarity) +
      sel("fe_cert", "Certainty", [["definite", "Definite"], ["possible", "Possible"]], f.certainty || "definite") +
      '<label class="erp-field"><span>Number</span><input id="fe_count" inputmode="numeric" value="' + esc(f.count == null ? "" : f.count) + '"></label>' +
      '<label class="erp-field"><span>Size (mm)</span><input id="fe_size" inputmode="decimal" value="' + esc(f.size && f.size.unit === "mm" && f.size.value != null ? f.size.value : (f.size && f.size.unit === "cm" ? f.size.value * 10 : "")) + '"></label>' +
      '<label class="erp-field"><span>Grade</span><select id="fe_cls">' + sysOpts.join("") + "</select></label>" +
      sel("fe_int", "Intervention", [["", "None"]].concat(M.INTERVENTIONS.map(function (x) { return [x.k, x.l]; })), f.intervention ? f.intervention.type : "") +
      sel("fe_ints", "Intervention done", [["performed", "Performed"], ["planned", "Planned"]], f.intervention ? f.intervention.status || "performed" : "performed") +
      '<label class="erp-field"><span>Specimen container</span><input id="fe_spec" value="' + esc(f.specimen || "") + '"></label>' +
      "</div>" +
      '<h2 class="erp-h2">Photographs</h2><div class="erp-thumbs">' +
      photos.map(function (l) { return '<div class="erp-thumbw"><img data-photo="' + l.photoId + '" alt="' + l.photoId + '"><span>' + l.photoId + (l.status === "proposed" ? " (suggested)" : "") + "</span>" +
        (l.status === "proposed" ? '<button class="erp-btn" data-act="oklink" data-id="' + f.id + '" data-photo="' + l.photoId + '">Correct photo</button>' : "") +
        '<button class="erp-btn" data-act="unlink" data-id="' + f.id + '" data-photo="' + l.photoId + '">Remove</button></div>'; }).join("") +
      '</div><div class="erp-row2"><button class="erp-btn" data-act="linkpick" data-id="' + f.id + '">Link a photo</button>' +
      '<button class="erp-btn" data-act="nophoto" data-id="' + f.id + '">' + (f.noPhotoReason ? "No photo: " + esc(f.noPhotoReason) : "No photo available") + "</button></div>" + hist +
      '<div class="erp-row3 erp-sheetact"><button class="erp-btn erp-pri" data-act="fsave" data-id="' + f.id + '">Save and confirm</button>' +
      '<button class="erp-btn" data-act="fsaveonly" data-id="' + f.id + '">Save</button>' +
      '<button class="erp-btn erp-danger" data-act="fremove" data-id="' + f.id + '">Remove</button></div>', { finding: f.id });
    fillThumbs();
  }
  function sel(id, label, opts, val, blank, name) {
    return '<label class="erp-field"><span>' + esc(label) + '</span><select id="' + id + '"' + (name ? ' name="' + esc(name) + '"' : '') + '>' + (blank ? '<option value=""' + (val ? "" : " selected") + ">Choose</option>" : "") +
      opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>";
  }
  function readFindingForm(f) {
    function v(id) { var e = $(id); return e ? String(e.value || "").trim() : ""; }
    var patch = {};
    var site = v("fe_site"); if (site && site !== f.site) patch.site = site;
    var o = v("fe_obs"); if (o && o !== f.observation) patch.observation = o;
    var pol = v("fe_pol"); if (pol && pol !== f.polarity) patch.polarity = pol;
    var ce = v("fe_cert"); if (ce && ce !== (f.certainty || "definite")) patch.certainty = ce;
    var cnt = v("fe_count"); var cn = cnt === "" ? null : Number(cnt);
    if (cnt === "" ? f.count != null : (isFinite(cn) && cn !== f.count)) patch.count = cnt === "" ? null : cn;
    var sz = v("fe_size"); var szn = sz === "" ? null : Number(sz);
    var cur = f.size ? (f.size.unit === "cm" ? f.size.value * 10 : f.size.value) : null;
    if (sz === "" ? f.size != null : (isFinite(szn) && szn !== cur)) patch.size = sz === "" ? null : { value: szn, unit: "mm" };
    var cl = v("fe_cls"); var curc = f.classification && f.classification.system ? f.classification.system + ":" + f.classification.grade : "";
    if (cl !== curc) { if (!cl) patch.classification = null; else { var i = cl.indexOf(":"); var sysk = cl.slice(0, i), ob = M.OBS_BY_KEY[patch.observation || f.observation]; patch.classification = { system: sysk, grade: cl.slice(i + 1), raw: "", applies: !!(ob && ob.cls && ob.cls.indexOf(sysk) >= 0) }; } }
    var it = v("fe_int"), its = v("fe_ints");
    var curI = f.intervention ? f.intervention.type + ":" + f.intervention.status : "";
    if ((it ? it + ":" + its : "") !== curI) patch.intervention = it ? { type: it, label: (M.INTERVENTIONS.filter(function (x) { return x.k === it; })[0] || { l: it }).l, status: its } : null;
    var sp = v("fe_spec"); if (sp !== (f.specimen || "")) patch.specimen = sp || null;
    return patch;
  }

  /* ---------- review ---------- */
  function renderReview() {
    var c = st.c; if (!c) return renderHub();
    if (st.needCheck) { st.view = "review"; paint(top("Back", "Review", "")); patientCheck(renderReview); return; }
    if (st.voice && st.voice.state !== "paused") { try { st.voice.pause(); } catch (e) {} }
    st.view = "review";
    var T = M.TEMPLATES[c.procedure];
    var issues = M.review(c);
    var blocks = issues.filter(function (x) { return x.level === "block"; }), warns = issues.filter(function (x) { return x.level === "warn"; });
    var live = M.liveFindings(c);
    var html = top(st.src ? "Back to capture" : "Back to reports", "Review", patientLine(c)) +
      '<div class="erp-scroll"><div class="erp-col">' +
      (c.status === "signed" ? '<p class="erp-alert">' + icon("verified") + "Signed. Changes need an amendment.</p>" : "") +
      '<h2 class="erp-h2">' + (blocks.length ? blocks.length + " to resolve before signing" : "Nothing blocks signing") + (warns.length ? ", " + warns.length + " to look at" : "") + "</h2>" +
      '<ul class="erp-issues">' + blocks.concat(warns).map(function (x) {
        var fid = (x.refs || []).filter(function (r) { return /^F\d+$/.test(r); })[0];
        return '<li class="erp-' + (x.level === "block" ? "bad" : "warn") + '">' + (fid ? '<button class="erp-link" data-act="editfinding" data-id="' + fid + '">' + esc(x.text) + "</button>" : esc(x.text)) + "</li>";
      }).join("") + "</ul>" +
      '<h2 class="erp-h2">Findings</h2>' +
      (live.length ? live.map(function (f) {
        return '<div class="erp-item"><button class="erp-item-main" data-act="editfinding" data-id="' + f.id + '"><span class="erp-item-t">' + f.id + " · " + esc(M.siteLabel(f.site)) + "</span>" +
          '<span class="erp-item-b">' + esc(M.findingSentence(c, f)) + " · " + (f.status === "confirmed" ? "confirmed" : "not confirmed") + "</span></button>" +
          (f.status !== "confirmed" && c.status !== "signed" ? '<button class="erp-icbtn" data-act="fconfirm" data-id="' + f.id + '" aria-label="Confirm ' + f.id + '">' + icon("check") + "</button>" : "") + "</div>";
      }).join("") : '<p class="erp-mut">No findings recorded.</p>') +
      (c.status !== "signed" ? '<button class="erp-btn" data-act="addfinding">' + icon("add") + "Add a finding by typing</button>" : "") +
      '<h2 class="erp-h2">Sites</h2><div class="erp-sites">' + T.sites.map(function (k) {
        var s = c.sites[k], state = s ? s.state : "undocumented";
        return '<label class="erp-site"><span>' + esc(M.siteLabel(k)) + '</span><select data-site="' + k + '"' + (c.status === "signed" ? " disabled" : "") + ">" +
          ["undocumented", "normal", "abnormal", "seen", "uncertain", "unexamined"].map(function (o) { return '<option value="' + o + '"' + (o === state ? " selected" : "") + ">" + ({ undocumented: "Not documented", normal: "Normal", abnormal: "Abnormal", seen: "Seen", uncertain: "Uncertain", unexamined: "Not examined" }[o]) + "</option>"; }).join("") + "</select></label>";
      }).join("") + "</div>" +
      '<h2 class="erp-h2">Procedure details</h2>' + T.fields.filter(function (k) { return k !== "impression" && k !== "recommendations"; }).map(function (k) {
        var fv = c.fields[k];
        return '<label class="erp-field"><span>' + esc(M.FIELD_LABELS[k] || k) + (T.required.indexOf(k) >= 0 ? " *" : "") + (fv && fv.status !== "confirmed" ? " (from dictation, check)" : "") + '</span><input data-field="' + k + '" value="' + esc(fv ? fv.value : "") + '"' + (c.status === "signed" ? " disabled" : "") + "></label>";
      }).join("") +
      '<h2 class="erp-h2">Impression</h2><p class="erp-small erp-mut">One line per point. Write a finding number such as F01 to tie a line to it.</p>' +
      '<textarea class="erp-ta" id="erpImp" rows="4"' + (c.status === "signed" ? " disabled" : "") + ">" + esc((c.impression || []).map(function (l) { return l.text + (l.findings && l.findings.length ? " [" + l.findings.join(", ") + "]" : ""); }).join("\n")) + "</textarea>" +
      '<h2 class="erp-h2">Recommendations</h2><textarea class="erp-ta" id="erpRec" rows="3"' + (c.status === "signed" ? " disabled" : "") + ">" + esc(c.recommendations || "") + "</textarea>" +
      (c.status !== "signed" ? '<button class="erp-btn" data-act="saveimp">Save impression and recommendations</button>' : "") +
      maikBlock() +
      '<h2 class="erp-h2">Photographs (' + c.photos.filter(function (p) { return p.status !== "removed"; }).length + ")</h2>" +
      '<div class="erp-thumbs">' + c.photos.filter(function (p) { return p.status !== "removed"; }).map(function (p) {
        var fs = c.links.filter(function (l) { return l.photoId === p.id && l.status !== "removed"; }).map(function (l) { return l.findingId; });
        return '<div class="erp-thumbw"><img data-photo="' + p.id + '" alt="' + p.id + '"><span>' + p.id + (fs.length ? " · " + fs.join(", ") : " · not linked") + "</span>" +
          (c.status !== "signed" ? '<button class="erp-btn" data-act="delphoto" data-id="' + p.id + '">Remove</button>' : "") + "</div>";
      }).join("") + "</div>" +
      '<div class="erp-row2 erp-end"><button class="erp-btn erp-pri" data-act="preview">' + icon("picture_as_pdf") + "Preview report</button>" +
      (st.src && c.status !== "signed" ? '<button class="erp-btn" data-act="tolive">' + icon("videocam") + "Back to capture</button>" : "") + "</div>" +
      "</div></div>";
    paint(html);
    fillThumbs();
  }
  function maikBlock() {
    var c = st.c;
    if (c.status === "signed" || !c.flags.cloudDraft || !F.bool("smd_endoreport_cloud")) return "";
    var m = st.maik, body = "";
    if (m && m.busy) body = '<p class="erp-mut">Asking MaiK...</p>';
    else if (m && m.result) {
      var s = m.result.suggestions;
      body = (s.impression.length ? "<p><b>Suggested impression</b></p><ul>" + s.impression.map(function (l) { return "<li>" + esc(l.text) + "</li>"; }).join("") + "</ul>" +
        '<button class="erp-btn" data-act="usemaikimp">Put these in the impression box</button>' : "") +
        (s.recommendations ? "<p><b>Suggested recommendations</b></p><p>" + esc(s.recommendations) + '</p><button class="erp-btn" data-act="usemaikrec">Put this in the recommendations box</button>' : "") +
        (m.result.rejected.length ? '<p class="erp-small erp-mut">' + m.result.rejected.length + " suggestion(s) were dropped because they did not match the recorded findings.</p>" : "") +
        (!s.impression.length && !s.recommendations ? '<p class="erp-mut">No usable suggestions.</p>' : "");
    } else if (m && m.error) body = '<p class="erp-warnline">' + esc(m.error) + "</p>";
    return '<h2 class="erp-h2">MaiK wording (optional)</h2><p class="erp-small erp-mut">Sends only the findings text with random labels. Names and IDs are removed first. Suggestions are never added on their own.</p>' +
      body + '<button class="erp-btn" data-act="maik">' + icon("auto_awesome") + "Suggest wording</button>";
  }
  function askMaik() {
    var c = st.c;
    var pl = M.maikPayload(c, { allowPartial: true });
    if (!pl.ok) { st.maik = { error: pl.reasons.join(" ") }; renderReview(); return; }
    var AI = G.SMD_AI; if (!AI || !AI.extract) { st.maik = { error: "MaiK is not available in this app build." }; renderReview(); return; }
    st.maik = { busy: true }; renderReview();
    // The server reads only the minimised payload; the transcript slot just has to be non-empty.
    var transcript = "Endoscopy report draft.";
    AI.extract(transcript, "endoscopy-report", { payload: pl.payload, maxChars: 12000 }).then(function (r) {
      if (!st.c || st.c.id !== c.id) return;
      if (!r || r.error) { st.maik = { error: r && r.error === "disabled" ? "MaiK drafting is switched off on the server." : (r && r.error === "quota" ? "MaiK limit reached for today." : "MaiK could not draft this time.") }; }
      else st.maik = { result: M.validateMaik(c, pl, r) };
      if (st.maik.result && st.maik.result.stale) st.maik = { error: "The report changed while MaiK was drafting. Try again." };
      if (st.view === "review") renderReview();
    });
  }
  function parseImpression(text) {
    return String(text || "").split(/\n+/).map(function (line) {
      var ids = []; line = line.replace(/\[([^\]]*)\]/g, function (_, inner) { (inner.match(/F\d{2,}/g) || []).forEach(function (x) { ids.push(x); }); return ""; });
      (line.match(/\bF\d{2,}\b/g) || []).forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); });
      return { text: line.replace(/\s+/g, " ").trim(), findings: ids };
    }).filter(function (l) { return l.text; });
  }
  function saveImpression() {
    var c = st.c; if (!c || c.status === "signed") return;
    var imp = $("erpImp"), rec = $("erpRec");
    if (imp) M.setImpression(c, parseImpression(imp.value));
    if (rec) M.setRecommendations(c, rec.value);
    save();
  }

  /* ---------- preview, PDF ---------- */
  function headerFor(c) {
    var p = c.patient || {}, m = c.meta || {};
    return { name: p.name, id1: p.mrn, id2: p.id2, ageSex: p.ageSex, date: new Date(m.date || c.createdAt).toISOString().slice(0, 10), referrer: m.referrer, endoscopist: m.endoscopist, assistant: m.assistant };
  }
  function renderPreview() {
    var c = st.c; if (!c) return renderHub();
    if (st.view === "review") saveImpression();
    st.view = "preview";
    var r = M.reportModel(c);
    st.previewRev = c.revision;
    var h = headerFor(c);
    var html = top("Back to review", "Report preview", r.status === "signed" ? "Signed" : "Draft, not signed") +
      '<div class="erp-scroll"><div class="erp-col erp-paper">' +
      '<p class="erp-small">' + esc([h.name, h.id1, h.id2, h.ageSex, h.date].filter(Boolean).join("  |  ")) + "</p>" +
      '<p class="erp-small">' + esc(["Referred by " + (h.referrer || "not recorded"), "Endoscopist " + (h.endoscopist || "not recorded"), h.assistant ? "Assistant " + h.assistant : ""].filter(Boolean).join("  |  ")) + "</p>" +
      "<h2>" + esc(r.title) + "</h2>" +
      r.fields.map(function (f) { return '<p><b>' + esc(f.label) + ":</b> " + esc(f.value) + "</p>"; }).join("") +
      "<h3>Findings</h3>" + r.sites.map(function (s) { return '<p><b>' + esc(s.label) + ":</b> " + esc(s.lines.map(function (l) { return l.text; }).join(" ")) + "</p>"; }).join("") +
      "<h3>Impression</h3>" + (r.impression.length ? "<ol>" + r.impression.map(function (i) { return "<li>" + esc(i.text) + "</li>"; }).join("") + "</ol>" : "<p>Not written.</p>") +
      "<h3>Recommendations</h3><p>" + esc(r.recommendations || "None recorded.") + "</p>" +
      (r.figures.length ? "<h3>Figures</h3><div class=\"erp-thumbs\">" + r.figures.map(function (f) { return '<div class="erp-thumbw"><img data-photo="' + f.photoId + '" alt="Figure ' + f.n + '"><span>Fig. ' + f.n + ". " + esc(f.caption) + "</span></div>"; }).join("") + "</div>" : "") +
      (r.signature ? '<p><b>Signed by</b> ' + esc(r.signature.name) + (r.signature.reg ? " (" + esc(r.signature.reg) + ")" : "") + " on " + esc(hm(r.signature.at)) + (r.signature.validationBuild ? ". Validation build signature, not for clinical use." : "") + "</p>" : "") +
      "</div>" +
      '<div class="erp-col"><div class="erp-row2 erp-end"><button class="erp-btn" data-act="pdf">' + icon("ios_share") + "Open PDF (print, save or share)</button>" +
      (c.status === "signed" ? '<button class="erp-btn" data-act="amend">Amend</button>' : '<button class="erp-btn erp-pri" data-act="tosign"' + (r.unresolved ? " disabled" : "") + ">" + icon("draw") + (r.unresolved ? r.unresolved + " to resolve before signing" : "Sign") + "</button>") +
      "</div></div></div>";
    paint(html);
    fillThumbs();
  }
  function makePdf() {
    var c = st.c; if (!c) return;
    var r = M.reportModel(c);
    var imgs = {}, cid = c.id, revision=c.revision;
    P.load().then(function () {
      return Promise.all(r.figures.map(function (f) {
        var ph = M.photoById(c, f.photoId); if (!ph) return null;
        return S.getBlob(cid, ph.storeKey).then(function (bytes) { if (bytes) imgs[ph.id] = { bytes: bytes, w: (ph.crop && ph.crop.w) || 4, h: (ph.crop && ph.crop.h) || 3 }; });
      }));
    }).then(function () {
      var s = st.settings || {};
      if (st.c!==c || c.revision!==revision) throw new Error("report-changed");
      var doc = P.build({ report: r, header: headerFor(c), brand: { name: s.hospital, unit: s.unit, address: s.address, phone: s.phone, logo: s.logo, footer: s.footer }, images: imgs, validated: VALIDATED });
      S.audit("pdf-exported", cid, { revision: r.revision });
      return P.share(P.bytesOf(doc), P.fileName(r));
    }).catch(function () { toast("The PDF could not be made on this device."); });
  }

  /* ---------- signing ---------- */
  function renderSign() {
    var c = st.c; if (!c) return renderHub();
    st.view = "sign";
    var L = G.SMD_APPLOCK, method = L && L.method ? L.method() : "none";
    var s = st.settings || {};
    var html = top("Back", "Sign report", "") + '<div class="erp-scroll"><div class="erp-col">';
    if (st.previewRev !== c.revision) html += '<p class="erp-warnline">The report changed after you last previewed it. Preview it again first.</p><button class="erp-btn" data-act="preview">Preview report</button>';
    else if (method !== "pin" && method !== "biometric") html += '<p class="erp-warnline">Signing needs the app lock. Set a PIN or Face ID in Settings, then come back.</p>';
    else html += '<p class="erp-big">' + esc(patientLine(c)) + "</p>" +
      '<label class="erp-check"><input type="checkbox" id="erpIdOk"> This is the patient I examined, and the report is the one I previewed.</label>' +
      '<label class="erp-field"><span>Signed by</span><input id="erpSigName" value="' + esc(s.signatory || (c.meta && c.meta.endoscopist) || "") + '"></label>' +
      '<label class="erp-field"><span>Registration number</span><input id="erpSigReg" value="' + esc(s.reg || "") + '"></label>' +
      (method === "pin" ? '<label class="erp-field"><span>App PIN</span><input id="erpPin" type="password" inputmode="numeric" autocomplete="off"></label>' : "") +
      (VALIDATED ? "" : '<p class="erp-small erp-mut">This is a validation build. The signature will be marked as not for clinical use.</p>') +
      '<button class="erp-btn erp-pri erp-wide" data-act="dosign">' + icon(method === "biometric" ? "face" : "lock") + "Sign with " + (method === "biometric" ? "Face ID or Touch ID" : "PIN") + "</button>";
    paint(html + "</div></div>");
  }
  function doSign() {
    var c = st.c, L = G.SMD_APPLOCK; if (!c || !L || !L.confirmIdentity) { toast("Signing is not available in this app build."); return; }
    var ok = $("erpIdOk"); if (!ok || !ok.checked) { toast("Confirm the patient first."); return; }
    var name = String(($("erpSigName") || {}).value || "").trim(), reg = String(($("erpSigReg") || {}).value || "").trim();
    if (!name) { toast("Enter the name of the person signing."); return; }
    if (st.previewRev !== c.revision) { renderSign(); return; }
    var pin = $("erpPin") ? $("erpPin").value : "";
    var reviewed=c.revision;
    L.confirmIdentity("Sign the endoscopy report", pin).then(function (r) {
      if (!r || !r.ok) { toast((r && r.text) || "Not confirmed."); return; }
      if (st.signing || st.c!==c || reviewed!==c.revision || st.previewRev!==c.revision ||
          c.status==="signed" || $("erpIdOk")!==ok || !ok.checked) return;
      var signed=JSON.parse(JSON.stringify(c));
      var res = M.sign(signed, { name: name, reg: reg }, { identityConfirmed: true, authenticated: true, pdfReviewed: st.previewRev === c.revision, method: L.method(), validationBuild: !VALIDATED });
      if (!res.ok) { toast(res.reason === "unresolved" ? "Some items still need resolving." : "The report could not be signed."); renderReview(); return; }
      // A signed report takes nothing more: stop the camera and microphone now, not after the save, so they never run on
      // past signing (and stay stopped if the save fails).
      stopLive();
      st.settings.signatory = name; st.settings.reg = reg; S.setSetting("brand", stripCal(st.settings)).catch(function () {});
      if (st.saveT) { G.clearTimeout(st.saveT); st.saveT=0; }
      st.signing=true;
      S.saveCase(signed).then(function () {
        st.signing=false;
        S.audit("case-signed", signed.id, { revision:signed.revision });
        if (st.c!==c) return;
        st.c=signed; S.setActive(null).catch(function () {});
        toast("Signed."); renderPreview();
      }, function () {
        st.signing=false;
        if (st.c!==c) return;
        save(); st.previewRev=-1; renderReview();
        toast("Signing failed. Check photos and storage, then preview again.");
      });
    });
  }
  function stripCal(s) { var o = {}; Object.keys(s || {}).forEach(function (k) { if (k !== "calibration") o[k] = s[k]; }); return o; }
  function amendCase() {
    openSheet('<h2 class="erp-h2">Amend the signed report</h2><p>The signed version stays as it is. A new linked draft is made for the changes.</p>' +
      '<label class="erp-field"><span>Reason for the amendment</span><input id="erpAmendWhy"></label>' +
      '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="amendyes">Make the amendment draft</button><button class="erp-btn" data-act="closesheet">Cancel</button></div>');
  }
  function amendYes() {
    var why = String(($("erpAmendWhy") || {}).value || "").trim(); if (!why) { toast("Give a reason."); return; }
    var old = st.c, next = M.amend(old, { name: (st.settings && st.settings.signatory) || "" }, why); if (!next) return;
    closeSheet();
    S.createAmendment(old,next).then(function () {
      if (st.c !== old) return;
      st.c=next; st.previewRev=-1; dropUrls(); renderReview();
    }, function () { toast("Amendment failed. Check the original photos and available storage."); });
  }


  /* ---------- settings ---------- */
  function voiceSettings(key) {
    var models = V.voiceModels();
    var choices = [["", "Automatic"]].concat(models.map(function (m) { return [m.key, m.label]; }));
    var missing = key && !models.some(function (m) { return m.key === key; });
    return '<h2 class="erp-h2">Dictation</h2>' +
      sel("erpVoiceModel", "Offline voice model", choices, missing ? "" : key || "", false, "voiceModel") +
      '<p class="erp-small erp-mut">' + (missing ? "Your previous model is unavailable. " : "") +
      (models.length ? "Missing models download when you start dictation. Other languages use Automatic if the model supports only one language." :
        "No downloadable models are available in this build.") + "</p>";
  }
  function renderSettings() {
    st.view = "settings";
    var s = st.settings || {};
    paint(top("Back to reports", "Report settings", "No patient details here") +
      '<form class="erp-scroll" id="erpSetForm"><div class="erp-col">' +
      voiceSettings(s.voiceModel) +
      '<h2 class="erp-h2">Letterhead</h2>' + field("hospital", "Hospital name", s.hospital || "") + field("unit", "Department or unit", s.unit || "") +
      field("address", "Address", s.address || "") + field("phone", "Phone", s.phone || "") + field("footer", "Footer line", s.footer || "") +
      '<label class="erp-field"><span>Logo (PNG or JPEG, small)</span><input type="file" id="erpLogo" accept="image/png,image/jpeg"></label>' +
      (s.logo ? '<p><img class="erp-logo" src="' + esc(s.logo) + '" alt="Current logo"> <button type="button" class="erp-btn" data-act="droplogo">Remove logo</button></p>' : "") +
      '<h2 class="erp-h2">Signatory</h2>' + field("signatory", "Name", s.signatory || "") + field("reg", "Registration number", s.reg || "") +
      '<h2 class="erp-h2">Mains frequency</h2>' + seg("mains", [["50", "50 Hz (India, UK, Europe)"], ["60", "60 Hz (USA)"]], String(s.mains || 50)) +
      '<p class="erp-small erp-mut">Used to reduce flicker from the monitor where the camera allows a fixed shutter.</p>' +
      '<button type="submit" class="erp-btn erp-pri erp-wide">Save</button>' +
      '<h2 class="erp-h2">Data on this phone</h2><button type="button" class="erp-btn erp-danger" data-act="wipe">Delete every report on this phone</button>' +
      '<details class="erp-how"><summary>Activity log</summary><ul id="erpAudit"></ul></details>' +
      "</div></form>");
    S.auditLines(50).then(function (lines) { var u = $("erpAudit"); if (u) u.innerHTML = lines.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") || "<li>Nothing yet.</li>"; }, function () {});
  }
  function saveSettings(form) {
    var s = stripCal(st.settings);
    Array.prototype.forEach.call(form.elements, function (e) { if (!e.name) return; if (e.type === "radio") { if (e.checked) s[e.name] = Number(e.value); } else if (e.type !== "file") s[e.name] = String(e.value || "").trim(); });
    S.setSetting("brand", s).then(function () { s.calibration = (st.settings || {}).calibration || {}; st.settings = s; toast("Saved."); renderHub(); }, function () { toast("Settings could not be saved."); });
  }
  function readLogo(input) {
    var f = input.files && input.files[0]; if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type)) { toast("Use a PNG or JPEG file."); return; }
    if (f.size > 400 * 1024) { toast("That logo is too large. Use one under 400 KB."); return; }
    var r = new G.FileReader();
    r.onload = function () { st.settings.logo = String(r.result || ""); toast("Logo ready. Tap Save."); };
    r.readAsDataURL(f);
  }

  /* ---------- microphone choice (builds with the endoscopy native change) ---------- */
  // Kept on this phone only. Device names and a switch; nothing about a patient.
  var MIC_KEY = "smd_endoreport_mic";
  function micPref() {
    try { var o = JSON.parse(G.localStorage.getItem(MIC_KEY) || "{}"); return { bt: o.bt === true, uid: typeof o.uid === "string" ? o.uid : null }; } catch (e) { return { bt: false, uid: null }; }
  }
  function saveMic(p) { try { G.localStorage.setItem(MIC_KEY, JSON.stringify({ bt: !!p.bt, uid: p.uid || null })); } catch (e) {} }
  function restartVoice() { if (!st.voice) return; try { st.voice.stop(); } catch (e) {} st.voice = null; startVoice(); }
  function micSheet() {
    var p = micPref();
    V.inputs().then(function (list) {
      var rows = (list || []).map(function (m) {
        var on = p.uid ? p.uid === m.uid : !!m.current;
        return '<button class="erp-card" data-act="micuse" data-id="' + esc(m.uid) + '"><span class="erp-card-t">' + icon(on ? "radio_button_checked" : "radio_button_unchecked") + esc(m.name) + "</span></button>";
      }).join("");
      openSheet('<h2 class="erp-h2">Microphone</h2>' +
        '<p>Dictation restarts on the microphone you choose. Words already in the report stay. Repeat the last sentence if it does not appear. If a headset is missing, close this and open it again.</p>' +
        (rows || "<p>This phone did not list any microphones. The built-in microphone is used.</p>") +
        '<button class="erp-card" data-act="micbt"><span class="erp-card-t">' + icon(p.bt ? "check_box" : "check_box_outline_blank") +
        "Allow Bluetooth headsets such as AirPods</span><span class=\"erp-card-b erp-mut\">Turn on, then choose the headset. Music and calls on this phone sound lower quality while dictation uses Bluetooth.</span></button>" +
        '<button class="erp-btn" data-act="micuse" data-id="">Use the phone\'s choice</button>' +
        '<button class="erp-btn" data-act="closesheet">Close</button>');
    });
  }

  /* ---------- sheet ---------- */
  function openSheet(html, data) {
    closeSheet();
    var el = G.document.createElement("div");
    el.id = "erpSheet"; el.className = "erp-sheet"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = '<div class="erp-sheet-in">' + html + "</div>";
    root().appendChild(el);
    st.sheet = data || {};
    var f = el.querySelector("button, input, select"); if (f) try { f.focus(); } catch (e) {}
  }
  function closeSheet() {
    var e = $("erpSheet"); if (e && e.parentNode) e.parentNode.removeChild(e);
    if (st.sheet && st.sheet.calib) { st.calib = null; drawQuad(); }
    st.sheet = null;
  }

  /* ---------- events ---------- */
  function onClick(ev) {
    if (st.signing) return;
    var b = ev.target.closest ? ev.target.closest("[data-act]") : null; if (!b || b.disabled) return;
    var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
    var c = st.c;
    if (act === "back") return back();
    if (act === "closesheet") return closeSheet();
    if (act === "new") return renderNew(id);
    if (act === "settings") return renderSettings();
    if (act === "opencase") return openCase(id, false);
    if (act === "recover") return openCase(id, true);
    if (act === "delcase") {
      return openSheet('<h2 class="erp-h2">Delete this report?</h2><p>The report, its photographs and its key are removed from this phone. This cannot be undone.</p>' +
        '<div class="erp-row2"><button class="erp-btn erp-danger" data-act="delyes" data-id="' + esc(id) + '">Delete</button><button class="erp-btn" data-act="closesheet">Keep</button></div>');
    }
    if (act === "delyes") { closeSheet(); S.deleteCase(id, "clinician").then(renderHub, function () { toast("Could not delete."); }); return; }
    if (act === "checkyes") { var nx = st.sheet && st.sheet.next; st.needCheck = false; closeSheet(); S.audit("patient-reconfirmed", c && c.id); if (nx) nx(); return; }
    if (act === "checkno") { closeSheet(); stopLive(); S.setActive(null).then(null, function () {}); st.needCheck = false; renderHub(); return; }
    if (act === "leaveyes") { closeSheet(); saveNow().then(null, function () {}); stopLive(); renderReview(); return; }
    if (act === "toreview") { stopPipeKeepCase(); return renderReview(); }
    if (act === "tolive") return renderLive();
    if (act === "capture") return captureNow();
    if (act === "prevview") return previousView();
    if (act === "calibrate") return calibrate();
    if (act === "savecorners") return saveCorners(false);
    if (act === "clearcorners") return saveCorners(true);
    if (act === "redetect") return redetect();
    if (act === "mic") return micSheet();
    if (act === "micbt") { var mp = micPref(); mp.bt = !mp.bt; if (!mp.bt) mp.uid = null; saveMic(mp); restartVoice(); return micSheet(); }
    if (act === "micuse") { var mq = micPref(); mq.uid = id || null; saveMic(mq); closeSheet(); restartVoice(); return; }
    if (act === "retryvoice") { if (st.voice) restartVoice(); else if (st.c) startVoice(); return; }
    if (act === "pausevoice") { if (!st.voice) return; if (st.voice.state === "paused") st.voice.resume(); else st.voice.pause(); return; }
    if (act === "undo") { if (c) { M.undoLast(c); save(); paintFindings(); paintHeard(); paintTray(); } return; }
    if (act === "dismissask") { st.ask.splice(Number(id), 1); paintAsk(); return; }
    if (act === "usesuggest") { M.editFinding(c, id, { site: b.getAttribute("data-site") }); save(); paintFindings(); paintAsk(); return; }
    if (act === "pickframe") return pickFrame(Number(id));
    if (act === "skiptray") { var t = st.tray.shift(); if (t && st.pipe) st.pipe.unpin(t.pin); paintTray(); return; }
    if (act === "editfinding") { if (c && c.status !== "signed") editFinding(id); return; }
    if (act === "fsave" || act === "fsaveonly") {
      var f = M.findingById(c, id); if (!f) return;
      var patch = readFindingForm(f);
      if (Object.keys(patch).length) M.editFinding(c, id, patch, "clinician");
      if (act === "fsave") { var r = M.confirmFinding(c, id, "clinician"); if (r && r.ok === false) { save(); toast("Still needed: " + r.blockers.join(", ") + "."); editFinding(id); return; } }
      save(); closeSheet(); refresh(); return;
    }
    if (act === "fremove") { M.removeFinding(c, id, "clinician"); save(); closeSheet(); refresh(); return; }
    if (act === "fconfirm") { var rc = M.confirmFinding(c, id, "clinician"); if (rc && rc.ok === false) { toast("Still needed: " + rc.blockers.join(", ") + "."); editFinding(id); return; } save(); refresh(); return; }
    if (act === "oklink") { M.confirmLink(c, b.getAttribute("data-photo"), id); save(); editFinding(id); return; }
    if (act === "unlink") { M.unlink(c, b.getAttribute("data-photo"), id); save(); editFinding(id); return; }
    if (act === "linkpick") {
      var ps = c.photos.filter(function (p) { return p.status !== "removed"; });
      if (!ps.length) { toast("No photographs in this report yet."); return; }
      openSheet('<h2 class="erp-h2">Link a photograph to ' + esc(id) + '</h2><div class="erp-thumbs">' + ps.map(function (p) { return '<button class="erp-thumb" data-act="linkthis" data-id="' + esc(id) + '" data-photo="' + p.id + '"><img data-photo="' + p.id + '" alt="' + p.id + '"><span>' + p.id + "</span></button>"; }).join("") + "</div>", { finding: id });
      fillThumbs(); return;
    }
    if (act === "linkthis") { M.link(c, b.getAttribute("data-photo"), id, "manual"); save(); editFinding(id); return; }
    if (act === "nophoto") {
      return openSheet('<h2 class="erp-h2">Why is there no photograph?</h2><label class="erp-field"><span>Reason</span><input id="erpNoPh" placeholder="for example: view obscured by blood"></label>' +
        '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="nophotoyes" data-id="' + esc(id) + '">Save</button><button class="erp-btn" data-act="closesheet">Cancel</button></div>');
    }
    if (act === "nophotoyes") { M.setNoPhotoReason(c, id, ($("erpNoPh") || {}).value); save(); closeSheet(); refresh(); return; }
    if (act === "delphoto") { if (!c || c.status==="signed") return; M.removePhoto(c, id, "clinician"); var ph = M.photoById(c, id); if (ph && ph.storeKey) S.saveCase(c).then(function () { return S.deleteBlob(c.id, ph.storeKey); }).catch(function () { toast("Photo removal could not be saved."); }); else save(); renderReview(); return; }
    if (act === "addfinding") {
      return openSheet('<h2 class="erp-h2">Add a finding</h2><label class="erp-field"><span>As you would say it</span><input id="erpAddIn" placeholder="for example: bulb, two erosions"></label>' +
        '<div class="erp-row2"><button class="erp-btn erp-pri" data-act="addyes">Add</button><button class="erp-btn" data-act="closesheet">Cancel</button></div>');
    }
    if (act === "addyes") { var tx = ($("erpAddIn") || {}).value; closeSheet(); if (tx) { var lang = (c.meta && c.meta.lang) || "en"; var res = M.addUtterance(c, { text: tx, lang: lang === "mixed" ? "" : lang, timing: "none" }); res.effects.forEach(function (e) { if (e.type === "ask") st.ask.push(e); }); save(); } renderReview(); return; }
    if (act === "saveimp") { saveImpression(); renderReview(); return; }
    if (act === "maik") { saveImpression(); return askMaik(); }
    if (act === "usemaikimp") { var imp = $("erpImp"); if (imp && st.maik && st.maik.result) imp.value = st.maik.result.suggestions.impression.map(function (l) { return l.text + (l.findings && l.findings.length ? " [" + l.findings.join(", ") + "]" : ""); }).join("\n"); toast("Check the wording, then save."); return; }
    if (act === "usemaikrec") { var rec = $("erpRec"); if (rec && st.maik && st.maik.result) rec.value = st.maik.result.suggestions.recommendations; toast("Check the wording, then save."); return; }
    if (act === "preview") return renderPreview();
    if (act === "pdf") return makePdf();
    if (act === "tosign") return renderSign();
    if (act === "dosign") return doSign();
    if (act === "amend") return amendCase();
    if (act === "amendyes") return amendYes();
    if (act === "droplogo") { st.settings.logo = ""; renderSettings(); return; }
    if (act === "wipe") {
      return openSheet('<h2 class="erp-h2">Delete every report on this phone?</h2><p>All reports, photographs and keys for this module are removed. Signed reports you have not exported will be lost.</p>' +
        '<div class="erp-row2"><button class="erp-btn erp-danger" data-act="wipeyes">Delete everything</button><button class="erp-btn" data-act="closesheet">Keep</button></div>');
    }
    if (act === "wipeyes") { closeSheet(); S.wipe().then(function () { st.settings = { calibration: {} }; toast("Deleted."); renderHub(); }, function () { toast("Could not delete."); }); return; }
  }
  function stopPipeKeepCase() { if (st.voice) { try { st.voice.pause(); } catch (e) {} } }
  function refresh() { if (st.view === "live") { paintFindings(); paintAsk(); paintTray(); } else if (st.view === "review") renderReview(); }
  function onChange(ev) {
    var t = ev.target, c = st.c;
    if (t.id === "erpLogo") return readLogo(t);
    if (t.name === "source") {
      var box=$("erpTowerBox");
      if (box) { box.hidden=t.value!=="capture"; if (!box.hidden) refreshTower(); }
      var n = $("erpNet"); if (n) n.hidden = t.value !== "network"; return; }
    if (!c || c.status === "signed") return;
    if (t.getAttribute && t.getAttribute("data-site")) { M.setSite(c, t.getAttribute("data-site"), t.value, "clinician"); save(); renderReview(); return; }
    if (t.getAttribute && t.getAttribute("data-field")) { M.setField(c, t.getAttribute("data-field"), String(t.value || "").trim(), "clinician"); save(); return; }
  }
  function onKey(ev) {
    if (ev.key === "Escape") { ev.preventDefault(); back(); }
  }
  G.document.addEventListener("submit", function (ev) {
    var f = ev.target; if (!f || !isOpen()) return;
    if (f.id === "erpNewForm") { ev.preventDefault(); if (!st.busy) submitNew(f); }
    if (f.id === "erpSetForm") { ev.preventDefault(); saveSettings(f); }
    if (f.id === "erpType") {
      ev.preventDefault();
      var inp = $("erpTypeIn"), v = inp ? inp.value : "";
      if (v && st.voice) { st.voice.feed(v); inp.value = ""; }
      else if (v && st.c) { onUtterance({ text: v, lang: (st.c.meta && st.c.meta.lang) || "en", timing: "none", wall: Date.now() }); inp.value = ""; }
    }
  }, true);
  ["pointerdown", "pointermove", "pointerup", "pointercancel"].forEach(function (k) {
    G.document.addEventListener(k, function (ev) { if (st.calib && ev.target && ev.target.closest && ev.target.closest("#erpQuad")) cornerPointer(ev); }, { passive: false });
  });

  G.ENDOREPORT = { open: open, isOpen: isOpen, back: back, close: close, _state: function () { return st; } };
})(typeof window !== "undefined" ? window : this);
