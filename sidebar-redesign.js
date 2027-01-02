/* StewardMD — sidebar redesign (lean utility drawer).
   Additive, like home.js: wraps SB.open and rebuilds #sbMenu on each open, and
   becomes the SINGLE authoritative builder for that menu (home.js's legacy
   reorganizer stands down when window.SMD_SBR is set — see home.js).

   Removes the home-screen duplicates (Dx My Patient, Clinical Reasoning,
   Antibiogram, Syndromes, Ward Sync, ICU — all already on the Home hero) and
   regroups the remainder into Tools / Reference & Help / Settings + a
   collapsible Advanced & Experimental block. Per product decision the lean
   look is adopted WITHOUT losing functionality: every working toggle that used
   to live in the old Settings group (Reasoning v2, Organ-safety, MaiK,
   Expanded Harrison KB, GHIS Ward Sync, Clinical Dictation, AI response time,
   and the Image Engine settings) is folded into Advanced, and "App Settings"
   expands that block. Every row delegates to the existing globals, so no
   clinical logic is touched. Idempotent; runs after home.js. Fails open — on
   any error the previously-rendered menu is left as-is.

   INSTALL: added once, after home.js, in index.html:
       <script defer src="/sidebar-redesign.js?v=...-uifix3"></script>
*/
(function () {
  "use strict";

  // Legacy home.js reorganizer stands down while this file owns #sbMenu.
  try { window.SMD_SBR = true; } catch (e) {}
  // Classic drawer look (owner 2026-12-16): plain surface, flat rows, one-colour icons (settings-v2.css, html.sbr-classic).
  // Kill switch: localStorage smd_sidebar_classic = "0" brings back the card look.
  try { if (localStorage.getItem("smd_sidebar_classic") !== "0") document.documentElement.classList.add("sbr-classic"); } catch (e) {}

  var ICON = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    atlas: '<circle cx="12" cy="4.6" r="2.4"/><path d="M12 7v9M8.2 10h7.6M9.6 16 8 21M14.4 16 16 21"/>',
    pills: '<path d="M10.5 13.5 3 21M2 18a4 4 0 0 0 6 3l9-9a4 4 0 0 0-6-6L2 14a4 4 0 0 0 0 4Z"/>',
    interact: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8.01" y2="11"/><line x1="12" y1="11" x2="12.01" y2="11"/><line x1="16" y1="11" x2="16.01" y2="11"/><line x1="8" y1="16" x2="8.01" y2="16"/>',
    book: '<path d="M12 7v14"/><path d="M3 5h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6v13h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3H3Z"/>',
    info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M8.2 13 7 22l5-3 5 3-1.2-9"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
    sliders: '<line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/><circle cx="9" cy="8" r="2.4" fill="currentColor" stroke="none"/><circle cx="15" cy="16" r="2.4" fill="currentColor" stroke="none"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M9 12l2 2 4-4"/>',
    spark: '<path d="M12 3l1.6 4.6L18 9l-4.4 1.4L12 15l-1.6-4.6L6 9l4.4-1.4Z"/><path d="M5 15l.7 1.9L8 18l-2.3.6L5 21l-.7-1.9L2 18l2.3-.6Z"/>',
    steth: '<path d="M4.5 3v6a4.5 4.5 0 0 0 9 0V3"/><path d="M4.5 3H3M13.5 3H12"/><path d="M9 13.5V16a5 5 0 0 0 10 0v-1.2"/><circle cx="19" cy="12.5" r="2.2"/>',
    watch: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3"/><path d="M12 9v3l2 1"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11h7M8.5 14h4.5"/>',
    bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 20v-9M8 11H4M16 11h4M8 16H5M16 16h3M9 6.5 7 4M15 6.5 17 4M10 6a2 2 0 0 1 4 0"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',
    trend: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    lines: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    play: '<path d="M7 4v16l13-8Z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.5 2.5 0 0 1 4.6 1.3c0 1.6-2.1 2-2.1 3.4"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    flask: '<path d="M10 2v5.5L4.4 18.5A2 2 0 0 0 6.1 21h11.8a2 2 0 0 0 1.7-2.5L14 7.5V2h-4Z"/><path d="M8.5 2h7M7 14h10"/>',
    invite: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>'
  };
  function svg(name) {
    return '<svg viewBox="0 0 24 24" class="sbr-ic"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (ICON[name] || "") + "</g></svg>";
  }
  function flag(k, def) { try { var v = localStorage.getItem(k); return v === null ? def : v === "1"; } catch (e) { return def; } }
  function autopayFlagOn() {
    try {
      if (window.SMD_UPI_AUTOPAY_FLAGS && typeof SMD_UPI_AUTOPAY_FLAGS.on === "function") return !!SMD_UPI_AUTOPAY_FLAGS.on();
      var m = ((location && location.search) || "").match(/[?&]upiautopay=([^&]+)/);
      if (m) { var q = decodeURIComponent(m[1]).toLowerCase(); return q === "1" || q === "true" || q === "on"; }
      var v = localStorage.getItem("smd_upi_autopay");
      return v === "1" || v === "true" || v === "on";
    } catch (e) { return false; }
  }
  function subEsc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function subDate(ms) { try { return ms ? new Date(+ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; } catch (e) { return ""; } }
  function subApiUrl(p) { return (window.SMD_API_BASE || "") + p; }
  function subIdToken() {
    try {
      var u = (window.SMD_AUTH && SMD_AUTH.currentUser) || (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) || null;
      return (u && typeof u.getIdToken === "function") ? u.getIdToken(false) : Promise.resolve(null);
    } catch (e) { return Promise.resolve(null); }
  }
  function toast(m) { try { if (window.toast) window.toast(m); } catch (e) {} }
  function hubOn() { return true; }   // one Profile, permanent (owner, 2026-09-27); smd_profile_hub retired
  function closeSB() { try { if (window.SB && SB.close) SB.close(); } catch (e) {} }

  function more(a) { if (window.SMD_moreAct) window.SMD_moreAct(a); else toast("Loading…"); }
  function isOwner() { try { return !!(window.SMD_isOwner && window.SMD_isOwner()); } catch (e) { return false; } }

  // Row actions → existing globals, with graceful fallbacks.
  var ACT = {
    drugs: function () { if (window.MEDDB && MEDDB.openList) MEDDB.openList(); else toast("Drugs database loading…"); },
    interactions: function () { if (window.MEDDRUGS && MEDDRUGS.openInteractions) MEDDRUGS.openInteractions(); else toast("Drug interactions loading…"); },
    calculators: function () { if (window.MEDCALC && MEDCALC.openList) MEDCALC.openList(); else toast("Calculators loading…"); },
    atlas: function () { if (window.ATLAS && ATLAS.open) ATLAS.open(); else toast("RadioAnatome loading…"); },
    // AgentConnect: unified hospital onboarding hub
    agentconnect: function () {
      if (window.SMD_openAgentConnect) return window.SMD_openAgentConnect();
      var b = window.SMD_CONNECT_AGENT_BOOT;
      if (b && b.open) b.open().catch(function (e) { toast("AgentConnect unavailable: " + (e && e.message ? e.message : "load failed")); });
      else toast("AgentConnect is not enabled");
    },
    // Shake-to-report bugs and the developer's replies (bug-report.js).
    help: function () { if (window.SMD_HELP && SMD_HELP.openCentre) SMD_HELP.openCentre(); else toast("Help & Support loading…"); },
    bugs: function () { if (window.SMD_HELP && SMD_HELP.openCentre) SMD_HELP.openCentre(); else toast("Help & Support loading…"); },
    guidelines: function () {
      try { if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.load) { ["kb_protocols", "fig_viewer", "bulletins"].forEach(function (m) { SMD_LAZY_BOOT.load(m).catch(function () {}); }); } } catch (e) {}
      if (window.SB && SB.openRef) SB.openRef("guidelines"); else toast("Guidelines loading…");
    },
    tour: function () { if (window.SMD_TOUR && SMD_TOUR.start) SMD_TOUR.start({ replay: true }); else toast("Tour loading…"); },
    feedback: function () {
      if (window.SMD_HELP && SMD_HELP.openCentre) return SMD_HELP.openCentre({ compose: "feedback" });
      if (window.SMD_openFeedback) return SMD_openFeedback();
      var b = document.querySelector('[data-act="feedback"],#v3FeedbackBtn'); if (b && b !== this) return b.click();
      try { location.href = "mailto:hello@maiknowledge.com?subject=StewardMD%20feedback"; } catch (e) {}
    },
    ack: function () { if (window.openAbout) openAbout(); else if (window.SB && SB.modal) SB.modal("aboutModal"); else if (window.openAck) openAck(); else toast("Acknowledgements loading…"); },
    offlinedb: function () { if (window.SMD_OFFLINEDB && SMD_OFFLINEDB.open) SMD_OFFLINEDB.open(); else toast("Offline drug database: available in the app"); },
    experimental: function () { closeSB(); setTimeout(openExperimentalPage, 60); },
    notifications: function () {
      var b = document.getElementById("v3BellBtn"); if (b) return b.click();
      if (window.SMD_openNotifications) return SMD_openNotifications();
      toast("Notifications");
    },
    appearance: function () {
      // Opens the full Display & Accessibility sheet (font size, font family, theme, density…).
      // Opened from Settings, the page now stays underneath, so closing Display simply shows it again.
      if (window.SMD_openDisplay) return SMD_openDisplay(document.getElementById("sbrSettings") ? {} : { onClose: openSettingsPage });
      if (window.SMD_openAppearance) return SMD_openAppearance();
      if (window.SB && SB.toggleTheme) return SB.toggleTheme();
      document.body.classList.toggle("dark");
    },
    account: function () { if (window.SMD_VERIFY && SMD_VERIFY.openPanel) SMD_VERIFY.openPanel(); else toast("Account loading…"); },
    // The full profile: StewardMD ID, hospital/college, city, plan. Distinct from "Account &
    // Verification" above, which is the registration-certificate flow.
    profile: function () { if (window.SMD_openProfile) SMD_openProfile(); else toast("Profile loading…"); },
    invite: function () { if (window.SMD_REFERRAL && SMD_REFERRAL.openSheet) SMD_REFERRAL.openSheet(); else if (window.SMD_openProfile) SMD_openProfile(); else toast("Invite colleagues loading…"); },
    applewatch: function () { if (window.SMD_APPLE_WATCH && SMD_APPLE_WATCH.open) SMD_APPLE_WATCH.open(); else toast("Apple Watch settings loading…"); },
    wearos: function () { if (window.SMD_WEAROS && SMD_WEAROS.open) return SMD_WEAROS.open(); toast("StewardMD runs on your paired Wear OS watch. Open the app on the watch and sign in there. Your ward session syncs from this phone automatically."); },
    clinic: function () { if (window.SMD_CLINIC && SMD_CLINIC.open) SMD_CLINIC.open(); else toast("My Clinic loading…"); },
    // Specialty / branch selector — opens the Clinical Workspaces bottom sheet (workspaces.js).
    mail: function () { closeSB(); if (window.SMD_MAIL && SMD_MAIL.open) SMD_MAIL.open(); else toast("Mail loading…"); },
    // Owner-only hospital-add review lives in home.js; Settings had no handler, so the row did nothing.
    hospadmin: function () { if (window.SMD_moreAct) SMD_moreAct("hospadmin"); else toast("Loading…"); },
    workspace: function () { if (window.SMD_WS && SMD_WS.open) SMD_WS.open(); else toast("Workspaces loading…"); },
    // Account, help and legal rows (2026-10-14, owner): they live in the sidebar now; home.js owns the handlers.
    subscription: function () { more("subscription"); },
    notifprefs: function () { more("notifprefs"); },
    aiusage: function () { more("aiusage"); },
    aictl: function () { more("aictl"); },
    disclaimer: function () { more("disclaimer"); },
    privacy: function () { more("privacy"); },
    terms: function () { more("terms"); }
    // "settings" is handled specially (expands the Advanced block) — see wiring below.
  };

  // Advanced & Experimental — every working toggle from the old Settings group,
  // preserved so nothing is lost in the lean redesign. Each maps to the same
  // global / localStorage key home.js used.
  var ADV_TOGGLES = [
    { id: "reason", title: "Reasoning v2", sub: "Live differential in the workflow", def: true, key: "smd_reason_v2" },
    { id: "safety", title: "Organ-safety overlay", sub: "Renal / hepatic / QT flags on advice", def: true, key: "smd_safety_overlay" },
    { id: "ai", title: "Ask Maik - Medical AI", sub: "Grounded knowledge assistant", def: true, key: "smd_ai" },
    { id: "cloudai", title: "Cloud AI", sub: "Sends your questions, chosen photos and some voice recordings to outside AI services. See our Privacy Policy", def: false, key: "smd_ai_cloud_ok1" },
    { id: "ghis", title: "GHIS Ward Sync", sub: "Live inpatient labs & radiology", def: true, key: "smd_ghis_ward" },
    { id: "clinic", title: "My Clinic (on-device EMR)", sub: "Personal clinic: local patients + consults, back up to Drive", def: true, key: "smd_personal_clinic" }
  ];

  var EXP_TOGGLES = [
    { id: "fundx", title: "FundX AI · Retinal", sub: "AI-guided fundus imaging · reload to apply", def: false, key: "smd_fundx" },
    { id: "kardiox", title: "KardiQ X AI · ECG", sub: "On-device 12-lead ECG interpretation · reload to apply", def: false, key: "smd_kardiox" },
    { id: "thorex", title: "ThoreX AI · Chest X-ray", sub: "On-device chest X-ray interpretation · reload to apply", def: false, key: "smd_thorex" },
    { id: "sknx", title: "SknX AI · Dermatology", sub: "Skin lesion / rash analysis · reload to apply", def: false, key: "smd_sknx" },
    // def matches clinix-flags.js (both TRUE, owner decisions 2026-08-23/26); a false here only
    // made this switch DISPLAY off while the module was actually on.
    { id: "clinix", title: "CliniX · Clinical learning", sub: "Bedside skills for students · reload to apply", def: true, key: "smd_clinix" },
    { id: "clinixtutor", title: "MaiK Examiner", sub: "AI review inside CliniX Viva, only when the free keyword grade can't judge it", def: true, key: "smd_clinix_tutor" },
    { id: "surgx", title: "SURGˣ · Surgical Intelligence", sub: "Notes, protocols, procedures, evidence, cases · reload to apply", def: true, key: "smd_surgx" },
    { id: "surgxdraft", title: "SURGˣ draft content", sub: "Show surgical content that is not yet clinician-approved. Turn OFF before any non-tester release", def: true, key: "smd_surgx_draft" },
    { id: "whisper", title: "Clinical Dictation", sub: "On-device Whisper voice→text · native app only", def: false, key: "smd_whisper_clinical_dictation" },
    { id: "oncoprotolib", title: "Oncology Protocol Library", sub: "Draft standard protocol library in oncology workbench", def: true, key: "smd_onco_protolib" },
    { id: "maikperf", title: "Show AI response time", sub: "Diagnostics under each MaiK answer", def: false, key: "smd_maik_perf" },
    { id: "neo", title: "Neonatal layer", sub: "NICU tools, AI-drafted, awaiting neonatologist review · reload to apply", def: true, key: "smd_neo" },
    { id: "drugdrafts", title: "Draft drug monographs", sub: "Molecules with no regulatory label. AI-drafted from references, awaiting clinician review", def: false, key: "smd_drug_drafts" }
  ];

  function neoHeld() { try { return window.SMD_NEO_FLAGS.held(); } catch (e) { return false; } }
  function iosApp() { try { return window.Capacitor.getPlatform() === "ios"; } catch (e) { return false; } }
  var AI_READERS = { fundx: 1, kardiox: 1, thorex: 1, sknx: 1 };   // not in the iOS app until validated (owner 2026-12-26)
  EXP_TOGGLES = EXP_TOGGLES.filter(function (t) { return !(neoHeld() && t.id === "neo") && !(iosApp() && AI_READERS[t.id]); });

  var TOGGLES = ADV_TOGGLES.concat(EXP_TOGGLES);

  function setToggle(id, key, on) {
    try {
      if (id === "reason" && window.SMD_REASON) SMD_REASON.setFlag(on);
      else if (id === "safety" && window.SMD_SAFETY) SMD_SAFETY.setFlag(on);
      else if (id === "ai" && window.SMD_AI) SMD_AI.setFlag(on);
      else if (id === "expanded" && window.SMD_setKbExpanded) SMD_setKbExpanded(on);
      else if (id === "ghis" && window.SMD_setGhis) SMD_setGhis(on);
      else if (id === "oncoprotolib") localStorage.setItem("smd_onco_protolib", on ? "1" : "0");
      else localStorage.setItem(key, on ? "1" : "0");   // whisper, maikperf, etc.
    } catch (e) {}
  }

  function injectCSS() {
    if (document.getElementById("sbr-css")) return;
    var st = document.createElement("style"); st.id = "sbr-css";
    st.textContent = [
      "#sbMenu[data-sbr]{padding:12px 10px 8px}",
      "#sbMenu[data-sbr] .sbr-sec{padding:14px 14px 5px;font:700 11px/1.2 var(--sans,system-ui);letter-spacing:.075em;text-transform:uppercase;color:var(--slate-soft,#5a7184)}",
      "#sbMenu[data-sbr] .sbr-sec:first-child{padding-top:4px}",
      "#sbMenu[data-sbr] .sbr-row{position:relative;display:flex;align-items:center;gap:12px;width:100%;padding:8px 14px;margin-top:1px;border:none;border-radius:9px;background:none;cursor:pointer;text-align:left;color:var(--ink,#14202b);font:600 14px/1.3 var(--sans,system-ui)}",
      "#sbMenu[data-sbr] .sbr-row:hover{background:var(--paper,#eef2f0)}",
      "#sbMenu[data-sbr] .sbr-ic{width:19px;height:19px;flex:0 0 auto;color:var(--slate-soft,#5a7184)}",
      "#sbMenu[data-sbr] .sbr-lbl{flex:1;min-width:0}",
      "#sbMenu[data-sbr] .sbr-badge{flex:0 0 auto;font:700 9px/1 var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:5px;padding:3px 6px}",
      "#sbMenu[data-sbr] .sbr-chev{flex:0 0 auto;font-size:11px;color:var(--slate-soft,#5a7184)}",
      "#sbMenu[data-sbr] .sbr-adv{display:none;padding:2px 14px 6px 44px}",
      "#sbMenu[data-sbr] .sbr-adv.open{display:block}",
      "#sbMenu[data-sbr] .sbr-card{border:1px solid var(--line,#d7dee3);border-radius:14px;overflow:hidden;background:var(--panel,#fff);margin:2px 0 6px}",
      "#sbMenu[data-sbr] .sbr-tg{display:flex;align-items:center;gap:10px;padding:11px 14px}",
      "#sbMenu[data-sbr] .sbr-card .sbr-tg{border-top:1px solid var(--line,#d7dee3)}",
      "#sbMenu[data-sbr] .sbr-card .sbr-tg:first-child{border-top:0}",
      "#sbMenu[data-sbr] .sbr-tg-l{flex:1;min-width:0}",
      "#sbMenu[data-sbr] .sbr-tg-t{display:block;font:600 13px/1.3 var(--sans,system-ui);color:var(--ink,#14202b)}",
      "#sbMenu[data-sbr] .sbr-tg-s{display:block;font:500 11px/1.35 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:1px}",
      "#sbMenu[data-sbr] .sbr-sw{position:relative;flex:0 0 auto;width:38px;height:22px;border:none;border-radius:999px;background:var(--line,#d7dee3);cursor:pointer;transition:background .15s}",
      "#sbMenu[data-sbr] .sbr-sw.on{background:var(--teal,#0e6e63)}",
      "#sbMenu[data-sbr] .sbr-sw>span{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}",
      "#sbMenu[data-sbr] .sbr-sw.on>span{left:19px}",
      "#sbMenu[data-sbr] .sbr-note{font:500 11px/1.4 var(--sans,system-ui);color:var(--slate-soft,#5a7184);padding-top:2px}",
      "#sbMenu[data-sbr] .sbr-adv .smd-nav-row{padding:8px 0}",
      /* ── Frosted "liquid glass" sidebar — readable dark text on translucent frost. Recovery tag pre-sidebar-v2. ── */
      "#sbDrawer{background:rgba(236,243,240,.72)!important;-webkit-backdrop-filter:blur(24px) saturate(1.4);backdrop-filter:blur(24px) saturate(1.4)}",
      "#sbDrawer .sb-head{background:rgba(255,255,255,.3)!important;border-bottom:1px solid rgba(14,110,99,.14)!important}",
      "#sbDrawer .sb-head *{color:#14202b!important}",
      "#sbDrawer .smd-sba{background:rgba(255,255,255,.6)!important;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.7)!important;border-radius:18px!important;margin:10px 12px!important;padding:12px!important;box-shadow:0 8px 22px -12px rgba(14,110,99,.4)!important}",
      "#sbDrawer .smd-sba-name{color:#14202b!important}",
      "#sbDrawer .smd-sba-email,#sbDrawer .smd-sba-prov{color:#5a7184!important}",
      "#sbDrawer .smd-sba-hosp{color:#0b5a50!important;font-weight:700}",
      "#sbDrawer .smd-sba-btn{background:rgba(14,110,99,.12)!important;color:#0b5a50!important;border:1px solid rgba(14,110,99,.28)!important}",
      "#sbMenu[data-sbr]{background:transparent}",
      "#sbMenu[data-sbr] .sbr-sec{color:#0b5a50}",
      "#sbMenu[data-sbr] .sbr-row{color:#14202b;border-radius:14px;padding:12px 15px;min-height:44px}",
      "#sbMenu[data-sbr] .sbr-row:hover{background:rgba(14,110,99,.09)}",
      "#sbMenu[data-sbr] .sbr-ic{color:#0e6e63}",
      "#sbMenu[data-sbr] .sbr-badge{background:rgba(14,110,99,.14);color:#0b5a50}",
      "#sbMenu[data-sbr] .sbr-chev{color:#0e6e63}",
      "#sbMenu[data-sbr] .sbr-card{background:rgba(255,255,255,.55);border-color:rgba(255,255,255,.7);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}",
      "#sbMenu[data-sbr] .sbr-tg-t{color:#14202b}",
      "#sbMenu[data-sbr] .sbr-tg-s{color:#5a7184}",
      "#sbMenu[data-sbr] .sbr-sw{background:#c4cec9}",
      "#sbMenu[data-sbr] .sbr-sw.on{background:#0e6e63}",
      "#sbMenu[data-sbr] .sbr-note{color:#5a7184}",
      "#sbMenu[data-sbr] .sbr-adv button{color:#14202b}",
      "#sbMenu[data-sbr] .sbr-status{margin:16px 4px 6px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.5);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.6);display:flex;align-items:center;gap:9px;color:#0b5a50;font:600 12.5px/1 var(--sans,system-ui)}",
      "#sbMenu[data-sbr] .sbr-status b{width:9px;height:9px;border-radius:50%;background:#12b886;display:inline-block;box-shadow:0 0 0 3px rgba(18,184,134,.2)}",
      /* ── Dark mode overrides for liquid glass sidebar ── */
      "body.dark #sbDrawer,body.v3-dark #sbDrawer{background:rgba(15,23,42,.92)!important;-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8)}",
      "body.dark #sbDrawer .sb-head,body.v3-dark #sbDrawer .sb-head{background:rgba(30,41,59,.7)!important;border-bottom:1px solid rgba(51,65,85,.6)!important}",
      "body.dark #sbDrawer .sb-head *,body.v3-dark #sbDrawer .sb-head *{color:#f8fafc!important}",
      "body.dark #sbDrawer .smd-sba,body.v3-dark #sbDrawer .smd-sba{background:rgba(30,41,59,.7)!important;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border:1px solid rgba(51,65,85,.8)!important;box-shadow:0 8px 22px -12px rgba(0,0,0,.6)!important}",
      "body.dark #sbDrawer .smd-sba-name,body.v3-dark #sbDrawer .smd-sba-name{color:#f8fafc!important}",
      "body.dark #sbDrawer .smd-sba-email,body.dark #sbDrawer .smd-sba-prov,body.v3-dark #sbDrawer .smd-sba-email,body.v3-dark #sbDrawer .smd-sba-prov{color:#94a3b8!important}",
      "body.dark #sbDrawer .smd-sba-hosp,body.v3-dark #sbDrawer .smd-sba-hosp{color:#2dd4bf!important}",
      "body.dark #sbDrawer .smd-sba-btn,body.v3-dark #sbDrawer .smd-sba-btn{background:rgba(20,184,166,.2)!important;color:#2dd4bf!important;border:1px solid rgba(20,184,166,.4)!important}",
      "body.dark #sbMenu[data-sbr] .sbr-sec,body.v3-dark #sbMenu[data-sbr] .sbr-sec{color:#2dd4bf}",
      "body.dark #sbMenu[data-sbr] .sbr-row,body.v3-dark #sbMenu[data-sbr] .sbr-row{color:#f8fafc}",
      "body.dark #sbMenu[data-sbr] .sbr-row:hover,body.v3-dark #sbMenu[data-sbr] .sbr-row:hover{background:rgba(30,41,59,.6)}",
      "body.dark #sbMenu[data-sbr] .sbr-ic,body.v3-dark #sbMenu[data-sbr] .sbr-ic{color:#2dd4bf}",
      "body.dark #sbMenu[data-sbr] .sbr-badge,body.v3-dark #sbMenu[data-sbr] .sbr-badge{background:rgba(20,184,166,.25);color:#5eead4}",
      "body.dark #sbMenu[data-sbr] .sbr-chev,body.v3-dark #sbMenu[data-sbr] .sbr-chev{color:#94a3b8}",
      "body.dark #sbMenu[data-sbr] .sbr-card,body.v3-dark #sbMenu[data-sbr] .sbr-card{background:rgba(30,41,59,.55);border-color:rgba(51,65,85,.6)}",
      "body.dark #sbMenu[data-sbr] .sbr-tg-t,body.v3-dark #sbMenu[data-sbr] .sbr-tg-t{color:#f8fafc}",
      "body.dark #sbMenu[data-sbr] .sbr-tg-s,body.v3-dark #sbMenu[data-sbr] .sbr-tg-s{color:#94a3b8}",
      "body.dark #sbMenu[data-sbr] .sbr-sw,body.v3-dark #sbMenu[data-sbr] .sbr-sw{background:#334155}",
      "body.dark #sbMenu[data-sbr] .sbr-sw.on,body.v3-dark #sbMenu[data-sbr] .sbr-sw.on{background:#0d9488}",
      "body.dark #sbMenu[data-sbr] .sbr-note,body.v3-dark #sbMenu[data-sbr] .sbr-note{color:#94a3b8}",
      "body.dark #sbMenu[data-sbr] .sbr-adv button,body.v3-dark #sbMenu[data-sbr] .sbr-adv button{color:#f8fafc}",
      "body.dark #sbMenu[data-sbr] .sbr-status,body.v3-dark #sbMenu[data-sbr] .sbr-status{background:rgba(30,41,59,.5);border-color:rgba(51,65,85,.6);color:#2dd4bf}",
      /* ── Follow the Settings theme (owner 2026-11-14: "Theme changed, still green here"). The drawer hard-coded the
      Classic green for section titles, icons, chevrons, switches, badges and the account button. Every non-Classic
      theme (and a custom home colour) now sets --sbr-acc and the drawer draws its accent from it; Classic keeps
      the green exactly as before. Blue matches the navy the home screen shows for it. ── */
      'html[data-theme="blue"]{--sbr-acc:#262e9a}',
      'html[data-theme="ocean"]{--sbr-acc:#0a7d8c}',
      'html[data-theme="tiranga"]{--sbr-acc:#1a7a41}',
      'html[data-theme="amber"]{--sbr-acc:#a86412}',
      'html[data-theme="slate"]{--sbr-acc:#3d5166}',
      'html[data-theme="contrast"]{--sbr-acc:#00463d}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]){--sbr-acc-d:color-mix(in srgb,var(--sbr-acc,#0e6e63) 55%,#fff)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 7%,rgba(240,242,246,.74))!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer .sb-head{border-bottom-color:color-mix(in srgb,var(--sbr-acc,#0e6e63) 14%,transparent)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-sec,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-ic,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-chev,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer .smd-sba-hosp{color:var(--sbr-acc,#0e6e63)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer .smd-sba-ph{background:var(--sbr-acc,#0e6e63)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-row:hover{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 9%,transparent)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-sw.on{background:var(--sbr-acc,#0e6e63)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-badge{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 14%,transparent);color:var(--sbr-acc,#0e6e63)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbMenu[data-sbr] .sbr-status{color:var(--sbr-acc,#0e6e63)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer .smd-sba{box-shadow:0 8px 22px -12px color-mix(in srgb,var(--sbr-acc,#0e6e63) 45%,transparent)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) #sbDrawer .smd-sba-btn{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 12%,transparent)!important;color:var(--sbr-acc,#0e6e63)!important;border:1px solid color-mix(in srgb,var(--sbr-acc,#0e6e63) 28%,transparent)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbDrawer{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 10%,rgba(15,23,42,.92))!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-sec,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-ic,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbDrawer .smd-sba-hosp,html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-status{color:var(--sbr-acc-d)!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-chev{color:#94a3b8!important}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-sw.on{background:color-mix(in srgb,var(--sbr-acc,#0e6e63) 75%,#fff)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbMenu[data-sbr] .sbr-badge{background:color-mix(in srgb,var(--sbr-acc-d) 22%,transparent);color:var(--sbr-acc-d)}',
      'html:is([data-theme]:not([data-theme="classic"]),[data-home-color]) body:is(.dark,.v3-dark) #sbDrawer .smd-sba-btn{background:color-mix(in srgb,var(--sbr-acc-d) 18%,transparent)!important;color:var(--sbr-acc-d)!important;border-color:color-mix(in srgb,var(--sbr-acc-d) 40%,transparent)!important}',
      /* ── iOS navigation stack (owner 2026-11-13, a screen recording of iOS Settings: "this is how it should behave").
      A row pushes its page in from the right, fully opaque. Settings slides a third of the way left and dims
      underneath. A round Back button and a centred title head the page; Back, or a drag from the left edge,
      runs the same motion in reverse. ── */
      "#sbrSettings,#sbrSettings.sbr-set-ov{transition:transform .5s cubic-bezier(.32,.72,0,1)}",
      "#sbrSettings.sbr-under{transform:translateX(-30%);pointer-events:none}",
      ".sbr-dim{position:fixed;inset:0;z-index:100260;background:rgba(0,0,0,.14);opacity:0;pointer-events:none;transition:opacity .5s cubic-bezier(.32,.72,0,1)}",
      ".sbr-dim.on{opacity:1}",
      "body.dark .sbr-dim,body.v3-dark .sbr-dim{background:rgba(0,0,0,.5)}",
      "html body #hvSheet#hvSheet.sbr-pushed{top:0!important;bottom:0!important;left:0!important;right:0!important;width:100%!important;max-width:none!important;height:100%!important;max-height:none!important;margin:0!important;border:0!important;border-radius:0!important;background:var(--sbr-push-bg,var(--paper,#f6f7f5))!important;color:var(--sbr-push-ink,inherit);-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:-12px 0 40px -14px rgba(0,0,0,.4)!important;opacity:1!important;animation:none!important;transform:translateX(100%)!important;transition:transform .5s cubic-bezier(.32,.72,0,1)!important;overflow-x:hidden!important;overflow-y:auto!important;overscroll-behavior:contain}",
      "html body #hvSheet#hvSheet.sbr-pushed.on{transform:none!important}",
      // Rows show at once: the page arrives as one opaque sheet. A per-row fade (syndromes-motion's stagger) is what let Settings show through the text in the owner's screenshot.
      "html body #hvSheet#hvSheet.sbr-pushed .hv-sheet-wrap,html body #hvSheet#hvSheet.sbr-pushed .hv-sheet-wrap>*{opacity:1!important;animation:none!important}",
      "html body #hvSheet#hvSheet.sbr-pushed .hv-sheet-wrap>*{transform:none!important}",
      "html body #hvSheet#hvSheet.sbr-pushed .hv-sheet-wrap{padding-top:4px!important;margin-top:0!important}",
      "html body #hvSheet#hvSheet.sbr-pushed .hv-grab,html body #hvSheet#hvSheet.sbr-pushed .settings-done,html body #hvSheet#hvSheet.sbr-pushed .sbr-nav-src{display:none!important}",
      ".sbr-nav{position:sticky;top:0;z-index:6;display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box;min-height:calc(env(safe-area-inset-top,0px) + 58px);padding:calc(env(safe-area-inset-top,0px) + 7px) 68px 7px;margin:0;background:var(--sbr-push-bg,#f2f2f7);transition:box-shadow .2s ease}",
      ".sbr-nav.is-scrolled{background:var(--sbr-push-bg,#f2f2f7);box-shadow:0 .5px 0 rgba(60,60,67,.29)}",
      "body.dark .sbr-nav.is-scrolled,body.v3-dark .sbr-nav.is-scrolled{box-shadow:0 .5px 0 rgba(84,84,88,.65)}",
      ".sbr-nav-t{min-width:0;max-width:100%;height:44px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 17px/44px -apple-system,BlinkMacSystemFont,'SF Pro Text',var(--sans,system-ui),sans-serif;letter-spacing:-.01em;color:var(--sbr-push-ink,#000)}",
      // One round Back button for every page in the stack, the iOS 26 shape from the recording.
      ".sbr-round-back{display:inline-flex;align-items:center;justify-content:center;flex:0 0 44px;width:44px;height:44px;min-height:44px;margin:0;padding:0;border:0;border-radius:50%;background:rgba(120,120,128,.16);color:var(--st-ink,#000);box-shadow:none;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .12s ease-out,background-color .12s ease-out}",
      ".sbr-round-back:active{transform:scale(.9);background:rgba(120,120,128,.28)}",
      // Opening a page moves focus to its Back for screen readers; on a touch screen that must not draw a ring.
      "@media(hover:none){.sbr-round-back:focus{outline:none}}",
      ".sbr-round-back:focus:not(:focus-visible){outline:none}",
      ".sbr-round-back svg{width:22px;height:22px;stroke:currentColor;stroke-width:2.4;fill:none;stroke-linecap:round;stroke-linejoin:round;margin-left:-2px}",
      "body.dark .sbr-round-back,body.v3-dark .sbr-round-back{background:rgba(118,118,128,.3);color:#fff}",
      ".sbr-nav .sbr-round-back{position:absolute;left:12px;bottom:7px}",
      ".sbr-vh{position:absolute!important;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}",
      // Settings and Experimental use the same round Back. The Experimental title centres like an iOS nav bar.
      "html body :is(#sbrSettings,#sbrExperimental) .sbr-set-head .sbr-set-back.sbr-round-back{width:44px;min-width:44px;height:44px;padding:0;border-radius:50%;background:rgba(120,120,128,.16);color:var(--st-ink,var(--ink,#14202b))}",
      "html body:is(.dark,.v3-dark) :is(#sbrSettings,#sbrExperimental) .sbr-set-head .sbr-set-back.sbr-round-back{background:rgba(118,118,128,.3);color:#fff}",
      ".sbr-exp-ov .sbr-set-head{position:sticky;justify-content:flex-start;min-height:calc(env(safe-area-inset-top,0px) + 58px);padding:calc(env(safe-area-inset-top,0px) + 7px) 12px 7px;border-bottom:0}",
      ".sbr-exp-ov .sbr-set-head h2{position:absolute;left:68px;right:68px;bottom:7px;height:44px;line-height:44px;text-align:center;font-size:17px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".sbr-set-ov.sbr-exp-ov{animation:none;transform:translateX(100%);transition:transform .5s cubic-bezier(.32,.72,0,1);box-shadow:-12px 0 40px -14px rgba(0,0,0,.4)}",
      ".sbr-set-ov.sbr-exp-ov.in{transform:none}",
      "@media(prefers-reduced-motion:reduce){#sbrSettings,#sbrSettings.sbr-set-ov,.sbr-dim,.sbr-set-ov.sbr-exp-ov,html body #hvSheet#hvSheet.sbr-pushed{transition:none!important}}",
      /* ── Settings page (dedicated full-screen module) ── */
      ".sbr-set-ov{position:fixed;inset:0;z-index:100200;background:var(--paper,#f6f7f5);color:var(--ink,#14202b);overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;font-family:var(--sans,system-ui,-apple-system,sans-serif);animation:sbrSetIn .18s ease}",
      // The settings page had NO box-sizing rule, so every `width:100%` row with padding
      // (.sbr-row is width:100% + 12px padding) overflowed its container by ~24px and the
      // whole page scrolled SIDEWAYS. border-box fixes the existing rows as well as the
      // answer-engine block; overflow-x:hidden above is the belt-and-braces guard.
      ".sbr-set-ov,.sbr-set-ov *{box-sizing:border-box}",
      ".sbr-set-ov img,.sbr-set-ov svg{max-width:100%}",
      "@keyframes sbrSetIn{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}",
      "body.dark .sbr-set-ov,body.v3-dark .sbr-set-ov{background:#0d1b26;color:#e8edf2}",
      ".sbr-set-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;padding:calc(12px + env(safe-area-inset-top)) 14px 12px;background:inherit;border-bottom:1px solid var(--line,#d7dee3)}",
      ".sbr-set-head h2{margin:0;font:800 19px/1.2 var(--sans,system-ui);letter-spacing:-.01em}",
      ".sbr-set-back{display:inline-flex;align-items:center;gap:2px;border:none;background:none;color:var(--teal,#0e6e63);font:700 15px/1 var(--sans,system-ui);cursor:pointer;padding:6px 8px 6px 0;touch-action:manipulation;transition:transform var(--smd-dur-press,120ms) ease-out}",
      ".sbr-set-back:active{transform:scale(.95)}",
      ".sbr-set-chev{font-size:24px;line-height:1}",
      ".sbr-set-body{padding:6px 12px calc(28px + env(safe-area-inset-bottom))}",
      ".sbr-set-ov .sbr-sec{padding:16px 4px 6px;font:700 11px/1.2 var(--sans,system-ui);letter-spacing:.075em;text-transform:uppercase;color:var(--slate-soft,#5a7184)}",
      ".sbr-set-ov .sbr-row{position:relative;display:flex;align-items:center;gap:12px;width:100%;padding:13px 12px;margin-top:2px;border:none;border-radius:12px;background:var(--panel,#fff);cursor:pointer;text-align:left;color:var(--ink,#14202b);font:600 15px/1.3 var(--sans,system-ui);touch-action:manipulation;transition:transform var(--smd-dur-press,120ms) ease-out,background var(--smd-dur-routine,160ms) ease-out}",
      "body.dark .sbr-set-ov .sbr-row{background:#132030}",
      ".sbr-set-ov .sbr-row:active{transform:scale(.98);opacity:.85}",
      ".sbr-set-ov .sbr-ic{width:20px;height:20px;flex:0 0 auto;color:var(--teal,#0e6e63)}",
      ".sbr-set-ov .sbr-lbl{flex:1;min-width:0}",
      ".sbr-set-ov .sbr-chev{flex:0 0 auto;font-size:12px;color:var(--slate-soft,#5a7184)}",
      ".sbr-set-ov .sbr-badge{flex:0 0 auto;font:700 9px/1 var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:5px;padding:3px 6px}",
      ".sbr-set-ov .sbr-card{border:1px solid var(--line,#d7dee3);border-radius:14px;overflow:hidden;background:var(--panel,#fff);margin:2px 0 8px;box-shadow:0 1px 2px rgba(13,27,36,.03)}",
      ".sbr-set-ov .sbr-tg,.sbr-set-ov .smd-nav-row{display:flex;align-items:center;gap:10px;padding:12px;background:var(--panel,#fff);border-radius:12px;margin-top:2px}",
      "body.dark .sbr-set-ov .sbr-tg,body.dark .sbr-set-ov .smd-nav-row,body.dark .sbr-set-ov .sbr-card{background:#132030;border-color:#233242}",
      ".sbr-set-ov .sbr-card .sbr-tg{border-top:1px solid var(--line,#d7dee3);border-radius:0;margin:0}",
      ".sbr-set-ov .sbr-card .sbr-tg:first-child{border-top:0}",
      ".sbr-set-ov .sbr-tg-l{flex:1;min-width:0}",
      ".sbr-set-ov .sbr-tg-t{display:block;font:600 14px/1.3 var(--sans,system-ui);color:var(--ink,#14202b)}",
      ".sbr-set-ov .sbr-tg-s{display:block;font:500 11.5px/1.35 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:1px}",
      ".sbr-set-ov .sbr-sw{position:relative;flex:0 0 auto;width:40px;height:24px;border:none;border-radius:999px;background:#c4cec9;cursor:pointer;transition:background var(--smd-dur-routine,.16s) ease-out}",
      ".sbr-set-ov .sbr-sw.on{background:var(--teal,#0e6e63)}",
      ".sbr-set-ov .sbr-sw>span{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);transition:left var(--smd-dur-routine,.16s) ease-out}",
      ".sbr-set-ov .sbr-sw.on>span{left:19px}",
      ".sbr-set-ov .sbr-note{font:500 11.5px/1.4 var(--sans,system-ui);color:var(--slate-soft,#5a7184);padding:6px 4px}",
      /* ── UPI AutoPay mandate status card inside Settings ── */
      ".sbr-sub-card{padding:14px 16px!important}",
      ".sbr-sub-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      ".sbr-sub-main{flex:1;min-width:0}",
      ".sbr-sub-title{font:600 15.5px/1.3 var(--sans,system-ui);color:var(--st-ink,var(--ink,#14202b))}",
      ".sbr-sub-meta{font:400 13px/1.45 var(--sans,system-ui);color:var(--st-sub,var(--slate-soft,#5a7184));margin-top:3px}",
      ".sbr-sub-pill{flex:0 0 auto;display:inline-flex;align-items:center;padding:4px 9px;border-radius:999px;font:600 12px/1.2 var(--sans,system-ui);background:rgba(120,120,128,.14);color:var(--st-sub,var(--slate-soft,#5a7184))}",
      ".sbr-sub-pill.ok{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63)}",
      ".sbr-sub-pill.warn{background:var(--yellow-bg,#fdf2de);color:var(--yellow,#92620a)}",
      ".sbr-sub-pill.bad{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
      ".sbr-sub-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}",
      ".sbr-sub-btn{min-height:48px;padding:11px 16px;border-radius:10px;font:600 14px/1.2 var(--sans,system-ui);cursor:pointer;touch-action:manipulation;border:1px solid var(--line,#d7dee3);background:transparent;color:var(--st-ink,var(--ink,#14202b));transition:transform .12s ease-out,opacity .15s ease}",
      ".sbr-sub-btn:active{transform:scale(.97)}",
      ".sbr-sub-btn:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:2px}",
      ".sbr-sub-btn:disabled{opacity:.55;cursor:not-allowed}",
      ".sbr-sub-btn.pri{border:none;background:#0e6e63;color:#fff}",
      ".sbr-sub-btn.danger{border:1px solid var(--red-line,#efa9b1);background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}",
      ".sbr-sub-btn.sec{border:1px solid var(--st-sep,var(--line,#d7dee3));background:transparent;color:var(--st-ink,var(--ink,#14202b))}",
      ".sbr-sub-confirm{margin-top:12px;padding-top:12px;border-top:1px solid var(--st-sep,var(--line,#d7dee3))}",
      ".sbr-sub-confirm-txt{font:500 13px/1.45 var(--sans,system-ui);color:var(--st-ink,var(--ink,#14202b))}",
      ".sbr-sub-err{margin-top:8px;font:500 12.5px/1.4 var(--sans,system-ui);color:var(--red,#ab1c2c)}",
      /* ── Experimental section & subpage styling ── */
      ".sbr-set-ov.sbr-exp-ov{z-index:100280}",
      "#xaGate{z-index:100300!important}",
      ".sbr-badge-beta{background:#fef3c7!important;color:#92400e!important;border:1px solid rgba(245,158,11,.3)!important}",
      "body.dark .sbr-badge-beta{background:rgba(245,158,11,.18)!important;color:#fbbf24!important;border-color:rgba(245,158,11,.3)!important}",
      ".sbr-badge-ok{background:#dcfce7!important;color:#166534!important;border:1px solid rgba(34,197,94,.3)!important}",
      "body.dark .sbr-badge-ok{background:rgba(34,197,94,.18)!important;color:#4ade80!important;border-color:rgba(34,197,94,.3)!important}",
      ".sbr-badge-lock{background:#f1f5f9!important;color:#64748b!important;border:1px solid rgba(100,116,139,.2)!important}",
      "body.dark .sbr-badge-lock{background:rgba(100,116,139,.18)!important;color:#94a3b8!important;border-color:rgba(100,116,139,.3)!important}",
      ".sbr-callout{display:flex;align-items:flex-start;gap:12px;padding:14px 16px;margin:6px 0 14px;background:rgba(14,110,99,.08);border:1px solid rgba(14,110,99,.22);border-radius:14px;color:var(--ink,#14202b)}",
      "body.dark .sbr-callout{background:rgba(20,184,166,.1);border-color:rgba(20,184,166,.25);color:#e8edf2}",
      ".sbr-callout-ic{font-size:22px;line-height:1;flex:0 0 auto;color:var(--teal,#0e6e63)}",
      ".sbr-callout-text{flex:1;min-width:0;font:500 12.5px/1.45 var(--sans,system-ui)}",
      ".sbr-callout-text b{font-weight:700;color:var(--teal,#0e6e63)}",
      "body.dark .sbr-callout-text b{color:#2dd4bf}",
      ".sbr-exp-desc{padding:0 4px 8px;font:500 12px/1.4 var(--sans,system-ui);color:var(--slate-soft,#5a7184)}",
      ".sbr-xa-row{display:flex;align-items:center;gap:12px;padding:13px 14px;border-top:1px solid var(--line,#d7dee3)}",
      ".sbr-card .sbr-xa-row:first-child{border-top:0}",
      ".sbr-xa-ic{font-size:20px;line-height:1;flex:0 0 auto;width:28px;text-align:center}",
      ".sbr-xa-info{flex:1;min-width:0}",
      ".sbr-xa-title{display:flex;align-items:center;gap:8px;font:600 14px/1.3 var(--sans,system-ui);color:var(--ink,#14202b);flex-wrap:wrap}",
      ".sbr-xa-desc{font:500 11.5px/1.35 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:2px}",
      ".sbr-xa-btn{flex:0 0 auto;min-height:44px;padding:7px 13px;border-radius:8px;font:700 12px/1 var(--sans,system-ui);cursor:pointer;border:none;transition:opacity .15s}",
      ".sbr-xa-btn:active{opacity:.7}",
      ".sbr-xa-btn.pri{background:var(--teal,#0e6e63);color:#fff}",
      ".sbr-xa-btn.sec{background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border:1px solid rgba(14,110,99,.25)}",
      "body.dark .sbr-xa-btn.sec{background:rgba(20,184,166,.15);color:#2dd4bf;border-color:rgba(20,184,166,.3)}",
      ".sbr-dev-badge{display:flex;align-items:center;gap:6px;margin:10px 4px 4px;padding:9px 12px;border-radius:10px;background:#fef3c7;border:1px solid rgba(245,158,11,.3);color:#92400e;font:600 12px/1.3 var(--sans,system-ui)}",
      "body.dark .sbr-dev-badge{background:rgba(245,158,11,.15);border-color:rgba(245,158,11,.3);color:#fbbf24}",
      /* Sub-component button styles inside settings overlay */
      ".sbr-set-ov .smd-nav-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;margin-top:8px;padding:10px 14px;border:1px solid var(--line,#d7dee3);border-radius:10px;background:var(--panel,#fff);color:var(--ink,#14202b);font:600 13px/1.3 var(--sans,system-ui);cursor:pointer;transition:all .15s}",
      ".sbr-set-ov .smd-nav-btn:hover{background:var(--paper,#eef2f0)}",
      ".sbr-set-ov .smd-nav-btn.on{border-color:var(--teal,#0e6e63);color:var(--teal,#0e6e63);background:var(--teal-soft,#e3f1ee)}",
      "body.dark .sbr-set-ov .smd-nav-btn{background:#182838;border-color:#2b3e52;color:#e8edf2}",
      "body.dark .sbr-set-ov .smd-nav-btn:hover{background:#22364a}",
      "body.dark .sbr-set-ov .smd-nav-btn.on{border-color:#14b8a6;color:#14b8a6;background:rgba(20,184,166,.15)}",
      "body.dark .sbr-set-ov .ie-seg [role=radiogroup],body.dark .sbr-set-ov .me-seg [role=radiogroup]{background:#132030!important;border-color:#233242!important}",
      "body.dark .sbr-set-ov [data-ie-opt],body.dark .sbr-set-ov [data-me-opt]{color:#e8edf2!important;border-top-color:#233242!important}",
      "body.dark .sbr-set-ov [data-ie-opt][aria-checked=true],body.dark .sbr-set-ov [data-me-opt][aria-checked=true]{background:rgba(14,110,99,.25)!important}"
    ].join("");
    (document.head || document.documentElement).appendChild(st);
  }

  // Wearable companion is platform-specific: Apple Watch on iOS, Wear OS on Android, none on web.
  // Showing "Apple Watch" on Android was wrong (that bridge is iOS-only).
  function watchPlat() { try { var C = window.Capacitor; return (C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform)) || "web"; } catch (e) { return "web"; } }
  function bugBadge() { try { var n = window.SMD_BUGS && SMD_BUGS.unread ? SMD_BUGS.unread() : 0; return n ? String(n) : ""; } catch (e) { return ""; } }
  function watchRow() {
    var p = watchPlat();
    if (p === "ios") return row("applewatch", "watch", "Apple Watch");
    if (p === "android") return row("wearos", "watch", "Wear OS");
    return "";   // web build has no paired wearable
  }
  function row(act, icon, label, badge) {
    return '<button class="sbr-row" data-sbr-act="' + act + '">' + svg(icon) +
      '<span class="sbr-lbl">' + label + "</span>" +
      (badge ? '<span class="sbr-badge">' + badge + "</span>" : "") + "</button>";
  }
  function toggle(t) {
    var on = flag(t.key, t.def);
    return '<div class="sbr-tg"><div class="sbr-tg-l"><span class="sbr-tg-t">' + t.title + '</span><span class="sbr-tg-s">' + t.sub + '</span></div>' +
      '<button class="sbr-sw' + (on ? " on" : "") + '" data-sbr-tg="' + t.id + '" data-sbr-key="' + t.key + '" role="switch" aria-checked="' + on + '" aria-label="' + t.title + '"><span></span></button></div>';
  }

  function advBody() {
    var html = '<div class="sbr-card">' + ADV_TOGGLES.map(toggle).join("") + '</div>';
    // Image Engine keeps its own settings sub-UI (native inference model picker etc.).
    try {
      if (window.SMD_IMAGE_ENGINE && SMD_IMAGE_ENGINE.settingsHTML) {
        html += '<div class="smd-nav-row" style="display:block"><div class="sbr-tg-t" style="margin-bottom:6px">Image Engine</div>' + SMD_IMAGE_ENGINE.settingsHTML() + "</div>";
      }
    } catch (e) {}
    // MaiK Scribe voice-model dashboard (enable tiers + download/delete on-device models).
    try {
      if (window.SMD_VOICE && SMD_VOICE.modelSettingsHTML) {
        html += '<div class="smd-nav-row" style="display:block"><div class="sbr-tg-t" style="margin-bottom:6px">MaiK Scribe · Voice models</div>' + SMD_VOICE.modelSettingsHTML() + "</div>";
      } else if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("voice") && !SMD_LAZY_BOOT.loaded("voice")) {
        html += '<div id="sbrLazyVoiceSlot"></div>';
      }
    } catch (e) {}
    // MaiK answer engine (KB only / Cloud / On-device) + the on-device model pack manager.
    // This is the ONLY live settings surface: home.js's old Settings group stands down when
    // SMD_SBR is set, so wiring it there alone would render nothing.
    try {
      if (window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.settingsHTML) {
        html += '<div class="smd-nav-row" style="display:block"><div class="sbr-tg-t" style="margin-bottom:6px">MaiK · Answers</div>' + SMD_MAIK_ENGINE.settingsHTML() + "</div>";
      }
    } catch (e) {}
    // Offline drug database (NATIVE + PRO only) — restored under Advanced. Hidden on web where the
    // plugin is a no-op stub (SMD_OFFLINEDB.open absent). A real row like every other (owner 2026-11-11:
    // the old inline-styled button rendered with a broken icon and a clipped badge).
    try {
      if (window.SMD_OFFLINEDB && SMD_OFFLINEDB.open) {
        html += '<button class="sbr-row" data-sbr-act="offlinedb">' + svg("pills") +
          '<span class="sbr-lbl" style="flex:1">Offline Drug Database</span><span class="sbr-badge">PRO</span></button>';
      }
    } catch (e) {}
    html += '<div class="sbr-note">Clinical engine settings for this device.</div>';
    return html;
  }

  function subSectionHTML() {
    if (!autopayFlagOn()) return "";
    return '<div class="sbr-sec" id="sbrSubSec">Subscription</div>' +
      '<div class="sbr-card sbr-sub-card" id="sbrSubCard" data-search="subscription upi autopay mandate billing cancel">' +
        '<div class="sbr-sub-top"><div class="sbr-sub-main"><div class="sbr-sub-title">UPI AutoPay mandate</div>' +
        '<div class="sbr-sub-meta">Checking subscription status\u2026</div></div></div>' +
      '</div>';
  }
  function wireSubSection(ov) {
    if (!autopayFlagOn() || !ov) return;
    var card = ov.querySelector("#sbrSubCard");
    if (!card) return;
    var grp = card.closest ? card.closest(".settings-group") : null;
    var st = { confirming: false, busy: false, error: "" };
    var data = null;

    function hideGroup() {
      try {
        if (grp && grp.parentNode) grp.parentNode.removeChild(grp);
        var navBtn = ov.querySelector('.settings-sidenav [data-section="Subscription"]');
        if (navBtn) {
          var wasCurrent = navBtn.getAttribute("aria-current") === "page";
          if (navBtn.parentNode) navBtn.parentNode.removeChild(navBtn);
          if (wasCurrent) {
            var firstBtn = ov.querySelector(".settings-sidenav button");
            if (firstBtn) firstBtn.click();
          }
        }
      } catch (e) {}
    }

    function paintSub() {
      if (!card.isConnected) return;
      var sub = data && data.subscription;
      var title = "UPI AutoPay mandate", meta = "", pill = "", pillCls = "", btnHtml = "";
      if (!data || (!data.signedIn && !sub)) {
        meta = "Sign in to view or manage your monthly UPI AutoPay mandate.";
      } else if (!sub) {
        meta = "No active UPI AutoPay mandate.";
        if (watchPlat() !== "ios") {
          btnHtml = '<div class="sbr-sub-actions"><button type="button" class="sbr-sub-btn pri" data-sub-plans="1">View monthly plans</button></div>';
        }
      } else {
        title = sub.planLabel || sub.planKey || "Monthly plan";
        var endDt = subDate(sub.currentEnd);
        var nextDt = subDate(sub.chargeAt || sub.currentEnd);
        var endAtDt = subDate(sub.endedAt || sub.currentEnd);
        if (sub.cancelAtPeriodEnd) {
          pill = "Cancelling"; pillCls = "warn";
          meta = "Auto-renewal stopped. Pro stays active" + (endDt ? " until " + endDt : " until period end") + ".";
        } else if (sub.status === "active" || sub.status === "authenticated" || sub.status === "pending") {
          pill = sub.status === "active" ? "Active" : sub.status === "authenticated" ? "Authorised" : "Pending";
          pillCls = sub.status === "pending" ? "warn" : "ok";
          meta = sub.status === "pending"
            ? "UPI AutoPay charge pending."
            : (nextDt ? "Renews automatically on " + nextDt + "." : "Monthly UPI AutoPay is active.");
        } else if (sub.status === "halted") {
          pill = "Halted"; pillCls = "bad";
          meta = "Automatic renewal failed." + (endDt ? " Current period ends " + endDt + "." : "");
        } else if (sub.status === "cancelled") {
          pill = "Cancelled"; pillCls = "";
          meta = (endAtDt ? "Ended " + endAtDt + "." : "Mandate cancelled.");
        } else if (sub.status === "completed") {
          pill = "Completed"; pillCls = "";
          meta = (endAtDt ? "Completed " + endAtDt + "." : "Subscription completed.");
        }
        if (sub.canCancel) {
          if (st.confirming) {
            btnHtml = '<div class="sbr-sub-confirm" role="region" aria-label="Confirm cancellation">' +
              '<div class="sbr-sub-confirm-txt">Auto-renewal will stop. Pro stays active' + (endDt ? " until " + subEsc(endDt) : " until the end of your paid period") + '.</div>' +
              '<div class="sbr-sub-actions">' +
                '<button type="button" class="sbr-sub-btn danger" data-sub-confirm="1"' + (st.busy ? " disabled" : "") + '>' + (st.busy ? "Cancelling\u2026" : "Confirm cancel") + '</button>' +
                '<button type="button" class="sbr-sub-btn sec" data-sub-keep="1"' + (st.busy ? " disabled" : "") + '>Keep mandate</button>' +
              '</div></div>';
          } else {
            btnHtml = '<div class="sbr-sub-actions"><button type="button" class="sbr-sub-btn danger" id="sbrSubCancel" data-sub-cancel="1">Cancel UPI AutoPay</button></div>';
          }
        } else if ((sub.status === "halted" || sub.status === "cancelled" || sub.status === "completed") && !sub.cancelAtPeriodEnd && watchPlat() !== "ios") {
          btnHtml = '<div class="sbr-sub-actions"><button type="button" class="sbr-sub-btn pri" data-sub-plans="1">View monthly plans</button></div>';
        }
      }
      card.innerHTML =
        '<div class="sbr-sub-top">' +
          '<div class="sbr-sub-main"><div class="sbr-sub-title">' + subEsc(title) + '</div>' +
          '<div class="sbr-sub-meta" id="sbrSubMeta">' + subEsc(meta) + '</div></div>' +
          (pill ? '<span class="sbr-sub-pill' + (pillCls ? " " + pillCls : "") + '" id="sbrSubPill">' + subEsc(pill) + '</span>' : '') +
        '</div>' + btnHtml +
        (st.error ? '<div class="sbr-sub-err" role="alert">' + subEsc(st.error) + '</div>' : '');
    }

    card.addEventListener("click", function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest("[data-sub-plans]")) {
        closeSettingsPage();
        setTimeout(function () { try { more("subscription"); } catch (x) {} }, 60);
        return;
      }
      if (t.closest("[data-sub-cancel]")) {
        st.confirming = true; st.error = ""; paintSub(); return;
      }
      if (t.closest("[data-sub-keep]")) {
        st.confirming = false; st.error = ""; paintSub(); return;
      }
      if (t.closest("[data-sub-confirm]")) {
        var sub = data && data.subscription;
        if (!sub || st.busy) return;
        st.busy = true; st.error = ""; paintSub();
        subIdToken().then(function (tok) {
          var hdrs = { "Content-Type": "application/json" };
          if (tok) hdrs["Authorization"] = "Bearer " + tok;
          return fetch(subApiUrl("/api/billing/razorpay/subscription/cancel"), {
            method: "POST", headers: hdrs,
            body: JSON.stringify({ subscriptionId: sub.subscriptionId })
          }).then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }, function () { return { s: r.status, d: {} }; }); });
        }).then(function (res) {
          st.busy = false;
          if (res.s === 200 && res.d && res.d.ok) {
            st.confirming = false;
            if (res.d.subscription) data.subscription = res.d.subscription;
            paintSub();
            var dt = data.subscription && subDate(data.subscription.currentEnd);
            toast(dt ? ("UPI AutoPay cancelled. Pro stays active until " + dt + ".") : "UPI AutoPay cancelled.");
            try { if (window.SMD_PRO && SMD_PRO.sync) SMD_PRO.sync(); } catch (x) {}
          } else {
            st.error = "Could not cancel mandate. Try again.";
            paintSub();
          }
        }).catch(function () {
          st.busy = false; st.error = "Network error. Try again."; paintSub();
        });
      }
    });

    subIdToken().then(function (tok) {
      var hdrs = tok ? { "Authorization": "Bearer " + tok } : {};
      return fetch(subApiUrl("/api/billing/status"), { headers: hdrs }).then(function (r) { return r.json(); });
    }).then(function (d) {
      if (!ov.isConnected) return;
      if (!d || (!d.rzpSubsOn && !d.subscription)) { hideGroup(); return; }
      data = d; paintSub();
    }, function () {
      if (!ov.isConnected) return;
      hideGroup();
    });
  }

  // Software Update — Apple-style: Automatic-updates toggle + Check + Download & install.
  // BUG (2026-08-23, user report): home.js has carried this exact UI since before the 1 Aug OTA
  // teardown, but it was wired into home.js's OWN Settings-group builder, which stands down the
  // moment this file sets window.SMD_SBR (see the file banner above) - so it has never actually
  // rendered anywhere the user could reach it. Rebuilt here, in the live Settings page, using this
  // file's own sbr-tg/sbr-sw markup (styled by THIS file's injectCSS, unlike home.js's - which
  // never runs either, for the same reason).
  function otaSectionHTML() {
    try { if (!(window.SMD_OTA && SMD_OTA.available())) return ""; } catch (e) { return ""; }
    var on = false; try { on = !!SMD_OTA.isAuto(); } catch (e) {}
    // Same decimal ladder the sidebar header shows (native-ota.js owns it), with the exact bundle
    // number alongside — the ladder is what the doctor says out loud, the bundle is what we debug.
    var ver = "", cur = null;
    try { cur = SMD_OTA.currentVersion(); } catch (e) {}
    try { ver = SMD_OTA.versionLabel ? SMD_OTA.versionLabel() : ""; } catch (e) {}
    ver = ver ? (ver + (cur ? " (bundle " + cur + ")" : " (built-in)")) : (cur ? String(cur) : "current");
    return '<div class="sbr-sec">Software Update</div>' +
      '<div class="sbr-card"><div class="sbr-tg"><div class="sbr-tg-l"><span class="sbr-tg-t">Automatic updates</span>' +
        '<span class="sbr-tg-s">Fetch new versions in the background</span></div>' +
        '<button class="sbr-sw' + (on ? " on" : "") + '" data-ota-auto="1" role="switch" aria-checked="' + on + '" aria-label="Automatic updates"><span></span></button></div></div>' +
      '<div class="sbr-note" id="otaStatus">Version ' + ver + '</div>' +
      '<div id="otaProg" hidden></div>' +
      '<button class="sbr-row" id="otaCheck">' + svg("refresh") + '<span class="sbr-lbl">Check for updates</span></button>' +
      '<button class="sbr-row" id="otaInstall" style="display:none">' + svg("download") + '<span class="sbr-lbl">Download &amp; install</span></button>';
  }
  // Wires the section rendered by otaSectionHTML() - separate from the generic [data-sbr-tg]
  // delegation (setToggle()'s localStorage-flag model doesn't fit SMD_OTA.setAuto()) and from the
  // generic [data-sbr-act] delegation (Check/Install need live status text + a pending-update
  // handle between the two taps, not a fire-and-forget action).
  function wireOtaSection(root) {
    if (!(window.SMD_OTA && SMD_OTA.available())) return;
    var autoSw = root.querySelector("[data-ota-auto]"), statusEl = root.querySelector("#otaStatus");
    var checkBtn = root.querySelector("#otaCheck"), installBtn = root.querySelector("#otaInstall");
    var pending = null;
    /* An update the automatic download already fetched waits for a restart (native-ota.js askRestart): say so here and
     * offer the restart, instead of "Check for updates" leading to a second download of the same version. */
    var ready = null; try { ready = SMD_OTA.ready ? SMD_OTA.ready() : null; } catch (e) {}
    function setInstallLabel(t) { var l = installBtn && installBtn.querySelector(".sv2-title,.sbr-lbl"); if (l) l.textContent = t; }
    if (ready && installBtn) {
      var rl = ready.version; try { rl = SMD_OTA.versionLabel ? SMD_OTA.versionLabel(ready.version) : ready.version; } catch (e) {}
      if (statusEl) statusEl.textContent = "Version " + rl + " is downloaded. Restart the app to use it.";
      setInstallLabel("Restart to update"); installBtn.style.display = ""; if (checkBtn) checkBtn.style.display = "none";
    }
    if (autoSw) autoSw.addEventListener("click", function () {
      var on = !autoSw.classList.contains("on");
      try { SMD_OTA.setAuto(on); } catch (e) {}
      autoSw.classList.toggle("on", on); autoSw.setAttribute("aria-checked", on);
    });
    if (checkBtn) checkBtn.addEventListener("click", function () {
      checkBtn.disabled = true; if (statusEl) statusEl.textContent = "Checking…";
      SMD_OTA.check().then(function (r) {
        checkBtn.disabled = false; r = r || {};
        var lbl = function (v) { try { return SMD_OTA.versionLabel ? SMD_OTA.versionLabel(v) : String(v); } catch (e) { return String(v); } };
        if (r.status === "available") { pending = r; if (statusEl) statusEl.textContent = "Update available: " + lbl(r.version); if (installBtn) installBtn.style.display = ""; checkBtn.style.display = "none"; }
        else if (r.status === "uptodate") { pending = null; if (statusEl) statusEl.textContent = "You're up to date (" + lbl(r.current) + ")"; if (installBtn) installBtn.style.display = "none"; }
        else { if (statusEl) statusEl.textContent = "Couldn't check. " + (r.error || "Try again."); }
      });
    });
    if (installBtn) installBtn.addEventListener("click", function () {
      if (ready && (!pending || String(pending.version) === String(ready.version))) {
        installBtn.disabled = true; setInstallLabel("Restarting\u2026");
        SMD_OTA.restartNow().then(function (res) {
          if (res && res.ok) return;   // the app is reloading into the new version
          installBtn.disabled = false; setInstallLabel("Restart to update");
          if (statusEl) statusEl.textContent = "Couldn't restart into the new version. It will be used the next time you open the app.";
        });
        return;
      }
      if (!pending) return;
      startCard(pending);
    });
    /* A DOWNLOAD THAT IS ALREADY RUNNING (owner's Android, 2026-12-19: "Once I switch app or go back to app home page it
     * stops downloading"). The download runs on in the updater whatever page is open, but this page used to forget it:
     * coming back showed "Check for updates" and a new card from 0%, so it looked stopped. Now the page reattaches its
     * card to the running download (native-ota.js keeps the meter on the download itself), at the point it has reached. */
    var running = null; try { running = SMD_OTA.downloading ? SMD_OTA.downloading() : null; } catch (e) {}
    if (running && running.pending && !ready) { pending = running.pending; startCard(running.pending); }
    function startCard(pend) {
      installBtn.disabled = true;
      // The download card (native-ota.js progressUI): bar, MB, live speed and a speed graph, so people can see it working.
      var progEl = root.querySelector("#otaProg");
      var pu = SMD_OTA.progressUI ? SMD_OTA.progressUI(progEl) : null;
      // While it downloads the status card is the whole section: no buttons, no duplicate status line.
      if (checkBtn) checkBtn.style.display = "none"; installBtn.style.display = "none"; if (pu && statusEl) statusEl.hidden = true;
      // Restart straight into the new version only if this card is still on screen when the download lands; otherwise
      // keep it and ask first (the doctor tapped Download, then went back to work).
      var stillHere = function () { try { return !!(progEl && progEl.isConnected && progEl.offsetParent !== null && document.visibilityState !== "hidden"); } catch (e) { return false; } };
      SMD_OTA.install(pend, function (pct, label, info) {
        if (pu && info) { if (statusEl) statusEl.textContent = "Downloading update"; pu.update(pct, label, info); }
        else if (statusEl) statusEl.textContent = label || ("Downloading… " + pct + "%");
      }, stillHere).then(function (res) {
        if (res && res.ok && res.ready) { if (pu) pu.done(); if (statusEl) { statusEl.hidden = false; statusEl.textContent = "The update is downloaded. Restart the app to use it."; } }
        else if (res && res.ok) { if (pu) pu.done(); if (statusEl) statusEl.textContent = "Update ready, reopening…"; }
        else {
          // Phrase it from the failure CODE, same vocabulary as the update banner. The raw code was
          // reaching the screen verbatim ("Install failed — download-failed"), which tells a doctor
          // nothing about what to do next.
          var code = res && res.error;
          var msg =
            code === "network" ? "The connection was too slow or dropped. Check your connection and try again." :
            code === "storage" ? "Not enough space on this phone for the update. Free some space and try again." :
            code === "checksum" ? "The update didn't verify. Try again." :
            code === "missing" ? "That update is no longer available. Check for updates again." :
            "Couldn't apply the update. Try again.";
          installBtn.disabled = false; if (statusEl) statusEl.textContent = msg;
          // The card itself becomes the error, with its own Try again (owner's iPhone, 2026-12-17: a download that
          // never finished looked like a frozen "about 3 s left"). Without the card, fall back to the buttons.
          if (pu) pu.fail(msg, code === "missing" ? null : function () { installBtn.click(); });
          if (!pu || code === "missing") { if (pu) pu.fail(); installBtn.style.display = code === "missing" ? "none" : ""; if (checkBtn) checkBtn.style.display = ""; if (statusEl) statusEl.hidden = false; }
        }
      });
    }
  }

  // Clinical workspace / specialty ("branch") selector — restored here because this file now OWNS
  // #sbMenu and rebuilds it on every open (which was wiping workspaces.js's own injected switcher).
  // Rendered as a normal row (consistent styling) → opens the Specialty Workspaces sheet. Only shown
  // when the feature is live (window.SMD_WS exists — it early-returns when the kill-switch is set).
  function wsRow() {
    if (!(window.SMD_WS && SMD_WS.active)) return "";
    var name = "";
    try {
      var id = SMD_WS.active(), reg = SMD_WS.registry || [];   // registry is an ARRAY of {id,name,…}
      for (var i = 0; i < reg.length; i++) { if (reg[i] && reg[i].id === id) { name = reg[i].name || reg[i].label || ""; break; } }
    } catch (e) {}
    return '<div class="sbr-sec">Clinical workspace</div>' +
      '<button class="sbr-row" data-sbr-act="workspace">' + svg("steth") +
        '<span class="sbr-lbl">' + (name || "Choose specialty") + '</span><span class="sbr-chev">▾</span></button>';
  }
  /* WHICH VERSION AM I ON? — the first question on every support call, and after an OTA the answer
   * differs from phone to phone. The drawer header carried a hard-coded "v10.0" (index.html) that
   * had nothing to do with the bundle the phone was actually running; a stale version is worse than
   * none, because it is believed. It sits at the very top of the drawer, above #sbMenu, so it is
   * also the one spot no menu rebuild can push down — write the live number there.
   * The exact bundle goes in the tooltip; Settings prints it in full. */
  function paintHeaderVersion() {
    try {
      var el = document.querySelector("#sbDrawer .sb-head .sb-ver");
      if (!el || !(window.SMD_OTA && SMD_OTA.versionLabel)) return;
      var cur = null; try { cur = SMD_OTA.currentVersion(); } catch (e) {}
      el.textContent = "v" + SMD_OTA.versionLabel();
      el.title = cur ? "Bundle " + cur : "Built-in bundle";
    } catch (e) {}
  }
  /* Sidebar v2 (owner 2026-12-16 review): one solid inset list with icon tiles and no one-item section headings.
     Subscription, AI usage, the legal pages and the owner tools moved into Settings, so nothing is listed twice. */
  var SBR_CHEV = '<span class="sbr-chev" aria-hidden="true"><svg viewBox="0 0 8 14"><path d="M1.5 1.5 6.5 7l-5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  function sbrRow(act, icon, color, label, val) {
    return '<button class="sbr-row' + (val ? " sbr-has-val" : "") + '" data-sbr-act="' + act + '"><span class="sbr-tile" style="--tile:' + color + '" aria-hidden="true">' + svg(icon) + "</span>" +
      '<span class="sbr-lbl">' + label + "</span>" + (val ? '<span class="sbr-val">' + val + "</span>" : "") + SBR_CHEV + "</button>";
  }
  function wsListV2() {
    if (!(window.SMD_WS && SMD_WS.active)) return "";
    var name = "";
    try {
      var id = SMD_WS.active(), reg = SMD_WS.registry || [];
      for (var i = 0; i < reg.length; i++) { if (reg[i] && reg[i].id === id) { name = reg[i].name || reg[i].label || ""; break; } }
    } catch (e) {}
    return '<div class="sbr-list">' + sbrRow("workspace", "steth", "#5856d6", "Specialty", subEsc(name || "Choose")) + "</div>";
  }
  function menuV2() {
    return wsListV2() +
      '<div class="sbr-list">' +
        sbrRow("guidelines", "book", "var(--sbr-acc,#0e6e63)", "Guidelines and protocols") +
        sbrRow("help", "help", "#007aff", "Help and support") +
        sbrRow("tour", "play", "#ff9500", "App tour") +
        sbrRow("settings", "gear", "#8e8e93", "Settings") +
      "</div>" +
      '<div class="sbr-status"><b></b>MaiK AI Online</div>';
  }
  function build(menu) {
    paintHeaderVersion();
    menu.setAttribute("data-sbr", "1");
    menu.innerHTML = v2On() ? menuV2() :
      wsRow() +
      // MENU LAYOUT (2026-10-14, owner; reverses the 2026-10-12 split): the sidebar is Reference plus the account, help and
      // legal rows that used to sit in the More sheet (home.js openMore now holds only the Clinical rows). There is no
      // Profile row (the photo and name bar at the top opens the profile) and no RadioAnatome row (it has its home tile).
      // Every destination is still in exactly ONE menu. The handlers stay in home.js (window.SMD_moreAct).
      '<div class="sbr-sec">Reference</div>' +
      row("guidelines", "book", "Guidelines &amp; Protocols") +
      '<div class="sbr-sec">Account</div>' +
      row("subscription", "spark", "Subscription") +
      row("aiusage", "trend", "AI Usage") +
      (isOwner() ? row("aictl", "lines", "AI Control Center") : "") +
      (isOwner() && window.SMD_MAIL && SMD_MAIL.enabled && SMD_MAIL.enabled() ? row("mail", "mail", "Mail") : "") +
      row("settings", "gear", "Settings") +
      '<div class="sbr-sec">Help</div>' +
      row("help", "help", "Help &amp; support") +
      row("tour", "play", "App tour") +
      '<div class="sbr-sec">About &amp; legal</div>' +
      row("ack", "award", "About &amp; Acknowledgements") +
      row("disclaimer", "shield", "Medical disclaimer") +
      row("privacy", "lock", "Privacy policy") +
      row("terms", "book", "Terms of use") +
      '<div class="sbr-status"><b></b>MaiK AI Online</div>';

    // Unread counts the rows used to carry in the More sheet.
    try {
      var un = window.SMD_BUGS && SMD_BUGS.unread ? SMD_BUGS.unread() : 0, hr = menu.querySelector('[data-sbr-act="help"]');
      if (un && hr) { var hc = hr.querySelector(".sbr-list .sbr-chev"); if (hc) hc.insertAdjacentHTML("beforebegin", '<span class="sbr-badge">' + un + " new</span>"); else hr.insertAdjacentHTML("beforeend", '<span class="sbr-badge">' + un + " new</span>"); }
      var mr = menu.querySelector('[data-sbr-act="mail"]');
      if (mr && window.SMD_MAIL && SMD_MAIL.checkUnread) SMD_MAIL.checkUnread().then(function (n) { if (n && mr.isConnected) mr.insertAdjacentHTML("beforeend", '<span class="sbr-badge">' + n + "</span>"); });
    } catch (e) {}

    if (menu.__sbrClick) return;   // delegate once per element (survives innerHTML rebuilds)
    menu.__sbrClick = true;
    menu.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      // Advanced block toggle (chevron / header row)
      var adv = t.closest("[data-sbr-adv]");
      if (adv) { openAdvanced(menu); return; }
      // Individual experimental switches
      var sw = t.closest("[data-sbr-tg]");
      if (sw) {
        var id = sw.getAttribute("data-sbr-tg"), key = sw.getAttribute("data-sbr-key"), on = !sw.classList.contains("on");
        setToggle(id, key, on);
        sw.classList.toggle("on", on); sw.setAttribute("aria-checked", on);
        return;
      }
      // Everything else → its action global (settings → the dedicated Settings page)
      var r = t.closest("[data-sbr-act]");
      if (r) {
        var a = r.getAttribute("data-sbr-act");
        if (a === "settings") {
          // The drawer goes at once, then Settings slides in solid: no fading drawer showing through it.
          if (v2On()) { closeSBNow(); openSettingsPage(); } else { closeSB(); setTimeout(openSettingsPage, 60); }
          return;
        }
        closeSB(); setTimeout(function () { try { ACT[a] && ACT[a](); } catch (x) {} }, 60);
      }
    }, false);
  }

  // Toggle the Advanced & Experimental block open/closed. (Legacy; the Settings page replaces the
  // inline expand, but kept harmless in case another caller references it.)
  function openAdvanced(menu) {
    var b = menu && menu.querySelector("[data-sbr-advbody]"); if (!b) return;
    var chev = menu.querySelector('[data-sbr-adv] .sbr-chev');
    var open = !b.classList.contains("open");
    b.classList.toggle("open", open);
    if (chev) chev.textContent = open ? "▾" : "▸";
  }

  // ---- Experimental page (dedicated full-screen module) --------------------------------------------
  function xaFeatureActive(feat) {
    try {
      if (window.SMD_XACCESS && SMD_XACCESS.isActiveCached) {
        return !!SMD_XACCESS.isActiveCached(feat);
      }
    } catch (e) {}
    return false;
  }

  function xaRowHTML(feat, icon, title, desc) {
    var active = xaFeatureActive(feat);
    var badge = active
      ? '<span class="sbr-badge sbr-badge-ok">ACTIVE</span>'
      : '<span class="sbr-badge sbr-badge-lock">CODE REQUIRED</span>';
    var btnText = active ? "Manage Access" : "Enter Code";
    var btnClass = active ? "sbr-xa-btn sec" : "sbr-xa-btn pri";
    return '<div class="sbr-xa-row" data-xa-row="' + feat + '">' +
      '<div class="sbr-xa-ic">' + icon + '</div>' +
      '<div class="sbr-xa-info">' +
        '<div class="sbr-xa-title">' + title + ' ' + badge + '</div>' +
        '<div class="sbr-xa-desc">' + desc + '</div>' +
      '</div>' +
      '<button class="' + btnClass + '" data-xa-open="' + feat + '">' + btnText + '</button>' +
    '</div>';
  }

  function refreshExperimentalUI() {
    var roots = [document.getElementById("sbrExperimental"), document.getElementById("sbrSettings")];
    roots.forEach(function (root) {
      if (!root) return;
      ["fundx", "kardiox", "thorex", "sknx"].forEach(function (f) {
        var row = root.querySelector('[data-xa-row="' + f + '"]');
        if (row) {
          var act = xaFeatureActive(f);
          var badge = row.querySelector(".sbr-badge");
          if (badge) {
            badge.className = "sbr-badge " + (act ? "sbr-badge-ok" : "sbr-badge-lock");
            badge.textContent = act ? "ACTIVE" : "CODE REQUIRED";
          }
          var btn = row.querySelector("[data-xa-open]");
          if (btn) {
            btn.className = "sbr-xa-btn " + (act ? "sec" : "pri");
            btn.textContent = act ? "Manage Access" : "Enter Code";
          }
        }
      });
    });
  }

  function expBodyHTML() {
    var devActive = false;
    try {
      if (window.SMD_XACCESS && SMD_XACCESS.devBypass && SMD_XACCESS.devBypass()) {
        devActive = true;
      }
    } catch (e) {}

    return '<div class="sbr-callout">' +
        '<div class="sbr-callout-ic">' + svg("flask") + '</div>' +
        '<div class="sbr-callout-text"><b>Research features</b><br>' +
        'These modules are experimental and not yet clinically validated. All decisions require independent clinician verification.</div>' +
      '</div>' +

      (iosApp() ? "" : '<div class="sbr-sec">Access codes</div>' +
      '<div class="sbr-exp-desc">Enter access codes from the StewardMD team to open these modules on this device.</div>' +
      '<div class="sbr-card sbr-xa-card">' +
        xaRowHTML("fundx", "🔬", "FundX AI", "AI-guided retinal screening &amp; fundus imaging") +
        xaRowHTML("kardiox", "🫀", "KardiQ X AI", "On-device 12-lead ECG rhythm &amp; ischemia interpretation") +
        xaRowHTML("thorex", "🫁", "ThoreX AI", "On-device chest radiograph interpretation") +
        xaRowHTML("sknx", '<img src="/sknx-mark.png?v=sx2" alt="" width="20" height="20" style="object-fit:contain;vertical-align:middle;display:inline-block;">', "SknX AI", "Skin lesion, rash &amp; dermatoscope analysis") +
      '</div>' +

      '<div class="sbr-sec">AI Diagnostic Modules</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "fundx", title: "FundX AI · Retinal", sub: "AI-guided fundus imaging · reload to apply", def: false, key: "smd_fundx" }) +
        toggle({ id: "kardiox", title: "KardiQ X AI · ECG", sub: "On-device 12-lead ECG interpretation · reload to apply", def: false, key: "smd_kardiox" }) +
        toggle({ id: "thorex", title: "ThoreX AI · Chest X-ray", sub: "On-device chest X-ray interpretation · reload to apply", def: false, key: "smd_thorex" }) +
        toggle({ id: "sknx", title: "SknX AI · Dermatology", sub: "Skin lesion / rash analysis · reload to apply", def: false, key: "smd_sknx" }) +
      '</div>') +

      '<div class="sbr-sec">Clinical Intelligence &amp; Skills</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "clinix", title: "CliniX · Clinical learning", sub: "Bedside skills for students · reload to apply", def: true, key: "smd_clinix" }) +
        toggle({ id: "clinixtutor", title: "MaiK Examiner", sub: "AI review inside CliniX Viva, only when free keyword grade cannot judge", def: true, key: "smd_clinix_tutor" }) +
        toggle({ id: "surgx", title: "SURGˣ · Surgical Intelligence", sub: "Notes, protocols, procedures, evidence, cases · reload to apply", def: true, key: "smd_surgx" }) +
        toggle({ id: "surgxdraft", title: "SURGˣ draft content", sub: "Show surgical content that is not yet clinician-approved", def: true, key: "smd_surgx_draft" }) +
        toggle({ id: "drugdrafts", title: "Draft drug monographs", sub: "Molecules with no regulatory label. AI-drafted from references, awaiting clinician review", def: false, key: "smd_drug_drafts" }) +
      '</div>' +

      (neoHeld() ? "" : '<div class="sbr-sec">Neonatal</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "neo", title: "Neonatal layer", sub: "NICU dosing, infusions, fluids, growth, bilirubin, scores. AI-drafted from cited references, awaiting neonatologist review · reload to apply", def: true, key: "smd_neo" }) +
      '</div>') +

      '<div class="sbr-sec">Voice &amp; Protocols</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "whisper", title: "Clinical Dictation", sub: "On-device Whisper voice→text · native app only", def: false, key: "smd_whisper_clinical_dictation" }) +
        toggle({ id: "oncoprotolib", title: "Oncology Protocol Library", sub: "Draft standard protocol library in oncology workbench", def: true, key: "smd_onco_protolib" }) +
      '</div>' +

      '<div class="sbr-sec">Performance</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "fastupcss", title: "Lighter styles", sub: "Faster screen changes: styles of closed modules are set aside until opened. A screen may look unstyled for a moment the first time it opens · reload to apply", def: false, key: "smd_fastup_css" }) +
      '</div>' +

      '<div class="sbr-sec">Diagnostics</div>' +
      '<div class="sbr-card">' +
        toggle({ id: "maikperf", title: "Show AI response time", sub: "Diagnostics under each MaiK answer", def: false, key: "smd_maik_perf" }) +
      '</div>' +
      (devActive ? '<div class="sbr-dev-badge">⚡ Developer bypass active · access codes unlocked on debug build</div>' : '') +
      '<div class="sbr-note">Reload the app after changing feature flags to update navigation and home tiles.</div>';
  }

  var settingsOpener = null, experimentalOpener = null;
  function closeExperimentalPage() {
    var ov = document.getElementById("sbrExperimental");
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    if (ov) { var hs = document.getElementById("hvSheet"); if (!(hs && hs.classList.contains("sbr-pushed") && hs.classList.contains("on"))) setUnder(false); }
    if (ov && experimentalOpener && experimentalOpener.isConnected) experimentalOpener.focus({ preventScroll: true });
    if (!document.getElementById("sbrSettings")) {
      document.body.classList.remove("sbr-set-open");
    }
  }

  function openExperimentalPage() {
    injectCSS();
    closeExperimentalPage();
    experimentalOpener = document.activeElement;
    var ov = document.createElement("div");
    ov.id = "sbrExperimental";
    ov.className = "sbr-set-ov sbr-exp-ov";
    document.body.appendChild(ov);
    ov.innerHTML =
      '<header class="sbr-set-head"><button class="sbr-set-back sbr-round-back" data-sexp="close" aria-label="Back to Settings">' + CHEV_L + '</button><h2>Experimental</h2></header>' +
      '<div class="sbr-set-body">' +
        expBodyHTML() +
      '</div>';
    document.body.classList.add("sbr-set-open");
    if (window.SMD_SETTINGS_UI) SMD_SETTINGS_UI.enhance(ov);
    if (document.getElementById("sbrSettings") && paneOn()) { ov.classList.add("in"); paneHost(ov, false); }
    else if (document.getElementById("sbrSettings")) { void ov.offsetWidth; ov.classList.add("in"); setUnder(true); edgeSwipe(); }
    else ov.classList.add("in");

    try {
      if (window.SMD_XACCESS && SMD_XACCESS.onChange) {
        SMD_XACCESS.onChange(refreshExperimentalUI);
      }
    } catch (e) {}

    ov.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest("[data-sexp=close]")) {
        popExperimental();
        return;
      }
      var xaBtn = t.closest("[data-xa-open]");
      if (xaBtn) {
        var feat = xaBtn.getAttribute("data-xa-open");
        if (window.SMD_XACCESS && SMD_XACCESS.openGate) {
          SMD_XACCESS.openGate(feat, function () {
            refreshExperimentalUI();
          });
        } else {
          toast("Access code gate loading…");
        }
        return;
      }
      var sw = t.closest("[data-sbr-tg]");
      if (sw) {
        var id = sw.getAttribute("data-sbr-tg"), key = sw.getAttribute("data-sbr-key"), on = !sw.classList.contains("on");
        var isXa = (id === "fundx" || id === "kardiox" || id === "thorex" || id === "sknx");
        if (on && isXa && window.SMD_XACCESS && SMD_XACCESS.isActiveCached && !SMD_XACCESS.isActiveCached(id)) {
          if (window.SMD_XACCESS.openGate) {
            SMD_XACCESS.openGate(id, function () {
              setToggle(id, key, true);
              sw.classList.add("on");
              sw.setAttribute("aria-checked", "true");
              refreshExperimentalUI();
            });
            return;
          }
        }
        setToggle(id, key, on);
        sw.classList.toggle("on", on);
        sw.setAttribute("aria-checked", on);
        refreshExperimentalUI();
        return;
      }
    }, false);
  }

  function expSectionHTML() {
    return '<button class="sbr-row" data-sbr-act="experimental">' + svg("flask") +
      '<span class="sbr-lbl">Experimental Features</span>' +
      '<span class="sbr-chev">▸</span></button>' +
      '<div class="sbr-card">' +
        toggle({ id: "clinix", title: "CliniX · Clinical learning", sub: "Bedside skills for students · reload to apply", def: true, key: "smd_clinix" }) +
        toggle({ id: "surgx", title: "SURGˣ · Surgical Intelligence", sub: "Notes, protocols, procedures, evidence · reload to apply", def: true, key: "smd_surgx" }) +
        (iosApp() ? "" : toggle({ id: "fundx", title: "FundX AI · Retinal", sub: "AI-guided fundus imaging · reload to apply", def: false, key: "smd_fundx" })) +
        (iosApp() ? "" : toggle({ id: "kardiox", title: "KardiQ X AI · ECG", sub: "On-device 12-lead ECG interpretation · reload to apply", def: false, key: "smd_kardiox" })) +
      '</div>' +
      '<div class="sbr-note">More research modules are in Experimental Features above.</div>';
  }

  /* Admin (owner 2026-11-11: "Mail, Hospital requests only for admin"): the owner tools have their own group at
     the end, shown only to an owner account, instead of sitting inside Advanced with OWNER tags. */
  function adminSectionHTML() {
    if (!isOwner()) return "";
    var rows = "";
    try { if (window.SMD_MAIL && SMD_MAIL.enabled && SMD_MAIL.enabled()) rows += row("mail", "mail", "Mail"); } catch (e) {}
    rows += row("hospadmin", "shield", "Hospital requests");
    try { if (window.SMD_moreAct) rows += row("aictl", "lines", "AI Control Center"); } catch (e) {}
    return '<div class="sbr-sec">Admin</div>' + rows;
  }

  /* Rows open INSIDE Settings (owner 2026-11-11: "profile should open in the same window rather than taking me
     somewhere; all settings should be there"). Settings stays open underneath; whatever the row opens is raised
     above it, and the shared sheet (Profile, Appearance, Hospital requests) becomes a full-screen page that slides in
     from the right with "Settings" to go back. Closing it shows Settings exactly where it was. */
  var PUSH = { profile: 1, invite: 1, account: 1, notifications: 1, notifprefs: 1, appearance: 1, applewatch: 1, wearos: 1, offlinedb: 1, mail: 1, hospadmin: 1, aictl: 1, clinic: 1, workspace: 1,
    subscription: 1, aiusage: 1, ack: 1, disclaimer: 1, privacy: 1, terms: 1 };
  var CHEV_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  var raised = [], pushWatch = null, sheetObs = null, cleanupT = null;
  function visibleFixed(n) {
    try { var cs = getComputedStyle(n); return cs.position === "fixed" && cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity) > 0.05 && n.getClientRects().length; } catch (e) { return false; }
  }
  function dimEl() {
    var d = document.getElementById("sbrDim");
    if (!d) { d = document.createElement("div"); d.id = "sbrDim"; d.className = "sbr-dim"; d.setAttribute("aria-hidden", "true"); document.body.appendChild(d); }
    return d;
  }
  // Settings steps back under the page that covers it (and returns when that page goes).
  function setUnder(on) {
    var set = document.getElementById("sbrSettings"); if (!set) return;
    if (on && paneOn()) on = false;   // iPad: the page opens beside the list, so the list stays put
    set.classList.toggle("sbr-under", !!on);
    if (on) set.setAttribute("aria-hidden", "true"); else set.removeAttribute("aria-hidden");
    var d = dimEl(); if (on) void d.offsetWidth; d.classList.toggle("on", !!on);
  }
  // The pushed page wears Settings' own background, so the two read as one app, not a sheet over a list.
  function paintVars(sh) {
    var set = document.getElementById("sbrSettings"); if (!set || !sh) return;
    try {
      var cs = getComputedStyle(set), bg = cs.backgroundColor;
      if (!bg || bg === "transparent" || /rgba\([^)]*,\s*0\)$/.test(bg)) bg = "";
      if (bg) sh.style.setProperty("--sbr-push-bg", bg);
      sh.style.setProperty("--sbr-push-ink", cs.color || "");
    } catch (e) {}
  }
  // iOS nav bar: round Back on the left, the page's title centred. The page's own title row is hidden, not removed.
  function ensureNav(sh) {
    if (!sh || !sh.classList.contains("sbr-pushed")) return;
    var nav = sh.querySelector(":scope > .sbr-nav");
    var t = sh.querySelector(".hv-sheet-wrap > .hv-sh-t");
    if (t) t.classList.add("sbr-nav-src");
    var title = t ? String(t.textContent || "").replace(/\s+/g, " ").trim() : "";
    if (!nav) {
      nav = document.createElement("div"); nav.className = "sbr-nav";
      nav.innerHTML = '<button type="button" class="sbr-round-back sbr-push-back" aria-label="Back to Settings">' + CHEV_L + '</button><div class="sbr-nav-t" role="heading" aria-level="1"></div>';
      nav.firstChild.addEventListener("click", function () { popSheet(); });
      sh.insertBefore(nav, sh.firstChild);
    }
    var nt = nav.querySelector(".sbr-nav-t"); if (nt.textContent !== title) nt.textContent = title;
    nav.classList.toggle("is-scrolled", sh.scrollTop > 4);
  }
  function onSheetScroll() { var sh = document.getElementById("hvSheet"), nav = sh && sh.querySelector(":scope > .sbr-nav"); if (nav) nav.classList.toggle("is-scrolled", sh.scrollTop > 4); }
  function watchSheet(sh) {
    if (sheetObs || !sh || typeof MutationObserver === "undefined") return;
    sh.addEventListener("scroll", onSheetScroll, { passive: true });
    sheetObs = new MutationObserver(function () {
      if (!sh.classList.contains("sbr-pushed")) return;
      if (sh.classList.contains("on")) { if (cleanupT) { clearTimeout(cleanupT); cleanupT = null; } setUnder(true); ensureNav(sh); }
      else if (!cleanupT) {
        // Closed (Back, a Done inside, a save): Settings comes back while the page slides out to the right.
        setUnder(false);
        cleanupT = setTimeout(function () { cleanupT = null; if (!sh.classList.contains("on")) unpushSheet(sh); }, 560);
      }
    });
    sheetObs.observe(sh, { attributes: true, attributeFilter: ["class"], childList: true });
  }
  function unpushSheet(sh) {
    if (!sh) return;
    sh.style.setProperty("transition", "none", "important");
    sh.classList.remove("sbr-pushed"); sh.removeAttribute("data-own-motion");
    void sh.offsetWidth; sh.style.removeProperty("transition");
    sh.style.removeProperty("--sbr-push-bg"); sh.style.removeProperty("--sbr-push-ink");
    var nav = sh.querySelector(":scope > .sbr-nav"); if (nav) nav.remove();
    paneRelease(sh);
    var i = raised.indexOf(sh); if (i >= 0) { sh.style.zIndex = sh.getAttribute("data-sbr-z") || ""; sh.removeAttribute("data-sbr-z"); raised.splice(i, 1); }
    var sc = document.getElementById("hvScrim"), j = raised.indexOf(sc);
    if (sc) sc.classList.remove("sv2-pane-scrim");
    if (sc && j >= 0) { sc.style.zIndex = sc.getAttribute("data-sbr-z") || ""; sc.removeAttribute("data-sbr-z"); raised.splice(j, 1); }
  }
  function popSheet() {
    var sc = document.getElementById("hvScrim");
    if (sc) sc.click();
    else { var sh = document.getElementById("hvSheet"); if (sh) sh.classList.remove("on"); }
  }
  function raiseNew(before) {
    var set = document.getElementById("sbrSettings"); if (!set) return;
    var z = 100300;
    [].forEach.call(document.body.children, function (n) {
      if (n === set || n.id === "sbrDim" || n.id === "smdAzStrip" || n.tagName === "SCRIPT" || n.tagName === "STYLE") return;
      if (before.indexOf(n) >= 0 && !(n.id === "hvSheet" || n.id === "hvScrim")) return;
      if (!visibleFixed(n) && !(n.id === "hvSheet" && n.classList.contains("on"))) return;   // the pane sheet starts its fade at 0
      if (raised.indexOf(n) < 0) { raised.push(n); n.setAttribute("data-sbr-z", n.style.zIndex || ""); }
      n.style.zIndex = String(n.id === "hvScrim" ? z - 5 : z + raised.indexOf(n));
      if (paneOn()) { if (n.id === "hvScrim") n.classList.add("sv2-pane-scrim"); else paneHost(n, paneSub); }
    });
    var sh = document.getElementById("hvSheet");
    if (sh && sh.classList.contains("on") && sh.classList.contains("sbr-pushed")) ensureNav(sh);
    // Something other than the sheet opened (Apple Watch, Mail, Clinic...): Settings still steps back under it.
    if (raised.some(function (n) { return n.id !== "hvScrim" && n.id !== "hvSheet"; })) { setUnder(true); watchOthers(); }
  }
  function watchOthers() {
    if (pushWatch) return;
    pushWatch = setInterval(function () {
      var others = raised.filter(function (n) { return n.id !== "hvScrim" && n.id !== "hvSheet"; });
      if (!document.getElementById("sbrSettings")) { clearInterval(pushWatch); pushWatch = null; return; }
      if (others.length && !others.some(function (n) { return n.isConnected && visibleFixed(n); })) {
        others.forEach(function (n) { if (n.isConnected) { n.style.zIndex = n.getAttribute("data-sbr-z") || ""; n.removeAttribute("data-sbr-z"); } raised.splice(raised.indexOf(n), 1); });
        var sh = document.getElementById("hvSheet");
        if (!(sh && sh.classList.contains("on") && sh.classList.contains("sbr-pushed"))) setUnder(false);
        clearInterval(pushWatch); pushWatch = null;
      }
    }, 300);
  }
  function lowerRaised() {
    raised.forEach(function (n) { n.style.zIndex = n.getAttribute("data-sbr-z") || ""; n.removeAttribute("data-sbr-z"); });
    raised = [];
    if (pushWatch) { clearInterval(pushWatch); pushWatch = null; }
    if (cleanupT) { clearTimeout(cleanupT); cleanupT = null; }
    unpushSheet(document.getElementById("hvSheet"));
    var d = document.getElementById("sbrDim"); if (d) d.remove();
  }
  function pushFromSettings(a) {
    var before = [].filter.call(document.body.children, visibleFixed);
    var sh = document.getElementById("hvSheet");
    if (sh && !sh.classList.contains("on")) {
      // Marked, painted and parked off the right edge BEFORE it opens, so it slides in as a page, not up as a sheet.
      // Parked with transitions off: otherwise the jump from the sheet's resting place (below the screen) to the
      // right edge is itself animated, and the page arrives diagonally from the bottom.
      sh.style.setProperty("transition", "none", "important");
      sh.setAttribute("data-own-motion", ""); sh.classList.add("sbr-pushed"); paintVars(sh); watchSheet(sh);
      if (paneOn()) { sh.classList.add("sv2-inpane"); paneSync(); if (paneSub) sh.setAttribute("data-sv2-sub", ""); else sh.removeAttribute("data-sv2-sub"); }
      void sh.offsetWidth;
      sh.style.removeProperty("transition");
    }
    try { ACT[a] && ACT[a](); } catch (x) {}
    if (sh && sh.classList.contains("on") && sh.classList.contains("sbr-pushed")) { ensureNav(sh); setUnder(true); }
    // Some destinations open after a tick (lazy loads, a closing sheet's animation): catch them as they appear.
    raiseNew(before);
    [80, 260, 700, 1500].forEach(function (t) { setTimeout(function () { raiseNew(before); }, t); });
    // A row whose page never opened (a toast instead) leaves the sheet parked: put it back.
    setTimeout(function () { if (sh && sh.classList.contains("sbr-pushed") && !sh.classList.contains("on")) unpushSheet(sh); }, 1600);
  }

  /* Interactive back: a drag that starts at the left edge pulls the page off to the right while Settings slides back
     into place under the finger, as in iOS. Release past 40% of the width (or a quick flick) completes it; anything
     less springs the page back. swipe-back.js runs the app-wide gesture; this one takes the touch only while a pushed
     page is showing, so the two never act on the same drag. */
  var EDGE = 24;
  function pushedTop() {
    if (paneOn()) return null;   // iPad split: nothing covers the list, so there is nothing to swipe back from
    var sh = document.getElementById("hvSheet");
    if (sh && sh.classList.contains("sbr-pushed") && sh.classList.contains("on")) return { el: sh, back: popSheet };
    var ex = document.getElementById("sbrExperimental");
    if (ex && ex.classList.contains("in")) return { el: ex, back: popExperimental };
    // A Settings v2 drill-down page: the list under it moves back into place under the finger.
    if (v2stack.length > 1 && document.getElementById("sbrSettings") && !document.querySelector("#sbrSettings.sv2-split") && !document.querySelector("#sbrSettings .sv2-cf")) {
      var pg = v2stack[v2stack.length - 1], dm = pg.previousElementSibling;
      return { el: pg, under: v2stack[v2stack.length - 2], dim: dm && dm.classList.contains("sv2-dim") ? dm : null, back: v2pop };
    }
    return null;
  }
  function edgeSwipe() {
    if (window.__sbrEdge) return; window.__sbrEdge = true;
    var g = null;
    function setT(el, v) { if (v == null) { el.style.removeProperty("transform"); el.style.removeProperty("transition"); } else { el.style.setProperty("transform", v, "important"); el.style.setProperty("transition", "none", "important"); } }
    function frame(p) {
      var w = innerWidth, set = g.top.under || document.getElementById("sbrSettings"), d = g.top.under ? g.top.dim : document.getElementById("sbrDim");
      setT(g.top.el, "translateX(" + Math.round(p * w) + "px)");
      if (set) setT(set, "translateX(" + (-30 * (1 - p)).toFixed(2) + "%)");
      if (d) { d.style.setProperty("opacity", String(1 - p), "important"); d.style.setProperty("transition", "none", "important"); }
    }
    function release(done) {
      var t = g.top, set = t.under || document.getElementById("sbrSettings"), d = t.under ? t.dim : document.getElementById("sbrDim");
      [t.el, set, d].forEach(function (el) { if (el) { el.style.removeProperty("transition"); } });
      // Let the class transitions run from where the finger left them.
      requestAnimationFrame(function () {
        [t.el, set].forEach(function (el) { if (el) el.style.removeProperty("transform"); });
        if (d) d.style.removeProperty("opacity");
        if (done) t.back();
      });
    }
    // FASTUP (smd_fastup / smd_fastup_touch): the non-passive touchmove is on the window only while an edge
    // touch is tracked (a window-wide one makes iOS WebKit wait on JS before every scroll; Premium Motion.md).
    var lazyMove = false; try { lazyMove = !!(window.SMD_FASTUP && SMD_FASTUP.on("touch")); } catch (e0) {}
    var moveOn = false;
    function armMove(on) {
      if (!lazyMove || on === moveOn) return; moveOn = on;
      if (on) window.addEventListener("touchmove", onMove, { capture: true, passive: false }); else window.removeEventListener("touchmove", onMove, { capture: true, passive: false });
    }
    window.addEventListener("touchstart", function (e) {
      g = null; armMove(false);
      if (e.touches.length !== 1) return;
      var x = e.touches[0].clientX, top = pushedTop();
      if (!top || x > EDGE) return;
      try { if (localStorage.getItem("smd_swipe_back") === "0") return; } catch (x2) {}   // switched off in Preferences
      g = { top: top, x0: x, y0: e.touches[0].clientY, lx: x, lt: Date.now(), vx: 0, on: false };
      e.stopPropagation();
      armMove(true);
    }, { capture: true, passive: true });
    function onMove(e) {
      if (!g) return;
      var t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0;
      e.stopPropagation();
      if (!g.on) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) { g = null; return; }
        g.on = true;
      }
      var now = Date.now(); if (now > g.lt) { g.vx = g.vx * 0.6 + ((t.clientX - g.lx) / (now - g.lt)) * 0.4; g.lx = t.clientX; g.lt = now; }
      frame(Math.max(0, Math.min(1, dx / innerWidth)));
      if (e.cancelable) e.preventDefault();
    }
    if (!lazyMove) window.addEventListener("touchmove", onMove, { capture: true, passive: false });
    function end(e, cancelled) {
      armMove(false);
      if (!g) return;
      e.stopPropagation();
      if (g.on) {
        var t = e.changedTouches && e.changedTouches[0], dx = t ? t.clientX - g.x0 : 0;
        release(!cancelled && g.vx > -0.3 && (dx >= innerWidth * 0.4 || (g.vx > 0.35 && dx >= 24)));
      }
      g = null;
    }
    window.addEventListener("touchend", function (e) { end(e, false); }, { capture: true, passive: true });
    window.addEventListener("touchcancel", function (e) { end(e, true); }, { capture: true, passive: true });
  }

  // Experimental pushes the same way: in from the right over Settings, out to the right on Back.
  function popExperimental() {
    var ov = document.getElementById("sbrExperimental");
    if (!ov || !ov.classList.contains("in")) { closeExperimentalPage(); return; }
    ov.classList.remove("in"); setUnder(false);
    setTimeout(function () { if (ov.isConnected && !ov.classList.contains("in")) closeExperimentalPage(); }, 520);
  }

  // ---- Settings page (dedicated full-screen module) ------------------------------------------------
  // All app settings live here now (not inline toggles in the sidebar): account/verification,
  // notifications, appearance, wearable, and the advanced + experimental controls (engine, image
  // engine, voice models, offline DB, owner tools). Opened from the sidebar's single "Settings" row.
  function closeSettingsPage() {
    paneClear();
    closeExperimentalPage();
    lowerRaised();
    try { var hs = document.getElementById("hvSheet"); if (hs) hs.removeAttribute("data-own-motion"); } catch (e) {}
    var ov = document.getElementById("sbrSettings");
    if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    v2stack = [];
    window.removeEventListener("resize", v2onResize);
    paneDone();
    document.body.classList.remove("sbr-set-open");
    if (ov) {
      var target = settingsOpener;
      if (!target || !target.isConnected || target.closest('#hvSheet,#sbDrawer')) target = document.querySelector('#homeV2 [data-act="menu"]');
      if (target) target.focus({ preventScroll: true });
    }
  }

  function openSettingsPage() {
    if (v2On()) return openSettingsV2();
    injectCSS();
    closeSettingsPage();
    settingsOpener = document.activeElement;
    var ov = document.createElement("div"); ov.id = "sbrSettings"; ov.className = "sbr-set-ov"; document.body.appendChild(ov);
    ov.innerHTML =
      '<header class="sbr-set-head"><button class="sbr-set-back sbr-round-back" data-sset="close" aria-label="Back">' + CHEV_L + '</button><h2>Settings</h2></header>' +
      '<div class="sbr-set-body">' +
        '<div class="sbr-sec">Account</div>' +
        /* ONE Profile (smd_profile_hub): Profile & StewardMD ID and Account & Verification were two rows
         * into overlapping pages. The hub holds both, so Settings has one door. "0" restores the pair. */
        (hubOn()
          ? row("profile", "user", "Profile, ID &amp; verification")
          : row("profile", "steth", "Profile &amp; StewardMD ID") +
            '<button class="sbr-row" data-sbr-act="account" data-smd-verify="1">' + svg("shield") + '<span class="sbr-lbl">Account &amp; Verification</span></button>') +
        // Referral row BEFORE the Subscription section: wireSubSection's hideGroup() removes the whole group
        // after the "Subscription" header when no mandate is offered, which took this row with it.
        (window.SMD_REFERRAL && SMD_REFERRAL.enabled && SMD_REFERRAL.enabled()
          ? row("invite", "invite", "Invite colleagues")
          : "") +
        subSectionHTML() +
        '<div class="sbr-sec">Preferences</div>' +
        row("notifications", "bell", "Notifications") +
        row("appearance", "sun", "Appearance &amp; Theme") +
        // owner 2026-11-19: the left-edge swipe (back everywhere, the menu on home) can be switched off
        '<div class="sbr-card">' + toggle({ id: "swipeback", key: "smd_swipe_back", def: true, title: "Swipe from the left edge", sub: "Goes back one screen. On the home screen it opens the menu. Off: use the Back buttons." }) + "</div>" +
        // owner 2026-12-07: opt-in encrypted backup of the latest 10 MaiK conversations (maik-backup.js), off by default
        (window.SMD_MAIK_BACKUP && SMD_MAIK_BACKUP.settingsHTML ? '<div class="sbr-card">' + SMD_MAIK_BACKUP.settingsHTML() + "</div>" : "") +
        (window.SMD_DIGEST_UI && SMD_DIGEST_UI.settingsHTML && SMD_DIGEST_UI.settingsHTML() ? '<div class="sbr-card" data-digest-card>' + SMD_DIGEST_UI.settingsHTML() + "</div>" : "") +
        (window.SMD_WA_SHARE && SMD_WA_SHARE.settingsHTML && SMD_WA_SHARE.settingsHTML()
          ? '<div class="sbr-card">' + SMD_WA_SHARE.settingsHTML() + "</div>"
          : ((window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("rx") && !SMD_LAZY_BOOT.loaded("rx")) ? '<div id="sbrLazyWashareSlot"></div>' : "")) +
        watchRow() +
        otaSectionHTML() +
        '<div class="sbr-sec">Advanced</div>' +
        advBody() +
        '<div class="sbr-sec">Experimental</div>' +
        expSectionHTML() +
        adminSectionHTML() +
      "</div>";
    document.body.classList.add("sbr-set-open");
    if (window.SMD_SETTINGS_UI) SMD_SETTINGS_UI.enhance(ov);
    edgeSwipe();
    // let the Image Engine + Voice wire their controls inside the page (same seams as the old block)
    try { if (window.SMD_IMAGE_ENGINE && SMD_IMAGE_ENGINE.wireSettings) SMD_IMAGE_ENGINE.wireSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try { if (window.SMD_VOICE && SMD_VOICE.wireModelSettings) SMD_VOICE.wireModelSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try {
      if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("voice") && !SMD_LAZY_BOOT.loaded("voice")) {
        SMD_LAZY_BOOT.load("voice").then(function () {
          var slot = ov.querySelector("#sbrLazyVoiceSlot");
          if (slot && ov.isConnected !== false && window.SMD_VOICE && SMD_VOICE.modelSettingsHTML) {
            slot.outerHTML = '<div class="smd-nav-row" style="display:block"><div class="sbr-tg-t" style="margin-bottom:6px">MaiK Scribe · Voice models</div>' + SMD_VOICE.modelSettingsHTML() + "</div>";
            if (SMD_VOICE.wireModelSettings) SMD_VOICE.wireModelSettings(ov.querySelector(".sbr-set-body"));
          }
        }, function () {});
      }
    } catch (e) {}
    try { if (window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.wireSettings) SMD_MAIK_ENGINE.wireSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try { wireOtaSection(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try { wireSubSection(ov); } catch (e) {}
    try { if (window.SMD_MAIK_BACKUP && SMD_MAIK_BACKUP.wireSettings) SMD_MAIK_BACKUP.wireSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try { if (window.SMD_DIGEST_UI && SMD_DIGEST_UI.wireSettings) SMD_DIGEST_UI.wireSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try { if (window.SMD_WA_SHARE && SMD_WA_SHARE.wireSettings) SMD_WA_SHARE.wireSettings(ov.querySelector(".sbr-set-body")); } catch (e) {}
    try {
      if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("rx") && !SMD_LAZY_BOOT.loaded("rx")) {
        SMD_LAZY_BOOT.load("rx").then(function () {
          var slot = ov.querySelector("#sbrLazyWashareSlot");
          if (slot && ov.isConnected !== false && window.SMD_WA_SHARE && SMD_WA_SHARE.settingsHTML) {
            var h = SMD_WA_SHARE.settingsHTML();
            if (h) {
              slot.outerHTML = '<div class="sbr-card">' + h + "</div>";
              if (SMD_WA_SHARE.wireSettings) SMD_WA_SHARE.wireSettings(ov.querySelector(".sbr-set-body"));
            } else {
              slot.remove();
            }
          }
        }, function () {});
      }
    } catch (e) {}
    ov.addEventListener("click", function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest("[data-sset=close]")) { closeSettingsPage(); return; }
      var sw = t.closest("[data-sbr-tg]");
      if (sw) {
        var id = sw.getAttribute("data-sbr-tg"), key = sw.getAttribute("data-sbr-key"), on = !sw.classList.contains("on");
        var isXa = (id === "fundx" || id === "kardiox" || id === "thorex" || id === "sknx");
        if (on && isXa && window.SMD_XACCESS && SMD_XACCESS.isActiveCached && !SMD_XACCESS.isActiveCached(id)) {
          if (window.SMD_XACCESS.openGate) {
            SMD_XACCESS.openGate(id, function () {
              setToggle(id, key, true);
              sw.classList.add("on");
              sw.setAttribute("aria-checked", "true");
            });
            return;
          }
        }
        setToggle(id, key, on);
        sw.classList.toggle("on", on);
        sw.setAttribute("aria-checked", on);
        return;
      }
      var r = t.closest("[data-sbr-act]");
      if (r) {
        var a = r.getAttribute("data-sbr-act");
        if (a === "settings") return;
        if (a === "experimental") { openExperimentalPage(); return; }
        if (PUSH[a]) { pushFromSettings(a); return; }
        closeSettingsPage();
        setTimeout(function () { try { ACT[a] && ACT[a](); } catch (x) {} }, 60);
      }
    }, false);
  }
  /* ---- Settings v2 (owner 2026-12-16: "Fix settings page and sidebar. Keep apple design like structure for
     settings"). iOS Settings: grouped inset lists, each area a drill-down page with its own opaque nav bar,
     one row style (tile, title, value, chevron or switch), values on the right, search sticky at the top.
     Clinical-safety switches sit in their own marked group and ask before turning off. Admin is one row,
     shown only to an owner account. Styles: settings-v2.css. smd_settings_v2 = "0" restores the old page. ---- */
  function v2On() { try { return localStorage.getItem("smd_settings_v2") !== "0"; } catch (e) { return true; } }
  var CHEV_R = '<span class="sv2-chev" aria-hidden="true"><svg viewBox="0 0 8 14"><path d="M1.5 1.5 6.5 7l-5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  var V2T = { red: "#ff3b30", blue: "#007aff", grey: "#8e8e93", green: "#34c759", orange: "#ff9500", purple: "#5856d6", indigo: "#5e5ce6", teal: "#30b0c7", pink: "#ff2d55", ink: "#636366", risk: "#d70015", amber: "#ff9f0a" };
  var V2RISK = {
    safety: { t: "Turn off the organ-safety overlay?", b: "Kidney, liver and QT warnings will stop showing on drug advice until you turn it back on." },
    ghis: { t: "Turn off ward sync?", b: "Live ward labs and radiology will stop updating on this device until you turn it back on." },
    clinic: { t: "Turn off My Clinic?", b: "My Clinic will be hidden until you turn it back on." }
  };
  // Plain, sentence-case wording for the rows. The switches keep their ids, keys and what they do.
  var V2TG = {
    safety: { title: "Organ-safety overlay", sub: "Kidney, liver and QT warnings on drug advice", icon: "shield" },
    ghis: { title: "Ward sync (GHIS)", sub: "Live ward labs and radiology", icon: "refresh" },
    clinic: { title: "My Clinic", sub: "Your own clinic records, kept on this device", icon: "steth" },
    reason: { title: "Reasoning v2", sub: "Live differential while you work", icon: "interact" },
    ai: { title: "Ask MaiK", sub: "Medical AI assistant", icon: "spark" },
    swipeback: { title: "Swipe from the left edge", sub: "Goes back, or opens the menu on Home", icon: "lines" }
  };
  function advT(id) { for (var i = 0; i < ADV_TOGGLES.length; i++) if (ADV_TOGGLES[i].id === id) return ADV_TOGGLES[i]; return null; }
  function v2esc(s) { return subEsc(s); }
  // "this iPad" on an iPad, "this tablet" on other tablets, "this phone" everywhere else.
  function v2dev() {
    try {
      if (!document.documentElement.classList.contains("smd-tablet")) return "phone";
      var ios = (window.Capacitor && Capacitor.getPlatform && Capacitor.getPlatform() === "ios") || /iPad|Macintosh/.test(navigator.userAgent || "");
      return ios ? "iPad" : "tablet";
    } catch (e) { return "phone"; }
  }
  function v2tile(icon, color) { return '<span class="sv2-tile" style="--tile:' + color + '" aria-hidden="true">' + svg(icon) + "</span>"; }
  function v2row(o) {
    var a = o.go ? ' data-sv2-go="' + o.go + '"' : (o.act ? ' data-sbr-act="' + o.act + '"' : "");
    var tag = o.stat ? "div" : "button";
    return "<" + tag + (o.stat ? "" : ' type="button"') + ' class="sv2-row' + (o.stat ? " sv2-static" : "") + (o.cls ? " " + o.cls : "") + '"' + a + (o.id ? ' id="' + o.id + '"' : "") + (o.attrs || "") + ">" +
      v2tile(o.icon, o.color) +
      '<span class="sv2-text"><span class="sv2-title">' + o.title + "</span>" + (o.sub ? '<span class="sv2-sub">' + o.sub + "</span>" : "") + "</span>" +
      (o.badge ? '<span class="sv2-badge' + (o.badgeCls ? " " + o.badgeCls : "") + '">' + o.badge + "</span>" : "") +
      '<span class="sv2-val' + (o.valCls ? " " + o.valCls : "") + '"' + (o.valKey ? ' data-sv2-val="' + o.valKey + '"' : "") + ">" + (o.val || "") + "</span>" +
      (o.stat ? "" : CHEV_R) + "</" + tag + ">";
  }
  function v2toggle(t, color, extraCls) {
    var w = V2TG[t.id] || {}, on = flag(t.key, t.def), title = w.title || t.title, sub = w.sub || t.sub;
    var off = !on && V2RISK[t.id];
    return '<div class="sv2-row sv2-tgrow' + (off ? " is-off" : "") + (extraCls ? " " + extraCls : "") + '" data-sv2-key="' + t.id + '">' + v2tile(w.icon || "sliders", color) +
      '<span class="sv2-text"><span class="sv2-title">' + title + '</span><span class="sv2-sub" data-sv2-sub="' + t.id + '">' + (off ? "Off. " + sub : sub) + "</span></span>" +
      '<button type="button" class="sbr-sw' + (on ? " on" : "") + '" data-sbr-tg="' + t.id + '" data-sbr-key="' + t.key + '" role="switch" aria-checked="' + on + '" aria-label="' + title + '"><span></span></button></div>';
  }
  function v2group(head, rows, foot, cls) {
    if (!rows) return "";
    return '<section class="sv2-group' + (cls ? " " + cls : "") + '">' + (head ? '<h3 class="sv2-gh">' + head + "</h3>" : "") +
      '<div class="sv2-card">' + rows + "</div>" + (foot ? '<p class="sv2-foot">' + foot + "</p>" : "") + "</section>";
  }
  function v2detail(html) { return html ? '<section class="sv2-group"><div class="sv2-card"><div class="settings-detail">' + html + "</div></div></section>" : ""; }
  function v2nav(title, root) {
    return '<header class="sv2-head"><div class="sv2-nav">' +
      (root
        ? '<button type="button" class="sbr-round-back" data-sset="close" aria-label="Back">' + CHEV_L + "</button>"
        : '<button type="button" class="sbr-round-back" data-sv2-back="1" aria-label="Back to Settings">' + CHEV_L + "</button>") +
      '<h2 class="sv2-nav-t">' + title + "</h2></div>" +
      (root ? '<label class="sv2-search"><span class="sbr-vh">Search settings</span><input type="search" data-sv2-q placeholder="Search" autocomplete="off" enterkeyhint="search" aria-label="Search settings"></label>' : "") +
      "</header>";
  }

  /* Apple look (owner 2026-12-17, four screenshots of the iPhone's own Settings app, light and dark: "Should look ditto
     same to same in dark mode and light mode"). Large "Settings" title, coloured icon tiles, iOS switches, and on every
     page of ours a top card with a big icon, the page name and one line on what it holds. Styles: settings-v2.css
     .sv2-apple. Kill switch: localStorage smd_settings_look = "classic" brings back the plain line-icon look. */
  function v2apple() { try { return localStorage.getItem("smd_settings_look") !== "classic"; } catch (e) { return true; } }
  var V2HERO = {
    notifications: { icon: "bell", color: V2T.red, d: "Choose which alerts StewardMD sends you, and open your notification inbox." },
    general: { icon: "gear", color: V2T.grey, d: "Gestures, MaiK backup, WhatsApp sharing and your daily digest." },
    safety: { icon: "shield", color: V2T.risk, d: "The clinical safety checks on drug advice and patient data, and the clinical tools that use them." },
    maik: { icon: "spark", color: V2T.indigo, d: "Choose how MaiK answers your clinical questions." },
    image: { icon: "atlas", color: V2T.teal, d: "Choose how StewardMD makes medical images." },
    voice: { icon: "chat", color: V2T.orange, d: "Download and manage the voice models used for dictation." },
    subscription: { icon: "award", color: V2T.amber, d: "Your plan, billing and UPI AutoPay." },
    update: { icon: "refresh", color: V2T.grey, d: "Check for the newest version of StewardMD and choose automatic updates." },
    about: { icon: "info", color: V2T.grey, d: "About StewardMD, the medical disclaimer, the privacy policy and the terms of use." },
    admin: { icon: "lock", color: V2T.ink, d: "Tools that only owner accounts can see." }
  };
  function v2hero(id, title) {
    var h = V2HERO[id]; if (!h) return "";
    return '<section class="sv2-group sv2-hero"><div class="sv2-card"><span class="sv2-hero-ic" style="--tile:' + h.color + '" aria-hidden="true">' + svg(h.icon) + "</span>" +
      '<h1 class="sv2-hero-t">' + title + '</h1><p class="sv2-hero-d">' + h.d + "</p></div></section>";
  }

  // ---- What each row shows on the right ----
  function v2user() { try { return (window.SMD_AUTH && SMD_AUTH.currentUser) || null; } catch (e) { return null; } }
  function v2themeName() {
    var id = "classic";
    try { var d = JSON.parse(localStorage.getItem("smd_display_v1") || "{}"); if (d && d.theme) id = d.theme; } catch (e) {}
    var names = { classic: "Classic", blue: "Clinical Blue", ocean: "Ocean", tiranga: "Tiranga", amber: "Warm Amber", slate: "Slate", contrast: "High-Contrast" };
    return names[id] || "";
  }
  function v2safetyVal() {
    var n = 0; ["safety", "ghis", "clinic"].forEach(function (id) { var t = advT(id); if (t && !flag(t.key, t.def)) n++; });
    return n ? { t: n + " off", warn: true } : { t: "All on", warn: false };
  }
  function v2version() {
    try { if (window.SMD_OTA && SMD_OTA.versionLabel) return SMD_OTA.versionLabel(); } catch (e) {}
    return "";
  }
  function v2ago(ms) {
    var s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
    return Math.floor(s / 86400) + " d ago";
  }
  function v2setVal(ov, key, text, warn) {
    [].forEach.call(ov.querySelectorAll('[data-sv2-val="' + key + '"]'), function (el) { el.textContent = text || ""; el.classList.toggle("warn", !!warn); });
  }
  function v2fillValues(ov) {
    var sv = v2safetyVal(); v2setVal(ov, "safety", sv.t, sv.warn);
    v2setVal(ov, "appearance", v2themeName());
    try {
      if (window.SMD_pushDiagnostics) SMD_pushDiagnostics().then(function (d) {
        if (!d || !d.native) return;
        var p = d.permission, t = p === "granted" ? "On" : p === "denied" ? "Off" : (p === "prompt" || p === "prompt-with-rationale") ? "Not set up" : "";
        v2setVal(ov, "notifications", t);
        var foot = ov.querySelector("[data-sv2-notif-foot]");
        if (foot) { foot.hidden = p !== "denied"; }
      }, function () {});
    } catch (e) {}
    try {
      if (watchPlat() === "ios" && window.SMD_APPLE_WATCH && SMD_APPLE_WATCH.status) {
        SMD_APPLE_WATCH.status().then(function (st) {
          var lbl = SMD_APPLE_WATCH.connLabel ? SMD_APPLE_WATCH.connLabel(st).text : "";
          lbl = String(lbl || "").replace(/^Paired\s*—\s*app not installed$/, "App not installed");
          v2setVal(ov, "watch", lbl);
          var ls = SMD_APPLE_WATCH.lastSync ? SMD_APPLE_WATCH.lastSync() : 0, sub = ov.querySelector("[data-sv2-watch-sub]");
          if (sub) { sub.textContent = ls ? "Last sync " + v2ago(ls) : ""; sub.hidden = !ls; }
        }, function () {});
      }
    } catch (e) {}
  }

  // ---- Root list ----
  function v2profileHTML() {
    var u = v2user(), name = "", mail = "";
    try { if (u) { name = u.displayName || ""; mail = u.email || ""; } } catch (e) {}
    var init = (name || mail || "?").replace(/^\s+/, "").charAt(0).toUpperCase() || "?";
    var title = u ? (name || mail || "Your profile") : "Profile and sign in";
    var sub = u ? (name && mail ? mail : "StewardMD ID and verification") : "Sign in to keep your plan";
    return '<section class="sv2-group"><div class="sv2-card"><button type="button" class="sv2-profile" data-sbr-act="profile" aria-label="Profile, ID and verification">' +
      '<span class="sv2-avatar' + (u ? "" : " sv2-anon") + '" aria-hidden="true">' + (u ? v2esc(init) : svg("user")) + "</span>" +
      '<span class="sv2-text"><span class="sv2-pname">' + v2esc(title) + '</span><span class="sv2-pmail">' + v2esc(sub) + "</span></span>" + CHEV_R + "</button></div></section>";
  }
  function v2hasVoice() { try { return !!((window.SMD_VOICE && SMD_VOICE.modelSettingsHTML) || (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("voice"))); } catch (e) { return false; } }
  function v2rootHTML() {
    var p = watchPlat(), watch = "";
    if (p === "ios") watch = v2row({ act: "applewatch", icon: "watch", color: V2T.ink, title: "Apple Watch", valKey: "watch" }).replace('<span class="sv2-title">Apple Watch</span>', '<span class="sv2-title">Apple Watch</span><span class="sv2-sub" data-sv2-watch-sub hidden></span>');
    else if (p === "android") watch = v2row({ act: "wearos", icon: "watch", color: V2T.ink, title: "Wear OS" });
    var prefs =
      v2row({ go: "notifications", icon: "bell", color: V2T.red, title: "Notifications", valKey: "notifications" }) +
      v2row({ act: "appearance", icon: "sun", color: V2T.blue, title: "Appearance", valKey: "appearance", val: v2themeName() }) +
      v2row({ go: "general", icon: "gear", color: V2T.grey, title: "General" }) + watch;
    var sv = v2safetyVal();
    var clinical =
      v2row({ go: "safety", icon: "shield", color: V2T.risk, title: "Safety and clinical", valKey: "safety", val: sv.t, valCls: sv.warn ? "warn" : "" }) +
      v2row({ act: "experimental", icon: "flask", color: V2T.purple, title: "Experimental features" });
    var ai = "";
    try { if (window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.settingsHTML) ai += v2row({ go: "maik", icon: "spark", color: V2T.indigo, title: "MaiK answers" }); } catch (e) {}
    try { if (window.SMD_IMAGE_ENGINE && SMD_IMAGE_ENGINE.settingsHTML) ai += v2row({ go: "image", icon: "atlas", color: V2T.teal, title: "Image engine" }); } catch (e) {}
    if (v2hasVoice()) ai += v2row({ go: "voice", icon: "chat", color: V2T.orange, title: "Voice models" });
    var acct =
      (autopayFlagOn() ? v2row({ go: "subscription", icon: "award", color: V2T.amber, title: "Subscription" }) : v2row({ act: "subscription", icon: "award", color: V2T.amber, title: "Subscription" })) +
      v2row({ act: "aiusage", icon: "trend", color: V2T.teal, title: "AI usage" }) +
      (window.SMD_REFERRAL && SMD_REFERRAL.enabled && SMD_REFERRAL.enabled() ? v2row({ act: "invite", icon: "invite", color: V2T.green, title: "Invite colleagues" }) : "");
    var sys =
      ((function () { try { return window.SMD_OTA && SMD_OTA.available(); } catch (e) { return false; } })() ? v2row({ go: "update", icon: "refresh", color: V2T.grey, title: "Software update", val: v2version() }) : "") +
      v2row({ go: "about", icon: "info", color: V2T.grey, title: "About and legal" });
    var admin = isOwner() ? v2group("Admin", v2row({ go: "admin", icon: "lock", color: V2T.ink, title: "Admin tools" }), "Only owner accounts see this.") : "";
    return v2profileHTML() + v2group("", prefs) + v2group("Clinical", clinical) + v2group("AI", ai) + v2group("Account", acct) + v2group("", sys) + admin;
  }

  // ---- Drill-down pages ----
  var V2PAGES = {
    notifications: function () {
      return { title: "Notifications", html:
        v2group("", v2row({ stat: true, icon: "bell", color: V2T.red, title: "Allowed on this " + v2dev(), valKey: "notifications" }),
          "Notifications are off in your phone's settings. Turn them on there to get alerts.", "") .replace('<p class="sv2-foot">', '<p class="sv2-foot" data-sv2-notif-foot hidden>') +
        v2group("", v2row({ act: "notifprefs", icon: "sliders", color: V2T.grey, title: "Choose what you get" }) +
          v2row({ act: "notifications", icon: "mail", color: V2T.blue, title: "Notification inbox" })) };
    },
    general: function () {
      var rows = v2toggle({ id: "swipeback", key: "smd_swipe_back", def: true, title: "Swipe from the left edge", sub: "" }, V2T.grey);
      try { if (window.SMD_MAIK_BACKUP && SMD_MAIK_BACKUP.settingsHTML) rows += SMD_MAIK_BACKUP.settingsHTML(); } catch (e) {}
      try {
        if (window.SMD_WA_SHARE && SMD_WA_SHARE.settingsHTML && SMD_WA_SHARE.settingsHTML()) rows += SMD_WA_SHARE.settingsHTML();
        else if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("rx") && !SMD_LAZY_BOOT.loaded("rx")) rows += '<div id="sbrLazyWashareSlot"></div>';
      } catch (e) {}
      var dg = "";
      try { if (window.SMD_DIGEST_UI && SMD_DIGEST_UI.settingsHTML) { var h = SMD_DIGEST_UI.settingsHTML(); if (h) dg = '<section class="sv2-group"><h3 class="sv2-gh">Daily digest</h3><div class="sv2-card" data-digest-card>' + h + "</div></section>"; } } catch (e) {}
      return { title: "General", html: v2group("", rows) + dg, wire: function (pg) {
        try { if (window.SMD_MAIK_BACKUP && SMD_MAIK_BACKUP.wireSettings) SMD_MAIK_BACKUP.wireSettings(pg); } catch (e) {}
        try { if (window.SMD_DIGEST_UI && SMD_DIGEST_UI.wireSettings) SMD_DIGEST_UI.wireSettings(pg); } catch (e) {}
        try { if (window.SMD_WA_SHARE && SMD_WA_SHARE.wireSettings) SMD_WA_SHARE.wireSettings(pg); } catch (e) {}
        try {
          if (pg.querySelector("#sbrLazyWashareSlot")) SMD_LAZY_BOOT.load("rx").then(function () {
            var slot = pg.querySelector("#sbrLazyWashareSlot"); if (!slot) return;
            var h = window.SMD_WA_SHARE && SMD_WA_SHARE.settingsHTML ? SMD_WA_SHARE.settingsHTML() : "";
            if (h) { slot.outerHTML = h; if (SMD_WA_SHARE.wireSettings) SMD_WA_SHARE.wireSettings(pg); } else slot.remove();
          }, function () {});
        } catch (e) {}
      } };
    },
    safety: function () {
      var risk = ["safety", "ghis", "clinic"].map(function (id) { return v2toggle(advT(id), V2T.risk); }).join("");
      var tools = v2toggle(advT("reason"), V2T.purple) + v2toggle(advT("ai"), V2T.indigo) + v2toggle(advT("cloudai"), V2T.indigo);
      try { if (window.SMD_OFFLINEDB && SMD_OFFLINEDB.open) tools += v2row({ act: "offlinedb", icon: "pills", color: V2T.blue, title: "Offline drug database", badge: "Pro" }); } catch (e) {}
      return { title: "Safety and clinical", html:
        v2group("Clinical safety", risk, "These change the warnings and patient data you see. Turning one off asks you first.", "sv2-risk") +
        v2group("Clinical tools", tools) };
    },
    maik: function () {
      return { title: "MaiK answers", html: v2detail(window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.settingsHTML ? SMD_MAIK_ENGINE.settingsHTML() : ""),
        wire: function (pg) { try { if (SMD_MAIK_ENGINE.wireSettings) SMD_MAIK_ENGINE.wireSettings(pg); } catch (e) {} } };
    },
    image: function () {
      return { title: "Image engine", html: v2detail(window.SMD_IMAGE_ENGINE && SMD_IMAGE_ENGINE.settingsHTML ? SMD_IMAGE_ENGINE.settingsHTML() : ""),
        wire: function (pg) { try { if (SMD_IMAGE_ENGINE.wireSettings) SMD_IMAGE_ENGINE.wireSettings(pg); } catch (e) {} } };
    },
    voice: function () {
      var ready = !!(window.SMD_VOICE && SMD_VOICE.modelSettingsHTML);
      return { title: "Voice models", html: ready ? v2detail(SMD_VOICE.modelSettingsHTML()) : '<div id="sbrLazyVoiceSlot"><p class="sv2-empty">Loading voice models…</p></div>',
        wire: function (pg) {
          if (ready) { try { if (SMD_VOICE.wireModelSettings) SMD_VOICE.wireModelSettings(pg); } catch (e) {} return; }
          try {
            SMD_LAZY_BOOT.load("voice").then(function () {
              var slot = pg.querySelector("#sbrLazyVoiceSlot");
              if (slot && window.SMD_VOICE && SMD_VOICE.modelSettingsHTML) { slot.outerHTML = v2detail(SMD_VOICE.modelSettingsHTML()); if (SMD_VOICE.wireModelSettings) SMD_VOICE.wireModelSettings(pg); }
            }, function () { var slot = pg.querySelector("#sbrLazyVoiceSlot"); if (slot) slot.innerHTML = '<p class="sv2-empty">Voice models could not load. Check your connection and try again.</p>'; });
          } catch (e) {}
        } };
    },
    subscription: function () {
      var card = subSectionHTML().replace(/^<div class="sbr-sec"[^>]*>[^<]*<\/div>/, "");
      return { title: "Subscription", html:
        v2group("", v2row({ act: "subscription", icon: "award", color: V2T.amber, title: "Plans and billing" })) +
        (card ? '<section class="sv2-group settings-group"><h3 class="sv2-gh">UPI AutoPay</h3><div class="sv2-card">' + card + "</div></section>" : ""),
        wire: function () { try { wireSubSection(document.getElementById("sbrSettings")); } catch (e) {} } };
    },
    update: function () {
      var on = false; try { on = !!SMD_OTA.isAuto(); } catch (e) {}
      var ver = "", cur = null;
      try { cur = SMD_OTA.currentVersion(); } catch (e) {}
      try { ver = SMD_OTA.versionLabel ? SMD_OTA.versionLabel() : ""; } catch (e) {}
      var verTxt = ver ? (ver + (cur ? " (bundle " + cur + ")" : " (built-in)")) : (cur ? String(cur) : "current");
      return { title: "Software update", html:
        v2group("", v2row({ stat: true, icon: "info", color: V2T.grey, title: "Version", val: v2esc(verTxt) }) +
          '<div class="sv2-row sv2-tgrow">' + v2tile("download", V2T.blue) + '<span class="sv2-text"><span class="sv2-title">Automatic updates</span><span class="sv2-sub">Download new versions in the background</span></span>' +
          '<button type="button" class="sbr-sw' + (on ? " on" : "") + '" data-ota-auto="1" role="switch" aria-checked="' + on + '" aria-label="Automatic updates"><span></span></button></div>') +
        '<section class="sv2-group"><div class="sv2-card">' +
          '<button type="button" class="sv2-row" id="otaCheck">' + v2tile("refresh", V2T.green) + '<span class="sv2-text"><span class="sv2-title">Check for updates</span></span>' + CHEV_R + "</button>" +
          '<button type="button" class="sv2-row" id="otaInstall" style="display:none">' + v2tile("download", V2T.blue) + '<span class="sv2-text"><span class="sv2-title">Download and install</span></span>' + CHEV_R + "</button>" +
        '</div><p class="sv2-foot" id="otaStatus">You are on version ' + v2esc(verTxt) + ".</p></section>" +
        '<div id="otaProg" hidden></div>',
        wire: function (pg) { try { wireOtaSection(pg); } catch (e) {} } };
    },
    about: function () {
      return { title: "About and legal", html: v2group("",
        v2row({ act: "ack", icon: "award", color: V2T.grey, title: "About and acknowledgements" }) +
        v2row({ act: "disclaimer", icon: "shield", color: V2T.grey, title: "Medical disclaimer" }) +
        v2row({ act: "privacy", icon: "lock", color: V2T.grey, title: "Privacy policy" }) +
        v2row({ act: "terms", icon: "book", color: V2T.grey, title: "Terms of use" })) };
    },
    admin: function () {
      if (!isOwner()) return null;
      var rows = "";
      try { if (window.SMD_moreAct) rows += v2row({ act: "aictl", icon: "lines", color: V2T.ink, title: "AI Control Center" }); } catch (e) {}
      rows += v2row({ act: "hospadmin", icon: "shield", color: V2T.orange, title: "Hospital requests" });
      rows += v2row({ go: "legalSignoff", icon: "book", color: V2T.teal, title: "Legal sign-off sheet", val: "Confirmed (store-only)" });
      try { if (window.SMD_MAIL && SMD_MAIL.enabled && SMD_MAIL.enabled()) rows += v2row({ act: "mail", icon: "mail", color: V2T.blue, title: "Mail" }); } catch (e) {}
      return { title: "Admin tools", html: v2group("", rows, "Only owner accounts see this page. The server checks every admin action again.") };
    },
    legalSignoff: function () {
      if (!isOwner()) return null;
      var items = [
        ["L1 Entity & Address", "Confirmed: MAIKNOWLEDGE LLP (LLPIN ADA-6560), Visakhapatnam, AP, India", "Verified"],
        ["L2 Grievance Officer / DPO", "Confirmed: Dr. Manoj Kumar Kurmana (privacy@stewardmd.in)", "Verified"],
        ["L3 Sub-processors & Transfers", "Confirmed: Google Cloud (Mumbai/US/EU), Runware, Groq, Cloudflare; PubMed, Europe PMC, Crossref, ClinicalTrials.gov, OpenAlex", "Verified"],
        ["L4 Ward Sync Scope", "Confirmed: GIMSR / GITAM institutional conduit (Privacy s10, Terms s12)", "Verified"],
        ["L5 Paid Plans & Store-Only Terms", "Confirmed: Apple App Store & Google Play IAP only (Razorpay dropped; store-only Terms s15/s29, Privacy s13)", "Verified"],
        ["L6 Arbitral Seat & Law", "Confirmed: Laws of India; sole arbitrator (Arbitration & Conciliation Act 1996); seat Visakhapatnam; CPA 2019 carve-out (s24-25)", "Verified"],
        ["L7 Statutory & Drafting Comments", "Confirmed: Internal Drafting note HTML comments removed from privacy.html, terms.html, and disclaimer.html", "Verified"]
      ];
      var html = v2group("Status", '<div class="sv2-note" style="padding:12px 14px;color:var(--v2-ink)"><strong>Confirmed by owner (store-only)</strong> (containsDraftingNotes=false). Apple App Store &amp; Google Play IAP only; internal drafting comments removed.</div>') +
        v2group("Counsel Sign-Off Items (L1-L7)", items.map(function (it) {
          return '<div class="sv2-row" style="cursor:default;align-items:flex-start"><span class="sv2-text"><span class="sv2-title">' + v2esc(it[0]) + '</span><span class="sv2-sub" style="display:block;margin-top:2px">' + v2esc(it[1]) + '</span><span class="sv2-sub" style="display:block;margin-top:2px;color:var(--v2-acc)">Status: ' + v2esc(it[2]) + '</span></span></div>';
        }).join(""));
      return { title: "Legal sign-off sheet", html: html };
    }
  };

  // ---- Search: a static index so it finds settings on pages that are not built yet ----
  function v2index() {
    var L = [
      { t: "Profile, ID and verification", k: "account name email sign out stewardmd id hospital", act: "profile", in: "Settings" },
      { t: "Notifications", k: "alerts push inbox", go: "notifications", in: "Settings" },
      { t: "Appearance", k: "theme dark mode font size display colour color text", act: "appearance", in: "Settings" },
      { t: "Swipe from the left edge", k: "gesture back menu", go: "general", in: "General" },
      { t: "Safety and clinical", k: "clinical", go: "safety", in: "Settings" },
      { t: "Experimental features", k: "beta research access code", act: "experimental", in: "Settings" },
      { t: "Subscription", k: "plan pro billing upi autopay", act: autopayFlagOn() ? null : "subscription", go: autopayFlagOn() ? "subscription" : null, in: "Account" },
      { t: "AI usage", k: "tokens credits limit", act: "aiusage", in: "Account" },
      { t: "About and legal", k: "acknowledgements disclaimer privacy terms", go: "about", in: "Settings" }
    ];
    if (window.SMD_MAIK_BACKUP && SMD_MAIK_BACKUP.settingsHTML) L.push({ t: "Back up MaiK history", k: "backup conversations", go: "general", in: "General" });
    if (window.SMD_DIGEST_UI && SMD_DIGEST_UI.settingsHTML) L.push({ t: "Twice-daily digest", k: "morning rounds night duty reminder", go: "general", in: "General" });
    if (window.SMD_WA_SHARE || (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("rx"))) L.push({ t: "WhatsApp footer signature", k: "share", go: "general", in: "General" });
    var wp = watchPlat();
    if (wp === "ios") L.push({ t: "Apple Watch", k: "watch wearable", act: "applewatch", in: "Settings" });
    if (wp === "android") L.push({ t: "Wear OS", k: "watch wearable", act: "wearos", in: "Settings" });
    ADV_TOGGLES.forEach(function (t) { var w = V2TG[t.id] || {}; L.push({ t: w.title || t.title, k: (t.sub || "") + " " + t.title, go: "safety", in: "Safety and clinical" }); });
    if (window.SMD_OFFLINEDB && SMD_OFFLINEDB.open) L.push({ t: "Offline drug database", k: "drugs pro", go: "safety", in: "Safety and clinical" });
    EXP_TOGGLES.forEach(function (t) { L.push({ t: t.title, k: t.sub, act: "experimental", in: "Experimental features" }); });
    if (window.SMD_MAIK_ENGINE && SMD_MAIK_ENGINE.settingsHTML) L.push({ t: "MaiK answers", k: "maik cloud edge on-device knowledge base model", go: "maik", in: "AI" });
    if (window.SMD_IMAGE_ENGINE && SMD_IMAGE_ENGINE.settingsHTML) L.push({ t: "Image engine", k: "images pictures model", go: "image", in: "AI" });
    if (v2hasVoice()) L.push({ t: "Voice models", k: "dictation scribe whisper speech read aloud", go: "voice", in: "AI" });
    if (window.SMD_REFERRAL && SMD_REFERRAL.enabled && SMD_REFERRAL.enabled()) L.push({ t: "Invite colleagues", k: "referral", act: "invite", in: "Account" });
    try { if (window.SMD_OTA && SMD_OTA.available()) L.push({ t: "Software update", k: "ota version check automatic updates", go: "update", in: "Settings" }); } catch (e) {}
    if (isOwner()) {
      L.push({ t: "Admin tools", k: "ai control center hospital requests mail owner", go: "admin", in: "Admin" });
      L.push({ t: "Legal sign-off sheet", k: "privacy terms drafting note counsel entity grievance officer", go: "legalSignoff", in: "Admin" });
    }
    return L;
  }
  function v2search(ov, q) {
    var res = ov.querySelector(".sv2-results"); if (!res) return;
    q = String(q || "").trim().toLowerCase();
    if (!q) { ov.removeAttribute("data-searching"); res.hidden = true; res.innerHTML = ""; return; }
    ov.setAttribute("data-searching", "");
    var words = q.split(/\s+/), hits = v2index().filter(function (e) {
      var hay = (e.t + " " + (e.k || "") + " " + e.in).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
    res.hidden = false;
    res.innerHTML = hits.length
      ? v2group("Results", hits.slice(0, 30).map(function (e, i) {
          return '<button type="button" class="sv2-row" data-sv2-hit="' + i + '"><span class="sv2-text"><span class="sv2-title">' + v2esc(e.t) + '</span><span class="sv2-sub">' + v2esc(e.in) + "</span></span>" + CHEV_R + "</button>";
        }).join(""))
      : '<p class="sv2-empty" role="status">No settings match “' + v2esc(q) + "”.</p>";
    res.__hits = hits;
  }

  // ---- Page stack ----
  var v2stack = [];
  function v2top() { return v2stack[v2stack.length - 1] || null; }
  function v2onScroll(pg) {
    var h = pg.querySelector(":scope > .sv2-head");
    var lim = pg.classList.contains("sv2-root") ? 40 : 110;
    pg.addEventListener("scroll", function () { if (h) { h.classList.toggle("is-scrolled", pg.scrollTop > 2); h.classList.toggle("sv2-tshow", pg.scrollTop > lim); } }, { passive: true });
  }
  // Apple look: the search sits under the large title; once it would scroll under the bar it floats at the bottom of
  // the screen instead (.sv2-sfloat), with its old space kept so the list does not jump. It stays down while it has
  // focus, so typing never moves it, and comes back up when the list is at the top again.
  function v2searchFloat(pg) {
    var s = pg.querySelector(".sv2-body>.sv2-search"); if (!s) return;
    var inp = s.querySelector("input"), head = pg.querySelector(":scope > .sv2-head"), lim = 0;
    function upd() {
      var on = pg.classList.contains("sv2-sfloat");
      if (!on) lim = s.offsetTop - (head ? head.offsetHeight : 56);
      var want = pg.scrollTop > Math.max(8, lim) || (on && document.activeElement === inp && pg.scrollTop > 0);
      if (want === on) return;
      if (want) pg.style.setProperty("--sv2-sh", s.offsetHeight + "px");
      pg.classList.toggle("sv2-sfloat", want);
    }
    pg.addEventListener("scroll", upd, { passive: true });
    if (inp) inp.addEventListener("blur", function () { setTimeout(upd, 0); });
  }
  /* iPad (owner 2026-12-16: "settings should be optimised for ipad"): the iPadOS Settings split view. On a tablet at
     740 px and wider the list stays on the left and the chosen page fills the pane on the right; tapping another row
     swaps the pane instead of stacking pages. Narrow Split View and phones keep the drill-down. Kill switch:
     localStorage smd_settings_split = "0". */
  var SV2_SPLIT_MIN = 740;   // an iPad mini upright is 744: below this, turning it dropped the page that was open beside the list
  function v2splitOn() {
    try { return document.documentElement.classList.contains("smd-tablet") && window.innerWidth >= SV2_SPLIT_MIN && localStorage.getItem("smd_settings_split") !== "0"; } catch (e) { return false; }
  }
  function v2isSplit(ov) { return !!(ov && ov.classList.contains("sv2-split")); }
  function v2markSel(ov) {
    if (!ov) return;
    var cur = !v2isSplit(ov) ? "" : (ov.__paneSel || (v2stack.length > 1 ? v2stack[v2stack.length - 1].getAttribute("data-sv2-page") : ""));
    [].forEach.call(ov.querySelectorAll(".sv2-root [data-sv2-go],.sv2-root [data-sbr-act]"), function (b) {
      var on = !!cur && (b.getAttribute("data-sv2-go") || b.getAttribute("data-sbr-act")) === cur;
      b.classList.toggle("sv2-sel", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }
  function v2applySplit(ov) {
    if (!ov) return;
    var on = v2splitOn(), was = v2isSplit(ov), root = v2stack[0];
    ov.classList.toggle("sv2-split", on);
    if (on && root) { root.classList.remove("sv2-under"); root.removeAttribute("aria-hidden"); }
    if (on && v2stack.length < 2) v2push(ov, "general", null, true);
    else if (!on && was && root && v2stack.length > 1) { root.classList.add("sv2-under"); root.setAttribute("aria-hidden", "true"); }
    if (!on && was) paneClear();
    if (on) paneSync();
    v2markSel(ov);
  }
  function v2onResize() { v2applySplit(document.getElementById("sbrSettings")); }

  /* iPad, owner 2026-12-17 (screenshot with an arrow from every Settings row into the right pane): "all should open
     by side" / "all should open here itself". In the split view every row opens beside the list, including the rows
     whose page belongs to another module (Profile, Appearance, Apple Watch, Experimental, AI usage, Invite, About
     and legal...). Those pages are app-wide sheets and screens, so they are not rebuilt here: the one that opens is
     placed over the right pane (.sv2-inpane, left edge at --sv2-pane-x) and the list never steps back or dims.
     A page opened from inside a pane page (Notifications > Choose what you get) keeps a Back button that returns to
     it; a page opened from the list has none, as on iPadOS, and tapping another row replaces it. Phones and narrow
     windows keep the slide-in pages. Kill switch: localStorage smd_settings_pane = "0". */
  var paneHosted = [], paneSub = false, paneWatch = null;
  function paneOn() {
    var ov = document.getElementById("sbrSettings");
    try { return !!ov && v2isSplit(ov) && localStorage.getItem("smd_settings_pane") !== "0"; } catch (e) { return false; }
  }
  function paneSync() {
    var ov = document.getElementById("sbrSettings"), root = ov && ov.querySelector(".sv2-root"), de = document.documentElement;
    if (!root) return;
    try {
      /* The Display setting zooms the page (documentElement.style.zoom), and engines disagree on whether
         getBoundingClientRect reports zoomed px. So take the list's right edge in its own CSS px (its rect against its
         offsetWidth), turn it into screen px with the zoom chain above it, then into each hosted layer's own CSS px with
         that layer's zoom chain: the Display sheet carries the inverse zoom, Profile and Experimental do not. */
      var r = root.getBoundingClientRect(), k = root.offsetWidth && r.width ? root.offsetWidth / r.width : 1;
      paneVis = r.right * k * zoomChain(root);
      paneVar(de, paneX(document.body));
      paneHosted.forEach(function (h) { paneVar(h, paneX(h)); });
      var sh = document.getElementById("hvSheet");
      if (sh && sh.classList.contains("sv2-inpane")) paneVar(sh, paneX(sh));
      var cs = getComputedStyle(root);
      de.style.setProperty("--sv2-pane-bg", cs.backgroundColor || "");
      de.style.setProperty("--sv2-pane-ink", cs.color || "");
    } catch (e) {}
  }
  var paneVis = 0;
  function zoomChain(el) {
    var z = 1;
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      var v = 1; try { v = parseFloat(getComputedStyle(e).zoom); } catch (x) {}
      if (v > 0.2 && v < 5) z *= v;
    }
    return z;
  }
  function paneVar(el, v) { if (el.style.getPropertyValue("--sv2-pane-x") !== v) el.style.setProperty("--sv2-pane-x", v); }
  function paneX(el) { return Math.round(paneVis / (zoomChain(el) || 1) * 100) / 100 + "px"; }
  function paneShown(n) {
    if (!n || !n.isConnected) return false;
    if (n.id === "hvSheet") return n.classList.contains("on");
    return visibleFixed(n);
  }
  function paneHost(n, sub) {
    if (!n || n.id === "hvScrim") return;
    if (paneHosted.indexOf(n) < 0) paneHosted.push(n);
    n.classList.add("sv2-inpane");
    paneSync();
    if (sub) n.setAttribute("data-sv2-sub", ""); else if (paneHosted.length === 1) n.removeAttribute("data-sv2-sub");
    if (sub) paneBack(n);
    document.documentElement.classList.add("sv2-hosting");
    if (!paneWatch) paneWatch = setInterval(function () {
      if (!document.getElementById("sbrSettings")) { paneDone(); return; }
      paneSync();   // a layer that sets its own zoom after it opens (the Display sheet) still lands at the list's edge
      paneHosted.slice().forEach(function (h) { if (!paneShown(h) && !(h.id === "hvSheet" && h.classList.contains("sbr-pushed"))) paneRelease(h); });
    }, 300);
  }
  function paneRelease(n, onlyIfEmpty) {
    if (!n && !onlyIfEmpty) return;
    if (n) {
      n.classList.remove("sv2-inpane"); n.removeAttribute("data-sv2-sub"); n.style.removeProperty("--sv2-pane-x");
      var pb = n.querySelector(".sv2-pane-back"); if (pb && pb.parentNode) pb.parentNode.removeChild(pb);
      var i = paneHosted.indexOf(n); if (i >= 0) paneHosted.splice(i, 1);
    }
    if (!paneHosted.length) {
      document.documentElement.classList.remove("sv2-hosting");
      if (paneWatch) { clearInterval(paneWatch); paneWatch = null; }
      var ov = document.getElementById("sbrSettings");
      if (ov && ov.__paneSel) { ov.__paneSel = ""; v2markSel(ov); }
    }
  }
  /* A page opened from inside a pane page (About > Privacy policy) gets a Back chevron in its own header, as in
     Apple's Settings, when it has none of its own (the shared sheet and Experimental bring theirs). */
  function paneBack(n) {
    if (n.id === "hvSheet" || n.id === "sbrExperimental" || !n.firstElementChild || n.querySelector(".sbr-push-back")) return;
    var host = n.querySelector(".smd-modal-header") || n.querySelector(".smd-modal-inner") || n;
    var b = document.createElement("button");
    b.type = "button"; b.className = "sbr-round-back sbr-push-back sv2-pane-back"; b.setAttribute("aria-label", "Back"); b.innerHTML = CHEV_L;
    b.addEventListener("click", function (e) { e.stopPropagation(); paneCloseEl(n); });
    host.insertBefore(b, host.firstChild);
  }
  function paneCloseEl(n) {
    try {
      // The shared sheet fades out in place; unpushSheet takes the pane class off once it has gone.
      if (n.id === "hvSheet") { var j = paneHosted.indexOf(n); if (j >= 0) paneHosted.splice(j, 1); if (n.classList.contains("on")) popSheet(); if (!paneHosted.length) paneRelease(null, true); return; }
      else if (n.id === "sbrExperimental") closeExperimentalPage();
      else if (n.id === "pfSetupRoot" && window.SMD_PROFILE_SETUP && SMD_PROFILE_SETUP.close) SMD_PROFILE_SETUP.close();
      else if ((n.classList.contains("smd-modal") || n.classList.contains("smd-modal-backdrop")) && typeof window.closeModal === "function") {
        // About > Privacy and the other info pages share one backdrop: closing one closes both, so both leave the pane.
        window.closeModal();
        paneHosted.slice().forEach(function (h) { if (h !== n && (h.classList.contains("smd-modal") || h.classList.contains("smd-modal-backdrop"))) paneRelease(h); });
      }
      else {
        var b = n.querySelector('.smd-modal-close,.smdaw-x,[data-sexp="close"],[aria-label="Close"],[aria-label^="Close "],[aria-label="Back"]:not(.sv2-pane-back),[aria-label^="Back "]');
        if (b) b.click();
        if (paneShown(n) && !n.classList.contains("smd-modal") && n.parentNode) n.parentNode.removeChild(n);
      }
    } catch (e) {}
    paneRelease(n);
  }
  // Another row was chosen, Settings closed or the window got narrow: what the pane shows goes, newest first.
  function paneClear() { paneHosted.slice().reverse().forEach(paneCloseEl); }
  function paneDone() {
    paneHosted = []; paneSub = false;
    if (paneWatch) { clearInterval(paneWatch); paneWatch = null; }
    var de = document.documentElement; de.classList.remove("sv2-hosting");
    de.style.removeProperty("--sv2-pane-x"); de.style.removeProperty("--sv2-pane-bg"); de.style.removeProperty("--sv2-pane-ink");
    var sc = document.getElementById("hvScrim"); if (sc) sc.classList.remove("sv2-pane-scrim");
  }
  // Apple look: rows that other modules draw (MaiK backup, WhatsApp, digest) come without a tile, so their text
  // would sit left of every other row. Give each one a tile, and keep it there when the module redraws the row.
  var V2XTILE = [[/maik/i, "spark", V2T.indigo], [/whatsapp/i, "chat", V2T.green], [/digest/i, "bell", V2T.red]];
  function v2tileFill(pg) {
    var rows = pg.querySelectorAll(".sv2-card>.sbr-tg");
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i]; if (r.querySelector(":scope>.sv2-tile")) continue;
      var t = r.textContent || "", ic = "sliders", c = V2T.grey;
      for (var j = 0; j < V2XTILE.length; j++) if (V2XTILE[j][0].test(t)) { ic = V2XTILE[j][1]; c = V2XTILE[j][2]; break; }
      var span = document.createElement("span"); span.className = "sv2-tile"; span.style.setProperty("--tile", c);
      span.setAttribute("aria-hidden", "true"); span.innerHTML = svg(ic); r.insertBefore(span, r.firstChild);
    }
  }
  function v2tileWatch(pg) {
    v2tileFill(pg);
    try { new MutationObserver(function () { v2tileFill(pg); }).observe(pg, { childList: true, subtree: true }); } catch (e) {}
  }
  function v2push(ov, id, opener, quiet) {
    var def = V2PAGES[id] && V2PAGES[id](); if (!def) return null;
    var split = v2isSplit(ov);
    if (split) { paneClear(); ov.__paneSel = ""; }
    // Split view: the right pane holds one page, so the new one replaces whatever is there.
    if (split) while (v2stack.length > 1) {
      var old = v2stack.pop(), od = old.previousElementSibling;
      if (od && od.classList.contains("sv2-dim") && od.parentNode) od.parentNode.removeChild(od);
      if (old.parentNode) old.parentNode.removeChild(old);
    }
    var prev = v2top();
    var dim = document.createElement("div"); dim.className = "sv2-dim"; dim.setAttribute("aria-hidden", "true");
    var pg = document.createElement("div"); pg.className = "sv2-page sv2-enter"; pg.setAttribute("data-sv2-page", id);
    pg.setAttribute("role", "region"); pg.setAttribute("aria-label", def.title);
    pg.innerHTML = v2nav(def.title, false) + '<div class="sv2-body">' + (ov.classList.contains("sv2-apple") ? v2hero(id, def.title) : "") + def.html + "</div>";
    pg.__opener = opener || null;
    var cf = ov.querySelector(".sv2-cf");
    ov.insertBefore(dim, cf || null); ov.insertBefore(pg, cf || null);
    v2stack.push(pg); v2onScroll(pg);
    try { if (def.wire) def.wire(pg); } catch (e) {}
    if (ov.classList.contains("sv2-apple")) v2tileWatch(pg);
    void pg.offsetWidth;
    pg.classList.remove("sv2-enter"); dim.classList.add("on");
    if (split) { v2markSel(ov); return pg; }   // the list stays in view and keeps focus on the row, as on iPadOS
    if (prev) { prev.classList.add("sv2-under"); prev.setAttribute("aria-hidden", "true"); }
    var b = pg.querySelector("[data-sv2-back]"); if (b && !quiet) try { b.focus({ preventScroll: true }); } catch (e) {}
    return pg;
  }
  function v2pop() {
    if (v2stack.length < 2) return;
    var pg = v2stack.pop(), prev = v2top(), dim = pg.previousElementSibling;
    pg.classList.add("sv2-enter");
    if (dim && dim.classList.contains("sv2-dim")) dim.classList.remove("on"); else dim = null;
    prev.classList.remove("sv2-under"); prev.removeAttribute("aria-hidden");
    var ov = document.getElementById("sbrSettings"); if (ov) v2fillValues(ov);
    setTimeout(function () { if (pg.parentNode) pg.parentNode.removeChild(pg); if (dim && dim.parentNode) dim.parentNode.removeChild(dim); }, 480);
    var o = pg.__opener; if (o && o.isConnected) try { o.focus({ preventScroll: true }); } catch (e) {}
  }
  function v2flash(pg, title) {
    if (!pg) return;
    var rows = pg.querySelectorAll(".sv2-row,.sbr-tg");
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].textContent || "").toLowerCase().indexOf(title.toLowerCase()) >= 0) {
        var r = rows[i]; try { r.scrollIntoView({ block: "center" }); } catch (e) {}
        r.classList.remove("sv2-flash"); void r.offsetWidth; r.classList.add("sv2-flash");
        return;
      }
    }
  }

  // ---- Confirm before a clinical-safety switch goes off ----
  function v2confirm(ov, id, onYes) {
    var m = V2RISK[id]; if (!m) { onYes(); return; }
    var old = ov.querySelector(".sv2-cf"); if (old) old.remove();
    var back = document.activeElement;
    var cf = document.createElement("div"); cf.className = "sv2-cf"; cf.setAttribute("role", "alertdialog"); cf.setAttribute("aria-modal", "true");
    cf.setAttribute("aria-labelledby", "sv2cfT"); cf.setAttribute("aria-describedby", "sv2cfB");
    cf.innerHTML = '<div class="sv2-cf-scrim"></div><div class="sv2-cf-box"><div class="sv2-cf-msg"><h4 id="sv2cfT">' + m.t + '</h4><p id="sv2cfB">' + m.b + "</p></div>" +
      '<button type="button" class="sv2-cf-off">Turn off</button></div><button type="button" class="sv2-cf-cancel">Cancel</button>';
    ov.appendChild(cf);
    function done(yes) { cf.remove(); if (yes) onYes(); if (back && back.isConnected) try { back.focus({ preventScroll: true }); } catch (e) {} }
    cf.querySelector(".sv2-cf-off").addEventListener("click", function (e) { e.stopPropagation(); done(true); });
    cf.querySelector(".sv2-cf-cancel").addEventListener("click", function (e) { e.stopPropagation(); done(false); });
    cf.querySelector(".sv2-cf-scrim").addEventListener("click", function (e) { e.stopPropagation(); done(false); });
    try { cf.querySelector(".sv2-cf-cancel").focus({ preventScroll: true }); } catch (e) {}
  }
  function v2applyToggle(ov, sw, id, key, on) {
    setToggle(id, key, on);
    sw.classList.toggle("on", on); sw.setAttribute("aria-checked", on);
    if (V2RISK[id]) {
      var row = sw.closest(".sv2-row"), sub = row && row.querySelector("[data-sv2-sub]"), w = V2TG[id] || {};
      if (row) row.classList.toggle("is-off", !on);
      if (sub && w.sub) sub.textContent = on ? w.sub : "Off. " + w.sub;
    }
    v2fillValues(ov);
  }

  // Sidebar → Settings: the drawer goes at once (no fade while Settings comes in), so nothing shows through.
  function closeSBNow() {
    var els = [document.getElementById("sbDrawer"), document.getElementById("sbBackdrop")].filter(Boolean);
    els.forEach(function (el) { el.style.setProperty("transition", "none", "important"); });
    closeSB();
    els.forEach(function (el) { void el.offsetWidth; });
    setTimeout(function () { els.forEach(function (el) { el.style.removeProperty("transition"); }); }, 50);
  }

  function openSettingsV2() {
    injectCSS();
    closeSettingsPage();
    settingsOpener = document.activeElement;
    v2stack = [];
    var ov = document.createElement("div"); ov.id = "sbrSettings"; ov.className = "sbr-set-ov sv2";
    // Owner 2026-12-17: "classic premium and non vibe coded". Calm type, one-colour line icons, hairlines (settings-v2.css).
    var apple = v2apple();
    if (apple) ov.classList.add("sv2-apple");
    else try { if (localStorage.getItem("smd_settings_classic") !== "0") ov.classList.add("sv2-classic"); } catch (e) { ov.classList.add("sv2-classic"); }
    if (apple) document.documentElement.setAttribute("data-sv2-look", "apple"); else document.documentElement.removeAttribute("data-sv2-look");
    // Owner 2026-12-17: "Remove teal use better color", then "iOS blue for Settings". iOS blue is the default;
    // smd_settings_tint = graphite | navy picks another, "teal" brings back the old colour.
    try { var tn = localStorage.getItem("smd_settings_tint") || "blue"; if (/^(graphite|blue|navy)$/.test(tn)) document.documentElement.setAttribute("data-sv2-tint", tn); else document.documentElement.removeAttribute("data-sv2-tint"); } catch (e) { document.documentElement.setAttribute("data-sv2-tint", "blue"); }
    ov.setAttribute("data-settings-ui", "v2"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Settings");
    var root = document.createElement("div"); root.className = "sv2-page sv2-root"; root.setAttribute("data-sv2-page", "root");
    root.innerHTML = v2nav("Settings", true) + '<div class="sv2-body"><div class="sv2-results" hidden aria-live="polite"></div><div class="sv2-groups">' + v2rootHTML() + "</div></div>";
    if (apple) {
      // As on the iPhone: the round Back alone in the bar, the large title under it, then the search field. Owner
      // 2026-12-17 ("A and when scrolled bring it down"): once the list scrolls, the search floats at the bottom of the
      // screen as on the iPhone, and goes back under the title when the list is back at the top. The small title shows
      // in the bar once the large one is gone.
      var body = root.querySelector(".sv2-body"), srch = root.querySelector(".sv2-search");
      var big = document.createElement("h1"); big.className = "sv2-large"; big.textContent = "Settings";
      body.insertBefore(big, body.firstChild);
      if (srch) body.insertBefore(srch, big.nextSibling);
    }
    ov.appendChild(root); v2stack.push(root); v2onScroll(root);
    if (apple) v2searchFloat(root);
    document.body.appendChild(ov);
    document.body.classList.add("sbr-set-open");
    v2applySplit(ov);
    window.addEventListener("resize", v2onResize);
    void ov.offsetWidth; ov.classList.add("sv2-in");
    edgeSwipe();
    v2fillValues(ov);
    var closeBtn = root.querySelector("[data-sset=close]"); if (closeBtn) try { closeBtn.focus({ preventScroll: true }); } catch (e) {}
    var q = root.querySelector("[data-sv2-q]");
    if (q) q.addEventListener("input", function () { root.scrollTop = 0; v2search(ov, q.value); });

    ov.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (e.target && e.target.type === "search" && e.target.value) return;
        e.preventDefault();
        var cf = ov.querySelector(".sv2-cf"); if (cf) { cf.querySelector(".sv2-cf-cancel").click(); return; }
        if (paneHosted.length) { var top = paneHosted[paneHosted.length - 1]; paneCloseEl(top); return; }
        if (v2stack.length > 1 && !v2isSplit(ov)) v2pop(); else closeSettingsPage();
      } else if (e.key === "Tab") {
        var scope = ov.querySelector(".sv2-cf") || (v2isSplit(ov) ? ov : v2top()) || ov;
        var f = [].filter.call(scope.querySelectorAll("button,input,select,summary,a[href],[tabindex='0']"), function (n) { return !n.disabled && n.getClientRects().length; });
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });

    ov.addEventListener("click", function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest(".sv2-cf")) return;
      if (t.closest("[data-sset=close]")) { closeSettingsPage(); return; }
      if (t.closest("[data-sv2-back]")) { v2pop(); return; }
      var hit = t.closest("[data-sv2-hit]");
      if (hit) {
        var res = ov.querySelector(".sv2-results"), entry = res && res.__hits && res.__hits[+hit.getAttribute("data-sv2-hit")];
        if (!entry) return;
        if (entry.go) { var pg = entry.go === "root" ? null : v2push(ov, entry.go, hit); setTimeout(function () { v2flash(pg, entry.t); }, 480); return; }
        if (entry.act) { runAct(entry.act); }
        return;
      }
      var go = t.closest("[data-sv2-go]");
      if (go) { v2push(ov, go.getAttribute("data-sv2-go"), go); return; }
      var sw = t.closest("[data-sbr-tg]");
      if (sw) {
        var id = sw.getAttribute("data-sbr-tg"), key = sw.getAttribute("data-sbr-key"), on = !sw.classList.contains("on");
        if (!on && V2RISK[id]) { v2confirm(ov, id, function () { v2applyToggle(ov, sw, id, key, false); }); return; }
        v2applyToggle(ov, sw, id, key, on);
        return;
      }
      var r = t.closest("[data-sbr-act]");
      if (r) runAct(r.getAttribute("data-sbr-act"), r);
    }, false);

    function runAct(a, row) {
      if (a === "settings") return;
      if (paneOn()) {
        // iPad: a row in the list replaces what the pane shows; a row inside a pane page opens on top of it.
        paneSub = !!(row && !row.closest(".sv2-root"));
        if (!paneSub) {
          paneClear();
          ov.__paneSel = a; v2markSel(ov);
          // A row that showed a short message instead of a page leaves the pane as it was: so does the marked row.
          setTimeout(function () { if (ov.isConnected && ov.__paneSel === a && !paneHosted.length) { ov.__paneSel = ""; v2markSel(ov); } }, 1800);
        }
      }
      if (a === "experimental") { openExperimentalPage(); return; }
      if (PUSH[a]) { pushFromSettings(a); return; }
      closeSettingsPage();
      setTimeout(function () { try { ACT[a] && ACT[a](); } catch (x) {} }, 60);
    }
  }

  try {
    if (typeof window !== "undefined") {
      window.SMD_openSettings = openSettingsPage;
      window.SMD_openExperimental = openExperimentalPage;
      window.SMD_SETTINGS_INDEX = function () {
        return ADV_TOGGLES.map(function (t) { return { id: t.id, title: t.title, sub: t.sub, key: t.key, group: "adv" }; })
          .concat(EXP_TOGGLES.map(function (t) { return { id: t.id, title: t.title, sub: t.sub, key: t.key, group: "exp" }; }));
      };
    }
  } catch (e) {}

  function reorganize() {
    try {
      var menu = document.getElementById("sbMenu");
      if (!menu) return;
      // app.js rewrites #sbMenu.innerHTML on every open while keeping the element (and any
      // leftover attributes), so guard on OUR content, not a marker attribute — otherwise a
      // stale data-sbr would let app.js's base menu show through.
      if (menu.querySelector("[data-sbr-advbody]")) return; // already rebuilt this cycle
      injectCSS();
      build(menu);
    } catch (e) { /* fail open */ }
  }

  function install() {
    try {
      if (window.SB && typeof SB.open === "function" && !SB.__sbrWrapped) {
        var orig = SB.open;
        SB.open = function () { var r = orig.apply(this, arguments); setTimeout(reorganize, 60); return r; };
        SB.__sbrWrapped = true;
      }
    } catch (e) {}
    setTimeout(reorganize, 1600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
})();
