/* StewardMD — iOS StoreKit bridge (window.SMD_IAP).
 * ---------------------------------------------------------------------------
 * Native StoreKit 2 purchases for the Pro paywall (pro-paywall.js, owned by the pricing session). The
 * StoreKit buy returns an UNFINISHED transaction id; the SERVER (functions/_iap.js) re-validates it
 * via the App Store Server API and grants the entitlement — a purchase is never trusted from the
 * client, and StoreKit transaction.finish() is called ONLY AFTER the server returns 2xx. On app
 * start, sign-in, foreground resume, and Transaction.updates events, unfinished transactions are
 * re-posted (server dedupes idempotently) and finished once confirmed.
 * On Android the same plugin runs Google Play Billing (the server acknowledges after verifying), but
 * only when localStorage smd_play_billing is "1" (isPlay()); otherwise SMD_IAP.available() is false
 * on Android and the paywall uses PhonePe/Razorpay.
 *
 * CONTRACT the paywall codes against (agreed via the session sync board):
 *   SMD_IAP.purchase(productId) -> Promise that RESOLVES only on a verified successful purchase
 *                                  (StoreKit buy + /api/billing/iap/verify + finishTransaction),
 *                                  and REJECTS on cancel / pending / not-configured / verify-failure
 *                                  (err.code carries which).
 *   SMD_IAP.restore()           -> Promise, RESOLVES { ok:true } on a verified active entitlement,
 *                                  REJECTS (err.code "none" | reason) otherwise.
 * The paywall gates its iOS branch on: window.SMD_IAP && typeof SMD_IAP.purchase === "function".
 *
 * Product IDs per docs/PRICING_PACKAGING.md v7 / docs/IOS-IAP-PRODUCTS.md. Buildless ES5 IIFE. */
(function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window : this;
  var _inFlight = {};
  var _finished = {};
  var _draining = null;
  var _listenerAttached = false;
  var _authHooked = false;
  var _appHooked = false;

  function plat() { try { var C = G.Capacitor; return (C && (typeof C.getPlatform === "function" ? C.getPlatform() : C.platform)) || "web"; } catch (e) { return "web"; } }
  function plugin() { try { var C = G.Capacitor; return (C && C.Plugins && C.Plugins.Iap) || null; } catch (e) { return null; } }
  function isIOS() { return plat() === "ios"; }
  // Google Play Billing on Android stays off until the owner switches it on (localStorage smd_play_billing = "1").
  function playOn() { try { return !!(G.localStorage && G.localStorage.getItem("smd_play_billing") === "1"); } catch (e) { return false; } }
  function isPlay() { return plat() === "android" && playOn(); }
  function available() { return (isIOS() || isPlay()) && !!plugin(); }
  function fail(code) { var e = new Error(code); e.code = code; return e; }

  function getAuth() {
    try {
      if (G.SMD_AUTH) return G.SMD_AUTH;
      if (G.firebase && typeof G.firebase.auth === "function") return G.firebase.auth();
    } catch (e) {}
    return null;
  }
  function currentUser() {
    try { var a = getAuth(); return (a && a.currentUser) || null; } catch (e) { return null; }
  }
  function notifySync() {
    try { if (G.SMD_PRO && typeof G.SMD_PRO.sync === "function") G.SMD_PRO.sync(); } catch (e) {}
  }

  function getProducts(ids) {
    var p = plugin(); if (!p) return Promise.reject(fail("iap-unavailable"));
    return p.getProducts({ productIds: ids || [] }).then(function (r) { return (r && r.products) || []; });
  }
  function purchaseRaw(productId) {
    var p = plugin(); if (!p) return Promise.reject(fail("iap-unavailable"));
    var opts = { productId: productId };
    // Play stores this account id with the purchase, so refund and renewal notices can find the account.
    var u = currentUser();
    if (!isIOS() && u && u.uid) opts.accountId = String(u.uid).replace(/[^A-Za-z0-9]/g, "").slice(0, 64);
    return p.purchase(opts);   // -> { transactionId,... } | { cancelled } | { pending }
  }
  function restoreRaw() {
    var p = plugin(); if (!p) return Promise.reject(fail("iap-unavailable"));
    return p.restore().then(function (r) { return (r && r.entitlements) || []; });
  }
  function finishTransaction(transactionId) {
    var p = plugin();
    var id = transactionId != null ? String(transactionId) : "";
    if (!p || typeof p.finishTransaction !== "function" || !id) return Promise.resolve(false);
    return Promise.resolve(p.finishTransaction({ transactionId: id })).then(function (r) {
      return !!(r && r.finished !== false);
    });
  }
  function unfinishedTransactions() {
    var p = plugin();
    if (!p || typeof p.unfinishedTransactions !== "function") return Promise.resolve([]);
    return Promise.resolve(p.unfinishedTransactions()).then(function (r) {
      return (r && r.transactions) || [];
    });
  }

  function apiUrl(p) { return (G.SMD_API_BASE || "") + p; }
  function doFetch(url, opts) {
    if (G && typeof G.fetch === "function") return G.fetch(url, opts);
    return fetch(url, opts);
  }
  function authHeader() {
    try {
      var u = currentUser();
      if (!u || typeof u.getIdToken !== "function") return Promise.resolve({});
      return u.getIdToken().then(function (t) { return t ? { "Authorization": "Bearer " + t } : {}; });
    } catch (e) { return Promise.resolve({}); }
  }
  // POST the transaction to the server, which re-validates it (App Store Server API) and grants entitlement.
  function verify(productId, transactionId) {
    return authHeader().then(function (h) {
      return doFetch(apiUrl("/api/billing/iap/verify"), {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, h),
        body: JSON.stringify({ platform: isIOS() ? "apple" : "google", productId: productId, purchaseToken: transactionId })
      }).then(function (r) {
        return r.json().then(function (d) { return { s: r.status, d: d }; }, function () { return { s: r.status, d: {} }; });
      });
    });
  }
  function isConfirmed2xx(x) {
    return !!(x && x.s >= 200 && x.s < 300 && x.d && x.d.ok && x.d.valid);
  }
  function verifyError(x) {
    if (x && (x.s === 501 || (x.d && x.d.error === "iap-not-configured"))) return fail("not-configured");
    return fail((x && x.d && (x.d.reason || x.d.error)) || "verify-failed");
  }

  // Verify with server first, and ONLY after a confirmed 2xx call finishTransaction(id).
  function verifyAndFinish(tx) {
    var id = tx && tx.transactionId != null ? String(tx.transactionId) : "";
    var pid = tx && tx.productId ? String(tx.productId) : "";
    if (!id) return Promise.reject(fail("no-transaction"));
    if (!pid) return Promise.reject(fail("no-product"));
    if (_finished[id]) return Promise.resolve({ ok: true, productId: pid, expiresAt: null, already: true });
    if (_inFlight[id]) return _inFlight[id];

    var run = verify(pid, id).then(function (x) {
      if (!isConfirmed2xx(x)) throw verifyError(x);
      var out = { ok: true, productId: pid, expiresAt: (x.d && x.d.expiresAt) || null, already: !!(x.d && x.d.already) };
      return finishTransaction(id).then(function () {
        _finished[id] = true;
        return out;
      }, function () {
        // Server already confirmed & credited; StoreKit keeps it unfinished to retry later.
        return out;
      });
    });

    function clearInFlight() {
      if (_inFlight[id] === tracked) delete _inFlight[id];
    }
    var tracked = run.then(function (res) { clearInFlight(); return res; }, function (err) { clearInFlight(); throw err; });
    _inFlight[id] = tracked;
    return tracked;
  }

  // purchase(): resolve on verified+finished success, reject otherwise (err.code = cancelled|pending|not-configured|reason).
  function purchase(productId) {
    attachAuthHook(0);
    return purchaseRaw(productId).then(function (res) {
      if (!res || res.cancelled) throw fail("cancelled");
      if (res.pending) throw fail("pending");
      if (!res.transactionId) throw fail("no-transaction");
      return verifyAndFinish({
        transactionId: res.transactionId,
        originalTransactionId: res.originalTransactionId,
        productId: res.productId || productId
      }).then(function (out) {
        return { ok: true, productId: productId, expiresAt: out.expiresAt || null };
      });
    });
  }
  // restore(): resolve { ok:true } on a verified active entitlement, reject ("none" | reason) otherwise.
  function restore() {
    attachAuthHook(0);
    return restoreRaw().then(function (ents) {
      var e = (ents && ents[0]) || null;
      if (!e) throw fail("none");
      return verifyAndFinish(e).then(function () {
        return { ok: true, productId: e.productId };
      });
    });
  }

  function handleIncomingTransaction(tx) {
    if (!available() || !tx || !tx.transactionId || !tx.productId) return Promise.resolve(null);
    if (!currentUser()) return Promise.resolve(null);
    return verifyAndFinish(tx).then(function (r) {
      if (r && !r.already) notifySync();
      return r;
    }, function () {
      return null;
    });
  }

  function processUnfinished() {
    if (!available()) return Promise.resolve([]);
    var p = plugin();
    if (!p || typeof p.unfinishedTransactions !== "function") return Promise.resolve([]);
    if (!currentUser()) return Promise.resolve([]);
    if (_draining) return _draining;

    var run = unfinishedTransactions().then(function (list) {
      var results = [];
      var chain = Promise.resolve();
      (list || []).forEach(function (tx) {
        chain = chain.then(function () {
          if (!tx || !tx.transactionId || !tx.productId) return null;
          return verifyAndFinish(tx).then(function (r) {
            results.push(r);
            if (r && !r.already) notifySync();
          }, function () {
            // Keep unfinished on failure so a later launch/sign-in recovers it.
          });
        });
      });
      return chain.then(function () { return results; });
    }, function () {
      return [];
    });

    function clearDrain() {
      if (_draining === tracked) _draining = null;
    }
    var tracked = run.then(function (r) { clearDrain(); return r; }, function (e) { clearDrain(); throw e; });
    _draining = tracked;
    return tracked;
  }

  function attachPluginListener() {
    if (_listenerAttached) return;
    var p = plugin();
    if (!p || typeof p.addListener !== "function") return;
    _listenerAttached = true;
    try {
      p.addListener("transactionUpdated", function (tx) {
        handleIncomingTransaction(tx);
      });
    } catch (e) {
      _listenerAttached = false;
    }
  }

  function attachAuthHook(triesLeft) {
    if (_authHooked) return;
    var a = getAuth();
    if (a && typeof a.onAuthStateChanged === "function") {
      _authHooked = true;
      try {
        a.onAuthStateChanged(function (user) {
          if (user) processUnfinished();
        });
      } catch (e) { _authHooked = false; }
      return;
    }
    if (triesLeft > 0 && typeof setTimeout === "function") {
      setTimeout(function () { attachAuthHook(triesLeft - 1); }, 1000);
    }
  }

  function attachAppHooks() {
    if (_appHooked) return;
    _appHooked = true;
    try {
      var C = G.Capacitor;
      if (C && C.Plugins && C.Plugins.App && typeof C.Plugins.App.addListener === "function") {
        C.Plugins.App.addListener("appStateChange", function (st) {
          if (st && st.isActive) { attachAuthHook(0); processUnfinished(); }
        });
      }
    } catch (e) {}
    try {
      if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", function () {
          if (!document.hidden) { attachAuthHook(0); processUnfinished(); }
        });
      }
    } catch (e) {}
  }

  function startRecovery() {
    if (!available()) return;
    attachPluginListener();
    attachAuthHook(5);
    attachAppHooks();
    if (currentUser()) processUnfinished();
  }

  G.SMD_IAP = {
    available: available,
    isIOS: isIOS,
    isPlay: isPlay,
    getProducts: getProducts,     // [{ id, displayName, description, price, priceAmount }]
    purchase: purchase,           // verified+finished: resolve on success, reject on cancel/failure
    restore: restore,             // verified: resolve { ok } | reject ("none" | reason)
    verify: verify,               // low-level, if ever needed
    finishTransaction: finishTransaction,
    unfinishedTransactions: unfinishedTransactions,
    processUnfinished: processUnfinished,
    // Product IDs (docs/IOS-IAP-PRODUCTS.md). Auto-renewable subscription tiers (monthly / annual):
    TIERS: {
      trainee:      { monthly: "in.stewardmd.trainee.monthly",      annual: "in.stewardmd.trainee.annual" },
      coresident:   { monthly: "in.stewardmd.coresident.monthly",   annual: "in.stewardmd.coresident.annual" },
      pro:          { monthly: "in.stewardmd.pro.monthly",          annual: "in.stewardmd.pro.annual", halfyearly: "in.stewardmd.pro.halfyearly" },
      physician:    { monthly: "in.stewardmd.physician.monthly",    annual: "in.stewardmd.physician.annual" },
      physicianpro: { monthly: "in.stewardmd.physicianpro.monthly", annual: "in.stewardmd.physicianpro.annual" },
      onco:         { monthly: "in.stewardmd.onco.monthly",         annual: "in.stewardmd.onco.annual" }
    },
    // Consumable MaiK Token top-up packs:
    TOKENS: { boost: "in.stewardmd.tokens.boost", plus: "in.stewardmd.tokens.plus", power: "in.stewardmd.tokens.power" },
    // Consumable patient-credit / Scribe-consult / Clinic Messaging top-up packs (functions/_quota.js
    // is the server meter):
    PACKS: {
      "care.25": "in.stewardmd.care.25", "care.100": "in.stewardmd.care.100",
      "scribe.50": "in.stewardmd.scribe.50", "scribe.250": "in.stewardmd.scribe.250",
      "msg.100": "in.stewardmd.msg.100"
    },
    // Clinic Messaging auto-renewable subscriptions. Their own App Store subscription group, so they
    // stack on a base plan rather than replacing it.
    MSG: { small: "in.stewardmd.msg.small.monthly", big: "in.stewardmd.msg.big.monthly" }
  };

  startRecovery();
})();
