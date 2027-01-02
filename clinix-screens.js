/* clinix-screens.js — CliniX · screens + router + the lesson runner.
 * Sibling of thorex-screens.js / sknx-screens.js. Scoped to #clinixRoot / #clinixScroll / .cx-*.
 *
 * The lesson runner is the product. A lesson is NOT a page that scrolls: it is a sequence of turns
 * played one at a time, where the student is asked before being told and has to tap to reveal a
 * finding. That is what makes the phone feel like a teacher rather than a textbook.
 *
 * All data-act values are prefixed cx-* so they cannot collide with home.js's ACT map.
 * Back/close controls use .cx-back / .cx-close so swipe-back.js picks them up with no wiring.
 */
(function () {
  "use strict";

  /* ── helpers ─────────────────────────────────────────────────────────────── */

  function ic(n) { return '<span class="material-symbols-rounded" aria-hidden="true">' + n + "</span>"; }
  // The real CliniX logo (owner-supplied, clinix-logo.png - same asset as home.js's live tile
  // icon, same brightness(0) invert(1) white-forcing trick used for maitri-logo.png). STATIC
  // here: the module banner is read, not glanced at from a grid, so no pulse.
  // Colour comes from clinix.css (.cx-hero-logo): white on the teal hero, ink on the PrepNucleus wash.
  var CX_LOGO_MARK = '<img class="cx-hero-logo" src="/clinix-logo.png" alt="" aria-hidden="true" ' +
    'style="width:38px;height:auto;object-fit:contain">';
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function haptic(k) {
    try {
      if (window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.bool("smd_clinix_haptics") &&
          window.SMD_HAPTICS && SMD_HAPTICS[k]) SMD_HAPTICS[k]();
    } catch (e) {}
  }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  // The learner's own progress moment (smd-celebrate.js plays the success haptic itself); true when shown.
  function celebrate(title, detail, key) {
    try { return !!(window.SMD_CELEBRATE && window.SMD_CELEBRATE.show({ title: title, detail: detail, key: key })); } catch (e) { return false; }
  }

  /* The shim must live on an https origin we control. It cannot be served locally: local means
   * capacitor://, which is the very origin YouTube rejects.
   * It sits under /_site/ deliberately - functions/_middleware.js 404s the app bundle from the
   * public web (after a scraping incident) but passes /_site/* straight through, so the shim needs
   * no hole in that wall. */
  var YT_SHIM = "https://stewardmd.in/_site/yt";
  var YT_TIMEOUT_MS = 5000;

  function C() { try { return window.SMD_CLINIX_CONTENT || null; } catch (e) { return null; } }
  function M() { try { return window.SMD_CLINIX_MODEL || null; } catch (e) { return null; } }
  function P() { try { return window.SMD_CLINIX_PROGRESS || null; } catch (e) { return null; } }
  // The daily habit (clinix-habit.js): Today card, study plan, spaced review. Optional: absent, every call site no-ops.
  function HB() { try { return window.SMD_CLINIX_HABIT || null; } catch (e) { return null; } }
  function SND() { try { return window.SMD_CLINIX_SOUNDS || null; } catch (e) { return null; } }
  function PS() { try { return window.SMD_POCKETSTETH || null; } catch (e) { return null; } } // pocketsteth
  function psFlagOn() { try { return !!(window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.bool("smd_pocketsteth")); } catch (e) { return false; } } // pocketsteth
  var psLoading = null; // pocketsteth
  function loadPocketSteth() { // pocketsteth
    if (PS()) return Promise.resolve(PS()); // pocketsteth
    if (psLoading) return psLoading; // pocketsteth
    psLoading = new Promise(function (res, rej) { // pocketsteth
      var s = document.createElement("script"); // pocketsteth
      s.src = "/pocketsteth.js?v=ps10-refw1"; // pocketsteth
      s.async = false; // pocketsteth
      s.onload = function () { res(PS()); }; // pocketsteth
      s.onerror = function () { psLoading = null; rej(new Error("load pocketsteth.js")); }; // pocketsteth
      document.head.appendChild(s); // pocketsteth
    }); // pocketsteth
    return psLoading; // pocketsteth
  } // pocketsteth
  function flag(k) { try { return !!(window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.bool(k)); } catch (e) { return false; } }
  var redrawData = null, redrawPromise = null;
  function redrawFigsOn() {
    try {
      if (window.SMD_IMGLIB && typeof SMD_IMGLIB.redrawFigsOn === "function") return !!SMD_IMGLIB.redrawFigsOn();
      var q = (window.location && window.location.search ? String(window.location.search) : "").match(/[?&]redrawfigs=([^&]+)/);
      if (q && q[1] != null) return q[1] === "1" || q[1] === "on" || q[1] === "true";
      if (window.SMD_FLAGS && typeof SMD_FLAGS.isOn === "function") return !!SMD_FLAGS.isOn("smd_redraw_figs");
      return !!(window.localStorage && window.localStorage.getItem("smd_redraw_figs") !== "0");
    } catch (e) { return false; }
  }
  function loadRedrawLinks() {
    if (!redrawFigsOn()) return Promise.resolve(null);
    if (redrawData) return Promise.resolve(redrawData);
    if (redrawPromise) return redrawPromise;
    var p = (window.SMD_IMGLIB && typeof SMD_IMGLIB.loadRedrawLinks === "function")
      ? SMD_IMGLIB.loadRedrawLinks()
      : (window.SMD_CONTENT && window.SMD_CONTENT.fetchJSON
          ? window.SMD_CONTENT.fetchJSON("/kb/imglib/redraw-figures-links.json")
          : window.fetch("/kb/imglib/redraw-figures-links.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }));
    redrawPromise = Promise.resolve(p).then(function (d) { redrawData = d; return d; }).catch(function () { redrawPromise = null; return null; });
    return redrawPromise;
  }
  function redrawListFor(key, bucket) {
    var b = bucket || "clinix";
    if (!redrawData || !redrawData[b] || !redrawData.figures || !key) return [];
    var ids = redrawData[b][key];
    if (!ids || !ids.length) return [];
    return ids.map(function (fid) { return redrawData.figures[fid]; }).filter(Boolean).slice(0, 6);
  }
  function redrawSrcUrl(raw) {
    var s = String(raw || "");
    if (window.KBFigure && KBFigure.apiUrl) return KBFigure.apiUrl(s);
    if (s.charAt(0) === "/" && window.SMD_API_BASE) return window.SMD_API_BASE + s;
    return s;
  }
  function redrawFigsHtml(figs, key, bucket) {
    if (!figs || !figs.length) return "";
    var b = bucket || "clinix";
    return '<div class="cx-redraw-figs" role="group" aria-label="Redrawn clinical figures">' + figs.map(function (f, i) {
      var u = redrawSrcUrl(f.s), ar = Number(f.ar);
      var st = (ar > 0 && isFinite(ar)) ? ' style="--cx-ar:' + ar.toFixed(4) + '"' : "";
      var attrs = (window.KBFigure && KBFigure.imgAttrs) ? KBFigure.imgAttrs(u) : 'src="' + esc(u) + '"';
      var capHtml = (window.KBFigure && KBFigure.redrawCaptionHtml)
        ? KBFigure.redrawCaptionHtml(f, { captionClass: "cx-media-cap", creditClass: "cx-media-cr", extraHtml: '<span class="cx-media-src">Tap to enlarge</span>' })
        : ('<figcaption class="smd-rfig-cap cx-media-cap"><b class="smd-rfig-t">' + esc(f.t) + "</b>" +
          (f.c ? '<span class="smd-rfig-leg">' + esc(f.c) + "</span>" : "") +
          '<span class="smd-rfig-cr cx-media-cr">Credits: StewardMD Original</span><span class="cx-media-src">Tap to enlarge</span></figcaption>');
      return '<figure class="cx-media cx-redraw-fig">' +
        '<button type="button" class="cx-redraw-btn" data-act="cx-rfig" data-rf-key="' + esc(key) + '" data-rf-bucket="' + esc(b) + '" data-i="' + i + '" aria-label="Enlarge figure: ' + esc(f.t) + '">' +
        '<span class="cx-redraw-box"' + st + '><img class="cx-redraw-img" ' + attrs + ' alt="' + esc(f.a || f.t) + '" draggable="false" decoding="async"></span></button>' +
        capHtml + "</figure>";
    }).join("") + "</div>";
  }
  function wireRedrawSlot(host, key, bucket) {
    if (!redrawFigsOn() || !host || !key) return [];
    var b = bucket || "clinix";
    var slot = host.querySelector('.cx-redraw-slot[data-rf-key="' + key + '"]');
    var list = redrawListFor(key, b);
    if (list.length) {
      if (slot) {
        slot.innerHTML = redrawFigsHtml(list, key, b);
        if (window.KBFigure && KBFigure.wire) KBFigure.wire(slot, { selector: "img.cx-redraw-img" });
      }
      return list.map(function (f) { return String(f.s || "").split("/").pop(); });
    }
    if (!redrawData && slot) {
      loadRedrawLinks().then(function () {
        if (!slot.isConnected) return;
        var resolved = redrawListFor(key, b);
        if (!resolved.length) return;
        slot.innerHTML = redrawFigsHtml(resolved, key, b);
        if (window.KBFigure && KBFigure.wire) KBFigure.wire(slot, { selector: "img.cx-redraw-img" });
      });
    }
    return [];
  }
  function readMode() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem("smd_clinix_mode") || "mbbs";
      }
    } catch (e) {}
    return "mbbs";
  }

  /* Pro lock: one system is free (manifest `free: true`), the rest need Pro. Decided at render and at
   * every door (system card, disease/module open, resume), so a stale screen cannot leak content. */
  /* The same rule ThoreX, SknX and SurgX use (thorex-entitlement.js defIsPro). The billing verdict
   * alone missed a comp "ultimate" or Clinician Pro plan that the verdict does not mark pro, so the
   * rest of the app treated the doctor as Pro and CliniX locked them out and asked them to sign in. */
  function isPro() {
    try {
      if (window.SMD_PRO && SMD_PRO.isProSync && SMD_PRO.isProSync()) return true;
      if (window.SMD_PRO && SMD_PRO.hasEarlyAccess && SMD_PRO.hasEarlyAccess()) return true;
      if (document.body && document.body.classList.contains("pro-verified")) return true;
    } catch (e) {}
    return false;
  }
  function locked(system) { return M() ? M().systemLocked(system, isPro()) : !(system && system.free === true); }
  /* A Pro account must never be told to sign in again. isProSync() is the LAST KNOWN verdict, which
   * is false on a fresh install or before the account restores, so a lock decision is only final
   * after one live /billing/status answer: ask the server first, and retry the door if it says Pro. */
  var proChecking = false;
  function showLocked(retry) {
    try {
      if (window.SMD_PRO && SMD_PRO.isPro && typeof retry === "function") {
        if (proChecking) return;          // a second tap while we ask must not stack dialogs
        proChecking = true;
        var done = function () {
          proChecking = false;
          // Re-read with the full rule: the sync also refreshes the plan tier (early access).
          if (isPro()) { try { retry(); } catch (e) {} return; }
          noticeLocked();
        };
        waitForSession(function () { SMD_PRO.isPro().then(done, done); });
        return;
      }
    } catch (e) {}
    noticeLocked();
  }
  /* Right after launch the account is signed in (SMD_ACCOUNT, from the stored account) while
   * Firebase is still restoring its session. A status check sent in that window carries no token,
   * the server answers as it would for a guest, and the doctor is asked to sign in again inside
   * CliniX. So wait, up to 5 seconds, for the Firebase user before asking. */
  function sessionPending() {
    try {
      var p = window.SMD_ACCOUNT && SMD_ACCOUNT.profile && SMD_ACCOUNT.profile();
      if (!p || !p.signedIn || p.isGuest) return false;
      return !(window.SMD_AUTH && SMD_AUTH.currentUser);
    } catch (e) { return false; }
  }
  function waitForSession(cb) {
    var t0 = Date.now();
    if (sessionPending()) toast("Checking your Pro plan");
    (function poll() {
      if (!sessionPending() || Date.now() - t0 > 5000) { cb(); return; }
      setTimeout(poll, 200);
    })();
  }
  function noticeLocked() {
    try { if (window.SMD_PRO_NOTICE && SMD_PRO_NOTICE.show) { SMD_PRO_NOTICE.show("clinix"); return; } } catch (e) {}
    try { if (window.SMD_PRO && SMD_PRO.openPaywall) { SMD_PRO.openPaywall("clinix"); return; } } catch (e) {}
    toast("This system is part of StewardMD Pro");
  }
  function diseaseLocked(diseaseId) {
    var found = C() && state.catalog && C().diseaseEntry(state.catalog, diseaseId);
    return !!found && locked(found.system);
  }

  /* ── state ───────────────────────────────────────────────────────────────── */

  var state = {
    stack: [],
    catalog: null,
    built: null,
    skillsAll: null,          // the loaded disease bundle
    skillQ: "", skillSys: "", // Examination skills: search text and specialty chip
    systemId: null,
    diseaseId: null,
    chapterId: null,
    skillId: null,
    turns: [],
    turnIndex: 0,
    answered: {},         // turnIndex -> {correct, given, revealed}
    revealed: {},         // turnIndex -> true
    station: null,
    stationChecked: {},
    stationEndsAt: 0,
    stationTimer: null,
    stationTimeUp: false, // the clock ran out (vs the student pressing Finish)
    stationUsed: 0,       // seconds used, for the result card
    ytFailed: {},
    ytOk: {},
    diaFocus: "both",
    diaZone: null,
    diaMode: null,
    diaView: "both",
    audioKind: null,
    caseDef: null,
    casePhase: "history",
    caseLog: [],
    caseTaken: { asked: [], examined: [], investigated: [], differential: null, diagnosis: null, management: null },
    caseReveal: {},
    caseResult: null,
    tutorLog: [],
    viva: null,
    vivaState: null,
    loading: false,
    mode: readMode(),
    // Case reasoning stages. ddxPicks/dxPick/planPicks replaced three free-text boxes (owner,
    // 2026-09-19: "in ddx, dx give him 100s of diagnosis and he will pickup one").
    ddxPicks: [], dxPick: "", planPicks: [], planOpts: null,
    ddxQuery: "", ddxSystem: "", ddxHintLevel: 0, caseSuggest: [],
    dxVocab: null, dxVocabState: "",
    physioMode: "cvs",
    physioPreset: "",
    physioCvs: { preload: 100, afterload: 100, contractility: 100, heartRate: 72, rhythm: "sinus", valve: "none", severity: "moderate" },
    physioResp: {
      airwayResistance: 1.0, compliance: 1.0, deadSpaceFraction: 0.30,
      shuntFraction: 0.02, respiratoryDrive: 100, fiO2: 0.21, baseExcess: 0
    },
    presentationId: null,
    presentationBuilt: null,
    presentationTab: "redflags",
    scriptData: null,
    abgValues: { ph: 7.40, paco2: 40, hco3: 24, na: 140, cl: 102, alb: 4.0 },
    spotterIndex: 0,
    spotterTimer: null,
    spotterSeconds: 60,
    spotterAnswers: {},
    spotterDone: false,
    chiefIndex: 0,
    chiefAnswered: {},
    chiefDone: false
  };

  /* ── shared chrome ───────────────────────────────────────────────────────── */

  function header(title, sub, backAct) {
    return '<header class="cx-head">' +
      '<button type="button" class="cx-back" data-act="' + esc(backAct || "cx-back") + '" aria-label="Back">' + ic("arrow_back") + "</button>" +
      // no-druglink: drug-link.js must not turn a word in a screen title into a monograph link.
      '<div class="cx-head-txt no-druglink"><div class="cx-head-title">' + esc(title) + "</div>" +
      (sub ? '<div class="cx-head-sub">' + esc(sub) + "</div>" : "") + "</div>" +
      '<button type="button" class="cx-close" data-act="cx-close" aria-label="Close CliniX">' + ic("close") + "</button>" +
      "</header>";
  }

  function progressBar(pct, label) {
    pct = Math.max(0, Math.min(100, pct | 0));
    return '<div class="cx-prog" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
      '<div class="cx-prog-track"><div class="cx-prog-fill" style="width:' + pct + '%"></div></div>' +
      (label ? '<div class="cx-prog-label">' + esc(label) + "</div>" : "") + "</div>";
  }

  function emptyState(icon, title, msg, actHtml) {
    return '<div class="cx-state">' +
      '<div class="cx-state-icon">' + ic(icon) + "</div>" +
      '<div class="cx-state-title">' + esc(title) + "</div>" +
      '<div class="cx-state-msg">' + esc(msg) + "</div>" +
      (actHtml || "") + "</div>";
  }

  /* Owner, 2026-09-28: no review/draft notice anywhere in CliniX. Kept as a no-op so call sites stay simple. */
  function pendingNotice() { return ""; }

  /* ── screen: home ────────────────────────────────────────────────────────── */

  // One quiet facts line under the wordmark, counted from the catalog so it never goes stale.
  function heroFacts(cat) {
    var sys = (cat && cat.systems) || [], topics = 0, live = 0;
    for (var i = 0; i < sys.length; i++) {
      var n = (sys[i].diseases || []).length + (sys[i].module ? 1 : 0);
      topics += n; if (n) live++;
    }
    if (!topics) return "";
    return '<div class="cx-hero-facts"><span>' + live + " systems</span><span>" + topics + " topics</span><span>OSCE and viva</span></div>";
  }

  function renderHome(host) {
    var cat = state.catalog;
    if (!cat) { host.innerHTML = header("CliniX", "Clinical learning") + skeleton(); return; }

    var pos = P() && P().position();
    var html = "";

    html += '<section class="cx-hero">' +
      '<button type="button" class="cx-close cx-hero-close" data-act="cx-close" aria-label="Close CliniX">' + ic("close") + "</button>" +
      '<div class="cx-hero-mark">' + CX_LOGO_MARK + "CliniX</div>" +
      '<div class="cx-hero-tag">Clinical reasoning operating system. From symptom to diagnosis.</div>' +
      heroFacts(cat) +
      "</section>";

    // Persona Track Switcher: MBBS Exam vs PG Resident
    var isPg = state.mode === "pg";
    html += '<div class="cx-mode-bar">' +
      '<button type="button" class="cx-mode-btn' + (!isPg ? " cx-mode-btn--active" : "") + '" aria-pressed="' + !isPg + '" data-act="cx-mode" data-id="mbbs">' +
      ic("school") + "MBBS exam</button>" +
      '<button type="button" class="cx-mode-btn' + (isPg ? " cx-mode-btn--active" : "") + '" aria-pressed="' + isPg + '" data-act="cx-mode" data-id="pg">' +
      ic("clinical_notes") + "PG resident</button></div>";

    // What the selected track changes, in one line. The segmented control above already says which is on.
    html += '<div class="cx-mode-note">' + (isPg
        ? "Diagnostic dilemmas, POCUS (BLUE, FOCUS), invasive haemodynamics and the trials behind them."
        : "NMC CBME practical syllabus: long and short cases, bedside manoeuvres and viva traps.") + "</div>";

    // Today: the daily plan, streak and ticks (clinix-habit.js). Nothing when the flag is off.
    if (HB()) html += HB().todayHtml(habitCtx());

    // Continue where you left off.
    if (pos && pos.diseaseId) {
      // The topic's real title from the catalog, not its id in capitals ("RHEUMATIC-HEART-DISEASE").
      var rEntry = C() && C().diseaseEntry(cat, pos.diseaseId);
      var rTitle = (rEntry && rEntry.disease && rEntry.disease.title) || prettySkill(pos.diseaseId).replace(/-/g, " ");
      var label = pos.skillId ? prettySkill(pos.skillId) : "Pick up your lesson";
      html += '<section class="cx-sec"><div class="cx-sec-h">Continue learning</div>' +
        '<button type="button" class="cx-resume" data-act="cx-resume">' + ic("play_arrow") +
        '<div class="cx-resume-txt"><div class="cx-resume-k">Up next</div><div class="cx-resume-t">' + esc(rTitle) + "</div>" +
        '<div class="cx-resume-s">' + esc(label) + "</div></div>" + ic("chevron_right") + "</button></section>";
    }

    // Symptom-first Clinical Presentations
    html += '<section class="cx-sec"><div class="cx-sec-h">Learn by presentation</div><div class="cx-rows">' +
      row("cx-presentations", "emergency", "Symptom-first approaches", "Acute dyspnoea, chest pain, weakness, jaundice, acute abdomen") +
      "</div></section>";

    // Learning the examination itself comes NEXT.
    html += '<section class="cx-sec"><div class="cx-sec-h">Learn the examination</div><div class="cx-rows">' +
      row("cx-skills", "stethoscope", "Examination skills", "Technique, step by step, with demonstrations") +
      "</div></section>";

    // Systems
    html += '<section class="cx-sec"><div class="cx-sec-h">Learn by disease</div><div class="cx-sys-grid">';
    var systems = cat.systems || [];
    for (var i = 0; i < systems.length; i++) {
      var s = systems[i];
      var n = (s.diseases || []).length;
      var chapters = s.module && s.module.chapters;
      var label = n ? (n + (n === 1 ? " topic" : " topics"))
        : chapters ? (chapters + (chapters === 1 ? " chapter" : " chapters"))
        : "Coming soon";
      var empty = !n && !chapters;
      var lock = locked(s);
      html += '<button type="button" class="cx-sys' + (empty ? " cx-sys--empty" : "") + (lock ? " cx-sys--locked" : "") + '" data-act="cx-system" data-id="' + esc(s.id) + '"' +
        (lock ? ' aria-label="' + esc(s.title) + ', Pro"' : "") + ">" +
        '<span class="cx-sys-ic">' + ic(s.icon || "stethoscope") + "</span>" +
        '<span class="cx-sys-t">' + esc(s.title) + "</span>" +
        '<span class="cx-sys-n">' + esc(label) + "</span>" +
        (lock ? '<span class="cx-sys-pro">' + ic("lock") + "Pro</span>" : "") +
        "</button>";
    }
    html += "</div></section>";

    // Practice modes & simulation
    html += '<section class="cx-sec"><div class="cx-sec-h">Practise for the exam</div><div class="cx-rows">' +
      row("cx-practicals", "biotech", "Practicals", "Spotters, instruments, drugs, procedures") +
      row("cx-practice-osce", "assignment_turned_in", "OSCE stations", "Timed checklists, where a missed critical step fails you") +
      row("cx-practice-viva", "record_voice_over", "Viva voce", "One question at a time, harder as you get them right") +
      row("cx-chief", "military_tech", "Chief's ward round", "A strict professor's viva under exam pressure") +
      row("cx-spotter", "timer", "Spotter arena", "Name what you see, 60 seconds a round") +
      "</div></section>";
    // Heart and lung sounds courses (clinix-sounds.js): the owner's recorded lessons, each behind its own flag.
    var snd = SND(), hsOn = !!(snd && snd.on("heart")), rsOn = !!(snd && snd.on("lung"));
    if (hsOn || rsOn) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Learn to listen</div><div class="cx-rows">' +
        (hsOn ? row("cx-hs", "cardiology", "Heart sounds", sndSub("heart", "Murmurs and extra sounds, explained then heard")) : "") +
        (rsOn ? row("cx-rs", "pulmonology", "Lung sounds", sndSub("lung", "Breath sounds, wheeze, crackles and more")) : "") +
        (psFlagOn() ? row("cx-ps", "stethoscope", "PocketSteth", "Record heart sounds with your phone") : "") + // pocketsteth
        "</div></section>";
    }
    html += '<section class="cx-sec"><div class="cx-sec-h">Tools to explore</div><div class="cx-rows">' +
      row("cx-abg", "science", "ABG simulator", "Winter's formula, anion gap and mixed disorders") +
      row("cx-soundlab", "hearing", "Auscultation sound lab", "Heart and lung sounds to listen and compare") +
      row("cx-sandbox", "tune", "Physiology sandbox", "Change one variable, watch haemodynamics and gas exchange") +
      "</div></section>";

    // Weak areas, driven by the same competency records every mode writes.
    var weak = P() ? P().weakest(4) : [];
    if (weak.length) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Needs work</div><div class="cx-rows">';
      for (var w = 0; w < weak.length; w++) {
        var pct = Math.round((weak[w].accuracy || 0) * 100);
        html += '<div class="cx-weak"><div class="cx-weak-t">' + esc(prettySkill(weak[w].skillId)) + "</div>" +
          '<div class="cx-weak-b">' + progressBar(pct, pct + "% correct over " + weak[w].seen + " attempts") + "</div></div>";
      }
      html += "</div></section>";
    }

    html += '<section class="cx-sec"><div class="cx-rows">' +
      row("cx-competency", "insights", "Your competency", "Skill by skill, across every mode") +
      "</div></section>";

    html += disclaimer();
    host.innerHTML = html;
  }

  function row(act, icon, title, sub) {
    return '<button type="button" class="cx-row" data-act="' + esc(act) + '">' +
      '<span class="cx-row-ic">' + ic(icon) + "</span>" +
      '<span class="cx-row-txt"><span class="cx-row-t">' + esc(title) + "</span>" +
      '<span class="cx-row-s">' + esc(sub) + "</span></span>" + ic("chevron_right") + "</button>";
  }

  function prettySkill(id) {
    var parts = String(id).split(".");
    return parts[parts.length - 1].replace(/_/g, " ").replace(/^./, function (c) { return c.toUpperCase(); });
  }

  function disclaimer() {
    return '<div class="cx-disclaimer">CliniX is a learning tool for medical students. ' +
      "It does not prescribe, does not give advice about a real patient, and never replaces your clinical teachers. " +
      "Confirm every dose against your current national or institutional guideline.</div>";
  }

  function skeleton() {
    return '<div class="cx-skel"><div class="cx-skel-line"></div><div class="cx-skel-line cx-skel-sm"></div>' +
      '<div class="cx-skel-block"></div><div class="cx-skel-block"></div></div>';
  }

  /* ── screen: system ──────────────────────────────────────────────────────── */

  function renderSystem(host) {
    var cat = state.catalog;
    var sys = C() && C().systemById(cat, state.systemId);
    if (!sys) { host.innerHTML = header("Systems") + emptyState("error", "System not found", "Go back and pick another system."); return; }

    var html = header(sys.title, (sys.diseases || []).length ? "Start with the examination, then the diseases" : ((sys.module && sys.module.subtitle) || ""));

    /* The system MODULE comes first and is visually the primary action. A student who has never
     * examined a chest should not have to pick a disease before they can learn how. The diseases
     * below are specialisations of this, not alternatives to it. */
    if (sys.module) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Start here</div>' +
        '<button type="button" class="cx-modcard" data-act="cx-disease" data-id="' + esc(sys.module.id) + '">' +
          '<span class="cx-modcard-ic">' + ic("stethoscope") + "</span>" +
          '<span class="cx-modcard-txt">' +
            '<span class="cx-modcard-t">' + esc(sys.module.title) + "</span>" +
            '<span class="cx-modcard-s">' + esc(sys.module.subtitle || "") + "</span>" +
            '<span class="cx-modcard-meta">' + esc(String(sys.module.chapters || 0)) + " chapters &middot; about " +
              esc(String(sys.module.estMinutes || 0)) + " min</span>" +
          "</span>" + ic("chevron_right") + "</button></section>";
    }

    /* Practicals row/tile on system screen */
    if (PRACTICALS() && PRACTICALS().hasSubject(sys.id)) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Practical exam</div><div class="cx-rows">' +
        '<button type="button" class="cx-row" data-act="cx-practicals-system" data-id="' + esc(sys.id) + '">' +
        '<span class="cx-row-ic">' + ic("biotech") + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">Practicals</span>' +
        '<span class="cx-row-s">Spotters, instruments, drugs, procedures</span></span>' + ic("chevron_right") + "</button>" +
        "</div></section>";
    }

    var ds = sys.diseases || [];
    // A system that is only a module (obgyn-osce) has no disease list to wait for.
    if (!ds.length && sys.module) { host.innerHTML = html; return; }
    if (!ds.length) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Diseases</div></section>';
      html += emptyState("hourglass_top", "Disease modules are coming",
        "The engine is system-agnostic, so a new system needs content rather than code.");
      host.innerHTML = html; return;
    }

    html += '<section class="cx-sec"><div class="cx-sec-h">Then a disease</div>' +
      '<div class="cx-blurb cx-blurb--tight">Each one assumes the examination above and teaches what changes.</div>' +
      '<div class="cx-rows">';
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      html += '<button type="button" class="cx-row cx-row--dz" data-act="cx-disease" data-id="' + esc(d.id) + '">' +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(d.title) + "</span>" +
        (d.subtitle && d.subtitle !== d.title ? '<span class="cx-row-s">' + esc(d.subtitle) + "</span>" : "") +
        '<span class="cx-row-meta">' + esc(String(d.chapters || 0)) + " chapters &middot; about " + esc(String(d.estMinutes || 0)) + " min</span>" +
        "</span>" + ic("chevron_right") + "</button>";
    }
    html += "</div></section>";
    host.innerHTML = html;
  }

  /* ── screen: PRACTICE PICKER (home "OSCE stations" / "Viva voce") ────────── */

  // Every disease pathway and system module carries its own stations and viva, so the picker is a
  // list of topics by system. Locked systems stay visible with the Pro badge, never hidden.
  function practiceTopics(sys) {
    var out = [];
    if (sys.module && sys.module.id) out.push({ id: sys.module.id, title: sys.module.title || "Stations", sub: sys.module.subtitle || "" });
    var ds = sys.diseases || [];
    for (var i = 0; i < ds.length; i++) out.push({ id: ds[i].id, title: ds[i].title, sub: ds[i].subtitle && ds[i].subtitle !== ds[i].title ? ds[i].subtitle : "" });
    return out;
  }
  function renderPractice(host) {
    var viva = state.practiceMode === "viva";
    var html = header(viva ? "Viva voce" : "OSCE stations", "Pick a topic");
    html += '<div class="cx-blurb cx-practice-blurb">' + (viva
      ? "Each topic opens at its viva. The examiner starts at the basics and asks harder questions as you answer well."
      : "Each topic opens at its stations. You get the task, a clock and the marking checklist. Critical steps fail the station on their own.") + "</div>";
    var sys = (state.catalog && state.catalog.systems) || [];
    for (var i = 0; i < sys.length; i++) {
      var topics = practiceTopics(sys[i]);
      if (!topics.length) continue;
      var lock = locked(sys[i]);
      html += '<section class="cx-sec"><div class="cx-sec-h cx-sec-h--row"><span>' + esc(sys[i].title) + "</span>" +
        (lock ? '<span class="cx-sys-pro">' + ic("lock") + "Pro</span>" : "") + '</div><div class="cx-rows">';
      for (var t = 0; t < topics.length; t++) {
        html += '<button type="button" class="cx-row' + (lock ? " cx-row--locked" : "") + '" data-act="cx-practice-open" data-id="' + esc(topics[t].id) + '">' +
          '<span class="cx-row-txt"><span class="cx-row-t">' + esc(topics[t].title) + "</span>" +
          (topics[t].sub ? '<span class="cx-row-s">' + esc(topics[t].sub) + "</span>" : "") + "</span>" +
          ic(lock ? "lock" : "chevron_right") + "</button>";
      }
      html += "</div></section>";
    }
    host.innerHTML = html;
  }

  /* ── screen: SKILLS LIBRARY ──────────────────────────────────────────────── */

  /* The door that was missing. Skills were always teachable on their own - compileLesson() never
   * needed a disease - but the only way in was through a disease pathway, so "teach me how to
   * percuss" was unreachable. This lists every skill by what you are DOING. */
  var SKILL_SYS = [
    ["core", "Core"], ["general", "General"], ["cardiovascular", "Cardiovascular"], ["respiratory", "Respiratory"],
    ["abdomen", "Abdomen"], ["neurology", "Neurology"], ["surgery", "Surgery"], ["obgyn", "Obs & Gynae"],
    ["paediatrics", "Paediatrics"], ["anaesthesia", "Anaesthesia"]
  ];
  function skillSysLabel(id) { for (var i = 0; i < SKILL_SYS.length; i++) if (SKILL_SYS[i][0] === id) return SKILL_SYS[i][1]; return id ? String(id) : ""; }
  function skillSysRank(id) { for (var i = 0; i < SKILL_SYS.length; i++) if (SKILL_SYS[i][0] === id) return i; return 99; }

  function skillRowHTML(b, sk) {
    var m = P() ? P().mastery(sk.id) : { level: "new", pct: 0 };
    var nMedia = countRenderableMedia(b, sk);
    return '<button type="button" class="cx-row cx-row--skill" data-act="cx-skill" data-id="' + esc(sk.id) + '">' +
      '<span class="cx-row-ic cx-m-' + esc(m.level) + '">' + ic(masteryIcon(m.level)) + "</span>" +
      '<span class="cx-row-txt"><span class="cx-row-t">' + esc(sk.title) + "</span>" +
      '<span class="cx-row-s">' + esc(sk.oneLine || "") + "</span>" +
      '<span class="cx-row-meta">' + esc(masteryLabel(m)) + (nMedia ? " &middot; " + nMedia + " visual" + (nMedia > 1 ? "s" : "") : "") + "</span></span>" +
      (nMedia ? '<span class="cx-row-media">' + ic("play_circle") + "</span>" : "") +
      ic("chevron_right") + "</button>";
  }

  /* The filter chips (one per specialty actually present) and the list under them. Rewritten in
   * place on every keystroke / chip tap so the search box keeps focus and the caret. */
  function skillsChipsHTML(groups) {
    var counts = {}, total = 0, gi, si;
    for (gi = 0; gi < groups.length; gi++) for (si = 0; si < groups[gi].skills.length; si++) {
      var sy = groups[gi].skills[si].system || ""; counts[sy] = (counts[sy] || 0) + 1; total++;
    }
    var html = '<button type="button" class="cx-chip' + (state.skillSys ? "" : " cx-chip--on") + '" data-act="cx-skill-sys" data-id="">All ' + total + "</button>";
    for (var i = 0; i < SKILL_SYS.length; i++) {
      var id = SKILL_SYS[i][0]; if (!counts[id]) continue;
      html += '<button type="button" class="cx-chip' + (state.skillSys === id ? " cx-chip--on" : "") + '" data-act="cx-skill-sys" data-id="' + id + '">' + esc(SKILL_SYS[i][1]) + " " + counts[id] + "</button>";
    }
    return html;
  }
  function skillsListHTML(b, groups) {
    var q = String(state.skillQ || "").toLowerCase().split(/\s+/).filter(Boolean), sysF = state.skillSys || "", html = "", shown = 0;
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi], list = [];
      for (var si = 0; si < g.skills.length; si++) {
        var sk = g.skills[si];
        if (sysF && sk.system !== sysF) continue;
        if (q.length) {
          var hay = (sk.title + " " + (sk.oneLine || "") + " " + skillSysLabel(sk.system) + " " + g.title).toLowerCase(), ok = true;
          for (var qi = 0; qi < q.length; qi++) if (hay.indexOf(q[qi]) < 0) { ok = false; break; }
          if (!ok) continue;
        }
        list.push(sk);
      }
      if (!list.length) continue;
      list.sort(function (x, y) { return skillSysRank(x.system) - skillSysRank(y.system) || String(x.title).localeCompare(String(y.title)); });
      var multi = !sysF && list.some(function (x) { return x.system !== list[0].system; }), last = null;
      html += '<section class="cx-sec"><div class="cx-sec-h cx-sec-h--row"><span>' + esc(g.title) + '</span><span class="cx-sec-n">' + list.length + "</span></div>" +
        (q.length ? "" : '<div class="cx-blurb cx-blurb--tight">' + esc(g.blurb) + "</div>") + '<div class="cx-rows">';
      for (var k = 0; k < list.length; k++) {
        if (multi && list[k].system !== last) { last = list[k].system; html += '<div class="cx-subh">' + esc(skillSysLabel(last)) + "</div>"; }
        html += skillRowHTML(b, list[k]); shown++;
      }
      html += "</div></section>";
    }
    if (!shown) html = emptyState("search", "No skills match", q.length ? "Try a shorter word, or clear the specialty filter." : "Nothing in this specialty yet.");
    return html;
  }
  function refreshSkillsList() {
    var b = state.skillsAll; if (!b) return;
    var groups = C().skillGroups(b);
    var l = document.getElementById("cxSkillList"), c = document.getElementById("cxSkillChips");
    if (l) l.innerHTML = skillsListHTML(b, groups);
    if (c) c.innerHTML = skillsChipsHTML(groups);
  }

  function renderSkills(host) {
    var b = state.skillsAll;
    if (!b) { host.innerHTML = header("Examination skills", "Learn the technique itself") + skeleton(); return; }
    var groups = C().skillGroups(b);
    var html = header("Examination skills", "Learn the technique, no disease needed");

    if (!groups.length) {
      html += emptyState("school", "Skills could not load", "Go back and try again.");
      host.innerHTML = html; return;
    }
    var totalIds = [], gi, si;
    for (gi = 0; gi < groups.length; gi++) for (si = 0; si < groups[gi].skills.length; si++) totalIds.push(groups[gi].skills[si].id);
    var comp = P() ? P().competency(totalIds) : { mastered: 0 };
    html += '<div class="cx-pathhead">' + progressBar(
      totalIds.length ? Math.round((comp.mastered / totalIds.length) * 100) : 0,
      comp.mastered + " of " + totalIds.length + " skills mastered") + "</div>";
    html += '<div class="cx-dx-search"><input class="cx-input" id="cxSkillQ" type="search" autocomplete="off" placeholder="Search skills, e.g. percussion, cord, shock" value="' + esc(state.skillQ || "") + '"></div>' +
      '<div class="cx-chips cx-chips--scroll" id="cxSkillChips">' + skillsChipsHTML(groups) + "</div>" +
      '<div id="cxSkillList">' + skillsListHTML(b, groups) + "</div>";
    html += disclaimer();
    host.innerHTML = html;
  }

  function countRenderableMedia(built, sk) {
    var ids = sk.media || [], n = 0;
    for (var i = 0; i < ids.length; i++) {
      var m = C().media(built, ids[i]);
      if (m && (m.renderable || m.embeddable)) n++;
    }
    return n;
  }

  function openSkills() {
    state.loading = true;
    state.skillsAll = null; state.skillQ = ""; state.skillSys = "";
    go("skills");
    C().loadAllSkills(isPro()).then(function (b) {
      state.skillsAll = b;
      if (!b) { toast("Could not load the skill library"); back(); return; }
      repaint();
    });
  }

  /* Open a skill on its own: no disease, so no emphasis overlay. */
  function openSkillLesson(skillId) {
    var b = state.skillsAll;
    if (!b) {
      // Reached from a presentation before the Skills library was ever opened: load it, then open.
      C().loadAllSkills(isPro()).then(function (all) {
        if (!all) { toast("Could not load the skill library"); return; }
        state.skillsAll = all;
        openSkillLesson(skillId);
      });
      return;
    }
    state.built = b;
    state.diseaseId = null;
    state.chapterId = null;
    state.skillId = skillId;
    state.turns = C().lessonFor(b, skillId, null);
    state.turnIndex = 0;
    state.answered = {}; state.revealed = {}; state.tutorLog = [];
    state.diaFocus = "both"; state.diaZone = null; state.diaMode = null; state.diaView = "both";
    stopAudio();
    if (!state.turns.length) { toast("That skill is not available yet"); return; }
    go("lesson");
  }

  /* ── screen: disease pathway ─────────────────────────────────────────────── */

  function renderDisease(host) {
    var b = state.built;
    if (!b) { host.innerHTML = header("Loading") + skeleton(); return; }

    var pathway = C().pathwayFor(b);
    var avail = C().availability(b);
    var d = b.disease;

    var html = header(d.name, d.oneLine);
    html += pendingNotice(avail);

    if (!pathway.length || avail.visible === 0) {
      html += emptyState("school", "Nothing to show yet", "This topic could not load. Go back and try again.");
      host.innerHTML = html;
      return;
    }

    // The pathway rail. Every chapter is shown even when empty, so the student sees the shape of
    // the journey rather than a mysteriously short list.
    var allIds = M().pathwaySkillIds(pathway);
    var comp = P() ? P().competency(allIds) : { mastered: 0, total: allIds.length, pct: 0 };
    html += '<div class="cx-pathhead">' + progressBar(
      allIds.length ? Math.round((comp.mastered / allIds.length) * 100) : 0,
      comp.mastered + " of " + allIds.length + " skills mastered") + "</div>";

    html += '<ol class="cx-rail">';
    for (var i = 0; i < pathway.length; i++) {
      var c = pathway[i];
      var cComp = P() ? P().competency(c.skillIds) : { mastered: 0, total: c.count };
      var done = c.count > 0 && cComp.mastered === c.count;
      var emptyChapter = c.empty && (!c.skills || !c.skills.length);
      html += '<li class="cx-rail-item' + (emptyChapter ? " cx-rail-item--empty" : "") + (done ? " cx-rail-item--done" : "") + '">' +
        '<button type="button" class="cx-rail-btn" data-act="cx-chapter" data-id="' + esc(c.id) + '"' + (emptyChapter ? " disabled" : "") + ">" +
        '<span class="cx-rail-n">' + (done ? ic("check") : String(i + 1)) + "</span>" +
        '<span class="cx-rail-txt"><span class="cx-rail-t">' + esc(c.title) + "</span>" +
        '<span class="cx-rail-s">' + esc(emptyChapter ? "In development" : (c.blurb || (c.count + (c.count === 1 ? " skill" : " skills")))) + "</span></span>" +
        (emptyChapter ? ic("lock") : ic("chevron_right")) + "</button></li>";
    }
    html += "</ol>";

    var cases = C().casesFor(b);
    if (cases.length) {
      html += '<section class="cx-sec"><div class="cx-sec-h">Clinical cases</div><div class="cx-rows">';
      for (var ci = 0; ci < cases.length; ci++) {
        html += '<button type="button" class="cx-row" data-act="cx-case" data-id="' + esc(cases[ci].id) + '">' +
          '<span class="cx-row-ic">' + ic("personal_injury") + "</span>" +
          '<span class="cx-row-txt"><span class="cx-row-t">' + esc(cases[ci].title) + "</span>" +
          '<span class="cx-row-s">A simulated patient. History, examination, tests, then commit.</span></span>' +
          ic("chevron_right") + "</button>";
      }
      html += "</div></section>";
    }

    var sts = (d.osce && d.osce.stations) || [];
    if (sts.length) {
      html += '<section class="cx-sec" id="cxAssess"><div class="cx-sec-h">Assess yourself</div><div class="cx-rows">';
      for (var s = 0; s < sts.length; s++) {
        html += '<button type="button" class="cx-row" data-act="cx-station" data-id="' + esc(sts[s].id) + '">' +
          '<span class="cx-row-ic">' + ic("timer") + "</span>" +
          '<span class="cx-row-txt"><span class="cx-row-t">' + esc(sts[s].title) + "</span>" +
          '<span class="cx-row-s">' + Math.round((sts[s].seconds || 300) / 60) + " minute station</span></span>" + ic("chevron_right") + "</button>";
      }
      html += row("cx-viva", "record_voice_over", "Viva on " + d.name, "One question at a time, adapting as you go");
      html += "</div></section>";
    }

    // Keep going: this topic's MCQs in PrepNucleus and Mark as learnt (clinix-habit.js).
    if (HB()) html += HB().diseaseHtml(d.id, habitCtx());

    // Owner 2027-01-02: pictures and animations always last, never above the main
    // numbered parts. Figure card here, picture strip appended after it below.
    if (redrawFigsOn()) html += '<div class="cx-redraw-slot" data-rf-key="' + esc(d.id) + '"></div>';

    host.innerHTML = html;
    var rail = host.querySelector(".cx-rail");
    if (window.SMD_IMGLIB && SMD_IMGLIB.strip && rail && rail.parentNode === host) {
      if (redrawFigsOn()) {
        loadRedrawLinks().then(function () {
          if (!host.isConnected) return;
          var rfOwn = wireRedrawSlot(host, d.id);
          SMD_IMGLIB.strip(host, [d.name], {
            skip: rfOwn.length ? function (s) { return rfOwn.indexOf(String(s).split("/").pop()) >= 0; } : null
          });
        });
      } else {
        SMD_IMGLIB.strip(host, [d.name]);
      }
    } else if (redrawFigsOn()) {
      wireRedrawSlot(host, d.id);
    }
  }

  /* ── screen: chapter ─────────────────────────────────────────────────────── */

  function renderChapter(host) {
    var b = state.built;
    var pathway = C().pathwayFor(b);
    var ch = null;
    for (var i = 0; i < pathway.length; i++) if (pathway[i].id === state.chapterId) ch = pathway[i];
    if (!ch) { host.innerHTML = header("Chapter") + emptyState("error", "Chapter not found", "Go back to the pathway."); return; }

    var html = header(ch.title, (b.disease && b.disease.name) || "");
    if (ch.blurb) html += '<div class="cx-blurb">' + esc(ch.blurb) + "</div>";
    html += '<div class="cx-rows cx-rows--pad">';
    for (var s = 0; s < ch.skills.length; s++) {
      var sk = ch.skills[s];
      var m = P() ? P().mastery(sk.id) : { level: "new", pct: 0 };
      html += '<button type="button" class="cx-row cx-row--skill" data-act="cx-lesson" data-id="' + esc(sk.id) + '">' +
        '<span class="cx-row-ic cx-m-' + esc(m.level) + '">' + ic(masteryIcon(m.level)) + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(sk.title) + "</span>" +
        '<span class="cx-row-s">' + esc(sk.oneLine || "") + "</span>" +
        '<span class="cx-row-meta">' + esc(masteryLabel(m)) + "</span></span>" + ic("chevron_right") + "</button>";
    }
    html += "</div>";
    host.innerHTML = html;
  }

  function skillKindLabel(kind) {
    return kind === "approach" ? "Approaching the patient"
      : kind === "history" ? "Taking a history"
      : kind === "general_exam" ? "General examination"
      : kind === "exam" ? "Systemic examination"
      : kind === "investigation" ? "Investigations"
      : kind === "reasoning" ? "Clinical reasoning"
      : kind === "treatment" ? "Treatment principles"
      : kind === "presentation" ? "Presenting a case"
      : kind === "annexure" ? "Reference" : "Examination skill";
  }

  function masteryIcon(level) {
    return level === "mastered" ? "task_alt" : level === "learning" ? "hourglass_bottom"
      : level === "struggling" ? "priority_high" : "radio_button_unchecked";
  }
  function masteryLabel(m) {
    if (m.level === "new") return "Not started";
    if (m.level === "mastered") return "Mastered";
    return (m.pct || 0) + "% correct so far";
  }

  /* ── screen: THE LESSON RUNNER ───────────────────────────────────────────── */

  function renderLesson(host) {
    var b = state.built;
    var sk = C().skill(b, state.skillId);
    if (!sk || !state.turns.length) {
      host.innerHTML = header("Lesson") + emptyState("error", "Lesson unavailable", "This skill is not available yet.");
      return;
    }

    var i = Math.max(0, Math.min(state.turns.length - 1, state.turnIndex));
    var t = state.turns[i];
    var pct = Math.round(((i + 1) / state.turns.length) * 100);

    // A skill opened from the Examination Skills library has NO disease. Reading b.disease.name
    // unguarded threw here, show() swallowed it, and the screen silently never rendered - which
    // presents as "nothing opens" rather than as an error.
    var ctxName = (b.disease && b.disease.name) || skillKindLabel(sk.kind);
    var html = header(sk.title, ctxName + " \u00b7 step " + (i + 1) + " of " + state.turns.length);
    html += '<div class="cx-lesson-prog">' + progressBar(pct) + "</div>";
    html += '<div class="cx-turn cx-turn--' + esc(t.kind) + '">' + turnHtml(t, i, sk) + "</div>";
    if (redrawFigsOn() && (i === 0 || t.kind === "teach" || t.kind === "show")) {
      html += '<div class="cx-redraw-slot" data-rf-key="' + esc(state.skillId) + '"></div>';
    }
    html += lessonNav(i, t);
    html += sourceLine(sk);
    host.innerHTML = html;
    if (redrawFigsOn() && (i === 0 || t.kind === "teach" || t.kind === "show")) {
      wireRedrawSlot(host, state.skillId, "clinixSkills");
    }
    // Owner 2026-12-03: bank pictures after the paragraph of this turn they illustrate (placed by meaning, offline).
    var turn = host.querySelector(".cx-turn");
    if (turn && window.SMD_IMGLIB && SMD_IMGLIB.inline) SMD_IMGLIB.inline(turn, { screen: "cx", id: state.skillId });
  }

  function turnHtml(t, i, sk) {
    switch (t.kind) {
      case "show": return showTurn(t);
      case "teach": return teachTurn(t);
      case "tools": return toolsTurn(t);
      case "tell": return tellTurn(t);
      case "ask": return askTurn(t, i, "Before we start");
      case "check": return askTurn(t, i, "Check yourself");
      case "reveal": return revealTurn(t, i);
      case "doit": return doitTurn(t, i);
      default: return "";
    }
  }

  // The verb has to match the medium: you do not "watch" a percussion diagram or a breath sound.
  function mediaVerb(kind) {
    if (kind === "audio") return "Listen first";
    if (kind === "video" || kind === "embed" || kind === "animation" || kind === "gif") return "Watch first";
    return "Look first";
  }

  function atlasCleared(a) {
    if (flag("smd_clinix_uncleared_media")) return true;
    var md = M();
    if (!md || !a) return false;
    var src = a.src && a.src.charAt(0) !== "/" && !/^https?:/.test(a.src) ? "/" + a.src : a.src;   // repo-local path
    return md.mediaRenderable({ kind: "image", cleared: a.cleared === true, src: src, licence: a.licence, attribution: a.attribution,
      sourceUrl: a.sourceUrl, commonsVerified: a.commonsVerified === true, ownerProduced: a.ownerProduced === true }, {});
  }

  function showTurn(t) {
    var m = C().media(state.built, t.media);
    // A secondary media turn sits right after the primary one (both up front, before teaching -
    // see compileLesson), but it is still the SECOND thing shown, so it reads as "also" rather
    // than re-claiming "first".
    var verb = t.secondary ? "Also worth a look" : (m ? mediaVerb(m.kind) : "Look first");
    var head = '<div class="cx-eyebrow">' + esc(verb) + "</div>";
    if (!m) {
      return head + '<div class="cx-media cx-media--pending">' + ic("videocam_off") +
        '<div class="cx-media-cap">A demonstration for this step has not been added yet.</div></div>';
    }

    // 1. Self-authored inline SVG. Always clearable, inherits the theme, and can be interactive.
    if (m.renderable && m.inline && m.diagramId && window.SMD_CLINIX_DIAGRAMS && SMD_CLINIX_DIAGRAMS.has(m.diagramId)) {
      var atlas = (window.SMD_CLINIX_DIAGRAMS.getAtlas && window.SMD_CLINIX_DIAGRAMS.getAtlas(m.diagramId)) || null;
      // The companion photo is a hosted third-party FILE, not part of the self-authored diagram, so
      // it passes the same licence gate as any other image (clinix-model.js mediaRenderable). The
      // atlas entries name PMC / ResearchGate / StatPearls sources but carry no licence record, so
      // today they are refused and the diagram shows alone. smd_clinix_uncleared_media (authoring
      // only, never shipped on) previews them.
      if (atlas && !atlasCleared(atlas)) atlas = null;
      var svg = SMD_CLINIX_DIAGRAMS.render(m.diagramId, {
        focus: state.diaFocus, selected: state.diaZone, mode: state.diaMode, view: state.diaView
      });

      if (atlas && atlas.src) {
        var isDia = state.diaViewMode === "diagram";
        return head + '<figure class="cx-media cx-media--dual" data-dia-id="' + esc(m.diagramId) + '">' +
          '<div class="cx-dia-dual-nav">' +
            '<button type="button" class="cx-dia-dual-btn' + (!isDia ? " cx-dia-dual-btn--on" : "") + '" data-act="cx-dia-dual-view" data-id="atlas">' +
              '<span class="cx-dia-dual-icon">&#x1f4f7;</span> Clinical Photo' +
            '</button>' +
            '<button type="button" class="cx-dia-dual-btn' + (isDia ? " cx-dia-dual-btn--on" : "") + '" data-act="cx-dia-dual-view" data-id="diagram">' +
              '<span class="cx-dia-dual-icon">&#x1f4d0;</span> Interactive Diagram' +
            '</button>' +
          '</div>' +
          '<div class="cx-dia-dual-viewport">' +
            '<div class="cx-dia-dual-track" style="transform:translateX(' + (isDia ? "-50%" : "0%") + ')">' +
              '<div class="cx-dia-dual-slide cx-dia-dual-slide--atlas">' +
                '<div class="cx-dia-art-wrap">' +
                  '<img src="' + esc(atlas.src) + '" alt="' + esc(atlas.title) + '" class="cx-dia-art-img" loading="lazy" />' +
                  '<div class="cx-dia-art-badge"><span class="cx-badge-dot"></span> Clinical photo</div>' +
                '</div>' +
                '<div class="cx-dia-art-meta">' +
                  '<div class="cx-dia-art-title">' + esc(atlas.title) + '</div>' +
                  '<div class="cx-dia-art-desc">' + esc(atlas.desc) + '</div>' +
                  (atlas.attribution ? '<div class="cx-media-src">' + esc(atlas.attribution) + (atlas.licence ? " \u00b7 " + esc(atlas.licence) : "") + '</div>' : "") +
                '</div>' +
              '</div>' +
              '<div class="cx-dia-dual-slide cx-dia-dual-slide--svg">' +
                '<div class="cx-dia-svg-badge"><span class="cx-badge-dot cx-badge-dot--interactive"></span> Interactive SVG</div>' +
                '<div class="cx-dia-svg-content">' + svg + '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="cx-dia-dual-footer">' +
            '<div class="cx-dia-dual-dots">' +
              '<button type="button" class="cx-dia-dual-dot' + (!isDia ? " cx-dia-dual-dot--on" : "") + '" data-act="cx-dia-dual-view" data-id="atlas" aria-label="Clinical photo"></button>' +
              '<button type="button" class="cx-dia-dual-dot' + (isDia ? " cx-dia-dual-dot--on" : "") + '" data-act="cx-dia-dual-view" data-id="diagram" aria-label="Interactive diagram"></button>' +
            '</div>' +
            '<div class="cx-dia-dual-hint">Swipe or tap tabs to compare photo &amp; diagram</div>' +
          '</div>' +
          '<figcaption class="cx-media-cap">' + esc(m.caption) +
            '<span class="cx-media-src">' + esc(m.attribution) + " \u00b7 " + esc(m.licence) + "</span></figcaption></figure>";
      }

      // An isometric figure (iso: true) is empty when its runtime is switched off: keep the caption alone.
      if (!svg) return head + '<figure class="cx-media cx-media--dia"><figcaption class="cx-media-cap">' + esc(m.caption) + "</figcaption></figure>";
      return head + '<figure class="cx-media cx-media--dia">' + svg +
        '<figcaption class="cx-media-cap">' + esc(m.caption) +
        '<span class="cx-media-src">' + esc(m.attribution) + " \u00b7 " + esc(m.licence) + "</span></figcaption></figure>";
    }

    // 2. Synthesized audio. Generated at play time, so there is no recording and no rights holder,
    //    but the student must be told it is a model rather than a patient.
    if (m.renderable && m.synth && m.audioKind) {
      var playing = state.audioKind === m.audioKind;
      var hint = "";
      try { if (window.SMD_CLINIX_AUDIO) hint = SMD_CLINIX_AUDIO.hintOf(m.audioKind); } catch (e) {}
      return head + '<figure class="cx-media cx-media--snd">' +
        '<button type="button" class="cx-snd' + (playing ? " cx-snd--on" : "") + '" data-act="cx-audio" data-id="' + esc(m.audioKind) + '">' +
          '<span class="cx-snd-ic">' + ic(playing ? "stop_circle" : "play_circle") + "</span>" +
          '<span class="cx-snd-txt"><span class="cx-snd-t">' + esc(m.caption.replace(" (synthesized)", "")) + "</span>" +
          '<span class="cx-snd-s">' + esc(playing ? "playing three breaths" : "tap to listen") + "</span></span>" +
          '<span class="cx-snd-wave' + (playing ? " cx-snd-wave--on" : "") + '"><i></i><i></i><i></i><i></i><i></i></span>' +
        "</button>" +
        (hint ? '<div class="cx-snd-hint">' + esc(hint) + "</div>" : "") +
        '<figcaption class="cx-media-cap"><span class="cx-media-src">Synthesized teaching model, not a patient recording. ' +
        'Learn what to listen FOR, then listen to real patients.</span></figcaption></figure>';
    }

    // 3. Video, played INLINE by the rights holder's own player.
    //    YouTube refuses to initialise when the embedding origin is not http(s), and this app is
    //    capacitor://localhost - verified on device, three URL variants all loaded the iframe and
    //    none ever reported onReady ("Error 153"). Switching the app scheme to https would fix the
    //    origin but the origin IS the storage key, so it would orphan every user's localStorage.
    //    Instead we iframe our own https shim, which gives YouTube an origin it accepts.
    //    If the shim does not report in (offline, or not yet deployed), ytFailed flips and we fall
    //    back to a card that hands off to the YouTube app.
    if (m.embeddable && m.videoId) {
      var vid = m.videoId;
      var credit = '<figcaption class="cx-media-cap">' + esc(m.caption) +
        '<span class="cx-media-src">' + esc(m.title) + " \u00b7 " + esc(m.attribution) +
        ' \u00b7 <a href="' + esc(m.sourceUrl) + '" target="_blank" rel="noopener">on YouTube</a></span></figcaption>';

      if (!state.ytFailed[vid]) {
        watchYt(vid);
        return head + '<figure class="cx-media cx-media--embed">' +
          '<div class="cx-embed-frame"><iframe src="' + YT_SHIM + "?v=" + esc(vid) + '" ' +
            'title="' + esc(m.title || m.caption) + '" frameborder="0" allowfullscreen ' +
            'allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"></iframe></div>' +
          credit + "</figure>";
      }
      // Fallback: YouTube's own thumbnail, handing off to the official app or browser.
      return head + '<figure class="cx-media cx-media--embed">' +
        '<button type="button" class="cx-ytcard" data-act="cx-watch" data-id="' + esc(vid) + '" aria-label="Play ' + esc(m.title || m.caption) + ' on YouTube">' +
          '<img class="cx-ytthumb" alt="" loading="lazy" src="https://i.ytimg.com/vi/' + esc(vid) + '/hqdefault.jpg" ' +
            'onerror="this.style.display=\'none\';this.parentNode.classList.add(\'cx-ytcard--nothumb\')">' +
          '<span class="cx-ytplay">' + ic("play_arrow") + "</span>" +
          '<span class="cx-ytbadge">Watch on YouTube</span>' +
        "</button>" + credit + "</figure>";
    }

    // 4. A hosted file (openly licensed or owner-produced).
    if (m.renderable && m.src) {
      var inner = m.kind === "audio"
        ? '<audio controls src="' + esc(m.src) + '"></audio>'
        : m.kind === "video"
          ? '<video controls playsinline src="' + esc(m.src) + '"></video>'
          : '<img alt="' + esc(m.caption) + '" src="' + esc(m.src) + '">';
      return head + '<figure class="cx-media">' + inner +
        '<figcaption class="cx-media-cap">' + esc(m.caption) +
        '<span class="cx-media-src">' + esc(m.attribution) + " \u00b7 " + esc(m.licence) + "</span></figcaption></figure>";
    }

    // 5. Not cleared. Honest text beats a broken image or a blank space.
    return head + '<div class="cx-media cx-media--pending">' + ic("image_not_supported") +
      '<div class="cx-media-cap"><b>' + esc(m.caption) + "</b>" +
      '<span class="cx-media-pending">' + esc(m.pendingNote) + "</span></div></div>";
  }

  /* Calculator deep-links. CliniX owns no calculators; where an annexure needs arithmetic it opens
   * the app's own Calculators module. A calculator this build does not have is simply not rendered,
   * the same fail-soft behaviour calc-links.js relies on - but silence is how three dead ids shipped
   * in SURGX, so test/clinix-annexure.test.mjs resolves every id against the real catalog. */
  function toolsTurn(t) {
    var ids = t.calcs || [], out = [], i, c;
    for (i = 0; i < ids.length; i++) {
      try { c = (window.MEDCALC && MEDCALC.get) ? MEDCALC.get(ids[i]) : null; } catch (e) { c = null; }
      if (!c) continue;
      out.push('<button class="cx-btn cx-calc" data-act="cx-calc" data-id="' + esc(ids[i]) + '">' +
        ic("calculate") + " " + esc(c.title || ids[i]) + "</button>");
    }
    if (!out.length) return "";
    return '<div class="cx-eyebrow">' + ic("calculate") + " " + esc(t.heading || "Work it out") + "</div>" +
      '<div class="cx-btnrow">' + out.join("") + "</div>" +
      '<div class="cx-teach-note">' + ic("lightbulb") +
      "<span>Opens the StewardMD Calculators module. CliniX keeps no calculators of its own.</span></div>";
  }

  /* The teaching turn. One idea per screen, short paragraphs, and a quiet "2 of 5" so the student
   * can see how much learning is left before they are asked to do anything. */
  /* Key terms, numbers and must/never phrases in the teaching text are black bold (owner 2026-11-11, smd-hy.js).
   * Without the helper the text is escaped exactly as before. */
  function hy(t) { return window.SMD_HY ? window.SMD_HY.html(t) : esc(t); }

  function teachTurn(t) {
    var b = t.block || {};
    var html = '<div class="cx-eyebrow cx-eyebrow--learn">' + ic("school") + " Learning" +
      (t.total > 1 ? ' <span class="cx-eyebrow-n">' + (t.index + 1) + " of " + t.total + "</span>" : "") + "</div>";
    html += '<h3 class="cx-teach-h">' + esc(b.heading) + "</h3>";

    if (b.body) {
      // Author paragraphs are split on blank lines so long prose never arrives as one wall.
      var paras = String(b.body).split(/\n\s*\n/);
      for (var p = 0; p < paras.length; p++) {
        if (paras[p].trim()) html += '<p class="cx-body">' + hy(paras[p].trim()) + "</p>";
      }
    }
    if (b.points && b.points.length) {
      html += '<ul class="cx-teach-list">';
      for (var i = 0; i < b.points.length; i++) {
        var pt = b.points[i];
        if (typeof pt === "string") html += "<li>" + hy(pt) + "</li>";
        else html += "<li><b>" + esc(pt.t || "") + "</b> " + hy(pt.d || "") + "</li>";
      }
      html += "</ul>";
    }
    if (b.table && b.table.cols && b.table.rows) {
      html += '<div class="cx-tablewrap"><table class="cx-table"><thead><tr>';
      for (var c = 0; c < b.table.cols.length; c++) html += "<th>" + esc(b.table.cols[c]) + "</th>";
      html += "</tr></thead><tbody>";
      for (var r = 0; r < b.table.rows.length; r++) {
        html += "<tr>";
        for (var k = 0; k < b.table.rows[r].length; k++) html += "<td>" + esc(b.table.rows[r][k]) + "</td>";
        html += "</tr>";
      }
      html += "</tbody></table></div>";
    }
    if (b.analogy) {
      html += '<div class="cx-teach-analogy">' +
        '<div class="cx-teach-analogy-h">' + ic("lightbulb") + " Physical Intuition & Everyday Analogy</div>" +
        '<p class="cx-teach-analogy-p">' + hy(b.analogy) + "</p></div>";
    }
    if (b.technique && b.technique.length) {
      html += '<div class="cx-teach-technique">' +
        '<div class="cx-teach-technique-h">' + ic("pan_tool") + " Step-by-Step Bedside Technique</div>" +
        '<ol class="cx-teach-technique-steps">';
      for (var ti = 0; ti < b.technique.length; ti++) {
        html += "<li>" + hy(b.technique[ti]) + "</li>";
      }
      html += "</ol></div>";
    }
    if (b.sensory && (b.sensory.normal || b.sensory.abnormal)) {
      html += '<div class="cx-teach-sensory">' +
        (b.sensory.normal ? '<div class="cx-sensory-box cx-sensory-norm"><div class="cx-sensory-h">' + ic("check_circle") + ' What Normal Feels & Sounds Like</div><p class="cx-sensory-b">' + hy(b.sensory.normal) + '</p></div>' : "") +
        (b.sensory.abnormal ? '<div class="cx-sensory-box cx-sensory-abnorm"><div class="cx-sensory-h">' + ic("warning") + ' What Pathology Feels & Sounds Like</div><p class="cx-sensory-b">' + hy(b.sensory.abnormal) + '</p></div>' : "") +
        '</div>';
    }
    if (b.traps && b.traps.length) {
      html += '<div class="cx-teach-traps">' +
        '<div class="cx-teach-traps-h">' + ic("error") + " Common Rookie Traps & OSCE Pitfalls</div>" +
        '<ul class="cx-teach-traps-list">';
      for (var tri = 0; tri < b.traps.length; tri++) {
        html += "<li>" + hy(b.traps[tri]) + "</li>";
      }
      html += "</ul></div>";
    }
    if (b.wideTable) html += wideTableHtml(b.wideTable);
    if (b.note) html += '<div class="cx-teach-note">' + ic("lightbulb") + "<span>" + hy(b.note) + "</span></div>";
    return html;
  }

  /* The full comparison table the source actually prints, which is too wide for a portrait phone.
   * Rather than crush it into six-point text, show a rotate prompt and render the real table full
   * width for landscape (CSS shows/hides by orientation), while a "view anyway" fallback keeps it
   * reachable, horizontally scrollable, for anyone who cannot or will not rotate. */
  function wideTableHtml(wt) {
    var id = "wt" + Math.random().toString(36).slice(2, 8);
    var html = '<div class="cx-widewrap" id="' + id + '">' +
      '<button type="button" class="cx-rotate-hint" data-act="cx-wide-toggle" data-id="' + id + '">' +
        ic("screen_rotation") + '<span><b>Full comparison table</b><br>Rotate your phone for the easiest view, or tap to see it here</span>' +
      "</button>" +
      '<div class="cx-tablewrap cx-tablewrap--wide"><table class="cx-table"><thead><tr>';
    for (var c = 0; c < wt.cols.length; c++) html += "<th>" + esc(wt.cols[c]) + "</th>";
    html += "</tr></thead><tbody>";
    for (var r = 0; r < wt.rows.length; r++) {
      html += "<tr>";
      for (var k = 0; k < wt.rows[r].length; k++) html += "<td>" + esc(wt.rows[r][k]) + "</td>";
      html += "</tr>";
    }
    html += "</tbody></table></div></div>";
    return html;
  }

  function tellTurn(t) {
    var html = '<div class="cx-eyebrow">' + esc(t.heading || "") + "</div>";
    if (t.emphasis) html = '<div class="cx-eyebrow cx-eyebrow--em">' + esc(t.heading || "") + "</div>";
    if (t.body) html += '<p class="cx-body' + (t.emphasis ? " cx-body--em" : "") + '">' + esc(t.body) + "</p>";
    if (t.steps && t.steps.length) {
      html += '<ol class="cx-steps">';
      for (var i = 0; i < t.steps.length; i++) {
        var s = t.steps[i];
        html += "<li>" + esc(typeof s === "string" ? s : (s.text || "")) + "</li>";
      }
      html += "</ol>";
    }
    return html;
  }

  /* Ask before tell. The student commits to an answer, and only then sees whether they were right
   * and why. Nothing about the answer is on screen until they have submitted. */
  function askTurn(t, i, eyebrow) {
    var a = state.answered[i];
    var p = t.probe || {};
    var html = '<div class="cx-eyebrow">' + esc(eyebrow) + "</div>" +
      '<p class="cx-q">' + esc(p.q || "") + "</p>";

    if (p.options && p.options.length) {
      html += '<div class="cx-opts">';
      for (var o = 0; o < p.options.length; o++) {
        var cls = "cx-opt";
        if (a) {
          if (o === p.correctIndex) cls += " cx-opt--right";
          else if (o === a.given) cls += " cx-opt--wrong";
        }
        html += '<button type="button" class="' + cls + '" data-act="cx-answer" data-i="' + o + '"' + (a ? " disabled" : "") + ">" +
          esc(p.options[o]) + "</button>";
      }
      html += "</div>";
      if (!a) html += '<button type="button" class="cx-showans" data-act="cx-answer-show">' + ic("visibility") + "Show me the answer</button>";
    } else {
      html += '<div class="cx-free">' +
        '<textarea class="cx-input" id="cxAnswer" rows="3" placeholder="Answer in your own words"' + (a ? " disabled" : "") + ">" +
        (a ? esc(a.given) : "") + "</textarea>" +
        (a ? "" : '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-answer-text">Check my answer</button>') +
        (a ? "" : '<button type="button" class="cx-showans" data-act="cx-answer-show">' + ic("visibility") + "Show me the answer</button>") +
        "</div>";
    }

    if (a) {
      var good = a.correct === true;
      var unk = a.correct === null;
      html += '<div class="cx-fb ' + (good ? "cx-fb--ok" : unk ? "cx-fb--neutral" : "cx-fb--no") + '">' +
        '<div class="cx-fb-h">' + ic(good ? "check_circle" : unk ? "info" : "cancel") + " " +
        esc(good ? "Correct" : a.revealed ? "The answer" : unk ? "Here is the model answer" : "Not quite") + "</div>" +
        '<p class="cx-fb-a">' + esc(p.a || "") + "</p>";
      if (a.missed && a.missed.length) {
        html += '<div class="cx-fb-missed">You did not mention: ' + esc(a.missed.join(", ")) + "</div>";
      }
      if (a.revealed) {
        html += '<div class="cx-fb-missed">Shown without an attempt, so it does not count towards this skill. ' +
          "Come back to it later and it will.</div>";
      }
      html += "</div>";
    }
    return html;
  }

  /* Tap to reveal. The delay is the point: a finding you had to ask for is remembered better than
   * one that was already on the screen. */
  function revealTurn(t, i) {
    var open = !!state.revealed[i];
    var html = '<div class="cx-eyebrow">' + esc(t.heading || "") + "</div>";
    html += '<div class="cx-reveals">';
    for (var k = 0; k < (t.items || []).length; k++) {
      var it = t.items[k];
      html += '<button type="button" class="cx-reveal' + (open ? " cx-reveal--open" : "") + '" data-act="cx-reveal" data-i="' + i + '">' +
        '<span class="cx-reveal-l">' + esc(it.label) + "</span>" +
        (open ? '<span class="cx-reveal-b">' + esc(it.body) + "</span>"
              : '<span class="cx-reveal-hint">' + ic("touch_app") + "Tap to reveal</span>") +
        "</button>";
    }
    html += "</div>";
    return html;
  }

  // One tickable step, shared by the lesson self-check and the OSCE station.
  function checkRow(act, id, text, on, critical) {
    return '<button type="button" class="cx-check' + (on ? " cx-check--on" : "") + '" role="checkbox" aria-checked="' + (on ? "true" : "false") + '" data-act="' + act + '" data-id="' + esc(id) + '">' +
      '<span class="cx-check-box" aria-hidden="true">' + (on ? ic("check") : "") + "</span>" +
      '<span class="cx-check-t">' + esc(text) + "</span>" +
      (critical ? '<span class="cx-crit">Critical</span>' : "") + "</button>";
  }

  function doitTurn(t, i) {
    var html = '<div class="cx-eyebrow">' + esc(t.heading || "Now you do it") + "</div>" +
      '<p class="cx-body">' + esc(t.body || "") + "</p>";
    if (t.rubric && t.rubric.length) {
      html += '<div class="cx-checklist"><div class="cx-checklist-h">Mark yourself</div>';
      for (var k = 0; k < t.rubric.length; k++) {
        var r = t.rubric[k];
        var on = !!state.stationChecked["doit:" + r.id];
        html += checkRow("cx-selfcheck", r.id, r.text, on, r.critical);
      }
      html += "</div>";
    }
    return html;
  }

  function lessonNav(i, t) {
    var last = i >= state.turns.length - 1;
    var needsAnswer = (t.kind === "ask" || t.kind === "check") && !state.answered[i];
    var html = '<div class="cx-nav">';
    if (i > 0) html += '<button type="button" class="cx-btn cx-btn--ghost cx-prevturn" data-act="cx-turn-prev">Back</button>';
    if (needsAnswer) {
      html += '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-turn-next">Skip</button>';
    } else {
      html += '<button type="button" class="cx-btn cx-btn--primary" data-act="' + (last ? "cx-lesson-done" : "cx-turn-next") + '">' +
        (last ? "Finish" : "Continue") + "</button>";
    }
    html += "</div>";
    if (flag("smd_clinix_tutor")) {
      html += '<button type="button" class="cx-ask-maik" data-act="cx-ask">' + (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.html("mark", { size: 20 }) : ic("neurology")) + (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.label("Ask MaiK about this step") : "Ask MaiK about this step") + "</button>";
    }
    return html;
  }

  function sourceLine(sk) {
    var src = sk.sources || [];
    if (!src.length) return "";
    var parts = [];
    for (var i = 0; i < src.length; i++) parts.push(src[i].source + (src[i].locator ? " (" + src[i].locator + ")" : ""));
    // Owner, 2026-09-28: no draft/pending-review line on lessons. Sources only; the "Clinician
    // reviewed" badge still appears on content whose review.status is approved/published.
    var rs = M() ? M().reviewStatus(sk) : "draft";
    var reviewed = rs === "approved" || rs === "published";
    return '<div class="cx-src">' + (reviewed ? '<span class="cx-src-badge">Clinician reviewed</span> ' : "") +
      "Reference: " + esc(parts.join("; ")) + "</div>";
  }

  /* ── screen: OSCE station ────────────────────────────────────────────────── */

  function fmtClock(sec) { sec = Math.max(0, sec | 0); var m = Math.floor(sec / 60), x = sec % 60; return m + ":" + (x < 10 ? "0" : "") + x; }
  function stationLeft() { return Math.max(0, Math.ceil((state.stationEndsAt - Date.now()) / 1000)); }

  // Consecutive items of one skill form a group, in authored order (compileStation pushes them
  // skill by skill), so a 34-step checklist reads as six phases of an examination, not one wall.
  function stationGroups(items) {
    var out = [], cur = null;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!cur || cur.skillId !== it.skillId) {
        cur = { skillId: it.skillId, title: it.skillTitle || prettySkill(it.skillId || "Steps"), items: [] };
        out.push(cur);
      }
      cur.items.push(it);
    }
    return out;
  }

  function renderStationIntro(st) {
    var groups = stationGroups(st.items);
    var pass = typeof st.passMark === "number" ? st.passMark : 50;
    var isExam = (state.stationMode || "exam") === "exam";

    var html = '<div class="cx-stick">' + header(st.title, "OSCE station") + '</div>';
    html += '<div class="cx-station cx-station-intro">';

    html += '<div class="cx-exam-mode-wrap" role="tablist" aria-label="Station mode">' +
      '<button type="button" class="cx-exam-mode-tab' + (isExam ? " cx-exam-mode-tab--on" : "") + '" role="tab" aria-selected="' + (isExam ? "true" : "false") + '" data-act="cx-station-mode" data-mode="exam">' + ic("quiz") + '<span>Exam mode</span></button>' +
      '<button type="button" class="cx-exam-mode-tab' + (!isExam ? " cx-exam-mode-tab--on" : "") + '" role="tab" aria-selected="' + (!isExam ? "true" : "false") + '" data-act="cx-station-mode" data-mode="checklist">' + ic("checklist") + '<span>Practice checklist</span></button>' +
      '</div>';

    html += '<div class="cx-task"><div class="cx-task-h">Your task</div>' + esc(st.task) + '</div>';

    html += '<div class="cx-intro-stats">' +
      '<div class="cx-intro-stat">' + ic("timer") + '<div class="cx-intro-stat-val">' + Math.round(st.seconds / 60) + ' min</div><div class="cx-intro-stat-lbl">Time allowed</div></div>' +
      '<div class="cx-intro-stat">' + ic("layers") + '<div class="cx-intro-stat-val">' + groups.length + '</div><div class="cx-intro-stat-lbl">Phases</div></div>' +
      '<div class="cx-intro-stat">' + ic("format_list_bulleted") + '<div class="cx-intro-stat-val">' + st.items.length + '</div><div class="cx-intro-stat-lbl">Steps</div></div>' +
      '<div class="cx-intro-stat">' + ic("verified") + '<div class="cx-intro-stat-val">' + pass + '%</div><div class="cx-intro-stat-lbl">Pass mark</div></div>' +
      '</div>';

    html += '<div class="cx-intro-rules">' +
      '<div class="cx-intro-rules-h">How marking works</div>' +
      (isExam
        ? '<p class="cx-intro-rules-p">Choose the next correct action at each step from five options.</p>' +
          '<p class="cx-intro-rules-p">Missed critical safety steps or unsafe actions fail the station.</p>'
        : '<p class="cx-intro-rules-p">Self-mark each step as you perform it at the bedside.</p>' +
          '<p class="cx-intro-rules-p">Missed critical safety steps fail the station on their own.</p>') +
      '</div>';

    var stId = st.id || (state.stationDef && state.stationDef.id) || "";
    if (redrawFigsOn() && stId) {
      html += '<div class="cx-redraw-slot" data-rf-key="' + esc(stId) + '" style="padding:0"></div>';
    }

    html += '<div class="cx-nav">' +
      '<button type="button" class="cx-btn cx-btn--primary cx-btn--lg cx-btn--full" data-act="cx-station-start">' +
        (isExam ? "Start exam" : "Start checklist") +
      '</button>' +
      '</div>';

    html += '</div>';
    return html;
  }

  function renderStationChecklist(host, st) {
    var left = stationLeft(), total = st.items.length, done = 0, i;
    for (i = 0; i < total; i++) if (state.stationChecked[st.items[i].id]) done++;
    var pct = total ? Math.round((done / total) * 100) : 0;

    var html = '<div class="cx-stick">' + header(st.title, "OSCE station") +
      '<div class="cx-stbar">' +
        '<div class="cx-timer' + (left <= 30 ? " cx-timer--low" : "") + '" role="timer" aria-label="Time left">' + ic("timer") +
          '<span class="cx-timer-t">' + fmtClock(left) + "</span></div>" +
        '<div class="cx-stbar-prog"><span class="cx-stbar-n"><b>' + done + "</b> of " + total + " steps</span>" +
          '<span class="cx-stbar-track" aria-hidden="true"><span class="cx-stbar-fill" style="width:' + pct + '%"></span></span></div>' +
      "</div></div>";
    html += '<div class="cx-station">';
    html += '<div class="cx-task"><div class="cx-task-h">Your task</div>' + esc(st.task) + "</div>";
    html += '<div class="cx-sr" aria-live="polite" id="cxStationLive"></div>';
    html += '<div class="cx-checklist"><div class="cx-checklist-h">Tick each step as you do it</div>';
    var groups = stationGroups(st.items);
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g], gd = 0;
      for (i = 0; i < grp.items.length; i++) if (state.stationChecked[grp.items[i].id]) gd++;
      html += '<div class="cx-cgroup' + (gd === grp.items.length ? " cx-cgroup--done" : "") + '">' +
        '<div class="cx-cgroup-h"><span>' + esc(grp.title) + '</span><span class="cx-cgroup-n">' + gd + "/" + grp.items.length + "</span></div>" +
        '<div class="cx-cgroup-rows">';
      for (i = 0; i < grp.items.length; i++) {
        var it = grp.items[i], on = !!state.stationChecked[it.id];
        html += checkRow("cx-station-check", it.id, it.text, on, it.critical);
      }
      html += "</div></div>";
    }
    html += "</div>";
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-station-finish">Finish station</button></div>';
    html += "</div>";
    host.innerHTML = html;
  }

  function renderStationExam(host, st) {
    var sess = state.examSession;
    if (!sess) {
      if (typeof window !== "undefined" && window.SMD_CLINIX_OSCE_EXAM) {
        state.examSession = window.SMD_CLINIX_OSCE_EXAM.createSession(st, {
          pool: (state.built && state.built.skills) || (state.skillsAll && state.skillsAll.skills),
          attempt: state.stationAttempt || 1
        });
        sess = state.examSession;
      }
    }
    if (!sess) {
      host.innerHTML = header("Station") + emptyState("error", "Exam engine unavailable", "Please retry.");
      return;
    }

    if (sess.getStateKind() === "done") {
      finishStation();
      return;
    }

    var left = stationLeft();
    var phases = sess.phases;
    var curPhase = sess.getCurrentPhase();
    var curStep = sess.getCurrentStep();
    var pIdx = sess.getPhaseIndex();
    var completedCount = Object.keys(sess.getCompletedIds()).length;
    var totalSteps = st.items.length;
    var totalPct = totalSteps ? Math.round((completedCount / totalSteps) * 100) : 0;

    var html = '<div class="cx-stick">' + header(st.title, "OSCE exam") +
      '<div class="cx-stbar">' +
        '<div class="cx-timer' + (left <= 30 ? " cx-timer--low" : "") + '" role="timer" aria-label="Time left">' + ic("timer") +
          '<span class="cx-timer-t">' + fmtClock(left) + '</span></div>' +
        '<div class="cx-stbar-prog">' +
          '<span class="cx-stbar-n">Phase ' + (pIdx + 1) + ' of ' + phases.length + ' &middot; Step ' + (sess.getStepIndex() + 1) + ' of ' + (curPhase ? curPhase.items.length : 1) + '</span>' +
          '<span class="cx-stbar-track" aria-hidden="true"><span class="cx-stbar-fill" style="width:' + totalPct + '%"></span></span>' +
        '</div>' +
      '</div></div>';

    html += '<div class="cx-station cx-exam-station">';
    html += '<div class="cx-sr" aria-live="polite" id="cxStationLive"></div>';

    if (curPhase) {
      html += '<div class="cx-exam-phase-card">';
      html += '<div class="cx-exam-phase-badge">Phase ' + (pIdx + 1) + ' &middot; ' + esc(curPhase.title) + '</div>';

      var seq = (sess.getPhaseSequences()[curPhase.skillId]) || [];
      // While the phase is being arranged its locked sequence would show the answer, so only the tally shows.
      var arranging = sess.getStateKind() === "arrange";
      var seqOk = 0;
      for (var sq = 0; sq < seq.length; sq++) if (seq[sq].isCorrect) seqOk++;
      html += '<div class="cx-exam-seq"><div class="cx-exam-seq-h">Your sequence</div>';
      if (arranging) {
        html += '<div class="cx-exam-seq-empty">' + seqOk + " of " + seq.length + " steps picked right. Now put them in order from memory.</div>";
      } else if (!seq.length) {
        html += '<div class="cx-exam-seq-empty">Steps you choose will lock into sequence here.</div>';
      } else {
        html += '<ol class="cx-exam-seq-list">';
        for (var si = 0; si < seq.length; si++) {
          var sItem = seq[si];
          html += '<li class="cx-exam-seq-item' + (sItem.isCorrect ? " cx-exam-seq-item--ok" : " cx-exam-seq-item--miss") + '">' +
            '<span class="cx-exam-seq-ic">' + ic(sItem.isCorrect ? "check" : "close") + '</span>' +
            '<span class="cx-exam-seq-t">' + esc(sItem.text) + '</span>' +
            (!sItem.isCorrect ? '<span class="cx-crit">Missed</span>' : '') +
            '</li>';
        }
        html += '</ol>';
      }
      html += '</div></div>';
    }

    var stateKind = sess.getStateKind();

    if (stateKind === "step" || stateKind === "step_feedback") {
      var isFeedback = stateKind === "step_feedback";
      var lastPick = sess.getLastPickResult();
      var opts = sess.getCurrentOptions();

      html += '<div class="cx-exam-q-card">';
      html += '<div class="cx-exam-prompt">What do you do next?</div>';
      html += '<div class="cx-exam-opts" role="group" aria-label="Next action options">';

      var letters = ["A", "B", "C", "D", "E"];
      for (var oi = 0; oi < opts.length; oi++) {
        var opt = opts[oi];
        var isPicked = isFeedback && lastPick && lastPick.option && lastPick.option.text === opt.text;
        var isCorrectOpt = opt.isCorrect === true;
        var optCls = "cx-exam-opt";
        if (isFeedback) {
          if (isPicked) {
            optCls += isCorrectOpt ? " cx-exam-opt--correct" : " cx-exam-opt--wrong";
          } else if (isCorrectOpt) {
            optCls += " cx-exam-opt--reveal";
          } else {
            optCls += " cx-exam-opt--dim";
          }
        }
        html += '<button type="button" class="' + optCls + '" ' +
          'data-act="' + (isFeedback ? "" : "cx-exam-pick") + '" ' +
          'data-idx="' + oi + '" ' +
          'data-id="' + esc(opt.id) + '" ' +
          'data-correct="' + (isCorrectOpt ? "true" : "false") + '" ' +
          (isFeedback ? 'disabled' : '') + '>' +
          '<span class="cx-exam-opt-letter" aria-hidden="true">' + letters[oi] + '</span>' +
          '<span class="cx-exam-opt-txt">' + esc(opt.text) + '</span>' +
          (isFeedback && isCorrectOpt ? '<span class="cx-exam-opt-badge">' + ic("check") + 'Correct</span>' : '') +
          (isFeedback && isPicked && !isCorrectOpt ? '<span class="cx-exam-opt-badge cx-exam-opt-badge--wrong">' + ic("close") + 'Your pick</span>' : '') +
          '</button>';
      }
      html += '</div>';

      if (isFeedback && lastPick) {
        if (!lastPick.isCorrect) {
          html += '<div class="cx-exam-feedback' + (lastPick.unsafe ? " cx-exam-feedback--unsafe" : "") + '">' +
            ic(lastPick.unsafe ? "gpp_bad" : "info") +
            '<div><b>' + (lastPick.unsafe ? 'Unsafe action chosen' : 'Mark lost') + '</b>' +
            '<span>' + esc(lastPick.why || 'Incorrect step for this point in the examination.') + '</span></div>' +
            '</div>';
        }
        html += '<div class="cx-nav">' +
          '<button type="button" class="cx-btn cx-btn--primary cx-btn--full" data-act="cx-exam-next">Continue</button>' +
          '</div>';
      }

      html += '</div>';
    } else if (stateKind === "arrange") {
      var aPool = sess.getArrangePool();
      var placed = sess.getArrangePlaced();
      var isAllPlaced = aPool.length === 0;

      html += '<div class="cx-arrange-card">';
      html += '<div class="cx-arrange-h">' + ic("low_priority") + '<span>Arrange this phase in order</span></div>';
      html += '<p class="cx-arrange-desc">Tap steps below into the correct sequence. Tap a placed step to remove it.</p>';

      html += '<div class="cx-arrange-section"><div class="cx-arrange-subh">Your sequence (' + placed.length + ' of ' + (placed.length + aPool.length) + ')</div>';
      if (!placed.length) {
        html += '<div class="cx-arrange-empty">Tap steps below in order to place them here.</div>';
      } else {
        html += '<div class="cx-arrange-placed-list">';
        for (var pi2 = 0; pi2 < placed.length; pi2++) {
          var pStep = placed[pi2];
          html += '<button type="button" class="cx-arrange-item cx-arrange-item--placed" data-act="cx-arrange-remove" data-id="' + esc(pStep.id) + '">' +
            '<span class="cx-arrange-n">' + (pi2 + 1) + '</span>' +
            '<span class="cx-arrange-t">' + esc(pStep.text) + '</span>' +
            '<span class="cx-arrange-act">' + ic("close") + '</span>' +
            '</button>';
        }
        html += '</div>';
      }
      html += '</div>';

      if (aPool.length) {
        html += '<div class="cx-arrange-section"><div class="cx-arrange-subh">Available steps</div>';
        html += '<div class="cx-arrange-pool-list">';
        for (var pli = 0; pli < aPool.length; pli++) {
          var aStep = aPool[pli];
          html += '<button type="button" class="cx-arrange-item cx-arrange-item--pool" data-act="cx-arrange-place" data-id="' + esc(aStep.id) + '">' +
            '<span class="cx-arrange-act">' + ic("add") + '</span>' +
            '<span class="cx-arrange-t">' + esc(aStep.text) + '</span>' +
            '</button>';
        }
        html += '</div></div>';
      }

      html += '<div class="cx-nav">' +
        '<button type="button" class="cx-btn cx-btn--primary cx-btn--full" data-act="cx-arrange-confirm"' + (isAllPlaced ? '' : ' disabled') + '>Confirm order</button>' +
        '</div>';
      html += '</div>';
    } else if (stateKind === "arrange_result") {
      var arrRes = sess.getArrangeResult();
      html += '<div class="cx-arrange-card cx-arrange-card--result">';
      html += '<div class="cx-arrange-h">' + ic("verified") + '<span>' + esc(arrRes ? arrRes.label : "Order scored") + '</span></div>';
      html += '<p class="cx-arrange-desc">' + (arrRes && arrRes.passed
        ? 'Perfect sequence. All steps arranged in the correct clinical order.'
        : 'Longest correct subsequence scored. Review the authored sequence on the result screen.') + '</p>';
      html += '<div class="cx-nav">' +
        '<button type="button" class="cx-btn cx-btn--primary cx-btn--full" data-act="cx-arrange-next">' +
          (pIdx < phases.length - 1 ? 'Continue to next phase' : 'Finish exam') +
        '</button>' +
        '</div>';
      html += '</div>';
    }

    html += '</div>';
    host.innerHTML = html;
  }

  function renderStation(host) {
    var st = state.station;
    if (!st) { host.innerHTML = header("Station") + emptyState("error", "Station unavailable", "Go back and try again."); return; }

    if (state.stationResult) return renderStationResult(host, st);

    if (!state.stationStarted) {
      host.innerHTML = renderStationIntro(st);
      var stId = st.id || (state.stationDef && state.stationDef.id) || "";
      if (stId) wireRedrawSlot(host, stId, "clinixStations");
      return;
    }

    if (state.stationMode === "exam") {
      renderStationExam(host, st);
      return;
    }

    renderStationChecklist(host, st);
  }

  function renderStationResult(host, st) {
    var r = state.stationResult, pass = typeof st.passMark === "number" ? st.passMark : 50;
    var isExam = state.stationMode === "exam";
    var verdict = r.passed ? "Pass" : r.failedOnCritical ? "Fail on a critical step" : "Below the pass mark";
    var used = state.stationUsed || 0;
    var html = header(st.title, "Result") + '<div class="cx-station">';

    html += '<div class="cx-result ' + (r.passed ? "cx-result--pass" : "cx-result--fail") + '">' +
      '<div class="cx-result-v">' + ic(r.passed ? "check_circle" : "cancel") + "<span>" + verdict + "</span></div>" +
      '<div class="cx-result-row"><span class="cx-score-pct">' + r.pct + "%</span>" +
        '<span class="cx-result-meta">' + r.score + " of " + r.maxScore + " marks<br>Pass mark " + pass + "%</span></div>" +
      '<div class="cx-result-bar" aria-hidden="true"><span class="cx-result-fill" style="width:' + Math.max(0, Math.min(100, r.pct)) + '%"></span>' +
        '<span class="cx-result-mark" style="left:' + pass + '%"></span></div>' +
      '<div class="cx-result-time">' + ic("timer") + (state.stationTimeUp ? "Time ran out after " + fmtClock(st.seconds) : "Finished in " + fmtClock(used) + " of " + fmtClock(st.seconds)) + "</div>" +
      "</div>";

    if (r.failedOnCritical) {
      var isUnsafe = !!r.unsafeChosen;
      html += '<div class="cx-notice cx-notice--crit">' + ic("gpp_bad") +
        "<div><b>" + (isUnsafe ? "Unsafe action chosen" : "Critical steps missed") + "</b>" +
        "<span>You would fail this station regardless of your total, because " + (isUnsafe ? "an unsafe action was selected." : "these are safety steps.") + "</span>" +
        '<ul class="cx-critlist">';
      if (isUnsafe && r.unsafeActions) {
        for (var u = 0; u < r.unsafeActions.length; u++) {
          var ua = r.unsafeActions[u];
          html += "<li>" + esc((ua.pickedText || "Unsafe step") + (ua.why ? " (" + ua.why + ")" : "")) + "</li>";
        }
      }
      for (var c = 0; c < r.missedCritical.length; c++) html += "<li>" + esc(r.missedCritical[c].text) + "</li>";
      html += "</ul></div></div>";
    }

    var groups = stationGroups(st.items), missedOther = {};
    for (var m = 0; m < r.missed.length; m++) if (!r.missed[m].critical) missedOther[r.missed[m].id] = 1;
    if (groups.length > 1 || isExam) {
      html += '<div class="cx-sec-h">Step by step</div><div class="cx-phaselist">';
      for (var g = 0; g < groups.length; g++) {
        var ps = r.perSkill[groups[g].skillId] || { seen: groups[g].items.length, correct: 0 };
        var gp = ps.seen ? Math.round((ps.correct / ps.seen) * 100) : 0;
        var full = ps.correct === ps.seen;
        var ord = r.orderScores && r.orderScores[groups[g].skillId];

        html += '<div class="cx-phaserow' + (full ? " cx-phaserow--full" : "") + '">' +
          '<div class="cx-phaserow-main">' +
            '<span class="cx-phaserow-t">' + esc(groups[g].title) + "</span>" +
            (isExam ? '<span class="cx-phaserow-sub">Picked right first time ' + ps.correct + ' of ' + ps.seen + (ord ? " &middot; " + esc(ord.label || ("Order: " + ord.inPlace + " of " + ord.total + " in place")) : "") + '</span>' : '') +
          '</div>' +
          '<span class="cx-phaserow-n">' + (full ? ic("check") : "") + ps.correct + "/" + ps.seen + "</span>" +
          (full ? "" : '<span class="cx-phaserow-bar" aria-hidden="true"><span style="width:' + gp + '%"></span></span>') +
          "</div>";
      }
      html += "</div>";
    }

    if (isExam && r.missed && r.missed.length) {
      html += '<div class="cx-sec-h">Review missed steps</div><div class="cx-review-list">';
      for (var mi = 0; mi < r.missed.length; mi++) {
        var mItem = r.missed[mi];
        var ans = r.picks && r.picks[mItem.id];
        html += '<div class="cx-review-card">' +
          '<div class="cx-review-h">' + esc(mItem.skillTitle || "Step") + (mItem.critical ? ' <span class="cx-crit">Critical</span>' : '') + '</div>' +
          '<div class="cx-review-step">' + esc(mItem.text) + '</div>' +
          '<div class="cx-review-rows">' +
            '<div class="cx-review-row cx-review-row--wrong">' +
              '<span class="cx-review-tag cx-review-tag--wrong">Your pick</span>' +
              '<div class="cx-review-details">' +
                '<span class="cx-review-txt">' + esc(ans ? (ans.pickedText || "No answer recorded") : "Not attempted (time expired)") + '</span>' +
                (ans && ans.why ? '<div class="cx-review-why">' + esc(ans.why) + '</div>' : '') +
              '</div>' +
            '</div>' +
            '<div class="cx-review-row cx-review-row--ok">' +
              '<span class="cx-review-tag cx-review-tag--ok">Correct action</span>' +
              '<span class="cx-review-txt">' + esc(mItem.text) + '</span>' +
            '</div>' +
          '</div></div>';
      }
      html += '</div>';
    } else if (!isExam) {
      var anyOther = false;
      for (var k in missedOther) { anyOther = true; break; }
      if (anyOther) {
        html += '<div class="cx-sec-h">Other steps you missed</div><div class="cx-missgroups">';
        for (var h = 0; h < groups.length; h++) {
          var its = [];
          for (var j = 0; j < groups[h].items.length; j++) if (missedOther[groups[h].items[j].id]) its.push(groups[h].items[j]);
          if (!its.length) continue;
          html += '<div class="cx-missgroup"><div class="cx-missgroup-h">' + esc(groups[h].title) + '</div><ul class="cx-misslist">';
          for (var q2 = 0; q2 < its.length; q2++) html += "<li>" + esc(its[q2].text) + "</li>";
          html += "</ul></div>";
        }
        html += "</div>";
      } else if (!r.missed.length) {
        html += '<div class="cx-allclear">' + ic("verified") + "<span>Every step done. Now say it out loud, in order, the way you would to an examiner.</span></div>";
      }
    } else if (!r.missed.length) {
      html += '<div class="cx-allclear">' + ic("verified") + "<span>Every step picked right first time and ordered correctly. Outstanding performance.</span></div>";
    }

    var qs = (state.stationDef && state.stationDef.examinerQuestions) || [];
    if (qs.length) {
      html += '<div class="cx-sec-h">The examiner would then ask</div><ol class="cx-qlist">';
      for (var q = 0; q < qs.length; q++) html += "<li>" + esc(qs[q]) + "</li>";
      html += "</ol>";
    }
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--ghost" data-act="cx-station-retry">Try again</button>' +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-back">Done</button></div>';
    html += "</div>";
    host.innerHTML = html;
  }

  /* ── screen: CASE. A simulated patient over the same skills ──────────────── */

  // Short labels on purpose: six full words do not fit a 393px phone and truncated to
  // "EXAMIN..." / "DIFFERE...". DDx and Dx are the shorthand students already use.
  var CASE_STEPS = [
    { id: "history", label: "History" },
    { id: "examination", label: "Exam" },
    { id: "investigations", label: "Tests" },
    { id: "differential", label: "DDx" },
    { id: "diagnosis", label: "Dx" },
    { id: "management", label: "Plan" }
  ];

  function casePhaseBar() {
    var html = '<ol class="cx-phases">';
    var cur = 0, i;
    for (i = 0; i < CASE_STEPS.length; i++) if (CASE_STEPS[i].id === state.casePhase) cur = i;
    for (i = 0; i < CASE_STEPS.length; i++) {
      var cls = i < cur ? "cx-phase cx-phase--done" : i === cur ? "cx-phase cx-phase--now" : "cx-phase";
      html += '<li class="' + cls + '"><span>' + esc(CASE_STEPS[i].label) + "</span></li>";
    }
    return html + "</ol>";
  }

  function caseSkillTitle(id) {
    var s = state.built ? C().skill(state.built, id) : null;
    return s ? s.title : prettySkill(id);
  }

  function caseVitalsMonitor(cd) {
    var v = state.caseVitals || (cd && cd.initialVitals) || { hr: 78, bpSystolic: 124, bpDiastolic: 80, rr: 16, spo2: 96, temp: 36.8, gcs: 15 };
    var hrCls = v.hr > 100 ? " cx-vital-val--alert" : (v.hr < 55 ? " cx-vital-val--warn" : "");
    var bpCls = (v.bpSystolic > 150 || v.bpSystolic < 90) ? " cx-vital-val--warn" : "";
    var o2Cls = v.spo2 < 92 ? " cx-vital-val--alert" : "";

    return '<div class="cx-vitals-monitor">' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">HR</span><span class="cx-vital-val' + hrCls + '">' + v.hr + '</span></div>' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">BP</span><span class="cx-vital-val' + bpCls + '">' + v.bpSystolic + '/' + v.bpDiastolic + '</span></div>' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">RR</span><span class="cx-vital-val">' + v.rr + '</span></div>' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">SpO2</span><span class="cx-vital-val' + o2Cls + '">' + v.spo2 + '%</span></div>' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">Temp</span><span class="cx-vital-val">' + v.temp + '°C</span></div>' +
      '<div class="cx-vital-pill"><span class="cx-vital-label">GCS</span><span class="cx-vital-val">' + (v.gcs || 15) + '</span></div>' +
    '</div>';
  }

  function caseManeuverBar() {
    var m = state.activeManeuver || "baseline";
    var MANEUVERS = [
      { id: "baseline", name: "Rest" },
      { id: "valsalva", name: "Valsalva" },
      { id: "handgrip", name: "Handgrip" },
      { id: "squatting", name: "Squatting" },
      { id: "inspiration", name: "Inspiration" },
      { id: "hjr", name: "HJR" }
    ];
    var html = '<div class="cx-maneuver-bar"><span class="cx-maneuver-l">Manoeuvre</span>';
    for (var i = 0; i < MANEUVERS.length; i++) {
      var item = MANEUVERS[i];
      var on = m === item.id;
      html += '<button type="button" class="cx-maneuver-btn' + (on ? " cx-maneuver-btn--on" : "") + '" data-act="cx-case-maneuver" data-id="' + item.id + '">' + esc(item.name) + '</button>';
    }
    html += '</div>';
    return html;
  }

  function renderCase(host) {
    var cd = state.caseDef;
    if (!cd) { host.innerHTML = header("Case") + emptyState("error", "Case unavailable", "This case is not available yet."); return; }
    if (state.caseResult) { renderCaseResult(host, cd); return; }

    var title = state.caseBlind ? "Unknown Bedside Patient" : cd.title;
    var html = header(title, state.caseBlind ? "Blind Examination Simulation" : "Clinical case");
    if (state.caseBlind) {
      html += '<div class="cx-blind-banner"><span class="material-symbols-rounded">visibility_off</span> Blind Mode: Formulate your clinical synthesis without knowing the underlying diagnosis.</div>';
    }
    html += caseVitalsMonitor(cd);
    html += caseManeuverBar();
    html += casePhaseBar();

    if (state.casePhase === "history") html += casePhaseHistory(cd);
    else if (state.casePhase === "examination") html += casePhaseExam(cd);
    else if (state.casePhase === "investigations") html += casePhaseIx(cd);
    else if (state.casePhase === "differential") html += casePhaseDdx(cd);
    else if (state.casePhase === "diagnosis") html += casePhaseDx(cd);
    else html += casePhasePlan(cd);

    host.innerHTML = html;
  }

  function casePhaseHistory(cd) {
    var html = '<div class="cx-case-open">' + esc(cd.opening) + "</div>";
    html += '<div class="cx-case-log">';
    for (var i = 0; i < state.caseLog.length; i++) {
      var t = state.caseLog[i];
      html += '<div class="cx-tq">' + esc(t.q) + "</div>";
      html += '<div class="cx-pt' + (t.unmatched ? " cx-pt--unmatched" : "") + (t.pending ? " cx-pt--pending" : "") + '">' +
        '<span class="cx-pt-who">' + esc((cd.patient && cd.patient.name) || "Patient") + "</span>" +
        (t.pending ? ic("progress_activity") + " " : "") + esc(t.a) + "</div>";
    }
    html += "</div>";
    // A near miss offers the topics it nearly matched. The patient still says nothing new; the
    // student is simply shown what they could have asked.
    if (state.caseSuggest && state.caseSuggest.length) {
      html += '<div class="cx-didyoumean"><span class="cx-dym-l">Did you mean</span>';
      for (var sg = 0; sg < state.caseSuggest.length; sg++) {
        var sk = state.caseSuggest[sg];
        html += '<button type="button" class="cx-chip" data-act="cx-case-topic" data-id="' + esc(sk) + '">' + esc(prettySkill(sk)) + "</button>";
      }
      html += "</div>";
    }
    html += '<div class="cx-tutor-input">' +
      '<textarea class="cx-input" id="cxCaseQ" rows="2" placeholder="Ask the patient a question"></textarea>' +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-ask">Ask</button></div>';
    html += caseTopicChips(cd);
    html += '<div class="cx-case-count">' + state.caseTaken.asked.length + " of " + caseTopicCount(cd) + " topics covered</div>";
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Move to examination</button></div>';
    return html;
  }

  function caseTopicCount(cd) {
    var n = 0;
    for (var k in (cd.history || {})) if (Object.prototype.hasOwnProperty.call(cd.history, k)) n++;
    return n;
  }

  /* The questions this patient can answer, as chips. Typing is still the point of the stage, and
   * the chips are collapsed behind a toggle so they are a safety net rather than a menu to click
   * through: a student who cannot phrase "orthopnoea" should not be stuck, but a student who can
   * should not be handed the whole history either. Asked topics are shown ticked and inert. */
  function caseTopicChips(cd) {
    var open = !!state.caseChipsOpen;
    var keys = [], k;
    for (k in (cd.history || {})) if (Object.prototype.hasOwnProperty.call(cd.history, k)) keys.push(k);
    if (!keys.length) return "";
    var html = '<button type="button" class="cx-chips-toggle" data-act="cx-case-chips">' +
      ic(open ? "expand_less" : "expand_more") + (open ? " Hide the question list" : " Stuck? See what you can ask") + "</button>";
    if (!open) return html;
    html += '<div class="cx-chips">';
    for (var i = 0; i < keys.length; i++) {
      var done = state.caseTaken.asked.indexOf(keys[i]) >= 0;
      html += '<button type="button" class="cx-chip' + (done ? " cx-chip--done" : "") + '" data-act="cx-case-topic" data-id="' + esc(keys[i]) + '"' + (done ? " disabled" : "") + ">" +
        (done ? ic("check") : "") + esc(prettySkill(keys[i])) + "</button>";
    }
    return html + "</div>";
  }

  function casePhaseExam(cd) {
    var html = '<div class="cx-case-hint">Choose what you want to examine. You only see a finding for something you actually did.</div>';
    html += '<div class="cx-rows cx-rows--pad">';
    for (var id in cd.exam) {
      if (!Object.prototype.hasOwnProperty.call(cd.exam, id)) continue;
      var done = state.caseReveal["ex:" + id];
      html += '<button type="button" class="cx-row cx-row--exam' + (done ? " cx-row--done" : "") + '" data-act="cx-case-exam" data-id="' + esc(id) + '">' +
        '<span class="cx-row-ic">' + ic(done ? "visibility" : "touch_app") + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(caseSkillTitle(id)) + "</span>" +
        (done ? '<span class="cx-finding">' + esc(cd.exam[id].finding) + "</span>" : '<span class="cx-row-s">Tap to perform</span>') +
        "</span></button>";
    }
    html += "</div>";
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Move to investigations</button></div>';
    return html;
  }

  function casePhaseIx(cd) {
    var html = '<div class="cx-case-hint">Order only what you would actually order. Every test you request is recorded, including the ones that were not indicated.</div>';
    html += '<div class="cx-rows cx-rows--pad">';
    for (var id in cd.investigations) {
      if (!Object.prototype.hasOwnProperty.call(cd.investigations, id)) continue;
      var ix = cd.investigations[id];
      var done = state.caseReveal["ix:" + id];
      html += '<button type="button" class="cx-row cx-row--ix' + (done ? " cx-row--done" : "") + '" data-act="cx-case-ix" data-id="' + esc(id) + '">' +
        '<span class="cx-row-ic">' + ic(done ? "lab_panel" : "add_circle") + "</span>" +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(ix.label) + "</span>" +
        (done
          ? '<span class="cx-finding">' + esc(ix.result) + "</span>" +
            (ix.note ? '<span class="cx-ixnote">' + esc(ix.note) + "</span>" : "")
          : '<span class="cx-row-s">Tap to order</span>') +
        "</span></button>";
    }
    html += "</div>";
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Give your differential</button></div>';
    return html;
  }

  /* ── the differential and diagnosis pickers ─────────────────────────────────────────────────
   * Free text was replaced here because it was being marked by keyword overlap: a student who wrote
   * a good differential in their own words could be marked wrong, and one who wrote nothing useful
   * could be marked right by accident. Picking from a named vocabulary makes the mark mean
   * something, and makes the stage answerable by a student who knows the disease but not the exact
   * phrase the marker wanted. Free text remains available as an escape hatch when the vocabulary
   * cannot load, so a case can always be finished. */

  function dxRow(name, sysName, picked, act) {
    return '<button type="button" class="cx-dxrow' + (picked ? " cx-dxrow--on" : "") + '" data-act="' + act + '" data-id="' + esc(name) + '">' +
      '<span class="cx-dxrow-ic">' + ic(picked ? "check_circle" : "radio_button_unchecked") + "</span>" +
      '<span class="cx-dxrow-t">' + esc(name) + "</span>" +
      (sysName ? '<span class="cx-dxrow-s">' + esc(sysName) + "</span>" : "") + "</button>";
  }

  function dxSystemName(vocab, id) {
    var ss = (vocab && vocab.systems) || [];
    for (var i = 0; i < ss.length; i++) if (ss[i].id === id) return ss[i].name;
    return "";
  }

  // The rows for the current query and system filter. Rendered on its own so typing can repaint
  // ONLY this list: re-rendering the whole stage would destroy the input the student is typing in.
  function dxResultsHTML(multi) {
    var vocab = state.dxVocab, dx = DX();
    if (!vocab || !dx) return '<div class="cx-dx-loading">' + ic("hourglass_top") + " Loading the diagnosis list...</div>";
    var q = state.ddxQuery || "";
    var picks = multi ? state.ddxPicks : (state.dxPick ? [state.dxPick] : []);
    var list = q
      ? dx.search(vocab, q, { limit: 30, system: state.ddxSystem || "" })
      : (state.ddxSystem ? dx.bySystem(vocab, state.ddxSystem, 30)
                         : dx.shortlist(vocab, state.caseDef, caseSystemId(), 12));
    if (!list.length) {
      return '<div class="cx-dx-empty">Nothing matches &ldquo;' + esc(q) + '&rdquo;. Try a shorter word, or clear the system filter.</div>';
    }
    var html = "";
    for (var i = 0; i < list.length; i++) {
      var on = picks.indexOf(list[i].n) >= 0;
      html += dxRow(list[i].n, dxSystemName(vocab, list[i].s), on, multi ? "cx-ddx-pick" : "cx-dx-pick");
    }
    return html;
  }

  function dxSystemBar() {
    var vocab = state.dxVocab;
    if (!vocab) return "";
    var ss = vocab.systems || [];
    var html = '<div class="cx-maneuver-bar cx-dx-sysbar">' +
      '<button type="button" class="cx-maneuver-btn' + (state.ddxSystem ? "" : " cx-maneuver-btn--on") + '" data-act="cx-dx-system" data-id="">All</button>';
    for (var i = 0; i < ss.length; i++) {
      var on = state.ddxSystem === ss[i].id;
      html += '<button type="button" class="cx-maneuver-btn' + (on ? " cx-maneuver-btn--on" : "") + '" data-act="cx-dx-system" data-id="' + esc(ss[i].id) + '">' + esc(ss[i].name) + "</button>";
    }
    return html + "</div>";
  }

  function dxHintBlock() {
    var dx = DX();
    if (!dx) return "";
    var all = dx.hints(state.caseDef, state.dxVocab, caseSystemId());
    if (!all.length) return "";
    var shown = Math.min(state.ddxHintLevel || 0, all.length);
    var html = '<div class="cx-hints">';
    for (var i = 0; i < shown; i++) {
      html += '<div class="cx-hint">' + ic("lightbulb") + "<span>" + esc(all[i].text) + "</span></div>";
    }
    if (shown < all.length) {
      html += '<button type="button" class="cx-btn cx-btn--ghost cx-hint-btn" data-act="cx-dx-hint">' +
        ic("lightbulb") + (shown ? " Another hint" : " Need a hint?") + "</button>";
    }
    if (shown) html += '<div class="cx-hint-note">Hints used: ' + shown + ". Your result says so.</div>";
    return html + "</div>";
  }

  function caseFreeFallback(phase, q, ph, next) {
    var existing = state.caseTaken[phase] || "";
    return '<div class="cx-turn"><p class="cx-q">' + esc(q) + "</p>" +
      '<div class="cx-notice cx-notice--review">' + ic("wifi_off") +
      "<div><b>The diagnosis list could not load</b><span>Type your answer instead. You can still finish the case.</span></div></div>" +
      '<div class="cx-free"><textarea class="cx-input" id="cxCaseText" rows="5" placeholder="' + esc(ph) + '">' + esc(existing) + "</textarea></div></div>" +
      '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">' + esc(next) + "</button></div>";
  }

  function casePhaseDdx(cd) {
    if (state.dxVocabState === "failed") {
      return caseFreeFallback("differential", "What are your differentials, and what argues for or against each?", "List them, most likely first", "Commit to a diagnosis");
    }
    var html = '<div class="cx-turn"><p class="cx-q">What is your differential? Pick every diagnosis you would seriously consider.</p></div>';
    html += '<div class="cx-picked" id="cxDdxPicked">' + ddxPickedHTML() + "</div>";
    html += '<div class="cx-dx-search"><input class="cx-input" id="cxDdxQ" type="search" autocomplete="off" placeholder="' + dxSearchHint() + '" value="' + esc(state.ddxQuery || "") + '"></div>';
    html += dxSystemBar();
    html += '<div class="cx-dxlist" id="cxDxResults">' + dxResultsHTML(true) + "</div>";
    html += dxHintBlock();
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Commit to a diagnosis</button></div>';
    return html;
  }

  // The diagnosis stage shows the differential as chips; refresh them without a full repaint.
  function repaintPickedChips() {
    var host = document.querySelector(".cx-picked");
    if (!host) return;
    var html = "";
    for (var i = 0; i < state.ddxPicks.length; i++) {
      var on = state.dxPick === state.ddxPicks[i];
      html += '<button type="button" class="cx-chip' + (on ? " cx-chip--on" : "") + '" data-act="cx-dx-pick" data-id="' + esc(state.ddxPicks[i]) + '">' + esc(state.ddxPicks[i]) + "</button>";
    }
    host.innerHTML = html;
  }

  function ddxPickedHTML() {
    if (!state.ddxPicks.length) return '<span class="cx-picked-empty">Nothing picked yet. A differential of one is not a differential.</span>';
    var html = "";
    for (var i = 0; i < state.ddxPicks.length; i++) {
      html += '<button type="button" class="cx-chip cx-chip--pick" data-act="cx-ddx-pick" data-id="' + esc(state.ddxPicks[i]) + '">' +
        esc(state.ddxPicks[i]) + ic("close") + "</button>";
    }
    return html;
  }

  function casePhaseDx(cd) {
    if (state.dxVocabState === "failed") {
      return caseFreeFallback("diagnosis", "What is your diagnosis?", "Your full diagnostic statement", "Give your management");
    }
    var html = '<div class="cx-turn"><p class="cx-q">Of those, which ONE is your diagnosis?</p></div>';
    if (state.ddxPicks.length) {
      html += '<div class="cx-sec-h">Your differential</div><div class="cx-picked">';
      for (var i = 0; i < state.ddxPicks.length; i++) {
        var on = state.dxPick === state.ddxPicks[i];
        html += '<button type="button" class="cx-chip' + (on ? " cx-chip--on" : "") + '" data-act="cx-dx-pick" data-id="' + esc(state.ddxPicks[i]) + '">' + esc(state.ddxPicks[i]) + "</button>";
      }
      html += "</div>";
    }
    html += '<div class="cx-sec-h">Or search the full list</div>';
    html += '<div class="cx-dx-search"><input class="cx-input" id="cxDdxQ" type="search" autocomplete="off" placeholder="' + dxSearchHint() + '" value="' + esc(state.ddxQuery || "") + '"></div>';
    html += '<div class="cx-dxlist" id="cxDxResults">' + dxResultsHTML(false) + "</div>";
    html += dxHintBlock();
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Give your management</button></div>';
    return html;
  }

  /* The management stage is select-all-that-apply, built from the case's OWN model answer plus
   * distractors that are wrong for this case by construction (clinix-dx.js). Some options would
   * actively harm the patient; choosing one is reported separately from simply missing a right
   * answer, because they are different mistakes. */
  function casePhasePlan(cd) {
    var dx = DX();
    if (!dx) {
      return caseFreeFallback("management", "How would you manage this patient right now?", "Immediate management, then before discharge", "Finish the case");
    }
    if (!state.planOpts) state.planOpts = dx.planOptions(cd);
    /* A case whose model answer is keyword fragments rather than actions cannot be turned into a
     * fair multiple choice. Rather than show a two-option stub, that case keeps the written plan. */
    if (!state.planOpts.length) {
      return caseFreeFallback("management", "How would you manage this patient right now?", "Immediate management, then before discharge", "Finish the case");
    }
    var html = '<div class="cx-turn"><p class="cx-q">How would you manage this patient? Select everything you would do now.</p></div>';
    html += '<div class="cx-mcq">';
    for (var i = 0; i < state.planOpts.length; i++) {
      var o = state.planOpts[i];
      var on = state.planPicks.indexOf(o.id) >= 0;
      html += '<button type="button" class="cx-mcq-opt' + (on ? " cx-mcq-opt--on" : "") + '" data-act="cx-plan-pick" data-id="' + esc(o.id) + '">' +
        '<span class="cx-mcq-box">' + ic(on ? "check_box" : "check_box_outline_blank") + "</span>" +
        '<span class="cx-mcq-t">' + esc(o.text) + "</span></button>";
    }
    html += "</div>";
    html += '<div class="cx-case-count" id="cxPlanCount">' + state.planPicks.length + " selected</div>";
    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-case-next">Finish the case</button></div>';
    return html;
  }

  function renderCaseResult(host, cd) {
    var r = state.caseResult;
    var html = header(cd.title, "How you did");

    var verdictText = r.verdict === "good" ? "Well worked up"
      : r.verdict === "right-answer-thin-workup" ? "Right answer, thin workup" : "Incomplete";
    html += '<div class="cx-score ' + (r.verdict === "good" ? "cx-score--pass" : "cx-score--fail") + '">' +
      '<div class="cx-score-v">' + esc(verdictText) + "</div>" +
      '<div class="cx-score-l">' + esc(r.diagnosis.correct ? "Diagnosis correct" : "Diagnosis not reached") + "</div></div>";

    // Reported as separate dimensions on purpose. A single percentage would let a student who
    // guessed the diagnosis after two questions believe they had done well.
    html += '<div class="cx-sec-h">Your workup</div><div class="cx-rows cx-rows--pad">';
    html += caseMetric("History", r.history.asked + " of " + r.history.total + " topics", r.history.pct);
    html += caseMetric("Key questions", r.history.keyAsked + " of " + r.history.keyTotal, r.history.keyTotal ? Math.round((r.history.keyAsked / r.history.keyTotal) * 100) : 0);
    html += caseMetric("Examination", r.examination.done + " of " + r.examination.total + " steps", r.examination.pct);
    html += caseMetric("Essential tests", r.investigations.essential + " of " + r.investigations.essentialTotal, r.investigations.essentialTotal ? Math.round((r.investigations.essential / r.investigations.essentialTotal) * 100) : 0);
    html += "</div>";

    if (r.history.missedKey.length) {
      html += '<div class="cx-sec-h">Key questions you did not ask</div><ul class="cx-misslist">';
      for (var i = 0; i < r.history.missedKey.length; i++) {
        var k = r.history.missedKey[i];
        var topic = cd.history[k];
        html += "<li><b>" + esc(prettySkill(k)) + "</b>" + (topic && topic.reply ? "<br>He would have told you: " + esc(topic.reply) : "") + "</li>";
      }
      html += "</ul>";
    }

    if (r.investigations.unnecessary.length) {
      html += '<div class="cx-notice cx-notice--review">' + ic("receipt_long") +
        "<div><b>Tests that were not indicated</b><span>A panel is not a plan. Each of these costs money, time, and sometimes a further test to chase an incidental result.</span></div></div>";
      html += '<ul class="cx-misslist">';
      for (var u = 0; u < r.investigations.unnecessary.length; u++) {
        var ixd = cd.investigations[r.investigations.unnecessary[u]];
        html += "<li><b>" + esc(ixd.label) + "</b>" + (ixd.note ? "<br>" + esc(ixd.note) : "") + "</li>";
      }
      html += "</ul>";
    }

    /* The reasoning stages, reported as parts. A single percentage would let a student who picked
     * twenty diagnoses and happened to include the right one believe they had reasoned well. */
    if (r.ddx) {
      html += '<div class="cx-sec-h">Your differential</div>';
      html += '<div class="cx-rows cx-rows--pad">';
      html += caseMetric("On the model list", r.ddx.matched.length + " of " + (r.ddx.matched.length + r.ddx.extra.length) + " you picked",
        (r.ddx.matched.length + r.ddx.extra.length) ? Math.round((r.ddx.matched.length / (r.ddx.matched.length + r.ddx.extra.length)) * 100) : 0);
      html += "</div>";
      if (!r.ddx.hasTruth) {
        html += '<div class="cx-notice cx-notice--review">' + ic("error") +
          "<div><b>The true diagnosis was never on your list</b><span>Everything downstream follows from the differential. A diagnosis you never considered is one you cannot reach.</span></div></div>";
      }
      if (r.ddx.shotgun) {
        html += '<div class="cx-notice cx-notice--review">' + ic("checklist") +
          "<div><b>That is a list, not a differential</b><span>Selecting nearly everything guarantees the right answer is in there and commits you to nothing. Narrow it to what the findings actually support.</span></div></div>";
      }
      if (r.ddx.missed.length) {
        html += '<div class="cx-sec-h">Worth considering, and you did not</div><ul class="cx-misslist">';
        for (var dmi = 0; dmi < r.ddx.missed.length; dmi++) html += "<li>" + esc(r.ddx.missed[dmi]) + "</li>";
        html += "</ul>";
      }
      if (r.ddx.extra.length) {
        html += '<div class="cx-sec-h">Not supported by this case</div><ul class="cx-misslist">';
        for (var dei = 0; dei < r.ddx.extra.length; dei++) html += "<li>" + esc(r.ddx.extra[dei]) + "</li>";
        html += "</ul>";
      }
      if (r.ddx.hintsUsed) html += '<div class="cx-hint-note">You used ' + r.ddx.hintsUsed + " hint" + (r.ddx.hintsUsed === 1 ? "" : "s") + " reaching this.</div>";
    }

    if (r.plan) {
      html += '<div class="cx-sec-h">Your management plan</div>';
      html += '<div class="cx-rows cx-rows--pad">' + caseMetric("Correct actions chosen", r.plan.right.length + " of " + r.plan.total, r.plan.pct) + "</div>";
      if (r.plan.harmful.length) {
        html += '<div class="cx-notice cx-notice--review">' + ic("dangerous") +
          "<div><b>One of your choices would have harmed this patient</b><span>This is why the plan does not pass, whatever else was right.</span></div></div>";
        html += '<div class="cx-mcq">';
        for (var hi = 0; hi < r.plan.harmful.length; hi++) {
          html += '<div class="cx-mcq-opt cx-mcq-opt--harm"><span class="cx-mcq-box">' + ic("dangerous") + '</span><span class="cx-mcq-t">' + esc(r.plan.harmful[hi].text) + "</span></div>";
        }
        html += "</div>";
      }
      var notIndicated = [];
      for (var wi = 0; wi < (r.plan.wrong || []).length; wi++) if (!r.plan.wrong[wi].harm) notIndicated.push(r.plan.wrong[wi]);
      if (notIndicated.length) {
        html += '<div class="cx-sec-h">Not indicated for this patient</div><div class="cx-mcq">';
        for (var ni = 0; ni < notIndicated.length; ni++) {
          html += '<div class="cx-mcq-opt cx-mcq-opt--wrong"><span class="cx-mcq-box">' + ic("block") + '</span><span class="cx-mcq-t">' +
            esc(notIndicated[ni].text) + (notIndicated[ni].reason ? '<span class="cx-mcq-why">' + esc(notIndicated[ni].reason) + "</span>" : "") + "</span></div>";
        }
        html += "</div>";
      }
      if (r.plan.missed.length) {
        html += '<div class="cx-sec-h">What you left out</div><div class="cx-mcq">';
        for (var pmi = 0; pmi < r.plan.missed.length; pmi++) {
          html += '<div class="cx-mcq-opt cx-mcq-opt--right"><span class="cx-mcq-box">' + ic("check") + '</span><span class="cx-mcq-t">' + esc(r.plan.missed[pmi].text) + "</span></div>";
        }
        html += "</div>";
      }
      if (r.plan.answer) html += '<div class="cx-turn"><p class="cx-body">' + esc(r.plan.answer) + "</p></div>";
    }

    html += '<div class="cx-sec-h">The diagnosis</div><div class="cx-turn"><p class="cx-body">' + esc(cd.diagnosis.answer) + "</p></div>";

    if (cd.teachingPoints && cd.teachingPoints.length) {
      html += '<div class="cx-sec-h">What this case was teaching</div><ul class="cx-qlist">';
      for (var t = 0; t < cd.teachingPoints.length; t++) html += "<li>" + esc(cd.teachingPoints[t]) + "</li>";
      html += "</ul>";
    }

    html += '<div style="margin:16px 16px 8px;"><button type="button" class="cx-btn cx-btn--primary cx-present-btn" data-act="cx-script-gen" data-id="' + esc(cd.id || state.diseaseId || "breathlessness") + '">' +
      ic("record_voice_over") + '<span>Generate ward round script</span></button></div>';

    html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--ghost" data-act="cx-case-retry">Try again</button>' +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-back">Done</button></div>';
    host.innerHTML = html;
  }

  function caseMetric(label, detail, pct) {
    return '<div class="cx-weak"><div class="cx-weak-t">' + esc(label) + " &middot; " + esc(detail) + "</div>" +
      '<div class="cx-weak-b">' + progressBar(pct) + "</div></div>";
  }

  function startCase(id, opts) {
    var cd = C().caseFor(state.built, id);
    if (!cd) { toast("Case unavailable"); return; }
    state.caseDef = cd;
    state.caseBlind = !!(opts && opts.blind);
    state.casePhase = "history";
    state.caseLog = [];
    state.caseReveal = {};
    state.caseResult = null;
    state.caseTaken = { asked: [], examined: [], investigated: [], differential: null, diagnosis: null, management: null,
                        ddxPicks: null, dxPick: null, planPicks: null, hintsUsed: 0 };
    state.ddxPicks = []; state.dxPick = ""; state.planPicks = []; state.planOpts = null;
    state.ddxQuery = ""; state.ddxSystem = ""; state.ddxHintLevel = 0;
    state.caseSuggest = []; state.caseChipsOpen = false;
    state.activeManeuver = "baseline";
    state.caseVitals = Object.assign({ hr: 78, bpSystolic: 124, bpDiastolic: 80, rr: 16, spo2: 96, temp: 36.8, gcs: 15 }, cd.initialVitals || {});

    if (window.SMD_CLINIX_ENGINE) {
      state.engineCaseState = SMD_CLINIX_ENGINE.createCaseState(cd, { blind: !!state.caseBlind });
      state.caseVitals = state.engineCaseState.currentVitals;
      if (window.SMD_CLINIX_WATCH) {
        try {
          var pulse = SMD_CLINIX_ENGINE.getPulseProfile(state.engineCaseState);
          SMD_CLINIX_WATCH.publishPulse(pulse);
        } catch (e) {}
      }
    }
    go("case");
  }

  // The count comes from the vocabulary itself, so it cannot go stale as diagnoses are added.
  function dxSearchHint() {
    var n = state.dxVocab && state.dxVocab.dx && state.dxVocab.dx.length;
    return n ? "Search " + n + " diagnoses" : "Search diagnoses";
  }

  /* The diagnosis vocabulary is fetched the first time a student reaches the differential, not
   * at launch: it is content, and CliniX's rule is that content is lazy. While it loads the picker
   * shows a loading row rather than an empty box, and if it fails the stage falls back to free
   * text so the case can always be finished. */
  function ensureDxVocab(cb) {
    if (state.dxVocab) { cb(state.dxVocab); return; }
    if (state.dxVocabState === "loading") return;
    state.dxVocabState = "loading";
    var done = function (v) {
      state.dxVocab = v || null;
      state.dxVocabState = v ? "ready" : "failed";
      repaint();
      if (v) cb(v);
    };
    try {
      if (C().loadDxVocab) { C().loadDxVocab().then(done, function () { done(null); }); return; }
    } catch (e) {}
    done(null);
  }
  function DX() { return window.SMD_CLINIX_DX || null; }
  function caseSystemId() {
    try { return (state.built && state.built.disease && state.built.disease.system) || (state.caseDef && state.caseDef.system) || ""; } catch (e) { return ""; }
  }

  function caseAsk(text) {
    text = String(text || "").trim();
    if (!text) { toast("Type a question first"); return; }
    var cd = state.caseDef;
    var res = M().askTopics ? M().askTopics(cd, text) : null;
    var hit = res && res.key ? { key: res.key, topic: res.topic } : M().matchAsk(cd, text);
    state.caseSuggest = [];
    if (hit) {
      state.caseLog.push({ q: text, a: hit.topic.reply });
      if (state.caseTaken.asked.indexOf(hit.key) < 0) state.caseTaken.asked.push(hit.key);
      haptic("tap");
      repaint();
    } else if (flag("smd_clinix_ai_patient") && window.SMD_CLINIX_TUTOR && SMD_CLINIX_TUTOR.patientAvailable && SMD_CLINIX_TUTOR.patientAvailable()) {
      var entry = { q: text, a: "Thinking…", pending: true };
      var taken = state.caseTaken;   // captured: a restarted case must not be credited with this reply
      state.caseLog.push(entry);
      haptic("tap");
      repaint();
      var near = res;   // the lexicon's near misses, offered if MaiK cannot answer
      SMD_CLINIX_TUTOR.answerAsPatient(cd, text).then(function (res) {
        entry.pending = false;
        if (state.caseDef !== cd || state.caseTaken !== taken) return;
        if (!res || res.error || res.blocked) {
          // No generated reply: behave exactly like the deterministic patient.
          entry.a = M().unmatchedReply(cd);
          entry.unmatched = true;
          if (near && near.suggestions) for (var ns = 0; ns < near.suggestions.length; ns++) state.caseSuggest.push(near.suggestions[ns].key);
          repaint();
          return;
        }
        entry.a = res.text;
        // If student question matches cues of any uncredited history topic, credit it
        var normQ = M().normalizeAnswer(text);
        var hist = (cd && cd.history) || {};
        for (var k in hist) {
          if (hist[k] && taken.asked.indexOf(k) < 0) {
            var cues = hist[k].cues || [];
            for (var ci = 0; ci < cues.length; ci++) {
              var nc = M().normalizeAnswer(cues[ci]);
              if (nc && (" " + normQ + " ").indexOf(" " + nc + " ") >= 0) {
                taken.asked.push(k);
                break;
              }
            }
          }
        }
        repaint();
      }).catch(function () {
        entry.pending = false;
        if (state.caseDef !== cd || state.caseTaken !== taken) return;
        entry.a = M().unmatchedReply(cd);
        entry.unmatched = true;
        repaint();
      });
    } else {
      // The patient does not improvise. An unscripted reply would be a clinical fact invented by a
      // model, and a simulated patient that invents a symptom teaches a wrong pattern. What IS new
      // is that a near miss now offers the topics it nearly matched, so a student whose phrasing
      // did not land is redirected instead of stonewalled.
      state.caseLog.push({ q: text, a: M().unmatchedReply(cd), unmatched: true });
      if (res && res.suggestions && res.suggestions.length) {
        for (var si = 0; si < res.suggestions.length; si++) state.caseSuggest.push(res.suggestions[si].key);
      }
      haptic("warning");
      repaint();
    }
  }

  function caseNext() {
    var order = ["history", "examination", "investigations", "differential", "diagnosis", "management"];
    var el, v;
    /* Each reasoning stage records BOTH shapes: the structured picks the new marking uses, and the
     * joined text the existing scoreCase() has always marked. Keeping the text means the old
     * marking, and every test that pins it, still works while the picks carry the detail. */
    if (state.casePhase === "differential") {
      el = document.getElementById("cxCaseText");           // free-text fallback
      if (el) {
        v = String(el.value || "").trim();
        if (!v) { toast("Write your answer first"); return; }
        state.caseTaken.differential = v;
      } else {
        if (!state.ddxPicks.length) { toast("Pick at least one diagnosis"); return; }
        state.caseTaken.ddxPicks = state.ddxPicks.slice();
        state.caseTaken.differential = state.ddxPicks.join(", ");
        state.caseTaken.hintsUsed = state.ddxHintLevel || 0;
      }
      state.ddxQuery = "";
    } else if (state.casePhase === "diagnosis") {
      el = document.getElementById("cxCaseText");
      if (el) {
        v = String(el.value || "").trim();
        if (!v) { toast("Write your answer first"); return; }
        state.caseTaken.diagnosis = v;
      } else {
        if (!state.dxPick) { toast("Choose one diagnosis"); return; }
        state.caseTaken.dxPick = state.dxPick;
        state.caseTaken.diagnosis = state.dxPick;
      }
      state.ddxQuery = "";
    } else if (state.casePhase === "management") {
      el = document.getElementById("cxCaseText");
      if (el) {
        v = String(el.value || "").trim();
        if (!v) { toast("Write your answer first"); return; }
        state.caseTaken.management = v;
      } else {
        if (!state.planPicks.length) { toast("Select what you would do"); return; }
        state.caseTaken.planPicks = state.planPicks.slice();
        var chosen = [];
        for (var pi = 0; pi < (state.planOpts || []).length; pi++) {
          if (state.planPicks.indexOf(state.planOpts[pi].id) >= 0) chosen.push(state.planOpts[pi].text);
        }
        state.caseTaken.management = chosen.join("; ");
      }
    }
    var i = order.indexOf(state.casePhase);
    if (i < 0 || i >= order.length - 1) { finishCase(); return; }
    state.casePhase = order[i + 1];
    // The vocabulary is content: fetch it when the student first needs it, not at launch.
    if (state.casePhase === "differential" || state.casePhase === "diagnosis") ensureDxVocab(function () {});
    haptic("tap");
    repaint();
  }

  function finishCase() {
    var r = M().scoreCase(state.caseDef, state.caseTaken);
    /* The picker stages are marked deterministically against the case's own model, and the result
     * carries the parts rather than one number: which differentials landed, which were missed,
     * whether the true diagnosis was ever considered, and whether the management plan contained
     * anything that would have harmed the patient. */
    var dx = DX();
    if (dx && state.caseTaken.ddxPicks) {
      r.ddx = dx.scoreDifferential(state.caseDef, state.caseTaken.ddxPicks, state.dxVocab, { hintsUsed: state.caseTaken.hintsUsed || 0 });
    }
    if (dx && state.caseTaken.dxPick) {
      r.dxPick = dx.scoreDiagnosis(state.caseDef, state.caseTaken.dxPick, state.dxVocab);
      // The picker is the authority when it was used: keyword marking of free text cannot see a
      // synonym the vocabulary knows about ("CCF" for congestive cardiac failure).
      r.diagnosis.correct = r.dxPick.correct === true;
    }
    if (dx && state.caseTaken.planPicks && state.planOpts) {
      r.plan = dx.scorePlan(state.caseDef, state.caseTaken.planPicks, state.planOpts);
    }
    if (r.ddx && r.ddx.shotgun) r.verdict = r.verdict === "good" ? "right-answer-thin-workup" : r.verdict;
    if (r.plan && (r.plan.harmful.length || r.plan.correct === false)) r.verdict = "incomplete";
    state.caseResult = r;
    habitNote("case");
    if (P()) {
      // Choosing to examine a relevant finding is a real clinical decision, but tapping to reveal
      // it demonstrates neither reading nor interpreting it - no question is asked. Record null
      // ("seen", never "correct"), the same "shown is not known" rule Learn and Viva already use
      // for a revealed answer, so Case can no longer mint free mastery for a tap.
      for (var i = 0; i < state.caseTaken.examined.length; i++) {
        P().record(state.caseTaken.examined[i], null, { mode: "case" });
      }
      // A key history topic never asked is a real gap worth surfacing - but caseDef.history keys
      // ("smoking", "dyspnea_grade", ...) are case-local topic labels, not skill ids: writing them
      // straight to the skill table used to fall back to a single hardcoded id
      // (skill.hx.chief_complaints) for EVERY miss, on EVERY case, corrupting that one shared
      // skill's competency stats. Only record when the case data explicitly names the real skill
      // this topic maps to; otherwise the miss still shows in the case-result screen (r.history),
      // it just does not falsely blame an unrelated skill.
      var hist = (state.caseDef && state.caseDef.history) || {};
      for (var k = 0; k < r.history.missedKey.length; k++) {
        var topic = hist[r.history.missedKey[k]];
        var sid = topic && topic.skillId;
        if (sid) P().record(sid, false, { mode: "case", probe: "Key history topic missed: " + r.history.missedKey[k] });
      }
    }
    // Celebrate a clean case once ever per case; a replay, or a case with a thin workup, gets the plain haptic.
    var cid = state.caseDef && state.caseDef.id;
    if (!(r.verdict === "good" && cid && celebrate("Case completed", (state.caseDef.title || state.caseDef.name || "CliniX case"), "clinix-case:" + cid))) {
      haptic(r.verdict === "good" ? "success" : "warning");
    }
    repaint();
  }

  /* ── screen: viva ────────────────────────────────────────────────────────── */

  function renderViva(host) {
    var v = state.viva;
    if (!v || !v.pool.length) { host.innerHTML = header("Viva") + emptyState("error", "Viva unavailable", "No approved questions yet."); return; }
    var cur = state.vivaCurrent;
    var html = header("Viva", ((state.built && state.built.disease && state.built.disease.name) || "CliniX") + " \u00b7 level " + state.vivaState.level);

    if (!cur) {
      html += emptyState("task_alt", "That is the end of this viva",
        "You answered " + state.vivaState.count + " questions, reaching level " + state.vivaState.best + ".",
        '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-back">Done</button>');
      host.innerHTML = html; return;
    }

    var a = state.vivaState.lastAnswer;
    var tier = state.vivaState.tier || "mbbs";
    var voiceOn = flag("smd_clinix_viva_voice");
    html += '<div class="cx-viva-toprow"><div class="cx-vivalvl">' + levelName(cur.q.level) + "</div>" +
      '<div class="cx-viva-tier"><button type="button" class="cx-tier-btn' + (tier === "mbbs" ? " cx-tier-btn--on" : "") + '" data-act="cx-viva-tier" data-id="mbbs">MBBS</button>' +
      '<button type="button" class="cx-tier-btn' + (tier === "pg" ? " cx-tier-btn--on" : "") + '" data-act="cx-viva-tier" data-id="pg">PG</button></div>' +
      '<button type="button" class="cx-voice-btn' + (voiceOn ? " cx-voice-btn--on" : "") + '" data-act="cx-viva-voice-toggle" aria-label="Voice mode">' + ic(voiceOn ? "volume_up" : "volume_off") + "</button></div>";
    html += '<div class="cx-turn cx-turn--ask"><p class="cx-q">' + esc(cur.q.probe.q) + "</p>";
    if (voiceOn && state.vivaSpokenFor !== cur.key) { state.vivaSpokenFor = cur.key; speakText(cur.q.probe.q); }
    if (!a) {
      var listening = state.vivaListening;
      var transcribing = state.vivaTranscribing;
      html += '<div class="cx-free">' +
        '<textarea class="cx-input" id="cxAnswer" rows="3" placeholder="Answer as you would to an examiner">' + esc(state.vivaPartial || "") + "</textarea>";
      if (voiceOn) {
        html += '<button type="button" class="cx-mic-btn' + (listening ? " cx-mic-btn--on" : transcribing ? " cx-mic-btn--busy" : "") + '" data-act="cx-viva-mic">' +
          (transcribing ? ic("progress_activity") + "Transcribing your answer\u2026" : ic(listening ? "mic" : "mic_none") + (listening ? "Listening\u2026 tap to stop" : "Tap to speak your answer")) + "</button>";
      }
      html += '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-viva-answer">Answer</button>' +
        '<button type="button" class="cx-showans" data-act="cx-viva-show">' + ic("visibility") + "Show me the answer</button></div>";
    } else if (a.pending) {
      html += '<div class="cx-viva-pending">' + ic("progress_activity") + " MaiK is examining your answer…</div>";
    } else {
      var partial = a.examinerVerdict === "partial";
      var cls = a.correct === true ? "cx-fb--ok" : partial ? "cx-fb--partial" : a.correct === null ? "cx-fb--neutral" : "cx-fb--no";
      var icon = a.correct === true ? "check_circle" : partial ? "error" : a.correct === null ? "info" : "cancel";
      var label = a.correct === true ? "Good" : partial ? "Nearly there"
        : a.revealed ? "The answer" : a.correct === null ? "Model answer" : "Not quite";
      html += '<div class="cx-fb ' + cls + '">' +
        '<div class="cx-fb-h">' + ic(icon) + " " + esc(label) + "</div>";
      if (!a.revealed && a.given) {
        html += '<p class="cx-fb-given"><b>You answered:</b> ' + esc(a.given) + "</p>";
      }
      html += '<p class="cx-fb-a"><b>' + (a.correct === true ? "Model answer:" : "Correct answer:") + '</b> ' + esc(cur.q.probe.a) + "</p>";
      if (a.examinerFeedback) {
        html += '<p class="cx-fb-examiner"><b>MaiK, examining your answer:</b> ' + esc(a.examinerFeedback) + "</p>";
      }
      html += "</div>";
      if (!a.revealed && !a.examinerVerdict && flag("smd_clinix_tutor") && window.SMD_CLINIX_TUTOR && SMD_CLINIX_TUTOR.vivaAvailable()) {
        html += '<button type="button" class="cx-askmaik-sm" data-act="cx-viva-ask-maik">' + (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.html("mark", { size: 18 }) : ic("forum")) + (typeof window !== "undefined" && window.SMD_MAIK_MARK ? window.SMD_MAIK_MARK.label("Ask MaiK to review this answer") : "Ask MaiK to review this answer") + "</button>";
      }
      html += '<div class="cx-nav"><button type="button" class="cx-btn cx-btn--primary" data-act="cx-viva-next">Next question</button></div>';
    }
    html += "</div>";
    host.innerHTML = html;
  }

  function levelName(l) {
    return l === 1 ? "Level 1 · basics" : l === 2 ? "Level 2 · clinical reasoning"
      : l === 3 ? "Level 3 · bedside application" : "Level 4 · postgraduate";
  }

  /* ── screen: competency ──────────────────────────────────────────────────── */

  function renderCompetency(host) {
    var html = header("Your competency", "Across learn, OSCE and viva");
    var p = P();
    if (!p) { host.innerHTML = html + emptyState("info", "No progress yet", "Complete a lesson to start building your record."); return; }

    var all = p.all(), ids = [];
    for (var k in all) if (Object.prototype.hasOwnProperty.call(all, k)) ids.push(k.replace(/^cx:/, ""));
    if (!ids.length) {
      html += emptyState("school", "Nothing recorded yet",
        "Your competency is built from every question you answer, in any mode. Complete a lesson to begin.");
      host.innerHTML = html; return;
    }

    var comp = p.competency(ids);
    html += '<div class="cx-pathhead">' + progressBar(
      ids.length ? Math.round((comp.mastered / ids.length) * 100) : 0,
      comp.mastered + " of " + ids.length + " skills mastered") + "</div>";

    var weak = p.weakest();
    if (weak.length) {
      html += '<div class="cx-sec-h">Weakest first</div><div class="cx-rows cx-rows--pad">';
      for (var w = 0; w < weak.length; w++) {
        var pct = Math.round((weak[w].accuracy || 0) * 100);
        html += '<div class="cx-weak"><div class="cx-weak-t">' + esc(prettySkill(weak[w].skillId)) + "</div>" +
          '<div class="cx-weak-b">' + progressBar(pct, pct + "% over " + weak[w].seen + " attempts") + "</div></div>";
      }
      html += "</div>";
    }

    var misses = p.misses(8);
    if (misses.length) {
      html += '<div class="cx-sec-h">Recent mistakes</div><ul class="cx-misslist">';
      for (var m = 0; m < misses.length; m++) {
        html += "<li><b>" + esc(prettySkill(misses[m].skillId)) + "</b>" +
          (misses[m].probe ? "<br>" + esc(misses[m].probe) : "") + "</li>";
      }
      html += "</ul>";
    }
    html += '<div class="cx-disclaimer">Competency here means study progress in CliniX. It is not a statement that you are competent to perform a procedure on a patient.</div>';
    host.innerHTML = html;
  }

  /* ── physiology sandbox ───────────────────────────────────────────────────
   * Owner report, 2026-09-19: "physiology sandbox doesnt work its 1/10". Two things were wrong.
   * The engine was uncalibrated (normal sliders gave a blood pressure of 70/46), and every slider
   * move called repaint(), which rewrote the whole stage and destroyed the range input the student
   * had their thumb on, so dragging did nothing. The engine is fixed in clinix-physiology.js; here
   * the readout and the controls are separated, and only the readout is rewritten as you drag.
   */

  function PHYS() { return window.SMD_CLINIX_PHYSIOLOGY || null; }

  function physioParams() {
    var c = state.physioCvs;
    return {
      cvs: {
        preload: c.preload, afterload: c.afterload, contractility: c.contractility,
        heartRate: c.heartRate, rhythm: c.rhythm,
        valveLesion: { type: c.valve, severity: c.severity || "moderate" }
      },
      resp: state.physioResp
    };
  }

  /* The respiratory tab is fed the cardiac output from the cardiovascular tab, because a low output
   * lowers mixed venous saturation and so deepens any shunt. Students should see that link. */
  function physioResult() {
    var P = PHYS(), p = physioParams();
    if (!P) return null;
    if (state.physioMode === "resp") {
      var cvs = P.simulateCardiovascular(p.cvs);
      var input = {};
      for (var k in p.resp) if (Object.prototype.hasOwnProperty.call(p.resp, k)) input[k] = p.resp[k];
      input.cardiacOutput = cvs.cardiacOutput;
      return { mode: "resp", res: P.simulateRespiratory(input), params: input, cvs: cvs };
    }
    return { mode: "cvs", res: P.simulateCardiovascular(p.cvs), params: p.cvs };
  }

  function waveSvg(w) {
    if (!w) return "";
    return '<figure class="cx-wave"><svg viewBox="0 0 ' + w.w + ' ' + w.h + '" preserveAspectRatio="none" role="img" aria-label="' + esc(w.label) + '">' +
      (w.midline ? '<line class="cx-wave-mid" x1="0" y1="' + w.midline + '" x2="' + w.w + '" y2="' + w.midline + '"></line>' : "") +
      '<path class="cx-wave-path" d="' + w.d + '"></path></svg>' +
      '<figcaption class="cx-wave-cap">' + esc(w.label) + "</figcaption></figure>";
  }

  function vitalPill(label, value, unit, tone) {
    return '<div class="cx-vital-pill"><span class="cx-vital-label">' + esc(label) + "</span>" +
      '<span class="cx-vital-val' + (tone ? " cx-vital-val--" + tone : "") + '">' + esc(String(value)) +
      (unit ? " <small>" + esc(unit) + "</small>" : "") + "</span></div>";
  }

  function signList(title, items) {
    if (!items || !items.length) return "";
    var html = '<div class="cx-synthesis-box"><div class="cx-synth-h">' + esc(title) + '</div><ul class="cx-synth-list">';
    for (var i = 0; i < items.length; i++) html += "<li>" + esc(items[i]) + "</li>";
    return html + "</ul></div>";
  }

  function slider(param, label, value, min, max, step, readout) {
    return '<div class="cx-physio-ctrl"><div class="cx-physio-slider-row">' +
      "<span>" + esc(label) + '</span><span class="cx-physio-slider-val" id="cxPv-' + param + '">' + esc(readout) + "</span></div>" +
      '<input type="range" class="cx-physio-range" data-param="' + param + '" min="' + min + '" max="' + max +
      '" step="' + step + '" value="' + value + '" aria-label="' + esc(label) + '"></div>';
  }

  function chipBar(act, options, current) {
    var html = '<div class="cx-maneuver-bar">';
    for (var i = 0; i < options.length; i++) {
      var on = options[i].id === current;
      html += '<button type="button" class="cx-maneuver-btn' + (on ? " cx-maneuver-btn--on" : "") +
        '" data-act="' + act + '" data-id="' + esc(options[i].id) + '"' + (on ? ' aria-pressed="true"' : "") + ">" +
        esc(options[i].label) + "</button>";
    }
    return html + "</div>";
  }

  function subBar(title, act, options, current) {
    return '<div class="cx-physio-group"><span class="cx-physio-group-h">' + esc(title) + "</span>" +
      chipBar(act, options, current) + "</div>";
  }

  /* The readout. Everything here is derived, so it is the only part that has to be redrawn while a
   * slider is moving. */
  function physioOutHTML() {
    var P = PHYS(), out = physioResult();
    if (!P || !out) return "";
    var res = out.res, html = "";

    html += '<div class="cx-physio-state cx-physio-state--' + esc(out.mode === "cvs" ? res.stateTone : (res.failureType !== "none" ? "bad" : res.workOfBreathing === "normal" ? "ok" : "warn")) + '">' +
      '<div class="cx-physio-state-t">' + esc(out.mode === "cvs" ? res.stateLabel : res.abgInterpretation) + "</div>" +
      (out.mode === "cvs" ? '<div class="cx-physio-state-s">' + esc(res.perfusion) + "</div>" : "") +
      "</div>";

    if (out.mode === "cvs") {
      html += '<div class="cx-vitals-monitor">' +
        vitalPill("HR", res.heartRate, "bpm", res.heartRate > 100 || res.heartRate < 50 ? "warn" : "") +
        vitalPill("BP", res.bpSystolic + "/" + res.bpDiastolic, "", res.meanArterialPressure < 65 ? "alert" : (res.bpSystolic >= 140 ? "warn" : "")) +
        vitalPill("MAP", res.meanArterialPressure, "mmHg", res.meanArterialPressure < 65 ? "alert" : "") +
        vitalPill("CO", res.cardiacOutput, "L/min", res.cardiacOutput < 3.5 ? "alert" : "") +
        vitalPill("SV", res.strokeVolume, "mL", res.strokeVolume < 40 ? "warn" : "") +
        vitalPill("EF", res.ejectionFraction + "%", "", res.ejectionFraction < 40 ? "alert" : "") +
        vitalPill("JVP", "+" + res.jvpHeightCm, "cm", res.jvpHeightCm >= 8 ? "warn" : "") +
        vitalPill("PP", res.pulsePressure, "mmHg", res.pulsePressure < 25 || res.pulsePressure > 65 ? "warn" : "") +
        "</div>";

      var waves = P.cardiovascularWaves(out.params, res);
      html += '<div class="cx-waves">';
      for (var w = 0; w < waves.length; w++) html += waveSvg(waves[w]);
      html += "</div>";

      html += '<div class="cx-card-diag">' +
        '<div class="cx-card-diag-title">' + ic("hearing") + " Auscultation and pulse</div>" +
        '<div class="cx-physio-listen">' +
        "<div><strong>Sound:</strong> " + esc(String(res.heartSoundKind).replace(/_/g, " ")) + "<br>" +
        "<strong>Pulse:</strong> " + esc(String(res.pulseCharacter).replace(/_/g, " ")) +
        (res.valveGradient ? "<br><strong>Peak gradient:</strong> " + res.valveGradient + " mmHg" : "") +
        (res.regurgitantFraction ? "<br><strong>Regurgitant fraction:</strong> " + res.regurgitantFraction + "%" : "") +
        "</div>" +
        '<div class="cx-physio-btns">' + listenBtns(res.audioKind) + "</div>" +
        "</div>" + heartPcg(res.audioKind) + signList("At the bedside", res.clinicalSigns) + "</div>";

      html += '<div class="cx-physio-nums">' +
        '<span><b>EDV</b> ' + res.edv + " mL</span><span><b>ESV</b> " + res.esv + " mL</span>" +
        "<span><b>SVR</b> " + res.svrDynes + " dyn s cm-5</span>" +
        "<span><b>Ea</b> " + res.arterialElastance + "</span><span><b>Ees</b> " + res.ventricularElastance + "</span>" +
        "</div>";
    } else {
      html += '<div class="cx-vitals-monitor">' +
        vitalPill("RR", res.respiratoryRate, "/min", res.respiratoryRate > 24 || res.respiratoryRate < 10 ? "warn" : "") +
        vitalPill("SpO2", res.spO2 + "%", "", res.spO2 < 90 ? "alert" : (res.spO2 < 94 ? "warn" : "")) +
        vitalPill("PaO2", res.paO2, "mmHg", res.paO2 < 60 ? "alert" : "") +
        vitalPill("PaCO2", res.paCO2, "mmHg", res.paCO2 > 50 || res.paCO2 < 30 ? "warn" : "") +
        vitalPill("pH", res.pH, "", res.pH < 7.30 || res.pH > 7.50 ? "alert" : "") +
        vitalPill("HCO3", res.hco3, "mmol/L", "") +
        vitalPill("P/F", res.pfRatio, "", res.pfRatio < 200 ? "alert" : (res.pfRatio < 300 ? "warn" : "")) +
        vitalPill("A-a", res.aaGradient, "mmHg", res.aaGradient > 25 ? "warn" : "") +
        "</div>";

      var rw = P.respiratoryWaves(out.params, res);
      html += '<div class="cx-waves">';
      for (var q = 0; q < rw.length; q++) html += waveSvg(rw[q]);
      html += "</div>";

      html += '<div class="cx-card-diag">' +
        '<div class="cx-card-diag-title">' + ic("air") + " Mechanics and auscultation</div>" +
        '<div class="cx-physio-listen">' +
        "<div><strong>Breath sound:</strong> " + esc(String(res.breathSoundKind).replace(/_/g, " ")) + "<br>" +
        "<strong>Work of breathing:</strong> " + esc(res.workOfBreathing) + "<br>" +
        "<strong>Spirometry:</strong> FEV1 " + res.spirometry.fev1Pct + "% predicted, ratio " + res.spirometry.ratio +
        " (" + esc(res.spirometry.pattern) + ")</div>" +
        '<button type="button" class="cx-btn ' + (state.audioKind === res.audioKind ? "cx-btn--danger" : "cx-btn--primary") +
        '" data-act="cx-physio-play" data-id="' + esc(res.audioKind) + '">' +
        ic(state.audioKind === res.audioKind ? "stop" : "volume_up") + " " + (state.audioKind === res.audioKind ? "Stop" : "Listen") + "</button>" +
        "</div>" + signList("At the bedside", res.clinicalSigns) + "</div>";

      html += '<div class="cx-physio-nums">' +
        "<span><b>Minute vol</b> " + res.minuteVentilation + " L/min of " + res.minuteVentilationMax + " possible</span>" +
        "<span><b>Alveolar</b> " + res.alveolarVentilation + " L/min</span>" +
        "<span><b>VT</b> " + res.tidalVolume + " mL</span>" +
        "<span><b>EtCO2</b> " + res.etCO2 + " mmHg</span>" +
        "<span><b>Shunt</b> " + res.shuntFraction + "%</span>" +
        "<span><b>SvO2</b> " + res.svO2 + "%</span>" +
        "</div>";
    }

    html += '<div class="cx-physio-why"><div class="cx-synth-h">Why the numbers moved</div><ul class="cx-synth-list">';
    for (var e = 0; e < res.explain.length; e++) html += "<li>" + esc(res.explain[e]) + "</li>";
    html += "</ul></div>";
    return html;
  }

  function physioPresetHTML() {
    var P = PHYS();
    if (!P) return "";
    var list = P.presetsFor(state.physioMode === "resp" ? "resp" : "cvs"), opts = [];
    for (var i = 0; i < list.length; i++) opts.push({ id: list[i].id, label: list[i].label });
    var html = subBar("Start from a real patient", "cx-physio-preset", opts, state.physioPreset);
    var chosen = state.physioPreset ? P.preset(state.physioPreset) : null;
    if (chosen) html += '<div class="cx-physio-note">' + esc(chosen.note) + "</div>";
    return html;
  }

  function physioControlsHTML() {
    var html = "";
    if (state.physioMode === "cvs") {
      var c = state.physioCvs;
      html += '<div class="cx-sec"><div class="cx-sec-h">Haemodynamic variables</div>';
      html += slider("preload", "Preload (venous return)", c.preload, 30, 220, 5, c.preload + "%");
      html += slider("afterload", "Afterload (systemic vascular resistance)", c.afterload, 30, 220, 5, c.afterload + "%");
      html += slider("contractility", "Contractility (inotropy)", c.contractility, 15, 200, 5, c.contractility + "%");
      html += slider("heartRate", "Heart rate", c.heartRate, 30, 200, 2, c.heartRate + " bpm");
      html += subBar("Rhythm", "cx-physio-rhythm", [
        { id: "sinus", label: "Sinus" },
        { id: "afib", label: "Atrial fibrillation" },
        { id: "chb", label: "Complete heart block" }
      ], c.rhythm);
      html += subBar("Valve lesion", "cx-physio-valve", [
        { id: "none", label: "None" }, { id: "as", label: "Aortic stenosis" },
        { id: "ar", label: "Aortic regurgitation" }, { id: "ms", label: "Mitral stenosis" },
        { id: "mr", label: "Mitral regurgitation" }, { id: "tr", label: "Tricuspid regurgitation" }
      ], c.valve);
      if (c.valve !== "none") {
        html += subBar("Severity", "cx-physio-sev", [
          { id: "mild", label: "Mild" }, { id: "moderate", label: "Moderate" }, { id: "severe", label: "Severe" }
        ], c.severity || "moderate");
      }
      html += "</div>";
    } else {
      var r = state.physioResp;
      html += '<div class="cx-sec"><div class="cx-sec-h">Pulmonary and ventilatory variables</div>';
      html += slider("airwayResistance", "Airway resistance", r.airwayResistance, 0.5, 6.0, 0.1, r.airwayResistance.toFixed(1) + " cmH2O/L/s");
      html += slider("compliance", "Lung compliance", r.compliance, 0.2, 2.0, 0.05, r.compliance.toFixed(2) + " L/cmH2O");
      html += slider("deadSpaceFraction", "Dead space (VD/VT)", r.deadSpaceFraction, 0.1, 0.8, 0.01, Math.round(r.deadSpaceFraction * 100) + "%");
      html += slider("shuntFraction", "Shunt (Qs/Qt)", r.shuntFraction, 0, 0.6, 0.01, Math.round(r.shuntFraction * 100) + "%");
      html += slider("respiratoryDrive", "Central respiratory drive", r.respiratoryDrive, 0, 250, 5, r.respiratoryDrive + "%");
      html += slider("fiO2", "Inspired oxygen (FiO2)", r.fiO2, 0.21, 1.0, 0.01, Math.round(r.fiO2 * 100) + "%");
      html += slider("baseExcess", "Metabolic component (base excess)", r.baseExcess, -25, 20, 1, (r.baseExcess > 0 ? "+" : "") + r.baseExcess + " mmol/L");
      html += "</div>";
    }
    return html;
  }

  function physioReadout(param, value) {
    if (state.physioMode === "resp") {
      if (param === "airwayResistance") return value.toFixed(1) + " cmH2O/L/s";
      if (param === "compliance") return value.toFixed(2) + " L/cmH2O";
      if (param === "deadSpaceFraction" || param === "shuntFraction" || param === "fiO2") return Math.round(value * 100) + "%";
      if (param === "baseExcess") return (value > 0 ? "+" : "") + value + " mmol/L";
      return value + "%";
    }
    return param === "heartRate" ? value + " bpm" : value + "%";
  }

  function renderPhysiologySandbox(host) {
    if (!PHYS()) {
      host.innerHTML = header("Physiology sandbox", "Simulator") +
        emptyState("tune", "Simulator unavailable", "The physiology engine is still loading.");
      return;
    }
    host.innerHTML = header("Physiology sandbox", "Bedside haemodynamics and gas exchange") +
      chipBar("cx-physio-mode", [
        { id: "cvs", label: "Cardiovascular" }, { id: "resp", label: "Respiratory and ABG" }
      ], state.physioMode) +
      '<div id="cxPhysioPre">' + physioPresetHTML() + '</div>' +
      '<div id="cxPhysioOut">' + physioOutHTML() + "</div>" +
      physioControlsHTML() +
      '<div class="cx-disclaimer">A teaching model, not a patient. The numbers are internally consistent, not a substitute for a measured blood gas or an echocardiogram.</div>';

    if (window.SMD_CLINIX_WATCH && SMD_CLINIX_WATCH.publishPulse && state.physioMode === "cvs") {
      try {
        var r = physioResult().res;
        SMD_CLINIX_WATCH.publishPulse({
          rate: r.heartRate,
          rhythm: state.physioCvs.rhythm === "afib" ? "irregularly_irregular" : "regular",
          character: r.pulseCharacter,
          volume: r.pulsePressure > 60 ? "bounding" : (r.pulsePressure < 25 ? "thready" : "normal")
        });
      } catch (e) {}
    }
  }

  function applyPhysioPreset(id) {
    var P = PHYS(), pre = P && P.preset(id);
    if (!pre) return;
    state.physioPreset = id;
    var target = pre.mode === "resp" ? state.physioResp : state.physioCvs;
    for (var k in pre.params) {
      if (Object.prototype.hasOwnProperty.call(pre.params, k)) target[k] = pre.params[k];
    }
  }

  function setMode(m) {
    state.mode = (m === "pg" ? "pg" : "mbbs");
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem("smd_clinix_mode", state.mode);
      }
    } catch (e) {}
    haptic("tap");
    repaint();
  }

  /* ── screen: presentations (symptom-first library) ────────────────────────── */

  var PRESENTATIONS_LIST = [
    { id: "breathlessness", title: "Approach to the Breathless Patient", subtitle: "Acute vs chronic dyspnoea, red flags, and step-by-step diagnostic reasoning", icon: "air", estMinutes: 45 },
    { id: "chest_pain", title: "Approach to Acute Chest Pain", subtitle: "STEMI vs NSTEMI, Aortic Dissection, PE, Pneumothorax, and Esophageal Rupture", icon: "ecg_heart", estMinutes: 50 },
    { id: "acute_weakness", title: "Approach to Acute Neurological Deficit", subtitle: "Acute hemiplegia, paraplegia, quadriplegia, stroke vs mimics, neuroaxis localization", icon: "neurology", estMinutes: 50 },
    { id: "jaundice", title: "Approach to Jaundice and Liver Failure", subtitle: "Pre-hepatic, hepatocellular, and cholestatic jaundice, acute liver failure triage", icon: "water_drop", estMinutes: 45 },
    { id: "acute_abdomen", title: "Approach to the Acute Abdomen", subtitle: "Peritonitis, hollow viscus perforation, bowel obstruction, acute vascular ischemia", icon: "medical_services", estMinutes: 50 }
  ];

  function openPresentations() {
    state.loading = true;
    go("presentations");
  }

  function renderPresentations(host) {
    var html = header("Clinical presentations", "Start from the symptom, not the diagnosis", "cx-back");
    html += '<section class="cx-sec"><div class="cx-blurb cx-pres-blurb">Patients arrive with symptoms, not diagnoses. ' +
      'Each approach works in the same order: red flags, tempo, the features that discriminate, what you must not miss, then tests in tiers.</div>' +
      '<div class="cx-rows">';

    for (var i = 0; i < PRESENTATIONS_LIST.length; i++) {
      var p = PRESENTATIONS_LIST[i];
      html += '<button type="button" class="cx-row" data-act="cx-presentation" data-id="' + esc(p.id) + '">' +
        '<span class="cx-row-ic">' + ic(p.icon || "emergency") + '</span>' +
        '<span class="cx-row-txt"><span class="cx-row-t">' + esc(p.title) + '</span>' +
        '<span class="cx-row-s">' + esc(p.subtitle) + '</span>' +
        '<span class="cx-row-meta">' + esc(p.estMinutes) + ' min &middot; 7 clinical layers</span></span>' +
        ic("chevron_right") + '</button>';
    }
    html += '</div></section>';
    host.innerHTML = html;
  }

  function openPresentation(id) {
    state.presentationId = id;
    state.presentationTab = "redflags";
    state.loading = true;
    go("presentation");
    state.presentationBuilt = null;
    C().loadPresentation(id, isPro()).then(function (built) {
      if (state.presentationId !== id) return;
      state.loading = false;
      if (!built) {
        toast("Could not load this presentation");
        if (state.stack[state.stack.length - 1] === "presentation") back();
        return;
      }
      state.presentationBuilt = built;
      repaint();
    });
  }

  function renderPresentation(host) {
    var b = state.presentationBuilt;
    if (!b || !b.presentation || state.loading) {
      host.innerHTML = header("Presentation", "Loading...") + skeleton();
      return;
    }
    var p = b.presentation;
    var layers = p.layers || {};
    var tab = state.presentationTab || "redflags";

    var html = header(p.title, p.subtitle, "cx-back");

    // Action card: Present to Consultant. The text sits on top and the button runs the card's full width
    // underneath (owner 2026-12-16: it used to squeeze in beside the text as a four-line blob).
    html += '<div class="cx-sec"><div class="cx-present">' +
      '<div class="cx-present-top">' + ic("record_voice_over") + '<div class="cx-present-txt"><b>Present to Consultant</b>' +
      '<span>Ready for ward rounds or an exam presentation? Get the exact spoken script, and hear it read aloud.</span></div></div>' +
      '<button type="button" class="cx-btn cx-btn--primary cx-present-btn" data-act="cx-script-gen" data-id="' + esc(p.id) + '">' +
      ic("assignment") + '<span>Generate spoken script</span></button></div></div>';

    // Tabs
    var tabs = [
      { id: "redflags", label: "Red Flags & Vitals" },
      { id: "classify", label: "Classification" },
      { id: "discriminators", label: "Discriminators" },
      { id: "dontmiss", label: "Don't Miss" },
      { id: "investigations", label: "Investigations" },
      { id: "skills", label: "Skills & Pearls" }
    ];
    html += '<div class="cx-tabs" role="tablist" style="display:flex;overflow-x:auto;padding:0 16px;gap:6px;border-bottom:1px solid var(--cx-line);background:var(--cx-surface);">';
    for (var t = 0; t < tabs.length; t++) {
      var actv = tab === tabs[t].id;
      html += '<button type="button" class="cx-tab' + (actv ? " cx-tab--active" : "") + '" role="tab" aria-selected="' + actv + '" ' +
        'style="padding:10px 12px;font-size:13px;font-weight:700;border:0;background:transparent;border-bottom:2px solid ' +
        (actv ? "var(--cx-primary)" : "transparent") + ';color:' + (actv ? "var(--cx-primary)" : "var(--cx-muted)") + ';white-space:nowrap;cursor:pointer;" ' +
        'data-act="cx-pres-tab" data-id="' + esc(tabs[t].id) + '">' + esc(tabs[t].label) + '</button>';
    }
    html += '</div>';

    html += '<div class="cx-sec" style="padding-top:14px;">';

    if (tab === "redflags") {
      var rf = (layers.recognise && layers.recognise.redFlags) || [];
      html += '<div class="cx-sec-h" style="margin-left:0;">Life-Threatening Red Flags</div>';
      for (var r = 0; r < rf.length; r++) {
        html += '<div class="cx-pres-redflag">' + ic("warning") + '<span>' + esc(rf[r]) + '</span></div>';
      }
      var vp = (layers.recognise && layers.recognise.vitalsPriorities) || [];
      if (vp.length) {
        html += '<div class="cx-sec-h" style="margin-left:0;margin-top:16px;">Vitals & Bedside Triage Priorities</div>';
        for (var v = 0; v < vp.length; v++) {
          html += '<div class="cx-pres-step">' + ic("monitor_heart") + ' ' + esc(vp[v]) + '</div>';
        }
      }
    } else if (tab === "classify") {
      var cl = layers.classify || {};
      if (cl.tempo) {
        html += '<div class="cx-sec-h" style="margin-left:0;">Classification by Tempo</div>';
        for (var k in cl.tempo) {
          if (!Object.prototype.hasOwnProperty.call(cl.tempo, k)) continue;
          var label = k.replace(/_/g, " ").toUpperCase();
          html += '<div class="cx-pres-card"><div class="cx-pres-step-title">' + esc(label) + '</div><ul class="cx-qlist">';
          var items = cl.tempo[k];
          for (var j = 0; j < items.length; j++) html += '<li>' + esc(items[j]) + '</li>';
          html += '</ul></div>';
        }
      }
      var sysObj = cl.organSystems || cl.syndromes || cl.neuroaxis || cl.mechanism;
      if (sysObj) {
        html += '<div class="cx-sec-h" style="margin-left:0;margin-top:16px;">Etiological / Anatomical Breakdown</div>';
        for (var sk in sysObj) {
          if (!Object.prototype.hasOwnProperty.call(sysObj, sk)) continue;
          var sLabel = sk.replace(/_/g, " ").toUpperCase();
          html += '<div class="cx-pres-card"><div class="cx-pres-step-title">' + esc(sLabel) + '</div><ul class="cx-qlist">';
          var sItems = sysObj[sk];
          for (var sj = 0; sj < sItems.length; sj++) html += '<li>' + esc(sItems[sj]) + '</li>';
          html += '</ul></div>';
        }
      }
    } else if (tab === "discriminators") {
      var disc = layers.discriminators || [];
      html += '<div class="cx-sec-h" style="margin-left:0;">High-Yield Clinical Discriminators</div>';
      for (var d = 0; d < disc.length; d++) {
        html += '<div class="cx-pres-card">' +
          '<div style="font-weight:700;font-size:15px;color:var(--cx-primary);margin-bottom:6px;">' + esc(disc[d].title) + '</div>' +
          '<div style="font-size:14px;line-height:1.5;margin-bottom:8px;">' + esc(disc[d].finding) + '</div>' +
          '<div style="padding:8px 10px;background:var(--cx-warn-bg);border-radius:var(--cx-r-ctl);font-size:12.5px;color:var(--cx-warn);display:flex;align-items:center;gap:6px;">' +
          ic("lightbulb") + '<span><b>High-Yield Pearl:</b> ' + esc(disc[d].highYield) + '</span></div></div>';
      }
    } else if (tab === "dontmiss") {
      var dm = layers.dontMiss || [];
      html += '<div class="cx-sec-h" style="margin-left:0;">Emergency "Don\'t Miss" Diagnoses</div>';
      for (var m = 0; m < dm.length; m++) {
        html += '<div class="cx-pres-card" style="">' +
          '<div style="font-weight:800;font-size:16px;color:var(--cx-bad);margin-bottom:4px;">' + esc(dm[m].disease) + '</div>' +
          '<div style="font-size:13.5px;margin-bottom:6px;"><b>Clinical Clue:</b> ' + esc(dm[m].clue) + '</div>' +
          '<div style="font-size:13.5px;background:var(--cx-bad-bg);padding:8px 10px;border-radius:var(--cx-r-ctl);color:var(--cx-bad);line-height:1.45;">' +
          '<b>Immediate Action:</b> ' + esc(dm[m].action) + '</div></div>';
      }
    } else if (tab === "investigations") {
      var ix = layers.investigations || {};
      html += '<div class="cx-sec-h" style="margin-left:0;">Tiered Diagnostic Strategy</div>';
      var tiers = [
        { key: "step1_immediate", title: "Step 1: Immediate Bedside & Stat Orders", icon: "bolt" },
        { key: "step2_urgent", title: "Step 2: Urgent Labs & Imaging", icon: "timelapse" },
        { key: "step3_confirmatory", title: "Step 3: Confirmatory / Specialized Investigations", icon: "check_circle" }
      ];
      for (var ti = 0; ti < tiers.length; ti++) {
        var tList = ix[tiers[ti].key] || [];
        if (!tList.length) continue;
        html += '<div class="cx-pres-card"><div class="cx-pres-step-title">' + ic(tiers[ti].icon) + ' ' + esc(tiers[ti].title) + '</div>' +
          '<ul class="cx-qlist">';
        for (var tj = 0; tj < tList.length; tj++) html += '<li>' + esc(tList[tj]) + '</li>';
        html += '</ul></div>';
      }
    } else if (tab === "skills") {
      var skIds = layers.skills || [];
      html += '<div class="cx-sec-h" style="margin-left:0;">Linked Core Clinical Skills (The Atom)</div><div class="cx-rows">';
      for (var s = 0; s < skIds.length; s++) {
        var skObj = b.skills && b.skills[skIds[s]];
        var sTitle = (skObj && skObj.title) || prettySkill(skIds[s]);
        var sOneLine = (skObj && skObj.oneLine) || "Tap to practice this clinical skill";
        html += '<button type="button" class="cx-row" data-act="cx-skill" data-id="' + esc(skIds[s]) + '">' +
          '<span class="cx-row-ic">' + ic("touch_app") + '</span>' +
          '<span class="cx-row-txt"><span class="cx-row-t">' + esc(sTitle) + '</span>' +
          '<span class="cx-row-s">' + esc(sOneLine) + '</span></span>' +
          ic("chevron_right") + '</button>';
      }
      html += '</div>';

      var pearls = layers.examPearls || [];
      if (pearls.length) {
        html += '<div class="cx-sec-h" style="margin-left:0;margin-top:18px;">University Exam & Viva Pearls</div>';
        for (var pi = 0; pi < pearls.length; pi++) {
          html += '<div class="cx-pres-card" style="background:var(--cx-surface-2);">' +
            '<div style="font-weight:700;font-size:14px;color:var(--cx-teach);margin-bottom:4px;">' + esc(pearls[pi].topic) + '</div>' +
            '<div style="font-size:13.5px;line-height:1.5;">' + esc(pearls[pi].text) + '</div></div>';
        }
      }
    }

    html += '</div>';
    // Owner 2027-01-02: figures always last, never above the main parts.
    if (redrawFigsOn()) html += '<div class="cx-sec cx-redraw-sec"><div class="cx-redraw-slot" data-rf-key="' + esc(p.id) + '"></div></div>';
    host.innerHTML = html;
    wireRedrawSlot(host, p.id);
  }

  /* ── screen: spoken case presentation script ──────────────────────────────── */

  function generateScriptForPresentation(id) {
    var b = state.presentationBuilt;
    var p = (b && b.presentation) || {};
    var pid = id || (p && p.id) || "breathlessness";

    if (pid === "chest_pain") {
      return {
        title: "Spoken Case Presentation: Acute Chest Pain (ACS)",
        sections: [
          {
            heading: "1. Demographic Particulars & Chief Complaints",
            text: "Respectful greetings, Sir/Madam. I am presenting the case of Mr. Suresh Menon, a 58-year-old gentleman, bank branch manager, residing at Ernakulam, with no previous history of angina, who presented to the emergency triage with:\n" +
              "1. Severe crushing retrosternal chest pain radiating to left shoulder and jaw for 3 hours\n" +
              "2. Profuse cold sweating and nausea for 3 hours."
          },
          {
            heading: "2. History of Present Illness (HPI)",
            text: "The patient was in his usual state of health until 3 hours ago, when while at rest he developed sudden-onset, severe, retrosternal chest heaviness, described as an 'iron weight' pressing on the sternum (VAS 9/10). The pain radiated to the medial aspect of the left arm, left shoulder, and angle of the jaw. It was unprovoked and unrelieved by rest.\n\n" +
              "Negative History Rule-Outs: The pain is NOT pleuritic or posture-dependent (arguing against acute pericarditis). NO sudden tearing interscapular back pain or loss of pulse in either arm (arguing against Acute Aortic Dissection). NO sudden-onset breathlessness, hemoptysis, or unilateral calf swelling (arguing against acute pulmonary embolism). NO retrosternal burning related to food or relieved by antacids."
          },
          {
            heading: "3. Past, Personal & Drug History",
            text: "Past History: Known type 2 diabetes mellitus for 8 years on oral Metformin; hypertensive for 5 years on Telmisartan. No previous history of myocardial infarction or PCI.\n" +
              "Personal History: Non-smoker, non-alcoholic. Sedentary lifestyle, high occupational stress.\n" +
              "Drug History: Compliant with Metformin 500 mg BD and Telmisartan 40 mg OD. No known drug allergies."
          },
          {
            heading: "4. General Physical Examination",
            text: "Patient is anxious, distressed, clutching chest (Levine sign), pale and diaphoretic. Vitals: Pulse is 98 beats per minute, regular, normal volume, all peripheral pulses equally palpable, no radio-femoral delay. Blood pressure is 144/92 mmHg in both arms. Respiratory rate is 22 breaths per minute, abdomino-thoracic. SpO2 is 96% on room air. Capillary refill time is < 2 seconds.\n\n" +
              "General Survey: No pallor, icterus, cyanosis, clubbing, pedal edema, or lymphadenopathy. JVP is not elevated."
          },
          {
            heading: "5. Systemic Cardiovascular Examination",
            text: "Inspection & Palpation: Precordium is normal. Apex beat is in the 5th left intercostal space, midclavicular line, normal character. No thrills or left parasternal heave.\n" +
              "Percussion: Normal cardiac borders.\n" +
              "Auscultation: First and second heart sounds (S1, S2) heard normally. A fourth heart sound (S4 gallop) is present at the apex with the bell, indicating reduced LV compliance. No third heart sound. No murmurs (ruling out acute mitral regurgitation from papillary muscle dysfunction or VSR). No pericardial friction rub.\n" +
              "Respiratory System: Bilateral vesicular breath sounds with fine bibasilar inspiratory crackles (Killip Class II)."
          },
          {
            heading: "6. Summary & Problem Representation",
            text: "In summary, this is a 58-year-old gentleman, with known diabetes and hypertension, presenting with hyperacute onset crushing retrosternal chest pain, autonomic symptoms, S4 gallop, and bibasilar crackles, presenting within 3 hours of symptom onset, highly suggestive of an acute coronary syndrome."
          },
          {
            heading: "7. Provisional Diagnosis",
            text: "1. Anatomical: Left anterior descending (LAD) coronary artery distribution.\n" +
              "2. Etiological: Atherosclerotic plaque rupture with superimposed acute occlusive thrombus.\n" +
              "3. Functional / Severity: Acute ST-Elevation Myocardial Infarction (Killip Class II), presenting in the early window period (< 12 hours)."
          },
          {
            heading: "8. Bedside Plan of Management",
            text: "1. Immediate Emergency Antiplatelet & Anticoagulant Loading: Soluble Aspirin 325 mg chewed immediately + Ticagrelor 180 mg loading dose (or Clopidogrel 600 mg). High-intensity statin: Atorvastatin 80 mg.\n" +
              "2. Pain & Hemodynamic Stabilization: IV Fentanyl or Morphine titrated; Sublingual Nitroglycerin (with strict check that SBP > 100 mmHg and no RV infarction signs).\n" +
              "3. Revascularization Strategy: Immediate activation of Cath Lab for Primary Percutaneous Coronary Intervention (PPCI), target door-to-balloon time < 90 minutes. If Cath Lab not available within 120 minutes, immediate IV thrombolysis with Tenecteplase.\n" +
              "4. Bedside Monitoring & Telemetry: Continuous ECG rhythm monitoring for ventricular arrhythmias, serial hs-Troponin I, bedside echocardiogram for regional wall motion abnormalities (RWMA) and mechanical complications."
          }
        ]
      };
    }

    if (pid === "acute_weakness") {
      return {
        title: "Spoken Case Presentation: Acute Neurological Deficit (Stroke)",
        sections: [
          {
            heading: "1. Demographic Particulars & Chief Complaints",
            text: "Respectful greetings, Sir/Madam. I am presenting the case of Mrs. Savitri Devi, a 62-year-old lady, homemaker, residing in Vellore, who was brought to our emergency service with:\n" +
              "1. Sudden weakness of right upper and lower limbs for 2 hours\n" +
              "2. Inability to speak and deviation of mouth to left side for 2 hours."
          },
          {
            heading: "2. History of Present Illness (HPI)",
            text: "The patient was in her usual health until this morning at 07:30 AM when, while drinking tea, she dropped the cup from her right hand and slumped onto the chair. Family members noted complete inability to move the right arm and leg, inability to articulate words, and deviation of mouth to the left side. Last known normal was strictly verified as 07:15 AM today.\n\n" +
              "Negative History Rule-Outs: NO preceding headache, projectile vomiting, or neck stiffness (arguing against subarachnoid hemorrhage or acute raised ICP). NO history of generalized or focal seizures, post-ictal confusion, or tongue bite (arguing against Todd's palsy). NO history of fever or ear discharge. NO history of antecedent head trauma (arguing against chronic or acute subdural hematoma). NO history of fluctuating diplopia, sensory levels, or radicular pain."
          },
          {
            heading: "3. Past, Personal & Drug History",
            text: "Past History: Known hypertensive for 12 years; known chronic non-valvular atrial fibrillation for 3 years. History of ischemic heart disease 4 years ago. No previous history of stroke or TIA.\n" +
              "Personal History: Vegetarian, non-smoker, no history of substance use.\n" +
              "Drug History: Taking Amlodipine 5 mg OD and Digoxin 0.25 mg OD. Was prescribed oral anticoagulation (Rivaroxaban 20 mg) but discontinued it herself 4 months ago due to financial constraints."
          },
          {
            heading: "4. General Physical Examination",
            text: "Patient is conscious, alert, making eye contact, attempting to speak with grunting sounds (expressive dysphasia), obeying simple non-verbal commands. Vitals: Pulse is 112 beats per minute, irregularly irregular in rhythm, variable volume, pulse deficit of 18 bpm (consistent with atrial fibrillation). Blood pressure is 176/98 mmHg in right upper limb. Respiratory rate is 18 breaths per minute, regular. SpO2 is 98% on room air. Capillary blood glucose is 128 mg/dL (ruling out stroke-mimicking hypoglycemia).\n\n" +
              "General Survey: No carotid bruits. No peripheral markers of infective endocarditis (Osler nodes, Janeway lesions, splinter hemorrhages absent)."
          },
          {
            heading: "5. Systemic Neurological Examination",
            text: "Higher Mental Functions: Glasgow Coma Scale is E4 V3 M6 (13/15). Right-handed individual. Severe expressive (Broca's) aphasia with preserved comprehension of simple commands. No neglect.\n" +
              "Cranial Nerves: Right upper motor neuron (UMN) facial nerve palsy with flattening of right nasolabial fold and deviation of angle of mouth to left, with normal forehead wrinkling. Normal pupil reaction and extraocular movements.\n" +
              "Motor System: Bulk is symmetric. Tone is flaccid on right upper and lower limbs (hypotonia of acute shock stage). Power: Right upper limb 0/5, right lower limb 1/5; Left upper and lower limbs 5/5. Deep tendon reflexes: Biceps, triceps, supinator, knee, and ankle jerks are diminished on right (acute stage), brisk on left. Plantar response: Extensor (Babinski positive) on right, flexor on left.\n" +
              "Sensory System: Reduced sensation to pinprick over right hemibody.\n" +
              "Calculated NIHSS Score: 14 (Moderate-to-severe neurological deficit)."
          },
          {
            heading: "6. Summary & Problem Representation",
            text: "In summary, this is a 62-year-old lady with uncontrolled atrial fibrillation and poor anticoagulant compliance, presenting within 2 hours of hyperacute right hemiplegia, right UMN facial palsy, and Broca's aphasia, with an NIHSS score of 14, in the acute hyperacute stroke window."
          },
          {
            heading: "7. Provisional Diagnosis",
            text: "1. Anatomical / Vascular Localization: Left Middle Cerebral Artery (MCA) superior division territory, cortical motor strip and Broca's area.\n" +
              "2. Pathological / Etiological: Acute cardioembolic ischemic stroke secondary to non-valvular atrial fibrillation (TOAST classification: Cardioembolic).\n" +
              "3. Functional / Severity: Dense right hemiplegia and motor aphasia (NIHSS 14), within the 4.5-hour intravenous thrombolysis window."
          },
          {
            heading: "8. Bedside Plan of Management",
            text: "1. Emergency Neuroimaging: Immediate Non-Contrast Computed Tomography (NCCT) of the brain + CT angiography of head and neck vessels to exclude hemorrhage and evaluate for large vessel occlusion (LVO) of left M1/M2 MCA.\n" +
              "2. Revascularization Strategy: If NCCT shows no hemorrhage and ASPECTS score is > 6, initiate intravenous thrombolysis with Tenecteplase 0.25 mg/kg (or Alteplase 0.9 mg/kg) within the 4.5-hour therapeutic window. Prepare for mechanical thrombectomy if LVO is confirmed.\n" +
              "3. Blood Pressure Management: Maintain BP < 185/110 mmHg prior to thrombolysis (using IV Labetalol or Nicardipine) and < 180/105 mmHg for 24 hours post-thrombolysis.\n" +
              "4. Supportive & Stroke Unit Care: Strict NPO until formal swallow screen (prevent aspiration pneumonia); target normoglycemia (140-180 mg/dL), normothermia, and DVT prophylaxis after 24-hour follow-up scan."
          }
        ]
      };
    }

    if (pid === "jaundice") {
      return {
        title: "Spoken Case Presentation: Jaundice & Hepatobiliary Disease",
        sections: [
          {
            heading: "1. Demographic Particulars & Chief Complaints",
            text: "Respectful greetings, Sir/Madam. I am presenting the case of Mr. Prakash Rao, a 46-year-old gentleman, accountant, resident of Hubli, who presented with:\n" +
              "1. Yellowish discoloration of eyes and dark high-colored urine for 3 weeks\n" +
              "2. Severe colicky pain in right upper abdomen for 2 days\n" +
              "3. High-grade fever with chills and rigors for 2 days."
          },
          {
            heading: "2. History of Present Illness (HPI)",
            text: "The patient was well until 3 weeks ago when he noticed progressive yellowing of the sclera, accompanied by high-colored dark urine and pale, clay-colored stools. He developed intense generalized pruritus, most prominent on palms and soles. For the past 2 days, he developed severe, episodic, gripping pain in the right hypochondrium radiating to the right inferior scapular angle, accompanied by fever with shaking chills.\n\n" +
              "Negative History Rule-Outs: NO prodromal anorexia, aversion to smoking, or viral prodrome (arguing against acute viral hepatitis). NO history of massive alcohol consumption. NO history of abdominal distension, hematemesis, melena, or altered sleep-wake cycle (arguing against decompensated cirrhosis with portal hypertension). NO history of unprovoked progressive painless jaundice or significant cachexia (arguing against periampullary carcinoma)."
          },
          {
            heading: "3. Past, Personal & Drug History",
            text: "Past History: History of recurrent post-prandial fatty food intolerance and dyspepsia for 2 years. No previous jaundice, blood transfusions, or surgeries.\n" +
              "Personal History: Non-alcoholic, non-smoker, vegetarian diet.\n" +
              "Drug History: Taking over-the-counter antacids; no history of hepatotoxic drug intake, herbal supplements, or ATT."
          },
          {
            heading: "4. General Physical Examination",
            text: "Patient is conscious, febrile (102.4 F), visibly deeply jaundiced, in moderate painful distress. Vitals: Pulse is 108 beats per minute, regular, full volume. Blood pressure is 114/72 mmHg. Respiratory rate is 20 breaths per minute. SpO2 is 98% on room air.\n\n" +
              "General Survey: Deep greenish-yellow icterus on sclera, under-surface of tongue, and soft palate. Multiple linear excoriations (scratch marks) on both forearms and abdomen. No pallor, cyanosis, clubbing, or pedal edema. No peripheral stigmata of chronic liver disease (spider angiomas, palmar erythema, dupuytren contracture, gynecomastia are all absent)."
          },
          {
            heading: "5. Systemic Abdominal & Hepatobiliary Examination",
            text: "Inspection: Abdomen is flat, moves symmetrically with respiration. Umbilicus is central and inverted. No dilated veins or visible caput medusae.\n" +
              "Palpation: Abdomen is soft. Marked tenderness in the right hypochondrium and epigastrium. Positive Murphy sign. Liver is palpable 2 cm below right costal margin, tender, smooth surface, firm edge. Courvoisier Sign: Gallbladder is NOT palpable (consistent with fibrotic shrunken gallbladder from recurrent calculous cholecystitis obstructing the CBD). Spleen is not palpable.\n" +
              "Percussion: Liver span is 13 cm. No shifting dullness or fluid thrill (no ascites).\n" +
              "Auscultation: Normal bowel sounds present. No hepatic or arterial bruits."
          },
          {
            heading: "6. Summary & Problem Representation",
            text: "In summary, this is a 46-year-old gentleman presenting with a 3-week history of obstructive jaundice (pruritus, dark urine, acholic stools), now complicated by the acute onset of Charcot's triad (right upper quadrant pain, jaundice, and high-grade fever with rigors), indicating acute ascending cholangitis secondary to choledocholithiasis."
          },
          {
            heading: "7. Provisional Diagnosis",
            text: "1. Anatomical: Extrahepatic biliary tree, common bile duct (CBD).\n" +
              "2. Etiological: Choledocholithiasis (secondary CBD stone from chronic cholelithiasis).\n" +
              "3. Functional / Complications: Acute ascending calculous cholangitis (Charcot's triad) with severe obstructive cholestasis."
          },
          {
            heading: "8. Bedside Plan of Management",
            text: "1. Emergency Sepsis Resuscitation: Immediate IV fluid resuscitation with balanced crystalloids; blood cultures drawn before starting antibiotics.\n" +
              "2. Broad-Spectrum Intravenous Antibiotics: IV Piperacillin-Tazobactam 4.5 g q6h (or Ceftriaxone + Metronidazole) covering biliary enteric gram-negative bacilli and anaerobes.\n" +
              "3. Diagnostic Imaging: Urgent high-resolution USG Abdomen & pelvis (to confirm dilated CBD > 8 mm, identify intraductal calculus, and assess gallbladder wall thickening) followed by MRCP.\n" +
              "4. Urgent Biliary Decompression: Emergent Endoscopic Retrograde Cholangiopancreatography (ERCP) with endoscopic biliary sphincterotomy, stone extraction, and stent placement within 24-48 hours. If ERCP fails or unavailable, Percutaneous Transhepatic Biliary Drainage (PTBD)."
          }
        ]
      };
    }

    if (pid === "acute_abdomen") {
      return {
        title: "Spoken Case Presentation: Acute Abdomen (Appendicitis)",
        sections: [
          {
            heading: "1. Demographic Particulars & Chief Complaints",
            text: "Respectful greetings, Sir/Madam. I am presenting the case of Mr. Amit Verma, a 24-year-old gentleman, postgraduate student, residing in Bangalore, who presented with:\n" +
              "1. Pain in the abdomen for 24 hours\n" +
              "2. Anorexia and two episodes of vomiting for 18 hours\n" +
              "3. Low-grade fever for 12 hours."
          },
          {
            heading: "2. History of Present Illness (HPI)",
            text: "The patient was in normal health until yesterday morning when he developed dull, aching, poorly localized periumbilical pain. After approximately 8 hours, the pain shifted and localized sharply to the right iliac fossa (Murphy's classic triad of symptoms). The pain is constant, exacerbated by coughing, walking, and sudden movements, and relieved slightly by lying still with right hip flexed. He experienced total loss of appetite (hamburger sign positive) followed by two episodes of non-bilious vomiting.\n\n" +
              "Negative History Rule-Outs: NO severe burning micturition, gross hematuria, or pain radiating to the groin/testis (arguing against right ureteric calculus). NO profuse watery diarrhea or bloody stools (arguing against acute gastroenteritis or inflammatory bowel disease). NO severe upper abdominal pain radiating through to the mid-back (arguing against acute pancreatitis). NO history of previous abdominal surgery (ruling out adhesive bowel obstruction)."
          },
          {
            heading: "3. Past, Personal & Drug History",
            text: "Past History: No history of major medical illnesses, diabetes, or hypertension. No history of recurrent abdominal pain.\n" +
              "Personal History: Non-smoker, non-alcoholic. Bowel movements were normal prior to the onset of illness.\n" +
              "Drug History: Took an over-the-counter paracetamol tablet 12 hours ago with minimal relief. No known drug allergies."
          },
          {
            heading: "4. General Physical Examination",
            text: "Patient is conscious, alert, oriented, lying still in supine position with the right thigh slightly flexed to relieve peritoneal tension. Vitals: Pulse is 96 beats per minute, regular, normal volume. Blood pressure is 120/78 mmHg. Temperature is 99.6 F (low-grade pyrexia). Respiratory rate is 18 breaths per minute, predominantly thoracic due to peritoneal guarding.\n\n" +
              "General Survey: Tongue is dry with mild furring. No pallor, icterus, cyanosis, clubbing, or pedal edema. No supraclavicular lymphadenopathy."
          },
          {
            heading: "5. Systemic Surgical & Abdominal Examination",
            text: "Inspection: Abdomen is flat, moves with respiration, but movement is visibly restricted in the right lower quadrant. No visible peristalsis, distension, scars, or cough impulses at hernial orifices.\n" +
              "Palpation: Point of maximum tenderness is at McBurney's point (junction of lateral 1/3 and medial 2/3 of line from ASIS to umbilicus). Involuntary localized muscle guarding and cutaneous hyperesthesia (Sherren's triangle) in right iliac fossa. Rebound tenderness (Blumberg's sign) is positive. Rovsing's sign is positive (pressure in left iliac fossa elicits pain in right iliac fossa). Psoas sign is positive (pain on hyperextension of right hip). Obturator sign is positive on internal rotation of flexed right hip.\n" +
              "Percussion: Percussion tenderness over right iliac fossa. Normal liver dullness preserved (no pneumoperitoneum).\n" +
              "Auscultation: Hypoactive bowel sounds in all four quadrants.\n" +
              "Digital Rectal Examination: Tenderness localized to the right pelvic peritoneum.\n" +
              "Alvarado Score: 9 out of 10 (Highly predictive of acute appendicitis)."
          },
          {
            heading: "6. Summary & Problem Representation",
            text: "In summary, this is a 24-year-old young man presenting with the classic sequence of visceral periumbilical pain shifting to somatic right iliac fossa pain over 24 hours, anorexia, nausea, fever, McBurney's point tenderness with localized guarding, rebound tenderness, and an Alvarado score of 9, consistent with acute appendicitis."
          },
          {
            heading: "7. Provisional Diagnosis",
            text: "1. Anatomical: Vermiform appendix in the retrocecal / pelvic position.\n" +
              "2. Etiological: Acute luminal obstruction by a fecalith / lymphoid hyperplasia with bacterial superinfection.\n" +
              "3. Functional / Stage: Acute suppurative appendicitis approaching gangrenous perforation."
          },
          {
            heading: "8. Bedside Plan of Management",
            text: "1. Immediate Preoperative Preparation: Keep strictly NPO (nil per os); establish wide-bore IV access; initiate IV fluid resuscitation with Ringer's Lactate to replace deficit.\n" +
              "2. Preoperative Antimicrobial Prophylaxis: IV Ceftriaxone 1 g + IV Metronidazole 500 mg 30-60 minutes prior to surgical incision.\n" +
              "3. Analgesia: IV Paracetamol and titrated opioid analgesia (proven safe without masking peritoneal signs).\n" +
              "4. Surgical Intervention: Emergency Laparoscopic Appendectomy (or open appendectomy via McBurney's / Lanz incision), with peritoneal washout if perforation or localized peritonitis is identified intraoperatively."
          }
        ]
      };
    }

    // Default: Respiratory / Breathlessness (matches test expectations exactly)
    return {
      title: "Spoken Case Presentation: " + (p.title || "Approach to the Breathless Patient"),
      sections: [
        {
          heading: "1. Demographic Particulars & Chief Complaints",
          text: "Respectful greetings, Sir/Madam. I am presenting the case of Mr. Ramesh Kumar, a 54-year-old gentleman, farmer by occupation, resident of Belgaum, who presented to our medical outpatient department with chief complaints of:\n" +
            "1. Breathlessness on exertion for the past 6 months, worsening since the last 5 days\n" +
            "2. Cough with expectoration for the past 2 months\n" +
            "3. Swelling over both lower limbs for the past 2 weeks."
        },
        {
          heading: "2. History of Present Illness (HPI)",
          text: "The patient was reasonably asymptomatic 6 months ago, when he first noticed breathlessness. The onset was insidious, initially mMRC Grade 1, progressing over 6 months to mMRC Grade 3. For the last 5 days, breathlessness acutely worsened to mMRC Grade 4 following a febrile upper respiratory illness.\n\n" +
            "Negative History Rule-Outs: There is NO history of orthopnoea or paroxysmal nocturnal dyspnoea. NO history of crushing retrosternal chest pain or syncope (arguing against acute coronary syndrome or critical aortic stenosis). NO history of haemoptysis, evening rise of temperature, drenching night sweats, or significant weight loss (arguing against pulmonary tuberculosis or malignancy). NO history of calf pain, prolonged immobilisation, or previous deep vein thrombosis (arguing against acute pulmonary embolism)."
        },
        {
          heading: "3. Past, Personal & Drug History",
          text: "Past History: Patient has a 10-year history of chronic productive cough, previously treated as chronic bronchitis. No history of diabetes, hypertension, or ischemic heart disease.\n" +
            "Personal History: Patient has a 25 pack-year smoking history (Smoking index: 500), stopped 1 year ago. No alcohol consumption. Bowel and bladder habits are regular.\n" +
            "Drug History: Taking inhaled salbutamol occasionally with incomplete relief. No known drug allergies."
        },
        {
          heading: "4. General Physical Examination",
          text: "Patient is conscious, alert, cooperative, sitting upright in bed with audible expiratory wheeze. Vitals: Pulse is 104 beats per minute, regular, normal volume and character. Blood pressure is 126/82 mmHg in right upper limb in supine posture. Respiratory rate is 28 breaths per minute, abdomino-thoracic with pursed-lip breathing and accessory muscle use. SpO2 is 89% on room air. Temperature is 98.4 F.\n\n" +
            "General Survey: Mild central cyanosis is noted on the ventral surface of the tongue. Grade 2 bilateral pitting pedal edema extending up to the lower third of the shins. No pallor, icterus, clubbing, or generalised lymphadenopathy. JVP is elevated 4 cm above the sternal angle at 45 degrees with prominent 'a' waves."
        },
        {
          heading: "5. Systemic Respiratory Examination",
          text: "Inspection: Barrel-shaped chest with increased anteroposterior diameter. Trachea is central with reduced cricosternal distance (2 fingerbreadths). Bilateral chest expansion is symmetrically reduced (2 cm).\n" +
            "Palpation: Apex beat is palpable in the epigastrium (suggesting RV heave). Tactile vocal fremitus is symmetrically decreased over all lung zones.\n" +
            "Percussion: Hyperresonant percussion note bilaterally with obliteration of cardiac dullness and lower border of liver pushed down to 7th intercostal space.\n" +
            "Auscultation: Vesicular breath sounds with prolonged expiration. Polyphonic expiratory wheezes heard throughout both hemithoraces. Bilateral early inspiratory coarse crackles at the bases which do not clear with coughing. Vocal resonance is symmetrically decreased."
        },
        {
          heading: "6. Summary & Problem Representation",
          text: "In summary, this is a 54-year-old gentleman, chronic heavy smoker with a 6-month history of progressive dyspnoea and chronic cough, presenting with an acute exacerbation, hypoxemia, hyperinflated chest, polyphonic wheezing, and physical signs of secondary pulmonary hypertension and right ventricular failure (cor pulmonale)."
        },
        {
          heading: "7. Provisional Diagnosis",
          text: "1. Anatomical: Chronic obstructive pulmonary disease (COPD) involving airways and lung parenchyma.\n" +
            "2. Etiological: Tobacco-smoke induced chronic obstructive bronchitis with emphysema.\n" +
            "3. Functional / Severity: Acute Exacerbation of COPD (Anthonisen Type 1), with Cor Pulmonale and decompensated right heart failure, in Type 2 respiratory failure."
        },
        {
          heading: "8. Bedside Plan of Management",
          text: "1. Immediate Stabilization: Controlled supplemental oxygen via Venturi mask (target SpO2 strictly 88-92% to prevent loss of hypoxic ventilatory drive). Upright positioning.\n" +
            "2. Nebulization: Nebulized short-acting beta-2 agonist (Salbutamol 2.5 mg) + anticholinergic (Ipratropium 500 mcg) via air-driven nebulizer.\n" +
            "3. Systemic Corticosteroids: Oral Prednisolone 40 mg daily for 5 days.\n" +
            "4. Immediate Investigations: Arterial Blood Gas (ABG) to assess PaCO2 and pH; 12-lead ECG (P-pulmonale, RV strain); Erect Chest Radiograph (hyperinflation, rule out pneumothorax or consolidation); CBC, CRP, and renal function panel."
        }
      ]
    };
  }

  function openScript(id) {
    state.scriptData = generateScriptForPresentation(id);
    scriptVoiceStop();
    try { if (window.SMD_SPEAK && SMD_SPEAK.load) SMD_SPEAK.load(); } catch (e) {}   // the voice file is ready by the Read aloud tap
    go("script");
  }

  /* Read aloud uses PrepNucleus Voice mode's reader (owner 2026-12-16): SMD_SPEAK.say(..., { natural: true }) waits for the
     on-device Phonon voice (a first download shows "Getting the natural voice", one time, 65 MB, then it works offline),
     shapes the text like the lessons do, and falls back to the phone's own voice only when Phonon cannot run here.
     Nothing leaves the phone. The whole script is read, not the first 1500 characters. */
  function scriptText(sd) {
    var out = [];
    if (sd && sd.sections) for (var i = 0; i < sd.sections.length; i++) out.push(String(sd.sections[i].heading || "").replace(/^\d+\.\s*/, "") + ". " + sd.sections[i].text);
    return out.join("\n\n");
  }
  function scriptVoiceStop() {
    if (!state.scriptVoice) return;
    state.scriptVoice = null; state.scriptVoiceDl = null;
    try { if (window.SMD_SPEAK) SMD_SPEAK.stop(); } catch (e) {}
  }
  function scriptVoicePaint() {
    var root = document.getElementById("clinixRoot"); if (!root) return;
    var btn = root.querySelector('[data-act="cx-script-read"]'), dl = root.querySelector(".cx-script-dl");
    var on = !!state.scriptVoice, pct = state.scriptVoiceDl;
    if (btn) { btn.setAttribute("aria-pressed", String(on)); btn.innerHTML = ic(on ? "stop_circle" : "record_voice_over") + "<span>" + (on ? "Stop reading" : "Read aloud") + "</span>"; }
    if (dl) {
      dl.hidden = pct == null;
      var fill = dl.querySelector(".cx-script-dl-fill"), t = dl.querySelector(".cx-script-dl-pct");
      if (fill) fill.style.width = Math.round((pct || 0) * 100) + "%";
      if (t) t.textContent = Math.round((pct || 0) * 100) + "%";
    }
  }
  function scriptReadToggle() {
    var SP = window.SMD_SPEAK;
    if (state.scriptVoice) { scriptVoiceStop(); scriptVoicePaint(); return; }
    if (!SP) { toast("Reading aloud is not available on this device"); return; }
    var txt = scriptText(state.scriptData); if (!txt) return;
    var run = {}; state.scriptVoice = run; state.scriptVoiceDl = null;
    SP.unlock();   // inside the tap: iOS lets audio start only from a tap
    scriptVoicePaint();
    SP.say(txt, { natural: true, rate: 0.95, onProgress: function (p) { if (state.scriptVoice !== run) return; state.scriptVoiceDl = p; scriptVoicePaint(); } })
      .then(function () { if (state.scriptVoice === run) { state.scriptVoice = null; state.scriptVoiceDl = null; scriptVoicePaint(); } },
        function () { if (state.scriptVoice === run) { state.scriptVoice = null; state.scriptVoiceDl = null; scriptVoicePaint(); toast("Reading aloud is not available on this device"); } });
  }

  function renderScript(host) {
    var sd = state.scriptData;
    if (!sd) { host.innerHTML = header("Presentation Script") + emptyState("error", "No script available", "Select a case or presentation first."); return; }

    var html = header(sd.title, "Formal spoken presentation for examiners & ward rounds", "cx-back");

    var reading = !!state.scriptVoice, pct = state.scriptVoiceDl;
    html += '<div class="cx-script-bar">' +
      '<button type="button" class="cx-btn cx-btn--primary cx-present-btn" data-act="cx-script-copy">' + ic("content_copy") + '<span>Copy script</span></button>' +
      '<button type="button" class="cx-btn cx-btn--ghost cx-present-btn" aria-pressed="' + reading + '" data-act="cx-script-read">' + ic(reading ? "stop_circle" : "record_voice_over") + '<span>' + (reading ? "Stop reading" : "Read aloud") + '</span></button>' +
      '</div>' +
      // First use only: the one-time natural voice download, as in PrepNucleus Voice mode.
      '<div class="cx-script-dl" role="status"' + (pct == null ? " hidden" : "") + '><div class="cx-script-dl-t"><b>Getting the natural voice</b>' +
      '<span>One time, 65 MB. Reading starts when it is ready. <span class="cx-script-dl-pct">' + Math.round((pct || 0) * 100) + '%</span></span></div>' +
      '<div class="cx-script-dl-bar"><div class="cx-script-dl-fill" style="width:' + Math.round((pct || 0) * 100) + '%"></div></div></div>';

    html += '<div class="cx-script-box">';
    for (var i = 0; i < sd.sections.length; i++) {
      var s = sd.sections[i];
      html += '<div class="cx-script-sec">' +
        '<div class="cx-script-h">' + esc(s.heading) + '</div>' +
        '<div class="cx-script-body">' + esc(s.text).replace(/\n/g, "<br>") + '</div>' +
        '</div>';
    }
    html += '</div>';

    html += '<div class="cx-nav" style="padding:0 16px 20px;"><button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-back">Back to Presentation</button></div>';
    host.innerHTML = html;
  }

  /* ── screen: ABG Simulator & Interpretation Engine ────────────────────────── */

  var ABG_PRESETS = {
    dka: { name: "DKA (High AG Acidosis)", ph: 7.15, paco2: 20, hco3: 7, na: 135, cl: 98, alb: 4.0 },
    diarrhea: { name: "Severe Diarrhea (Normal AG)", ph: 7.24, paco2: 26, hco3: 11, na: 140, cl: 118, alb: 4.0 },
    asthma: { name: "Acute Severe Asthma (Resp Acidosis)", ph: 7.25, paco2: 60, hco3: 26, na: 140, cl: 102, alb: 4.0 },
    panic: { name: "Hyperventilation (Resp Alkalosis)", ph: 7.55, paco2: 24, hco3: 21, na: 140, cl: 104, alb: 4.0 },
    vomiting: { name: "Severe Vomiting (Met Alkalosis)", ph: 7.52, paco2: 48, hco3: 38, na: 138, cl: 88, alb: 4.0 },
    triple: { name: "Triple Mixed Disorder", ph: 7.40, paco2: 40, hco3: 24, na: 145, cl: 95, alb: 4.0 }
  };

  function openAbg() {
    go("abg");
  }

  function solveAbg(vals) {
    var ph = vals.ph || 7.40;
    var paco2 = vals.paco2 || 40;
    var hco3 = vals.hco3 || 24;
    var na = vals.na || 140;
    var cl = vals.cl || 102;
    var alb = vals.alb || 4.0;

    var stateStr = ph < 7.35 ? "Acidemia" : ph > 7.45 ? "Alkalemia" : "Normal pH";

    var primary = "Normal acid-base balance";
    if (ph < 7.35) {
      if (paco2 > 45 && hco3 < 22) primary = "Combined Respiratory & Metabolic Acidosis";
      else if (paco2 > 45) primary = "Primary Respiratory Acidosis";
      else if (hco3 < 22) primary = "Primary Metabolic Acidosis";
      else primary = "Acidemia with mixed compensation";
    } else if (ph > 7.45) {
      if (paco2 < 35 && hco3 > 26) primary = "Combined Respiratory & Metabolic Alkalosis";
      else if (paco2 < 35) primary = "Primary Respiratory Alkalosis";
      else if (hco3 > 26) primary = "Primary Metabolic Alkalosis";
      else primary = "Alkalemia with mixed compensation";
    } else {
      if (paco2 > 45 && hco3 > 26) primary = "Compensated Respiratory Acidosis or Metabolic Alkalosis";
      else if (paco2 < 35 && hco3 < 22) primary = "Compensated Respiratory Alkalosis or Metabolic Acidosis";
    }

    var ag = na - (cl + hco3);
    var corrAg = ag + (2.5 * (4.0 - alb));
    var agState = corrAg > 14 ? "High Anion Gap (HAGMA)" : corrAg < 8 ? "Low Anion Gap" : "Normal Anion Gap (NAGMA)";

    var compStr = "";
    if (primary.indexOf("Metabolic Acidosis") >= 0) {
      var expPaco2 = (1.5 * hco3) + 8;
      var minP = expPaco2 - 2, maxP = expPaco2 + 2;
      if (paco2 < minP) compStr = "Concomitant Respiratory Alkalosis (PaCO2 " + paco2 + " < expected " + minP.toFixed(1) + "–" + maxP.toFixed(1) + ")";
      else if (paco2 > maxP) compStr = "Concomitant Respiratory Acidosis (PaCO2 " + paco2 + " > expected " + minP.toFixed(1) + "–" + maxP.toFixed(1) + ")";
      else compStr = "Appropriate Respiratory Compensation by Winter's Formula (expected PaCO2 " + minP.toFixed(1) + "–" + maxP.toFixed(1) + ")";
    } else if (primary.indexOf("Respiratory Acidosis") >= 0) {
      var deltaP = paco2 - 40;
      var expAcuteHco3 = 24 + (deltaP * 0.1);
      var expChronicHco3 = 24 + (deltaP * 0.35);
      compStr = "Acute compensation expects HCO3 ~" + expAcuteHco3.toFixed(1) + "; Chronic compensation expects HCO3 ~" + expChronicHco3.toFixed(1);
    }

    var deltaStr = "";
    if (corrAg > 12 && (24 - hco3) > 0) {
      var deltaRatio = (corrAg - 12) / (24 - hco3);
      if (deltaRatio < 0.8) deltaStr = "Delta Ratio = " + deltaRatio.toFixed(2) + " (< 0.8: Mixed HAGMA + Normal Anion Gap Metabolic Acidosis)";
      else if (deltaRatio > 2.0) deltaStr = "Delta Ratio = " + deltaRatio.toFixed(2) + " (> 2.0: Mixed HAGMA + Pre-existing Metabolic Alkalosis)";
      else deltaStr = "Delta Ratio = " + deltaRatio.toFixed(2) + " (0.8–2.0: Pure High Anion Gap Metabolic Acidosis)";
    }

    return {
      ph: ph, paco2: paco2, hco3: hco3, na: na, cl: cl, alb: alb,
      stateStr: stateStr, primary: primary, ag: ag, corrAg: corrAg,
      agState: agState, compStr: compStr, deltaStr: deltaStr
    };
  }

  function renderAbg(host) {
    var v = state.abgValues;
    var sol = solveAbg(v);

    var html = header("ABG simulator", "Six steps, with Winter's formula and the delta ratio", "cx-back");

    html += '<div class="cx-sec"><div class="cx-sec-h" style="margin-left:0;">Start from a case</div>' +
      '<div class="cx-abg-presets">';
    for (var k in ABG_PRESETS) {
      html += '<button type="button" class="cx-chip cx-abg-preset" data-act="cx-abg-preset" data-id="' + esc(k) + '">' +
        esc(ABG_PRESETS[k].name) + '</button>';
    }
    html += '</div></div>';

    html += '<div class="cx-abg-box">' +
      '<div class="cx-sec-h no-druglink" style="margin-left:0;margin-top:0;">Blood gas and electrolytes</div>' +
      '<div class="cx-abg-grid">' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">pH (7.35–7.45)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgPh" step="0.01" value="' + sol.ph + '"></div>' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">PaCO₂ mmHg (35–45)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgPaco2" step="1" value="' + sol.paco2 + '"></div>' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">HCO₃⁻ mEq/L (22–26)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgHco3" step="1" value="' + sol.hco3 + '"></div>' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">Na⁺ mEq/L (135–145)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgNa" step="1" value="' + sol.na + '"></div>' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">Cl⁻ mEq/L (96–106)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgCl" step="1" value="' + sol.cl + '"></div>' +
        '<div class="cx-abg-input-wrap"><span class="cx-abg-label">Albumin g/dL (4.0)</span>' +
          '<input type="number" class="cx-abg-input" id="cxAbgAlb" step="0.1" value="' + sol.alb + '"></div>' +
      '</div>' +
      '<button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-abg-calc">' + ic("calculate") + ' Interpret</button>' +

      '<div class="cx-abg-verdict">' +
        '<div class="cx-abg-verdict-title">' + esc(sol.primary) + '</div>' +
        '<div class="cx-abg-verdict-step"><b>Step 1 (pH):</b> ' + esc(sol.stateStr) + ' (pH ' + sol.ph.toFixed(2) + ')</div>' +
        '<div class="cx-abg-verdict-step"><b>Step 2 (Anion Gap):</b> AG = ' + sol.ag.toFixed(1) + ' mEq/L &middot; Albumin-Corrected AG = <b>' + sol.corrAg.toFixed(1) + ' mEq/L</b> (' + esc(sol.agState) + ')</div>' +
        (sol.compStr ? '<div class="cx-abg-verdict-step"><b>Step 3 (Compensation):</b> ' + esc(sol.compStr) + '</div>' : '') +
        (sol.deltaStr ? '<div class="cx-abg-verdict-step"><b>Step 4 (Delta-Delta):</b> ' + esc(sol.deltaStr) + '</div>' : '') +
      '</div></div>';

    host.innerHTML = html;
  }

  /* ── screen: spotter arena ────────────────────────────────────────────────── */

  var SPOTTER_QUESTIONS = [
    {
      q: "A 42-year-old female presents with breathlessness. The jugular venous pulse shows giant, prominent 'a' waves. Which condition is the most likely cause?",
      opts: ["Tricuspid Regurgitation", "Tricuspid Stenosis / Severe Pulmonary HTN", "Constrictive Pericarditis", "Atrial Fibrillation"],
      correct: 1,
      why: "Giant 'a' waves occur when the right atrium contracts forcefully against an increased resistance (stenosed tricuspid valve or high pulmonary arterial pressure). Cannon 'a' waves occur in complete heart block when RA contracts against a closed tricuspid valve."
    },
    {
      q: "In an acute right-sided hemiplegia, the patient can wrinkle their forehead symmetrically when looking up, but cannot smile on the right side. Where is the lesion?",
      opts: ["Right Facial Nerve at stylomastoid foramen", "Left Corticobulbar Tract (Upper Motor Neuron)", "Right Pontine Facial Nucleus", "Cerebellopontine angle"],
      correct: 1,
      why: "The frontalis muscle receives bilateral corticobulbar innervation. Supranuclear / UMN lesions spare the forehead. Lower Motor Neuron lesions paralyze the entire hemiface including the forehead."
    },
    {
      q: "A 65-year-old male has a harsh crescendo-decrescendo ejection systolic murmur loudest in the right 2nd intercostal space. To which site does this murmur classically radiate?",
      opts: ["Left Axilla", "Bilateral Carotid Arteries", "Epigastrium", "Left Scapular angle"],
      correct: 1,
      why: "The harsh ejection systolic murmur of Aortic Stenosis radiates along the direction of high-velocity jet flow into both carotid arteries."
    },
    {
      q: "During abdominal examination, shifting dullness requires approximately how much free peritoneal fluid to be clinically detectable at the bedside?",
      opts: ["100–200 mL", "500 mL", "1500 mL", "5000 mL"],
      correct: 2,
      why: "Shifting dullness requires at least 1500 mL of fluid to shift reliably with gravity. Smaller volumes (< 1500 mL) require ultrasound for reliable detection."
    },
    {
      q: "On pupillary examination, the pupils are small and irregular. They constrict briskly to accommodation but do NOT react to direct or consensual light. What is this sign?",
      opts: ["Horner's syndrome", "Argyll Robertson Pupil", "Adie's tonic pupil", "Marcus Gunn pupil"],
      correct: 1,
      why: "Light-near dissociation in Argyll Robertson pupil is classically caused by neurosyphilis affecting the midbrain pretectal area."
    },
    {
      q: "Spoon-shaped, concave nails (Koilonychia) are a characteristic physical sign of which disorder?",
      opts: ["Hypothyroidism", "Severe Chronic Iron Deficiency Anemia", "Chronic Liver Disease", "Cyanotic Heart Disease"],
      correct: 1,
      why: "Koilonychia reflects chronic tissue iron depletion leading to thinning and concavity of the nail plates."
    },
    {
      q: "A patient with acute spinal cord compression has complete loss of pinprick and light touch sensation below the umbilicus. What is the sensory spinal level?",
      opts: ["T4", "T7", "T10", "L1"],
      correct: 2,
      why: "T4 corresponds to the nipples, T10 to the umbilicus, and L1 to the inguinal ligament."
    },
    {
      q: "During thoracic inspection of an emphysematous patient, the subcostal angle is widened and the lower costal margins move inward paradoxically during inspiration. What is this sign called?",
      opts: ["Kussmaul sign", "Hoover's sign", "Campbell's sign", "Pemberton's sign"],
      correct: 1,
      why: "Hoover's sign is paradoxical inward movement of the lower lateral ribcage during inspiration, caused by flat, hyperinflated diaphragms pulling the ribs inward rather than downward."
    },
    {
      q: "A 22-year-old patient with jaundice and tremors has a golden-brown ring visible at the limbus of the cornea. What is the diagnostic substance deposited?",
      opts: ["Bilirubin", "Copper", "Iron", "Calcium"],
      correct: 1,
      why: "Kayser-Fleischer rings represent copper deposition in Descemet's membrane of the cornea, pathognomonic of Wilson's disease."
    },
    {
      q: "On cardiac auscultation at the apex in left lateral position, an opening snap is heard 0.08s after S2, followed by a low-pitched mid-diastolic rumble. What is the valve pathology?",
      opts: ["Mitral Stenosis", "Mitral Regurgitation", "Aortic Regurgitation", "Tricuspid Stenosis"],
      correct: 0,
      why: "In Mitral Stenosis, high left atrial pressure forcibly opens the stenosed mitral valve with an Opening Snap, followed by turbulent diastolic inflow creating the mid-diastolic rumble."
    }
  ];

  function openSpotter() {
    state.spotterIndex = 0;
    state.spotterAnswers = {};
    state.spotterSeconds = 60;
    state.spotterDone = false;
    startSpotterTimer();
    go("spotter");
  }

  function startSpotterTimer() {
    stopSpotterTimer();
    state.spotterSeconds = 60;
    state.spotterTimer = setInterval(function () {
      state.spotterSeconds--;
      if (state.spotterSeconds <= 0) {
        stopSpotterTimer();
        if (state.stack[state.stack.length - 1] !== "spotter") return;
        if (state.spotterAnswers[state.spotterIndex] == null) {
          state.spotterAnswers[state.spotterIndex] = -1;
          haptic("fail");
          repaint();
        }
      } else {
        var el = document.getElementById("cxSpotterTime");
        if (el) {
          el.textContent = state.spotterSeconds + "s";
          if (state.spotterSeconds <= 15) el.parentElement.classList.add("cx-spotter-timer--urgent");
        }
      }
    }, 1000);
  }

  function stopSpotterTimer() {
    if (state.spotterTimer) { clearInterval(state.spotterTimer); state.spotterTimer = null; }
  }

  function renderSpotter(host) {
    if (state.spotterDone) {
      renderSpotterResults(host);
      return;
    }
    var sq = SPOTTER_QUESTIONS[state.spotterIndex];
    if (!sq) { renderSpotterResults(host); return; }

    var html = header("Spotter Arena", "Question " + (state.spotterIndex + 1) + " of " + SPOTTER_QUESTIONS.length, "cx-back");

    html += '<div class="cx-spotter-arena">' +
      '<div class="cx-spotter-timer' + (state.spotterSeconds <= 15 ? " cx-spotter-timer--urgent" : "") + '">' +
        '<span>' + ic("timer") + ' Rapid-Fire Spotter</span>' +
        '<span id="cxSpotterTime">' + state.spotterSeconds + 's</span></div>';

    html += '<div style="font-size:16px;font-weight:700;line-height:1.45;margin-bottom:14px;">' + esc(sq.q) + '</div>';

    var answered = state.spotterAnswers[state.spotterIndex] != null;
    var given = state.spotterAnswers[state.spotterIndex];

    for (var i = 0; i < sq.opts.length; i++) {
      var optCls = "cx-spotter-opt";
      if (answered) {
        if (i === sq.correct) optCls += " cx-spotter-opt--correct";
        else if (i === given) optCls += " cx-spotter-opt--wrong";
      }
      html += '<button type="button" class="' + optCls + '" ' + (answered ? "disabled" : "") +
        ' data-act="cx-spotter-ans" data-i="' + i + '">' +
        '<span style="display:inline-block;width:24px;font-weight:800;">' + String.fromCharCode(65 + i) + '.</span>' +
        '<span>' + esc(sq.opts[i]) + '</span></button>';
    }

    if (answered) {
      html += '<div style="margin-top:14px;padding:12px;border-radius:var(--cx-r-ctl);background:var(--cx-surface-2);font-size:13.5px;line-height:1.5;">' +
        '<b>Explanation:</b> ' + esc(sq.why) + '</div>';

      var isLast = state.spotterIndex >= SPOTTER_QUESTIONS.length - 1;
      html += '<div class="cx-nav" style="margin-top:16px;"><button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-spotter-next">' +
        (isLast ? "View Final Score" : "Next Spotter") + ' ' + ic("arrow_forward") + '</button></div>';
    }

    html += '</div>';
    host.innerHTML = html;
  }

  function renderSpotterResults(host) {
    stopSpotterTimer();
    var correctCount = 0;
    for (var i = 0; i < SPOTTER_QUESTIONS.length; i++) {
      if (state.spotterAnswers[i] === SPOTTER_QUESTIONS[i].correct) correctCount++;
    }
    var pct = Math.round((correctCount / SPOTTER_QUESTIONS.length) * 100);

    var html = header("Spotter Arena Results", "Final Performance Summary", "cx-back");
    html += '<div class="cx-score ' + (pct >= 70 ? "cx-score--pass" : "cx-score--fail") + '">' +
      '<div class="cx-score-v">' + pct + '% (' + correctCount + ' of ' + SPOTTER_QUESTIONS.length + ')</div>' +
      '<div class="cx-score-l">' + (pct >= 80 ? "Honors Distinction" : pct >= 50 ? "Pass with Merit" : "Needs Review") + '</div></div>';

    html += '<div class="cx-sec"><div class="cx-sec-h">Spotter Breakdown</div><div class="cx-rows">';
    for (var j = 0; j < SPOTTER_QUESTIONS.length; j++) {
      var isRight = state.spotterAnswers[j] === SPOTTER_QUESTIONS[j].correct;
      html += '<div class="cx-weak"><div class="cx-weak-t">' + (isRight ? ic("check_circle") : ic("cancel")) +
        ' ' + esc(SPOTTER_QUESTIONS[j].q.substring(0, 60)) + '...</div>' +
        '<div class="cx-weak-b" style="font-size:12px;color:var(--cx-muted);margin-top:2px;">' +
        'Correct: ' + esc(SPOTTER_QUESTIONS[j].opts[SPOTTER_QUESTIONS[j].correct]) + '</div></div>';
    }
    html += '</div></div>';

    html += '<div class="cx-nav" style="padding:16px;"><button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-spotter-retry">' +
      ic("replay") + ' Try Spotter Arena Again</button></div>';
    host.innerHTML = html;
  }

  /* ── screen: the chief's ward round (strict professor viva) ───────────────── */

  var CHIEF_QUESTIONS = [
    {
      q: "Patil! Look at Bed 14: A 52-year-old chronic smoker presenting with acute respiratory distress. The trachea is deviated to the left, and the entire right hemithorax is stony dull with absent breath sounds. What is your immediate syndromic diagnosis?",
      opts: ["Right Tension Pneumothorax", "Massive Right Pleural Effusion", "Right Lobar Pneumonia", "Right Total Lung Collapse"],
      correct: 1,
      examinerPraise: "Good. Stony dullness with absent breath sounds and contralateral shift is the hallmark of massive effusion. You didn't fall for pneumonia.",
      examinerScold: "Careless! A collapsed lung pulls the trachea towards the lesion, and pneumothorax is hyperresonant! Stony dullness means fluid!"
    },
    {
      q: "Explain the physics of why the trachea shifted to the opposite side. What is the intrapleural pressure in a massive effusion?",
      opts: ["The fluid volume exceeds lung recoil and exerts positive intrapleural pressure", "The contralateral lung pulls the trachea", "Diaphragmatic paralysis pulls the mediastinum", "Negative suction pressure in the fluid"],
      correct: 0,
      examinerPraise: "Precisely. The large volume of fluid creates positive pressure, pushing the mobile mediastinum away.",
      examinerScold: "Wrong! Normal intrapleural pressure is negative. When massive fluid accumulates, it builds positive intrapleural pressure that pushes the mediastinum."
    },
    {
      q: "You perform a diagnostic thoracocentesis. The pleural fluid protein is 4.4 g/dL and serum protein is 6.8 g/dL. What does Light's criteria conclude?",
      opts: ["Transudate because fluid protein < 5 g/dL", "Exudate because pleural/serum protein ratio is > 0.5", "Chylothorax", "Inconclusive without LDH"],
      correct: 1,
      examinerPraise: "Accurate. 4.4 / 6.8 is 0.65, which is strictly > 0.5. Meets Light's criteria for an exudate.",
      examinerScold: "Nonsense! Light's first criterion is pleural protein / serum protein > 0.5! 4.4 divided by 6.8 is 0.65, which is an exudate!"
    },
    {
      q: "An intern offers to drain 3 Liters of fluid in 10 minutes to relieve the patient's breathlessness. What life-threatening danger do you stop them from causing?",
      opts: ["Tension Pneumothorax", "Re-expansion Pulmonary Oedema", "Acute Hemothorax", "Air Embolism"],
      correct: 1,
      examinerPraise: "Well stopped. Rapid drainage creates intense negative intrapleural pressure, damaging alveolar capillary membranes and causing fatal re-expansion pulmonary oedema.",
      examinerScold: "You would have killed the patient! Draining more than 1.5 L at once causes sudden severe re-expansion pulmonary oedema!"
    },
    {
      q: "For an exudative lymphocytic effusion in an Indian adult, what is the single most important confirmatory diagnostic workup?",
      opts: ["Empirical course of broad-spectrum antibiotics", "Pleural fluid ADA, GeneXpert MTB/RIF, and Closed/Thoracoscopic Pleural Biopsy", "Serum ACE levels and high-resolution CT", "Immediate empirical steroid therapy"],
      correct: 1,
      examinerPraise: "Excellent clinical sense. Tuberculosis is the commonest etiology; pleural biopsy provides histological and microbiological confirmation.",
      examinerScold: "Never treat empirically without tissue or microbiological confirmation! TB pleurisy is endemic; pleural fluid ADA and pleural biopsy are mandatory!"
    }
  ];

  function openChief() {
    state.chiefIndex = 0;
    state.chiefAnswered = {};
    state.chiefDone = false;
    go("chief");
  }

  function renderChief(host) {
    if (state.chiefDone) {
      renderChiefResults(host);
      return;
    }
    var cq = CHIEF_QUESTIONS[state.chiefIndex];
    if (!cq) { renderChiefResults(host); return; }

    var html = header("The Chief's Ward Round", "Prof. Dr. V. K. Ramanathan, MD, FRCP", "cx-back");

    html += '<div class="cx-chief-banner">' +
      '<div class="cx-chief-title">' + ic("military_tech") + ' Medicine Ward 4B &middot; Morning Grand Round</div>' +
      '<div class="cx-chief-sub">Bedside viva with the Senior Professor of Medicine. Direct questions, zero tolerance for vague answers.</div></div>';

    html += '<div class="cx-chief-q">' + esc(cq.q) + '</div>';

    var answered = state.chiefAnswered[state.chiefIndex] != null;
    var given = state.chiefAnswered[state.chiefIndex];

    html += '<div class="cx-sec" style="padding-top:0;"><div class="cx-rows">';
    for (var i = 0; i < cq.opts.length; i++) {
      var optCls = "cx-spotter-opt";
      if (answered) {
        if (i === cq.correct) optCls += " cx-spotter-opt--correct";
        else if (i === given) optCls += " cx-spotter-opt--wrong";
      }
      html += '<button type="button" class="' + optCls + '" ' + (answered ? "disabled" : "") +
        ' data-act="cx-chief-ans" data-i="' + i + '">' +
        '<span style="font-weight:800;width:24px;">' + String.fromCharCode(65 + i) + '.</span>' +
        '<span>' + esc(cq.opts[i]) + '</span></button>';
    }
    html += '</div></div>';

    if (answered) {
      var isRight = given === cq.correct;
      html += '<div class="cx-sec"><div class="cx-notice ' + (isRight ? "" : "cx-notice--review") + '">' +
        ic(isRight ? "sentiment_satisfied" : "sentiment_very_dissatisfied") +
        '<div><b>The Professor says:</b><span>' + esc(isRight ? cq.examinerPraise : cq.examinerScold) + '</span></div></div></div>';

      var isLast = state.chiefIndex >= CHIEF_QUESTIONS.length - 1;
      html += '<div class="cx-nav" style="padding:16px;"><button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-chief-next">' +
        (isLast ? "Complete Ward Round" : "Next Bedside Question") + ' ' + ic("arrow_forward") + '</button></div>';
    }

    host.innerHTML = html;
  }

  function renderChiefResults(host) {
    var correctCount = 0;
    for (var i = 0; i < CHIEF_QUESTIONS.length; i++) {
      if (state.chiefAnswered[i] === CHIEF_QUESTIONS[i].correct) correctCount++;
    }
    var pct = Math.round((correctCount / CHIEF_QUESTIONS.length) * 100);

    var html = header("Ward Round Completed", "Prof. Ramanathan's Evaluation", "cx-back");
    html += '<div class="cx-score ' + (pct >= 80 ? "cx-score--pass" : "cx-score--fail") + '">' +
      '<div class="cx-score-v">' + pct + '% Composure</div>' +
      '<div class="cx-score-l">' + (pct >= 80 ? "Professor says: 'Excellent clinical grounding, Patil.'" : "Professor says: 'Read Macleod and Alagappan again tonight.'") + '</div></div>';

    html += '<div class="cx-nav" style="padding:16px;"><button type="button" class="cx-btn cx-btn--primary" style="width:100%;" data-act="cx-chief-retry">' +
      ic("replay") + ' Repeat the Ward Round</button></div>';
    host.innerHTML = html;
  }

  /* ── screen: auscultation sound lab ────────────────────────────────────────── */

  var SOUND_MODELS = [
    { kind: "vesicular", label: "Normal Vesicular Breathing", type: "resp", icon: "air", desc: "Rustling wind in trees. Inspiratory phase 3x longer than expiratory. No gap between inspiration and expiration." },
    { kind: "bronchial", label: "Tubular Bronchial Breathing", type: "resp", icon: "air", desc: "Hollow, tubular breath sound with a distinct pause/gap between inspiration and expiration. Hallmark of consolidation." },
    { kind: "wheeze", label: "Polyphonic Expiratory Wheeze", type: "resp", icon: "graphic_eq", desc: "Musical chords of variable pitches during expiration due to diffuse airway narrowing (Asthma, COPD)." },
    { kind: "monophonic", label: "Monophonic Wheeze", type: "resp", icon: "graphic_eq", desc: "Single-pitch wheeze from fixed localized airway obstruction (foreign body, endobronchial tumor)." },
    { kind: "stridor", label: "Inspiratory Stridor", type: "resp", icon: "warning", desc: "Harsh, high-pitched monophonic inspiratory sound over trachea. Upper airway obstruction emergency." },
    { kind: "fine", label: "Fine End-Inspiratory Crackles", type: "resp", icon: "grain", desc: "Velcro-like sound of sudden alveolar re-opening. Bibasal in pulmonary edema and interstitial fibrosis." },
    { kind: "coarse", label: "Coarse Pan-Inspiratory Crackles", type: "resp", icon: "grain", desc: "Bubbling sound of air passing through secretions in large bronchi. Clears with coughing." },
    { kind: "rub", label: "Pleural Friction Rub", type: "resp", icon: "texture", desc: "Leathery creaking sound during both inspiration and expiration. Disappears when effusion separates pleura." },
    { kind: "s1_s2_normal", label: "Normal S1 & S2 Heart Sounds", type: "cardiac", icon: "favorite", desc: "LUB-DUB cycle with physiological S1 and S2 closure snaps." },
    { kind: "s1_s2_split", label: "Physiological S2 Split", type: "cardiac", icon: "favorite", desc: "Inspiratory widening of A2-P2 split due to increased venous return to right ventricle." },
    { kind: "s3_gallop", label: "S3 Ventricular Gallop ('Kentucky')", type: "cardiac", icon: "favorite", desc: "Dull, low-pitched early diastolic sound of rapid ventricular filling in volume overload / heart failure." },
    { kind: "s4_gallop", label: "S4 Atrial Gallop ('Tennessee')", type: "cardiac", icon: "favorite", desc: "Late diastolic sound of atrial kick against a stiff, non-compliant ventricle (LVH, hypertension)." },
    { kind: "mitral_stenosis", label: "Mitral Stenosis (OS + Rumble)", type: "cardiac", icon: "hearing", desc: "Loud S1 + Opening Snap + Low-pitched mid-diastolic rumbling murmur with presystolic accentuation." },
    { kind: "mitral_regurgitation", label: "Mitral Regurgitation (Pansystolic)", type: "cardiac", icon: "hearing", desc: "Blowing holosystolic murmur radiating to the left axilla. Soft S1." },
    { kind: "aortic_stenosis", label: "Aortic Stenosis (Ejection Systolic)", type: "cardiac", icon: "hearing", desc: "Harsh crescendo-decrescendo ejection systolic murmur radiating to carotids with slow-rising pulse." },
    { kind: "aortic_regurgitation", label: "Aortic Regurgitation (Early Diastolic)", type: "cardiac", icon: "hearing", desc: "High-pitched early diastolic decrescendo murmur best heard at Erb's point leaning forward in expiration." },
    { kind: "pericardial_rub", label: "Pericardial Friction Rub", type: "cardiac", icon: "texture", desc: "Triphasic scratchy, superficial sound (atrial systole, ventricular systole, rapid filling) in acute pericarditis." }
  ];

  function openSoundLab() {
    state.diaMode = "all";
    // SMD-05: build the audio context and the noise buffer now, and wake the output on the finger's
    // first contact (pointerdown), so the click that follows plays at once.
    try { if (window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.prewarm) SMD_CLINIX_AUDIO.prewarm(); } catch (e) {}
    if (!openSoundLab._armed) {
      openSoundLab._armed = true;
      document.addEventListener("pointerdown", function (e) {
        var b = e.target && e.target.closest && e.target.closest('[data-act="cx-audio"]');
        if (b) { try { SMD_CLINIX_AUDIO.unlock(); } catch (x) {} }
      }, true);
    }
    go("soundlab");
  }

  /* SMD-06: a live phonocardiogram-style trace of the sound that is playing, drawn from the audio
   * output itself (an AnalyserNode), scrolling right to left. Cardiac sounds mark S1 and S2 where the
   * engine schedules them; breath sounds mark inspiration and expiration. Stops when the sound stops
   * or the card leaves the screen. */
  function waveMarks(h, from, to) {
    var s = h.spec || {}, out = [], k, t;
    if (s.recording) {   // a recorded clip carries its own marker times
      (s.marksAbs || []).forEach(function (m) { if (m.t >= from && m.t < to) out.push(m); });
      return out;
    }
    var cardiac = s.type === "cardiac" || !!s.cardiac || !!s.bpm || !!s.systole || !!s.sysLen;
    if (cardiac) {
      var cyc = s.period || s.cycle || 0.85, sys = s.systole || s.sysLen || 0.3;
      for (k = 0, t = h.startsAt; t < to && t < h.endsAt; k++, t = h.startsAt + k * cyc) {
        if (t >= from) out.push({ t: t, l: "S1" });
        if (t + sys >= from && t + sys < to) out.push({ t: t + sys, l: "S2" });
      }
    } else {
      var br = (s.insp || 1) + (s.gap || 0) + (s.exp || 1) + (s.rest || 0);
      for (k = 0, t = h.startsAt; t < to && t < h.endsAt; k++, t = h.startsAt + k * br) {
        if (t >= from) out.push({ t: t, l: "In" });
        var te = t + (s.insp || 1) + (s.gap || 0);
        if (te >= from && te < to) out.push({ t: te, l: "Ex" });
      }
    }
    return out;
  }
  function startWave(cv, kind) {
    var A = window.SMD_CLINIX_AUDIO; if (!A || !A.current || !cv.getContext) return;
    var g = cv.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 3), hist = [], buf = null, SPAN = 3;
    var cs = getComputedStyle(cv), ink = cs.color || "#0f766e";
    function size() { var r = cv.getBoundingClientRect(); cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr)); }
    size();
    (function frame() {
      if (!cv.isConnected) return;
      var h = A.current(); if (!h || h.kind !== kind || !h.analyser) return;
      var now = A.now(), W = cv.width, H = cv.height, mid = H / 2;
      if (!buf) buf = new Float32Array(h.analyser.fftSize);
      h.analyser.getFloatTimeDomainData(buf);
      var pk = 0; for (var i = 0; i < buf.length; i++) { var a = Math.abs(buf[i]); if (a > pk) pk = a; }
      hist.push({ t: now, v: Math.min(1, pk * 1.6) });
      while (hist.length && hist[0].t < now - SPAN) hist.shift();
      g.clearRect(0, 0, W, H);
      g.globalAlpha = .25; g.fillStyle = ink; g.fillRect(0, mid - dpr * .5, W, dpr); g.globalAlpha = 1;
      g.fillStyle = ink;
      var bw = Math.max(dpr, W / (SPAN * 60));
      hist.forEach(function (p) { var x = W - (now - p.t) / SPAN * W, hh = Math.max(dpr, p.v * (mid - 12 * dpr)); g.fillRect(x - bw, mid - hh, bw, hh * 2); });
      g.font = (10 * dpr) + "px -apple-system,system-ui,sans-serif"; g.textAlign = "center";
      waveMarks(h, now - SPAN, now).forEach(function (m) {
        var x = W - (now - m.t) / SPAN * W;
        g.globalAlpha = .5; g.fillRect(x, 10 * dpr, dpr, H - 20 * dpr); g.globalAlpha = 1;
        g.fillText(m.l, x, 9 * dpr);
      });
      requestAnimationFrame(frame);
    })();
  }

  // Recorded heart sounds (clinix-audio.js RECORDINGS): same list, a Recording button, the PCG drawn from the clip.
  var recModelsAdded = false;
  function addRecordingModels() {
    if (recModelsAdded) return;
    try {
      var R = window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.RECORDINGS;
      if (!R) return;   // audio engine not loaded yet: try again on the next paint
      recModelsAdded = true;
      R.forEach(function (r) {
        SOUND_MODELS.push({ kind: "rec_" + r.id, label: r.label + " (recording)", type: "cardiac", rec: true, icon: "monitor_heart", desc: r.desc + " Cue: " + r.cue + "." });
      });
    } catch (e) {}
  }

  // Heart Listen: the real recording first (with its PCG), the synthesized model one tap away.
  function listenBtns(audioKind) {
    var rk = heartRecFor(audioKind), main = rk || audioKind, on = state.audioKind === main;
    var h = '<button type="button" class="cx-btn ' + (on ? "cx-btn--danger" : "cx-btn--primary") + '" data-act="cx-physio-play" data-id="' + esc(main) + '">' +
      ic(on ? "stop" : "volume_up") + " " + (on ? "Stop" : (rk ? "Listen (recording)" : "Listen")) + "</button>";
    if (rk) {
      var mon = state.audioKind === audioKind;
      h += '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-physio-play" data-id="' + esc(audioKind) + '">' +
        ic(mon ? "stop" : "graphic_eq") + " " + (mon ? "Stop" : "Synthesized model") + "</button>";
    }
    return h;
  }
  function heartPcg(audioKind) {
    var rk = heartRecFor(audioKind);
    if (!rk || state.audioKind !== rk) return "";
    return '<canvas class="cx-wave cx-physio-pcg" data-wave="' + esc(rk) + '" role="img" aria-label="Live phonocardiogram of the recorded heart sound" ' +
      'style="display:block;width:100%;height:72px;margin-top:8px;border-radius:10px"></canvas>' +
      '<div class="cx-snd-hint">Real recording with phonocardiogram. ' + esc((window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.REC_CREDIT) || "") + "</div>";
  }

  // The Physiology sandbox's heart Listen button plays the recorded clip when one exists for that finding.
  var HEART_REC = { s1s2_normal: "rec_s1", s3_gallop: "rec_s3", s4_gallop: "rec_s4", as_murmur: "rec_as", mr_murmur: "rec_mr", tr_murmur: "rec_mr", ms_murmur: "rec_ms", ar_murmur: "rec_ar" };
  function heartRecFor(kind) {
    var rk = HEART_REC[kind];
    return (rk && window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.has(rk)) ? rk : null;
  }

  function renderSoundLab(host) {
    addRecordingModels();
    try { if (window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.prewarm) SMD_CLINIX_AUDIO.prewarm(); } catch (e) {}
    var html = header("Auscultation Sound Lab", "Acoustics & Real Audio Reference", "cx-back");

    var filter = state.diaMode || "all";

    html += '<div class="cx-sec"><div class="cx-notice" style="margin-bottom:12px;">' +
      ic("volume_up") + '<div><b>Heart and lung sounds</b>' +
      '<span>Synthesized teaching models for heart and lung sounds, plus real heart recordings with a phonocardiogram.</span></div></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap;">' +
        '<button type="button" class="cx-mode-btn' + (filter === "all" ? " cx-mode-btn--active" : "") + '" data-act="cx-sound-filter" data-id="all">All (' + SOUND_MODELS.length + ')</button>' +
        '<button type="button" class="cx-mode-btn' + (filter === "resp" ? " cx-mode-btn--active" : "") + '" data-act="cx-sound-filter" data-id="resp">Respiratory</button>' +
        '<button type="button" class="cx-mode-btn' + (filter === "cardiac" ? " cx-mode-btn--active" : "") + '" data-act="cx-sound-filter" data-id="cardiac">Cardiac</button>' +
        '<button type="button" class="cx-mode-btn' + (filter === "rec" ? " cx-mode-btn--active" : "") + '" data-act="cx-sound-filter" data-id="rec">Heart recordings</button>' +
      '</div><div class="cx-rows">';

    for (var i = 0; i < SOUND_MODELS.length; i++) {
      var s = SOUND_MODELS[i];
      if (filter === "resp" && s.type !== "resp") continue;
      if (filter === "cardiac" && s.type !== "cardiac") continue;
      if (filter === "rec" && !s.rec) continue;
      var isPlaying = state.audioKind === s.kind;
      html += '<div class="cx-pres-card" style="padding:14px;margin-bottom:8px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;gap:8px;flex-wrap:wrap;">' +
          '<div style="font-weight:700;font-size:15px;color:var(--cx-ink);flex:1;min-width:180px;">' + esc(s.label) + '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;">' +
            '<button type="button" class="cx-btn ' + (isPlaying ? "cx-btn--ghost" : "cx-btn--primary") + '" style="padding:6px 10px;font-size:12.5px;" data-act="cx-audio" data-id="' + esc(s.kind) + '">' +
              ic(isPlaying ? "stop" : "play_arrow") + ' ' + (isPlaying ? "Stop" : (s.rec ? "Recording" : "Synthesized")) + '</button>' +

          '</div></div>' +
        '<div style="font-size:13px;color:var(--cx-muted);line-height:1.45;margin-bottom:6px;">' + esc(s.desc) + '</div>' +
        (s.rec ? '<div style="font-size:11.5px;color:var(--cx-muted);margin-bottom:4px;">Real recording with phonocardiogram. ' + esc((window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.REC_CREDIT) || "") + '</div>' : '') +
        (isPlaying ? '<canvas class="cx-wave" data-wave="' + esc(s.kind) + '" role="img" aria-label="Live waveform of the ' + esc(s.label) + ' sound" style="display:block;width:100%;height:72px;margin-top:6px;border-radius:10px;background:color-mix(in srgb,var(--cx-accent,#0f766e) 7%,transparent);color:var(--cx-accent,#0f766e)"></canvas>' : "");

      html += '</div>';
    }

    html += '</div></div>';
    host.innerHTML = html;
    var wv = host.querySelector("canvas.cx-wave"); if (wv) startWave(wv, wv.getAttribute("data-wave"));
  }

  function PRACTICALS() {
    return (typeof window !== "undefined" && window.SMD_CLINIX_PRACTICALS) || null;
  }

  function renderPracticals(host) {
    var P = PRACTICALS();
    if (!P) {
      host.innerHTML = header("Practicals", "Loading practicals...") + skeleton();
      return;
    }
    P.render(host, state, {
      go: go,
      header: header,
      emptyState: emptyState,
      ic: ic,
      esc: esc,
      haptic: haptic,
      toast: toast,
      locked: locked,
      isPro: isPro,
      repaint: repaint,
      show: show
    });
  }

  /* ── router ──────────────────────────────────────────────────────────────── */

  var SCREENS = {
    home: renderHome, system: renderSystem, disease: renderDisease, chapter: renderChapter,
    lesson: renderLesson, station: renderStation, viva: renderViva, competency: renderCompetency,
    tutor: renderTutor, case: renderCase, skills: renderSkills, sandbox: renderPhysiologySandbox,
    presentations: renderPresentations, presentation: renderPresentation, script: renderScript,
    abg: renderAbg, spotter: renderSpotter, chief: renderChief, soundlab: renderSoundLab,
    practice: renderPractice, practicals: renderPracticals,
    hplan: function (h) { if (HB()) HB().renderPlan(h, habitCtx()); else h.innerHTML = header("Study plan"); },
    hsetup: function (h) { if (HB()) HB().renderSetup(h, habitCtx()); else h.innerHTML = header("Study plan"); }
  };
  // Heart sounds (hs, hsl, hsd, hsc, hsg) and Lung sounds (rs, ...): clinix-sounds.js draws them.
  ["hs", "hsl", "hsd", "hsc", "hsg", "rs", "rsl", "rsd", "rsc", "rsg"].forEach(function (k) {
    SCREENS[k] = function (h) { if (SND()) SND().render(k, h, sndCtx()); else h.innerHTML = header(k.charAt(0) === "h" ? "Heart sounds" : "Lung sounds"); };
  });
  SCREENS.ps = function (h) { if (PS()) PS().render(h, sndCtx()); else h.innerHTML = header("PocketSteth", "Loading"); }; // pocketsteth

  /* What clinix-sounds.js may use from the screens. */
  function sndCtx() {
    return {
      ic: ic, esc: esc, header: header, row: row, go: go, back: back, repaint: repaint, toast: toast, haptic: haptic, celebrate: celebrate,
      top: function () { return state.stack[state.stack.length - 1] || "home"; },
      // Back to a screen already on the stack (the course home), else open it.
      toScreen: function (key) {
        var i = state.stack.lastIndexOf(key);
        if (i < 0) return go(key);
        stopAudio(); state.stack.length = i + 1; show(key);
      },
      note: function (kind) { habitNote(kind, null); },
      prepOn: function () { try { var B = window.SMD_CX_BRIDGE; return !!(B && B.on && B.on() && B.openPrep); } catch (e) { return false; } },
      openPrep: function (id) { try { var B = window.SMD_CX_BRIDGE; return !!(B && B.openPrep(id)); } catch (e) { return false; } }
    };
  }
  // A course row's second line: where the student is, once they have started.
  function sndSub(cid, dflt) {
    try {
      var st = SND().store(cid), n = 0, k;
      for (k in st.done) if (st.done[k]) n++;
      return n ? n + (n === 1 ? " lesson done" : " lessons done") + ", listen and test your ear" : dflt;
    } catch (e) { return dflt; }
  }

  /* What clinix-habit.js may use from the screens. */
  function habitCtx() {
    return {
      state: state, catalog: state.catalog, ic: ic, esc: esc, header: header, row: row, progressBar: progressBar,
      go: go, back: back, repaint: repaint, toast: toast, haptic: haptic, celebrate: celebrate, locked: locked, P: P,
      openDisease: function (id, o) { state.jumpAssess = !!(o && o.assess) && !diseaseLocked(id); openDisease(id); }
    };
  }
  // The topic the student is in right now (a lesson, station, case or viva inside a topic), else null.
  function topicNow() { return state.stack.indexOf("disease") >= 0 ? state.diseaseId || null : null; }
  function habitNote(kind, topic) { try { if (HB()) HB().note(kind, topic === undefined ? topicNow() : topic); } catch (e) {} }

  function host() { return document.getElementById("clinixScroll"); }

  /* keepScroll: a REPAINT of the screen you are already on must not move you. Only a real
   * navigation resets to the top. Without this the OSCE station, which repaints on every timer
   * tick and every checkbox, yanks you back to the top once a second and cannot be scrolled. */
  function show(key, keepScroll) {
    var h = host(), fn = SCREENS[key];
    if (!h || !fn) return;
    var prev = 0;
    try { prev = h.scrollTop || 0; } catch (e) {}
    var typed = keepScroll && key !== "viva" ? snapshotTyped(h, key) : null;
    try {
      fn(h);
      if (typed) restoreTyped(h, key, typed);
    } catch (e) {
      // Swallowing this silently left a BLANK screen, which reads as "nothing opens" and sent the
      // owner and me hunting in the wrong place. A screen that fails must say so.
      try { console.warn("[CliniX] screen " + key, e); } catch (_) {}
      try {
        h.innerHTML = header("Something went wrong", key) +
          emptyState("error", "This screen could not be drawn",
            "That is a bug in CliniX, not something you did. Go back and try another route.",
            '<button type="button" class="cx-btn cx-btn--ghost" data-act="cx-back">Go back</button>') +
          '<div class="cx-src">' + esc(String((e && e.message) || e)) + "</div>";
      } catch (_) {}
    }
    try { h.scrollTop = keepScroll ? prev : 0; } catch (_) {}
    try { var rt = document.getElementById("clinixRoot"); if (rt) rt.classList.toggle("cx-scrolled", h.scrollTop > 4); } catch (_) {}
  }

  /* A repaint rewrites the whole screen, which replaces every <input>/<textarea> with a fresh empty
   * one. Anything that repaints while the student is typing (a streamed tutor reply, a MaiK case
   * reply, the YouTube fallback timer) used to erase what they had typed. The typed text, focus and
   * caret are carried across a REPAINT of the same step only: the stamp includes the lesson turn and
   * case phase, so the next question never inherits the previous answer. A value the renderer
   * itself filled in (from state) always wins. */
  // Free-typing composers only. State-driven fields (the diagnosis search, the viva answer, the ABG
  // inputs) are re-rendered from state on purpose and must not be overridden by a stale DOM value.
  var KEEP_TYPED = { cxAnswer: 1, cxTutorQ: 1, cxCaseQ: 1, cxCaseText: 1 };
  function typedStamp(key) {
    return key + "|" + state.turnIndex + "|" + (state.caseDef && state.caseDef.id || "") + "|" + (state.casePhase || "") + "|" + (state.skillId || "");
  }
  function snapshotTyped(h, key) {
    var out = { stamp: typedStamp(key), fields: [] };
    try {
      var els = h.querySelectorAll("textarea[id], input[id]");
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!KEEP_TYPED[el.id]) continue;
        var foc = document.activeElement === el;
        if (!el.value && !foc) continue;
        var f = { id: el.id, value: el.value, focused: foc, a: null, b: null };
        try { f.a = el.selectionStart; f.b = el.selectionEnd; } catch (e) {}
        out.fields.push(f);
      }
    } catch (e) {}
    return out.fields.length ? out : null;
  }
  function restoreTyped(h, key, snap) {
    if (!snap || snap.stamp !== typedStamp(key)) return;
    for (var i = 0; i < snap.fields.length; i++) {
      var f = snap.fields[i], el = document.getElementById(f.id);
      if (!el || !h.contains(el)) continue;
      if (!el.value && f.value) el.value = f.value;
      if (f.focused) {
        try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (_) {} }
        try { if (f.a != null) el.setSelectionRange(f.a, f.b); } catch (e) {}
      }
    }
  }

  function go(key) {
    key = String(key || "");
    if (!SCREENS[key]) return;
    stopAudio();
    vivaStopListening();
    scriptVoiceStop();
    if (key !== "spotter") stopSpotterTimer();
    if (state.stack[state.stack.length - 1] !== key) state.stack.push(key);
    show(key);
  }

  function repaint() { show(state.stack[state.stack.length - 1] || "home", true); }

  function back() {
    if (state.stack[state.stack.length - 1] === "ps" && PS() && PS().back()) return; // pocketsteth
    stopTimer();
    stopAudio();
    stopSpotterTimer();
    scriptVoiceStop();
    if (state.stack.length <= 1) { haptic("light"); closeMod(); return; }
    // Opened on a topic from PrepNucleus (clinix-bridge.js): one Back from that topic returns to the question.
    if (state.closeOnBack && state.stack.length === state.closeOnBack) { state.closeOnBack = 0; haptic("light"); closeMod(); return; }
    state.stack.pop();
    show(state.stack[state.stack.length - 1] || "home");
  }

  function closeMod() { stopAudio(); vivaStopListening(); stopSpotterTimer(); scriptVoiceStop(); try { if (window.CLINIX && CLINIX.close) CLINIX.close(); } catch (e) {} }

  /* Audio must never outlive the screen that started it. A breath sound still playing after the
   * student has moved on is disorienting and reads as a bug. */
  /* Hand off to the platform. A bare <a target="_blank"> is unreliable inside a WKWebView, so try
   * the Capacitor Browser plugin first, then window.open, then a plain navigation. */
  function openExternal(url) {
    try {
      var P = window.Capacitor && Capacitor.Plugins;
      if (P && P.Browser && P.Browser.open) { P.Browser.open({ url: url }); return; }
    } catch (e) {}
    try { if (window.open(url, "_blank")) return; } catch (e) {}
    try { window.location.href = url; } catch (e) {}
  }

  /* The shim posts up as soon as it loads, and relays the player's own events. Silence means the
   * shim never arrived (offline, or not deployed yet), so swap to the hand-off card rather than
   * leaving a black rectangle. */
  var _ytWired = false, _ytTimers = {};
  /* The iPad layout zooms the page; WebKit then draws a framed page wider than its box and cuts its right side off.
   * The frame undoes the zoom and is sized in px (same rule as prep-medigram-media.js). */
  function fitYt() {
    var l = document.querySelectorAll("#clinixRoot .cx-embed-frame iframe");
    for (var i = 0; i < l.length; i++) {
      var f = l[i], b = f.parentNode, z = 0, n, v;
      try { z = b.currentCSSZoom || 0; } catch (e) {}
      if (!z) { z = 1; for (n = b; n && n.nodeType === 1; n = n.parentElement) { v = parseFloat(getComputedStyle(n).zoom); if (v > 0) z *= v; } }
      var off = Math.abs(z - 1) < 0.01;
      f.style.zoom = off ? "" : String(1 / z);
      f.style.width = off ? "" : b.clientWidth * z + "px";
      f.style.height = off ? "" : b.clientHeight * z + "px";
    }
  }
  function watchYt(vid) {
    if (!_ytWired) {
      _ytWired = true;
      try { window.addEventListener("resize", fitYt); } catch (er0) {}
      try {
        window.addEventListener("message", function (e) {
          var d = e && e.data;
          if (!d || d.clinixYt !== true || !d.v) return;
          state.ytOk[d.v] = true;
          fitYt();
          if (_ytTimers[d.v]) { clearTimeout(_ytTimers[d.v]); delete _ytTimers[d.v]; }
        });
      } catch (er) {}
    }
    if (state.ytOk[vid] || _ytTimers[vid]) return;
    _ytTimers[vid] = setTimeout(function () {
      delete _ytTimers[vid];
      if (state.ytOk[vid]) return;
      state.ytFailed[vid] = true;
      if (state.stack[state.stack.length - 1] === "lesson") repaint();
    }, YT_TIMEOUT_MS);
  }

  function stopAudio() {
    state.audioKind = null;
    try { if (SND()) SND().stop(); } catch (e) {}
    try { if (PS()) PS().stop(); } catch (e) {} // pocketsteth
    try { if (window.SMD_CLINIX_AUDIO) SMD_CLINIX_AUDIO.stopAll(); } catch (e) {}
  }
  function playAudio(kind) {
    try {
      if (!(window.SMD_CLINIX_AUDIO && SMD_CLINIX_AUDIO.has(kind))) { toast("Sound unavailable on this device"); return; }
      if (!SMD_CLINIX_AUDIO.available()) { toast("This device cannot play generated audio"); return; }
      state.audioKind = kind;
      SMD_CLINIX_AUDIO.play(kind, { breaths: 3, onEnd: function () {
        state.audioKind = null;
        var top = state.stack[state.stack.length - 1];
        if (top === "lesson" || top === "sandbox" || top === "soundlab") repaint();   // soundlab: the Stop button and trace go when the sound ends
      } });
    } catch (e) { state.audioKind = null; }
  }

  /* ── actions ─────────────────────────────────────────────────────────────── */

  function openDisease(id) {
    if (diseaseLocked(id)) { haptic("light"); showLocked(function () { if (!diseaseLocked(id)) openDisease(id); }); return; }
    state.diseaseId = id;
    state.loading = true;
    go("disease");
    C().loadDisease(id).then(function (built) {
      // Open A, back out, open B before A's fetch resolves - A's response can land after B's. Only
      // apply it if this disease is still the one the student is looking at (same guard shape as
      // vivaAnswer's state.vivaCurrent !== cur check).
      if (state.diseaseId !== id) return;
      state.loading = false;
      if (built && locked(built.system)) { state.built = null; back(); showLocked(function () { if (!locked(built.system)) openDisease(id); }); return; }
      state.built = built;
      if (!built) { state.jumpAssess = false; toast("Could not load this topic"); back(); return; }
      repaint();
      // Arrived from the OSCE or viva picker: land on the stations, not the top of the pathway.
      if (state.jumpAssess) {
        state.jumpAssess = false;
        try {
          var as = document.getElementById("cxAssess"), sc = host();
          if (as && sc) sc.scrollTop = Math.max(0, as.offsetTop - 72);
        } catch (e) {}
      }
    });
  }

  function openLesson(skillId) {
    state.skillId = skillId;
    state.turns = C().lessonFor(state.built, skillId, state.chapterId);
    state.turnIndex = 0;
    state.answered = {};
    state.revealed = {};
    state.tutorLog = [];
    state.diaFocus = "both";
    state.diaZone = null;
    state.diaMode = null;
    state.diaView = "both";
    stopAudio();
    if (P()) P().savePosition({ diseaseId: state.diseaseId, chapterId: state.chapterId, skillId: skillId, turnIndex: 0 });
    go("lesson");
  }

  function nextTurn() {
    if (state.turnIndex < state.turns.length - 1) {
      stopAudio();
      state.turnIndex++;
      if (P()) P().savePosition({ diseaseId: state.diseaseId, chapterId: state.chapterId, skillId: state.skillId, turnIndex: state.turnIndex });
      haptic("tap");
      repaint();
    }
  }
  function prevTurn() {
    if (state.turnIndex > 0) {
      stopAudio(); state.turnIndex--; haptic("tap"); repaint(); }
  }

  function answer(given) {
    var i = state.turnIndex, t = state.turns[i];
    if (!t || (t.kind !== "ask" && t.kind !== "check") || state.answered[i]) return;
    var res = M().markAnswer(t.probe, given);
    state.answered[i] = { correct: res.correct, given: given, missed: res.missed || [] };
    // Every mode writes the same per-skill record. This is what makes competency cross-modal.
    if (P()) P().record(state.skillId, res.correct, { mode: "learn", probe: t.probe.q, given: String(given) });
    haptic(res.correct === true ? "success" : res.correct === false ? "warning" : "tap");
    repaint();
  }

  function revealAnswer() {
    var i = state.turnIndex, t = state.turns[i];
    if (!t || (t.kind !== "ask" && t.kind !== "check") || state.answered[i]) return;
    state.answered[i] = { correct: null, given: "", revealed: true, missed: [] };
    if (P()) P().record(state.skillId, null, { mode: "learn", probe: t.probe.q, given: "(shown)" });
    haptic("tap");
    repaint();
  }

  function finishLesson() {
    if (P()) {
      P().completeLesson(state.skillId, state.diseaseId);
      P().savePosition({ diseaseId: state.diseaseId, chapterId: state.chapterId, skillId: state.skillId, turnIndex: 0 });
    }
    try {
      var dName = (state.built && state.built.disease && state.built.disease.name) || "";
      var sTitle = (state.skill && state.skill.title) || "";
      document.dispatchEvent(new CustomEvent("smd:clinix-completed", {
        detail: { diseaseId: state.diseaseId, diseaseName: dName, skillId: state.skillId, skillTitle: sTitle }
      }));
    } catch (e) {}
    if (!celebrate("Lesson completed", (state.built && state.built.disease && state.built.disease.name) || "CliniX", "clinix-lesson:" + state.diseaseId + ":" + state.skillId)) haptic("success");
    habitNote("lesson", state.diseaseId);
    back();
  }

  function startStation(id) {
    var st = C().stationFor(state.built, id);
    if (!st) { toast("Station unavailable"); return; }
    var sts = (state.built.disease.osce && state.built.disease.osce.stations) || [];
    state.stationDef = null;
    for (var i = 0; i < sts.length; i++) if (sts[i].id === id) state.stationDef = sts[i];
    state.station = st;
    state.stationMode = "exam";
    state.stationStarted = false;
    state.stationChecked = {};
    state.stationResult = null;
    state.stationTimeUp = false;
    state.stationUsed = 0;
    state.stationEndsAt = 0;
    state.examSession = null;
    state.stationAttempt = (state.stationAttempt || 0) + 1;
    stopTimer();
    go("station");
  }

  /* Surgical tick: rewrite the clock text only. Repainting the whole station once a second was
   * both the scroll bug above and a needless rebuild of a 34-item checklist. */
  function tickTimer() {
    var el = document.querySelector("#clinixRoot .cx-timer");
    if (!el) { repaint(); return; }
    var left = stationLeft();
    // The time has its own span. Writing into the FIRST span put the countdown into the timer
    // icon's glyph and left the visible clock frozen at the starting time.
    var t = el.querySelector(".cx-timer-t");
    if (t) t.textContent = fmtClock(left);
    if (left <= 30) el.classList.add("cx-timer--low"); else el.classList.remove("cx-timer--low");
    // Screen readers hear two warnings, not a number every second.
    if (left === 60 || left === 30) {
      var live = document.getElementById("cxStationLive");
      if (live) live.textContent = (left === 60 ? "One minute" : "30 seconds") + " left";
      haptic("light");
    }
  }

  function startTimer() {
    stopTimer();
    state.stationTimer = setInterval(function () {
      if (state.stack[state.stack.length - 1] !== "station" || state.stationResult) { stopTimer(); return; }
      if (Date.now() >= state.stationEndsAt) { state.stationTimeUp = true; finishStation(); return; }
      tickTimer();
    }, 1000);
  }
  function stopTimer() { if (state.stationTimer) { clearInterval(state.stationTimer); state.stationTimer = null; } }

  function finishStation() {
    stopTimer();
    state.stationUsed = Math.min(state.station.seconds, state.station.seconds - stationLeft());
    var r;
    var isExam = (state.stationMode || "exam") === "exam" && state.examSession;
    if (isExam) {
      r = state.examSession.score(state.stationTimeUp);
    } else {
      var checked = [];
      for (var k in state.stationChecked) if (state.stationChecked[k]) checked.push(k);
      r = M().scoreStation(state.station, checked);
    }
    state.stationResult = r;
    habitNote("station");
    /* One recorded attempt per CHECKLIST ITEM, exactly like Learn and Viva record one per probe.
     *
     * This used to collapse every item for a skill into a single verdict -
     * record(sid, ps.correct === ps.seen) - so ticking 5 of 6 items filed one hard WRONG against
     * the whole skill, and a student who examined the chest well twice was told chest expansion
     * was a weak area. Recording each item keeps the store's seen/correct counters proportionate
     * (5 right, 1 wrong) with no threshold to argue about, and gives the miss log the ONE thing
     * that makes "Weak areas" useful: which step was actually missed. */
    if (P()) {
      for (var n = 0; n < state.station.items.length; n++) {
        var it = state.station.items[n];
        if (!it.skillId) continue;
        var got;
        var given;
        if (isExam) {
          var ans = r.picks && r.picks[it.id];
          got = !!(ans && ans.isCorrect);
          given = ans ? (ans.pickedText || (got ? "(performed)" : "(incorrect)")) : "(not attempted)";
        } else {
          got = !!state.stationChecked[it.id];
          given = got ? "(performed)" : "(not performed)";
        }
        P().record(it.skillId, got, {
          mode: "osce",
          probe: it.label || it.text || state.station.title,
          given: given
        });
      }
    }
    haptic(r.passed ? "success" : "error");
    repaint();
  }

  // MBBS/PG is a student preference (persisted via SMD_CLINIX_FLAGS, same "?query -> localStorage
  // -> default" pattern as every other CliniX flag), never an authoring flag. mbbs caps at level 3
  // (no postgraduate-tier probes); pg starts one level higher and can reach level 4.
  function vivaTier() { return flagVal("smd_clinix_viva_tier") === "pg" ? "pg" : "mbbs"; }
  function vivaTierOpts(tier) { return tier === "pg" ? { startLevel: 2, maxLevel: 4 } : { startLevel: 1, maxLevel: 3 }; }
  function flagVal(k) { try { return window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.get(k); } catch (e) { return null; } }

  function startViva() {
    var tier = vivaTier(), opts = vivaTierOpts(tier);
    var v = C().vivaFor(state.built, opts);
    if (!v || !v.pool.length) { toast("No viva questions available yet"); return; }
    state.viva = v;
    state.vivaState = { level: v.startLevel, asked: {}, count: 0, best: v.startLevel, lastAnswer: null, tier: tier };
    state.vivaCurrent = M().nextVivaQuestion(v, state.vivaState);
    state.vivaSpokenFor = null;
    go("viva");
  }

  // Switching tier ends the current viva and restarts fresh at the new tier's floor - a mid-session
  // jump in difficulty would be a strange examiner, not an adaptive one.
  function vivaSetTier(tier) {
    try { window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.set("smd_clinix_viva_tier", tier); } catch (e) {}
    if (state.viva) startViva();
  }

  // The AI examiner is used ONLY when the free, offline check in markAnswer() cannot decide
  // (a probe with no accept[] list - res.needsJudge). Every probe WITH an accept list is graded
  // for free, instantly, no network call - that is most probes, so this is the exception path,
  // not the default one. That is the entire cost design: MaiK never generates a viva question,
  // and is only ever asked to examine an answer the deterministic check could not grade itself.
  function vivaAnswer(given) {
    var cur = state.vivaCurrent;
    if (!cur || state.vivaState.lastAnswer) return;
    var res = M().markAnswer(cur.q.probe, given);
    state.vivaState.count++;   // answering counts now, whether or not a verdict is in yet
    if (state.vivaState.count >= 3 && !state.vivaState.habitNoted) { state.vivaState.habitNoted = true; habitNote("viva"); }   // three answers: a viva session for the daily plan
    if (res.needsJudge && flag("smd_clinix_tutor") && window.SMD_CLINIX_TUTOR && SMD_CLINIX_TUTOR.vivaAvailable()) {
      state.vivaState.lastAnswer = { correct: null, given: given, pending: true };
      repaint();
      SMD_CLINIX_TUTOR.judgeVivaAnswer(cur.q.probe, given).then(function (r) {
        // The student may already have moved on (tapped Next while MaiK was still examining) -
        // only apply the verdict if this is still the same unanswered question.
        if (state.vivaCurrent !== cur || !state.vivaState.lastAnswer || !state.vivaState.lastAnswer.pending) return;
        applyVivaVerdict(cur, given, r);
      });
      return;
    }
    finishVivaAnswer(cur, given, res.correct);
  }

  function finishVivaAnswer(cur, given, correct, examinerFeedback, examinerVerdict) {
    state.vivaState.lastAnswer = { correct: correct, given: given, examinerFeedback: examinerFeedback || "", examinerVerdict: examinerVerdict || "" };
    if (P()) P().record(cur.q.skillId, correct, { mode: "viva", probe: cur.q.probe.q, given: String(given) });
    /* Three outcomes, three signals. `null` means MaiK could not judge the answer (offline, quota,
     * timeout) - vivaNext deliberately refuses to demote the student for it, so buzzing the
     * wrong-answer haptic contradicted the module's own rule and told them they had failed. */
    haptic(correct === true ? "success" : correct === null ? "light" : "warning");
    repaint();
  }

  function applyVivaVerdict(cur, given, r) {
    if (!r || r.error) {
      // MaiK could not judge it (offline, quota, timeout) - degrade honestly to the neutral
      // "needs a human to check" state rather than pretending it was marked.
      finishVivaAnswer(cur, given, null);
      return;
    }
    // partial and incorrect both count as not-yet-correct for mastery (same strict rule as the
    // keyword check: mastery is not one lucky answer), but the student still sees MaiK's real
    // feedback distinguishing "nearly there" from "wrong".
    var correct = r.verdict === "correct" ? true : false;
    finishVivaAnswer(cur, given, correct, r.feedback, r.verdict);
  }

  // Opt-in second opinion on an answer the offline check already graded for free. Never automatic -
  // the student explicitly taps for it, so it never adds cost unless they choose to spend it.
  function vivaAskMaik() {
    var cur = state.vivaCurrent, a = state.vivaState.lastAnswer;
    if (!cur || !a || a.pending || a.revealed || a.examinerVerdict) return;
    if (!(window.SMD_CLINIX_TUTOR && SMD_CLINIX_TUTOR.vivaAvailable())) { toast("MaiK is not available right now"); return; }
    a.pending = true;
    repaint();
    SMD_CLINIX_TUTOR.judgeVivaAnswer(cur.q.probe, a.given).then(function (r) {
      if (state.vivaCurrent !== cur || state.vivaState.lastAnswer !== a) return;
      a.pending = false;
      if (r && r.verdict) { a.examinerFeedback = r.feedback; a.examinerVerdict = r.verdict; }
      else toast((r && r.message) || "MaiK could not review that just now");
      repaint();
    });
  }

  /* ── Voice mode: MaiK speaks the question, the student answers by voice ────
   * Reuses the app's existing on-device speech stack rather than building anything new -
   * native TextToSpeech (same Capacitor plugin maik-ask.js already uses for spoken history-
   * taking) and SMD_VOICE.listen (the same on-device STT MaiK Ask and MaiK Scribe use). Audio
   * never leaves the device either way, and this never touches the AI examiner endpoint - voice
   * mode only changes how the ANSWER gets into the textbox, not who grades it. */
  function speakText(text) {
    text = String(text || "").trim(); if (!text) return;
    try {
      var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech;
      if (P && P.speak) P.speak({ text: text, lang: "en-IN", rate: 1.0, pitch: 1.0, category: "playback" }).catch(function () {});
    } catch (e) {}
  }

  function vivaVoiceToggle() {
    var on = flag("smd_clinix_viva_voice");
    try { window.SMD_CLINIX_FLAGS && SMD_CLINIX_FLAGS.set("smd_clinix_viva_voice", !on); } catch (e) {}
    if (on) vivaStopListening();
    repaint();
  }

  // Hard cleanup for navigating away entirely (go()/closeMod()) - always kills the session outright,
  // transcribing or not, since there is no screen left to show the result on.
  function vivaStopListening() {
    if (state.vivaListenHandle) { try { state.vivaListenHandle.stop(); } catch (e) {} state.vivaListenHandle = null; }
    state.vivaListening = false;
    state.vivaTranscribing = false;
  }

  // Whisper ("clinical") first, since the student explicitly wants it and it is the more accurate
  // on-device model - but it is NOT built for every platform yet (see voice.js's own gating), and
  // SMD_VOICE never silently falls back to the cloud for it. If Whisper genuinely is not available
  // here, retry once with the device's default on-device recognizer rather than leaving voice mode
  // dead - both keep audio on-device, this only changes which local model transcribes it.
  // Dictation continues what was typed rather than replacing it.
  function joinSpoken(typed, spoken) {
    var a = String(typed || "").trim(), b = String(spoken || "").trim();
    if (!a) return b;
    if (!b) return a;
    return a + " " + b;
  }

  function vivaMicToggle() {
    // Whisper (the "clinical" engine, now registered on Android too) is a BATCH engine: it never
    // streams live captions, and only produces a transcript once stop() is called, which then
    // takes a few seconds of on-device CPU inference. The old code treated a manual stop tap as
    // fully idle immediately (mic reverted to "tap to speak", empty textbox, no indication
    // anything was happening) for that whole multi-second gap, then silently auto-submitted
    // whatever came back - which reads exactly like "voice input does not work", and a student
    // who taps the mic again during that silent gap orphans the pending transcript entirely (a
    // fresh session supersedes it via the native-bridge session token, so it is discarded when it
    // finally arrives). Show the gap honestly instead, and block a second tap during it.
    if (state.vivaTranscribing) { toast("Still transcribing your answer - one moment"); return; }
    if (state.vivaListening) {
      state.vivaListening = false;
      state.vivaTranscribing = true;
      repaint();
      try { if (state.vivaListenHandle) state.vivaListenHandle.stop(); } catch (e) {}
      return;
    }
    if (!(window.SMD_VOICE && SMD_VOICE.listen)) { toast("Voice input is not available on this device"); return; }
    /* #cxAnswer is re-rendered from state.vivaPartial on every repaint, and typed text lives only
     * in the DOM until submit - so blanking vivaPartial here and repainting DESTROYED whatever the
     * student had already written. Carry it over instead and let dictation continue the sentence. */
    var typed = textAnswer();
    state.vivaPartial = typed;
    state.vivaListening = true;
    // Captured so a transcript that arrives after the student has moved to a DIFFERENT viva
    // question (not just left the screen, which vivaStopListening already handles) is discarded
    // rather than wrongly answering the new question with old speech.
    var startedFor = state.vivaCurrent;
    repaint();
    function onFinal(t) {
      state.vivaListenHandle = null;
      state.vivaListening = false;
      state.vivaTranscribing = false;
      if (state.vivaCurrent !== startedFor) { repaint(); return; }
      state.vivaPartial = joinSpoken(typed, t);
      vivaSubmitVoiceAnswer();
    }
    function onPartial(t) { state.vivaPartial = joinSpoken(typed, t); try { var el = document.getElementById("cxAnswer"); if (el) el.value = state.vivaPartial; } catch (e) {} }
    function fail() { state.vivaListening = false; state.vivaTranscribing = false; state.vivaListenHandle = null; toast("Voice input is not available on this device"); repaint(); }
    // SMD_VOICE.listen({engine:"clinical"}) calls onError SYNCHRONOUSLY (before it returns) on any
    // platform where Whisper isn't registered (a bug fixed for Android on 2026-08-23, but still the
    // right defensive shape - e.g. a build with the plugin missing). When that happens, the
    // fallback started inside onError below already ran, and state.vivaListenHandle is already
    // correctly set (or fail() already toasted), by the time this outer call returns null. The
    // old code assigned that null straight into state.vivaListenHandle here, clobbering the
    // fallback's real handle and toasting "unavailable" even though native STT had just started
    // listening - orphaned, with no stop handle, and the mic UI wrongly showing off. Guard the
    // assignment on truthiness so a genuine (non-Android) clinical success is still recorded, and
    // a synchronous failure never overwrites what onError already decided.
    var handle = SMD_VOICE.listen({
      engine: "clinical", language: "en", noCloud: true,
      onPartial: onPartial, onFinal: onFinal,
      onError: function (why) {
        if (why === "clinical-unavailable") {
          var fh = SMD_VOICE.listen({ language: "en", noCloud: true, onPartial: onPartial, onFinal: onFinal, onError: fail });
          if (fh) state.vivaListenHandle = fh; else fail();
          return;
        }
        fail();
      }
    });
    if (handle) state.vivaListenHandle = handle;
  }

  // Spoken final answer submits directly - a real oral viva does not pause for the student to
  // proofread before the examiner hears it. The transcript is still shown in the textbox first,
  // so if it heard the answer wrong the student sees why, and can retype before tapping Answer if
  // they stop the mic instead of letting it auto-submit (vivaMicToggle only auto-submits onFinal).
  function vivaSubmitVoiceAnswer() {
    var given = (state.vivaPartial || "").trim();
    state.vivaPartial = "";
    if (!given) { repaint(); return; }
    vivaAnswer(given);
  }

  /* Same rule as the lesson: shown is not known. A real examiner would move you DOWN a level for
   * not knowing, so revealing does too. */
  function vivaReveal() {
    var cur = state.vivaCurrent;
    if (!cur || state.vivaState.lastAnswer) return;
    state.vivaState.lastAnswer = { correct: null, given: "", revealed: true };
    state.vivaState.count++;
    if (P()) P().record(cur.q.skillId, null, { mode: "viva", probe: cur.q.probe.q, given: "(shown)" });
    haptic("tap");
    repaint();
  }

  function vivaNext() {
    var s = state.vivaState, cur = state.vivaCurrent;
    if (!cur) return;
    s.asked[cur.key] = 1;
    var la = s.lastAnswer;
    // correct===null covers two very different cases: the student explicitly gave up
    // (revealed:true - demote, same as always) and MaiK could not judge an AI-needed answer
    // (offline/timeout/quota - not the student's fault, hold the level rather than punish them
    // for an infrastructure failure they had no control over).
    if (!(la && la.correct === null && !la.revealed)) {
      s.level = M().adaptLevel(s.level, la && la.correct === true, state.viva.maxLevel);
    }
    if (s.level > s.best) s.best = s.level;
    s.lastAnswer = null;
    state.vivaCurrent = M().nextVivaQuestion(state.viva, s);
    repaint();
  }

  function askMaik() {
    if (!(window.SMD_CLINIX_TUTOR && SMD_CLINIX_TUTOR.available())) {
      toast("The tutor needs MaiK, which is not available right now");
      return;
    }
    haptic("tap");
    go("tutor");
  }

  /* Everything MaiK needs to stop being generic: where the student is, what the lesson itself says
   * about the current step, and what they keep getting wrong. */
  function tutorContext() {
    var t = state.turns[state.turnIndex] || {};
    var b = state.built;
    var sk = b ? C().skill(b, state.skillId) : null;
    var chTitle = "";
    if (b) {
      var chs = (b.disease && b.disease.chapters) || [];
      for (var i = 0; i < chs.length; i++) if (chs[i].id === state.chapterId) chTitle = chs[i].title;
    }
    return {
      system: state.systemId,
      systemTitle: b && b.system ? b.system.title : "",
      diseaseId: state.diseaseId,
      diseaseName: b && b.disease ? b.disease.name : "",
      chapterId: state.chapterId,
      chapterTitle: chTitle,
      skillId: state.skillId,
      skillTitle: sk ? sk.title : "",
      turnKind: t.kind,
      turnHeading: t.heading || "",
      stepWhy: sk ? sk.why : "",
      recentMisses: P() ? P().misses(5) : []
    };
  }

  function renderTutor(host) {
    var ctx = tutorContext();
    var html = header("Ask MaiK", ctx.skillTitle || ctx.diseaseName);
    html += '<div class="cx-tutor-ctx">' + ic("school") +
      "<span>Teaching you about <b>" + esc(ctx.skillTitle || ctx.diseaseName || "this lesson") + "</b></span></div>";

    html += '<div class="cx-tutor-log">';
    for (var i = 0; i < state.tutorLog.length; i++) {
      var turn = state.tutorLog[i];
      html += '<div class="cx-tq">' + esc(turn.q) + "</div>";
      if (turn.pending) {
        html += '<div class="cx-ta cx-ta--pending">' + (turn.partial ? esc(turn.partial) : "Thinking...") + "</div>";
      } else if (turn.error) {
        html += '<div class="cx-ta cx-ta--err">' + ic("cloud_off") + " " + esc(turn.error) + "</div>";
      } else {
        html += '<div class="cx-ta' + (turn.blocked ? " cx-ta--blocked" : "") + '">' + esc(turn.a) + "</div>";
      }
    }
    html += "</div>";

    if (!state.tutorLog.length) {
      html += '<div class="cx-tutor-hints"><div class="cx-sec-h">Try asking</div>';
      var hints = ["Why do we do this step?", "What would I find in this disease?", "What do students usually get wrong here?"];
      for (var h = 0; h < hints.length; h++) {
        html += '<button type="button" class="cx-hint" data-act="cx-tutor-hint" data-q="' + esc(hints[h]) + '">' + esc(hints[h]) + "</button>";
      }
      html += "</div>";
    }

    html += '<div class="cx-tutor-input">' +
      '<textarea class="cx-input" id="cxTutorQ" rows="2" placeholder="Ask about this step"></textarea>' +
      '<button type="button" class="cx-btn cx-btn--primary" data-act="cx-tutor-send">Ask</button></div>';
    html += '<div class="cx-disclaimer">The tutor teaches. It does not give doses and it never advises about a real patient.</div>';
    host.innerHTML = html;
  }

  function tutorSend(question) {
    question = String(question || "").trim();
    if (!question) { toast("Type a question first"); return; }
    var entry = { q: question, pending: true, partial: "" };
    /* Captured so an answer that arrives after the student opened a DIFFERENT lesson is dropped.
     * openLesson replaces state.tutorLog wholesale, and the old closure kept writing into the
     * detached array - invisible, but it still fired a haptic and a repaint for an answer that
     * belonged to a lesson no longer on screen. Same shape as the viva's startedFor guard. */
    var log = state.tutorLog;
    log.push(entry);
    repaint();

    SMD_CLINIX_TUTOR.answer(tutorContext(), question, function (accumulated) {
      if (state.tutorLog !== log) return;
      entry.partial = accumulated;
      if (state.stack[state.stack.length - 1] === "tutor") repaint();
    }).then(function (r) {
      if (state.tutorLog !== log) return;
      entry.pending = false;
      if (!r || r.error) {
        entry.error = r && r.error === "quota"
          ? "You have reached today's CliniX tutor limit. It resets at midnight."
          : "MaiK could not answer just now. Try again in a moment.";
      } else {
        entry.a = r.text;
        entry.blocked = !!r.blocked;
      }
      haptic("tap");
      repaint();
    });
  }

  function textAnswer() {
    var el = document.getElementById("cxAnswer");
    return el ? String(el.value || "").trim() : "";
  }

  /* ── events ──────────────────────────────────────────────────────────────── */

  function onClick(e) {
    var t = e.target.closest && e.target.closest("[data-act]");
    if (!t) return;
    var act = t.getAttribute("data-act") || "";
    var id = t.getAttribute("data-id");

    switch (act) {
      /* Open the app's own calculator. CliniX stays OPEN behind it: the lift rule in clinix.css
       * (html.cx-lock .mc-overlay) puts it above the CliniX overlay, so the student returns to the
       * same lesson step on closing it. Without that lift it opens invisibly behind. */
      case "cx-calc":
        haptic("tap");
        try { if (window.MEDCALC && MEDCALC.open) { MEDCALC.open(id); return; } } catch (er) {}
        toast("Calculators are still loading");
        return;

      case "cx-close": haptic("light"); closeMod(); return;
      case "cx-back": haptic("light"); back(); return;
      case "cx-rfig": {
        var rfk = t.getAttribute("data-rf-key") || "", rfb = t.getAttribute("data-rf-bucket") || "clinix", rfi = parseInt(t.getAttribute("data-i"), 10) || 0;
        var rlist = redrawListFor(rfk, rfb), ritem = rlist[rfi];
        if (!ritem) return;
        haptic("tap");
        if (window.SMD_IMGLIB && SMD_IMGLIB.openList) { SMD_IMGLIB.openList(rlist, rfi); return; }
        if (window.PREP_VIEWER && PREP_VIEWER.open) {
          var im = t.querySelector ? t.querySelector("img") : null;
          var rs = (im && im.currentSrc) || (im && im.getAttribute("src") && im.getAttribute("src").indexOf("data:image/gif") !== 0 && im.getAttribute("src").charAt(0) !== "#" ? im.getAttribute("src") : "") || redrawSrcUrl(ritem.s);
          PREP_VIEWER.open({ src: rs, alt: ritem.a || ritem.t, caption: ritem.c || ritem.t, legend: ritem.c || ritem.t, isRedraw: true, from: t });
        }
        return;
      }

      case "cx-system":
        if (locked(C() && C().systemById(state.catalog, id))) {
          haptic("light");
          showLocked(function () { if (!locked(C() && C().systemById(state.catalog, id))) { state.systemId = id; go("system"); } });
          return;
        }
        state.systemId = id; haptic("tap"); go("system"); return;
      case "cx-disease": haptic("tap"); openDisease(id); return;
      case "cx-chapter": state.chapterId = id; haptic("tap"); go("chapter"); return;
      case "cx-lesson": haptic("tap"); openLesson(id); return;
      case "cx-competency": haptic("tap"); go("competency"); return;
      case "cx-skills": haptic("tap"); openSkills(); return;
      case "cx-skill-sys": haptic("tap"); state.skillSys = id || ""; refreshSkillsList(); return;
      case "cx-skill": haptic("tap"); openSkillLesson(id); return;

      case "cx-turn-next": nextTurn(); return;
      case "cx-turn-prev": prevTurn(); return;
      case "cx-lesson-done": finishLesson(); return;
      case "cx-answer": answer(parseInt(t.getAttribute("data-i"), 10)); return;
      /* Revealing is allowed, but it is recorded as SEEN and never as correct. The store already
       * treats a null result that way, so a revealed answer cannot mint mastery. Making it easy to
       * peek is good teaching; letting a peek count as knowing it is not. */
      case "cx-answer-show": revealAnswer(); return;
      case "cx-answer-text": {
        var v = textAnswer();
        if (!v) { toast("Write an answer first"); return; }
        answer(v); return;
      }
      case "cx-reveal":
        state.revealed[parseInt(t.getAttribute("data-i"), 10)] = true;
        haptic("tap"); repaint(); return;
      case "cx-selfcheck":
        state.stationChecked["doit:" + id] = !state.stationChecked["doit:" + id];
        haptic("tap"); repaint(); return;

      case "cx-station": haptic("tap"); startStation(id); return;
      case "cx-station-mode":
        state.stationMode = t.getAttribute("data-mode") || "exam";
        haptic("tap"); repaint(); return;
      case "cx-station-start":
        state.stationStarted = true;
        state.stationEndsAt = Date.now() + (state.station ? state.station.seconds : 300) * 1000;
        if ((state.stationMode || "exam") === "exam") {
          if (typeof window !== "undefined" && window.SMD_CLINIX_OSCE_EXAM) {
            state.examSession = window.SMD_CLINIX_OSCE_EXAM.createSession(state.station, {
              pool: (state.built && state.built.skills) || (state.skillsAll && state.skillsAll.skills),
              attempt: state.stationAttempt || 1
            });
          }
        }
        startTimer();
        haptic("tap"); repaint(); return;
      case "cx-exam-pick": {
        if (!state.examSession) return;
        var optIdx = parseInt(t.getAttribute("data-idx"), 10);
        var res = state.examSession.pickOption(optIdx);
        if (res) {
          haptic(res.isCorrect ? "success" : "error");
          repaint();
        }
        return;
      }
      case "cx-exam-next":
        if (state.examSession) {
          state.examSession.continueAfterFeedback();
          if (state.examSession.getStateKind() === "done") {
            finishStation();
          } else {
            haptic("tap");
            repaint();
          }
        }
        return;
      case "cx-arrange-place":
        if (state.examSession) {
          state.examSession.placeArrangeItem(id);
          haptic("tap");
          repaint();
        }
        return;
      case "cx-arrange-remove":
        if (state.examSession) {
          state.examSession.removeArrangeItem(id);
          haptic("tap");
          repaint();
        }
        return;
      case "cx-arrange-confirm":
        if (state.examSession) {
          var arrRes = state.examSession.confirmArrange();
          if (arrRes) {
            haptic(arrRes.passed ? "success" : "light");
            repaint();
          }
        }
        return;
      case "cx-arrange-next":
        if (state.examSession) {
          state.examSession.continueAfterArrange();
          if (state.examSession.getStateKind() === "done") {
            finishStation();
          } else {
            haptic("tap");
            repaint();
          }
        }
        return;
      case "cx-station-check":
        state.stationChecked[id] = !state.stationChecked[id];
        haptic("tap"); repaint(); return;
      case "cx-station-finish": finishStation(); return;
      case "cx-station-retry":
        if (!state.stationDef) { toast("Could not restart this station"); back(); return; }
        startStation(state.stationDef.id); return;

      case "cx-dia-dual-view": state.diaViewMode = id; haptic("tap"); repaint(); return;
      case "cx-dia-focus": state.diaFocus = id; haptic("tap"); repaint(); return;
      case "cx-dia-mode": state.diaMode = id; haptic("tap"); repaint(); return;
      case "cx-dia-view": state.diaView = id; haptic("tap"); repaint(); return;
      case "cx-dia-zone":
      case "cx-dia-region": state.diaZone = (state.diaZone === id ? null : id); haptic("tap"); repaint(); return;
      case "cx-wide-toggle": {
        var w = document.getElementById(id);
        if (w) w.classList.toggle("cx-widewrap--open");
        haptic("tap"); return;
      }
      // Tapping an auscultation site both selects it AND plays what you would hear there. That
      // pairing is the point: the site and the sound are one fact, not two.
      case "cx-dia-ausc": {
        var same = state.diaZone === id;
        state.diaZone = same ? null : id;
        stopAudio();
        if (!same && window.SMD_CLINIX_DIAGRAMS && window.SMD_CLINIX_AUDIO) {
          var snd = SMD_CLINIX_DIAGRAMS.soundFor(id);
          if (snd) playAudio(snd);
        }
        haptic("tap"); repaint(); return;
      }
      case "cx-watch": {
        openExternal("https://www.youtube.com/watch?v=" + id);
        haptic("tap"); return;
      }
      case "cx-sound-filter": {
        state.diaMode = id || "all";
        haptic("tap"); repaint(); return;
      }
      case "cx-audio": {
        if (state.audioKind === id) stopAudio(); else playAudio(id);
        haptic("tap"); repaint(); return;
      }
      case "cx-case": haptic("tap"); startCase(id); return;
      case "cx-case-blind": haptic("tap"); startCase(id, { blind: true }); return;
      case "cx-case-maneuver": {
        state.activeManeuver = id;
        if (window.SMD_CLINIX_ENGINE && state.caseDef) {
          if (!state.engineCaseState) state.engineCaseState = SMD_CLINIX_ENGINE.createCaseState(state.caseDef, { blind: !!state.caseBlind });
          var mRes = SMD_CLINIX_ENGINE.applyManeuver(state.engineCaseState, id);
          if (mRes && mRes.vitals) state.caseVitals = mRes.vitals;
          if (window.SMD_CLINIX_WATCH) {
            try {
              var pProfile = SMD_CLINIX_ENGINE.getPulseProfile(state.engineCaseState);
              SMD_CLINIX_WATCH.publishPulse(pProfile);
            } catch (e) {}
          }
        }
        haptic("tap"); repaint(); return;
      }
      case "cx-case-ask": {
        var ce = document.getElementById("cxCaseQ");
        var cq = ce ? String(ce.value || "").trim() : "";
        if (ce) ce.value = "";
        caseAsk(cq); return;
      }
      case "cx-case-exam": {
        state.caseReveal["ex:" + id] = true;
        if (state.caseTaken.examined.indexOf(id) < 0) state.caseTaken.examined.push(id);
        haptic("tap"); repaint(); return;
      }
      case "cx-case-ix": {
        state.caseReveal["ix:" + id] = true;
        if (state.caseTaken.investigated.indexOf(id) < 0) state.caseTaken.investigated.push(id);
        haptic("tap"); repaint(); return;
      }
      case "cx-case-next": caseNext(); return;
      case "cx-case-chips": state.caseChipsOpen = !state.caseChipsOpen; haptic("tap"); repaint(); return;
      // Asking a topic by tapping its chip is the same event as typing the question: the patient
      // answers from the script, and the topic is credited exactly once either way.
      case "cx-case-topic": {
        var tcd = state.caseDef, topic = tcd && tcd.history && tcd.history[id];
        if (!topic) return;
        state.caseSuggest = [];
        state.caseLog.push({ q: prettySkill(id) + "?", a: topic.reply });
        if (state.caseTaken.asked.indexOf(id) < 0) state.caseTaken.asked.push(id);
        haptic("tap"); repaint(); return;
      }
      case "cx-ddx-pick": {
        var at = state.ddxPicks.indexOf(id);
        if (at >= 0) state.ddxPicks.splice(at, 1); else state.ddxPicks.push(id);
        haptic("tap");
        // Repaint only the two regions that changed. A full repaint would destroy the search input
        // the student is typing in, which is the same defect the physiology sandbox had.
        var pk = document.getElementById("cxDdxPicked"), rs = document.getElementById("cxDxResults");
        if (pk && rs) { pk.innerHTML = ddxPickedHTML(); rs.innerHTML = dxResultsHTML(true); }
        else repaint();
        return;
      }
      case "cx-dx-pick": {
        state.dxPick = (state.dxPick === id) ? "" : id;
        haptic("tap");
        var rs2 = document.getElementById("cxDxResults");
        if (rs2) { rs2.innerHTML = dxResultsHTML(false); repaintPickedChips(); } else repaint();
        return;
      }
      case "cx-dx-system": {
        state.ddxSystem = id || "";
        haptic("tap"); repaint(); return;
      }
      case "cx-dx-hint": {
        var dxh = DX();
        var maxH = dxh ? dxh.hints(state.caseDef, state.dxVocab, caseSystemId()).length : 0;
        state.ddxHintLevel = Math.min((state.ddxHintLevel || 0) + 1, maxH);
        haptic("tap"); repaint(); return;
      }
      case "cx-plan-pick": {
        // Toggle in place. A repaint here replaced every option button, so a student ticking four
        // boxes in quick succession lost all but the first: the later taps landed on dead nodes.
        var pat = state.planPicks.indexOf(id);
        var on = pat < 0;
        if (on) state.planPicks.push(id); else state.planPicks.splice(pat, 1);
        t.classList.toggle("cx-mcq-opt--on", on);
        var box = t.querySelector(".cx-mcq-box .material-symbols-rounded");
        if (box) box.textContent = on ? "check_box" : "check_box_outline_blank";
        var pc = document.getElementById("cxPlanCount");
        if (pc) pc.textContent = state.planPicks.length + " selected";
        haptic("tap"); return;
      }
      case "cx-case-retry": startCase(state.caseDef.id); return;
      case "cx-viva": haptic("tap"); startViva(); return;
      case "cx-viva-answer": {
        var va = textAnswer();
        if (!va) { toast("Write an answer first"); return; }
        vivaAnswer(va); return;
      }
      case "cx-viva-show": vivaReveal(); return;
      case "cx-viva-next": vivaNext(); return;
      case "cx-viva-ask-maik": vivaAskMaik(); return;
      case "cx-viva-tier": haptic("tap"); vivaSetTier(id === "pg" ? "pg" : "mbbs"); return;
      case "cx-viva-voice-toggle": haptic("tap"); vivaVoiceToggle(); return;
      case "cx-viva-mic": haptic("tap"); vivaMicToggle(); return;

      case "cx-practice-osce":
      case "cx-practice-viva":
        haptic("tap"); state.practiceMode = act === "cx-practice-viva" ? "viva" : "osce"; go("practice"); return;
      case "cx-practice-open":
        haptic("tap"); state.jumpAssess = !diseaseLocked(id); openDisease(id); return;

      case "cx-sandbox": haptic("tap"); go("sandbox"); return;
      case "cx-physio-mode": state.physioMode = id; state.physioPreset = ""; haptic("tap"); repaint(); return;
      case "cx-physio-preset": applyPhysioPreset(id); haptic("tap"); repaint(); return;
      // Turning a slider by hand means the student is no longer on the preset, so drop the label
      // rather than leave a teaching note describing numbers that are no longer on screen.
      case "cx-physio-rhythm": state.physioCvs.rhythm = id; state.physioPreset = ""; haptic("tap"); repaint(); return;
      case "cx-physio-valve": state.physioCvs.valve = id; state.physioPreset = ""; haptic("tap"); repaint(); return;
      case "cx-physio-sev": state.physioCvs.severity = id; state.physioPreset = ""; haptic("tap"); repaint(); return;
      case "cx-physio-play": {
        if (state.audioKind === id) stopAudio(); else playAudio(id);
        haptic("tap");
        var po = document.getElementById("cxPhysioOut");
        if (po) po.innerHTML = physioOutHTML(); else repaint();
        var pcg = document.querySelector("#clinixRoot canvas.cx-physio-pcg");
        if (pcg) startWave(pcg, pcg.getAttribute("data-wave"));
        return;
      }

      case "cx-resume": resume(); return;
      case "cx-ask": askMaik(); return;
      case "cx-tutor-hint": tutorSend(t.getAttribute("data-q")); return;
      case "cx-tutor-send": {
        var el = document.getElementById("cxTutorQ");
        var q = el ? String(el.value || "").trim() : "";
        if (el) el.value = "";
        tutorSend(q); return;
      }
      case "cx-authormode":
        try { SMD_CLINIX_FLAGS.set("smd_clinix_draft", true); } catch (er) {}
        C().reset();
        toast("Author mode on. Drafts are now visible.");
        openDisease(state.diseaseId); return;

      case "cx-mode": setMode(id); return;
      case "cx-presentations": haptic("tap"); openPresentations(); return;
      case "cx-presentation": haptic("tap"); openPresentation(id); return;
      case "cx-pres-tab": state.presentationTab = id; haptic("tap"); repaint(); return;
      case "cx-script-gen": haptic("tap"); openScript(id); return;
      case "cx-script-copy": {
        try {
          var sTxt = "";
          var sd = state.scriptData;
          if (sd && sd.sections) {
            for (var si = 0; si < sd.sections.length; si++) sTxt += sd.sections[si].heading + "\n" + sd.sections[si].text + "\n\n";
          }
          if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(sTxt).then(function () { toast("Presentation script copied to clipboard!"); });
          } else {
            toast("Copied script to clipboard");
          }
        } catch (e) { toast("Copied"); }
        haptic("tap"); return;
      }
      case "cx-script-read": scriptReadToggle(); haptic("tap"); return;
      case "cx-abg": haptic("tap"); openAbg(); return;
      case "cx-abg-preset": {
        var pre = ABG_PRESETS[id];
        if (pre) {
          state.abgValues = { ph: pre.ph, paco2: pre.paco2, hco3: pre.hco3, na: pre.na, cl: pre.cl, alb: pre.alb };
          haptic("tap"); repaint();
        }
        return;
      }
      case "cx-abg-calc": {
        var elPh = document.getElementById("cxAbgPh");
        var elPaco2 = document.getElementById("cxAbgPaco2");
        var elHco3 = document.getElementById("cxAbgHco3");
        var elNa = document.getElementById("cxAbgNa");
        var elCl = document.getElementById("cxAbgCl");
        var elAlb = document.getElementById("cxAbgAlb");
        state.abgValues = {
          ph: elPh ? parseFloat(elPh.value) || 7.40 : 7.40,
          paco2: elPaco2 ? parseFloat(elPaco2.value) || 40 : 40,
          hco3: elHco3 ? parseFloat(elHco3.value) || 24 : 24,
          na: elNa ? parseFloat(elNa.value) || 140 : 140,
          cl: elCl ? parseFloat(elCl.value) || 102 : 102,
          alb: elAlb ? parseFloat(elAlb.value) || 4.0 : 4.0
        };
        haptic("tap"); repaint(); return;
      }
      case "cx-spotter": haptic("tap"); openSpotter(); return;
      case "cx-spotter-ans": {
        var optIdx = parseInt(t.getAttribute("data-i"), 10);
        state.spotterAnswers[state.spotterIndex] = optIdx;
        stopSpotterTimer();
        var curQ = SPOTTER_QUESTIONS[state.spotterIndex];
        if (optIdx === (curQ && curQ.correct)) haptic("success"); else haptic("fail");
        repaint(); return;
      }
      case "cx-spotter-next": {
        state.spotterIndex++;
        if (state.spotterIndex >= SPOTTER_QUESTIONS.length) {
          state.spotterDone = true;
          habitNote("spotter", null);
        } else {
          startSpotterTimer();
        }
        haptic("tap"); repaint(); return;
      }
      case "cx-spotter-retry": openSpotter(); return;
      case "cx-chief": haptic("tap"); openChief(); return;
      case "cx-chief-ans": {
        var cOptIdx = parseInt(t.getAttribute("data-i"), 10);
        state.chiefAnswered[state.chiefIndex] = cOptIdx;
        var cCurQ = CHIEF_QUESTIONS[state.chiefIndex];
        if (cOptIdx === (cCurQ && cCurQ.correct)) haptic("success"); else haptic("fail");
        repaint(); return;
      }
      case "cx-chief-next": {
        state.chiefIndex++;
        if (state.chiefIndex >= CHIEF_QUESTIONS.length) {
          state.chiefDone = true;
          habitNote("chief", null);
        }
        haptic("tap"); repaint(); return;
      }
      case "cx-chief-retry": openChief(); return;
      case "cx-soundlab": haptic("tap"); openSoundLab(); return;
      case "cx-hs": case "cx-rs": haptic("tap"); if (SND()) SND().open(act === "cx-hs" ? "heart" : "lung", sndCtx()); return;
      case "cx-ps": haptic("tap"); if (psFlagOn()) { loadPocketSteth().then(function (ps) { if (ps) ps.open(sndCtx()); }, function () { toast("Could not load PocketSteth"); }); } return; // pocketsteth
      case "cx-practicals":
        haptic("tap");
        if (PRACTICALS()) PRACTICALS().setSubject(null);
        go("practicals");
        return;
      case "cx-practicals-system":
        haptic("tap");
        if (PRACTICALS()) PRACTICALS().setSubject(id || state.systemId);
        go("practicals");
        return;
      default: {
        if (act.indexOf("cx-h-") === 0 && HB() && HB().act(act, t, habitCtx())) return;
        if (act.indexOf("cx-snd-") === 0 && SND() && SND().act(act, t, sndCtx())) return;
        if (act.indexOf("ps-") === 0 && PS() && PS().act(act, t, sndCtx())) return; // pocketsteth
        var Prac = PRACTICALS();
        if (Prac && act.indexOf("cx-prac-") === 0) {
          if (Prac.handleAction(act, t, state, {
            go: go, header: header, emptyState: emptyState, ic: ic, esc: esc,
            haptic: haptic, toast: toast, locked: locked, isPro: isPro, repaint: repaint, show: show
          })) return;
        }
      }
    }
  }

  function resume() {
    var pos = P() && P().position();
    if (!pos || !pos.diseaseId) return;
    state.chapterId = pos.chapterId;
    state.diseaseId = pos.diseaseId;
    C().loadDisease(pos.diseaseId).then(function (built) {
      // Same stale-response guard as openDisease(): bail if the student navigated to a different
      // disease while this fetch was in flight.
      if (state.diseaseId !== pos.diseaseId) return;
      if (!built) { toast("Could not load that topic"); return; }
      if (locked(built.system)) { showLocked(function () { if (!locked(built.system)) resume(); }); return; }
      state.built = built;
      state.systemId = built.system.id;
      go("disease");
      if (pos.skillId) {
        state.skillId = pos.skillId;
        state.turns = C().lessonFor(built, pos.skillId, pos.chapterId);
        if (state.turns.length) {
          state.turnIndex = Math.min(pos.turnIndex || 0, state.turns.length - 1);
          state.answered = {}; state.revealed = {};
          go("lesson");
        }
      }
    });
  }

  function onKeydown(e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target.closest && e.target.closest("[data-act]");
    if (!t) return;
    if (t.tagName === "BUTTON" || t.tagName === "TEXTAREA") return;
    e.preventDefault();
    onClick({ target: t });
  }

  function onInput(e) {
    var t = e.target;
    /* The diagnosis search. Repainting the whole stage on every keystroke would replace the input
     * element mid-typing and drop the caret, so only the results list is rewritten. */
    if (t && t.id === "cxDdxQ") {
      state.ddxQuery = String(t.value || "");
      var rs = document.getElementById("cxDxResults");
      if (rs) rs.innerHTML = dxResultsHTML(state.casePhase === "differential");
      return;
    }
    if (t && t.id === "cxSkillQ") { state.skillQ = String(t.value || ""); refreshSkillsList(); return; }
    if (t && t.id === "cxPracSearchInput") {
      var Prac = PRACTICALS();
      if (Prac && Prac.onSearchInput) Prac.onSearchInput(t.value, { esc: esc, ic: ic, emptyState: emptyState });
      return;
    }
    /* The physiology sliders. A full repaint replaces the range element the student has their
     * thumb on, which is exactly why the sandbox felt dead: the drag was cancelled on the first
     * input event. Patch the one readout and the derived panel, and leave the controls alone. */
    if (!t || !t.classList || !t.classList.contains("cx-physio-range")) return;
    var param = t.getAttribute("data-param");
    if (!param) return;
    var val = parseFloat(t.value);
    if (isNaN(val)) return;
    if (state.physioMode === "resp") state.physioResp[param] = val; else state.physioCvs[param] = val;
    state.physioPreset = "";
    var lab = document.getElementById("cxPv-" + param);
    if (lab) lab.textContent = physioReadout(param, val);
    var pre = document.getElementById("cxPhysioPre");
    if (pre) pre.innerHTML = physioPresetHTML();
    var out = document.getElementById("cxPhysioOut");
    if (out) out.innerHTML = physioOutHTML(); else repaint();
  }

  function init(root) {
    var r = root || document.getElementById("clinixRoot");
    if (r && !r._cxWired) {
      r._cxWired = true;
      r.addEventListener("click", onClick);
      r.addEventListener("keydown", onKeydown);
      r.addEventListener("input", onInput);
      // The bar turns solid once the screen scrolls (PrepNucleus look, clinix.css .cx-scrolled).
      var sc = scrollHostOf(r);
      if (sc) sc.addEventListener("scroll", function () { r.classList.toggle("cx-scrolled", sc.scrollTop > 4); }, { passive: true });
      // Buying Pro (or a free verified week starting) must unlock the grid without a relaunch.
      try {
        var onPlan = function () {
          var top = state.stack[state.stack.length - 1];
          if (top === "home" || top === "practice" || top === "system") repaint(); else if (top === "skills") openSkills();
        };
        if (window.SMD_PRO && SMD_PRO.onProChange) SMD_PRO.onProChange(onPlan);
        // A plan tier arriving (Clinician Pro, Ultimate) unlocks too, through hasEarlyAccess().
        window.addEventListener("smd:tier", onPlan);
      } catch (e) {}
    }
    wireSignout();
  }

  function scrollHostOf(root) {
    return root && (root.querySelector("#clinixScroll") || root.querySelector(".cx-scroll"));
  }

  function mount(root) {
    if (!root) return;
    if (!scrollHostOf(root)) root.innerHTML = '<div class="cx-scroll" id="clinixScroll"></div>';
    init(root);
    state.stack = ["home"];
    state.closeOnBack = 0;
    show("home");
    // Catalog loads after the first paint, so the shell appears immediately and then fills in.
    C().loadCatalog().then(function (cat) {
      state.catalog = cat;
      if (state.stack[state.stack.length - 1] === "home") show("home");
    });
  }

  /* Progress is per person and must not survive into the next account on this device. */
  function wipe() { stopAudio(); try { if (P() && P().deleteAll) P().deleteAll(); } catch (e) {} try { if (HB()) HB().wipe(); } catch (e) {} try { if (SND()) SND().wipe(); } catch (e) {} }
  var _signoutWired = false;
  function wireSignout() {
    if (_signoutWired || typeof window === "undefined") return;
    _signoutWired = true;
    ["smd:signout", "smd-signout", "signout", "smd:logout"].forEach(function (ev) {
      try { window.addEventListener(ev, wipe); } catch (e) {}
    });
    window.SMD_CLINIX_WIPE = wipe;
  }

  /* At LOAD, not on mount: a module the student never opened this session would otherwise
   * keep the previous account's data through a sign-out. wireSignout() is idempotent. */
  wireSignout();

  var API = {
    mount: mount, go: go, back: back, wipe: wipe,
    openDisease: openDisease,   // deep links (clinix.js openDeep): the Pro lock is enforced inside it
    // clinix.js openTopic(): a topic from PrepNucleus; closeOnBack makes one Back from it return to PrepNucleus.
    openTopic: function (id, o) { state.closeOnBack = o && o.closeOnBack ? 2 : 0; openDisease(id); },
    SCREENS: SCREENS,
    _state: function () { return state; },
    _finishStation: finishStation,
    _tutorContext: tutorContext,
    _prettySkill: prettySkill
  };

  if (typeof window !== "undefined") window.SMD_CLINIX_SCREENS = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})();
