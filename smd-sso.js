/* StewardMD: ONE sign-in for the whole app (window.SMD_SSO).
 * ============================================================================================================
 * Owner 2026-12-19: "After sign in AnatoMotion is again asking for sign in ... I have seen the same with CliniX and
 * other modules. All should have one single sign-in, unified, and once signed in it should be signed in everywhere
 * in the app, every module, and based on subscription available to the user or not it should allow that module.
 * Fix this forever."
 *
 * WHY MODULES ASKED AGAIN. "Signed in" meant two different things in the app:
 *   a. the saved account record (localStorage stewardmd_account, written by app.js). The sign-in gate, Home and the
 *      account sheet read this one, so the app looked signed in;
 *   b. a live Firebase session that can hand out an ID token. The server only believes (b), so every module that loads
 *      from the server (AnatoMotion 3D, CliniX sounds and photos, PrepNucleus questions, lesson pictures) needs it.
 * (b) is restored from the phone a moment AFTER the app opens (Firebase loads lazily, then reads its saved session),
 * and each module looked for a token on its own: about 100 files call currentUser / getIdToken directly. A module that
 * asked before the session was back, or after it was lost, got "no token" while the app still said "signed in", so it
 * showed its own "Sign in" text. Signing in again from that screen was impossible, because the gate believed (a).
 *
 * THE ONE PIPELINE (this file):
 *   - state(): "restoring" until Firebase has answered once, then "in" or "out". Firebase is the only source of truth,
 *     because it is the only identity the server accepts. The StewardMD ID (SMD-XXXXXX) and every per-user cache hang
 *     off its uid.
 *   - ready(ms) waits for that first answer (and loads Firebase if nobody has yet). token() waits for ready() and then
 *     returns a fresh ID token, so no module ever sees "no token" just because it opened early.
 *   - signedIn() is what every screen asks. While restoring it trusts the saved account; once Firebase has answered it
 *     is exactly "Firebase has a user". When Firebase says no user but the saved account says signed in, the session
 *     really is gone: the ONE sign-in sheet (#accountGate) comes back with "please sign in again", once, for the whole
 *     app (account-required.js), instead of every module asking on its own.
 *   - access(moduleId) / open(moduleId, fn) is the one door for modules: signed in, then entitled. Subscriptions are
 *     not live yet (payments and public rollout first), so every signed-in user gets every module. When they go live,
 *     the owner switches MODULE_SUBSCRIPTIONS_LIVE on the server (KV billing:cfg flags) and /api/access tells the app
 *     which modules this account holds; the server enforces the same rule on the module's files
 *     (functions/_module_access.js). No module code changes.
 *   - onChange(fn) fires on sign-in, sign-out and account switch. The bank session (prep-bank-client.js) and the token
 *     cache (id-token.js) are dropped on every change, so account B never uses account A's session.
 * Kill switch: localStorage smd_sso = "0" keeps the old behaviour (modules read Firebase themselves, the gate reads
 * only the saved account). ES5, no dependencies, safe to load before app.js.
 */
(function (G) {
  "use strict";
  var ACCOUNT_KEY = "stewardmd_account";
  var DIAG_KEY = "smd_sso_diag";
  var ACCESS_KEY = "smd_access:";            // + uid: last /api/access answer for that account
  var CONFIRM_OUT_MS = 1500;                 // a "no user" answer is re-checked once after this long
  var DEFAULT_WAIT_MS = 10000;               // the longest a module waits for the saved session to come back

  /* Modules that open behind the one door. id -> { name, plan }. plan "free" never needs a subscription; "pro"
   * needs one once subscriptions are live. The server keeps the same ids (functions/_module_access.js). */
  var MODULES = {
    anatomotion: { name: "AnatoMotion", plan: "pro" },
    clinix: { name: "CliniX", plan: "pro" },
    prep: { name: "PrepNucleus", plan: "pro" },
    narke: { name: "Anaesthetica", plan: "pro" },
    tokos: { name: "Tokos", plan: "pro" },
    otos: { name: "Otós", plan: "free" },
    neuron: { name: "Neûron", plan: "free" },
    psyche: { name: "Psychē", plan: "free" },
    osteon: { name: "Ostéon", plan: "free" },
    endolab: { name: "EndoVision", plan: "pro" },
    kardiox: { name: "KardiQ X", plan: "pro" },
    kxlearn: { name: "Learn ECG", plan: "pro" },
    kardia: { name: "KardiQ X", plan: "pro" },
    ophthalmos: { name: "Ophthalmos", plan: "pro" },
    atlas: { name: "RadioAnatome", plan: "pro" },
    surgx: { name: "SURGX", plan: "pro" },
    thorex: { name: "ThoreX", plan: "pro" },
    sknx: { name: "SknX", plan: "pro" },
    retinalscan: { name: "FundX", plan: "pro" },
    pglog: { name: "PG Logbook", plan: "pro" },
    cme: { name: "CME", plan: "pro" },
    research: { name: "ResearchMD", plan: "pro" }
  };

  function off() { try { return G.localStorage && G.localStorage.getItem("smd_sso") === "0"; } catch (e) { return false; } }
  function readAccount() { try { return JSON.parse(G.localStorage.getItem(ACCOUNT_KEY) || "null"); } catch (e) { return null; } }
  /* A saved account that stands for a real (Firebase) sign-in. A "tester" record is what the removed tester login left
   * behind: it never counts as signed in. */
  function realAccount(a) {
    if (!a || typeof a !== "object" || a.type === "guest" || a.type === "tester") return false;
    return a.type === "google" || a.type === "apple" || a.type === "email" || a.providerType === "email" || !!a.email;
  }

  function fbAuth() { try { return G.SMD_AUTH || null; } catch (e) { return null; } }
  function fbUser() { try { var a = fbAuth(); return (a && a.currentUser) || null; } catch (e) { return null; } }

  var _state = "restoring", _uid = null, _restoredAt = 0, _bootAt = Date.now();
  var _subs = [], _readyWaiters = [], _hooked = false;

  function now() { return Date.now(); }
  function diag(o) {
    try {
      o.at = new Date().toISOString();
      G.localStorage.setItem(DIAG_KEY, JSON.stringify(o));
      if (G.console && G.console.log) G.console.log("[StewardMD] sign-in: " + JSON.stringify(o));
    } catch (e) {}
  }
  function emit() {
    var snap = { state: _state, uid: _uid };
    for (var i = 0; i < _subs.length; i++) { try { _subs[i](snap); } catch (e) {} }
    try {
      if (G.dispatchEvent && typeof G.CustomEvent === "function") G.dispatchEvent(new G.CustomEvent("smd:auth", { detail: snap }));
    } catch (e) {}
  }
  function settleReady() {
    var w = _readyWaiters; _readyWaiters = [];
    for (var i = 0; i < w.length; i++) { try { w[i](); } catch (e) {} }
  }
  /* Every per-account cache that lives in memory is dropped when the account changes. */
  function dropSessionCaches() {
    try { if (G.PREP_BANK_CLIENT && G.PREP_BANK_CLIENT.clearSession) G.PREP_BANK_CLIENT.clearSession(); } catch (e) {}
    try { if (G.SMD_IDTOKEN_CLEAR) G.SMD_IDTOKEN_CLEAR(); } catch (e) {}
  }

  function setUser(u) {
    var uid = (u && u.uid) || null;
    var prevState = _state, prevUid = _uid;
    _uid = uid;
    _state = uid ? "in" : "out";
    if (!_restoredAt) {
      _restoredAt = now();
      var a = readAccount();
      diag({ restoreMs: _restoredAt - _bootAt, outcome: _state, account: a ? (a.type || "unknown") : "none", lost: !uid && realAccount(a) });
    } else if (!uid && prevState === "in") {
      diag({ outcome: "signed-out", account: (readAccount() || {}).type || "none" });
    }
    if (prevUid !== uid) dropSessionCaches();
    if (prevState !== _state || prevUid !== uid) {
      if (uid) loadAccess(uid);
      emit();
    }
    settleReady();
  }

  /* Firebase's first onAuthStateChanged answer is the restored session. A "no user" answer is confirmed once a moment
   * later before it counts as signed out, so a slow restore can never bring the sign-in sheet back by mistake. */
  function hook() {
    if (_hooked) return true;
    var a = fbAuth();
    if (!a || typeof a.onAuthStateChanged !== "function") return false;
    _hooked = true;
    var first = true;
    try {
      a.onAuthStateChanged(function (u) {
        if (u) { first = false; setUser(u); return; }
        if (first) {
          first = false;
          setTimeout(function () { setUser(fbUser()); }, CONFIRM_OUT_MS);
          return;
        }
        setUser(null);
      });
    } catch (e) { _hooked = false; return false; }
    return true;
  }
  var _polling = false;
  /* boot(load): attach to Firebase as soon as app.js has booted it. Firebase stays lazy (index.html loads it at idle so
   * it never competes with the first paint); only a module that needs the session now (ready()) asks for it early. */
  function boot(load) {
    if (off()) return;
    if (hook()) return;
    if (load) { try { if (typeof G.SMD_loadFirebase === "function") G.SMD_loadFirebase(); } catch (e) {} }
    if (_polling) return;
    _polling = true;
    var tries = 0;
    var t = setInterval(function () {
      if (hook() || ++tries > 1200) { clearInterval(t); _polling = false; }   // 1200 x 100 ms: two minutes
    }, 100);
    try { if (t && t.unref) t.unref(); } catch (e) {}   // node tests only: never keep a test process alive
  }

  function state() { return off() ? (fbUser() ? "in" : "restoring") : _state; }
  function uid() { var u = fbUser(); return (u && u.uid) || _uid || null; }

  /* ready(ms): resolves once Firebase has answered (signed in or not), or after ms. Resolves the user or null. */
  function ready(ms) {
    if (_state !== "restoring" || off()) return Promise.resolve(fbUser());
    boot(true);
    return new Promise(function (resolve) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; resolve(fbUser()); } }, ms > 0 ? ms : DEFAULT_WAIT_MS);
      _readyWaiters.push(function () { if (!done) { done = true; clearTimeout(t); resolve(fbUser()); } });
    });
  }

  /* signedIn(): the one answer every screen should use. */
  function signedIn() {
    if (fbUser()) return true;
    var a = readAccount();
    if (off() || _state === "restoring") return realAccount(a);
    return false;
  }
  /* sessionLost(): the saved account says signed in, but Firebase has answered that there is no user. */
  function sessionLost() { return !off() && _state === "out" && !fbUser() && realAccount(readAccount()); }

  /* token({ force, wait }): a fresh Firebase ID token, waiting for the saved session to come back first. null when
   * nobody is signed in. Bounded: a hung getIdToken costs at most `wait` ms. Also primes id-token.js's cache. */
  function token(opts) {
    opts = opts || {};
    var wait = opts.wait > 0 ? opts.wait : DEFAULT_WAIT_MS;
    return ready(wait).then(function (u) {
      u = u || fbUser();
      if (!u || !u.getIdToken) return null;
      return new Promise(function (resolve) {
        var done = false;
        var t = setTimeout(function () { if (!done) { done = true; resolve(null); } }, wait);
        try {
          u.getIdToken(!!opts.force).then(function (tk) {
            if (done) return; done = true; clearTimeout(t);
            try { if (tk && G.SMD_IDTOKEN_SET) G.SMD_IDTOKEN_SET(tk); } catch (e) {}
            resolve(tk || null);
          }, function () { if (!done) { done = true; clearTimeout(t); resolve(null); } });
        } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(null); } }
      });
    });
  }

  /* savedToken(): token() for a lookup that also works signed out. Nobody signed in: null at once. Signed in but the session
   * is still coming back: waits for it, but only briefly. */
  function savedToken() { return signedIn() ? token({ wait: 2000 }) : Promise.resolve(null); }
  /* email(): the signed-in account's email, "" when there is none. For showing a screen only; the server decides access. */
  function email() { var u = fbUser(); return (u && u.email) || ""; }

  function onChange(fn) { if (typeof fn === "function") _subs.push(fn); }

  /* ---------------- entitlements: one rule for every module ---------------- */
  var _access = null;   // { live, modules: { id: true|false } } for the current uid
  function readCachedAccess(id) { try { return JSON.parse(G.localStorage.getItem(ACCESS_KEY + id) || "null"); } catch (e) { return null; } }
  function loadAccess(id) {
    _access = readCachedAccess(id);
    var base = String(G.SMD_API_BASE || "");
    if (typeof G.fetch !== "function") return;
    token({ wait: 8000 }).then(function (tk) {
      if (!tk || id !== _uid) return null;
      return G.fetch(base + "/api/access", { method: "GET", headers: { "Authorization": "Bearer " + tk }, cache: "no-store" })
        .then(function (r) { return r && r.ok ? r.json() : null; });
    }).then(function (j) {
      if (!j || id !== _uid || typeof j !== "object") return;
      _access = { live: j.subscriptionsLive === true, modules: j.modules || {}, at: now() };
      try { G.localStorage.setItem(ACCESS_KEY + id, JSON.stringify(_access)); } catch (e) {}
      emit();
    }, function () {});
  }
  function subscriptionsLive() { return !!(_access && _access.live === true); }

  /* access(moduleId) -> { ok, reason }. reason: null | "signin" | "subscription". Never blocks while the saved session
   * is still being restored: the module opens, and its server files wait for the token (token() above). */
  function access(moduleId) {
    // Until Firebase has answered, nothing is refused here: the app's gate covers "no account at all", and the module's
    // server files wait for the restored session (token()).
    if (!signedIn() && !off() && _state !== "restoring") return { ok: false, reason: "signin" };
    var m = MODULES[moduleId];
    if (!m || m.plan === "free" || !subscriptionsLive()) return { ok: true, reason: null };
    var held = _access && _access.modules && _access.modules[moduleId];
    return held === true ? { ok: true, reason: null } : { ok: false, reason: "subscription" };
  }

  /* signIn(reason): bring back the ONE sign-in sheet. Resolves when Firebase has a user again. */
  function showGate(reason) {
    var D = G.document;
    if (!D) return;
    var g = D.getElementById("accountGate");
    if (!g) return;
    if (reason === "expired" || reason === "module") {
      var t = D.getElementById("accountTitle"), s = D.getElementById("accountSubtitle");
      if (t) t.textContent = "Please sign in again";
      if (s) s.textContent = "Your sign-in on this phone has ended. Sign in once and every module opens again.";
    }
    var x = D.getElementById("accountGateClose");
    if (x) x.style.display = "none";
    if (g.classList && g.classList.contains("hidden")) {
      g.classList.remove("hidden");
      try { G.SMD_track && G.SMD_track("sso_gate", { reason: reason || "signin" }); } catch (e) {}
    }
  }
  function signIn(reason) {
    showGate(reason || "module");
    if (fbUser()) return Promise.resolve(fbUser());
    return new Promise(function (resolve) {
      onChange(function (s) { if (s.state === "in") resolve(fbUser()); });
    });
  }

  /* open(moduleId, fn): the one door. Sign-in has ONE place, the app's sheet (account-required.js), so this door never
   * holds a module back for sign-in: it opens, and when the saved session is really gone the one sheet comes up over
   * it (the module's server files wait for the token and carry on after). Only a module the account does not hold,
   * once subscriptions are live, stays shut with the plan explainer. Returns true when fn ran. */
  function open(moduleId, fn) {
    if (off()) { fn(); return true; }
    var r = access(moduleId);
    if (r.ok || r.reason === "signin") {
      if (r.reason === "signin" && sessionLost()) showGate("expired");
      fn();
      return true;
    }
    try {
      var N = G.SMD_PRO_NOTICE;
      if (N && N.show) N.show((MODULES[moduleId] && MODULES[moduleId].name) || moduleId);
      else if (G.toast) G.toast("This module is part of a StewardMD plan.");
    } catch (e) {}
    return false;
  }

  G.SMD_SSO = {
    state: state, uid: uid, ready: ready, token: token, savedToken: savedToken, email: email, signedIn: signedIn, sessionLost: sessionLost,
    onChange: onChange, access: access, open: open, signIn: signIn, showGate: showGate, subscriptionsLive: subscriptionsLive,
    modules: function () { var o = {}; for (var k in MODULES) if (Object.prototype.hasOwnProperty.call(MODULES, k)) o[k] = MODULES[k]; return o; },
    stewardId: function () { try { return (G.SMD_STEWARD_ID && G.SMD_STEWARD_ID.my && G.SMD_STEWARD_ID.my(uid())) || null; } catch (e) { return null; } },
    _test: { setUser: setUser, realAccount: realAccount, reset: function () { _state = "restoring"; _uid = null; _restoredAt = 0; _subs = []; _readyWaiters = []; _hooked = false; _polling = false; _access = null; }, setAccess: function (a) { _access = a; } }
  };
  boot(false);
})(typeof window !== "undefined" ? window : globalThis);
