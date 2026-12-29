/* hospital-auth.js - which credential a hospital request carries (window.SMD_HOSPITAL_AUTH).
 *
 * S3 design 2.3: THE WORKPLACE DECIDES THE CREDENTIAL, never whichever token happens to be stored.
 * A phone can hold a StewardMD account and a staff session at once. ward.js used to send the staff
 * token whenever one existed, so a doctor working in hospital B with a stale nurse session from
 * hospital A still stored would act in B as that nurse from A (parity ID-01, EMR-05).
 *
 * A staff token names its hospital: its first segment is base64url("<orgId>~<identity>.<expiry>")
 * (functions/_opd_auth.js mintStaffSession). That is read here only to choose what to send, never
 * to grant anything; the server verifies the signature and the membership on every request.
 *
 *   staff token for this hospital      -> X-Staff-Token only (the server prefers an account bearer,
 *                                         so sending both would act as the account)
 *   staff token for another hospital   -> never sent; the account bearer instead
 *   token that names no hospital       -> sent as before (local and harness sessions)
 *
 * It also ENDS that credential. A staff session lasts up to 12 hours on the server, so one left on a
 * shared phone after its StewardMD user signs out would record the next user's work as the previous
 * person. releaseAccount() runs on every StewardMD sign-out route; the session remembers which account
 * it was started under, and is neither sent nor kept once a different account is signed in.
 *
 * Buildless ES5, no markup, no network of its own. Loaded before ward.js, wardsynq-alert-ui.js and native-push.js.
 */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : globalThis;
  var LS_STAFF = "smd_opd_staff_tok", LS_WP = "smd_opd_workplace";
  var LS_OWNER = "smd_opd_staff_owner";          // { t: tail of the staff token, u, e }: the account it was started under
  var LS_ACCOUNT = "stewardmd_account";          // app.js's account record
  var LS_UNSENT = "smd_ward_unsent";             // { actor: count }, kept by ward-offline.js
  var LS_UNBIND_FAILED = "smd_wsq_push_unbind_failed";   // native-push.js says it on the next launch
  var ENDED = "smd:staff-session-ended";

  function lsGet(k) { try { return G.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { G.localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { G.localStorage.removeItem(k); } catch (e) {} }
  function lsJson(k) { try { var o = JSON.parse(lsGet(k) || "null"); return o && typeof o === "object" ? o : null; } catch (e) { return null; } }
  function b64u(s) {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    try { return typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary"); } catch (e) { return ""; }
  }

  /** PURE. The hospital a staff token was minted for, or "" when it names none. */
  function staffTokenOrg(tok) {
    if (!tok) return "";
    var body = b64u(String(tok).split(".")[0]);
    var m = /^([^~]+)~[^\n]+\.\d+$/.exec(body);
    return m ? m[1] : "";
  }
  /** PURE. "wardsynq:<orgId>" -> orgId, anything else -> "". */
  function workplaceOrg(wp) { wp = String(wp || ""); return wp.indexOf("wardsynq:") === 0 ? wp.slice(9) : ""; }

  /** The stored staff token, if it may be used for this hospital; otherwise "". */
  function staffTokenFor(orgId) {
    var tok = lsGet(LS_STAFF);
    if (!tok) return "";
    var bound = staffTokenOrg(tok);
    if (!bound) return tok;
    // Someone else's session (see staffSessionForeign): never sent, even before it has been ended.
    if (!ending && startedByAnother(tok)) return "";
    return bound === String(orgId || "") ? tok : "";
  }

  /** The hospital this phone is working in for alerts: the WardSynQ workplace, else the hospital a
   * staff session is signed in to (a front-desk sign-in clears the workplace), else "". */
  function currentOrg() { return workplaceOrg(lsGet(LS_WP)) || staffTokenOrg(lsGet(LS_STAFF)); }

  /** The StewardMD account's ID token, or null. */
  function accountToken() {
    try { if (G.SMD_AUTH && typeof G.SMD_AUTH.token === "function") return Promise.resolve(G.SMD_AUTH.token()); } catch (e) {}
    try { var u = G.SMD_AUTH && G.SMD_AUTH.currentUser; if (u && u.getIdToken) return u.getIdToken(); } catch (e) {}
    try { if (G.firebase && G.firebase.auth && G.firebase.auth().currentUser) return G.firebase.auth().currentUser.getIdToken(); } catch (e) {}
    return Promise.resolve(null);
  }

  // ---- whose staff session is it, and ending it ---------------------------------------------------
  /** Who is signed in to StewardMD on this device: { u, e }, both "" when nobody is. A guest is told from
   * the next guest by the session's own expiry stamp. */
  function person() {
    var u = null, a = lsJson(LS_ACCOUNT);
    try { u = (G.SMD_AUTH && G.SMD_AUTH.currentUser) || (G.firebase && G.firebase.auth && G.firebase.auth().currentUser) || null; } catch (e) {}
    if (u && u.uid && !u.isAnonymous) return { u: String(u.uid), e: String(u.email || "").toLowerCase() };
    if (!a) return { u: "", e: "" };
    if (a.type === "guest") return { u: "guest:" + (a.expiresAt || ""), e: "" };
    return { u: String(a.uid || ""), e: String(a.email || "").toLowerCase() };
  }
  function nobody(p) { return !p.u && !p.e; }
  function samePerson(a, b) {
    if (a.u && b.u) return a.u === b.u;
    if (a.e && b.e) return a.e === b.e;
    return nobody(a) && nobody(b);
  }
  function owner(tok) { var o = lsJson(LS_OWNER); return o && o.t === String(tok).slice(-12) ? { u: o.u || "", e: o.e || "" } : null; }
  /* Known to have been started under an account that is not the one signed in now. */
  function startedByAnother(tok) { var o = owner(tok), p = person(); return !!o && !nobody(p) && !samePerson(o, p); }
  /** Remember which account a new staff session was started under. Called where the token is stored. */
  function noteStaffSession(tok) {
    if (!tok) { lsDel(LS_OWNER); return; }
    var p = person();
    lsSet(LS_OWNER, JSON.stringify({ t: String(tok).slice(-12), u: p.u, e: p.e }));
  }
  /** Must the stored staff session end? True when it was started under another account, or when nothing
   * says which (a session from before this check). `settled`: Firebase has answered, so "nobody signed in"
   * is a fact and not a session still being restored. A token naming no hospital (harness) is left alone. */
  function staffSessionForeign(settled) {
    var tok = lsGet(LS_STAFF);
    if (!tok || !staffTokenOrg(tok)) return false;
    var o = owner(tok), p = person();
    if (nobody(p)) return !!settled && (!o || !nobody(o));
    return !o || !samePerson(o, p);
  }

  /* The ward's offline read cache (ward-offline.js, same database and version) names patients, so it goes.
   * The outbox beside it is never touched here: an unsent entry is the only copy of something done to a
   * patient. It stays under the person who made it, who alone can see or send it. */
  function dropWardCache() {
    return new Promise(function (resolve) {
      var made = false;
      try {
        if (!G.indexedDB) { resolve(); return; }
        var req = G.indexedDB.open("wardsynq-offline-v1", 1);
        req.onupgradeneeded = function () { made = true; try { req.transaction.abort(); } catch (e) {} };   // no ward was ever used here
        req.onerror = function () { resolve(); };
        req.onblocked = function () { resolve(); };
        req.onsuccess = function () {
          var db = req.result;
          if (made) { resolve(); return; }
          try {
            var t = db.transaction("cache", "readwrite");
            t.objectStore("cache").clear();
            t.oncomplete = t.onerror = t.onabort = function () { try { db.close(); } catch (e) {} resolve(); };
          } catch (e) { try { db.close(); } catch (x) {} resolve(); }
        };
      } catch (e) { resolve(); }
    });
  }
  function bounded(p, ms) {
    return new Promise(function (resolve) {
      var t = setTimeout(resolve, ms), done = function () { clearTimeout(t); resolve(); };
      Promise.resolve(p).then(done, done);
    });
  }
  var ending = false;
  /** End the hospital staff session on this device. Everything local happens before this returns, whatever
   * the network does. The promise is only for the last request (taking this phone off that hospital's alerts,
   * authenticated with the session being ended) and is bounded. The server keeps no session to revoke: a
   * staff token is signed, and dies when it expires or the hospital resets the member's PIN. */
  function endStaffSession() {
    var tok = lsGet(LS_STAFF), org = staffTokenOrg(tok), P = G.SMD_WSQ_PUSH, calls = [];
    if (org && P && P.unbind) {
      ending = true;
      try { calls.push(P.unbind(org)); } catch (e) {}
      ending = false;
    }
    lsDel(LS_STAFF); lsDel(LS_OWNER);
    if (org && workplaceOrg(lsGet(LS_WP)) === org) lsDel(LS_WP);
    // The closes that already exist: each forgets the patients its screen held.
    try { if (G.WARD && G.WARD.close) G.WARD.close(); } catch (e) {}
    try { if (G.StewardIdentityResolver && G.StewardIdentityResolver.clearCache) G.StewardIdentityResolver.clearCache(); } catch (e) {}
    try { if (tok && G.dispatchEvent && G.Event) G.dispatchEvent(new G.Event(ENDED)); } catch (e) {}
    calls.push(dropWardCache());
    return bounded(Promise.all(calls), 6000);
  }
  /** The StewardMD account is leaving this device (every sign-out route, and account deletion). */
  function releaseAccount() {
    var P = G.SMD_WSQ_PUSH, org = staffTokenOrg(lsGet(LS_STAFF)), calls = [], bound = false;
    try { bound = !!(org && P && P.bound && P.bound()[org] !== undefined); } catch (e) {}
    if (bound) {
      // Written before the call and cleared only by a confirmed release, as native-push.js does for the account.
      lsSet(LS_UNBIND_FAILED, JSON.stringify({ orgId: org, at: new Date().toISOString() }));
      ending = true;
      try { calls.push(P.unbind(org).then(function (r) { if (r && r.ok) lsDel(LS_UNBIND_FAILED); })); } catch (e) {}
      ending = false;
    }
    calls.push(endStaffSession());
    // The account's own hospital, with the account's credential while it still works. Read before it is forgotten.
    try { if (P && P.accountSignOut) calls.push(P.accountSignOut()); } catch (e) {}
    lsDel(LS_WP); lsDel("smd_opd_staff_org"); lsDel("smd_opd_hospital"); lsDel("smd_opd_toktype");
    return bounded(Promise.all(calls.map(function (c) { return Promise.resolve(c).catch(function () {}); })), 6500);
  }

  /** Bedside entries on this device that are not in the record yet and belong to whoever is signed in here
   * now (the staff session, and the account). */
  function unsentEntries() {
    var by = lsJson(LS_UNSENT) || {}, tok = lsGet(LS_STAFF), p = person(), n = 0;
    if (tok) { var b = b64u(tok.split(".")[0]), i = b.lastIndexOf("."); if (i > 0) n += Number(by["staff:" + b.slice(0, i)]) || 0; }
    if (p.u) n += Number(by["fb:" + p.u]) || 0;
    return n;
  }

  /** Headers for a request in `orgId`. The staff token is read NOW, so a caller about to sign out
   * can authenticate its last request before clearing it. getAccountToken defaults to accountToken. */
  function headersFor(orgId, getAccountToken) {
    var tok = staffTokenFor(orgId);
    if (tok) return Promise.resolve({ "Content-Type": "application/json", "X-Staff-Token": tok });
    return Promise.resolve((getAccountToken || accountToken)()).then(function (t) {
      var h = { "Content-Type": "application/json" };
      if (t) h.Authorization = "Bearer " + t;
      return h;
    }, function () { return { "Content-Type": "application/json" }; });
  }

  /** Resolves once the account's first sign-in state is known (or after maxMs), so a request made at
   * a cold start is not refused only because the account had not been restored yet. */
  function authReady(maxMs) {
    return new Promise(function (resolve) {
      var done = false, timer = null, finish = function () { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      timer = setTimeout(finish, maxMs || 8000);
      try {
        if (G.SMD_AUTH && typeof G.SMD_AUTH.onAuthStateChanged === "function") {
          var off = G.SMD_AUTH.onAuthStateChanged(function () { finish(); try { if (typeof off === "function") off(); } catch (e) {} });
          return;
        }
      } catch (e) {}
      finish();
    });
  }

  var API = { staffTokenOrg: staffTokenOrg, workplaceOrg: workplaceOrg, staffTokenFor: staffTokenFor, currentOrg: currentOrg, accountToken: accountToken, headersFor: headersFor, authReady: authReady,
    noteStaffSession: noteStaffSession, staffSessionForeign: staffSessionForeign, endStaffSession: endStaffSession, releaseAccount: releaseAccount, unsentEntries: unsentEntries, ENDED: ENDED };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  G.SMD_HOSPITAL_AUTH = API;
})();
