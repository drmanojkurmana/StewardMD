/* StewardMD — cached identity for AI usage attribution + per-user limits.
 * Caches the Firebase ID token (verified server-side → email) and the device id, ONCE, off the
 * load-critical path (requestIdleCallback). aiHeaders() reads the cached strings SYNCHRONOUSLY, so
 * there is NO per-call getIdToken — it cannot revive the native "signed-in hang". In memory only
 * (never localStorage); cleared on sign-out. */
(function () {
  "use strict";
  var _tok = null, _tokExp = 0, _dev = null;
  var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 1200); };
  function fbUser() { try { var a = window.SMD_AUTH || (window.firebase && firebase.auth && firebase.auth()); return a && a.currentUser; } catch (e) { return null; } }
  function applyToken(t, expMs) {
    if (!t) return;
    _tok = t;
    // Track the token's REAL expiry (Firebase ID tokens last ~1h) minus a 5-min safety margin, so we
    // never hand aiHeaders a token the server would reject as expired — that would silently drop the
    // caller to guest, losing their usage attribution and letting a capped user slip their cap.
    _tokExp = (expMs && isFinite(expMs) ? expMs : (Date.now() + 55 * 60 * 1000)) - 5 * 60 * 1000;
  }
  function refreshToken() {
    var u = fbUser();
    if (!u || !u.getIdToken) { _tok = null; _tokExp = 0; return; }   // signed out → clear the cache
    try {
      if (u.getIdTokenResult) {
        u.getIdTokenResult().then(function (r) {
          if (!r || !r.token) return;
          var exp = r.expirationTime ? Date.parse(r.expirationTime) : 0;
          // Within ~10 min of expiry: force a network refresh so the cache holds a fresh token.
          if (exp && Date.now() > exp - 10 * 60 * 1000) { u.getIdToken(true).then(function (t) { applyToken(t, Date.now() + 55 * 60 * 1000); }, function () {}); }
          else applyToken(r.token, exp);
        }, function () {});
      } else {
        u.getIdToken().then(function (t) { applyToken(t, 0); }, function () {});
      }
    } catch (e) {}
  }
  function refreshDevice() {
    try { if (window.SMD_DEVICE && SMD_DEVICE.getId) SMD_DEVICE.getId().then(function (id) { if (id) _dev = id; }, function () {}); } catch (e) {}
  }
  window.SMD_IDTOKEN = function () { return (_tok && Date.now() < _tokExp) ? _tok : null; };
  /* Fetch a fresh token NOW, bounded (owner, 2026-10-10: an owner saw "MaiK usage limit reached").
   * aiHeaders() only ever reads the cache, so a signed-in doctor whose cached token had lapsed (phone
   * asleep past the 25-min refresh, cold start before the idle prime) was sent as a GUEST and met the
   * guest limits. reasoning.js calls this only AFTER a quota refusal of a call sent without a token,
   * then retries once. Resolves the token, or null when signed out / on timeout (a hung getIdToken
   * costs at most `ms`, never the native signed-in hang). */
  window.SMD_IDTOKEN_REFRESH = function (ms) {
    var u = fbUser();
    /* One sign-in (smd-sso.js, owner 2026-12-19): right after the app opens, Firebase has not yet restored the saved
     * session, so "no user" here did not mean signed out. Wait for the restore (bounded by ms) instead of answering
     * null, which every module used to show as "Sign in". */
    if ((!u || !u.getIdToken) && window.SMD_SSO && SMD_SSO.token) return SMD_SSO.token({ force: true, wait: ms || 4000 });
    if (!u || !u.getIdToken) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms || 4000);
      try {
        u.getIdToken(true).then(function (tk) {
          if (done) return; done = true; clearTimeout(t);
          if (tk) applyToken(tk, Date.now() + 55 * 60 * 1000);
          resolve(tk || null);
        }, function () { if (!done) { done = true; clearTimeout(t); resolve(null); } });
      } catch (e) { if (!done) { done = true; clearTimeout(t); resolve(null); } }
    });
  };
  window.SMD_DEVICEID = function () { return _dev; };
  // smd-sso.js hands every token it fetches to this cache, and empties it when the account changes.
  function jwtExpMs(t) {
    try {
      var p = String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (p.length % 4) p += "=";
      var exp = JSON.parse(atob(p)).exp;
      return exp ? exp * 1000 : 0;
    } catch (e) { return 0; }
  }
  window.SMD_IDTOKEN_SET = function (t) { if (t) applyToken(t, jwtExpMs(t)); };
  window.SMD_IDTOKEN_CLEAR = function () { _tok = null; _tokExp = 0; };
  try { if (window.SMD_SSO && SMD_SSO.onChange) SMD_SSO.onChange(function () { idle(refreshToken); }); } catch (e) {}
  // Prime on sign-in changes + once at boot; refresh the token before it expires.
  try { if (window.SMD_ACCOUNT && SMD_ACCOUNT.onChange) SMD_ACCOUNT.onChange(function () { idle(refreshToken); }); } catch (e) {}
  try {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") { idle(refreshToken); }
    });
  } catch (e) {}
  idle(function () { refreshToken(); refreshDevice(); });
  setInterval(function () { idle(refreshToken); }, 25 * 60 * 1000);   // < token life, so a near-expiry token is caught + refreshed before the cache goes stale
})();

