/* StewardMD — Privacy & Data Controls (consent gate + data-subject controls).
 * ---------------------------------------------------------------------------
 * Layer over the minified app.js via the same window.SMD_* seam used elsewhere.
 * NOTHING here changes the clinical engine, scoring, or the AI recommendation.
 *
 * PR-A scope (this file, grows in later PRs):
 *   • SMD_CONSENT — record/read/update a per-user consent record.
 *       signed-in  → Firestore  users/{uid}/consent/current   (rules-enforced)
 *       guest      → localStorage smd_consent_guest            (best-effort)
 *   • Consent gate — a blocking modal with 2 required + 1 optional checkbox,
 *     shown before a user can use AI analysis / upload patient info. Continue
 *     is disabled until BOTH required boxes are ticked. Links to the Privacy
 *     Notice (#privacyModal). Reversible via localStorage smd_privacy_gate=0.
 *   • Defense-in-depth: SMD_AI.* is guarded so AI calls await consent.
 *
 *   • Cloud AI permission (Apple 5.1.2(i)): the first request that would send content to an
 *     outside AI company waits for Allow. Kept apart from the consent record above: neither the
 *     splash tick nor an older consent satisfies it. Checked on fetch, the one path all AI calls use.
 *
 * Versions/contacts come from SMD_PRIVACY (privacy-config.js) — never hardcoded.
 */
(function () {
  "use strict";
  if (!window.SMD_PRIVACY) return;                       // config must load first
  var P = window.SMD_PRIVACY, CFG = P.cfg;
  var GUEST_KEY = "smd_consent_guest";

  function nowISO() { try { return new Date().toISOString(); } catch (e) { return ""; } }
  function auth() { return window.SMD_AUTH || null; }
  function db() { return window.SMD_DB || null; }
  function uid() { try { return (auth() && auth().currentUser && auth().currentUser.uid) || null; } catch (e) { return null; } }
  function isSignedIn() { return !!uid(); }

  // ── consent record ────────────────────────────────────────────────────────
  function consentDocRef() {
    var u = uid(); if (!u || !db()) return null;
    return db().collection("users").doc(u).collection("consent").doc("current");
  }
  function readGuest() { try { return JSON.parse(localStorage.getItem(GUEST_KEY) || "null"); } catch (e) { return null; } }
  function writeGuest(rec) { try { localStorage.setItem(GUEST_KEY, JSON.stringify(rec)); } catch (e) {} }

  // Returns a Promise<record|null>.
  function getConsent() {
    var ref = consentDocRef();
    if (ref) {
      return ref.get().then(function (s) { return s.exists ? s.data() : null; }).catch(function () { return readGuest(); });
    }
    return Promise.resolve(readGuest());
  }

  // Is a record current for the live policy/terms versions?
  function isCurrent(rec) {
    return !!(rec && rec.consentAcceptedAt && rec.clinicalAuthorityConfirmedAt
      && rec.privacyPolicyVersion === CFG.privacyPolicyVersion
      && rec.termsVersion === CFG.termsVersion);
  }

  // Persist a fresh consent record. optionalImprovement = boolean (checkbox C).
  function recordConsent(optionalImprovement) {
    var t = nowISO();
    var rec = {
      userId: uid() || "guest",
      privacyPolicyVersion: CFG.privacyPolicyVersion,
      termsVersion: CFG.termsVersion,
      consentAcceptedAt: t,
      clinicalAuthorityConfirmedAt: t,
      optionalImprovementConsent: !!optionalImprovement,
      optionalImprovementConsentAt: optionalImprovement ? t : null,
      updatedAt: t
    };
    var ref = consentDocRef();
    writeGuest(rec);                                     // always mirror locally
    if (ref) return ref.set(rec, { merge: true }).then(function () { return rec; }).catch(function () { return rec; });
    return Promise.resolve(rec);
  }

  // Update ONLY the optional-improvement consent (Settings toggle / withdrawal).
  function setOptionalConsent(on) {
    var t = nowISO(), patch = { optionalImprovementConsent: !!on, optionalImprovementConsentAt: on ? t : null, updatedAt: t };
    var g = readGuest() || {}; g.optionalImprovementConsent = !!on; g.optionalImprovementConsentAt = on ? t : null; g.updatedAt = t; writeGuest(g);
    var ref = consentDocRef();
    if (ref) return ref.set(patch, { merge: true }).then(function () { return true; }).catch(function () { return false; });
    return Promise.resolve(true);
  }

  window.SMD_CONSENT = {
    get: getConsent, isCurrent: isCurrent, record: recordConsent,
    setOptional: setOptionalConsent, isSignedIn: isSignedIn
  };

  // ── consent gate UI ─────────────────────────────────────────────────────
  var _gateOpen = false, _pending = [];   // callbacks awaiting a resolution (bool)

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }

  function resolveAll(v) { var cbs = _pending.slice(); _pending = []; cbs.forEach(function (cb) { try { cb(v); } catch (e) {} }); }

  function closeGate() {
    var ov = document.getElementById("consentOverlay");
    if (ov) { ov.classList.remove("show"); ov.setAttribute("aria-hidden", "true"); }
    _gateOpen = false;
  }

  // UNIFIED SINGLE GATE: there is ONE consent screen — the entry splash
  // (#consentOverlay in index.html), a comprehensive single-tick acknowledgment.
  // This module NEVER renders its own second card anymore; openGate simply shows
  // that splash. Acceptance is handled by the #splashContinueBtn hook in init()
  // (records consent + resolves any pending ensureConsent waiters). The optional
  // de-identified-data consent is NOT on the gate — it's an opt-in in Settings ›
  // Privacy & Data Controls (default off), so consent stays specific + withdrawable.
  function openGate() {
    if (_gateOpen) return;
    var ov = document.getElementById("consentOverlay");
    if (ov) {
      _gateOpen = true;
      try { ov.style.zIndex = "10002"; } catch (e) {}   // above all sheets including #maikSheet (z-index 999)
      if (!ov.classList.contains("show")) {
        ov.setAttribute("aria-hidden", "false");
        ov.classList.add("show");
      }
      return;
    }
    // Splash not in DOM (unexpected) → do not spawn a second UI; don't block.
    resolveAll(true);
  }

  // Promise<boolean> — resolves true when consent is current (showing the gate
  // if needed). If the gate is off (flag) we treat as satisfied (no block).
  function ensureConsent() {
    if (!P.gateOn()) return Promise.resolve(true);
    return getConsent().then(function (rec) {
      if (isCurrent(rec)) return true;
      // Grandfathering: if the clinician has already accepted consent and confirmed
      // clinical authority in a prior version, a terms bump must NEVER dead-end their active
      // consultation. Auto-update the record to current in the background and let the query proceed.
      if (rec && rec.consentAcceptedAt && rec.clinicalAuthorityConfirmedAt) {
        try { recordConsent(rec.optionalImprovementConsent); } catch (e) {}
        return true;
      }
      return new Promise(function (resolve) { _pending.push(resolve); openGate(); });
    });
  }
  window.SMD_CONSENT.ensure = ensureConsent;

  // ── proactive gate after sign-in + defense-in-depth AI guard ──────────────
  function maybePrompt() {
    if (!P.gateOn() || !isSignedIn()) return;
    getConsent().then(function (rec) { if (!isCurrent(rec)) openGate(); });
  }

  function guardAI() {
    var AI = window.SMD_AI; if (!AI || AI.__privacyGuarded) return;
    ["explain", "explainGrounded", "explainGroundedStream", "research", "vision", "visionText"].forEach(function (m) {
      var orig = AI[m]; if (typeof orig !== "function") return;
      AI[m] = function () { var args = arguments, self = this; return ensureConsent().then(function (ok) { if (!ok) return Promise.reject(new Error("Consent required to use AI analysis.")); return orig.apply(self, args); }); };
    });
    // "Turn on MaiK" after a Not now: ask again at the next question instead of staying off.
    var setFlag = AI.setFlag;
    if (typeof setFlag === "function") AI.setFlag = function (on) { if (on && aiState() === "0") { try { localStorage.removeItem(AI_KEY); } catch (e) {} } return setFlag.apply(this, arguments); };
    AI.__privacyGuarded = true;
  }

  // ── cloud AI permission ─────────────────────────────────────────────────
  // "1" allowed, "0" declined, unset = ask. Change the key name when the companies or the data change.
  var AI_KEY = "smd_ai_cloud_ok1", _aiAsk = null, _aiTold = 0;
  var AI_RE = /\/api\/(?:(?:ai|thorex|sknx|fundx|kardiox)\/|retrieve(?:[\/?]|$)|verify-doctor(?:[\/?]|$)|research\/(?!.*extractions\/device).*(?:ai-draft|suggest|paper-card|topics|scibot|gap-check|read-any-paper|internal\/llm|\/jobs))/;
  var AI_SKIP = /\/api\/(?:ai\/(?:health|usage|status|admin|figures)|[a-z]+\/(?:health|feedback))(?:[\/?]|$)/;
  var AI_OFF_TEXT = "Cloud AI is off. Turn it on in Settings, Safety and clinical.";
  function aiState() { try { return localStorage.getItem(AI_KEY); } catch (e) { return null; } }
  function setAi(on) { try { localStorage.setItem(AI_KEY, on ? "1" : "0"); } catch (e) {} }
  function sendsToAi(url, method) { url = String(url || ""); return !/^(?:GET|HEAD|OPTIONS|DELETE)?$/i.test(method || "") && AI_RE.test(url) && !AI_SKIP.test(url); }
  function askAi() {
    if (_aiAsk) return _aiAsk;
    _aiAsk = new Promise(function (resolve) {
      var D = document, back = D.activeElement, ov = D.createElement("div");
      ov.id = "smdAiAsk";
      ov.innerHTML = '<style>#smdAiAsk{position:fixed;inset:0;z-index:2147482500;display:flex;align-items:flex-end;justify-content:center;background:rgba(15,23,42,.55)}' +
        '#smdAiAsk section{box-sizing:border-box;width:100%;max-width:460px;max-height:92vh;overflow:auto;padding:20px 20px calc(20px + env(safe-area-inset-bottom,0px));border-radius:16px 16px 0 0;background:var(--panel,#fff);color:var(--ink,#14202b);font:400 15px/1.5 var(--sans,system-ui)}' +
        '@media(min-width:520px){#smdAiAsk{align-items:center}#smdAiAsk section{border-radius:16px}}' +
        '#smdAiAsk h2{margin:0 0 8px;font:600 20px/1.3 var(--sans,system-ui);outline:none}#smdAiAsk p{margin:0 0 12px}#smdAiAsk b{font-weight:600}' +
        '#smdAiAsk a{display:inline-flex;align-items:center;min-height:44px;color:var(--teal,#0e6e63)}#smdAiAsk div{display:flex;gap:12px;margin-top:8px}' +
        '#smdAiAsk button{flex:1;min-height:48px;border-radius:12px;border:1.5px solid var(--teal,#0e6e63);font:600 16px var(--sans,system-ui);cursor:pointer;background:transparent;color:var(--teal,#0e6e63)}#smdAiAsk button[data-ok="1"]{background:#0e6e63;border-color:#0e6e63;color:#fff}</style>' +
        '<section role="dialog" aria-modal="true" aria-labelledby="smdAiAskT"><h2 id="smdAiAskT" tabindex="-1">Allow cloud AI?</h2>' +
        '<p>This feature sends what you enter to outside AI companies so they can prepare the answer.</p>' +
        '<p><b>What is sent:</b> your questions and case details, photos and documents you choose, and voice recordings that this device cannot turn into text.</p>' +
        '<p><b>Who receives it:</b> Runware, which runs OpenAI, Google Gemini and DeepSeek models. Google Cloud Vertex AI and Groq handle some requests.</p>' +
        '<p>Leave out patient names and ID numbers. Tools that work offline do not need this.</p>' +
        '<p>You can change this in Settings, Safety and clinical.</p>' +
        '<a href="https://stewardmd.in/privacy" target="_blank" rel="noopener">Privacy Policy</a>' +
        '<div><button type="button" data-ok="0">Not now</button><button type="button" data-ok="1">Allow</button></div></section>';
      function done(ok) { setAi(ok); _aiAsk = null; ov.remove(); try { back.focus(); } catch (e) {} resolve(ok); }
      ov.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-ok]"); if (b) done(b.getAttribute("data-ok") === "1"); });
      ov.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.stopPropagation(); return done(false); }
        if (e.key !== "Tab") return;
        var f = ov.querySelectorAll("a,button"), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (D.activeElement === first || D.activeElement.id === "smdAiAskT")) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && D.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      D.body.appendChild(ov);
      try { ov.querySelector("h2").focus(); } catch (e) {}
    });
    return _aiAsk;
  }
  function aiToast(m) { try { (window.SMD_toast || window.toast)(m); } catch (e) {} }
  // Same shape the screens already read when AI is switched off ({ error: "ai-off" }).
  function aiRefusal() {
    if (Date.now() - _aiTold > 4000) { _aiTold = Date.now(); aiToast(AI_OFF_TEXT); }
    return new Response(JSON.stringify({ error: "ai-off", message: AI_OFF_TEXT, matches: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  (function () {
    var send = window.fetch; if (typeof send !== "function" || send._smdAiAsk) return;
    var f = function (input, init) {
      var self = this, args = arguments, req = input && typeof input === "object" && "url" in input ? input : null;
      if (aiState() === "1" || !sendsToAi(req ? req.url : input, (init && init.method) || (req && req.method))) return send.apply(self, args);
      if (aiState() === "0") return Promise.resolve(aiRefusal());
      return askAi().then(function (ok) {
        if (!ok) return aiRefusal();
        var sig = (init && init.signal) || (req && req.signal);
        if (sig && sig.aborted) aiToast("Cloud AI is on. Please try again.");   // the caller gave up while the question was open
        return send.apply(self, args);
      });
    };
    f._smdAiAsk = true; if (send._smdPaywrap) f._smdPaywrap = true;
    window.fetch = f;
  })();
  window.SMD_AI_PERMISSION = { KEY: AI_KEY, allowed: function () { return aiState() === "1"; }, set: setAi, ask: askAi, sendsToAi: sendsToAi };

  // Populate the Privacy Notice (#privacyModal) from config so versions,
  // contact and the provider list are single-sourced (never hardcoded twice).
  function populateNotice() {
    try {
      var eff = document.getElementById("pnEffective"); if (eff) eff.textContent = CFG.effectiveDate;
      var c = document.getElementById("pnContact"); if (c) { c.textContent = CFG.contactEmail; c.setAttribute("href", "mailto:" + CFG.contactEmail); }
      var ul = document.getElementById("pnProviders");
      if (ul && Array.isArray(CFG.serviceProviders) && CFG.serviceProviders.length) {
        ul.innerHTML = CFG.serviceProviders.map(function (p) { return "<li><strong>" + esc(p.name) + "</strong>: " + esc(p.role) + "</li>"; }).join("");
      }
    } catch (e) {}
  }

  function init() {
    populateNotice();
    guardAI();
    // UNIFIED GATE: the entry splash's single required tick now covers the privacy +
    // clinical-authority consents too. When it's accepted, record a current consent so
    // this separate gate (ensureConsent / maybePrompt) never appears as a 2nd screen.
    // We record the REQUIRED consents only; the OPTIONAL de-identified-data use is NOT
    // bundled into a mandatory tick (kept as an opt-in in Settings › Privacy & Data
    // Controls), so consent stays specific and separately withdrawable.
    try {
      var sb = document.getElementById("splashContinueBtn");
      if (sb && !sb.__consentHooked) {
        sb.__consentHooked = true;
        sb.addEventListener("click", function () {
          try { recordConsent(false); } catch (e) {}   // optional consent → Settings, default off
          closeGate();                                  // hide the splash overlay
          resolveAll(true);                             // release any AI/entry waiters
        });
      }
      // ✕ / dismiss on the splash → treat as declined so waiters don't hang.
      var cx = document.getElementById("consentClose");
      if (cx && !cx.__consentHooked) {
        cx.__consentHooked = true;
        cx.addEventListener("click", function () { closeGate(); resolveAll(false); });
      }
    } catch (e) {}
    // Attach to auth state so the gate appears right after sign-in.
    var tries = 0, t = setInterval(function () {
      guardAI();
      if (auth() && typeof auth().onAuthStateChanged === "function") {
        clearInterval(t);
        try { auth().onAuthStateChanged(function () { maybePrompt(); }); } catch (e) {}
        maybePrompt();
      } else if (++tries > 80) { clearInterval(t); maybePrompt(); }
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
