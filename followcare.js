/* StewardMD · FollowCare AI — doctor-facing in-app module (Phase 1).
 *
 * The clinician surface: enroll a discharged patient onto a recovery pathway (generates the patient's
 * login-free portal link), then watch the recovery board — episodes sorted by escalation, each with its
 * check-in timeline. It NEVER diagnoses, NEVER changes therapy; it only surfaces the deterministic engine's
 * signal so the doctor decides. Talks only to /api/followcare/* (server owns every clinical decision).
 *
 * Buildless IIFE: exposes window.FollowCare (+ module.exports for node tests). The pure view-model layer
 * (validation, escalation metadata, sorting, relative time) is unit-tested; the render layer mounts a
 * self-contained scoped overlay so it never depends on home.js internals. Gated by smd_followcare (OFF).
 */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;
  var BASE = "/api/followcare";

  // ---- flags ----
  function enabled() { try { return !!(G.SMD_FOLLOWCARE_FLAGS && G.SMD_FOLLOWCARE_FLAGS.on()); } catch (e) { return false; } }

  // ---- pure view-model layer (testable) ----------------------------------------------------
  var ESC = {
    // U+FE0E = text presentation. Without it iOS renders a bare U+26A0 as the colour emoji, so the
    // most severe badge in a clinical list picks up a yellow-and-black glyph that fights its own
    // red styling and matches nothing else in the app.
    red:    { label: "Urgent", rank: 3, color: "#b3261e", bg: "#fdeceb", icon: "\u26a0\ufe0e" },
    orange: { label: "Review", rank: 2, color: "#8a5a00", bg: "#fdf1dc", icon: "●" },
    yellow: { label: "Watch",  rank: 1, color: "#8a6d00", bg: "#fbf6e0", icon: "○" },
    green:  { label: "On track", rank: 0, color: "#127a52", bg: "#e7f6ee", icon: "✓" },
    "":     { label: "Pending", rank: -1, color: "#5a7184", bg: "#eef2f4", icon: "…" }
  };
  function escalationMeta(level) { return ESC[level] || ESC[""]; }

  var STATUS = {
    active: "Active", escalated: "Needs review", recovered: "Recovered", closed: "Closed"
  };
  function statusMeta(s) { return STATUS[s] || s || "Active"; }

  // Validate the enroll form. Returns { ok, errors:{field:msg}, value } — pure, no I/O.
  function validateEnroll(input, pathwaysApi) {
    input = input || {};
    var errors = {};
    var PW = pathwaysApi || G.FollowCarePathways;
    if (!input.pathwayId || !(PW && PW.get(input.pathwayId))) errors.pathwayId = "Choose a recovery pathway.";
    var digits = String(input.phone || "").replace(/[^\d]/g, "");
    if (digits.length < 10) errors.phone = "Enter a valid mobile number.";
    if (input.name != null && String(input.name).length > 120) errors.name = "Name is too long.";
    var dischargeMs = input.dischargeMs != null ? Number(input.dischargeMs) : NaN;
    if (input.dischargeMs != null && !isFinite(dischargeMs)) errors.dischargeMs = "Invalid discharge date.";
    var firstFollowupMs = input.firstFollowupMs != null ? Number(input.firstFollowupMs) : NaN;   // optional doctor-set first check-in
    var ok = Object.keys(errors).length === 0;
    return {
      ok: ok, errors: errors,
      value: ok ? {
        pathwayId: input.pathwayId, phone: digits, name: (input.name || "").trim() || undefined,
        mrn: (input.mrn || "").trim() || undefined,
        dischargeMs: isFinite(dischargeMs) ? dischargeMs : undefined,
        firstFollowupMs: isFinite(firstFollowupMs) ? firstFollowupMs : undefined,
        lang: input.lang || "en", tz: input.tz || undefined
      } : null
    };
  }

  // Sort episodes: worst escalation first, then soonest due, then most recent discharge.
  function sortEpisodes(list) {
    return (list || []).slice().sort(function (a, b) {
      var ra = escalationMeta(a.escalation).rank, rb = escalationMeta(b.escalation).rank;
      if (rb !== ra) return rb - ra;
      var na = a.nextDueMs || Infinity, nb = b.nextDueMs || Infinity;
      if (na !== nb) return na - nb;
      return (b.dischargeMs || 0) - (a.dischargeMs || 0);
    });
  }

  // Compact relative time ("in 2d", "3h ago", "today"). nowMs injectable for tests.
  function fmtWhen(ms, nowMs) {
    if (!ms) return "—";
    nowMs = nowMs || (G.Date && Date.now ? Date.now() : 0);
    var diff = ms - nowMs, day = 86400000, ad = Math.abs(diff);
    if (ad < 3600000) return "now";
    if (ad < day) { var h = Math.round(ad / 3600000); return diff >= 0 ? "in " + h + "h" : h + "h ago"; }
    var d = Math.round(ad / day);
    if (d === 0) return "today";
    return diff >= 0 ? "in " + d + "d" : d + "d ago";
  }

  function counts(list) {
    var c = { red: 0, orange: 0, yellow: 0, green: 0, total: 0 };
    (list || []).forEach(function (e) { c.total++; if (c[e.escalation] != null) c[e.escalation]++; });
    return c;
  }

  // ---- API client -------------------------------------------------------------------------
  function idToken() {
    try { var u = G.firebase && firebase.auth && firebase.auth().currentUser; if (u && u.getIdToken) return u.getIdToken().catch(function () { return null; }); } catch (e) {}
    return Promise.resolve(null);
  }
  function hdr(tok) { var h = { "Content-Type": "application/json" }; if (tok) h.Authorization = "Bearer " + tok; return h; }
  function req(method, path, body) {
    return idToken().then(function (tok) {
      var opts = { method: method, headers: hdr(tok) };
      if (body) opts.body = JSON.stringify(body);
      return (G.fetch)(BASE + path, opts).then(function (r) {
        return r.json().then(function (j) { return { status: r.status, body: j }; }, function () { return { status: r.status, body: {} }; });
      });
    });
  }
  var API = {
    pathways: function () { return req("GET", "/pathways"); },
    hospitalGet: function () { return req("GET", "/hospital"); },
    hospitalSet: function (info) { return req("POST", "/hospital", info); },
    hospitalMembers: function (hospitalId) { return req("GET", "/hospital-members?hospitalId=" + encodeURIComponent(hospitalId)); },
    hospitalMemberAdd: function (payload) { return req("POST", "/hospital-members", payload); },
    hospitalMemberRemove: function (hospitalId, memberUid) { return req("POST", "/hospital-members", { hospitalId: hospitalId, memberUid: memberUid, remove: true }); },
    enroll: function (payload) { return req("POST", "/enroll", payload); },
    episodes: function () { return req("GET", "/episodes"); },
    episode: function (id) { return req("GET", "/episode?id=" + encodeURIComponent(id)); },
    revoke: function (episodeId) { return req("POST", "/revoke", { episodeId: episodeId }); },
    ack: function (episodeId) { return req("POST", "/ack", { episodeId: episodeId }); },
    erase: function (episodeId) { return req("POST", "/erase", { episodeId: episodeId }); },
    ready: function () { return req("GET", "/ready"); },
    // Doctor Action Center
    action: function (payload) { return req("POST", "/action", payload); },
    comms: function (episodeId) { return req("GET", "/comms?id=" + encodeURIComponent(episodeId)); },
    draft: function (episodeId, kind) { return req("POST", "/draft", { episodeId: episodeId, kind: kind }); },
    // AI Voice Fallback (flag smd_followcare_voice)
    queueCall: function (episodeId) { return req("POST", "/voice/call", { episodeId: episodeId }); },
    voiceSettingsGet: function () { return req("GET", "/voice/settings"); },
    voiceSettingsSet: function (payload) { return req("POST", "/voice/settings", payload); },
    /* The owner-only test call. The endpoint takes a service token OR owner auth, and req() already
     * sends the signed-in Firebase bearer - so an owner triggers this from the app and nobody has to
     * handle FOLLOWCARE_VOICE_SERVICE_TOKEN by hand. It was API-only before, which meant pasting a
     * production secret into a shell to place a single test call. */
    voiceTest: function (phone, pathwayId, name) {
      return req("POST", "/voice/test", { phone: phone, pathwayId: pathwayId || "heart_failure", name: name || "Test Patient" });
    }
  };
  var CM = (function () { try { return G.FollowCareComms || null; } catch (e) { return null; } })();
  function actionsEnabled() { try { return !!(G.SMD_FOLLOWCARE_FLAGS && G.SMD_FOLLOWCARE_FLAGS.bool("smd_followcare_actions")); } catch (e) { return true; } }
  function ui2() { try { return !!(G.SMD_FOLLOWCARE_FLAGS && G.SMD_FOLLOWCARE_FLAGS.bool("smd_followcare_ui2")); } catch (e) { return false; } }
  function voiceEnabled() { try { return !!(G.SMD_FOLLOWCARE_FLAGS && G.SMD_FOLLOWCARE_FLAGS.bool("smd_followcare_voice")); } catch (e) { return false; } }
  // Human text for a voice-eligibility reason code (returned by /episode → episode.voice.reason).
  function voiceReasonText(code) {
    var M = { auto: "Eligible for a fallback call", manual: "Eligible for a fallback call", within_fallback: "Waiting for the digital check-in first", nothing_due: "No pending check-in", opted_out: "Patient opted out of calls", voice_disabled: "Voice calling is off for this hospital", recovered: "Patient has recovered", closed: "Episode closed" };
    return M[code] || "Not eligible right now";
  }
  // motion.dev helpers — enhancement-only (no-op if Motion missing / prefers-reduced-motion). spring() is
  // computed inside try/catch so it can never escape (the portal-crash lesson).
  var _M = (function () { try { return G.Motion || null; } catch (e) { return null; } })();
  var _RM = (function () { try { return G.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })();
  function mAnim(elx, kf, opts) { if (!_M || !_M.animate || _RM || !elx) return null; try { return _M.animate(elx, kf, opts || {}); } catch (e) { return null; } }
  function mSpring(st, dm) { try { return (_M && _M.spring) ? _M.spring({ stiffness: st || 300, damping: dm || 22 }) : [0.22, 1, 0.36, 1]; } catch (e) { return [0.22, 1, 0.36, 1]; } }
  function mEnter(elx, d) { mAnim(elx, { opacity: [0, 1], transform: ["translateY(10px)", "translateY(0)"] }, { duration: 0.4, delay: d || 0, easing: [0.22, 1, 0.36, 1] }); }
  function mStagger(nodes) { if (!nodes) return; Array.prototype.forEach.call(nodes, function (n, i) { mEnter(n, 0.03 + i * 0.05); }); }
  function mPop(elx, d) { mAnim(elx, { transform: ["scale(0.82)", "scale(1)"], opacity: [0, 1] }, { duration: 0.5, delay: d || 0, easing: mSpring(320, 20) }); }
  function mTap(elx) { mAnim(elx, { transform: ["scale(1)", "scale(0.96)", "scale(1)"] }, { duration: 0.2 }); }
  function mSheetIn(elx) { mAnim(elx, { transform: ["translateY(24px)", "translateY(0)"], opacity: [0, 1] }, { duration: 0.5, easing: mSpring(280, 26) }); }

  // ---- render layer (self-contained scoped overlay) ---------------------------------------
  var mounted = false;
  function css() {
    return [
      ".fc-ov{position:fixed;inset:0;z-index:9600;background:rgba(8,18,24,.5);backdrop-filter:blur(3px);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:0}",
      ".fc-sheet{background:var(--rds-surface);color:var(--rds-ink);font-family:var(--rds-font);width:100%;max-width:620px;min-height:100%;box-shadow:0 24px 60px -20px rgba(0,0,0,.15);display:flex;flex-direction:column;border-radius:20px;overflow:hidden;margin:40px auto}",
      // The guest bar is fixed to the viewport top and the sheet is a fixed overlay, so the bar sat on
      // this header. guest-timer.js publishes its measured height; 0px when no guest is running.
      ".fc-hd{position:sticky;top:var(--smd-guestbar-h,0px);margin-top:var(--smd-guestbar-h,0px);background:var(--rds-surface);color:var(--rds-ink);padding:calc(20px + env(safe-area-inset-top)) 24px 20px;display:flex;align-items:center;gap:12px;z-index:2;border-bottom:1px solid var(--rds-line)}",
      // The close control is the most-tapped thing on this overlay and it was 34x34 - under the 44x44
      // minimum, on a surface used one-handed on a ward round. The box grows; the header padding
      // already had room for it.
      ".fc-hd b{font-size:18px;font-weight:700}.fc-hd .fc-x{margin-left:auto;background:var(--rds-surface-2);border:none;color:var(--rds-ink);width:44px;height:44px;border-radius:12px;font-size:24px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background 0.2s}",
      ".fc-hd .fc-x:hover{background:var(--rds-line)}",
      ".fc-bd{padding:24px 24px calc(24px + env(safe-area-inset-bottom));flex:1;background:var(--rds-bg)}",
      ".fc-sum{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}",
      ".fc-sect{font:700 12px var(--rds-font);letter-spacing:.06em;color:var(--rds-muted);margin:24px 0 12px;padding:0 2px;text-transform:uppercase}",
      ".fc-pill{border-radius:999px;padding:6px 12px;font-size:12.5px;font-weight:700}",
      ".fc-btn{background:var(--rds-primary);color:#fff;border:none;border-radius:12px;padding:12px 16px;font-weight:700;font-size:15px;cursor:pointer;min-height:48px;transition:filter 0.2s}",
      ".fc-btn:hover{filter:brightness(1.1)}",
      ".fc-btn.sec{background:transparent;color:var(--rds-primary);border:1.5px solid var(--rds-primary)}",
      ".fc-row{border:1px solid #cbd5e1;border-radius:12px;margin-bottom:12px;display:flex;align-items:stretch;gap:0;cursor:pointer;background:#ffffff;box-shadow:4px 4px 0px #94a3b8;padding:0;overflow:hidden;transition:transform 0.1s, box-shadow 0.1s;font-family:'IBM Plex Sans', sans-serif}",
      ".fc-row:hover{transform:translate(1px, 1px);box-shadow:3px 3px 0px #94a3b8}",
      ".fc-row .fc-badge{display:flex;flex-direction:column;align-items:center;justify-content:center;width:48px;border-radius:0;padding:16px 0;background:#f8fafc;border-right:1px solid #cbd5e1;font-size:14px;font-weight:700}",
      ".fc-row .fc-meta{padding:20px 24px;flex:1}",
      ".fc-row .fc-meta .fc-t{font-size:17px;font-weight:700;color:#0f172a;margin:0 0 12px 0}",
      ".fc-row .fc-meta .fc-s{display:flex;gap:16px;color:#64748b;font-size:13px;font-weight:500}",
      ".fc-row .fc-flag{flex:0 0 auto;color:#b3261e;font-size:14px;line-height:1;margin-left:2px}",
      ".fc-field{margin-bottom:14px}.fc-field label{display:block;font-weight:650;font-size:13.5px;margin-bottom:6px}",
      ".fc-field input,.fc-field select{width:100%;padding:11px 12px;border:1.5px solid var(--line,#dbe4e2);border-radius:11px;font-size:15px;background:var(--panel,#fff);color:var(--ink,#14202b);min-height:46px}",
      ".fc-err{color:#b3261e;font-size:12.5px;margin-top:4px}",
      ".fc-link{background:#e7f6ee;border:1px solid #bfe3cf;border-radius:12px;padding:12px;margin-top:12px;word-break:break-all;font-size:13px}",
      ".fc-empty{text-align:center;color:var(--slate,#5a7184);padding:40px 10px}",
      ".fc-tl{padding-left:14px;margin:8px 0 0}",
      ".fc-tl .fc-ev{margin-bottom:12px}.fc-tl .fc-ev .fc-d{font-weight:700;font-size:13.5px}.fc-tl .fc-ev .fc-r{color:var(--slate,#5a7184);font-size:12.5px}",
      // Doctor Action Center
      ".fc-actgrid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}",
      ".fc-act{display:flex;flex-direction:column;gap:6px;align-items:flex-start;text-align:left;border:1px solid var(--line,#dbe4e2);border-radius:14px;padding:14px;background:var(--panel,#fff);color:var(--ink,#14202b);cursor:pointer;min-height:84px}",
      ".fc-act .fc-ai{font-size:22px;display:inline-flex;color:#0e6e63}.fc-act .fc-ai svg{width:26px;height:26px}.fc-act.high .fc-ai{color:#c9302c}",
      "body.dark .fc-act .fc-ai,body.v3-dark .fc-act .fc-ai{color:#3fc7b3}",
      ".fc-btn .fc-bi{display:inline-flex;vertical-align:-4px;margin-right:8px}.fc-btn .fc-bi svg{width:18px;height:18px}",
      ".fc-act .fc-al{font-weight:750;font-size:13.5px;line-height:1.25}",
      ".fc-act.high{border-color:#e6a23c;background:color-mix(in srgb,#e6a23c 8%,transparent)}",
      ".fc-act.soon{opacity:.55;cursor:default}.fc-act .fc-soon{font-size:10.5px;font-weight:800;color:#b06a00;background:#ffe9c7;border-radius:999px;padding:2px 7px}",
      ".fc-ta{width:100%;min-height:110px;padding:11px 12px;border:1.5px solid var(--line,#dbe4e2);border-radius:11px;font:inherit;font-size:15px;background:var(--panel,#fff);color:var(--ink,#14202b);resize:vertical}",
      ".fc-chk{display:flex;align-items:center;gap:9px;padding:9px 4px;font-size:14px}.fc-chk input{width:20px;height:20px}",
      ".fc-tmpl{display:inline-block;border:1px solid var(--line,#dbe4e2);border-radius:999px;padding:6px 11px;margin:0 6px 6px 0;font-size:12.5px;cursor:pointer;background:var(--panel,#fff);color:var(--ink,#14202b)}",
      ".fc-ai-draft{border:1px dashed #0e6e63;border-radius:11px;padding:9px 11px;margin:8px 0;font-size:12.5px;color:#0e6e63;background:color-mix(in srgb,#0e6e63 6%,transparent)}",
      ".fc-cm{border:1px solid var(--line,#dbe4e2);border-radius:12px;padding:11px 13px;margin-bottom:10px}",
      ".fc-cm.in{background:color-mix(in srgb,#0e6e63 6%,transparent)}.fc-cm.high{border-color:#d33;background:color-mix(in srgb,#d33 7%,transparent)}",
      ".fc-cm .fc-cm-h{font-weight:750;font-size:12.5px;color:var(--slate,#5a7184);display:flex;gap:8px;align-items:center}",
      ".fc-cm .fc-cm-b{font-size:14px;margin-top:4px;white-space:pre-wrap}",
      ".fc-cm .fc-cm-st{margin-left:auto;font-size:11px;font-weight:700}",
      // Theme follows the APP's toggle (body.dark / body.v3-dark), not the OS — so the overlay always matches
      // whatever light/dark mode the doctor has the app in.
      "body.dark .fc-sheet,body.v3-dark .fc-sheet{--panel:#132030;--ink:#e8edf2;--slate:#9bb0c2;--line:#294050}",
      "body.dark .fc-link,body.v3-dark .fc-link{background:#0f2b22;border-color:#245}",
      // ═══════════ UI v2 (flag smd_followcare_ui2 → .fcui2 on the overlay + sheet) — classic,
      // restrained: flat panels + a clean border, not gradients/glow. A dashboard read at a glance
      // shouldn't compete with its own decoration. ═══════════
      ".fc-ov.fcui2{background:rgba(10,22,26,.55);backdrop-filter:blur(6px)}",
      ".fc-sheet.fcui2{max-width:640px;box-shadow:0 24px 60px -32px rgba(0,0,0,.4)}",
      ".fc-sheet.fcui2 .fc-hd{background:#0e6e63}",
      ".fc-hd .fc-hd-logo{display:none}.fc-sheet.fcui2 .fc-hd .fc-hd-logo{display:inline-flex;font-size:18px;margin-right:2px}",
      ".fc-sheet.fcui2 .fc-hd b{letter-spacing:-.01em}",
      ".fc-sheet.fcui2 .fc-bd{padding:18px 16px 30px}",
      ".fc-sheet.fcui2 .fc-row:active{transform:scale(.99)}",
      ".fc-sheet.fcui2 .fc-pill{border-radius:999px;font-weight:700}",
      ".fc-sheet.fcui2 .fc-field input,.fc-sheet.fcui2 .fc-field select,.fc-sheet.fcui2 .fc-ta,.fc-sheet.fcui2 input,.fc-sheet.fcui2 select,.fc-sheet.fcui2 textarea{border-radius:13px}",
      ".fc-sheet.fcui2 .fc-tl{border-left:none;padding-left:4px}",
      ".fc-sheet.fcui2 .fc-tl .fc-ev{position:relative;padding:11px 13px 11px 26px;margin-bottom:9px;border-radius:13px;background:color-mix(in srgb,var(--panel,#fff) 96%,#0e6e63 4%);border:1px solid color-mix(in srgb,var(--line,#dbe4e2) 55%,transparent)}",
      ".fc-sheet.fcui2 .fc-tl .fc-ev::before{content:'';position:absolute;left:10px;top:15px;width:8px;height:8px;border-radius:50%;background:#0e6e63;box-shadow:0 0 0 3px color-mix(in srgb,#0e6e63 22%,transparent)}",
      ".fc-sheet.fcui2 .fc-actgrid{gap:11px}",
      ".fc-sheet.fcui2 .fc-act{border-radius:16px;transition:transform .12s,box-shadow .2s;box-shadow:0 12px 28px -22px rgba(8,40,36,.5);background:linear-gradient(180deg,color-mix(in srgb,var(--panel,#fff) 96%,#0e6e63 4%),var(--panel,#fff))}",
      ".fc-sheet.fcui2 .fc-act:hover{transform:translateY(-2px);box-shadow:0 18px 36px -22px rgba(8,40,36,.55)}.fc-sheet.fcui2 .fc-act:active{transform:scale(.98)}",
      ".fc-sheet.fcui2 .fc-cm{border-radius:14px;box-shadow:0 12px 32px -24px rgba(8,40,36,.45)}",
      // hero + animated score ring (detail view, v2)
      ".fc-hero2{display:flex;gap:16px;align-items:center;margin:8px 0 16px;padding:16px;border-radius:18px;background:linear-gradient(180deg,color-mix(in srgb,var(--panel,#fff) 94%,#0e6e63 6%),var(--panel,#fff));border:1px solid color-mix(in srgb,var(--line,#dbe4e2) 55%,transparent);box-shadow:0 16px 40px -26px rgba(8,40,36,.5)}",
      ".fc-hero2 .fc-hero-main{flex:1;min-width:0}",
      ".fc-ring{position:relative;width:92px;height:92px;flex:0 0 auto}",
      ".fc-ring svg{transform:rotate(-90deg);display:block}",
      ".fc-ring .fc-ring-t{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}",
      ".fc-ring .fc-ring-n{font-size:25px;font-weight:800;line-height:1}",
      ".fc-ring .fc-ring-l{font-size:9.5px;color:var(--slate,#5a7184);text-transform:uppercase;letter-spacing:.06em;margin-top:3px}",
      ".fc-ring .fc-ring-track{stroke:color-mix(in srgb,var(--line,#dbe4e2) 85%,transparent)}",
      // ═══════════ Futuristic AI console skin (.fcai) — DARK MODE ONLY (body.dark / body.v3-dark).
      // In light mode the .fcai class is inert, so the module falls back to the light base .fc-sheet
      // and follows the app's global light/dark switch like every other module. ═══════════
      "@keyframes maiAura{0%,100%{transform:translate(0,0) scale(1);opacity:.72}50%{transform:translate(5%,4%) scale(1.12);opacity:1}}",
      "@keyframes maiPulse{0%,100%{box-shadow:0 0 0 0 rgba(124,245,198,.55)}70%{box-shadow:0 0 0 6px rgba(124,245,198,0)}}",
      "body.dark .fc-ov.fcai,body.v3-dark .fc-ov.fcai{background:radial-gradient(1100px 640px at 50% -8%,rgba(20,184,166,.28),transparent 58%),radial-gradient(760px 460px at 86% 6%,rgba(56,189,248,.16),transparent 55%),rgba(3,10,12,.74);backdrop-filter:blur(11px) saturate(1.2)}",
      "body.dark .fc-sheet.fcai,body.v3-dark .fc-sheet.fcai{position:relative;--panel:#102a2f;--ink:#e9f6f3;--slate:#8fb0ab;--line:rgba(94,234,212,.16);--fc-accent:#5eead4;max-width:660px;color:#e9f6f3;background:linear-gradient(180deg,#0a191d,#081419 55%,#060f14);box-shadow:0 40px 120px -30px rgba(0,0,0,.85),0 0 0 1px rgba(94,234,212,.09)}",
      "body.dark .fc-sheet.fcai::before,body.v3-dark .fc-sheet.fcai::before{content:'';position:absolute;left:0;right:0;top:0;height:1px;background:linear-gradient(90deg,transparent,rgba(94,234,212,.75),rgba(56,189,248,.6),transparent);z-index:3}",
      "body.dark .fc-sheet.fcai .fc-hd,body.v3-dark .fc-sheet.fcai .fc-hd{background:linear-gradient(135deg,rgba(11,38,38,.94),rgba(7,22,27,.94));backdrop-filter:blur(14px);border-bottom:1px solid rgba(94,234,212,.16);box-shadow:0 10px 34px -20px rgba(0,0,0,.9)}",
      "body.dark .fc-sheet.fcai .fc-hd b,body.v3-dark .fc-sheet.fcai .fc-hd b{background:linear-gradient(90deg,#5eead4,#38bdf8);-webkit-background-clip:text;background-clip:text;color:transparent;letter-spacing:.3px}",
      "body.dark .fc-sheet.fcai .fc-hd .fc-x,body.v3-dark .fc-sheet.fcai .fc-hd .fc-x{background:rgba(94,234,212,.14);color:#bff3ea}body.dark .fc-sheet.fcai .fc-hd .fc-x:hover,body.v3-dark .fc-sheet.fcai .fc-hd .fc-x:hover{background:rgba(94,234,212,.26)}",
      "body.dark .fc-sheet.fcai .fc-hd-logo,body.v3-dark .fc-sheet.fcai .fc-hd-logo{filter:drop-shadow(0 0 6px rgba(94,234,212,.6))}",
      "body.dark .fc-sheet.fcai .fc-row,body.dark .fc-sheet.fcai .fc-act,body.dark .fc-sheet.fcai .fc-cm,body.dark .fc-sheet.fcai .fc-cc,body.v3-dark .fc-sheet.fcai .fc-row,body.v3-dark .fc-sheet.fcai .fc-act,body.v3-dark .fc-sheet.fcai .fc-cm,body.v3-dark .fc-sheet.fcai .fc-cc{background:linear-gradient(180deg,rgba(20,46,50,.72),rgba(12,31,35,.72));backdrop-filter:blur(10px);border:1px solid rgba(94,234,212,.14);box-shadow:0 18px 46px -30px rgba(0,0,0,.85),inset 0 1px 0 rgba(255,255,255,.05);border-radius:16px}",
      "body.dark .fc-sheet.fcai .fc-row:hover,body.dark .fc-sheet.fcai .fc-act:hover,body.v3-dark .fc-sheet.fcai .fc-row:hover,body.v3-dark .fc-sheet.fcai .fc-act:hover{border-color:rgba(94,234,212,.36);box-shadow:0 24px 54px -26px rgba(20,184,166,.45),inset 0 1px 0 rgba(255,255,255,.07);transform:translateY(-2px)}",
      "body.dark .fc-sheet.fcai .fc-cc>div:first-child,body.v3-dark .fc-sheet.fcai .fc-cc>div:first-child{text-shadow:0 0 18px rgba(94,234,212,.5)}",
      "body.dark .fc-sheet.fcai .fc-hero2,body.v3-dark .fc-sheet.fcai .fc-hero2{background:linear-gradient(180deg,rgba(20,46,50,.72),rgba(12,31,35,.72));border-color:rgba(94,234,212,.16);box-shadow:0 18px 46px -30px rgba(0,0,0,.8)}",
      "body.dark .fc-sheet.fcai .fc-btn,body.v3-dark .fc-sheet.fcai .fc-btn{background:linear-gradient(135deg,#22d3bf,#0891b2);border:1px solid rgba(94,234,212,.45);box-shadow:0 16px 36px -14px rgba(20,184,166,.85),inset 0 1px 0 rgba(255,255,255,.22);color:#04181a;font-weight:850;letter-spacing:.2px;border-radius:14px;transition:transform .12s,box-shadow .25s,filter .2s}",
      "body.dark .fc-sheet.fcai .fc-btn:hover,body.v3-dark .fc-sheet.fcai .fc-btn:hover{filter:brightness(1.08);box-shadow:0 20px 44px -12px rgba(34,211,191,.95)}body.dark .fc-sheet.fcai .fc-btn:active,body.v3-dark .fc-sheet.fcai .fc-btn:active{transform:translateY(1px) scale(.99)}",
      "body.dark .fc-sheet.fcai .fc-btn.sec,body.v3-dark .fc-sheet.fcai .fc-btn.sec{background:rgba(94,234,212,.07);color:#8ef0df;border:1px solid rgba(94,234,212,.38);box-shadow:none}",
      "body.dark .fc-sheet.fcai .fc-field input,body.dark .fc-sheet.fcai .fc-field select,body.dark .fc-sheet.fcai .fc-ta,body.dark .fc-sheet.fcai input,body.dark .fc-sheet.fcai select,body.dark .fc-sheet.fcai textarea,body.v3-dark .fc-sheet.fcai .fc-field input,body.v3-dark .fc-sheet.fcai .fc-field select,body.v3-dark .fc-sheet.fcai .fc-ta,body.v3-dark .fc-sheet.fcai input,body.v3-dark .fc-sheet.fcai select,body.v3-dark .fc-sheet.fcai textarea{background:rgba(6,20,24,.72);border:1px solid rgba(94,234,212,.22);color:#e9f6f3;border-radius:12px}",
      "body.dark .fc-sheet.fcai .fc-field input:focus,body.dark .fc-sheet.fcai select:focus,body.dark .fc-sheet.fcai textarea:focus,body.v3-dark .fc-sheet.fcai .fc-field input:focus,body.v3-dark .fc-sheet.fcai select:focus,body.v3-dark .fc-sheet.fcai textarea:focus{outline:none;border-color:rgba(148,163,184,.48);box-shadow:none}",
      "body.dark .fc-sheet.fcai .fc-field label,body.v3-dark .fc-sheet.fcai .fc-field label{color:#bcd6d1}body.dark .fc-sheet.fcai .fc-empty,body.v3-dark .fc-sheet.fcai .fc-empty{color:#82a09b}",
      "body.dark .fc-sheet.fcai .fc-tmpl,body.v3-dark .fc-sheet.fcai .fc-tmpl{background:rgba(94,234,212,.06);border:1px solid rgba(94,234,212,.22);color:#bff3ea}",
      "body.dark .fc-sheet.fcai .fc-ai-draft,body.v3-dark .fc-sheet.fcai .fc-ai-draft{border-color:rgba(94,234,212,.5);color:#8ef0df;background:rgba(94,234,212,.06)}",
      ".mai-hero{background:linear-gradient(135deg,#0e7d70,#0b544c);box-shadow:0 14px 34px -14px rgba(14,110,99,.7)}",
      "body.dark .fc-sheet.fcai .mai-hero,body.v3-dark .fc-sheet.fcai .mai-hero{background:linear-gradient(130deg,#0a3b3a 0%,#0e6e63 42%,#0a8fb0 100%);box-shadow:0 24px 66px -22px rgba(20,184,166,.6),0 0 0 1px rgba(94,234,212,.28)}",
      ".mai-aura{position:absolute;inset:-45%;z-index:0;pointer-events:none;background:radial-gradient(circle at 28% 22%,rgba(94,234,212,.4),transparent 42%),radial-gradient(circle at 82% 78%,rgba(56,189,248,.34),transparent 46%);animation:maiAura 8s ease-in-out infinite}",
      ".mai-dot{animation:maiPulse 2.4s ease-out infinite}",
      // StewardMD corner watermark — same masked-logo technique as ONCQIS's .oh-hero-mark
      // (onco-home.css), so every module hero card carries the identical brand mark.
      ".mai-mark{position:absolute;right:-14px;bottom:-20px;width:128px;height:128px;opacity:.16;-webkit-mask:url(/logo.png) center/contain no-repeat;mask:url(/logo.png) center/contain no-repeat;background:#fff;pointer-events:none}",

      // Quiet Intelligence: a calmer, information-first surface for FollowCare and MAiTRI.
      // Clinical state colours remain unchanged; the new layer only changes hierarchy and chrome.
      "html:has(body.fc-lock),body.fc-lock{height:100%;overflow:hidden!important;overscroll-behavior:none}",
      ".fc-ov.fcui2{align-items:stretch;overflow:hidden;overscroll-behavior:none;touch-action:none;background:rgba(0,0,0,.58);backdrop-filter:blur(14px)}",
      ".fc-sheet.fcui2{width:100%;max-width:680px;height:100%;min-height:0;max-height:100%;margin:0 auto;border-radius:0;background:var(--rds-bg);box-shadow:0 0 70px rgba(0,0,0,.28)}",
      ".fc-sheet.fcui2 .fc-hd{position:relative;top:auto;margin-top:0;flex:0 0 auto;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:10px;padding:calc(9px + env(safe-area-inset-top)) 16px 9px;background:color-mix(in srgb,var(--rds-surface) 94%,transparent);color:var(--rds-ink);border-color:var(--rds-line);backdrop-filter:blur(18px)}",
      ".fc-sheet.fcui2 .fc-hd .fc-hd-logo{display:none}",
      ".fc-sheet.fcui2 .fc-hd-title{grid-column:2;text-align:center;min-width:0;align-self:center}",
      ".fc-sheet.fcui2 .fc-hd-title b{display:block;color:var(--rds-ink);font-size:16px;font-weight:700;line-height:1.2;letter-spacing:-.02em;background:none;-webkit-text-fill-color:currentColor}",
      ".fc-sheet.fcui2 .fc-hd-title small{display:block;margin-top:2px;color:var(--rds-muted);font-size:10.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".fc-sheet.fcui2 .fc-hd .fc-x{grid-column:3;width:40px;height:40px;border-radius:50%;background:var(--rds-surface-2);color:var(--rds-ink);font-size:22px}",
      ".fc-sheet.fcui2 .fc-bd{min-height:0;overflow-y:auto;overscroll-behavior-y:contain;touch-action:pan-y;padding:20px 18px calc(24px + env(safe-area-inset-bottom));background:var(--rds-bg)}",
      "@media(min-width:700px){.fc-sheet.fcui2{max-width:none}.fc-sheet.fcui2 .fc-bd{padding-left:max(28px,env(safe-area-inset-left,0px),calc((100vw - 960px)/2));padding-right:max(28px,env(safe-area-inset-right,0px),calc((100vw - 960px)/2))}}",
      ".fc-q-intro{margin:4px 0 18px}",
      ".fc-q-eyebrow{display:block;color:var(--rds-muted);font-size:11px;font-weight:750;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px}",
      ".fc-q-intro h2{margin:0;color:var(--rds-ink);font-size:29px;line-height:1.12;letter-spacing:-.045em;font-weight:760}",
      ".fc-q-intro p{margin:8px 0 0;color:var(--rds-muted);font-size:13.5px;line-height:1.55;max-width:520px}",
      ".fc-q-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px}",
      ".fc-sheet.fcui2 .fc-cc{min-width:0!important;padding:13px 10px!important;border:1px solid var(--rds-line)!important;border-radius:15px!important;background:var(--rds-surface)!important;box-shadow:none!important;text-align:left!important}",
      ".fc-sheet.fcui2 .fc-cc-n{font-size:23px;font-weight:760;line-height:1;letter-spacing:-.04em;color:var(--rds-ink)}",
      ".fc-sheet.fcui2 .fc-cc-l{font-size:10.5px;color:var(--rds-muted);margin-top:6px;line-height:1.2}",
      ".fc-q-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:9px;margin:14px 0 4px}",
      ".fc-sheet.fcui2 .fc-q-actions .fc-btn{display:flex;align-items:center;justify-content:center;gap:8px;margin:0!important;padding:11px 12px!important;line-height:1.2!important}",
      ".fc-q-actions .fc-maitri-btn img{width:23px;height:23px;object-fit:contain}",
      ".fc-sheet.fcui2 .fc-q-settings{width:100%;margin:9px 0 0!important;background:var(--rds-surface)!important;color:var(--rds-ink)!important;border:1px solid var(--rds-line)!important;box-shadow:none!important}",
      ".fc-sheet.fcui2 .fc-sum{margin:13px 0 3px;gap:7px}",
      ".fc-sheet.fcui2 .fc-pill{padding:6px 10px;font-size:11.5px}",
      ".fc-sheet.fcui2 .fc-sect{display:flex;align-items:center;justify-content:space-between;margin:23px 1px 10px;padding:0;color:var(--rds-ink);font-size:14px;letter-spacing:0;text-transform:none}",
      ".fc-sheet.fcui2 .fc-row{width:100%;min-height:66px;margin:0;padding:0;border:0;border-bottom:1px solid var(--rds-line);border-radius:0;background:transparent;box-shadow:none;display:flex;align-items:center;color:var(--rds-ink);font:inherit;text-align:left}",
      ".fc-sheet.fcui2 .fc-row:hover{transform:none;background:color-mix(in srgb,var(--rds-surface) 72%,transparent);box-shadow:none}",
      ".fc-sheet.fcui2 .fc-row .fc-badge{width:40px;height:40px;flex:0 0 40px;margin-left:2px;padding:0;border:0;border-radius:50%;background:var(--rds-surface-2)!important}",
      ".fc-sheet.fcui2 .fc-row .fc-meta{min-width:0;padding:13px 11px}",
      ".fc-sheet.fcui2 .fc-row .fc-meta .fc-t{display:flex;align-items:center;gap:7px;min-width:0;margin:0;color:var(--rds-ink);font-size:14px;font-weight:700;line-height:1.3}",
      ".fc-sheet.fcui2 .fc-status{flex:0 0 auto;margin-left:auto;padding:5px 8px;border-radius:999px;font-size:10.5px;font-weight:700}",
      ".fc-sheet.fcui2 .fc-row .fc-meta .fc-s{display:flex;gap:0;flex-wrap:wrap;margin-top:4px;color:var(--rds-muted);font-size:11px;font-weight:500;line-height:1.4}",
      ".fc-sheet.fcui2 .fc-row .fc-flag{padding:20px 7px 20px 0!important}",
      ".fc-maitri{padding-top:1px}",
      ".fc-maitri-back{width:auto!important;min-height:40px!important;margin:0 0 12px!important;padding:8px 11px!important;background:transparent!important;border-color:var(--rds-line)!important;color:var(--rds-muted)!important;box-shadow:none!important}",
      ".fc-sheet.fcui2 .mai-hero{margin:0 0 16px;padding:19px 14px 17px!important;border:1px solid var(--rds-line);border-radius:24px!important;background:var(--rds-surface)!important;color:var(--rds-ink)!important;box-shadow:none!important;text-align:center}",
      ".fc-sheet.fcui2 .mai-aura{inset:auto;left:50%;top:10px;width:126px;height:126px;transform:translateX(-50%);border-radius:42px;background:radial-gradient(circle,rgba(87,211,189,.18),transparent 70%);animation:none}",
      ".fc-sheet.fcui2 .mai-live{position:absolute;top:12px;right:12px;z-index:2;display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border:1px solid var(--rds-line);border-radius:999px;background:var(--rds-surface-2);color:var(--rds-muted);font-size:10.5px;font-weight:700}",
      ".fc-sheet.fcui2 .mai-logo{position:relative;z-index:1;display:block;width:88px;height:88px;object-fit:contain;margin:0 auto 5px;filter:drop-shadow(0 8px 16px rgba(0,0,0,.24))}",
      ".fc-sheet.fcui2 .mai-wordmark{position:relative;z-index:1;display:block;width:190px;max-width:72%;object-fit:contain;margin:0 auto}",
      "body.dark .fc-sheet.fcui2 .mai-wordmark,body.v3-dark .fc-sheet.fcui2 .mai-wordmark{filter:brightness(0) invert(1)}",
      ".fc-sheet.fcui2 .mai-language{position:relative;z-index:1;display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:6px 11px;border-radius:999px;background:color-mix(in srgb,var(--fc-accent,#0e6e63) 13%,transparent);color:var(--fc-accent,#0e6e63);font-size:11px;font-weight:700}",
      ".fc-sheet.fcui2 .mai-language::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}",
      ".fc-sheet.fcui2 .mai-mark{display:none}",
      ".fc-maitri .fc-q-metrics{margin-bottom:12px}",
      ".fc-maitri-status{display:flex;align-items:center;gap:10px;padding:13px 14px;margin-bottom:16px;border:1px solid var(--rds-line);border-radius:16px;background:var(--rds-surface)}",
      ".fc-maitri-status>div{flex:1;color:var(--rds-muted);font-size:12.5px;line-height:1.45}",
      ".fc-maitri-section{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:19px 1px 9px;color:var(--rds-ink);font-size:14px;font-weight:750}",
      ".fc-maitri-section span{padding:4px 8px;border-radius:999px;background:var(--rds-surface-2);color:var(--rds-muted);font-size:11px}",
      ".fc-maitri-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:9px;margin-top:15px}",
      ".fc-maitri-actions .fc-btn{margin:0!important;padding:11px 9px!important;font-size:13.5px!important;line-height:1.25!important}",
      "body.dark .fc-sheet.fcai,body.v3-dark .fc-sheet.fcai{background:var(--rds-bg)!important;box-shadow:0 0 70px rgba(0,0,0,.55)}",
      "body.dark .fc-sheet.fcai::before,body.v3-dark .fc-sheet.fcai::before{display:none}",
      "body.dark .fc-sheet.fcai .fc-hd,body.v3-dark .fc-sheet.fcai .fc-hd{background:color-mix(in srgb,var(--rds-surface) 94%,transparent);border-color:var(--rds-line);box-shadow:none}",
      "body.dark .fc-sheet.fcai .fc-row,body.v3-dark .fc-sheet.fcai .fc-row{background:transparent!important;border:0!important;border-bottom:1px solid var(--rds-line)!important;border-radius:0!important;box-shadow:none}",
      "body.dark .fc-sheet.fcai .fc-btn,body.v3-dark .fc-sheet.fcai .fc-btn{background:var(--rds-primary);border:0;box-shadow:none;color:#fff;font-weight:750;letter-spacing:0}",
      "body.dark .fc-sheet.fcai .fc-btn.sec,body.v3-dark .fc-sheet.fcai .fc-btn.sec{background:var(--rds-surface);color:var(--rds-ink);border:1px solid var(--rds-line)}",
      "@media(max-width:460px){.fc-q-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.fc-q-actions,.fc-maitri-actions{grid-template-columns:minmax(0,1fr)}.fc-q-intro h2{font-size:27px}.fc-sheet.fcui2 .fc-row .fc-meta .fc-t{align-items:flex-start;flex-direction:column;gap:4px}.fc-sheet.fcui2 .fc-status{margin-left:0}.fc-sheet.fcui2 .fc-row .fc-flag{align-self:center}}",

      /* == Keyboard focus =====================================================================
       * There was exactly ONE :focus rule in this whole module, so a doctor driving it from an
       * external keyboard (or any switch/AT user) had no idea where they were. Browser defaults do
       * not survive here because these are restyled buttons and divs. :focus-visible keeps it off
       * the pointer path, so nothing changes for touch. */
      ".fc-sheet :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline:2.5px solid #0e6e63;outline-offset:2px;border-radius:10px}",
      // On the teal header a teal ring is invisible, so the ring inverts there.
      ".fc-hd :not(input,textarea,select,[contenteditable]):focus-visible{outline-color:#fff;outline-offset:2px}",
      "body.dark .fc-sheet :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible,body.v3-dark .fc-sheet :not(input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]):focus-visible{outline-color:#5eead4}",

      /* == Reduced motion =====================================================================
       * The JS guard (_RM) only covers the motion.dev helpers. It never covered the CSS: UI v2 adds
       * transitions and :active transforms, and the MAiTRI hero runs .mai-aura and .mai-dot as
       * INFINITE animations. Continuous unstoppable motion on a clinical dashboard is the exact
       * thing this media query exists for, and it is a vestibular trigger, not a taste preference. */
      "@media (prefers-reduced-motion:reduce){",
      "  .fc-sheet *,.fc-sheet *::before,.fc-sheet *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}",
      "  .fc-sheet .mai-aura{animation:none;opacity:.5}",
      "  .fc-sheet .fc-btn:active,.fc-sheet .fc-row:active{transform:none}",
      "}",

      /* == Dark mode: the one chip that never got a dark rule =================================
       * .fc-soon is a light amber pill (#ffe9c7) on what becomes a dark card, so it glowed as the
       * brightest thing on the screen while marking the LEAST important item (a not-yet feature). */
      "body.dark .fc-sheet .fc-act .fc-soon,body.v3-dark .fc-sheet .fc-act .fc-soon{background:rgba(230,162,60,.18);color:#f0c060}"
    ].join("");
  }
  function ensureStyle() { if (mounted) return; var s = document.createElement("style"); s.id = "fc-style"; s.textContent = css(); document.head.appendChild(s); mounted = true; }

  var root = null, PATHWAYS = null;
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else if (k === "html") e.innerHTML = attrs[k]; else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function toast(m) { try { (G.toast || G.SMD_toast || function () {})(m); } catch (e) {} }
  function isoDate(ms) { try { return new Date(ms).toISOString().slice(0, 10); } catch (e) { return ""; } }

  function close() { if (root && root.parentNode) root.parentNode.removeChild(root); root = null; try { document.body.classList.remove("fc-lock"); } catch (e) {} }
  function shell(title, bodyEl) {
    ensureStyle();
    close();
    var body = h("div", { "class": "fc-bd" }, [bodyEl]);
    var sheet = h("div", { "class": "fc-sheet fcai" + (ui2() ? " fcui2" : "") }, [
      h("div", { "class": "fc-hd" }, [
        h("span", { "class": "fc-hd-logo", "aria-hidden": "true", text: "🩺" }),
        h("div", { "class": "fc-hd-title" }, [
          h("b", { text: title || "FollowCare" }),
          h("small", { text: "Post-discharge recovery" })
        ]),
        h("button", { "class": "fc-x", "aria-label": "Close", onclick: close, text: "×" })
      ]),
      body
    ]);
    root = h("div", { id: "smdFollowCare", "class": "fc-ov fcai" + (ui2() ? " fcui2" : ""), onclick: function (e) { if (e.target === root) close(); } }, [sheet]);
    document.body.appendChild(root);
    document.body.classList.add("fc-lock");
    mSheetIn(sheet);
    return body;
  }
  function setShellHeading(body, title, subtitle) {
    var sheet = body && body.closest ? body.closest(".fc-sheet") : null;
    var heading = sheet && sheet.querySelector(".fc-hd-title");
    if (!heading) return;
    var main = heading.querySelector("b"), sub = heading.querySelector("small");
    if (main) main.textContent = title || "FollowCare";
    if (sub) sub.textContent = subtitle || "Post-discharge recovery";
  }

  function notReadyView() {
    return h("div", { "class": "fc-empty" }, [
      h("div", { style: "font-size:34px;margin-bottom:8px", text: "🛠" }),
      h("div", { style: "font-weight:700;margin-bottom:6px", text: "FollowCare is being set up" }),
      h("div", { style: "font-size:13.5px", text: "This recovery-follow-up module will be available once your administrator finishes configuration." })
    ]);
  }
  // Readiness-gate a view: shows a clean "being set up" screen if the server secrets aren't provisioned yet
  // (instead of letting the doctor hit a failed enroll), else runs cb(body).
  function withReady(body, cb) {
    body.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
    API.ready().then(function (res) {
      if (res && res.body && res.body.ready === false) { body.innerHTML = ""; body.appendChild(notReadyView()); return; }
      cb(body);
    }).catch(function () { cb(body); });
  }
  function open() { if (!enabled()) { toast("FollowCare is not enabled."); return; } withReady(shell(), renderDashboard); }
  // Open STRAIGHT into the enroll form, pre-filled — used by the ICU/Ward Discharge Creator's FollowCare button.
  function openEnroll(prefill) { if (!enabled()) { toast("FollowCare is not enabled."); return; } var b = shell(); withReady(b, function (x) { renderEnroll(x, prefill || {}); }); }

  function renderDashboard(body) {
    setShellHeading(body, "FollowCare", "Post-discharge recovery");
    body.innerHTML = "";
    body.appendChild(h("div", { "class": "fc-empty", text: "Loading recovery board…" }));
    API.episodes().then(function (res) {
      body.innerHTML = "";
      if (res.status === 401) { body.appendChild(h("div", { "class": "fc-empty", text: "Please sign in to use FollowCare." })); return; }
      var list = sortEpisodes((res.body && res.body.episodes) || []);
      lastBoard = list;
      var c = counts(list);
      var page = h("div", { "class": "fc-dashboard" });
      body.appendChild(page);
      page.appendChild(h("div", { "class": "fc-q-intro" }, [
        h("span", { "class": "fc-q-eyebrow", text: "Recovery overview" }),
        h("h2", { text: "Your patients at a glance." }),
        h("p", { text: c.red || c.orange ? "Clinical changes are prioritized below so you can act quickly." : "No urgent recovery signals are waiting right now." })
      ]));
      // Phase 3 — command-center strip (MODULE 1): the doctor's at-a-glance counts.
      try {
        if (G.FollowCareAnalytics) {
          var cc = FollowCareAnalytics.commandCenter(list, (G.Date && Date.now) ? Date.now() : 0);
          page.appendChild(h("div", { "class": "fc-q-metrics" }, [
            ccBox(cc.active, "Active"), ccBox(cc.needReview, "Need review"), ccBox(cc.highRisk, "High risk"), ccBox(cc.recoveredToday, "Recovered today")
          ]));
        }
      } catch (e) {}
      page.appendChild(h("div", { "class": "fc-sum" }, [
        pill(c.red + " urgent", ESC.red), pill(c.orange + " review", ESC.orange), c.yellow ? pill(c.yellow + " watch", ESC.yellow) : null, pill(c.green + " on track", ESC.green)
      ]));
      // The two primary actions sit on ONE row: they are siblings, not a sequence, and stacking
      // them pushed the recovery board (the actual content of this screen) below the fold.
      // Equal columns so neither reads as the more important one. min-height:46px on .fc-btn keeps
      // both above the touch minimum even at half width.
      page.appendChild(h("div", { "class": "fc-q-actions" }, [
        h("button", { "class": "fc-btn fc-maitri-btn", onclick: function () { renderMaitri(body); }, html: '<img src="/maitri-logo.png" alt="" aria-hidden="true">' + '<span>Open MAiTRI</span>' }),
        h("button", { "class": "fc-btn", onclick: function () { renderEnroll(body); }, text: "+ Enroll a patient" })
      ]));
      /* Always reachable, and deliberately NOT behind voiceEnabled().
       *
       * The gate was circular: this screen is where voice gets turned on, so hiding it until voice
       * is already on left no way in. smd_followcare_voice defaults false and lives in
       * localStorage, so a fresh install (or an iOS reinstall, which wipes the container) hid the
       * settings - and with them the test call - with nothing on screen explaining why.
       *
       * Opening a settings screen grants nothing: the server still checks owner auth on every voice
       * action and per-hospital enablement on every call. */
      page.appendChild(h("button", { "class": "fc-btn sec fc-q-settings", onclick: function () { renderVoiceSettings(body); }, text: "Voice & ambulance settings" }));
      if (!list.length) { page.appendChild(h("div", { "class": "fc-empty", text: "No active recovery episodes yet. Enroll a discharged patient to begin." })); return; }
      page.appendChild(h("div", { "class": "fc-sect", text: "Needs attention" }));
      var rows = list.map(function (ep) { var r = episodeRow(ep); page.appendChild(r); return r; });
      if (ui2()) mStagger(rows);
    }).catch(function () { body.innerHTML = ""; body.appendChild(h("div", { "class": "fc-empty", text: "Could not load the recovery board. Check your connection." })); });
  }
  function pill(text, meta) { return h("span", { "class": "fc-pill", style: "background:" + meta.bg + ";color:" + meta.color, text: text }); }
  function ccBox(n, label) { return h("div", { "class": "fc-cc" }, [h("div", { "class": "fc-cc-n", text: String(n) }), h("div", { "class": "fc-cc-l", text: label })]); }
  function episodeRow(ep) {
    var m = escalationMeta(ep.escalation);
    // Each "· segment" gets its own nowrap span so a narrow row wraps BETWEEN segments, never
    // mid-phrase (the joined-string version could strand a lone word like "review" on its own line).
    var segs = [statusMeta(ep.status), "next " + fmtWhen(ep.nextDueMs)];
    if (ep.riskPercent) segs.push(ep.riskPercent + "% readmit risk");
    return h("button", { "class": "fc-row", type: "button", onclick: function () { renderDetail(ep.episodeId); } }, [
      h("span", { "class": "fc-badge", style: "color:" + m.color, text: m.icon }),
      h("div", { "class": "fc-meta" }, [
        h("div", { "class": "fc-t" }, [
          document.createTextNode((ep.disease || "Recovery") + (ep.score != null && ep.score >= 0 ? "  ·  " + ep.score + "/100" : "")),
          h("span", { "class": "fc-status", style: "background:" + m.bg + ";color:" + m.color, text: m.label })
        ]),
        h("div", { "class": "fc-s" }, segs.map(function (s, i) { return h("span", { "class": "fc-s-seg", text: (i ? " · " : "") + s }); }))
      ]),
      ep.needsReview ? h("span", { "class": "fc-flag", title: "Needs review", "aria-label": "Needs review", style: "padding: 20px 16px 20px 0" }, ["⚑"]) : null
    ]);
  }

  // Custom line-icons for the Doctor Action Center (replace the emojis). currentColor stroke → adapts to
  // light/dark + high-priority (red). Keyed by action-type id, plus stethoscope/history for the launch buttons.
  var ACT_ICONS = {
    instruction: '<path d="M22 3 11 14"/><path d="M22 3 15 21l-4-8-8-4 19-6z"/>',
    question: '<path d="M4.5 5h15v10H9l-4 3z"/><path d="M9.7 9.1a2.4 2.4 0 1 1 3.2 2.3c-.7.3-1 .8-1 1.5"/><circle cx="11.9" cy="14" r=".6" fill="currentColor" stroke="none"/>',
    photo_request: '<path d="M3 8h3l1.5-2h9L18 8h3v11H3z"/><circle cx="12" cy="13" r="3.2"/>',
    vitals_request: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M6 13h3l1.5-4 2.5 7 1.5-3H18"/>',
    earlier_review: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><circle cx="12" cy="14.6" r="2.3"/><path d="M12 13.3v1.3l.9.6"/>',
    video_consult: '<rect x="3" y="6" width="12" height="12" rx="2.5"/><path d="M15 10l6-3v10l-6-3z"/>',
    education: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6"/>',
    emergency: '<path d="M12 3.2 21 19H3z"/><path d="M12 9.4v4.2"/><circle cx="12" cy="16.6" r=".7" fill="currentColor" stroke="none"/>',
    close_episode: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16.2 9.4"/>',
    history: '<path d="M4 5v5h5"/><path d="M4.5 11a8 8 0 1 1 .8 5"/><path d="M12 8.5v4l3 1.8"/>',
    stethoscope: '<path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 15.5v1a5 5 0 0 0 5 5 4 4 0 0 0 4-4v-2.1"/><circle cx="19" cy="13.2" r="2.2"/>'
  };
  function actIcon(type) { var p = ACT_ICONS[type]; return p ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>' : ""; }

  // Animated recovery-score ring (v2 detail hero). Draws a conic progress stroke to `score`/100 in the
  // escalation colour; animates the stroke on mount (falls back to a static ring if Motion is unavailable).
  function scoreRing(score, color) {
    var pct = (score == null || score < 0) ? -1 : Math.max(0, Math.min(100, Math.round(score)));
    var r = 40, circ = 2 * Math.PI * r, off = circ * (1 - (pct < 0 ? 0 : pct) / 100);
    var wrap = h("div", { "class": "fc-ring" });
    wrap.innerHTML =
      '<svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">' +
        '<circle class="fc-ring-track" cx="46" cy="46" r="' + r + '" fill="none" stroke-width="8"/>' +
        '<circle class="fc-ring-p" cx="46" cy="46" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + circ + '" stroke-dashoffset="' + circ + '"/>' +
      '</svg>' +
      '<div class="fc-ring-t"><div class="fc-ring-n" style="color:' + color + '">' + (pct < 0 ? "–" : pct) + '</div><div class="fc-ring-l">/ 100</div></div>';
    var p = wrap.querySelector(".fc-ring-p");
    if (p) {
      if (_M && _M.animate && !_RM) { try { _M.animate(p, { strokeDashoffset: [circ, off] }, { duration: 1.05, delay: 0.15, easing: [0.22, 1, 0.36, 1] }); } catch (e) { p.setAttribute("stroke-dashoffset", off); } }
      else p.setAttribute("stroke-dashoffset", off);
    }
    return wrap;
  }

  // Enroll requires the doctor's hospital to be set first (server binds enrollment to it — tenant authority).
  function renderEnroll(body, prefill) {
    body.innerHTML = "";
    body.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
    API.hospitalGet().then(function (res) {
      var hosp = res.body && res.body.hospital;
      if (hosp && hosp.hospitalId) { renderEnrollForm(body, hosp, prefill); }
      else { renderHospitalSetup(body, prefill); }
    }).catch(function () { renderHospitalSetup(body, prefill); });
  }
  function renderHospitalSetup(body, prefill) {
    body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec", onclick: function () { renderDashboard(body); }, text: "‹ Back" }));
    body.appendChild(h("div", { style: "margin:12px 0;color:var(--slate,#5a7184);font-size:14px", text: "Set your hospital once: every patient you enroll is recorded under it." }));
    var hid = h("input", { type: "text", placeholder: "Hospital ID (e.g. GIMSR)" });
    var hnm = h("input", { type: "text", placeholder: "Hospital name (optional)" });
    var err = h("div", { role: "alert", tabindex: "-1" });   // role=alert -> VoiceOver announces errors
    var save = h("button", { "class": "fc-btn", text: "Save hospital" });
    save.addEventListener("click", function () {
      err.innerHTML = "";
      var id = String(hid.value || "").trim();
      if (!id) { err.appendChild(h("div", { "class": "fc-err", text: "Enter a hospital ID." })); return; }
      save.disabled = true; save.textContent = "Saving…";
      API.hospitalSet({ hospitalId: id, hospitalName: hnm.value }).then(function (r) {
        save.disabled = false; save.textContent = "Save hospital";
        if (r.body && r.body.ok) renderEnrollForm(body, { hospitalId: id, hospitalName: hnm.value }, prefill);
        else err.appendChild(h("div", { "class": "fc-err", text: hospitalSetErrorText(r.status, r.body) }));
      }).catch(function () { save.disabled = false; save.textContent = "Save hospital"; err.appendChild(h("div", { "class": "fc-err", text: "Connection problem." })); });
    });
    [field("Hospital ID", hid), field("Hospital name", hnm)].forEach(function (f) { body.appendChild(f); });
    body.appendChild(err); body.appendChild(save);
  }
  function renderEnrollForm(body, hosp, prefill) {
    prefill = prefill || {};
    // Map a discharge diagnosis to a pathway (reuses the integration mapper) unless one is given directly.
    var pfPathway = prefill.pathwayId || "";
    if (!pfPathway && prefill.diagnosisText) { try { pfPathway = (G.FollowCareIntegration && FollowCareIntegration.diagnosisToPathway(prefill.diagnosisText, prefill.icd)) || ""; } catch (e) {} }
    // Auto-detect the patient's regional language from the GHIS state/address (deterministic) unless one was
    // passed explicitly. Falls back to English. The doctor can still change it before creating the link.
    var detectedLang = "";
    try { var addr = prefill.addressText || prefill.state || prefill.city || ""; if (addr && G.FollowCareI18n) detectedLang = FollowCareI18n.detectLanguage(addr).lang; } catch (e) {}
    var form = { pathwayId: pfPathway, phone: prefill.phone || "", name: prefill.name || "", dischargeMs: (typeof prefill.dischargeMs === "number" ? prefill.dischargeMs : ""), lang: prefill.lang || detectedLang || "en", consentAttested: false, isMinor: false, guardianPhone: "" };
    body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec", onclick: function () { renderDashboard(body); }, text: "‹ Back" }));
    body.appendChild(h("div", { style: "margin:8px 0 4px;color:var(--slate,#5a7184);font-size:12.5px", text: "Hospital: " + (hosp.hospitalName || hosp.hospitalId) }));
    if (prefill.name || pfPathway) body.appendChild(h("div", { style: "margin:0 0 8px;color:#0e6e63;font-size:12.5px;font-weight:600", text: "Pre-filled from discharge" + (form.phone ? "" : ": add the patient's mobile number") }));
    var errBox = h("div", { role: "alert", tabindex: "-1" });   // role=alert -> VoiceOver announces errors as they appear
    function loadPathwaysThen(render) { if (PATHWAYS) return render(PATHWAYS); API.pathways().then(function (r) { PATHWAYS = (r.body && r.body.pathways) || []; render(PATHWAYS); }); }
    loadPathwaysThen(function (pw) {
      var sel = h("select", { onchange: function (e) { form.pathwayId = e.target.value; } }, [h("option", { value: "", text: "Select a recovery pathway…" })].concat(pw.map(function (p) { return h("option", { value: p.id, text: p.name }); })));
      if (form.pathwayId) sel.value = form.pathwayId;                                  // preselect mapped pathway
      var phone = h("input", { type: "tel", inputmode: "numeric", "data-phi-input": "", placeholder: "Patient mobile number", value: form.phone, oninput: function (e) { form.phone = e.target.value; } });
      var name = h("input", { type: "text", "data-phi-input": "", placeholder: "Patient name (optional)", value: form.name, oninput: function (e) { form.name = e.target.value; } });
      var disc = h("input", { type: "date", value: (form.dischargeMs ? isoDate(form.dischargeMs) : ""), oninput: function (e) { form.dischargeMs = e.target.value ? new Date(e.target.value).getTime() : ""; } });
      // "When to follow up" — the doctor sets when the FIRST check-in fires; the rest of the pathway follows
      // at its normal spacing. Empty = the pathway's own timing (unchanged default).
      var fuOpts = [{ v: "", t: "Pathway default" }, { v: "3", t: "In 3 days" }, { v: "7", t: "In 1 week" }, { v: "14", t: "In 2 weeks" }, { v: "30", t: "In 1 month" }];
      var fu = h("select", { onchange: function (e) {
        var n = parseInt(e.target.value, 10);
        if (!n) { form.firstFollowupMs = ""; return; }
        var base = (G.Date && Date.now) ? Date.now() : 0;
        form.firstFollowupMs = (base - (base % 86400000)) + n * 86400000 + 9 * 3600000;   // ~09:00, N days out
      } }, fuOpts.map(function (o) { return h("option", { value: o.v, text: o.t }); }));
      var langOpts = null; try { langOpts = (G.FollowCareI18n && FollowCareI18n.languages()) || null; } catch (e) {}
      var lang = h("select", { onchange: function (e) { form.lang = e.target.value; } },
        [h("option", { value: "auto", text: "Auto-detect (adapts to the language the patient speaks)" })].concat(
          langOpts ? langOpts.map(function (l) { return h("option", { value: l.code, text: l.code === "en" ? "English" : (l.native + " (" + l.name + ")") + (l.reviewed ? "" : " · in review") }); })
                   : [h("option", { value: "en", text: "English" }), h("option", { value: "hi", text: "हिन्दी (Hindi)" })]));
      lang.value = form.lang;
      // DPDP §9: enrolling a minor routes ALL messaging to a guardian's phone.
      var guardianField = h("div", { "class": "fc-field", style: "display:none" }, [h("label", { text: "Guardian's mobile number" }), h("input", { type: "tel", inputmode: "numeric", "data-phi-input": "", placeholder: "Guardian mobile (required for a minor)", oninput: function (e) { form.guardianPhone = e.target.value; } })]);
      var minor = h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:12px" }, [
        h("input", { type: "checkbox", onchange: function (e) { form.isMinor = e.target.checked; guardianField.style.display = e.target.checked ? "block" : "none"; } }),
        document.createTextNode("Patient is a minor (guardian consent)")
      ]);
      // DPDP §5/§6: the doctor attests notice was given + the patient consented before we message them.
      var consent = h("label", { style: "display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:6px 0 14px;color:var(--slate,#5a7184)" }, [
        h("input", { type: "checkbox", onchange: function (e) { form.consentAttested = e.target.checked; } }),
        document.createTextNode("I confirm the patient (or guardian) was informed about these recovery check-in messages and consented.")
      ]);
      var out = h("div");
      var submit = h("button", { "class": "fc-btn", text: "Create recovery link" });
      submit.addEventListener("click", function () {
        errBox.innerHTML = "";
        var v = validateEnroll(form, PATHWAYS ? { get: function (id) { return PATHWAYS.filter(function (p) { return p.id === id; })[0]; } } : null);
        if (!v.ok) { Object.keys(v.errors).forEach(function (k) { errBox.appendChild(h("div", { "class": "fc-err", text: v.errors[k] })); }); try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {} return; }
        if (!form.consentAttested) { errBox.appendChild(h("div", { "class": "fc-err", text: enrollError("consent_required") })); try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {} return; }
        if (form.isMinor && String(form.guardianPhone).replace(/[^\d]/g, "").length < 10) { errBox.appendChild(h("div", { "class": "fc-err", text: enrollError("guardian_required") })); try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {} return; }
        var payload = Object.assign({}, v.value, { consentAttested: true, isMinor: form.isMinor, guardianPhone: form.guardianPhone });
        submit.disabled = true; submit.textContent = "Creating…";
        API.enroll(payload).then(function (res) {
          submit.disabled = false; submit.textContent = "Create recovery link";
          if (res.body && res.body.ok && res.body.link) {
            out.innerHTML = "";
            // The link is now sent to the patient automatically on enrol; show the delivery status + still
            // offer copy/share as a backup (or the manual path when the channel isn't configured).
            var dv = res.body.delivered, ch = res.body.channel === "whatsapp" ? "WhatsApp" : "SMS";
            var banner = dv === "sent" ? { t: "✓ Link sent to the patient on " + ch, bg: "#e7f6ee", fg: "#127a52", bd: "#bfe3cf" }
              : dv === "not_configured" ? { t: "Messaging channel not set up: share the link manually below.", bg: "#fdf1dc", fg: "#8a5a00", bd: "#f0d59b" }
              : { t: "Couldn't auto-send: please share the link manually below.", bg: "#fdf1dc", fg: "#8a5a00", bd: "#f0d59b" };
            out.appendChild(h("div", { style: "border-radius:12px;padding:11px 13px;font-size:13px;font-weight:650;background:" + banner.bg + ";color:" + banner.fg + ";border:1px solid " + banner.bd, text: banner.t }));
            out.appendChild(h("div", { "class": "fc-link", text: res.body.link }));
            out.appendChild(h("button", { "class": "fc-btn sec", style: "margin-top:8px", onclick: function () { shareLink(res.body.link); }, text: dv === "sent" ? "Copy / share again" : "Copy / share link" }));
          } else {
            errBox.appendChild(h("div", { "class": "fc-err", text: enrollError(res.body && res.body.error) }));
          }
        }).catch(function () { submit.disabled = false; submit.textContent = "Create recovery link"; errBox.appendChild(h("div", { "class": "fc-err", text: "Could not create the link. Check your connection." })); });
      });
      var langLabel = "Patient's language";
      try { if (detectedLang && detectedLang !== "en" && G.FollowCareI18n) langLabel += " (auto-detected: " + FollowCareI18n.langNative(detectedLang) + ")"; } catch (e) {}
      [field("Recovery pathway", sel), field("Mobile number", phone), field("Patient name", name), field("Discharge date", disc), field("First follow-up", fu), field(langLabel, lang)].forEach(function (f) { body.appendChild(f); });
      body.appendChild(minor); body.appendChild(guardianField); body.appendChild(consent);
      body.appendChild(errBox); body.appendChild(submit); body.appendChild(out);
    });
  }
  function field(label, input) { return h("div", { "class": "fc-field" }, [h("label", { text: label }), input]); }
  function enrollError(code) {
    var M = { bad_pathway: "Please choose a valid recovery pathway.", bad_phone: "Please enter a valid mobile number.", missing_tenant: "Missing hospital. Please set your hospital first.", missing_hospitalId: "Missing hospital. Please set your hospital first.", hospital_not_set: "Please set your hospital before enrolling patients.", hospital_mismatch: "That hospital does not match your account.", consent_required: "Please confirm the patient was informed and consented.", guardian_required: "Enter the guardian's mobile number for a minor.", not_configured: "FollowCare isn't fully set up yet: please try again later.", signin_required: "Please sign in to enroll a patient." };
    return M[code] || "Could not create the recovery link.";
  }
  // Plain words for a refused hospital bind. A 403 here means the hospital already exists and this
  // doctor is not on its member list yet; never show the raw error code.
  function hospitalSetErrorText(status, body) {
    var code = body && body.error;
    if (status === 403 || code === "hospital_forbidden") return "This hospital is already set up in FollowCare. Ask its FollowCare owner to add you.";
    if (status === 401 || code === "signin_required") return "Please sign in to use FollowCare.";
    return "Could not save hospital.";
  }
  // Plain words for a refused doctor add/remove. The server's 404 for an unknown email carries no
  // other account detail, and this mapping shows none either.
  function memberErrorText(status, body) {
    var code = body && body.error;
    if (status === 404 || code === "no_account_with_that_email") return "No StewardMD account with that email.";
    if (code === "invalid_email") return "Enter a valid email address.";
    if (code === "owner_protected") return "The hospital owner cannot be removed or changed.";
    if (status === 403 || code === "hospital_forbidden") return "Only the hospital owner or an admin can manage doctors.";
    if (code === "not_found") return "That doctor is no longer listed. Close and reopen settings.";
    return "Could not update doctors. Try again.";
  }
  // Doctors section at the foot of the hospital (voice and ambulance) settings screen. The server
  // answers 403 to anyone who is not the hospital owner or an admin, and then this renders nothing,
  // so plain members see no new UI. The owner can add a doctor as an admin; an admin adds members.
  function renderDoctorsSection(body, hospitalId) {
    var host = h("div");
    body.appendChild(host);
    function load() {
      var p;
      if (hospitalId) p = API.hospitalMembers(hospitalId);
      else p = API.hospitalGet().then(function (r) {
        var hosp = r.body && r.body.hospital;
        if (!hosp || !hosp.hospitalId) return { status: 400, body: {} };
        hospitalId = hosp.hospitalId;
        return API.hospitalMembers(hospitalId);
      });
      p.then(function (r) {
        if (!r || r.status !== 200 || !r.body || !r.body.members) return;
        host.innerHTML = "";
        host.appendChild(h("div", { style: "margin:18px 0 6px;font-weight:800;font-size:15px;color:#0e6e63", text: "Doctors" }));
        host.appendChild(h("div", { style: "margin:0 0 8px;color:var(--slate,#5a7184);font-size:12.5px", text: "Doctors who can use this hospital in FollowCare. Add a doctor by the email they sign in to StewardMD with." }));
        var err = h("div", { role: "alert", tabindex: "-1" });
        var roleLabel = { owner: "Owner", admin: "Admin", member: "Doctor" };
        r.body.members.forEach(function (m) {
          var title = m.name || m.email || m.uid || "Doctor";
          var sub = roleLabel[m.role] || "Doctor";
          if (m.name && m.email) sub += " · " + m.email;
          if (!m.active) sub += " · Removed";
          var meta = h("div", { style: "flex:1;min-width:0" }, [
            h("div", { style: "font-weight:700;font-size:14px;word-break:break-all", text: title }),
            h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: sub })
          ]);
          var rowKids = [meta];
          if (m.role !== "owner" && m.active) {
            var rm = h("button", { "class": "fc-btn sec", "aria-label": "Remove " + title, text: "Remove" });
            rm.addEventListener("click", function () {
              if (!rm._fcArm) {
                rm._fcArm = true; rm.textContent = "Tap again to remove";
                try { setTimeout(function () { if (rm._fcArm) { rm._fcArm = false; rm.textContent = "Remove"; } }, 4000); } catch (e) {}
                return;
              }
              err.innerHTML = ""; rm.disabled = true; rm.textContent = "Removing…";
              API.hospitalMemberRemove(hospitalId, m.uid).then(function (res) {
                if (res.body && res.body.ok) { toast("Doctor removed."); load(); }
                else { rm.disabled = false; rm._fcArm = false; rm.textContent = "Remove"; err.appendChild(h("div", { "class": "fc-err", text: memberErrorText(res.status, res.body) })); }
              }).catch(function () { rm.disabled = false; rm._fcArm = false; rm.textContent = "Remove"; err.appendChild(h("div", { "class": "fc-err", text: "Connection problem. Try again." })); });
            });
            rowKids.push(rm);
          }
          host.appendChild(h("div", { style: "display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--line,#dbe4e2)" }, rowKids));
        });
        host.appendChild(err);
        var emailIn = h("input", { type: "email", inputmode: "email", autocomplete: "off", autocapitalize: "none", placeholder: "doctor@example.com", style: "font-size:16px" });
        host.appendChild(field("Doctor email", emailIn));
        var roleSel = null;
        if (r.body.yourRole === "owner") {
          roleSel = h("select", {}, [h("option", { value: "member", text: "Doctor" }), h("option", { value: "admin", text: "Admin" })]);
          host.appendChild(field("Role", roleSel));
        }
        var addBtn = h("button", { "class": "fc-btn", text: "Add doctor" });
        addBtn.addEventListener("click", function () {
          err.innerHTML = "";
          var em = String(emailIn.value || "").trim().toLowerCase();
          if (!em || em.indexOf("@") < 1) { err.appendChild(h("div", { "class": "fc-err", text: "Enter the doctor's StewardMD email." })); return; }
          addBtn.disabled = true; addBtn.textContent = "Adding…";
          API.hospitalMemberAdd({ hospitalId: hospitalId, memberEmail: em, role: roleSel ? roleSel.value : "member" }).then(function (res) {
            addBtn.disabled = false; addBtn.textContent = "Add doctor";
            if (res.body && res.body.ok) { toast("Doctor added."); load(); }
            else err.appendChild(h("div", { "class": "fc-err", text: memberErrorText(res.status, res.body) }));
          }).catch(function () { addBtn.disabled = false; addBtn.textContent = "Add doctor"; err.appendChild(h("div", { "class": "fc-err", text: "Connection problem. Try again." })); });
        });
        host.appendChild(addBtn);
      }).catch(function () { /* Section stays hidden when doctors cannot be loaded. */ });
    }
    load();
  }
  function shareLink(link) {
    try { if (G.navigator && navigator.share) { navigator.share({ title: "Your recovery check-in", text: "Open your StewardMD recovery check-in:", url: link }); try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {} return; } } catch (e) {}
    try { if (G.navigator && navigator.clipboard) { navigator.clipboard.writeText(link).then(function () { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} }, function () {}); toast("Link copied"); return; } } catch (e) {}
    toast("Copy this link: " + link);
  }

  // ---- AI Voice Fallback: per-hospital settings screen (flag smd_followcare_voice) ---------
  function renderVoiceSettings(body) {
    body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec", onclick: function () { renderDashboard(body); }, text: "‹ Back" }));
    body.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
    API.voiceSettingsGet().then(function (res) {
      body.innerHTML = "";
      body.appendChild(h("button", { "class": "fc-btn sec", onclick: function () { renderDashboard(body); }, text: "‹ Back" }));
      if (res.status === 400 || !(res.body && res.body.settings)) { body.appendChild(h("div", { "class": "fc-empty", text: "Set your hospital first (enroll a patient), then configure voice." })); return; }
      var s = res.body.settings, v = s.voice, a = s.ambulance;
      body.appendChild(h("div", { style: "margin:10px 0;font-weight:800;font-size:15px;color:#0e6e63", text: "AI Voice Follow-up" }));
      body.appendChild(h("div", { style: "margin:0 0 10px;color:var(--slate,#5a7184);font-size:12.5px", text: "If a discharged patient ignores the check-in link, place at most one short AI wellbeing call per day, only inside the windows below." }));
      var hName = h("input", { type: "text", value: s.name || "", placeholder: "e.g. City General Hospital", maxlength: "160" });
      body.appendChild(field("Hospital / clinic name (the AI says this to the patient on the call)", hName));
      var vEnable = h("input", { type: "checkbox" }); vEnable.checked = !!v.enabled;
      body.appendChild(h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:10px" }, [vEnable, document.createTextNode("Enable AI voice follow-up calls")]));
      function numIn(val, min, max) { return h("input", { type: "number", min: String(min), max: String(max), value: String(val), inputmode: "numeric", style: "width:80px" }); }
      var ndays = numIn(v.noResponseDays == null ? 3 : v.noResponseDays, 2, 30);
      body.appendChild(field("Call the patient if they have not checked in for this many days (2 to 30)", ndays));
      var mS = numIn(v.morningStart, 0, 23), mE = numIn(v.morningEnd, 1, 24), eS = numIn(v.eveningStart, 0, 23), eE = numIn(v.eveningEnd, 1, 24);
      body.appendChild(field("Morning window (start / end hour, 24h)", h("div", { style: "display:flex;gap:8px;align-items:center" }, [mS, document.createTextNode("to"), mE])));
      body.appendChild(field("Evening window (start / end hour, 24h)", h("div", { style: "display:flex;gap:8px;align-items:center" }, [eS, document.createTextNode("to"), eE])));
      var tz = h("input", { type: "text", value: v.tz || "Asia/Kolkata", placeholder: "Asia/Kolkata" });
      body.appendChild(field("Timezone (IANA, e.g. Asia/Kolkata)", tz));
      var conc = numIn(v.maxConcurrent, 1, 50);
      body.appendChild(field("Max simultaneous calls", conc));
      var attempts = numIn(v.maxAttempts == null ? 2 : v.maxAttempts, 1, 5);
      body.appendChild(field("Retry attempts if unanswered (within the call windows)", attempts));
      // QA BUG-009: a fixed, explicitly configured test destination so "Place test call" never dials
      // whatever number happens to be in a box.
      var tDest = h("input", { type: "tel", inputmode: "numeric", value: v.testPhone || "", placeholder: "10-digit test handset number" });
      body.appendChild(field("Test-call destination (a handset you control; used by Place test call)", tDest));
      body.appendChild(h("div", { style: "margin:2px 0 14px;color:var(--slate,#5a7184);font-size:12px", text: "Maximum 1 call per patient per day (fixed for safety)." }));

      body.appendChild(h("div", { style: "margin:12px 0 6px;font-weight:800;font-size:15px;color:#0e6e63", text: "Emergency / Ambulance" }));
      body.appendChild(h("div", { style: "margin:0 0 10px;color:var(--slate,#5a7184);font-size:12.5px", text: "If a patient explicitly asks for an ambulance on a call, notify this contact. The AI never dispatches: it only notifies." }));
      var aEnable = h("input", { type: "checkbox" }); aEnable.checked = !!a.enabled;
      body.appendChild(h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:10px" }, [aEnable, document.createTextNode("Enable ambulance notifications")]));
      var aName = h("input", { type: "text", value: a.contactName || "", placeholder: "Contact name (e.g. ER desk)" });
      var aPhone = h("input", { type: "tel", inputmode: "numeric", value: a.phone || "", placeholder: "Ambulance contact number" });
      var aMethod = h("select", {}, [h("option", { value: "sms", text: "SMS" }), h("option", { value: "whatsapp", text: "WhatsApp" })]); aMethod.value = a.method || "sms";
      body.appendChild(field("Ambulance contact name", aName));
      body.appendChild(field("Ambulance contact number", aPhone));
      body.appendChild(field("Notification method", aMethod));

      body.appendChild(h("div", { style: "margin:12px 0 6px;font-weight:800;font-size:15px;color:#0e6e63", text: "On-call doctor escalation" }));
      body.appendChild(h("div", { style: "margin:0 0 10px;color:var(--slate,#5a7184);font-size:12.5px", text: "If the AI confirms a danger sign on a call, page this contact at once (plus the in-app alert). Notify only." }));
      var e = s.escalation || { enabled: false, contactName: "", phone: "", method: "sms" };
      var eEnable = h("input", { type: "checkbox" }); eEnable.checked = !!e.enabled;
      body.appendChild(h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13.5px;margin-bottom:10px" }, [eEnable, document.createTextNode("Enable red-flag escalation pages")]));
      var eName = h("input", { type: "text", value: e.contactName || "", placeholder: "Contact name (e.g. On-call doctor)" });
      var ePhone = h("input", { type: "tel", inputmode: "numeric", value: e.phone || "", placeholder: "Escalation contact number" });
      var eMethod = h("select", {}, [h("option", { value: "sms", text: "SMS" }), h("option", { value: "whatsapp", text: "WhatsApp" })]); eMethod.value = e.method || "sms";
      body.appendChild(field("Escalation contact name", eName));
      body.appendChild(field("Escalation contact number", ePhone));
      body.appendChild(field("Escalation method", eMethod));

      var err = h("div", { role: "alert", tabindex: "-1" });
      var save = h("button", { "class": "fc-btn", style: "margin-top:6px", text: "Save settings" });
      save.addEventListener("click", function () {
        err.innerHTML = ""; save.disabled = true; save.textContent = "Saving…";
        var payload = {
          name: hName.value,
          voice: { enabled: vEnable.checked, noResponseDays: +ndays.value, morningStart: +mS.value, morningEnd: +mE.value, eveningStart: +eS.value, eveningEnd: +eE.value, tz: String(tz.value || "Asia/Kolkata"), maxConcurrent: +conc.value, maxAttempts: +attempts.value, testPhone: String(tDest.value || "").replace(/[^\d]/g, "") },
          ambulance: { enabled: aEnable.checked, contactName: aName.value, phone: aPhone.value, method: aMethod.value },
          escalation: { enabled: eEnable.checked, contactName: eName.value, phone: ePhone.value, method: eMethod.value }
        };
        API.voiceSettingsSet(payload).then(function (r) {
          save.disabled = false; save.textContent = "Save settings";
          if (r.body && r.body.ok) toast("Voice settings saved"); else err.appendChild(h("div", { "class": "fc-err", text: "Could not save settings." }));
        }).catch(function () { save.disabled = false; save.textContent = "Save settings"; err.appendChild(h("div", { "class": "fc-err", text: "Connection problem." })); });
      });
      body.appendChild(err); body.appendChild(save);

      /* ── Test call ────────────────────────────────────────────────────────────────────────────
       * Places a REAL call through the AI follow-up service, so it says so plainly and asks for the
       * number every time rather than remembering one - a test call that dials a stale number is a
       * call to a patient who did not expect it. The episode is created under the isolated
       * VOICE_TEST hospital, never a real clinic.
       *
       * The server refuses this to anyone who is not an owner (403), so this is a convenience, not
       * the access control. */
      body.appendChild(h("div", { style: "margin:18px 0 6px;font-weight:800;font-size:15px;color:#0e6e63", text: "Test call" }));
      body.appendChild(h("div", { style: "margin:0 0 10px;color:var(--slate,#5a7184);font-size:12.5px",
        text: "Places a real AI follow-up call using a test episode discharged 3 days ago. It dials the saved test-call destination above. Calling any other number (including your own) needs the explicit choice below." }));
      /* QA BUG-009: the destination is the SAVED test number by default. Typing a different number
       * (own handset included) is a deliberate, visible choice, never the default. */
      var savedDest = String(v.testPhone || "");
      var tDestLine = h("div", { style: "margin:0 0 8px;font-size:13px;font-weight:700;color:var(--ink,#14202b)",
        text: savedDest ? ("Will call: " + savedDest.replace(/(\d{2})(\d{3})(\d{5})$/, "$1 $2 $3") + " (saved test destination)") : "No test destination saved yet. Save one above, or choose a number for this call below." });
      body.appendChild(tDestLine);
      var tOther = h("input", { type: "checkbox" });
      body.appendChild(h("label", { style: "display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:8px" }, [tOther, document.createTextNode("Call a different number for this test (for example my own handset)")]));
      var tPhone = h("input", { type: "tel", inputmode: "numeric", placeholder: "10-digit mobile number for this test only" });
      var tPhoneField = field("Number for this test call", tPhone);
      tPhoneField.style.display = "none";
      tOther.addEventListener("change", function () { tPhoneField.style.display = tOther.checked ? "" : "none"; if (tOther.checked) { try { tPhone.focus(); } catch (e) {} } });
      var tPath = h("select", {}, [
        h("option", { value: "heart_failure", text: "Heart failure" }),
        h("option", { value: "copd", text: "COPD" }),
        h("option", { value: "post_op", text: "Post-op" })
      ]);
      body.appendChild(tPhoneField);
      body.appendChild(field("Pathway", tPath));
      var tErr = h("div", { role: "alert", tabindex: "-1" });
      var tBtn = h("button", { "class": "fc-btn sec", style: "margin-top:6px", text: "Place test call" });
      tBtn.addEventListener("click", function () {
        tErr.innerHTML = "";
        var ph = tOther.checked ? String(tPhone.value || "").replace(/[^\d]/g, "") : savedDest;
        if (!ph) { tErr.appendChild(h("div", { "class": "fc-err", text: "Save a test-call destination first, or tick the box to choose a number for this call." })); return; }
        if (ph.length < 10) { tErr.appendChild(h("div", { "class": "fc-err", text: "Enter a 10-digit mobile number." })); return; }
        if (!confirm("Place a real AI test call to " + ph + " now?")) return;
        tBtn.disabled = true; tBtn.textContent = "Calling…";
        API.voiceTest(ph, tPath.value, "Test Patient").then(function (r) {
          tBtn.disabled = false; tBtn.textContent = "Place test call";
          var b = (r && r.body) || {};
          /* Queued and DIALLED are different things, and saying "queued" for a call the dialer
           * never took is how this looked fine while no phone rang. The server reports which. */
          if (b.ok && b.dialed) { toast("Calling now: your phone should ring"); return; }
          if (b.ok) {
            tErr.appendChild(h("div", { "class": "fc-err",
              text: "Queued, but the dialer did not pick it up" + (b.dialError ? " (" + b.dialError + ")" : "") + ". The call was not placed." }));
            return;
          }
          // Name the refusal instead of a generic failure: 403 here means the account is not an owner.
          tErr.appendChild(h("div", { "class": "fc-err",
            text: (r && r.status === 403) ? "Only an owner account can place a test call."
              : (b.error === "bad_phone") ? "That number does not look dialable."
                : ("Could not place the call" + (b.error ? " (" + b.error + ")." : ".")) }));
        }).catch(function () {
          tBtn.disabled = false; tBtn.textContent = "Place test call";
          tErr.appendChild(h("div", { "class": "fc-err", text: "Connection problem. Try again." }));
        });
      });
      body.appendChild(tErr); body.appendChild(tBtn);
      renderDoctorsSection(body, res.body.hospitalId || "");
    }).catch(function () { body.innerHTML = ""; body.appendChild(h("button", { "class": "fc-btn sec", onclick: function () { renderDashboard(body); }, text: "‹ Back" })); body.appendChild(h("div",{ "class": "fc-empty", text: "Could not load voice settings." })); });
  }

  // The "AI Follow-up Call" card in the patient detail view: status + the manual call button (1/day enforced).
  function voiceCard(episodeId, voice) {
    var lines = [h("div", { style: "font-weight:800;font-size:13px;color:#0e6e63;margin-bottom:6px", text: "AI Follow-up Call" })];
    if (!voice.voiceEnabled) {
      lines.push(h("div", { style: "font-size:13px;color:var(--slate,#5a7184)", text: "Voice calling is off for this hospital. Enable it in Voice & ambulance settings." }));
      return h("div", { "class": "fc-voice-card", style: "margin:12px 0;padding:12px 14px;border:1px solid var(--line,#dbe4e2);border-radius:12px;background:var(--panel,#fff)" }, lines);
    }
    lines.push(h("div", { style: "font-size:13px;margin-bottom:3px", text: voiceReasonText(voice.reason) }));
    if (voice.lastCallMs) lines.push(h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "Last call " + fmtWhen(voice.lastCallMs) + (voice.lastOutcome ? "  ·  " + voice.lastOutcome : "") + (voice.lastStatus ? "  ·  " + voice.lastStatus : "") }));
    else lines.push(h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "No calls placed yet." }));
    if (voice.emergency || voice.ambulanceRequested) {
      var alHead = voice.ambulanceRequested ? "AMBULANCE REQUESTED" : "URGENT: DANGER SIGN REPORTED";
      var alSub = voice.ambulanceRequested ? "The patient asked for an ambulance on the call." : "The patient reported a danger sign on the call.";
      lines.push(h("div", { style: "margin-top:8px;padding:10px 12px;border-radius:10px;background:#fdecea;border:1px solid #f3b4ad;color:#8f1d14" }, [
        h("div", { style: "font-weight:800;font-size:12.5px;display:flex;align-items:center;gap:6px", html: '<span class="fc-bi" style="color:#b3261e;display:inline-flex;width:16px;height:16px">' + actIcon("emergency") + '</span>' + alHead }),
        h("div", { style: "font-size:12.5px;margin-top:3px", text: alSub }),
        voice.lastStatement ? h("div", { style: "font-size:12.5px;margin-top:3px;font-style:italic", text: "“" + voice.lastStatement + "”" }) : null
      ]));
    }
    if (voice.optedOut) lines.push(h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184);margin-top:3px", text: "Patient opted out of calls." }));
    var blocked = voice.calledToday || voice.optedOut;
    var btn = h("button", { "class": "fc-btn" + (blocked ? " sec" : ""), style: "margin-top:10px;width:100%", text: voice.calledToday ? "Already called today" : "AI Call Patient" });
    if (blocked) btn.disabled = true;
    else btn.addEventListener("click", function () {
      btn.disabled = true; btn.textContent = "Queuing…";
      API.queueCall(episodeId).then(function (r) {
        if (r.body && r.body.ok) { toast(r.body.within ? "Calling now…" : "Call scheduled for the next window"); renderDetail(episodeId); }
        else { var e = r.body && r.body.error; toast(e === "already_called_today" ? "Already called today" : e === "opted_out" ? "Patient opted out" : e === "nothing_due" ? "No pending check-in to call about" : "Could not queue the call"); btn.disabled = false; btn.textContent = "AI Call Patient"; }
      }).catch(function () { toast("Connection problem"); btn.disabled = false; btn.textContent = "AI Call Patient"; });
    });
    lines.push(btn);
    return h("div", { "class": "fc-voice-card", style: "margin:12px 0;padding:12px 14px;border:1px solid var(--line,#dbe4e2);border-radius:12px;background:var(--panel,#fff)" }, lines);
  }

  /* iPad, landscape regular width (vault/plans/iPad-Standards.md rule 2): the recovery board stays
   * on the left and the chosen patient opens beside it, like Mail. It reuses the rows the board
   * last loaded (no extra request). Phones and Split View keep the full-screen push. */
  var lastBoard = [];
  function splitBoard(body, episodeId) {
    try {
      if (!(document.documentElement.classList.contains("smd-tablet") && G.innerWidth >= 1000) || !lastBoard.length) return null;
      var aside = h("div", { "class": "fc-split-list", "aria-label": "Recovery board" }, [h("div", { "class": "fc-sect", text: "Needs attention" })]);
      lastBoard.forEach(function (ep) {
        var r = episodeRow(ep);
        if (ep.episodeId === episodeId) { r.classList.add("on"); r.setAttribute("aria-current", "true"); }
        aside.appendChild(r);
      });
      var main = h("div", { "class": "fc-split-main" });
      body.classList.add("fc-split");
      body.appendChild(aside); body.appendChild(main);
      return main;
    } catch (e) { return null; }
  }
  function renderDetail(episodeId) {
    var body = shell();
    body = splitBoard(body, episodeId) || body;
    body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec", onclick: open, text: "‹ Board" }));
    body.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
    API.episode(episodeId).then(function (res) {
      body.innerHTML = "";
      body.appendChild(h("button", { "class": "fc-btn sec", onclick: open, text: "‹ Board" }));
      var ep = res.body && res.body.episode; if (!ep) { body.appendChild(h("div", { "class": "fc-empty", text: "Episode not found." })); return; }
      var m = escalationMeta(ep.escalation);
      var rec = "";
      try { if (G.FollowCareAI) rec = FollowCareAI.recommendation({ escalation: ep.currentEscalation || ep.escalation, trend: ep.trend, needsReview: ep.needsReview, recoveryScore: ep.score }); } catch (e) {}
      var heroKids = [
        h("div", { style: "font-size:24px;font-weight:700;color:#0f172a;margin-bottom:8px;font-family:'IBM Plex Sans', sans-serif", text: ep.disease || "Recovery" }),
        h("div", { "class": "fc-pill", style: "display:inline-block;margin-top:6px;background:" + m.bg + ";color:" + m.color, text: m.icon + " " + m.label + (ui2() ? "" : (ep.score != null && ep.score >= 0 ? "  ·  " + ep.score + "/100" : "")) + (ep.riskPercent ? "  ·  " + ep.riskPercent + "% risk" : "") }),
        h("div", { style: "color:#475569;font-size:14px;font-weight:600;margin-top:8px", text: statusMeta(ep.status) + "  ·  next check-in " + fmtWhen(ep.nextDueMs) + (ep.trend ? "  ·  trend " + ep.trend : "") }),
        rec ? h("div", { style: "margin-top:8px;padding:10px 12px;background:color-mix(in srgb,var(--teal,#0e6e63) 10%,transparent);border-radius:10px;font-size:13.5px;font-weight:600;color:var(--ink,#14202b)", text: "AI recommendation: " + rec }) : null
      ];
      if (ui2()) {
        var hero = h("div", { "class": "fc-hero2" }, [scoreRing(ep.score, m.color), h("div", { "class": "fc-hero-main" }, heroKids)]);
        body.appendChild(hero); mEnter(hero);
      } else {
        body.appendChild(h("div", { style: "margin:12px 0" }, heroKids));
      }
      // Phase 5 — recovery intelligence: twin (expected vs actual), deterioration prediction, prevention plan.
      var intel = res.body && res.body.intel;
      if (intel) {
        var tw = intel.twin || {}, pr = intel.prediction || {}, pv = intel.prevention || {};
        var twTxt = (tw.expected != null && tw.actual != null) ? ("Recovery twin: actual " + tw.actual + " vs expected " + tw.expected + " (" + (tw.gap >= 0 ? "+" : "") + tw.gap + ", " + String(tw.status).replace(/_/g, " ") + ")") : "";
        var prTxt = pr.likelihood ? ("Deterioration risk: " + pr.likelihood + (pr.windowHours ? " (~" + pr.windowHours + "h window)" : "")) : "";
        var box = h("div", { style: "margin:12px 0;padding:12px 14px;border:1px solid var(--line,#dbe4e2);border-radius:12px;background:var(--panel,#fff)" }, [
          h("div", { style: "font-weight:800;font-size:13px;color:#0e6e63;margin-bottom:6px", text: "Recovery Intelligence" }),
          twTxt ? h("div", { style: "font-size:13px;margin-bottom:3px", text: twTxt }) : null,
          prTxt ? h("div", { style: "font-size:13px;margin-bottom:3px", text: prTxt + (pr.reasons && pr.reasons.length ? ": " + pr.reasons.slice(0, 2).join("; ") : "") }) : null,
          (pv.actions && pv.actions.length) ? h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184);margin-top:4px", text: "Suggested (doctor decides): " + pv.actions.join(" · ") }) : null
        ]);
        body.appendChild(box);
      }
      var tl = h("div", { "class": "fc-tl" });
      ((res.body && res.body.timeline) || []).forEach(function (ev) {
        var em = escalationMeta(ev.escalation);
        tl.appendChild(h("div", { "class": "fc-ev" }, [
          h("div", { "class": "fc-d", text: "Day " + ev.dayOffset + "  ·  " + em.label + (ev.score != null ? "  ·  " + ev.score + "/100" : "") }),
          (ev.redFlags && ev.redFlags.length) ? h("div", { "class": "fc-r", text: ev.redFlags.map(function (f) { return f.reason || f.id; }).join("; ") }) : (ev.reasons && ev.reasons.length ? h("div", { "class": "fc-r", text: ev.reasons.join("; ") }) : null)
        ]));
      });
      body.appendChild(tl);
      if (ui2()) { if (typeof box !== "undefined" && box) mEnter(box, 0.05); mStagger(tl.querySelectorAll(".fc-ev")); }
      // Doctor Action Center — the prominent way to communicate with this patient (flag smd_followcare_actions).
      if (actionsEnabled() && CM) {
        var dac = h("button", { "class": "fc-btn", style: "margin-top:16px;width:100%", html: '<span class="fc-bi">' + actIcon("stethoscope") + '</span>Doctor Actions' });
        dac.addEventListener("click", function () { openActions(episodeId, ep); });
        body.appendChild(dac);
        if (ui2()) mEnter(dac, 0.12);
        var hist = h("button", { "class": "fc-btn sec", style: "margin-top:10px;width:100%", html: '<span class="fc-bi">' + actIcon("history") + '</span>Communication history' });
        hist.addEventListener("click", function () { renderCommHistory(episodeId, ep); });
        body.appendChild(hist);
        var chatBtn = h("button", { "class": "fc-btn sec", style: "margin-top:10px;width:100%", html: '<span class="fc-bi">' + actIcon("question") + '</span>Chat with patient' });
        chatBtn.addEventListener("click", function () { renderChat(episodeId, ep); });
        body.appendChild(chatBtn);
      }
      // AI voice fallback card (flag smd_followcare_voice): status + manual "AI Call Patient" (1-call/day enforced).
      if (voiceEnabled() && res.body && res.body.voice) { body.appendChild(voiceCard(episodeId, res.body.voice)); }
      // Acknowledge clears the "needs review" flag (an escalated episode leaves the list only by clinician action).
      if (ep.escalation === "red" || ep.escalation === "orange") {
        var ack = h("button", { "class": "fc-btn", style: "margin-top:14px;width:100%", text: "Mark reviewed" });
        ack.addEventListener("click", function () { ack.disabled = true; API.ack(episodeId).then(function () { toast("Marked reviewed"); renderDetail(episodeId); }); });
        body.appendChild(ack);
      }
      var rev = h("button", { "class": "fc-btn sec", style: "margin-top:10px;width:100%", text: "Revoke patient link" });
      rev.addEventListener("click", function () { API.revoke(episodeId).then(function () { toast("Link revoked"); }); });
      body.appendChild(rev);
      // Right-to-erasure: permanently delete this patient's episode + all check-in data.
      var er = h("button", { "class": "fc-btn sec", style: "margin-top:10px;width:100%;color:#b3261e;border-color:#b3261e", text: "Delete patient data" });
      er.addEventListener("click", function () {
        if (!(G.confirm && confirm("Permanently delete this patient's recovery episode and all check-ins? This cannot be undone."))) return;
        er.disabled = true; API.erase(episodeId).then(function () { toast("Patient data deleted"); open(); });
      });
      body.appendChild(er);
    }).catch(function () { body.innerHTML = ""; body.appendChild(h("div", { "class": "fc-empty", text: "Could not load the episode." })); });
  }

  // ---- Doctor Action Center (flag smd_followcare_actions) ---------------------------------
  var TMPL_KEY = "smd_fc_instr_templates";
  var BUILTIN_TMPL = [
    "Continue your medicines exactly as prescribed.", "Reduce your salt intake.", "Restrict fluids to 1.5 L per day.",
    "Continue your breathing exercises.", "Walk for 20 minutes daily.", "Please avoid alcohol.", "Continue insulin as advised."
  ];
  function savedTemplates() { try { return JSON.parse(G.localStorage.getItem(TMPL_KEY) || "[]") || []; } catch (e) { return []; } }
  function saveTemplate(t) { try { var a = savedTemplates(); if (t && a.indexOf(t) === -1) { a.unshift(t); G.localStorage.setItem(TMPL_KEY, JSON.stringify(a.slice(0, 20))); } } catch (e) {} }

  function actionSheet(episodeId, ep, backFn) {
    var body = shell(); body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec", onclick: backFn, text: "‹ Back" }));
    return body;
  }
  function openActions(episodeId, ep) {
    if (!CM) { toast("Doctor Actions loading…"); return; }
    var body = actionSheet(episodeId, ep, function () { renderDetail(episodeId); });
    body.appendChild(h("div", { style: "font-size:17px;font-weight:800;margin:12px 0 3px", text: "Doctor Actions" }));
    body.appendChild(h("div", { style: "color:var(--slate,#5a7184);font-size:12.5px;margin-bottom:14px", text: (ep && ep.disease ? ep.disease + " · " : "") + "Communicate with your patient. Everything is logged and auditable." }));
    var grid = h("div", { "class": "fc-actgrid" });
    CM.types().forEach(function (t) {
      var svg = actIcon(t.id), icon = svg ? h("span", { "class": "fc-ai", "aria-hidden": "true", html: svg }) : h("span", { "class": "fc-ai", "aria-hidden": "true", text: t.icon });
      var tile = h("button", { "class": "fc-act" + (t.priority === "high" ? " high" : "") + (t.comingSoon ? " soon" : ""), "aria-label": t.label }, [
        icon,
        h("span", { "class": "fc-al", text: t.label }),
        t.comingSoon ? h("span", { "class": "fc-soon", text: "Coming soon" }) : null
      ]);
      if (!t.comingSoon) tile.addEventListener("click", function () { renderActionForm(episodeId, ep, t.id); });
      grid.appendChild(tile);
    });
    body.appendChild(grid);
    var hist = h("button", { "class": "fc-act", style: "grid-column:1/-1;flex-direction:row;align-items:center", onclick: function () { renderCommHistory(episodeId, ep); } }, [
      h("span", { "class": "fc-ai", "aria-hidden": "true", html: actIcon("history") }), h("span", { "class": "fc-al", text: "Communication History" })
    ]);
    body.appendChild(hist);
    if (ui2()) { var tiles = grid.querySelectorAll(".fc-act"); mStagger(tiles); mEnter(hist, 0.04 + tiles.length * 0.05); }
  }

  function renderActionForm(episodeId, ep, type) {
    var def = CM.typeDef(type); if (!def || def.comingSoon) return;
    var body = actionSheet(episodeId, ep, function () { openActions(episodeId, ep); });
    var hdrIc = actIcon(type);
    body.appendChild(h("div", { style: "font-size:17px;font-weight:800;margin:12px 0 12px;display:flex;align-items:center;gap:9px" }, [
      hdrIc ? h("span", { "class": "fc-ai", "aria-hidden": "true", html: hdrIc, style: "color:" + (def.priority === "high" ? "#c9302c" : "#0e6e63") }) : null,
      h("span", { text: def.label })
    ]));
    var errBox = h("div", { role: "alert", tabindex: "-1" }), form = { type: type, fields: [] };   // role=alert -> VoiceOver announces errors
    var wrap = h("div");

    function textareaField(placeholder, aiKind) {
      var ta = h("textarea", { "class": "fc-ta", placeholder: placeholder || "" });
      ta.addEventListener("input", function () { form.body = ta.value; });
      if (aiKind) {
        var ai = h("button", { "class": "fc-btn sec", style: "margin:8px 0;font-size:13px;padding:9px 12px;min-height:auto", text: "✨ Suggest a draft (you approve)" });
        ai.addEventListener("click", function () {
          ai.disabled = true; ai.textContent = "Drafting…";
          API.draft(episodeId, aiKind).then(function (r) {
            ai.disabled = false; ai.textContent = "✨ Suggest a draft (you approve)";
            var d = r.body && r.body.draft; if (d) { ta.value = d; form.body = d; }
          }, function () { ai.disabled = false; ai.textContent = "✨ Suggest a draft (you approve)"; });
        });
        wrap.appendChild(h("div", { "class": "fc-ai-draft", text: "AI can suggest a draft. You must review and approve before it is sent: nothing is sent automatically." }));
        wrap.appendChild(ai);
      }
      wrap.appendChild(ta);
      return ta;
    }

    if (type === "instruction") {
      var ta = textareaField("Type an instruction for the patient…", "instruction");
      var chips = h("div", { style: "margin:10px 0" });
      BUILTIN_TMPL.concat(savedTemplates()).forEach(function (t) {
        chips.appendChild(h("span", { "class": "fc-tmpl", onclick: function () { ta.value = t; form.body = t; }, text: t }));
      });
      wrap.appendChild(chips);
      var save = h("button", { "class": "fc-btn sec", style: "font-size:12.5px;padding:8px 11px;min-height:auto", text: "☆ Save current as template" });
      save.addEventListener("click", function () { if (form.body) { saveTemplate(form.body); toast("Template saved"); renderActionForm(episodeId, ep, type); } });
      wrap.appendChild(save);
    } else if (type === "question") {
      textareaField("Ask the patient a question…", "question");
    } else if (type === "emergency") {
      wrap.appendChild(h("div", { style: "background:color-mix(in srgb,#d33 9%,transparent);border:1px solid #d33;border-radius:11px;padding:10px 12px;font-size:12.5px;margin-bottom:8px", text: "This sends a high-priority emergency advisory. It does not replace calling emergency services." }));
      textareaField("Emergency advice…", "emergency");
    } else if (type === "photo_request") {
      wrap.appendChild(h("div", { "class": "fc-field" }, [h("label", { text: "What should the patient photograph? (optional)" }), (function () { var i = h("input", { type: "text", placeholder: "e.g. surgical wound, rash, diabetic foot" }); i.addEventListener("input", function () { form.examples = i.value; }); return i; })()]));
      wrap.appendChild(h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "The patient uploads securely from their phone; you'll see it in the timeline. Photos are encrypted and auto-deleted after a short period (data-minimisation)." }));
    } else if (type === "vitals_request") {
      wrap.appendChild(h("div", { style: "font-weight:650;font-size:13.5px;margin-bottom:6px", text: "Which measurements should the patient send?" }));
      CM.vitalsCatalogue().forEach(function (v) {
        var cb = h("input", { type: "checkbox" });
        cb.addEventListener("change", function () { if (cb.checked) form.fields.push(v.key); else form.fields = form.fields.filter(function (x) { return x !== v.key; }); });
        wrap.appendChild(h("label", { "class": "fc-chk" }, [cb, document.createTextNode(v.label + " (" + v.unit + ")")]));
      });
    } else if (type === "earlier_review") {
      var sel = h("select", {}, [
        h("option", { value: "", text: "Choose when…" }),
        h("option", { value: "today", text: "Today" }), h("option", { value: "tomorrow", text: "Tomorrow" }),
        h("option", { value: "within_3_days", text: "Within 3 days" }), h("option", { value: "next_available", text: "Next available" })
      ]);
      sel.addEventListener("change", function () { form.when = sel.value; });
      wrap.appendChild(h("div", { "class": "fc-field" }, [h("label", { text: "Requested review" }), sel]));
      var ta2 = h("textarea", { "class": "fc-ta", placeholder: "Optional message (e.g. why to come earlier)…" }); ta2.addEventListener("input", function () { form.body = ta2.value; });
      wrap.appendChild(ta2);
    } else if (type === "education") {
      var esel = h("select", {}, [h("option", { value: "", text: "Choose material…" })].concat(CM.educationCatalogue().map(function (e) { return h("option", { value: e.ref, text: e.title }); })));
      esel.addEventListener("change", function () { form.ref = esel.value; });
      wrap.appendChild(h("div", { "class": "fc-field" }, [h("label", { text: "Educational material" }), esel]));
    } else if (type === "close_episode") {
      var rsel = h("select", {}, [
        h("option", { value: "", text: "Reason…" }),
        h("option", { value: "recovered", text: "Recovered" }), h("option", { value: "transferred", text: "Transferred" }),
        h("option", { value: "lost_to_followup", text: "Lost to follow-up" }), h("option", { value: "expired", text: "Expired" }), h("option", { value: "other", text: "Other" })
      ]);
      rsel.addEventListener("change", function () { form.reason = rsel.value; });
      wrap.appendChild(h("div", { "class": "fc-field" }, [h("label", { text: "Close reason" }), rsel]));
      var nta = h("textarea", { "class": "fc-ta", placeholder: "Optional notes…" }); nta.addEventListener("input", function () { form.notes = nta.value; });
      wrap.appendChild(nta);
    }
    body.appendChild(wrap);
    body.appendChild(errBox);
    if (ui2()) mEnter(wrap);

    var submitLabel = type === "emergency" ? "Review & send emergency advice" : (type === "close_episode" ? "Close episode" : "Send");
    var submit = h("button", { "class": "fc-btn", style: "margin-top:14px;width:100%", text: submitLabel });
    submit.addEventListener("click", function () {
      errBox.innerHTML = "";
      var v = CM.validateAction(type, form);
      if (!v.ok) { Object.keys(v.errors).forEach(function (k) { errBox.appendChild(h("div", { "class": "fc-err", text: v.errors[k] })); }); try { G.SMD_HAPTICS && G.SMD_HAPTICS.error(); } catch (e0) {} return; }
      if (def.confirm) {
        var q = type === "emergency" ? "Send this emergency advisory to the patient now?" : "Close this FollowCare episode? The patient will be told their follow-up is complete.";
        if (!(G.confirm && confirm(q))) return;
      }
      submit.disabled = true; submit.textContent = "Sending…";
      var payload = Object.assign({ episodeId: episodeId, doctorName: (G.SMD_DOCTOR_NAME || "") }, form);
      API.action(payload).then(function (res) {
        if (res.body && res.body.ok) { toast(type === "close_episode" ? "Episode closed" : "Sent to patient"); renderDetail(episodeId); }
        else {
          submit.disabled = false; submit.textContent = submitLabel;
          var f = res.body && res.body.fields;
          errBox.appendChild(h("div", { "class": "fc-err", text: f ? Object.keys(f).map(function (k) { return f[k]; }).join(" ") : "Could not send. Please try again." }));
        }
      }, function () { submit.disabled = false; submit.textContent = submitLabel; errBox.appendChild(h("div", { "class": "fc-err", text: "Connection problem. Please try again." })); });
    });
    body.appendChild(submit);
  }

  // Photos are behind the app-gate + Firebase auth, so fetch WITH the Bearer header → blob → open (a plain
  // <a> would 401). Object URL is opened in a new tab; no PHI in the key.
  function viewMedia(key) {
    idToken().then(function (tok) {
      G.fetch(BASE + "/media?key=" + encodeURIComponent(key), { headers: hdr(tok) }).then(function (r) {
        if (!r.ok) { toast("Could not load photo"); return; }
        r.blob().then(function (b) { try { G.open(URL.createObjectURL(b), "_blank"); } catch (e) { toast("Could not open photo"); } });
      }, function () { toast("Could not load photo"); });
    });
  }
  function fmtCommTime(ms) { try { return new Date(ms).toLocaleString(); } catch (e) { return ""; } }
  function renderCommHistory(episodeId, ep) {
    var body = actionSheet(episodeId, ep, function () { renderDetail(episodeId); });
    body.appendChild(h("div", { style: "font-size:17px;font-weight:800;margin:12px 0 12px", text: "Communication History" }));
    var list = h("div"); body.appendChild(list);
    list.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
    API.comms(episodeId).then(function (res) {
      list.innerHTML = "";
      var items = (res.body && res.body.items) || [];
      if (!items.length) { list.appendChild(h("div", { "class": "fc-empty", text: "No communication yet." })); return; }
      items.forEach(function (c) {
        var inbound = c.dir === "in";
        var label = CM.entryLabel(c);
        var card = h("div", { "class": "fc-cm" + (inbound ? " in" : "") + (c.priority === "high" ? " high" : "") }, [
          h("div", { "class": "fc-cm-h" }, [
            document.createTextNode((inbound ? "⬅ " : "➡ ") + label),
            h("span", { "class": "fc-cm-st", text: inbound ? "" : (c.status || "sent") })
          ]),
          c.body ? h("div", { "class": "fc-cm-b", text: c.body }) : null,
          commPayloadEl(c),
          h("div", { style: "font-size:11px;color:var(--slate,#5a7184);margin-top:5px", text: fmtCommTime(c.createdMs) })
        ]);
        list.appendChild(card);
      });
    }).catch(function () { list.innerHTML = ""; list.appendChild(h("div", { "class": "fc-empty", text: "Could not load history." })); });
  }
  // Free-form doctor to patient chat. Reuses the existing thread (GET /comms) + the "question" action
  // (POST /action), so the patient can reply from their secure portal link. Bodies stay encrypted server-side.
  function renderChat(episodeId, ep) {
    var body = actionSheet(episodeId, ep, function () { renderDetail(episodeId); });
    body.appendChild(h("div", { style: "font-size:17px;font-weight:800;margin:12px 0 10px", text: "Chat with patient" }));
    var thread = h("div", { style: "display:flex;flex-direction:column;gap:8px;margin-bottom:12px;max-height:52vh;overflow:auto" });
    body.appendChild(thread);
    function load() {
      thread.innerHTML = ""; thread.appendChild(h("div", { "class": "fc-empty", text: "Loading…" }));
      API.comms(episodeId).then(function (res) {
        thread.innerHTML = "";
        var items = ((res.body && res.body.items) || []).filter(function (c) { return (c.body && String(c.body).trim()) || c.dir === "in"; });
        if (!items.length) { thread.appendChild(h("div", { "class": "fc-empty", text: "No messages yet. Send the first one below." })); return; }
        items.forEach(function (c) {
          var inbound = c.dir === "in";
          thread.appendChild(h("div", { style: "max-width:82%;padding:8px 11px;border-radius:12px;font-size:13.5px;line-height:1.35;" + (inbound ? "align-self:flex-start;background:var(--panel,#f1f5f4);color:var(--ink,#14202b);border:1px solid var(--line,#dbe4e2)" : "align-self:flex-end;background:#0e6e63;color:#fff") }, [
            h("div", { text: c.body || "(message)" }),
            h("div", { style: "font-size:10.5px;opacity:.75;margin-top:3px", text: fmtCommTime(c.createdMs) })
          ]));
        });
        try { thread.scrollTop = thread.scrollHeight; } catch (e) {}
      }).catch(function () { thread.innerHTML = ""; thread.appendChild(h("div", { "class": "fc-empty", text: "Could not load the chat." })); });
    }
    load();
    var input = h("textarea", { rows: "2", placeholder: "Type a message to your patient…", style: "width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line,#dbe4e2);border-radius:10px;font-size:14px;resize:vertical;font-family:inherit" });
    var send = h("button", { "class": "fc-btn", style: "margin-top:8px;width:100%", text: "Send message" });
    send.addEventListener("click", function () {
      var text = String(input.value || "").trim();
      if (!text) { toast("Type a message first"); return; }
      send.disabled = true; send.textContent = "Sending…";
      API.action({ episodeId: episodeId, type: "question", body: text, doctorName: (G.SMD_DOCTOR_NAME || "") }).then(function (r) {
        if (r.body && r.body.ok) { input.value = ""; toast("Message sent to patient"); load(); }
        else { toast((r.body && r.body.error) === "not_configured" ? "FollowCare not configured" : "Could not send"); }
        send.disabled = false; send.textContent = "Send message";
      }).catch(function () { toast("Connection problem"); send.disabled = false; send.textContent = "Send message"; });
    });
    body.appendChild(input); body.appendChild(send);
    body.appendChild(h("div", { style: "font-size:11.5px;color:var(--slate,#5a7184);margin-top:8px", text: "Your patient gets a secure link by message and can reply from it. Message text stays private in FollowCare." }));
  }
  // Render the structured payload of a comm entry (vitals values, requested fields, photos, review date, etc.).
  function commPayloadEl(c) {
    var p = c.payload || {};
    if (c.type === "vitals" && p.vitals) {
      var parts = Object.keys(p.vitals).map(function (k) { var vd = CM.VITALS[k]; var val = p.vitals[k]; if (val && typeof val === "object") val = val.sys + "/" + val.dia; return (vd ? vd.label : k) + ": " + val + (vd ? " " + vd.unit : ""); });
      return h("div", { "class": "fc-cm-b", text: parts.join("  ·  ") });
    }
    if (c.type === "vitals_request" && p.fields) return h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "Requested: " + p.fields.map(function (k) { return (CM.VITALS[k] || {}).label || k; }).join(", ") });
    if ((c.type === "photo" || p.mediaKeys) && p.mediaKeys && p.mediaKeys.length) {
      return h("div", {}, p.mediaKeys.map(function (k) { return h("button", { "class": "fc-btn sec", style: "margin:4px 6px 0 0;font-size:12.5px;padding:7px 11px;min-height:auto", onclick: function () { viewMedia(k); }, text: "📷 View photo" }); }));
    }
    if (c.type === "earlier_review" && p.when) return h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "Review: " + String(p.when).replace(/_/g, " ") });
    if (c.type === "education" && p.ref) return h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "Material: " + p.ref });
    if (c.type === "close_episode" && p.reason) return h("div", { style: "font-size:12.5px;color:var(--slate,#5a7184)", text: "Closed: " + String(p.reason).replace(/_/g, " ") + (p.notes ? ": " + p.notes : "") });
    return null;
  }

  // ---- MAiTRI (Medical Adaptive Intelligence for Treatment & Recovery Integration) -------------
  // Branded AI-recovery-companion dashboard inside FollowCare: at-a-glance recovery metrics, the red-flag
  // triage list, voice-calling status, and a jump to voice/escalation settings. Reuses the FollowCare API,
  // stat components and escalation palette so it stays one design language. No new endpoint, no new script.
  function maitriWindows(v) {
    if (!v) return "";
    function hh(n) { n = +n || 0; return (n < 10 ? "0" + n : n) + ":00"; }
    return hh(v.morningStart) + "-" + hh(v.morningEnd) + "  &  " + hh(v.eveningStart) + "-" + hh(v.eveningEnd);
  }
  function maitriHero(sv) {
    var on = !!(sv && sv.voice && sv.voice.enabled);
    var wrap = h("div", { "class": "mai-hero", style: "position:relative;overflow:hidden" });
    wrap.innerHTML =
      '<div class="mai-aura"></div>' +
      '<div class="mai-live"><span class="mai-dot" aria-hidden="true"></span>' + (on ? "Live" : "Standby") + '</div>' +
      '<img class="mai-logo" src="/maitri-logo.png" alt="MAiTRI logo">' +
      // Preserve the official lockup, including the full expansion of MAiTRI.
      '<img class="mai-wordmark" src="/maitri-wordmark.png" alt="MAiTRI, Medical Adaptive Intelligence for Treatment &amp; Recovery Integration">' +
      '<div class="mai-language">Speaks 10 Indian languages + English</div>' +
      '<span class="mai-mark" aria-hidden="true"></span>';
    return wrap;
  }
  function maitriStatus(sv) {
    var on = !!(sv && sv.voice && sv.voice.enabled), col = on ? ESC.green : ESC[""];
    return h("div", { "class": "fc-maitri-status" }, [
      pill(on ? "Voice calling ON" : "Voice calling OFF", col),
      h("div", { text: on ? "MAiTRI calls patients who miss their check-in, in their language." : "Turn on voice calling to enable AI wellbeing calls." })
    ]);
  }
  function maitriSection(t, n) {
    return h("div", { "class": "fc-maitri-section" }, [
      document.createTextNode(t),
      n != null ? h("span", { text: String(n) }) : null
    ]);
  }
  function renderMaitri(body) {
    setShellHeading(body, "MAiTRI", "Recovery intelligence");
    body.innerHTML = "";
    body.appendChild(h("button", { "class": "fc-btn sec fc-maitri-back", onclick: function () { renderDashboard(body); }, text: "‹ FollowCare" }));
    var host = h("div", { "class": "fc-maitri" }); body.appendChild(host);
    host.appendChild(maitriHero(null));
    host.appendChild(h("div", { "class": "fc-empty", text: "Loading MAiTRI…" }));
    Promise.all([
      API.episodes().catch(function () { return { body: {} }; }),
      API.voiceSettingsGet().catch(function () { return { body: {} }; })
    ]).then(function (r) {
      var eps = (r[0].body && r[0].body.episodes) || [];
      var sv = (r[1].body && r[1].body.settings) || null;
      host.innerHTML = "";
      host.appendChild(maitriHero(sv));
      var list = sortEpisodes(eps), c = counts(list);
      host.appendChild(h("div", { "class": "fc-q-metrics" }, [
        ccBox(c.total, "Recovering"), ccBox(c.red, "Urgent"), ccBox(c.orange + c.yellow, "Watch"), ccBox(c.green, "On track")
      ]));
      host.appendChild(maitriStatus(sv));
      var urgent = list.filter(function (e) { return e.escalation === "red" || e.escalation === "orange"; });
      host.appendChild(maitriSection("Needs attention", urgent.length));
      if (!urgent.length) host.appendChild(h("div", { "class": "fc-empty", text: "No red flags right now. Everyone is on track." }));
      else urgent.slice(0, 8).forEach(function (ep) { host.appendChild(episodeRow(ep)); });
      // Same pairing as the dashboard, so the two screens do not disagree about how actions look.
      host.appendChild(h("div", { "class": "fc-maitri-actions" }, [
        h("button", { "class": "fc-btn", onclick: function () { renderVoiceSettings(body); }, text: "Voice & escalation" }),
        h("button", { "class": "fc-btn sec", onclick: function () { renderEnroll(body); }, text: "+ Enroll a patient" })
      ]));
    }).catch(function () {
      host.innerHTML = ""; host.appendChild(maitriHero(null));
      host.appendChild(h("div", { "class": "fc-empty", text: "Could not load MAiTRI. Check your connection." }));
    });
  }
  function maitri() { if (!enabled()) { toast("FollowCare is not enabled."); return; } withReady(shell(), renderMaitri); }

  var PUB = {
    open: open, openEnroll: openEnroll, close: close, enabled: enabled, maitri: maitri,
    openActions: openActions, actionsEnabled: actionsEnabled,
    // Deep link (from a FollowCare push tap) straight to one patient's recovery detail.
    openDetail: function (id) { try { open(); } catch (e) {} try { renderDetail(id); } catch (e) {} },
    // pure, testable:
    validateEnroll: validateEnroll, escalationMeta: escalationMeta, statusMeta: statusMeta,
    sortEpisodes: sortEpisodes, fmtWhen: fmtWhen, counts: counts, enrollError: enrollError,
    hospitalSetErrorText: hospitalSetErrorText, memberErrorText: memberErrorText,
    _api: API, _version: 1
  };
  if (typeof module !== "undefined" && module.exports) module.exports = PUB;
  G.FollowCare = PUB;
})();
