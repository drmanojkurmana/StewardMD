/* StewardMD guided onboarding (onboarding.js) — additive, self-contained. Exposes window.SMD_TOUR.
 *
 * A world-class, replayable, once-per-account interactive tour:
 *   1) a first-launch WELCOME + role picker,
 *   2) a 5-step APP tour that spotlights the REAL home,
 *   3) an ICU v2 tour that spotlights the REAL ICU dashboard end to end — board, group/shared unit,
 *      notifications, the patient workspace, deep clinical review, tasks/rounds, handover and
 *      notification settings. Because a day-one ICU is empty, the tour seeds a clearly-marked demo
 *      "Test Patient" (septic shock, random vitals/labs), walks the REAL UI on it, and DELETES it
 *      when the tour ends — seeded solo/local only, so it can never sync to a real team.
 * Plus a first-time ICU contextual tip, a Resume pill, and a "Guided tours" replay centre.
 * It never renders mock screens — every step highlights existing app UI; nothing in the home or
 * ICU design is changed.
 *
 * Design: mirrors "StewardMD Tour.dc.html" (flow, copy, step order). Engine = dim backdrop with a
 * pulsing spotlight cut-out measured via getBoundingClientRect (re-measured on resize/scroll/step)
 * + a coach-mark card that auto-flips above/below/centre. Tokens match #icuRoot,.icu-modal,.icu-tour
 * (--primary #0F766E, --danger #B91C1C, --warn #92620A, --ok #15803D) — no new colours invented.
 *
 * ADDITIVE ONLY: no engine / ICU_STATE / ingest / existing id/class/verb/string is touched. This
 * module reads existing [data-act]/[data-icu-act] DOM and adds an overlay layer. When the tour flag
 * is OFF the app is byte-for-byte unchanged (including the legacy ICU coach, which is only retired
 * while the tour is ON, via its own localStorage flag).
 *
 * Flag: localStorage "smd_onboarding_tour" (default ON). ?tour=0 disables, ?tour=1 forces.
 * State: per-account under "smd_apptour:<owner>". Replay from More / sidebar Reference & Help. */
(function () {
  "use strict";

  var TOUR_VERSION = 2;   // bumped from the legacy 8-step home tour → the unified welcome+app+ICU tour

  // UI-chrome line-icon helper: returns the shared inline-SVG for a catalog name, or "" if the
  // global catalog isn't loaded yet. Chrome emoji are swapped for these; clinical/prose glyphs stay.
  function obIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }

  // ---- identity + persistence -------------------------------------------------------------
  function owner() {
    try { if (window.SMD_ACCOUNT && SMD_ACCOUNT.profile) { var p = SMD_ACCOUNT.profile(); if (p && p.email) return p.email; } } catch (e) {}
    try { var a = JSON.parse(localStorage.getItem("stewardmd_account") || "{}"); if (a && a.email) return a.email; } catch (e) {}
    return "anon";
  }
  function flagOn() {
    try {
      var q = (location.search.match(/[?&]tour=([^&]+)/) || [])[1];
      if (q != null) return q === "1" || q === "on";
      var v = localStorage.getItem("smd_onboarding_tour");
      return v !== "0" && v !== "false";   // DEFAULT ON
    } catch (e) { return true; }
  }
  function skey() { return "smd_apptour:" + owner(); }
  function getState() { try { return JSON.parse(localStorage.getItem(skey())) || {}; } catch (e) { return {}; } }
  function setState(s) { try { localStorage.setItem(skey(), JSON.stringify(s)); } catch (e) {} }
  function shouldAuto() {
    if (!flagOn()) return false;
    var s = getState();
    if (s.dontShowAgain) return false;
    if (s.completedVersion === TOUR_VERSION) return false;
    if ((s.skippedCount || 0) >= 2) return false;   // a plain Skip allows one more showing
    return true;
  }
  function emit(phase, extra) { try { window.dispatchEvent(new CustomEvent("smd:tour", { detail: Object.assign({ phase: phase, version: TOUR_VERSION }, extra || {}) })); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function reduceMotion() { try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion:reduce)").matches; } catch (e) { return false; } }

  // ---- tour content (mirrors StewardMD Tour.dc.html) --------------------------------------
  var ROLES = [
    { id: "senior", icon: "user", label: "Senior physician" },
    { id: "junior", label: "🩺 Junior / resident" },
    { id: "icu", icon: "heart", label: "ICU specialist" },
    { id: "gp", icon: "hospital", label: "General physician" },
    { id: "explore", icon: "spark", label: "Just exploring" }
  ];

  // APP tour — targets the REAL home (rnav layout, scoped to #homeV2). Container-level selectors
  // group by section exactly like the design; steps whose target is absent auto-skip.
  var APP_TOUR = [
    { sel: ".rnav-qa,.v4-qc,.v3-primary", title: "Start here every shift",
      body: "Your most-used actions sit up top: start a structured Case, get a live differential with Dx Patient, check drugs, or open the calculators. Whatever the moment calls for." },
    { sel: ".rnav-qrow,.v4-tiles,.v3-qc", title: "Jump to any ward tool",
      body: "Syndromes, Ward Sync, the ICU dashboard and your unit Antibiogram are one tap away: no digging through menus mid-round." },
    { sel: ".rnav-grid,.v4-grid", title: "Reference at the bedside",
      body: "Calculators, a Drugs & interactions checker, Electrolyte correction and protocol Guides: the everyday tools, always to hand." },
    { sel: ".rnav-tabbar,.v3-tabbar", title: "Always know where you are",
      body: "Home, Cases, Drugs and More stay pinned to the bottom, with MaiK, your AI assistant, front and centre. One tap always brings you back here." },
    { sel: '.rnav-qc[data-act="hospital"],[data-act="hospital"]', kind: "tap", optional: true,
      title: "Open your patient hub", tapHint: "Tap Hospital+",
      body: "ICU, OPD, Ward Sync and FollowCare all live inside Hospital+, your admitted-patient hub. Tap it to take a look." }
  ];

  // ICU tour — spotlights the REAL ICU dashboard end to end: board → group/shared unit →
  // notifications → open a patient → workspaces → deep clinical review → tasks/rounds → handover →
  // unit tools → notification settings. Every step targets a real selector (`live`) and, where
  // needed, navigates the live workspace via `ws`/`tab` (real data-icu-act verbs) before painting.
  // `group` is board/patient (patient steps run only when a real patient exists). Steps whose target
  // is absent (feature gated off — e.g. group-only UI on a solo unit) auto-skip.
  var ICU_TOUR = [
    // ── Board orientation ──
    { group: "board", live: ".icu-v2-uhead-top,.icu-v2-uhead", title: "Your whole unit, one screen",
      body: "This is your ICU unit board: every patient you’re covering in one place. The header shows the unit and how many patients are on your list." },
    { group: "board", live: ".icu-v2-strip", title: "Triage in a single glance",
      body: "Patients are counted by acuity: Critical, Needs review, Stable. Tap any count to filter the board, so on a busy shift you see the sickest first." },
    { group: "board", live: ".icu-v2-attn", title: "Who needs you first",
      body: "“Needs your attention” pulls the critical and review patients to the top, each with the reason why. Start your round here." },
    // ── Group mode / shared unit ──
    { group: "board", live: '.icu-v2-gswitch,.icu-v2-utitle,[data-icu-act="grppick"],[data-icu-act="unitpick"]', title: "Work as a team",
      body: "Tap the unit name to open or create a shared unit. Your whole team then sees the same live board, patients, tasks and handovers in real time, and presence shows who else is viewing." },
    // ── Notifications ──
    { group: "board", live: '.icu-v2-ubtn[data-icu-act="icualerts"],[data-icu-act="icualerts"]', title: "Never miss a change",
      body: "The bell badges unread alerts. Tap it for the Alerts feed: critical changes, new orders, completed tasks and handovers, gathered across every bed." },
    // ── Open a patient ── (stays on the board so the USER taps; only runs when a real card exists)
    { group: "board", open: true, live: ".icu-v2-card", kind: "tap", doneSel: ".icu-v2-banner", tapHint: "Tap a patient card", title: "Anatomy of a patient card",
      body: "Each card shows the bed, name, diagnosis, an acuity pill and key vitals, colour-tinted so danger stands out. Tap a card to open that patient." },
    // ── Patient workspace ──
    { group: "patient", live: ".icu-v2-banner", title: "The patient workspace",
      body: "The banner takes the patient’s acuity colour, and carries the name, bed, age/sex, ICU day and diagnosis. Tap ‹ any time to go back to the board." },
    { group: "patient", live: ".icu-v2-banner-vitals", title: "Live vitals, always in view",
      body: "Key vitals stay pinned under the banner as you move between sections: never more than a glance away." },
    { group: "patient", live: ".icu-v2-presence", title: "Saved, and in sync",
      body: "Everything you enter is saved automatically. In a shared unit you’ll see teammates’ avatars here, who else is viewing, and a live-sync indicator." },
    { group: "patient", live: ".icu-v2-tabwrap,.icu-v2-tabs", title: "Five focused workspaces",
      body: "Overview, Monitoring, Care Plan, Rounds and Records. Each groups the tools for one part of the work, so the screen never feels crowded." },
    { group: "patient", tab: "overview", live: ".icu-vitals", title: "Overview: the full picture",
      body: "The Overview brings every vital and key lab onto one screen, with today’s goals. Values outside the safe range are flagged so what needs action stands out." },
    { group: "patient", live: '[data-icu-act="ws:monitoring"]', kind: "tap", doneSel: ".icu-subnav,.icu-elyte-alerts", tapHint: "Tap Monitoring", title: "Let’s look at Monitoring",
      body: "Open the Monitoring workspace to see how StewardMD interprets results and guides correction." },
    { group: "patient", ws: "monitoring", tab: "lytes", live: ".icu-elyte-alerts", title: "The app flags the danger for you",
      body: "StewardMD interprets every result and surfaces the alerts first, severe hyperkalaemia, hyponatraemia, acidosis, so you read the clinical picture, not just raw numbers." },
    { group: "patient", ws: "monitoring", tab: "lytes", live: ".icu-elyte-alerts,.icu-v2-body", title: "Colour tells the story",
      body: "Each electrolyte is colour-coded: red critical, amber out-of-range, normal in white. Tap a tile to enter a value and get a suggested correction." },
    // ── Deep clinical review (Care Plan → Diagnosis) ──
    { group: "patient", ws: "careplan", live: '[data-icu-act="corrdeep"]', title: "Deep clinical review",
      body: "In Care Plan → Diagnosis, StewardMD can run a deep clinical review: correlating findings, labs, imaging and vitals against the evidence to sharpen the differential and flag what’s been missed." },
    // ── Rounds & tasks ──
    { group: "patient", tab: "rounds", live: '.icu-v2-addround,[data-icu-act="grpround"],.icu-v2-tab[data-icu-act="tab:rounds"]', title: "Rounds & tasks",
      body: "Rounds captures instructions and tasks: each with a priority and who it’s for. In a shared unit, posting an instruction pushes it to the right people and tracks it through to completion." },
    // ── Handover ──
    { group: "patient", live: '.icu-v2-handover,[data-icu-act="tab:handover"]', title: "Handover in one tap",
      body: "The ⇄ button builds a clean SBAR summary, vitals, labs, active problems and plan, ready for the on-call team." },
    { group: "patient", live: '.icu-v2-back,[data-icu-act="icuboard"]', kind: "tap", doneSel: ".icu-v2-uhead", tapHint: "Tap ‹ to go back", title: "Back to the whole unit",
      body: "Tap ‹ to return to the board and switch patients. Each keeps their own vitals, labs, goals and tasks." },
    // ── Unit tools + notification settings ──
    { group: "board", live: ".icu-v2-bottombar", title: "Your unit tools",
      body: "Unit brings you here; Alerts collects events across every bed; Team shows who’s on and lets you share the unit; Admit adds a new patient." },
    { group: "board", live: '.icu-v2-bottombar [data-icu-act="icusettings"],[data-icu-act="icusettings"]', title: "Tune it to you",
      body: "Settings is where you switch on group mode and fine-tune notifications: mute routine chatter while critical and overdue alerts always come through." },
    { group: "board", live: null, title: "You’re ready to round 🎉", cta: "Finish",
      body: "That’s the ICU end to end: scan the unit → open a patient → review, correct and reason → assign tasks → hand over → move on, with your team in sync. Replay this tour any time from Menu → About & Help." }
  ];

  // ---- CSS (self-contained, light + dark) --------------------------------------------------
  function injectCSS() {
    if (document.getElementById("smdTourCss")) return;
    var st = document.createElement("style"); st.id = "smdTourCss";
    st.textContent = [
      // spotlight cut-out (dim backdrop via a huge ring shadow) + pulse
      ".smdt-spot{position:fixed;z-index:100040;border-radius:16px;pointer-events:none;box-shadow:0 0 0 9999px rgba(12,22,38,.62),0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(15,118,110,.55);transition:top .28s cubic-bezier(.4,0,.2,1),left .28s cubic-bezier(.4,0,.2,1),width .28s cubic-bezier(.4,0,.2,1),height .28s cubic-bezier(.4,0,.2,1);animation:smdtPulse 2.4s ease-in-out infinite}",
      "@keyframes smdtPulse{0%,100%{box-shadow:0 0 0 9999px rgba(12,22,38,.62),0 0 0 3px rgba(255,255,255,.95),0 0 0 6px rgba(15,118,110,.55)}50%{box-shadow:0 0 0 9999px rgba(12,22,38,.62),0 0 0 3px rgba(255,255,255,.95),0 0 0 10px rgba(15,118,110,.18)}}",
      ".smdt-veil{position:fixed;inset:0;z-index:100039;background:rgba(12,22,38,.62)}",
      // block taps outside the spotlight for non-tap steps
      ".smdt-block{position:fixed;inset:0;z-index:100038}",
      // coach-mark card
      ".smdt-card{position:fixed;z-index:100050;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 24px - env(safe-area-inset-bottom,0px));max-height:calc(100dvh - 24px - env(safe-area-inset-bottom,0px));overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;box-sizing:border-box;background:#fff;color:#0f172a;border:1px solid rgba(15,118,110,.14);border-radius:20px;box-shadow:0 24px 60px -18px rgba(15,23,42,.5);padding:18px;font-family:var(--sans,'Inter',system-ui,-apple-system,'IBM Plex Sans',sans-serif)}",
      ".smdt-sa{position:fixed;left:0;bottom:0;width:1px;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden}",
      ".smdt-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}",
      ".smdt-eyebrow{display:flex;align-items:center;gap:8px;font:700 10.5px/1 var(--sans,'Inter',system-ui,sans-serif);letter-spacing:1px;color:#0F766E}",
      ".smdt-skip{border:0;background:none;font:600 12px var(--sans,'Inter',system-ui,sans-serif);color:#94a3b8;cursor:pointer;padding:4px 2px}",
      ".smdt-bar{height:4px;border-radius:4px;background:#e6eef0;overflow:hidden;margin-bottom:15px}.smdt-bar>i{display:block;height:100%;background:#0F766E;border-radius:4px;transition:width .35s ease}",
      ".smdt-title{font:700 17px/1.25 var(--sans,'Inter',system-ui,sans-serif);letter-spacing:-.2px;color:#0f172a}",
      ".smdt-text{font:500 13.5px/1.6 var(--sans,'Inter',system-ui,sans-serif);color:#475569;margin-top:9px}",
      ".smdt-tap{margin-top:14px;background:#eef6f4;border:1px dashed #7cc4ba;border-radius:12px;padding:11px 13px;display:flex;align-items:center;gap:9px}",
      ".smdt-tap .h{font-size:16px}.smdt-tap.anim .h{animation:smdtBob 1.2s ease-in-out infinite}",
      ".smdt-tap .t{font:600 13px var(--sans,'Inter',system-ui,sans-serif);color:#0b5b54}",
      "@keyframes smdtBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}",
      ".smdt-btns{display:flex;align-items:center;gap:10px;margin-top:17px}",
      ".smdt-b{border:0;border-radius:12px;cursor:pointer;font:700 14px var(--sans,'Inter',system-ui,sans-serif)}",
      ".smdt-b.pri{flex:1;text-align:center;color:#fff;background:#0F766E;padding:12px;box-shadow:0 8px 18px -10px rgba(15,118,110,.9)}",
      ".smdt-b.gho{color:#64748b;background:none;border:1px solid #e2e8f0;padding:11px 15px}",
      ".smdt-b:focus-visible{outline:2px solid #0F766E;outline-offset:2px}",
      // welcome (full-screen, first launch + replay)
      ".smdt-wel{position:fixed;inset:0;z-index:100055;background:radial-gradient(120% 80% at 50% -10%,#0f766e 0%,#0b5b54 42%,#073d39 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:calc(56px + env(safe-area-inset-top)) 28px calc(28px + env(safe-area-inset-bottom));font-family:var(--sans,'Inter',system-ui,sans-serif);animation:smdtFade .4s ease}",
      "@keyframes smdtFade{from{opacity:0}to{opacity:1}}",
      ".smdt-wel-ic{width:72px;height:72px;border-radius:22px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;font-size:34px}.smdt-wel-ic img{width:46px;height:46px;object-fit:contain;display:block}",
      ".smdt-wel-brand{font:800 28px/1 var(--sans,'Inter',system-ui,sans-serif);letter-spacing:-.02em;color:#fff;margin-top:20px}.smdt-wel-brand b{color:#8fe3d4;font-weight:800}",
      ".smdt-wel-h{font:600 28px/1.15 var(--sans,'Inter',system-ui,sans-serif);color:#fff;margin-top:18px;letter-spacing:-.3px}",
      ".smdt-wel-p{font:500 15px/1.55 var(--sans,'Inter',system-ui,sans-serif);color:rgba(255,255,255,.82);margin:12px 0 0;max-width:300px}",
      ".smdt-roles{display:flex;flex-wrap:wrap;gap:9px;justify-content:center;margin-top:24px;max-width:340px}",
      ".smdt-role{font:600 13.5px var(--sans,'Inter',system-ui,sans-serif);border-radius:14px;padding:11px 15px;cursor:pointer;min-height:44px;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.22);transition:.15s}",
      ".smdt-role.on{background:#fff;color:#0b5b54;border-color:#fff;box-shadow:0 6px 16px -8px rgba(0,0,0,.4)}",
      ".smdt-wel-cta{width:100%;max-width:330px;margin-top:auto;background:#fff;color:#0b5b54;font:700 16px var(--sans,'Inter',system-ui,sans-serif);border:0;border-radius:16px;padding:17px;cursor:pointer;box-shadow:0 10px 24px -10px rgba(0,0,0,.4)}",
      ".smdt-wel-skip{background:none;border:0;color:rgba(255,255,255,.8);font:500 13.5px var(--sans,'Inter',system-ui,sans-serif);padding:16px;cursor:pointer;margin-top:4px}",
      // resume pill
      ".smdt-resume{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(96px + env(safe-area-inset-bottom));z-index:100045;display:flex;align-items:center;gap:2px;background:#0f172a;color:#fff;border:0;border-radius:22px;padding:4px 6px 4px 14px;box-shadow:0 12px 26px -12px rgba(0,0,0,.6);animation:smdtToast .3s ease}",
      ".smdt-resume-go{display:flex;align-items:center;gap:9px;background:none;border:0;color:inherit;font:600 13.5px var(--sans,system-ui,sans-serif);cursor:pointer;padding:7px 2px}",
      ".smdt-resume-x{display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.14);border:0;color:inherit;cursor:pointer;padding:0}",
      ".smdt-resume-x svg,.smdt-resume-x img{width:16px;height:16px}",
      // contextual tip
      ".smdt-tip{position:fixed;left:14px;right:14px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:100046;max-width:380px;margin:0 auto;background:#0f172a;color:#f8fafc;border-radius:18px;box-shadow:0 16px 34px -14px rgba(0,0,0,.6);padding:16px;font-family:var(--sans,system-ui,sans-serif);animation:smdtToast .3s ease}",
      ".smdt-tip-row{display:flex;align-items:flex-start;gap:11px}.smdt-tip-row .i{font-size:20px}",
      ".smdt-tip-t{font:700 14.5px var(--sans,'Inter',system-ui,sans-serif);color:#fff}.smdt-tip-x{font:500 12.5px/1.5 var(--sans,'Inter',system-ui,sans-serif);color:#c7d2da;margin-top:3px}",
      ".smdt-tip-btns{display:flex;gap:9px;margin-top:13px}",
      ".smdt-tip-b{border:0;border-radius:11px;cursor:pointer;font:600 13px var(--sans,'Inter',system-ui,sans-serif);min-height:40px}",
      ".smdt-tip-b.gho{background:none;color:#c7d2da;padding:9px 14px}.smdt-tip-b.pri{flex:1;text-align:center;background:#fff;color:#0f172a;font-weight:700;padding:10px}",
      "@keyframes smdtToast{from{opacity:0;transform:translate(-50%,12px)}to{opacity:1;transform:translate(-50%,0)}}",
      ".smdt-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(104px + env(safe-area-inset-bottom));z-index:100070;background:rgba(15,23,42,.94);color:#fff;font:600 13px var(--sans,system-ui,sans-serif);border-radius:12px;padding:11px 17px;white-space:nowrap;box-shadow:0 12px 26px -12px rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .2s}",
      ".smdt-toast.on{opacity:1}",
      // replay centre
      ".smdt-replay{position:fixed;inset:0;z-index:100065;background:#f8fafc;display:flex;flex-direction:column;font-family:var(--sans,system-ui,sans-serif);animation:smdtFade .3s ease}",
      ".smdt-rp-head{flex:none;display:flex;align-items:center;justify-content:space-between;padding:calc(52px + env(safe-area-inset-top)) 18px 14px;background:#fff;border-bottom:1px solid #eef2f6}",
      ".smdt-rp-head h2{margin:0;font:700 20px var(--sans,'Inter',system-ui,sans-serif);color:#0f172a}",
      ".smdt-rp-x{width:40px;height:40px;border:0;border-radius:11px;background:#f1f5f9;color:#334155;font-size:20px;cursor:pointer;display:flex;align-items:center;justify-content:center}",
      ".smdt-rp-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:20px 18px calc(40px + env(safe-area-inset-bottom))}",
      ".smdt-rp-h{font:600 26px/1.15 var(--sans,'Inter',system-ui,sans-serif);color:#0f172a;letter-spacing:-.3px}",
      ".smdt-rp-list + .smdt-rp-h{margin-top:32px}",
      ".smdt-rp-p{font:500 14px/1.55 var(--sans,'Inter',system-ui,sans-serif);color:#64748b;margin:8px 0 20px}",
      ".smdt-rp-list{display:flex;flex-direction:column;gap:11px}",
      // iPad: the tours and guides two across in a 1,040 px page, not rows as wide as the screen.
      "@media (min-width:700px){html.smd-tablet .smdt-rp-body{padding-left:max(18px,calc((100% - 1040px)/2));padding-right:max(18px,calc((100% - 1040px)/2))}html.smd-tablet .smdt-rp-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}}",
      ".smdt-rp-card{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid #eaeef2;border-radius:16px;padding:16px;text-align:left}",
      ".smdt-rp-card .e{font-size:24px}.smdt-rp-card .m{flex:1;min-width:0}",
      ".smdt-rp-card .n{font:700 15.5px var(--sans,'Inter',system-ui,sans-serif);color:#0f172a}.smdt-rp-card .s{font:500 13px var(--sans,'Inter',system-ui,sans-serif);color:#64748b;margin-top:2px}",
      ".smdt-rp-go{border:1px solid #b6ddd7;background:none;color:#0F766E;font:700 13px var(--sans,'Inter',system-ui,sans-serif);border-radius:11px;padding:9px 14px;min-height:40px;cursor:pointer}",
      ".smdt-rp-card.soon{opacity:.72}.smdt-rp-card .soon-tag{font:600 12px var(--sans,'Inter',system-ui,sans-serif);color:#94a3b8}",
      ".smdt-rp-sec{font:700 11px var(--sans,'Inter',system-ui,sans-serif);letter-spacing:1.2px;color:#94a3b8;margin:26px 2px 12px}",
      // dark mode
      "body.dark .smdt-card,body.v3-dark .smdt-card{background:#111b2e;color:#e7edf5;border-color:rgba(45,212,191,.3)}",
      "body.dark .smdt-text,body.v3-dark .smdt-text{color:#8fa3ba}",
      "body.dark .smdt-b.gho,body.v3-dark .smdt-b.gho{color:#8fa3ba;border-color:#2a3a52}",
      "body.dark .smdt-replay,body.v3-dark .smdt-replay{background:#000}",
      "body.dark .smdt-rp-head,body.dark .smdt-rp-card,body.v3-dark .smdt-rp-head,body.v3-dark .smdt-rp-card{background:#111214;border-color:rgba(255,255,255,.1)}body:is(.dark,.v3-dark) .smdt-rp-go{color:#5fd3bd;border-color:rgba(95,211,189,.45)}body:is(.dark,.v3-dark) :is(.smdt-rp-p,.smdt-rp-card .s){color:#a7b0b6}",
      "body.dark .smdt-rp-head h2,body.dark .smdt-rp-h,body.dark .smdt-rp-card .n,body.v3-dark .smdt-rp-head h2,body.v3-dark .smdt-rp-h,body.v3-dark .smdt-rp-card .n{color:#e7edf5}",
      "body.dark .smdt-rp-x,body.v3-dark .smdt-rp-x{background:#1f2124;color:#e7edf5}",
      "@media (prefers-reduced-motion:reduce){.smdt-spot{transition:none;animation:none}.smdt-tap.anim .h{animation:none}}"
    ].join("");
    (document.head || document.documentElement).appendChild(st);
  }

  // ---- geometry ----------------------------------------------------------------------------
  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.bottom < 0 || r.top > (window.innerHeight || 0)) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
  }
  function firstVisible(sel, scope) {
    if (!sel) return null;
    scope = scope || document;
    var list = sel.split(",");
    for (var i = 0; i < list.length; i++) {
      var els; try { els = scope.querySelectorAll(list[i].trim()); } catch (e) { continue; }
      for (var j = 0; j < els.length; j++) { if (visible(els[j])) return els[j]; }
    }
    return null;
  }
  // "present" = rendered + not hidden, but IGNORING viewport position — a tour target may be below
  // the fold (e.g. Deep review low on the Care Plan page); paint() scrolls it into view. Using
  // firstVisible here would wrongly treat an off-screen-but-rendered target as absent and skip it.
  function present(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
  }
  function firstPresent(sel, scope) {
    if (!sel) return null;
    scope = scope || document;
    var list = sel.split(",");
    for (var i = 0; i < list.length; i++) {
      var els; try { els = scope.querySelectorAll(list[i].trim()); } catch (e) { continue; }
      for (var j = 0; j < els.length; j++) { if (present(els[j])) return els[j]; }
    }
    return null;
  }
  // Does the tapped node sit inside any selector in a comma-list? Uses closest (element identity)
  // so it survives the app hiding/re-rendering the target during the very click that triggers it.
  function closestAny(target, selList) {
    if (!target || !target.closest || !selList) return false;
    var parts = selList.split(",");
    for (var i = 0; i < parts.length; i++) { try { if (target.closest(parts[i].trim())) return true; } catch (e) {} }
    return false;
  }
  function rectOf(el) {
    var r = el.getBoundingClientRect();
    // Highlight the control's OWN box. Only fall back to the union of visible children when the element's
    // own box is degenerate (a zero-size wrapper whose real content lives in children) - otherwise an
    // overflowing child icon/label floats the spotlight ring off the actual button (e.g. bottom-nav tabs).
    if (r.width > 4 && r.height > 4) return { top: r.top, left: r.left, bottom: r.bottom, right: r.right, width: r.width, height: r.height };
    var kids = el.children, any = false;
    var top = r.top, left = r.left, bottom = r.bottom, right = r.right;
    for (var i = 0; kids && i < kids.length; i++) {
      var cs = window.getComputedStyle(kids[i]);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      var cr = kids[i].getBoundingClientRect();
      if (cr.width < 1 || cr.height < 1) continue;
      any = true;
      if (cr.top < top) top = cr.top; if (cr.left < left) left = cr.left;
      if (cr.bottom > bottom) bottom = cr.bottom; if (cr.right > right) right = cr.right;
    }
    if (!any) return { top: r.top, left: r.left, bottom: r.bottom, right: r.right, width: r.width, height: r.height };
    return { top: top, left: left, bottom: bottom, right: right, width: right - left, height: bottom - top };
  }

  // ---- spotlight + coach-mark engine -------------------------------------------------------
  // A "run" is driven by a controller: { id, icon, steps, scope(), resolve(step), enter(step,cb),
  //   onDomTap(el,step) -> advanced?, finish(completed) }. Shared card/spotlight for every tour.
  var _spot = null, _card = null, _veil = null, _block = null, _run = null, _step = 0, _onKey = null, _tapListener = null, _tapTimer = null, _dir = 1, _syncTimer = null, _settled = false;

  // Robust tap advancement: rather than intercept the click (racy against the app's own handler,
  // which may open ICU / re-render and hide the target on the same event), poll for the OUTCOME the
  // step expects (ICU opened, patient opened, board returned). Demo taps use a direct handler.
  function clearTapWatch() { if (_tapTimer) { clearInterval(_tapTimer); _tapTimer = null; } }
  function startTapWatch(s) {
    clearTapWatch();
    if (!_run || !_run.tapWatch) return;
    _tapTimer = setInterval(function () {
      if (!_run) { clearTapWatch(); return; }
      if (curStep() !== s) { clearTapWatch(); return; }
      var ok = false; try { ok = _run.tapWatch(s); } catch (e) {}
      if (ok) { clearTapWatch(); if (s.then === "icu") startIcuTour(); else next(); }
    }, 200);
  }

  function ensureEls() {
    injectCSS();
    if (!_spot) { _spot = document.createElement("div"); _spot.className = "smdt-spot"; document.body.appendChild(_spot); }
    if (!_veil) { _veil = document.createElement("div"); _veil.className = "smdt-veil"; document.body.appendChild(_veil); }
    if (!_block) { _block = document.createElement("div"); _block.className = "smdt-block"; _block.addEventListener("click", function (e) { e.stopPropagation(); e.preventDefault(); }); document.body.appendChild(_block); }
    if (!_card) {
      _card = document.createElement("div"); _card.className = "smdt-card"; _card.setAttribute("role", "dialog");
      _card.setAttribute("aria-modal", "false"); _card.setAttribute("aria-label", "StewardMD guided tour");
      document.body.appendChild(_card); _card.addEventListener("click", onCardClick);
    }
  }
  function positionSpot(tgt) {
    if (!tgt) { _spot.style.display = "none"; _veil.style.display = "block"; return null; }
    _veil.style.display = "none";
    var r = rectOf(tgt), pad = 8;
    var top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
    var w = r.width + pad * 2, h = r.height + pad * 2;
    _spot.style.display = "block";
    _spot.style.top = top + "px"; _spot.style.left = left + "px";
    _spot.style.width = w + "px"; _spot.style.height = h + "px";
    return { top: top, left: left, bottom: top + h, right: left + w, width: w, height: h };
  }
  /* The viewport the user can SEE. On iOS a fixed element is laid out against the layout viewport,
   * which does not shrink when the keyboard rises; window.visualViewport is the part still visible,
   * and a tap step that opens the keyboard (typing a finding) must keep its card inside that. */
  var _sa = null;
  function safeBottom() {
    try {
      if (!_sa) { _sa = document.createElement("div"); _sa.className = "smdt-sa"; document.body.appendChild(_sa); }
      return _sa.offsetHeight || 0;
    } catch (e) { return 0; }
  }
  function viewport() {
    var vv = window.visualViewport;
    if (vv && vv.height) return { top: vv.offsetTop || 0, left: vv.offsetLeft || 0, width: vv.width, height: vv.height };
    return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
  }
  function positionCard(spot, prefer) {
    var vp = viewport(), cw = _card.offsetWidth || 320, ch = _card.offsetHeight || 200, m = 12, gap = 14, top, left;
    var vw = vp.width, vTop = vp.top + m, vBot = vp.top + vp.height - m - safeBottom();
    // The card can never be taller than the visible viewport: it scrolls inside itself instead.
    var maxH = Math.max(120, vBot - vTop);
    _card.style.maxHeight = maxH + "px";
    if (ch > maxH) ch = maxH;
    if (!spot) { left = vp.left + (vw - cw) / 2; top = Math.max(vTop, vp.top + (vp.height - ch) / 2); }
    else {
      left = Math.min(Math.max(vp.left + m, spot.left + spot.width / 2 - cw / 2), vp.left + vw - cw - m);
      var below = spot.bottom + gap, above = spot.top - gap - ch;
      var fitsBelow = below + ch <= vBot, fitsAbove = above >= vTop;
      // A step may ask for the card above its target: the findings search box opens a dropdown
      // BELOW itself, and a card sitting there would hide the very results the student must tap.
      var bottomPin = vBot - ch;
      if (prefer === "bottom" && bottomPin >= spot.bottom + gap) top = bottomPin;
      else if (prefer === "above" && fitsAbove) top = above;
      else if (prefer === "below" && fitsBelow) top = below;
      else if (fitsBelow) top = below;
      else if (fitsAbove) top = above;
      else {
        // Too tall to clear the target on either side (a stewardship card taller than the screen):
        // paint() has scrolled the target so its top, where the heading is, sits at the top of the
        // viewport, so the card goes to the FOOT and the heading stays readable. Only a target whose
        // top is in the lower half of the screen gets the card above it.
        top = (spot.top - vTop) < vp.height / 2 ? (vBot - ch) : vTop;
      }
    }
    _card.style.left = Math.max(vp.left + m, left) + "px";
    _card.style.top = Math.min(Math.max(vTop, top), Math.max(vTop, vBot - ch)) + "px";
  }
  // The nearest ancestor that actually scrolls, so a target can be brought to where the card is not.
  function scrollParentOf(el) {
    var p = el && el.parentElement;
    while (p && p !== document.body && p !== document.documentElement) {
      try {
        var cs = window.getComputedStyle(p);
        if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 2) return p;
      } catch (e) {}
      p = p.parentElement;
    }
    return null;
  }
  /* Owner, 2026-09-21: "the tour doesnt fit the screen". On a short phone a spotlighted section
   * and the coach-mark could not both be on screen, so the card sat on top of the thing it was
   * describing. When neither side fits, scroll the target to the top of the visible viewport so the
   * card can take the room below it. Once per step, so it never fights the student's own scrolling. */
  var _fittedFor = null;
  function fitTargetAndCard(tgt, s) {
    if (!tgt || !_card || _fittedFor === s) return;
    _fittedFor = s;
    var vp = viewport(), m = 12, gap = 14, pad = 8;
    var r = rectOf(tgt), ch = Math.min(_card.offsetHeight || 200, vp.height - 2 * m);
    var vTop = vp.top + m, vBot = vp.top + vp.height - m - safeBottom();
    var fitsBelow = r.bottom + pad + gap + ch <= vBot, fitsAbove = r.top - pad - gap - ch >= vTop;
    // "Fits" only counts with the target's TOP on screen: a card two screens below the fold has
    // plenty of room above it and is still not where the student is looking, and a target taller
    // than the screen that scrollIntoView centred has its heading above the fold.
    var headVisible = r.top - pad >= vTop && r.top + 44 <= vBot;
    if (headVisible && (fitsBelow || fitsAbove)) return;
    var wantTop = vTop + pad + 4;                 // spotlight at the top, card below it
    var delta = (r.top - pad) - wantTop;
    if (Math.abs(delta) < 2) return;
    var sp = scrollParentOf(tgt);
    try {
      if (sp) { if (sp.scrollTo) sp.scrollTo({ top: sp.scrollTop + delta, behavior: "instant" }); else sp.scrollTop += delta; }
      else window.scrollTo({ top: (window.scrollY || window.pageYOffset || 0) + delta, behavior: "instant" });
    } catch (e) { try { if (sp) sp.scrollTop += delta; else window.scrollBy(0, delta); } catch (e2) {} }
  }
  // The page may move the target AFTER the step painted (the stewardship page scrolls itself into
  // view 150 ms after it renders). For a short grace period after painting, a target that has left
  // the screen entirely is fetched back; after that, scrolling is the student's.
  var _fitUntil = 0;
  function refitIfLost(tgt, s) {
    if (!tgt || Date.now() > _fitUntil) return;
    var vp = viewport(), r = rectOf(tgt), vTop = vp.top + 12, vBot = vp.top + vp.height - 12 - safeBottom();
    // The heading (the top 44px) must stay on screen. The stewardship page animates an 11,000 px
    // smooth scroll to itself for a second or more after it renders; every tick of that moved the
    // target out from under the spotlight until this held it in place.
    if (r.top < vTop - 2 || r.top + 44 > vBot) { _fittedFor = null; fitTargetAndCard(tgt, s); }
  }

  function curStep() { return _run && _run.steps[_step]; }
  function isTapStep(s) { return !!(s && s.kind === "tap"); }

  function paint() {
    var s = curStep(); if (!s) return;
    ensureEls();
    var n = _run.steps.length, last = _step === n - 1;
    var tgt = _run.resolve(s);
    // INSTANT, never smooth: the app sets scroll-behavior:smooth in places, and an animated scroll
    // here meant the target was still travelling when the card was measured against it, so the
    // spotlight glued itself to a card two screens below the fold (2026-09-21).
    if (tgt) { try { tgt.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); } catch (e) { try { tgt.scrollIntoView({ block: "center" }); } catch (e2) {} } }
    _fitUntil = Date.now() + 4000;
    var body = (_run.live && s.liveBody) ? s.liveBody : s.body;
    var tap = isTapStep(s);
    _card.innerHTML =
      '<div class="smdt-top"><div class="smdt-eyebrow"><span>' + _run.icon + "</span><span>STEP " + (_step + 1) + " OF " + n + "</span></div>" +
        '<button class="smdt-skip" data-t="skip" aria-label="Skip tour">Skip</button></div>' +
      '<div class="smdt-bar"><i style="width:' + Math.round((_step + 1) / n * 100) + '%"></i></div>' +
      '<div class="smdt-title">' + esc(s.title) + "</div>" +
      '<div class="smdt-text">' + esc(body) + "</div>" +
      (tap ? '<div class="smdt-tap' + (reduceMotion() ? "" : " anim") + '"><span class="h" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V4a1.5 1.5 0 0 1 3 0v6"/><path d="M12 10V9a1.5 1.5 0 0 1 3 0v2"/><path d="M15 11a1.5 1.5 0 0 1 3 0v1"/><path d="M18 12a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7L4.5 15a1.6 1.6 0 0 1 2.6-1.9L9 15"/></svg></span><span class="t">' + esc(s.tapHint || "Tap the highlighted control") + "</span></div>" : "") +
      (tap ? "" :
        '<div class="smdt-btns">' +
          (_step > 0 ? '<button class="smdt-b gho" data-t="back">Back</button>' : "") +
          '<button class="smdt-b pri" data-t="next">' + esc(s.cta || (last ? "Done" : "Next")) + "</button>" +
        "</div>");
    _card.style.visibility = "visible";
    // tap steps let the user touch the real/demo control; non-tap steps block the backdrop.
    _block.style.display = tap ? "none" : "block";
    try { _block.style.pointerEvents = (tgt && rectOf(tgt).height > viewport().height * 0.8) ? "none" : "auto"; } catch (e) {}
    var spot = positionSpot(tgt); positionCard(spot, s.place);
    requestAnimationFrame(function () {
      if (!_run || curStep() !== s) return;
      var t2 = _run.resolve(s);
      fitTargetAndCard(t2, s);
      positionCard(positionSpot(t2), s.place);
    });
    // preventScroll: focusing the (fixed) card button must NOT scroll the home scroller, or the
    // target slides out from under the spotlight after we've positioned it.
    if (!tap) setTimeout(function () { try { var b = _card.querySelector('[data-t="next"]'); if (b) b.focus({ preventScroll: true }); } catch (e) {} }, 40);
    if (tap) startTapWatch(s); else clearTapWatch();
    _settled = true;
    emit("step_view", { tour: _run.id, step: _step });
  }

  // Keep the spotlight glued to its target. The scroll listener misses some layout shifts (the home
  // re-renders / resets its scroller after we position), so re-sync continuously while a step is up.
  function reflow() { if (!_run || !_settled) return; var s = curStep(); if (!s) return; var t = _run.resolve(s); refitIfLost(t, s); positionCard(positionSpot(t), s.place); }

  // Move to a specific step index, letting the controller prepare the screen first.
  function goStep(i) {
    if (!_run) return;
    if (i >= _run.steps.length) { finishRun(true); return; }
    if (i < 0) i = 0;
    _step = i;
    var s = _run.steps[i];
    _settled = false; _fittedFor = null;   // suppress the re-sync loop until this step has painted
    showChromeForRun();
    // The card is shown but EMPTY until the controller has opened the step's screen (a sheet, MaiK,
    // the sidebar): keep it invisible in that gap so no blank box flashes over the animation.
    if (_card) _card.style.visibility = "hidden";
    // hide card until the target screen is ready to avoid a flash on the wrong screen
    _run.enter(s, function () {
      // Real-UI step whose element isn't present → skip it (in the current direction) rather than
      // show a coach-mark over nothing. But the live workspace may still be painting after we
      // navigated, so give it ONE short retry before deciding a target is truly absent — otherwise
      // present-but-not-yet-rendered steps (group switcher, deep review, tasks) get wrongly skipped.
      if (s.optional && !_run.resolve(s)) {
        // Retry for up to ~1.3s, not once: the More sheet's rows fade in one after another, so a row far down the
        // list is still at opacity 0 (not "present") when the sheet opens, and a single 220ms retry skipped it.
        var tries = 0;
        (function retry() {
          setTimeout(function () {
            if (!_run || _step !== i) return;               // moved on / torn down meanwhile
            if (_run.resolve(s)) { paint(); return; }
            if (++tries >= 6) { goStep(_step + (_dir < 0 ? -1 : 1)); return; }
            retry();
          }, 220);
        })();
        return;
      }
      paint();
    });
  }
  function showChromeForRun() {
    ensureEls();
    if (_spot) _spot.style.display = "block";
    if (_card) _card.style.display = "block";
    if (_block) _block.style.display = "block";
  }
  function next() { _dir = 1; var s = curStep(); if (s && s.then === "icu") { startIcuTour(); return; } goStep(_step + 1); }
  function back() { _dir = -1; if (_step > 0) goStep(_step - 1); }
  function onCardClick(e) {
    var b = e.target.closest && e.target.closest("[data-t]"); if (!b) return;
    var t = b.getAttribute("data-t");
    if (t === "back") back(); else if (t === "next") next(); else if (t === "skip") skipRun();
  }

  function startRun(controller, startStep) {
    endRun(false, true);   // clear any prior run without marking skipped
    _run = controller; _step = startStep || 0;
    ensureEls(); showChromeForRun();
    window.addEventListener("resize", reflow); window.addEventListener("scroll", reflow, true);
    try { if (window.visualViewport) { window.visualViewport.addEventListener("resize", reflow); window.visualViewport.addEventListener("scroll", reflow); } } catch (e) {}
    _onKey = function (e) { if (e.key === "Escape") skipRun(); else if (e.key === "ArrowRight") { var s = curStep(); if (!isTapStep(s)) next(); } else if (e.key === "ArrowLeft") { var s2 = curStep(); if (!isTapStep(s2)) back(); } };
    document.addEventListener("keydown", _onKey);
    // global capture-phase tap listener so real/demo controls can advance tap steps
    _tapListener = function (e) {
      if (!_run || !_run.onDomTap) return; var s = curStep(); if (!isTapStep(s)) return;
      try { _run.onDomTap(e.target, s); } catch (x) {}   // demo taps; non-target clicks pass through
    };
    document.addEventListener("click", _tapListener, true);
    // continuous re-sync: keeps the spotlight on its target even when the home/ICU re-renders or
    // scrolls after we've positioned (the scroll event alone misses those). Cheap; cleared on teardown.
    clearInterval(_syncTimer); _syncTimer = setInterval(reflow, 120);
    emit("started", { tour: _run.id });
    goStep(_step);
  }
  function teardownChrome() {
    clearTapWatch();
    clearInterval(_syncTimer); _syncTimer = null; _settled = false;
    if (_spot) _spot.style.display = "none";
    if (_veil) _veil.style.display = "none";
    if (_block) _block.style.display = "none";
    if (_card) { _card.style.display = "none"; _card.innerHTML = ""; }
    window.removeEventListener("resize", reflow); window.removeEventListener("scroll", reflow, true);
    try { if (window.visualViewport) { window.visualViewport.removeEventListener("resize", reflow); window.visualViewport.removeEventListener("scroll", reflow); } } catch (e) {}
    if (_onKey) { document.removeEventListener("keydown", _onKey); _onKey = null; }
    if (_tapListener) { document.removeEventListener("click", _tapListener, true); _tapListener = null; }
  }
  function endRun(completed, silent) {
    var r = _run; _run = null; _step = 0;
    teardownChrome();
    _pausedAt = null; hideResume();   // ANY teardown (skip, complete, restart) removes the resume pill
    if (completed) {
      var s = getState(); s.completedVersion = TOUR_VERSION; s.lastCompletedAt = new Date().toISOString(); setState(s);
    }
    if (r && r.finish) { try { r.finish(completed); } catch (e) {} }
    if (!silent) emit(completed ? "completed" : "skipped", { tour: r && r.id });
  }
  function finishRun(completed) { var wasLast = _run && _step === _run.steps.length - 1; endRun(completed, false); if (completed) toast("Tour complete 🎉"); }
  function skipRun() {
    var s = getState(); s.skippedVersion = TOUR_VERSION; s.skippedCount = (s.skippedCount || 0) + 1; s.resumeDismissed = true; setState(s);
    // Skip is a true dismissal — no resume pill. endRun() clears _pausedAt + hides the pill.
    endRun(false, false);
  }

  // ---- APP tour (real home) ----------------------------------------------------------------
  function appController() {
    return {
      id: "app", icon: obIco("grid"), live: false, steps: APP_TOUR,
      scope: function () { return document.getElementById("homeV2") || document; },
      resolve: function (s) { return firstPresent(s.sel, this.scope()); },
      enter: function (s, cb) { cb(); },
      // The user taps the Hospital+ tile (the ICU / OPD / Ward / FollowCare hub) → finish the app tour
      // and let them explore. ICU moved inside Hospital+, so there is no top-level ICU tile to hand off from.
      onDomTap: function (target, s) {
        if (closestAny(target, '[data-act="hospital"]')) {
          setTimeout(function () { next(); }, 80);
          return true;
        }
        return false;
      },
      finish: function () {}
    };
  }
  function startAppTour() { markLaunch(); startRun(appController(), 0); }

  var _startingIcu = false;

  // ---- ICU tour (hybrid) -------------------------------------------------------------------
  function liveIcuOpen() { var r = document.getElementById("icuRoot"); return !!(r && visible(r) && r.classList.contains("on")); }
  function liveHasPatients() { return !!document.querySelector("#icuRoot .icu-v2-card"); }
  function clickLive(sel) { var el = firstVisible(sel, document.getElementById("icuRoot") || document); if (el) { try { el.click(); return true; } catch (e) {} } return false; }

  // Build the step list for THIS run of the ICU tour from what the real unit actually shows. We
  // spotlight the existing ICU UI (no mock screens) — walking the seeded demo patient (see
  // seedDemoPatient), so the patient-workspace steps are available even on a day-one empty unit.
  // Patient/open steps are included only when a patient card is present (the demo makes it so).
  function assembleIcuSteps() {
    var hasCards = liveHasPatients();
    // Board (and the closing card) always run; the patient-open tap and patient-workspace steps only
    // when a real patient card exists (else the "tap a card" step would hang with nothing to tap).
    var list = ICU_TOUR.filter(function (s) { return hasCards || (s.group === "board" && !s.open) || !s.live; });
    list = list.map(function (s) {
      var step = { group: s.group, live: s.live, ws: s.ws, tab: s.tab, kind: s.kind, doneSel: s.doneSel, tapHint: s.tapHint, title: s.title, cta: s.cta, body: s.body };
      // Real-UI steps skip if their element isn't on screen (feature gated off); the closing card
      // (no target) always shows.
      if (s.live) step.optional = true;
      return step;
    });
    if (!hasCards) {
      var done = list[list.length - 1];
      if (done && !done.live) done.body = "Your unit board lives here: patients, acuity and alerts in one place. Admit a patient and you unlock the full workspace: vitals, labs, deep clinical review, tasks and one-tap handover. Replay this tour any time from Menu → About & Help.";
    }
    return list;
  }

  function icuController(steps) {
    return {
      id: "icu", icon: obIco("heart"), live: true, steps: steps,
      scope: function () { return document.getElementById("icuRoot") || document; },
      resolve: function (s) { return s.live ? firstPresent(s.live, this.scope()) : null; },
      // Drive the REAL ICU into the right state for this step (open a patient / switch workspace+tab),
      // then paint. ws/tab map to real data-icu-act verbs (ws:<x> / tab:<y>).
      enter: function (s, cb) {
        var root = document.getElementById("icuRoot") || document;
        if (s.group === "patient") {
          if (!root.querySelector(".icu-v2-banner")) { var c = root.querySelector(".icu-v2-card"); if (c) { try { c.click(); } catch (e) {} } }
          setTimeout(function () {
            if (s.ws) clickLive('[data-icu-act="ws:' + s.ws + '"]');
            setTimeout(function () {
              if (s.tab) clickLive('[data-icu-act="tab:' + s.tab + '"]');
              setTimeout(cb, s.tab ? 240 : 140);
            }, s.ws ? 220 : 0);
          }, root.querySelector(".icu-v2-banner") ? 20 : 280);
          return;
        }
        // board step — if a patient workspace is open, return to the board first
        if (root.querySelector(".icu-v2-banner") && !firstVisible(".icu-v2-uhead", root)) { clickLive('.icu-v2-back,[data-icu-act="icuboard"]'); setTimeout(cb, 220); return; }
        setTimeout(cb, 20);
      },
      // Tap steps advance when the real outcome appears (patient opened, monitoring active, board back).
      tapWatch: function (s) { return !!firstVisible(s.doneSel || s.live, document.getElementById("icuRoot") || document); },
      finish: function (completed) { try { removeDemoPatient(); } catch (e) {} if (completed) { var st = getState(); st.icuTourDone = true; setState(st); } }
    };
  }

  // ---- demo patient (walked during the ICU tour) -------------------------------------------
  // Day one the ICU is empty (no Ward Sync / no patients / no vitals), so the tour seeds a clearly
  // marked "Test Patient" with realistic septic-shock vitals + labs, walks the REAL ICU UI on it,
  // and DELETES it the moment the tour ends.
  //
  // SAFETY — it can never reach the team: icu.js only upserts to Firestore when grpActive() && a
  // patient is open (icu.js:7338). We SUSPEND group mode (smd_icu_groups="0") for the tour and seed
  // ONLY the local unsaved buffer (never savePatient → never the roster or /api/cases). A recovery
  // record restores group mode + clears any leftover demo buffer if the tour is interrupted.
  var _demo = null;
  function icuApiReady() { return !!(window.ICU && ICU.state && ICU.reset && ICU.ingestMonitor && ICU.ingestLabs && ICU.recompute); }
  function rnd(base, span) { try { return Math.round((base + Math.random() * span) * 10) / 10; } catch (e) { return base; } }
  function ri(base, span) { return Math.round(rnd(base, span)); }

  function seedDemoPatient() {
    if (!icuApiReady()) return false;
    try {
      _demo = { prevGroups: localStorage.getItem("smd_icu_groups"), savedState: null };
      localStorage.setItem("smd_icu_groups", "0");                                   // suspend group → no Firestore path
      localStorage.setItem("smd_tour_icu_demo", JSON.stringify({ prevGroups: _demo.prevGroups }));   // crash-recovery marker
      try { _demo.savedState = JSON.parse(JSON.stringify(ICU.state())); } catch (e) { _demo.savedState = null; }
      ICU.reset();
      var st = ICU.state();
      st.patient.name = "Test Patient"; st.patient.age = 58; st.patient.sex = "m"; st.patient.bed = "04";
      st.patient.diagnosis = "Septic shock: demo"; st.patient.weightKg = 70; st.patient.icuDay = 3;
      st.patient.mrn = "DEMO-TOUR"; st.patient.doctor = "Dr Test";                   // markers for purge
      try { st.patient._id = "demo_tour_" + Date.now(); } catch (e) {}
      // Septic-shock picture, randomised within critical bands so it lights every feature.
      ICU.ingestMonitor({ sbp: ri(74, 8), dbp: ri(42, 6), hr: ri(116, 14), rr: ri(24, 5), spo2: ri(88, 3), temp: rnd(38.6, 0.7), lactate: rnd(4.4, 2.2), uop: ri(12, 12), gcs: 13 });
      ICU.ingestLabs({ k: rnd(6.2, 0.7), na: ri(146, 5), cl: ri(108, 5), hco3: ri(14, 3), ca: rnd(1.85, 0.15), mg: rnd(0.55, 0.15), creat: rnd(2.3, 0.6), glu: ri(170, 40), hb: rnd(9, 1.2), plt: ri(85, 30), wbc: rnd(15.5, 4) });
      try { if (ICU.ingestInfusion) ICU.ingestInfusion({ drug: "Noradrenaline", dose: 0.18, unit: "mcg/kg/min", rateMlHr: 11, indication: "Septic shock" }); } catch (e) {}
      try { ICU.recompute(); } catch (e) {}
      return true;
    } catch (e) { _demo = null; return false; }
  }

  function removeDemoPatient() {
    if (!_demo) return;
    var d = _demo; _demo = null;
    try {
      if (icuApiReady()) {
        try { if (ICU.listPatients) (ICU.listPatients() || []).forEach(function (p) { if (p && (/^demo_tour_/.test(p.id || "") || p.name === "Test Patient")) { try { ICU.deletePatient(p.id); } catch (e) {} } }); } catch (e) {}
        try { ICU.reset(); } catch (e) {}
        try { if (d.savedState && ICU.update) ICU.update(d.savedState); } catch (e) {}   // restore the user's pre-tour buffer
        try { ICU.recompute(); } catch (e) {}
      }
    } catch (e) {}
    try { if (d.prevGroups == null) localStorage.removeItem("smd_icu_groups"); else localStorage.setItem("smd_icu_groups", d.prevGroups); } catch (e) {}
    try { localStorage.removeItem("smd_tour_icu_demo"); } catch (e) {}
  }

  // On load, if a prior tour was interrupted mid-demo: restore group mode and clear any leftover demo
  // buffer, so a fake patient can never linger and a real group unit can never stay silently off.
  function purgeStaleDemo() {
    var rec; try { rec = JSON.parse(localStorage.getItem("smd_tour_icu_demo") || "null"); } catch (e) { rec = null; }
    if (!rec) return;
    try { if (rec.prevGroups == null) localStorage.removeItem("smd_icu_groups"); else localStorage.setItem("smd_icu_groups", rec.prevGroups); } catch (e) {}
    try { localStorage.removeItem("smd_tour_icu_demo"); } catch (e) {}
    var tries = 0;
    (function clear() {
      if (icuApiReady()) {
        try { var st = ICU.state(); if (st && st.patient && (st.patient.mrn === "DEMO-TOUR" || st.patient.name === "Test Patient")) { ICU.reset(); ICU.recompute(); } } catch (e) {}
        try { if (ICU.listPatients) (ICU.listPatients() || []).forEach(function (p) { if (p && (/^demo_tour_/.test(p.id || "") || p.name === "Test Patient")) { try { ICU.deletePatient(p.id); } catch (e) {} } }); } catch (e) {}
        return;
      }
      if (++tries < 20) setTimeout(clear, 500);
    })();
  }

  // Tour the REAL ICU, walking a seeded demo patient. Suspend group + seed, open the board, wait for
  // the demo card, then spotlight live elements. The demo is removed in the controller's finish().
  function startIcuTour() {
    markLaunch(); hideResume(); hideTip();
    if (_startingIcu) return; _startingIcu = true;
    try { seedDemoPatient(); } catch (e) {}
    try { if (window.ICU && ICU.open) ICU.open(); else if (!liveIcuOpen()) { var t = firstVisible('[data-act="icu"]', document); if (t) t.click(); } } catch (e) {}
    try { if (window.ICU && ICU.recompute) ICU.recompute(); } catch (e) {}
    var waited = 0;
    (function wait() {
      var boardUp = liveIcuOpen() && (document.querySelector("#icuRoot .icu-v2-card") || document.querySelector("#icuRoot .icu-v2-uhead") || document.querySelector("#icuRoot .icu-v2-strip"));
      if (boardUp || waited >= 2000) { _startingIcu = false; startRun(icuController(assembleIcuSteps()), 0); return; }
      waited += 150; setTimeout(wait, 150);
    })();
  }

  // ---- WELCOME (first launch + replay) -----------------------------------------------------
  var _welEl = null, _selRole = null;
  function showWelcome(fromReplay) {
    injectCSS();
    if (!_welEl) { _welEl = document.createElement("div"); _welEl.className = "smdt-wel"; document.body.appendChild(_welEl); }
    _selRole = null;
    var roles = ROLES.map(function (r) { return '<button class="smdt-role" data-role="' + r.id + '">' + (r.icon ? obIco(r.icon) + " " : "") + esc(r.label) + "</button>"; }).join("");
    _welEl.innerHTML =
      '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center">' +
        '<div class="smdt-wel-ic"><img src="/mark-white.png" alt="StewardMD"></div>' +
        '<div class="smdt-wel-brand">Steward<b>MD</b></div>' +
        '<div class="smdt-wel-h">Welcome, Doctor.</div>' +
        '<p class="smdt-wel-p">Let’s take two minutes to get you comfortable. First, which best describes you? We’ll tailor the tour.</p>' +
        '<div class="smdt-roles">' + roles + "</div>" +
      "</div>" +
      '<button class="smdt-wel-cta" data-w="start">Start the guided tour  →</button>' +
      '<button class="smdt-wel-skip" data-w="skip">Skip: I’ll explore on my own</button>';
    _welEl.style.display = "flex";
    _welEl.onclick = function (e) {
      var role = e.target.closest && e.target.closest("[data-role]");
      if (role) { _selRole = role.getAttribute("data-role"); try { localStorage.setItem("smd_tour_role", _selRole); } catch (x) {} var all = _welEl.querySelectorAll(".smdt-role"); for (var i = 0; i < all.length; i++) all[i].classList.remove("on"); role.classList.add("on"); return; }
      var w = e.target.closest && e.target.closest("[data-w]"); if (!w) return;
      var act = w.getAttribute("data-w");
      hideWelcome();
      // The particle story (onboard-story.js, flag smd_onboard_story, default OFF) plays first, once per device.
      // A finished story (not Skip) hands over to a renal dose on an example patient first (owner 2026-11-28).
      if (act === "start") { var ST = window.SMD_STORY; if (ST && ST.enabled() && !ST.seen("clinician")) ST.play("clinician").then(function (r) { return r && r.done && ST.demoDose ? ST.demoDose() : null; }).then(function () { startAppTour(); }); else startAppTour(); }
      else { var s = getState(); s.skippedCount = (s.skippedCount || 0) + 1; setState(s); toast("You can replay tours from Menu → About & Help"); emit("skipped", { tour: "welcome" }); }
    };
    emit("started", { tour: "welcome", replay: !!fromReplay });
  }
  function hideWelcome() { if (_welEl) { _welEl.style.display = "none"; _welEl.onclick = null; } }

  // ---- resume pill -------------------------------------------------------------------------
  var _pausedAt = null, _resumeEl = null;
  function showResume() {
    if (!_pausedAt) return; injectCSS();
    try { if (getState().resumeDismissed) return; } catch (e) {}   // stays gone once dismissed
    if (!_resumeEl) {
      _resumeEl = document.createElement("div"); _resumeEl.className = "smdt-resume"; _resumeEl.setAttribute("role", "group"); _resumeEl.setAttribute("aria-label", "Resume tour"); document.body.appendChild(_resumeEl);
      _resumeEl.onclick = function (e) {
        if (e && e.target && e.target.closest && e.target.closest("[data-resume-x]")) { dismissResume(); return; }
        resumeTour();
      };
    }
    _resumeEl.innerHTML = '<button class="smdt-resume-go" type="button"><span>' + obIco("play") + '</span><span>Resume tour</span></button>' +
      '<button class="smdt-resume-x" type="button" data-resume-x aria-label="Dismiss tour">' + obIco("close") + '</button>';
    _resumeEl.style.display = "flex";
  }
  function hideResume() { if (_resumeEl) _resumeEl.style.display = "none"; }
  function dismissResume() { _pausedAt = null; hideResume(); try { var s = getState(); s.resumeDismissed = true; setState(s); } catch (e) {} }
  function resumeTour() { if (!_pausedAt) return; var p = _pausedAt; _pausedAt = null; hideResume(); if (p.tour === "icu") startIcuTour(); else startAppTour(); }

  // ---- contextual ICU tip ------------------------------------------------------------------
  var _tipEl = null, _tipWired = false;
  function icuTipSeen() { var s = getState(); return !!(s.icuTipSeen || s.icuTourDone); }
  function showIcuTip() {
    if (!flagOn() || icuTipSeen()) return;
    if (_run) return;   // not during a tour
    injectCSS();
    var s = getState(); s.icuTipSeen = true; setState(s);
    if (!_tipEl) { _tipEl = document.createElement("div"); _tipEl.className = "smdt-tip"; _tipEl.setAttribute("role", "dialog"); _tipEl.setAttribute("aria-label", "ICU tour tip"); document.body.appendChild(_tipEl); }
    _tipEl.innerHTML =
      '<div class="smdt-tip-row"><span class="i">' + obIco("heart") + '</span><div><div class="smdt-tip-t">New to the ICU dashboard?</div><div class="smdt-tip-x">Take a 2-minute guided walkthrough of the full clinical workflow.</div></div></div>' +
      '<div class="smdt-tip-btns"><button class="smdt-tip-b gho" data-tt="no">Not now</button><button class="smdt-tip-b pri" data-tt="go">Start the ICU tour</button></div>';
    _tipEl.style.display = "block";
    _tipEl.onclick = function (e) { var b = e.target.closest && e.target.closest("[data-tt]"); if (!b) return; hideTip(); if (b.getAttribute("data-tt") === "go") startIcuTour(); };
  }
  function hideTip() { if (_tipEl) { _tipEl.style.display = "none"; _tipEl.onclick = null; } }
  function watchIcuTip() {
    // First time the live ICU board opens (outside a tour), offer the ICU tour.
    var last = false;
    setInterval(function () {
      if (document.hidden) return;
      if (!flagOn()) return;
      var open = liveIcuOpen();
      if (open && !last && !_run && !icuTipSeen()) { setTimeout(function () { if (liveIcuOpen() && !_run) showIcuTip(); }, 700); }
      if (!open) hideTip();
      last = open;
    }, 700);
  }

  // ---- toast -------------------------------------------------------------------------------
  var _toastEl = null, _toastT = null;
  function toast(msg) {
    injectCSS();
    if (!_toastEl) { _toastEl = document.createElement("div"); _toastEl.className = "smdt-toast"; document.body.appendChild(_toastEl); }
    _toastEl.textContent = msg; _toastEl.classList.add("on");
    clearTimeout(_toastT); _toastT = setTimeout(function () { _toastEl.classList.remove("on"); }, 1800);
  }

  // ---- replay centre -----------------------------------------------------------------------
  var _replayEl = null;
  function openReplay() {
    injectCSS();
    if (!_replayEl) { _replayEl = document.createElement("div"); _replayEl.className = "smdt-replay"; _replayEl.setAttribute("role", "dialog"); _replayEl.setAttribute("aria-label", "Guided tours"); document.body.appendChild(_replayEl); }
    function card(emoji, name, sub, tour) { return '<div class="smdt-rp-card"><span class="e">' + emoji + '</span><div class="m"><div class="n">' + esc(name) + '</div><div class="s">' + esc(sub) + '</div></div><button class="smdt-rp-go" data-rp="' + tour + '">Replay</button></div>'; }
    // BUG (2026-08-22, WhatsApp report): a "MODULE TOURS" section listed Clinical Reasoning and
    // Calculators as "Coming soon" - both are live, mature modules (405 validated calculators; the
    // main reasoning engine), so the tag just read as stale/broken. Dropped until real tours for
    // them are built, rather than advertise a module tour that will never arrive.
    _replayEl.innerHTML =
      '<div class="smdt-rp-head"><h2>About &amp; Help</h2><button class="smdt-rp-x" data-rp="close" aria-label="Close">' + obIco("close") + '</button></div>' +
      '<div class="smdt-rp-body">' +
        '<div class="smdt-rp-h">Guided tours</div><p class="smdt-rp-p">Replay any walkthrough at your own pace. Nothing you’ve entered is changed.</p>' +
        '<div class="smdt-rp-list">' +
          card(obIco("info"), "First-launch welcome", "Role pick & warm intro · 30s", "welcome") +
          card(obIco("grid"), "App overview", "Find your way around home · 1 min", "app") +
          card(obIco("heart"), "ICU Dashboard", "The full clinical workflow · 2 min", "icu") +
        "</div>" +
        guideCardsHTML() +
      "</div>";
    _replayEl.style.display = "flex";
    _replayEl.onclick = function (e) {
      var b = e.target.closest && e.target.closest("[data-rp]"); if (!b) return;
      var v = b.getAttribute("data-rp"); closeReplay();
      if (v === "welcome") showWelcome(true);
      else if (v === "app") startAppTour();
      else if (v === "icu") startIcuTour();
      else if (v && v.indexOf("guide:") === 0) startGuide(v.slice(6));
    };
  }
  function closeReplay() { if (_replayEl) { _replayEl.style.display = "none"; _replayEl.onclick = null; } }

  // ---- launch bookkeeping + auto trigger ---------------------------------------------------
  function markLaunch() { var s = getState(); s.launchCount = (s.launchCount || 0) + 1; setState(s); }

  // Blocking pre-home gates (kept structurally stable — a harness extracts gateUp()/homeForeground()).
  function gateUp() {
    var ids = ["accountGate", "introPoster", "verifyGate", "splash", "smdBootSplash", "smdOb2Pre"];
    for (var i = 0; i < ids.length; i++) { var el = document.getElementById(ids[i]); if (el && visible(el)) return true; }
    return false;
  }
  function entered() {
    try {
      if (window.SMD_ACCOUNT && typeof SMD_ACCOUNT.profile === "function") {
        var p = SMD_ACCOUNT.profile() || {};
        return p.signedIn === true || p.isGuest === true || (p.type != null && p.type !== "");
      }
    } catch (e) {}
    return null;
  }
  function appOverlayUp() {
    var sels = ["#icuRoot.on", "#ghisPanel.open", "#mcOverlay.on", "#mdOverlay.on", "#miOverlay.on", "#abgOverlay.on", "#eceOverlay.on", "#sbDrawer.open"];
    for (var i = 0; i < sels.length; i++) { var el = document.querySelector(sels[i]); if (el && visible(el)) return true; }
    return false;
  }
  function homeIsTopmost(h) {
    try {
      var el = document.elementFromPoint(Math.round(window.innerWidth / 2), Math.round(window.innerHeight * 0.45));
      return !el || h.contains(el);
    } catch (e) { return true; }
  }
  function homeForeground() {
    var h = document.getElementById("homeV2");
    if (!h || !visible(h) || !h.classList.contains("on")) return false;
    if (gateUp() || appOverlayUp()) return false;
    if (entered() === false) return false;
    if (!homeIsTopmost(h)) return false;
    return true;
  }
  var _arming = false, _sessionShown = false;
  function maybeAuto() {
    if (_sessionShown || _arming || _welEl && _welEl.style.display === "flex") return;
    if (!shouldAuto()) return;
    if (!homeForeground()) return;
    // Onboarding v2 (onboard-v2.js): wait for the server's A/B arm, then either run the six-step flow
    // in place of the welcome role picker, or carry on exactly as before.
    var OB2 = window.SMD_OB2;
    if (OB2 && OB2.pending()) return;   // watch() calls back every 500 ms
    _arming = true;
    setTimeout(function () {
      _arming = false;
      if (_sessionShown || !shouldAuto() || !homeForeground()) return;
      _sessionShown = true;
      var O = window.SMD_OB2;
      // Owner, 2026-12-18: the full-screen welcome (welcome-hero.js) shows here, once per account, right after
      // sign-up. Get started carries on below exactly as before; Skip goes straight to Home.
      if (O && O.welcomeAfter && O.welcomeAfter(function (skipped) { if (!skipped) firstRun(O); })) return;
      firstRun(O);
    }, 650);
  }
  function firstRun(O) {
      if (O && O.shouldRun()) {
        O.run().then(function (r) { if (!(r && r.inPrep)) setTimeout(function () { try { startAppTour(); } catch (e) {} }, 400); });
        return;
      }
      // Tapped "Sign in" in the pre-sign-in onboarding (an existing account on a reinstalled or signed-out
      // phone): they know the app, so no welcome and no tour. Marked done for this account.
      if (O && O.returning && O.returning()) {
        try { var st = getState(); st.completedVersion = TOUR_VERSION; st.lastCompletedAt = new Date().toISOString(); setState(st); localStorage.removeItem("smd_ob2_returning"); } catch (e) {}
        return;
      }
      // Finished v2 on this device: the role was asked there, so go straight to the tour.
      if (O && O.doneHere()) { try { startAppTour(); } catch (e) {} return; }
      try { showWelcome(false); } catch (e) {}
  }
  function watch() {
    var tries = 0;
    var iv = setInterval(function () {
      if (_sessionShown || !shouldAuto()) { clearInterval(iv); return; }
      if (homeForeground()) { maybeAuto(); return; }
      if (gateUp() || entered() === false) tries = 0;
      else if (++tries > 80) clearInterval(iv);
    }, 500);
  }

  // Retire the legacy one-time ICU coach so it never competes with the new tour/tip — but only
  // while the new tour is enabled, so a flag-OFF app is byte-for-byte unchanged.
  function retireLegacyCoach() {
    if (!flagOn()) return;
    try { if (localStorage.getItem("stewardmd_icu_seen") !== "1") localStorage.setItem("stewardmd_icu_seen", "1"); } catch (e) {}
  }

  // ---- FEATURE GUIDES (2026-09-19) --------------------------------------------------------
  // Owner: "the guide should run on the screen, like the app tours". Eight walkthroughs on the same
  // spotlight engine as the App / ICU tours, one per module group, that OPEN the real screens
  // (Hospital sheet, MaiK, Calculators, Drugs, the sidebar, More) and spotlight the real controls.
  // Every step is optional: a control that is not on this build (a gated module, a hidden tile)
  // is skipped, never shown as a coach-mark over nothing. `screen` tells the controller where the
  // control lives; gotoScreen() closes whatever is open and opens that screen before the step paints.
  // Copy rule: no em-dash (CLAUDE.md). Nothing here changes app state beyond opening/closing screens.
  var GUIDES = [
    { id: "home", icon: "grid", name: "Home and navigation", sub: "Where everything starts · 1 min", steps: [
      { screen: "home", sel: '[data-act="startcase"],.rnav-qa', title: "Start a case", body: "Tap Start case to open a structured clinical decision: findings in, differential and management out. Everything you save lands in My Cases." },
      { screen: "home", sel: '[data-act="reasoning"]', title: "Dx Patient: the live differential", body: "Dx Patient is the reasoning engine. Add findings and watch the differential re-rank as you go. It works offline." },
      { screen: "home", sel: '[data-act="search"]', title: "One search for everything", body: "Search syndromes, drugs, calculators and tools from one box and jump straight to the matching screen." },
      { screen: "home", sel: '[data-act="cases"]', title: "My Cases", body: "Every assessment you saved, reopened with all findings and the full recommendation restored. Cases sync across devices on Pro." },
      { screen: "home", sel: '[data-act="askai"]', title: "MaiK, your AI resident", body: "The centre button opens MaiK. Ask the case, dictate a note, attach an image. Named scores open their calculator for free." },
      { screen: "home", sel: '[data-act="hospital"]', title: "Hospital: the patient hub", body: "ICU and Ward, Ward Sync, OPD Queue, FollowCare, Prescription and Connect all live under Hospital." },
      { screen: "home", sel: '[data-act="notifications"]', title: "Alerts", body: "Lab Watch results, referrals, unit activity and updates arrive here. Allow notifications the first time the app asks." },
      { screen: "home", sel: '[data-act="menu"]', title: "The sidebar", body: "Your profile, Guidelines, Subscription, AI Usage, Settings, Help & Support, this tour and the legal pages. Something not working? Shake your phone to report it." },
      { screen: "home", sel: '[data-act="more"]', title: "More", body: "NMC eLOGBook, Open shared case, Search Medical Register, AgentConnect and Connect patient. Profile, Subscription, Settings and help are in the sidebar." },
      { screen: "home", sel: '[data-act="theme"]', title: "Dark or light", body: "Tap the sun or moon to switch. Appearance and fonts live in Settings; the choice is remembered." }
    ] },
    { id: "reasoning", icon: "brain", name: "Clinical reasoning", sub: "Differential, syndromes, antibiogram · 1 min", steps: [
      { screen: "dx", sel: "#dxAddNew", title: "Reason from the bedside", body: "Add General findings, pick the involved system, then its findings. The differential appears once three meaningful findings are in (or one highly specific one)." },
      { screen: "dx", sel: "#dxAddNew", title: "Read a card like a consultant", body: "Infectious and Non-infectious cards, each with a Clinical Confidence Score. Expand one for Supporting, Contradictory and Missing findings, red flags and investigations. It is weighted evidence, not a probability." },
      { screen: "dx", sel: "#dxImportPt", title: "Import the patient", body: "Pull labs, imaging and cultures from Ward Sync straight into the case, then add symptoms on top." },
      { screen: "home", sel: '[data-act="syndromes"]', title: "Syndromes", body: "Start from the syndrome instead: empiric to definitive therapy, likely organisms, coverage, dose, route, duration and de-escalation, with the hospital policy and AWaRe class on every drug." },
      { screen: "home", sel: '[data-act="antibiogram"]', title: "Antibiogram", body: "Local susceptibility by organism and specimen. The ICMR antibiogram is built in when no local one is loaded." },
      { screen: "home", sel: '[data-act="guidelines"]', title: "Guidelines and protocols", body: "Surviving Sepsis, IDSA, ICMR, WHO, GOLD, NICE and more, offline. Every recommendation in the app carries its reference badge." },
      { screen: "home", sel: null, title: "The antibiotic gate", cta: "Done", body: "Before any antibiotic is suggested the case is graded from Infection very likely to Non-infectious favoured. Antibiotics surface only when infection genuinely leads, with sepsis and febrile-neutropenia safety rules. StewardMD supports the decision; you make it." }
    ] },
    { id: "maik", icon: "spark", name: "MaiK AI", sub: "Ask, dictate, attach, review · 1 min", steps: [
      { screen: "maik", sel: "#maikQ", title: "Ask the case", body: "Type a plain-language question. With a case open MaiK reads it. Name a score (HACOR, CURB-65, qSOFA) and the calculator opens instead of a model answer: zero tokens." },
      { screen: "maik", sel: "#maikSend", title: "Send", body: "Answers are grounded in the StewardMD Knowledge Base with the citation beside the claim. Chips under an answer open the calculator, the Drug Index or a follow-up." },
      { screen: "maik", sel: "#maikMic", title: "Dictate: MaiK Scribe", body: "Hold the microphone and speak the history and examination. A structured note comes back to review, edit and sign. Read every line before it enters the record." },
      { screen: "maik", sel: "#maikImg,#maikExtract", title: "Attach an image", body: "With an on-device model loaded a camera button appears here: photograph an ECG, a chest film, a fundus or a lesion and ask about it. Imaging AI is decision support: it never makes the diagnosis." },
      { screen: "maik", sel: "#maikResearch", title: "Evidence Review", body: "A cited answer on a management question, references listed, each one openable to the reference passage." },
      { screen: "maik", sel: "#maikExtract", title: "Extract findings", body: "Turn a pasted vignette or a dictated history into structured findings for the reasoning engine." },
      { screen: "maik", sel: "#maikNew,#maikMenu", title: "Threads", body: "Start a new thread for a new patient; earlier threads stay in the side list. Free accounts have a monthly AI allowance; Pro removes the cap." }
    ] },
    { id: "drugs", icon: "pills", name: "Drugs and prescribing", sub: "Database, interactions, dosing, Rx · 1 min", steps: [
      { screen: "drugs", sel: '[data-mi="db"]', title: "Drug Database", body: "Brands, doses, spectrum and cautions, offline. Renal, hepatic and QT flags appear on advice." },
      { screen: "drugs", sel: '[data-mi="ix"]', title: "Interaction Checker", body: "Add two or more drugs and read the interactions with severity and what to do. Scan-Meds can fill this list from a photo of the strips." },
      { screen: "dosing", sel: '[data-mi="ins"]', title: "Insulin", body: "Bolus, correction and basal dosing, sliding scales, a regimen library and conversions. Ask MaiK inside it to fill the form; it never answers the dose for you." },
      { screen: "dosing", sel: '[data-mi="ely"]', title: "Electrolyte correction", body: "Sodium, potassium, calcium, magnesium and phosphate correction with the ICU rates and the safety limits shown." },
      { screen: "hospital", sel: '[data-mi="rx"]', title: "Prescription: Create", body: "Database-driven dosing and a clean printable prescription, exported as PDF or image. Requires a verified registration." },
      { screen: "hospital", sel: '[data-mi="rxverify"]', title: "Prescription: Verify", body: "Check a prescription written elsewhere for interactions and dose ranges. Anyone can verify; only verified doctors can create." }
    ] },
    { id: "calculators", icon: "calc", name: "Calculators", sub: "Hundreds of scores, by name · 30s", steps: [
      { screen: "calc", sel: "#mcSearch", title: "Search by name", body: "CURB-65, HACOR, CrCl, MELD, CHA2DS2-VASc. Type the name; the calculator opens with its inputs, interpretation and citation." },
      { screen: "calc", sel: ".mc-cats", title: "Browse by category", body: "Swipe the category rail: cardiology, critical care, renal, hepatology, neurology and more." },
      { screen: "calc", sel: ".mc-list,.mc-body", title: "Fill and read", body: "Enter the values; the score, the band and the reference appear below. Age fields expect a plausible age and say so rather than returning a wrong number." },
      { screen: "calc", sel: null, title: "Ask MaiK by name", cta: "Done", body: "In MaiK, typing a score's name opens the same calculator and costs nothing. Related calculators also appear on diagnosis cards when they matter." }
    ] },
    { id: "hospital", icon: "hospital", name: "Hospital: ICU, Ward, clinic", sub: "Ward Sync, Lab Watch, OPD, FollowCare · 1 min", steps: [
      { screen: "hospital", sel: '[data-mi="icu"]', title: "ICU and Ward", body: "Critical care and inpatient boards shared with the team: MAP, lactate, urine output, drips, tasks, rounds and handover." },
      { screen: "hospital", sel: '[data-mi="ward"]', title: "Ward Sync and Lab Watch", body: "Your live inpatient list with labs and radiology from the hospital system. Tap Watch labs on an admission for an alert the moment a critical result lands, even with the app closed." },
      { screen: "hospital", sel: '[data-mi="opd"]', title: "OPD Queue", body: "Tokens, live wait times and a display board from any phone in the clinic. Use My Clinic for the visit note." },
      { screen: "hospital", sel: '[data-mi="followcare"]', title: "FollowCare", body: "Scheduled WhatsApp or SMS check-ins after discharge, escalated to you when a reply is worrying. It never changes a prescription, never diagnoses and never stops a medicine." },
      { screen: "hospital", sel: '[data-mi="oncotree"]', title: "OncoTree", body: "Walk the cancer pathway for the tumour type." },
      { screen: "hospital", sel: '[data-mi="protocol"]', title: "Protocol", body: "Assign a treatment protocol to a patient and track the cycles." },
      { screen: "hospital", sel: '[data-mi="connect"]', title: "Connect", body: "Link the app to the hospital's system. Once linked, Ward Sync, lab orders and My Clinic work for that hospital." },
      { screen: "hospital", sel: null, title: "Take the ICU walkthrough", cta: "Start ICU tour", then: "icu", body: "The ICU tour opens the real dashboard on a demo patient and walks board, patient, monitoring, rounds and handover end to end." }
    ] },
    { id: "imaging", icon: "scan", name: "Imaging AI and learning", sub: "KardiQ X, ThoreX, FundX, SknX, CliniX, SURGX, Logbook · 1 min", steps: [
      { screen: "sidebar", sel: '[data-sbr-act="settings"]', title: "Settings, then Experimental Features", body: "These modules live under Settings (sidebar, then Settings): CliniX for students and SURGX for surgeons. Each is decision support under clinical evaluation." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="kardiox"]', title: "KardiQ X: the ECG", body: "Photograph the 12-lead flat and in good light. Rhythm, intervals and the STEMI question, with the confidence shown. Treat a flag as a prompt to look, not a result to act on." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="thorex"]', title: "ThoreX: the chest film", body: "On-device chest radiograph interpretation: consolidation, effusion, pneumothorax, cardiomegaly, flagged for your review." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="fundx"]', title: "FundX: the retina", body: "Smartphone fundus imaging support with retinal red flags and referral advice." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="sknx"]', title: "SknX: the lesion", body: "A lesion photo with a scale reference, a short history, and a differential with the next step." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="clinix"]', title: "CliniX for students", body: "Clinical learning and bedside skills, step by step. Content is pending release sign-off; treat it as draft." },
      { screen: "sidebar-exp", sel: '[data-sbr-tg="surgx"]', title: "SURGX for surgeons", body: "Notes, protocols, procedures, evidence and a case mentor. Notes are encrypted on this device and never leave it; export before you reinstall." },
      { screen: "more", sel: '[data-mi="pglog"]', title: "NMC eLOGBook", body: "The PG digital logbook under PGMER-2023: log cases as they happen, submit the week, your guide authenticates monthly, export in the council's format." }
    ] },
    { id: "account", icon: "user", name: "Account and settings", sub: "Verification, Pro, alerts, help · 1 min", steps: [
      { screen: "sidebar", sel: '#smdSbAccount', title: "Profile and StewardMD ID", body: "Your permanent SMD-XXXXXX handle, the registration status and your professional details. Colleagues add you to a unit by this ID." },
      { screen: "sidebar", sel: '#smdSbAccount', title: "Verification", body: "Upload the NMC or State Medical Council certificate, or the registration number with a photo ID. Verified doctors unlock prescribing and get Pro free for 7 days. Your mobile number is verified by a WhatsApp code, SMS as backup." },
      { screen: "sidebar", sel: '[data-sbr-act="subscription"]', title: "Subscription", body: "Trainee, Co-Resident, Pro, Physician and yearly plans, quoted per day. The clinical engine, calculators, drugs and reference stay free forever." },
      { screen: "sidebar", sel: '[data-sbr-act="aiusage"]', title: "AI Usage", body: "MaiK tokens used today, the remaining allowance and the top-up packs." },
      { screen: "sidebar", sel: '[data-sbr-act="settings"]', title: "Settings", body: "Notifications (choose what reaches you; critical and overdue alerts always come through), Appearance and Theme (font size, density, auto-fit, and typefaces such as Atkinson Hyperlegible and Lexend), AI and advanced options, all in one place." },
      { screen: "sidebar", sel: '[data-sbr-act="help"]', title: "Help and support", body: "Contact the team and track your requests. Feature news email can be switched off with the Unsubscribe button in any such email; account notices always arrive." },
      { screen: "sidebar", sel: '[data-sbr-act="disclaimer"]', title: "The rules the app follows", body: "Clinical decision support and an educational aid: verify every dose and recommendation against the primary reference. No confirmed diagnoses. Patient details never leave the device in notifications, SMS or logs." }
    ] }
  ];

  // ---- HANDS-ON DEMO (2026-09-21) ---------------------------------------------------------
  // Owner: "guide the user thru a demo like make him use a start a case and see diagnosis of
  // meningitis how it shows diagnosis, stewardship console clinical reasoning everything in a demo
  // to be made step by step by the user so he learns after one learn. All should be interactive."
  //
  // Every step here is a TAP step the student performs on the real app; the card only moves on
  // when the outcome exists (done()). Nothing is simulated: the findings go into the real Dx
  // workspace, the real engine ranks them, the real stewardship page opens. The demo case is
  // cleared when the tour ends and the student's own findings, if any were open, are put back.
  var _demoSaved = null, _demoShell = false;
  function dxHas(k) { try { return !!(window.DX && DX._state && DX._state.f && DX._state.f[k]); } catch (e) { return false; } }
  function dxCardOpen() { return document.querySelector("#dxOverlay #dxCols .dx-card.inf.open"); }
  function stewardCard(num) {
    var cards = document.querySelectorAll("#outputArea .card");
    for (var i = 0; i < cards.length; i++) {
      var n = cards[i].querySelector("h2 .num");
      if (n && n.textContent.trim() === num) return cards[i];
    }
    return null;
  }
  function findingStep(key, label, title, body) {
    return { screen: "dx", sel: "#dxSearch", kind: "tap", place: "bottom", title: title,
      tapHint: "Type " + label.toLowerCase() + ", then tap the result",
      body: body, done: function () { return dxHas(key); } };
  }
  var DEMO_GUIDE = { id: "demo", icon: "brain", name: "Hands-on: a case of meningitis", sub: "You do every step, on the real app · 3 min",
    start: function () {
      _demoShell = false;
      try { _demoSaved = (window.DX && DX._state && DX._state.f) ? Object.keys(DX._state.f) : []; if (_demoSaved.length && DX.reset) DX.reset(); } catch (e) { _demoSaved = null; }
    },
    finish: function () {
      try { if (window.DX && DX.reset) DX.reset(); } catch (e) {}
      try { if (_demoSaved && _demoSaved.length && window.DX && DX.addFindings) DX.addFindings(_demoSaved); } catch (e) {}
      _demoSaved = null;
      if (_demoShell || stewardOpen()) {
        try { var oa = document.getElementById("outputArea"); if (oa) oa.innerHTML = ""; } catch (e) {}
        try { var sh = document.querySelector(".shell"); if (sh) sh.style.display = "none"; } catch (e) {}
        try { window.__smdDxReturn = false; } catch (e) {}
        try { if (window.SMD_showHome) SMD_showHome(); } catch (e) {}
      }
      _demoShell = false;
    },
    steps: [
      { screen: "home", sel: '[data-act="reasoning"]', kind: "tap", tapHint: "Tap Dx Patient", title: "A patient walks in",
        body: "A 24-year-old with two days of fever and a headache, worse today, and he cannot bear the light. Let us reason it through together. Tap Dx Patient.",
        done: function () { return !!firstVisible("#dxAddNew", document); } },
      { screen: "home", find: function () { return document.getElementById("dxAddNew"); }, kind: "tap", tapHint: "Tap Add New Patient", title: "Start a new patient",
        body: "Add New Patient opens the reasoning workspace. Import the patient pulls labs and imaging from Ward Sync instead; not today.",
        done: dxOpen },
      findingStep("fever", "Fever", "Add the first finding", "Type fever in the search box and tap the Fever result. Every finding you add re-ranks the differential underneath."),
      findingStep("headache", "Headache", "Now the headache", "Type headache and tap the result. Two findings in; the engine still waits for a third before it commits to a ranking."),
      findingStep("neckStiffness", "Neck stiffness", "Neck stiffness", "Type neck and tap Neck stiffness. Three findings are enough for a first differential; the count on the Findings tab keeps score."),
      findingStep("photophobia", "Photophobia", "Photophobia", "Type photo and tap Photophobia. A highly specific finding moves the top card, and the gate, decisively."),
      { screen: "dx", sel: '[data-dx-jump="dxReview"]', kind: "tap", tapHint: "Tap Review differential", title: "Now review the differential",
        body: "Findings on one tab, the ranked differential on the other. Tap Review differential to see what the engine made of the four findings.",
        done: function () { var r = document.getElementById("dxReview"); return !!(r && !r.hidden); } },
      { screen: "dx", sel: "#dxGate .dx-gate-card", title: "The antibiotic gate",
        body: "Before any antibiotic is suggested, the case is graded. Fever with neck stiffness reads Infection very likely, so antibiotics may surface. A non-infectious picture keeps them out, however many drugs the app knows." },
      { screen: "dx", find: function () { return document.querySelector("#dxOverlay #dxCols .dx-card.inf .dx-row-head"); }, kind: "tap", tapHint: "Tap the top infectious card", title: "Bacterial meningitis leads",
        body: "The infectious column ranks acute bacterial meningitis first, with a Clinical Confidence Score. Tap the card to open it.",
        done: dxCardOpen },
      { screen: "dx", find: function () { return document.querySelector("#dxOverlay .dx-card.open .dx-detail"); }, title: "Read the card like a consultant",
        body: "Supporting findings, contradictory findings, and what is missing. The score is weighted evidence, not a probability; the missing findings are what to ask about next." },
      { screen: "dx", find: function () { return document.querySelector("#dxOverlay .dx-card.open .dx-select"); }, kind: "tap", tapHint: "Tap Open full stewardship page", title: "Commit to the diagnosis",
        body: "Selecting the diagnosis opens the stewardship console for this patient: pathogens, empiric therapy, coverage, duration, de-escalation and the guideline behind each line.",
        done: function () {
          if (!stewardOpen()) return false;
          _demoShell = true;
          try { var oa = document.getElementById("outputArea"); window.scrollTo({ top: oa.getBoundingClientRect().top + (window.scrollY || 0), behavior: "instant" }); } catch (e) {}
          return true;
        } },
      { screen: "steward", find: function () { return stewardCard("04"); }, title: "Probable pathogens",
        body: "Pneumococcus and meningococcus lead in the community; Listeria is added for the very young, the over-50s, pregnancy and the immunocompromised. The empiric regimen is built from this list." },
      { screen: "steward", find: function () { return stewardCard("05"); }, title: "Recommended empiric antibiotics",
        body: "Drug, dose, route, frequency and duration, each with the reason it is there, its AWaRe class and the hospital policy. Renal dosing appears when the case carries a creatinine." },
      { screen: "steward", find: function () { return stewardCard("07"); }, title: "The stewardship comment",
        body: "Why this diagnosis, why this drug, and what would change the plan. This is the paragraph a stewardship round asks for." },
      { screen: "steward", find: function () { return stewardCard("08"); }, title: "Investigations",
        body: "Blood cultures before the first dose, CSF when it is safe to obtain it, and the imaging rule that decides whether it is." },
      { screen: "steward", find: function () { return stewardCard("09"); }, title: "De-escalation plan",
        body: "The exit is planned on day one: narrow to the organism once cultures return, and the total duration by pathogen." },
      { screen: "steward", find: function () { return stewardCard("10"); }, title: "The evidence",
        body: "Every recommendation carries its reference. Open the reference to read the passage the line came from." },
      { screen: "steward", sel: null, title: "You just did the whole loop", cta: "Done",
        body: "Findings in, the gate, the ranked differential, a committed diagnosis and its stewardship plan. That is the loop for every patient. This demo case is cleared now; your own cases live in My Cases." }
    ] };
  GUIDES.unshift(DEMO_GUIDE);

  var _gScreen = null;
  function gHomeAct(act) {
    var b = firstPresent('[data-act="' + act + '"]', document.getElementById("homeV2") || document);
    if (b) { try { b.click(); return true; } catch (e) {} }
    return false;
  }
  function gCloseAll() {
    try { var s = document.getElementById("hvSheet"), sc = document.getElementById("hvScrim"); if (s) s.classList.remove("on"); if (sc) sc.classList.remove("on"); document.body.classList.remove("hv-sheet-open"); } catch (e) {}
    try { var mc = document.getElementById("maikClose"); if (mc && visible(mc)) mc.click(); } catch (e) {}
    try { if (window.MEDCALC && MEDCALC.close) MEDCALC.close(); } catch (e) {}
    try { var ovs = document.querySelectorAll(".sbr-set-ov"); for (var i = ovs.length - 1; i >= 0; i--) ovs[i].remove(); } catch (e) {}
    try { if (window.SB && SB.close) SB.close(); } catch (e) {}
    try { if (window.DX && DX.close && dxOpen()) DX.close(); } catch (e) {}
    _gScreen = null;
  }
  // Screens a student may have opened THEMSELVES during a hands-on step. gotoScreen() must not
  // close and re-open those: the tap was the point, and the state they built lives there.
  function dxOpen() { var o = document.getElementById("dxOverlay"); return !!(o && o.classList.contains("on")); }
  function stewardOpen() { var oa = document.getElementById("outputArea"); return !!(oa && oa.querySelector(".card") && !dxOpen()); }
  var SCREEN_OPEN = { dx: dxOpen, steward: stewardOpen };
  // Open the screen a step lives on. Same screen as the previous step: nothing moves.
  function gotoScreen(name, cb) {
    if (_gScreen === name) { cb(); return; }
    if (SCREEN_OPEN[name] && SCREEN_OPEN[name]()) { _gScreen = name; cb(); return; }
    var wasOpen = _gScreen != null;
    gCloseAll();
    setTimeout(function () {
      _gScreen = name;
      if (name === "home") { cb(); return; }
      if (name === "hospital") gHomeAct("hospital");
      else if (name === "drugs") gHomeAct("drugmenu");
      else if (name === "dosing") gHomeAct("dosing");
      else if (name === "more") gHomeAct("more");
      else if (name === "dx") gHomeAct("reasoning");
      else if (name === "steward") { /* only reachable by the student's own tap on "Open full stewardship page" */ }
      else if (name === "maik") { try { if (window.SMD_askMaik) SMD_askMaik(""); } catch (e) {} }
      else if (name === "calc") { try { if (window.MEDCALC && MEDCALC.openList) MEDCALC.openList(); } catch (e) {} }
      else if (name === "sidebar" || name === "sidebar-exp") {
        // The Experimental page is inside Settings, which now lives in More (not the sidebar): open the page directly.
        // Only the plain "sidebar" screen (RadioAnatome) still needs the drawer.
        if (name === "sidebar") { try { if (window.SB && SB.open) SB.open(); } catch (e) {} }
        // The Experimental Features page is a page inside Settings (sidebar-redesign.js): open
        // Settings from the drawer, then Experimental from Settings. Both stack as .sbr-set-ov.
        if (name === "sidebar-exp") setTimeout(function () {
          try { if (window.SMD_openSettings) SMD_openSettings(); } catch (e) {}
          setTimeout(function () { var x = firstPresent('.sbr-set-ov [data-sbr-act="experimental"]'); if (x) { try { x.click(); } catch (e) {} } }, 300);
        }, 260);
      }
      setTimeout(cb, name === "sidebar-exp" ? 1000 : 420);
    }, wasOpen ? 340 : 60);
  }
  function guideScope(s) {
    // "dx" is two places: the chooser sheet (Add New Patient / Import) until the workspace opens,
    // then the workspace overlay itself.
    if (s.screen === "dx") return dxOpen() ? document.getElementById("dxOverlay") : (document.getElementById("hvSheet") || document);
    if (s.screen === "steward") return document.getElementById("outputArea") || document;
    if (s.screen === "sidebar-exp") return document.querySelector(".sbr-exp-ov") || document.querySelector(".sbr-set-ov") || document.getElementById("sbDrawer") || document;
    if (s.screen === "sidebar") return document.getElementById("sbDrawer") || document;
    if (s.screen === "maik") return document.getElementById("maikSheet") || document;
    if (s.screen === "calc") return document.getElementById("mcOverlay") || document;
    if (s.screen === "hospital" || s.screen === "drugs" || s.screen === "dosing" || s.screen === "more" || s.screen === "dx") return document.getElementById("hvSheet") || document;
    return document.getElementById("homeV2") || document;
  }
  function guideController(g) {
    var steps = g.steps.map(function (s) { return (s.sel || s.find) ? Object.assign({ optional: true }, s) : s; });
    return {
      id: "guide:" + g.id, icon: obIco(g.icon), live: false, steps: steps,
      scope: function () { return document; },
      resolve: function (s) {
        if (s.find) { try { var el = s.find(); return (el && present(el)) ? el : null; } catch (e) { return null; } }
        return s.sel ? firstPresent(s.sel, guideScope(s)) : null;
      },
      enter: function (s, cb) { gotoScreen(s.screen || "home", cb); },
      // A hands-on step is done when its outcome exists, not when a particular node was clicked:
      // typing a finding and tapping its result, or adding it from the browse list, both count.
      tapWatch: function (s) { try { return !!(s.done && s.done()); } catch (e) { return false; } },
      onDomTap: function () { return false; },
      finish: function (completed) { try { if (g.finish) g.finish(completed); } catch (e) {} gCloseAll(); }
    };
  }
  function guideById(id) { for (var i = 0; i < GUIDES.length; i++) if (GUIDES[i].id === id) return GUIDES[i]; return null; }
  function startGuide(id) {
    var g = guideById(id); if (!g) { openReplay(); return; }
    markLaunch();
    try { if (g.start) g.start(); } catch (e) {}
    startRun(guideController(g), 0);
  }
  function guideCardsHTML() {
    var h = '<div class="smdt-rp-h">Feature guides</div><p class="smdt-rp-p">Each guide opens the real screens and points at the real controls. Skip any time; nothing you have entered is changed.</p><div class="smdt-rp-list">';
    for (var i = 0; i < GUIDES.length; i++) {
      var g = GUIDES[i];
      h += '<div class="smdt-rp-card"><span class="e">' + obIco(g.icon) + '</span><div class="m"><div class="n">' + esc(g.name) + '</div><div class="s">' + esc(g.sub) + '</div></div><button class="smdt-rp-go" data-rp="guide:' + esc(g.id) + '">Start</button></div>';
    }
    return h + "</div>";
  }

  // ---- public API --------------------------------------------------------------------------
  window.SMD_TOUR = {
    // start(id) — 'welcome' | 'app' | 'icu' | 'guide:<id>'. Any other value (incl. legacy {replay:true}) opens the chooser.
    start: function (opts) {
      try {
        var id = typeof opts === "string" ? opts : (opts && opts.tour);
        if (id === "welcome") return showWelcome(true);
        if (id === "app") return startAppTour();
        if (id === "icu") return startIcuTour();
        if (id && String(id).indexOf("guide:") === 0) return startGuide(String(id).slice(6));
        return openReplay();
      } catch (e) {}
    },
    replay: openReplay,
    welcome: function () { try { showWelcome(true); } catch (e) {} },
    app: function () { try { startAppTour(); } catch (e) {} },
    icu: function () { try { startIcuTour(); } catch (e) {} },
    // Feature guides (2026-09-19): guide(id) starts one; guides() lists { id, name, sub, steps }.
    guide: function (id) { try { startGuide(id); } catch (e) {} },
    guides: function () { return GUIDES.map(function (g) { return { id: g.id, name: g.name, sub: g.sub, steps: g.steps.length }; }); },
    maybeAuto: maybeAuto,
    reset: function () { try { localStorage.removeItem(skey()); } catch (e) {} },
    version: TOUR_VERSION
  };

  function boot() { purgeStaleDemo(); retireLegacyCoach(); watch(); watchIcuTip(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
