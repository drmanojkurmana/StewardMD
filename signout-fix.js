/* StewardMD — complete sign-out (additive; NEVER edits the minified app.js).
 * ---------------------------------------------------------------------------
 * Bug: the app's "Sign out" (#sessionSignOut, the drawer's #smdSbSignOut and the
 * account sheet's button — the latter two forward to #sessionSignOut) clears the
 * LOCAL account object but never terminates the Firebase session. So on the reload
 * that follows, onAuthStateChanged still holds the user and SMD_applyGoogleUser
 * immediately re-hydrates the account — the user appears to "sign back in" instantly.
 *
 * Fix: intercept the sign-out click, actually end the Firebase session, then reload.
 *
 * CRITICAL: app.js's own #sessionSignOut handler calls location.reload() SYNCHRONOUSLY
 * during the same click. If we merely defer our teardown (e.g. setTimeout), that reload
 * fires first and cancels our pending work — Firebase is never signed out, so after the
 * reload onAuthStateChanged re-hydrates the account and the user has to click again.
 * So we run in the CAPTURE phase and stopImmediatePropagation() to SUPPRESS app.js's
 * premature reload, do the real teardown ourselves, and reload only once signOut resolves
 * (firebase.auth().signOut() resolves only after auth persistence is cleared, so on the
 * next load onAuthStateChanged fires with no user). Same technique native-auth.js uses to
 * override the Google button.
 *
 * NB: intentionally does NOT touch the native @capacitor-firebase/authentication plugin
 * or install any post-reload onAuthStateChanged guard — both destabilised the sign-in
 * path (native-auth.js's ensureFbAsync would report "Authentication is not ready yet",
 * and a lingering guard listener would sign fresh sign-ins straight back out).
 */
(function () {
  "use strict";
  var ACCOUNT_KEY = "stewardmd_account";

  function auth() {
    try { return window.SMD_AUTH || (window.firebase && window.firebase.auth && window.firebase.auth()); }
    catch (e) { return null; }
  }

  function fullSignOut() {
    // Stop Google One Tap / GIS from auto-selecting the same account again.
    try {
      var g = window.google;
      if (g && g.accounts && g.accounts.id && g.accounts.id.disableAutoSelect) g.accounts.id.disableAutoSelect();
    } catch (e) {}
    // Actually end the Firebase session (this is what app.js omits). The returned promise
    // resolves only after auth persistence is cleared — so awaiting it before reload is
    // what guarantees the account isn't re-hydrated on the next load.
    var a = auth();
    return releaseHospital().then(function () {
      if (a && a.signOut) return Promise.resolve(a.signOut()).catch(function () {});
    });
  }

  /* The hospital side leaves first, while its credentials still work (hospital-auth.js, bounded wait): the
   * staff session ends on this device, its patient screens are forgotten and this phone is taken off the
   * hospital's critical-result alerts. A failure is recorded and told on the next launch. Resolves whatever
   * happens: sign-out is never blocked by it. Every other sign-out route calls the same function. */
  function releaseHospital() {
    var HA = window.SMD_HOSPITAL_AUTH, P = window.SMD_WSQ_PUSH;
    try { if (HA && HA.releaseAccount) return Promise.resolve(HA.releaseAccount()).catch(function () {}); } catch (e) {}
    try { if (P && P.accountSignOut) return Promise.resolve(P.accountSignOut()).catch(function () {}); } catch (e) {}
    return Promise.resolve();
  }

  /* Bedside entries still waiting for a connection. They are not deleted and nobody else can see or send
   * them, but they are not in the record either, so say so before the person who can send them leaves. */
  function confirmUnsentEntries() {
    var n = 0;
    try { var HA = window.SMD_HOSPITAL_AUTH; if (HA && HA.unsentEntries) n = HA.unsentEntries(); } catch (x) {}
    if (!n) return true;
    try {
      return window.confirm((n === 1 ? "1 ward entry has" : n + " ward entries have") + " not reached the hospital record yet.\n\n" +
        (n === 1 ? "It stays on this device and is" : "They stay on this device and are") + " sent only when you sign in to the ward here again. Tell your team what is missing.\n\n" +
        "Sign out anyway? Cancel to stay signed in and send first.");
    } catch (x) { return true; }
  }

  /* Tell the feature modules to wipe their per-person data.
   *
   * CliniX, SknX, ThoreX, KardioX and SURGX each register a wipe() on these event names and have
   * done since they were written - but nothing in the app had ever DISPATCHED one, so every wipe
   * was dead code (kardiox-screens.js even carries the note "hook the real signout"). The reload
   * below hid it: fresh JS and a closed overlay look like a clean slate while the localStorage
   * keys survive, so the next person to sign in on this device inherited the previous user's
   * CliniX competency and misses, SURGX notes and KardioX/ThoreX study history.
   *
   * Dispatch BEFORE the reload - a wipe after it never runs. All four names are sent because the
   * modules listen on all four, and each module guards its own handler.
   */
  function wipeModules() {
    ["smd:signout", "smd-signout", "signout", "smd:logout"].forEach(function (ev) {
      try { window.dispatchEvent(new Event(ev)); } catch (x) {
        // Older WebViews: Event may not be constructible.
        try { var e2 = document.createEvent("Event"); e2.initEvent(ev, false, false); window.dispatchEvent(e2); } catch (y) {}
      }
    });
  }

  /* SURGX notes are encrypted, device-local and have NO server copy, and wipe() destroys the
   * encryption key along with them - so once the sign-out wipe above actually started running,
   * signing out became an irreversible way to lose a surgeon's only copy of their notes. Nothing
   * in the app asks before signing out. Ask only when there is something irreplaceable to lose;
   * a sign-out with no notes stays a single tap. */
  function confirmNoteLoss() {
    var n = 0;
    try {
      var st = window.SMD_SURGX_STORE;
      if (st && st.listNotes) n = (st.listNotes() || []).length;
    } catch (x) { return true; }
    if (!n) return true;
    /* If the surgeon turned on the encrypted Drive backup, the notes are recoverable and the
     * warning must say so - an alarming message about permanent loss, shown to someone who set up
     * a backup precisely so this would not be permanent, just teaches them to ignore the dialog. */
    /* Does a recoverable backup exist? Asked of surgx-backup.js (SMD_SURGX_BACKUP), which owns the
     * encrypted Drive backup. Tolerant of the module being absent or of its shape changing, and it
     * FAILS TOWARDS THE HARDER WARNING: if we cannot prove a backup exists, say the notes are about
     * to be destroyed permanently. Being wrongly alarmed costs a surgeon one dialog; being wrongly
     * reassured costs them the notes. */
    var backed = false;
    try {
      // Optional by design: absent until surgx-backup.js lands (PR #760), and absence means
      // `backed` stays false, i.e. the stronger warning. Never a hard dependency.
      var B = window.SMD_SURGX_BACKUP;
      // status(), not describe(): describe(result) renders a RESULT into a sentence and returns a
      // STRING, so `d.hasBackup` on it was always undefined and this branch could never be true.
      // It failed safe - always the harsher warning - so nothing was harmed, but the softer message
      // never appeared for anyone who HAD a backup. status() is the accessor that answers this.
      if (B && B.status) { var d = B.status(); backed = !!(d && d.hasBackup); }
    } catch (x) { backed = false; }
    var label = n + " SURG" + String.fromCharCode(0x02E3) + " note" + (n === 1 ? "" : "s");
    try {
      return window.confirm(backed
        ? ("Signing out removes " + label + " from this device.\n\nYou have an encrypted Drive " +
           "backup, so you can restore them after signing in again using your SURG" +
           String.fromCharCode(0x02E3) + " backup password.\n\nSign out?")
        : ("Signing out will permanently delete " + label + " from this device.\n\nThey are " +
           "encrypted on this device only and there is no server copy, so they cannot be " +
           "recovered. You can turn on encrypted Drive backup in Notes.\n\nSign out anyway?"));
    } catch (x) { return true; }
  }

  var signingOut = false;
  // Delegated + capture so it runs BEFORE app.js's own bubble/target handler. Covers the
  // session-badge button, the drawer button (#smdSbSignOut) and the account-sheet button —
  // the latter two forward to #sessionSignOut, but we intercept the click before that.
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest && e.target.closest("#sessionSignOut, #smdSbSignOut");
    if (!t || signingOut) return;
    if (!confirmUnsentEntries() || !confirmNoteLoss()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    signingOut = true;
    // Suppress app.js's synchronous location.reload() so our async teardown can complete.
    e.preventDefault();
    e.stopImmediatePropagation();
    // Clear the local account now (mirrors app.js's q()), then real teardown + reload.
    try { localStorage.removeItem(ACCOUNT_KEY); } catch (x) {}
    fullSignOut().then(function () {
      try { localStorage.removeItem(ACCOUNT_KEY); } catch (x) {}
      wipeModules();
      try { location.reload(); } catch (x) { signingOut = false; }
    });
  }, true);

  /* A staff session started under one StewardMD account ends when another is signed in, however the change
   * came about (an account switch, a sign-out in another tab, a route that did not run the teardown above).
   * Checked at start, on resume, and whenever the sign-in state changes. */
  function guardStaffSession() {
    var HA = window.SMD_HOSPITAL_AUTH, S = window.SMD_SSO;
    if (signingOut || !HA || !HA.staffSessionForeign) return;
    var settled = false;
    try { settled = !!(S && S.state && S.state() === "out"); } catch (e) {}
    if (!HA.staffSessionForeign(settled)) return;
    HA.endStaffSession();
    try { if (window.toast) window.toast("Hospital sign-in ended because the StewardMD account changed. Sign in to the hospital again."); } catch (e) {}
  }
  window.SMD_guardStaffSession = guardStaffSession;
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") guardStaffSession(); });
  try {
    window.addEventListener("smd:auth", guardStaffSession);
    window.addEventListener("pageshow", guardStaffSession);
  } catch (e) {}
  // hospital-auth.js loads after this file, so the first check waits for it.
  if (document.readyState === "complete") guardStaffSession(); else document.addEventListener("DOMContentLoaded", guardStaffSession);
})();
