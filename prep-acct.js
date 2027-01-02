/* PrepNucleus account scope (prep-acct.js). ES5 IIFE, loaded at boot by prep-loader.js and first in its list.
   Progress belongs to the signed-in account (its Firebase uid, which is one-to-one with the StewardMD ID), never to the
   phone. The physical key smd_prep_v1 always holds the ACTIVE account's store, so every reader (prep.js, prep-sync.js,
   onboard-v2.js) keeps working unchanged. On an account change the outgoing store is stashed under
   smd_prep_v1:<uid> and the incoming account's stash (if any) becomes smd_prep_v1. An account with no stash starts
   empty, and prep-sync.js then restores its progress from the server copy.
   - One-time claim: the unowned store that existed before this file shipped goes to the FIRST account that signs in
     (smd_prep_claimed). A copy stays under smd_prep_v1:legacy.
   - Sign-out stashes the store and clears the key: a shared phone never shows the last account's progress.
   - Never merges two accounts. prep-sync.js cannot see another account's answers because the key only ever holds one.
   Flag smd_prep_acct: default ON, localStorage "0" turns it off (adopt becomes a no-op).
   Tests: test/prep-acct.test.mjs (pure adopt), test/run-prep-acct-ui.mjs (headless account switch). */
(function (G) {
  "use strict";
  var ACTIVE = "smd_prep_v1", OWNER = "smd_prep_owner", CLAIMED = "smd_prep_claimed", PRE = "smd_prep_v1:";

  /* adopt(ls, uid): ls is a Storage-like { getItem, setItem, removeItem }; uid is the signed-in uid or null/"".
     Returns { changed, claimed }. Pure apart from ls. */
  function adopt(ls, uid) {
    uid = uid || "";
    var owner = ls.getItem(OWNER) || "";
    if (owner === uid) return { changed: false, claimed: false };
    var active = ls.getItem(ACTIVE), claimed = ls.getItem(CLAIMED) === "1";
    if (!owner && uid && !claimed && active) {
      ls.setItem(PRE + "legacy", active);
      ls.setItem(OWNER, uid); ls.setItem(CLAIMED, "1");
      return { changed: true, claimed: true };
    }
    if (active) ls.setItem(owner ? PRE + owner : PRE + "legacy", active);
    var next = uid ? ls.getItem(PRE + uid) : null;
    if (next) ls.setItem(ACTIVE, next); else ls.removeItem(ACTIVE);
    ls.setItem(OWNER, uid);
    if (uid) ls.setItem(CLAIMED, "1");
    return { changed: true, claimed: false };
  }

  var PURE = { adopt: adopt, ACTIVE: ACTIVE, OWNER: OWNER, CLAIMED: CLAIMED, PRE: PRE };
  if (typeof module !== "undefined" && module.exports && !(G && G.document)) { module.exports = PURE; return; }
  if (G.PREP_ACCT) return;

  var subs = [];
  function on() { try { return G.localStorage.getItem("smd_prep_acct") !== "0"; } catch (e) { return false; } }
  function uidNow() { try { var u = G.SMD_AUTH && G.SMD_AUTH.currentUser; return (u && u.uid) || null; } catch (e) { return null; } }
  function notify() { subs.slice().forEach(function (fn) { try { fn(); } catch (e) {} }); }

  // Drop prep.js's cached store so the next load() reads the new account's; close PrepNucleus if it is showing.
  function reset() {
    var P = G.PREP;
    try { if (P && P._st) { P._st.store = null; P._st.mem = {}; } } catch (e) {}
    try { if (P && P.isOpen && P.isOpen() && P.close) P.close(); } catch (e) {}
  }
  function apply(uid) {
    if (!on()) return false;
    var r;
    try { r = adopt(G.localStorage, uid); } catch (e) { return false; }
    if (r.changed) { reset(); notify(); }
    return r.changed;
  }

  // At load, act only on a resolved user: a null here may just be Firebase still restoring the session.
  var first = uidNow();
  if (first) apply(first);
  // The auth callback is authoritative, null included (a real sign-out). Firebase can init after this file: retry briefly.
  var wired = false;
  function wire() {
    if (wired) return true;
    try {
      var A = G.SMD_AUTH;
      if (A && A.onAuthStateChanged) { wired = true; A.onAuthStateChanged(function (u) { apply((u && u.uid) || null); }); return true; }
    } catch (e) {}
    return false;
  }
  if (!wire()) { var n = 0, t = G.setInterval(function () { if (wire() || ++n > 60) G.clearInterval(t); }, 500); }

  G.PREP_ACCT = { adopt: function (uid) { return apply(uid || null); }, on: on, owner: function () { try { return G.localStorage.getItem(OWNER) || ""; } catch (e) { return ""; } }, onChange: function (fn) { subs.push(fn); }, _pure: PURE };
})(typeof window !== "undefined" ? window : this);
