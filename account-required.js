/* StewardMD: an account is required to use the app (owner, 2026-12-04: "No one should be able to use
 * the app without an account").
 *
 * Holes this closes:
 *   1. #accountGateClose, the X on the sign-in screen, closed the gate and left a signed-out person in
 *      the app ("Not signed in / Guest mode"). It is now never shown (CSS in index.html #gateNoGuestCss).
 *   2. A guest session started before guest access was removed was still honoured by app.js until it
 *      expired. Any guest (or old tester) account found here is dropped and the gate comes back.
 *   3. Any other path that hides the gate (an auth race, a failed sign-in, a future bug) is caught by
 *      the watchdog below: no account and no onboarding screen up -> the sign-in gate is shown again.
 *
 * Signed in = a saved account of type google / email / apple, or one with an email; or a
 * Firebase user already present (the account record is still being written). Pure checks are on
 * window.SMD_ACCOUNT_REQUIRED._pure for tests. Additive: never edits the minified app.js.
 */
(function () {
  "use strict";
  var G = typeof window !== "undefined" ? window : this;
  var KEY = "stewardmd_account";
  // Screens that come BEFORE the sign-in gate in the first-run flow, or that sit on top of it.
  var BEFORE_GATE = ["smdBootSplash", "introPoster", "splash", "smdOb2Pre"];

  function isSignedInAccount(a) {
    if (!a || typeof a !== "object") return false;
    if (a.type === "guest" || a.type === "tester") return false;
    return a.type === "google" || a.type === "email" || a.type === "apple" || !!a.email;
  }
  function isGuestAccount(a) { return !!a && typeof a === "object" && a.type === "guest"; }
  // The tester / reviewer login was removed (2026-12-21); a session it left on a phone is dropped like a guest one.
  function isRetiredAccount(a) { return isGuestAccount(a) || (!!a && a.type === "tester"); }

  function readAccount() { try { return JSON.parse(G.localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function firebaseUser() { try { return (G.SMD_AUTH && G.SMD_AUTH.currentUser) || null; } catch (e) { return null; } }
  /* One sign-in (smd-sso.js, owner 2026-12-19): once Firebase has answered, "signed in" means a live Firebase session,
   * the only identity the server accepts. A saved account whose session is gone used to keep this gate closed while
   * every module asked for sign-in on its own; now the gate comes back once, for the whole app. */
  function sso() { var S = G.SMD_SSO; return S && typeof S.signedIn === "function" ? S : null; }
  function signedIn() {
    var S = sso();
    if (S) return S.signedIn();
    return isSignedInAccount(readAccount()) || !!firebaseUser();
  }

  function shown(id) {
    var el = G.document && G.document.getElementById(id);
    if (!el || !el.isConnected) return false;
    if (el.classList.contains("hidden") || el.classList.contains("sbs-hide")) return false;
    try { var cs = G.getComputedStyle(el); return cs.display !== "none" && cs.visibility !== "hidden"; } catch (e) { return true; }
  }

  function showGate() {
    var g = G.document.getElementById("accountGate");
    if (!g) return;
    var x = G.document.getElementById("accountGateClose");
    if (x) x.style.display = "none";
    if (g.classList.contains("hidden")) {
      g.classList.remove("hidden");
      try { G.SMD_track && G.SMD_track("account_required_gate", {}); } catch (e) {}
    }
  }

  function check() {
    try {
      if (signedIn()) return;
      var a = readAccount();
      if (isRetiredAccount(a)) { try { G.localStorage.removeItem(KEY); } catch (e) {} }
      for (var i = 0; i < BEFORE_GATE.length; i++) if (shown(BEFORE_GATE[i])) return;   // first-run flow is still leading to the gate
      var S = sso();
      if (S && S.sessionLost && S.sessionLost() && S.showGate) { S.showGate("expired"); return; }
      showGate();
    } catch (e) {}
  }

  G.SMD_ACCOUNT_REQUIRED = { check: check, _pure: { isSignedInAccount: isSignedInAccount, isGuestAccount: isGuestAccount } };
  if (!G.document) return;

  // app.js decides the first screen on DOMContentLoaded; start watching after it has had its turn.
  function start() {
    setTimeout(check, 1200);
    setInterval(check, 1500);
    G.document.addEventListener("visibilitychange", function () { if (!G.document.hidden) check(); });
    G.addEventListener("pageshow", check);
    G.addEventListener("storage", function (e) { if (!e || e.key === KEY || e.key === null) check(); });
    G.addEventListener("smd:auth", function () { setTimeout(check, 0); });
    try {
      var g = G.document.getElementById("accountGate");
      if (g && G.MutationObserver) new G.MutationObserver(function () { setTimeout(check, 0); }).observe(g, { attributes: true, attributeFilter: ["class", "style"] });
    } catch (e) {}
  }
  if (G.document.readyState === "loading") G.document.addEventListener("DOMContentLoaded", start); else start();
})();
