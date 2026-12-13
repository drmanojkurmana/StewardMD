/* referral.js: Two-sided colleague referral client (window.SMD_REFERRAL). ES5 IIFE.
 *
 * Gated behind smd_referral2 (referral-flags.js, default OFF).
 * When off, no UI renders and no /api/referral calls are made.
 * Pure helpers load under Node for unit testing.
 */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  /* ================= pure ================= */
  var DEFAULT_REWARD_DAYS = 30;

  function normCode(c) {
    return String(c == null ? "" : c).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function formatShareText(code, days) {
    var c = normCode(code);
    var d = (+days > 0 ? Math.floor(+days) : DEFAULT_REWARD_DAYS);
    return {
      title: "Join me on StewardMD",
      text: "Join me on StewardMD. Sign up, verify your mobile number and medical registration, and apply invite code " + c + " so we both get " + d + " days of StewardMD Pro.",
      dialogTitle: "Share invite code"
    };
  }

  function errorText(err, data) {
    var d = data || {};
    var days = (+d.rewardDays > 0 ? Math.floor(+d.rewardDays) : DEFAULT_REWARD_DAYS);
    switch (err) {
      case "code-required":
        return "Enter an invite code first.";
      case "unknown-code":
        return "That invite code was not recognised. Check it and try again.";
      case "self-referral":
        return "You cannot use your own invite code.";
      case "same-device":
        return "This device is already linked to the referrer or an earlier claim.";
      case "same-email-alias":
        return "This email address is linked to the referrer or an earlier claim.";
      case "already-claimed":
        return "An invite reward has already been claimed on this account.";
      case "referrer-cap-reached":
        return "This colleague has reached their monthly invite limit.";
      case "verification-required":
        if (d.needsPhone && d.needsClinician) return "Verify your mobile number and registration first to claim " + days + " days.";
        if (d.needsPhone) return "Verify your mobile number first to claim " + days + " days.";
        if (d.needsClinician) return "Verify your medical registration or college ID first to claim " + days + " days.";
        return "Complete phone and clinician verification first to claim " + days + " days.";
      case "off":
        return "Invite rewards are not turned on yet.";
      case "signin-required":
        return "Sign in to StewardMD to use an invite code.";
      case "network":
        return "No connection. Check your signal and try again.";
      default:
        return "Could not process that invite code right now. Try again.";
    }
  }

  function statusSummary(st) {
    st = st || {};
    var count = Math.max(0, Math.floor(+st.count || 0));
    var daysEarned = Math.max(0, Math.floor(+st.daysEarned || 0));
    var monthCount = Math.max(0, Math.floor(+st.monthCount || 0));
    var maxPerMonth = (+st.maxPerMonth >= 0 && st.maxPerMonth != null) ? Math.floor(+st.maxPerMonth) : 10;
    var rewardDays = (+st.rewardDays > 0) ? Math.floor(+st.rewardDays) : DEFAULT_REWARD_DAYS;
    var v = st.verified || {};
    return {
      code: normCode(st.code || ""),
      count: count,
      daysEarned: daysEarned,
      monthCount: monthCount,
      maxPerMonth: maxPerMonth,
      rewardDays: rewardDays,
      claimed: st.claimed || null,
      pendingCode: st.pendingCode ? normCode(st.pendingCode) : "",
      phoneVerified: !!v.phone,
      clinicianVerified: !!v.clinician,
      readyToClaim: !!v.ready
    };
  }

  var PURE = {
    DEFAULT_REWARD_DAYS: DEFAULT_REWARD_DAYS,
    normCode: normCode,
    formatShareText: formatShareText,
    errorText: errorText,
    statusSummary: statusSummary
  };

  if (NODE) { module.exports = PURE; return; }

  /* ================= browser ================= */
  var D = G.document;
  var _cache = { uid: null, status: null, ts: 0 };
  var _mountedRoot = null;
  var _inFlightAuto = false;

  function enabled() {
    try {
      if (G.SMD_REFERRAL_FLAGS && typeof G.SMD_REFERRAL_FLAGS.bool === "function") {
        return G.SMD_REFERRAL_FLAGS.bool("smd_referral2");
      }
      var s = (G.location && G.location.search) || "";
      var m = s.match(/[?&]referral2=([^&]+)/);
      if (m) {
        var q = decodeURIComponent(m[1]);
        if (q === "1" || q === "true" || q === "on" || q === "yes") return true;
        if (q === "0" || q === "false" || q === "off" || q === "no") return false;
      }
      return G.localStorage && G.localStorage.getItem("smd_referral2") === "1";
    } catch (e) { return false; }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function toast(m) { try { if (G.toast) G.toast(m); } catch (e) {} }
  function user() { try { return (G.SMD_AUTH && G.SMD_AUTH.currentUser) || null; } catch (e) { return null; } }
  function uidOf() { var u = user(); return (u && u.uid) || null; }

  function pendingLsKey(uid) { return uid ? ("smd_ref2_pending:" + uid) : ""; }
  function getLocalPending(uid) {
    try { var k = pendingLsKey(uid); return k ? normCode(G.localStorage.getItem(k) || "") : ""; } catch (e) { return ""; }
  }
  function setLocalPending(uid, code) {
    try {
      var k = pendingLsKey(uid); if (!k) return;
      var c = normCode(code);
      if (c) G.localStorage.setItem(k, c); else G.localStorage.removeItem(k);
    } catch (e) {}
  }

  function deviceHeaders() {
    var dev = G.SMD_DEVICE;
    if (!dev) return Promise.resolve({});
    var pHw = typeof dev.hwHeaders === "function" ? dev.hwHeaders().catch(function () { return {}; }) : Promise.resolve({});
    var pId = typeof dev.getId === "function" ? dev.getId().catch(function () { return ""; }) : Promise.resolve("");
    return Promise.all([pHw, pId]).then(function (res) {
      var h = Object.assign({}, res[0] || {});
      if (res[1]) h["X-SMD-Device"] = String(res[1]);
      return h;
    }, function () { return {}; });
  }

  function api(method, path, body) {
    if (!enabled()) return Promise.resolve({ s: 404, d: { ok: false, error: "off" } });
    var u = user();
    if (!u || typeof u.getIdToken !== "function") {
      return Promise.resolve({ s: 401, d: { ok: false, error: "signin-required" } });
    }
    return Promise.all([u.getIdToken(), deviceHeaders()]).then(function (arr) {
      var tok = arr[0], devH = arr[1] || {};
      var h = Object.assign({ "Content-Type": "application/json" }, devH);
      if (tok) h.Authorization = "Bearer " + tok;
      return G.fetch((G.SMD_API_BASE || "") + "/api/referral" + path, {
        method: method,
        headers: h,
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store"
      });
    }).then(function (r) {
      return r.json().then(function (d) { return { s: r.status, d: d || {} }; }, function () { return { s: r.status, d: {} }; });
    }, function () {
      return { s: 0, d: { ok: false, error: "network" } };
    });
  }

  function fetchStatus(force) {
    if (!enabled()) return Promise.resolve(null);
    var uid = uidOf();
    if (!uid) return Promise.resolve(null);
    if (!force && _cache.uid === uid && _cache.status && (Date.now() - _cache.ts < 15000)) {
      return Promise.resolve(_cache.status);
    }
    return api("GET", "/status").then(function (x) {
      if (x.s === 200 && x.d && x.d.ok) {
        _cache = { uid: uid, status: x.d, ts: Date.now() };
        if (x.d.claimed) setLocalPending(uid, "");
        else if (x.d.pendingCode) setLocalPending(uid, x.d.pendingCode);
        return x.d;
      }
      return { ok: false, error: x.d && x.d.error ? x.d.error : (x.s === 0 ? "network" : "server_error"), status: x.s };
    });
  }

  function invalidate() {
    _cache = { uid: null, status: null, ts: 0 };
  }

  function savePending(rawCode) {
    if (!enabled()) return Promise.resolve({ ok: false, error: "off" });
    var code = normCode(rawCode);
    if (!code) return Promise.resolve({ ok: false, error: "code-required" });
    var uid = uidOf();
    return api("POST", "/pending", { code: code }).then(function (x) {
      if (x.s === 200 && x.d && x.d.ok) {
        if (uid) setLocalPending(uid, code);
        invalidate();
        return x.d;
      }
      if (x.s === 0 && uid) {
        // Offline during onboarding: retain locally so we retry once back online/verified.
        setLocalPending(uid, code);
        return { ok: true, code: code, pending: true, offlineQueued: true };
      }
      return Object.assign({ ok: false }, x.d || { error: "server_error" });
    });
  }

  function claim(rawCode, opts) {
    if (!enabled()) return Promise.resolve({ ok: false, error: "off" });
    var code = normCode(rawCode);
    if (!code) return Promise.resolve({ ok: false, error: "code-required" });
    var uid = uidOf();
    var body = { code: code };
    if (opts && opts.product) body.product = opts.product;
    return api("POST", "/claim", body).then(function (x) {
      if (x.s === 200 && x.d && x.d.ok) {
        if (uid) setLocalPending(uid, "");
        invalidate();
        try { if (G.SMD_PRO && typeof G.SMD_PRO.sync === "function") G.SMD_PRO.sync(); } catch (e) {}
        try { D.dispatchEvent(new CustomEvent("smd:referral-claimed", { detail: x.d })); } catch (e) {}
        return x.d;
      }
      return Object.assign({ ok: false }, x.d || { error: x.s === 0 ? "network" : "server_error" });
    });
  }

  // Submits a code from Profile or onboarding: claims immediately if verified, else saves as pending.
  function submitCode(rawCode, opts) {
    if (!enabled()) return Promise.resolve({ ok: false, error: "off" });
    var code = normCode(rawCode);
    if (!code) return Promise.resolve({ ok: false, error: "code-required" });
    return claim(code, opts).then(function (res) {
      if (res && res.ok) return res;
      if (res && res.error === "verification-required") {
        return savePending(code).then(function (p) {
          if (p && p.ok) return Object.assign({}, p, { needsVerification: true, needsPhone: !!res.needsPhone, needsClinician: !!res.needsClinician });
          return p;
        });
      }
      return res;
    });
  }

  function autoClaimIfReady() {
    if (!enabled() || _inFlightAuto) return Promise.resolve(null);
    var uid = uidOf();
    if (!uid) return Promise.resolve(null);
    var localCode = getLocalPending(uid);
    _inFlightAuto = true;
    return fetchStatus(true).then(function (st) {
      if (!st || !st.ok) return null;
      if (st.claimed) { setLocalPending(uid, ""); return null; }
      var code = st.pendingCode || localCode;
      if (!code) return null;
      if (!(st.verified && st.verified.ready)) {
        if (localCode && !st.pendingCode) return savePending(localCode);
        return null;
      }
      return claim(code).then(function (res) {
        if (res && res.ok && !res.already) {
          var days = res.days || DEFAULT_REWARD_DAYS;
          toast("Invite reward claimed: " + days + " days of Pro added for you and your colleague.");
        }
        if (_mountedRoot && D.body.contains(_mountedRoot)) refreshMounted();
        return res;
      });
    }).catch(function () { return null; }).then(function (r) {
      _inFlightAuto = false;
      return r;
    });
  }

  /* ================= share & clipboard ================= */
  function copyText(text) {
    var P = G.Capacitor && G.Capacitor.Plugins;
    if (P && P.Clipboard && typeof P.Clipboard.write === "function") {
      try {
        return Promise.resolve(P.Clipboard.write({ string: String(text) })).then(function () { return true; }, function () { return copyFallback(text); });
      } catch (e) {}
    }
    return copyFallback(text);
  }

  function copyFallback(text) {
    try {
      if (G.navigator && G.navigator.clipboard && typeof G.navigator.clipboard.writeText === "function") {
        return G.navigator.clipboard.writeText(String(text)).then(function () { return true; }, function () { return legacyCopy(text); });
      }
    } catch (e) {}
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = D.createElement("textarea");
      ta.value = String(text);
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
      D.body.appendChild(ta);
      ta.select();
      var ok = D.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  function hasSharePlugin() {
    try {
      var P = G.Capacitor && G.Capacitor.Plugins;
      return !!(P && P.Share && typeof P.Share.share === "function");
    } catch (e) { return false; }
  }

  function markCopied(btn, msgEl) {
    try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {}
    toast("Invite code copied");
    if (msgEl) msgEl.textContent = "Invite code copied to clipboard.";
    if (btn) {
      var lbl = btn.querySelector("[data-ref-share-lbl]") || btn;
      var orig = lbl.getAttribute("data-orig") || lbl.textContent;
      lbl.setAttribute("data-orig", orig);
      lbl.textContent = "Copied";
      clearTimeout(btn._copyT);
      btn._copyT = setTimeout(function () {
        if (D.body.contains(lbl)) lbl.textContent = orig;
      }, 1800);
    }
  }

  function shareCode(code, days, btn, msgEl) {
    var c = normCode(code);
    if (!c) return Promise.resolve(false);
    var payload = formatShareText(c, days);
    if (hasSharePlugin()) {
      try {
        try { G.SMD_HAPTICS && G.SMD_HAPTICS.light(); } catch (e0) {}
        return Promise.resolve(G.Capacitor.Plugins.Share.share(payload)).then(function () {
          return true;
        }, function (err) {
          var msg = String((err && err.message) || err || "");
          if (/cancel|abort|dismiss/i.test(msg)) return false;
          return copyText(c).then(function (ok) { if (ok) markCopied(btn, msgEl); return ok; });
        });
      } catch (e) {}
    }
    return copyText(c).then(function (ok) { if (ok) markCopied(btn, msgEl); return ok; });
  }

  /* ================= UI ================= */
  var SHARE_ICO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';
  var COPY_ICO = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

  function injectCSS() {
    if (D.getElementById("smd-ref-css")) return;
    var st = D.createElement("style");
    st.id = "smd-ref-css";
    st.textContent = [
      ".ref-card{padding:0}",
      ".ref-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 15px}",
      ".ref-code-wrap{min-width:0;flex:1}",
      ".ref-kicker{display:block;font:500 12.5px/1.3 var(--hfont,system-ui);color:var(--hmut,#64748b);margin-bottom:4px}",
      ".ref-code{display:block;font:600 22px/1.2 'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.1em;color:var(--hp,#0F766E);user-select:all;-webkit-user-select:all}",
      "body.dark .ref-code,body.v3-dark .ref-code{color:#42CDB5}",
      ".ref-share-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:0 0 auto;min-height:44px;padding:0 16px;border:0;border-radius:10px;background:var(--hp,#0F766E);color:#fff;font:600 14px/1 var(--hfont,system-ui);cursor:pointer;touch-action:manipulation;transition:transform 120ms cubic-bezier(.23,1,.32,1),opacity 120ms ease-out}",
      "body.dark .ref-share-btn,body.v3-dark .ref-share-btn{background:#42CDB5;color:#071318}",
      ".ref-share-btn:active{transform:scale(.97)}",
      ".ref-share-btn:focus-visible,.ref-btn:focus-visible,.ref-link-btn:focus-visible,.ref-in:focus-visible{outline:2px solid var(--hp,#0F766E);outline-offset:2px}",
      "body.dark .ref-share-btn:focus-visible,body.dark .ref-btn:focus-visible,body.dark .ref-link-btn:focus-visible,body.dark .ref-in:focus-visible{outline-color:#42CDB5}",
      ".ref-stats{display:grid;grid-template-columns:1fr 1fr;border-top:.5px solid var(--hub-line,rgba(60,60,67,.13))}",
      ".ref-stat{padding:12px 15px}",
      ".ref-stat+.ref-stat{border-left:.5px solid var(--hub-line,rgba(60,60,67,.13))}",
      ".ref-stat-val{display:block;font:700 20px/1.2 var(--hfont,system-ui);font-variant-numeric:tabular-nums;color:var(--hink,#0f172a)}",
      "body.dark .ref-stat-val,body.v3-dark .ref-stat-val{color:#f2f2f0}",
      ".ref-stat-lbl{display:block;font:400 12.5px/1.35 var(--hfont,system-ui);color:var(--hmut,#64748b);margin-top:2px}",
      ".ref-enter{padding:14px 15px;border-top:.5px solid var(--hub-line,rgba(60,60,67,.13))}",
      ".ref-enter-lbl{display:block;font:600 14px/1.3 var(--hfont,system-ui);color:var(--hink,#0f172a);margin-bottom:8px}",
      "body.dark .ref-enter-lbl,body.v3-dark .ref-enter-lbl{color:#f2f2f0}",
      ".ref-row{display:flex;gap:8px;align-items:stretch}",
      ".ref-in{flex:1;min-width:0;min-height:44px;box-sizing:border-box;padding:10px 12px;border:1px solid var(--hbd,#cbd5e1);border-radius:10px;background:var(--hpanel,#fff);color:var(--hink,#0f172a);font:600 16px/1.3 'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.06em;text-transform:uppercase}",
      "body.dark .ref-in,body.v3-dark .ref-in{background:#0D1D23;border-color:#26414B;color:#f2f2f0}",
      ".ref-btn{flex:0 0 auto;min-height:44px;padding:0 16px;border:1px solid var(--hp,#0F766E);border-radius:10px;background:transparent;color:var(--hp,#0F766E);font:600 14px/1 var(--hfont,system-ui);cursor:pointer;touch-action:manipulation;transition:transform 120ms cubic-bezier(.23,1,.32,1)}",
      "body.dark .ref-btn,body.v3-dark .ref-btn{border-color:#42CDB5;color:#42CDB5}",
      ".ref-btn:active{transform:scale(.97)}",
      ".ref-btn[disabled],.ref-share-btn[disabled]{opacity:.45;cursor:default;transform:none}",
      ".ref-msg{font:400 13px/1.45 var(--hfont,system-ui);color:var(--hmut,#64748b);margin:8px 0 0;min-height:1.2em}",
      ".ref-msg.ok{color:#107a48}",
      "body.dark .ref-msg.ok,body.v3-dark .ref-msg.ok{color:#42CDB5}",
      ".ref-msg.err{color:#b91c1c}",
      "body.dark .ref-msg.err,body.v3-dark .ref-msg.err{color:#f87171}",
      ".ref-claimed{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}",
      ".ref-claimed-t{font:600 14px/1.35 var(--hfont,system-ui);color:#107a48}",
      "body.dark .ref-claimed-t,body.v3-dark .ref-claimed-t{color:#42CDB5}",
      ".ref-claimed-sub{font:400 12.5px/1.4 var(--hfont,system-ui);color:var(--hmut,#64748b);margin-top:2px}",
      ".ref-link-btn{border:0;background:none;padding:8px 4px;min-height:44px;color:var(--hp,#0F766E);font:600 13.5px var(--hfont,system-ui);cursor:pointer}",
      "body.dark .ref-link-btn,body.v3-dark .ref-link-btn{color:#42CDB5}",
      ".ref-load{padding:16px 15px;font:400 13.5px/1.45 var(--hfont,system-ui);color:var(--hmut,#64748b)}",
      "@media(max-width:360px){.ref-row{flex-direction:column}.ref-btn{width:100%}}",
      "@media(prefers-reduced-motion:reduce){.ref-share-btn,.ref-btn{transition:none}}"
    ].join("");
    (D.head || D.documentElement).appendChild(st);
  }

  function renderCardContent(card, st, msg, msgKind, opts) {
    opts = opts || {};
    var sum = statusSummary(st);
    var shareMode = hasSharePlugin();
    var ico = shareMode ? SHARE_ICO : COPY_ICO;
    var shareLabel = shareMode ? "Share" : "Copy code";
    var daysLabel = sum.daysEarned === 1 ? "day earned" : "days earned";
    var invLabel = sum.count === 1 ? "colleague verified" : "colleagues verified";

    var enterHtml = "";
    if (sum.claimed) {
      enterHtml = '<div class="ref-enter"><div class="ref-claimed"><div>' +
        '<div class="ref-claimed-t">Invite reward claimed</div>' +
        '<div class="ref-claimed-sub">Code ' + esc(sum.claimed.code) + " added " + esc(sum.claimed.days || sum.rewardDays) + " days of " + (sum.claimed.rewardType === "prep" ? "PrepNucleus Pro" : "StewardMD Pro") + ".</div>" +
      "</div></div></div>";
    } else if (sum.pendingCode && !sum.readyToClaim && !opts.editingPending) {
      var needTxt = (!sum.phoneVerified && !sum.clinicianVerified)
        ? "Verify your mobile number and registration to claim " + sum.rewardDays + " days for both of you."
        : (!sum.phoneVerified
          ? "Verify your mobile number to claim " + sum.rewardDays + " days for both of you."
          : "Verify your medical registration or college ID to claim " + sum.rewardDays + " days for both of you.");
      enterHtml = '<div class="ref-enter"><div class="ref-claimed"><div>' +
        '<div class="ref-claimed-t">Code saved: ' + esc(sum.pendingCode) + "</div>" +
        '<div class="ref-claimed-sub">' + esc(needTxt) + "</div>" +
        '</div><button type="button" class="ref-link-btn" data-ref-change="1">Change</button></div></div>';
    } else {
      var btnText = sum.readyToClaim ? ("Claim " + sum.rewardDays + " days") : "Save code";
      var preVal = opts.draftCode != null ? opts.draftCode : (sum.pendingCode || "");
      enterHtml = '<div class="ref-enter">' +
        '<label class="ref-enter-lbl" for="refCodeInput">Have an invite code from a colleague?</label>' +
        '<div class="ref-row">' +
          '<input id="refCodeInput" class="ref-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" maxlength="12" placeholder="8-character code" value="' + esc(preVal) + '">' +
          '<button type="button" class="ref-btn" data-ref-submit="1">' + esc(btnText) + "</button>" +
        "</div>" +
        '<p class="ref-msg' + (msgKind ? " " + msgKind : "") + '" id="refCardMsg" role="status" aria-live="polite">' +
          esc(msg || (sum.readyToClaim ? "Both you and your colleague get " + sum.rewardDays + " days of Pro." : "Activates once your phone and registration are verified.")) +
        "</p></div>";
    }

    card.innerHTML = '<div class="ref-card">' +
      '<div class="ref-head">' +
        '<div class="ref-code-wrap">' +
          '<span class="ref-kicker">Your invite code</span>' +
          '<span class="ref-code" id="refMyCode">' + esc(sum.code || "Unavailable") + "</span>" +
        "</div>" +
        '<button type="button" class="ref-share-btn" data-ref-share="1" aria-label="Share invite code"' + (sum.code ? "" : " disabled") + ">" +
          ico + '<span data-ref-share-lbl="1">' + esc(shareLabel) + "</span>" +
        "</button>" +
      "</div>" +
      '<div class="ref-stats">' +
        '<div class="ref-stat"><span class="ref-stat-val" id="refInviteCount">' + esc(sum.count) + '</span><span class="ref-stat-lbl">' + esc(invLabel) + "</span></div>" +
        '<div class="ref-stat"><span class="ref-stat-val" id="refDaysEarned">' + esc(sum.daysEarned) + '</span><span class="ref-stat-lbl">' + esc(daysLabel) + "</span></div>" +
      "</div>" +
      enterHtml +
    "</div>";

    var shareBtn = card.querySelector("[data-ref-share]");
    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        shareCode(sum.code, sum.rewardDays, shareBtn, card.querySelector("#refCardMsg"));
      });
    }
    var changeBtn = card.querySelector("[data-ref-change]");
    if (changeBtn) {
      changeBtn.addEventListener("click", function () {
        renderCardContent(card, st, "", "", { editingPending: true, draftCode: sum.pendingCode });
        var inp = card.querySelector("#refCodeInput");
        if (inp) try { inp.focus(); } catch (e) {}
      });
    }
    var subBtn = card.querySelector("[data-ref-submit]");
    var inp = card.querySelector("#refCodeInput");
    if (subBtn && inp) {
      var runSubmit = function () {
        var val = normCode(inp.value);
        var msgEl = card.querySelector("#refCardMsg");
        if (!val) {
          if (msgEl) { msgEl.className = "ref-msg err"; msgEl.textContent = errorText("code-required"); }
          try { inp.focus(); } catch (e) {}
          return;
        }
        subBtn.disabled = true;
        if (msgEl) { msgEl.className = "ref-msg"; msgEl.textContent = "Checking invite code..."; }
        submitCode(val).then(function (res) {
          subBtn.disabled = false;
          if (res && res.ok) {
            fetchStatus(true).then(function (next) {
              var okMsg = res.pending
                ? "Invite code saved. Complete verification to unlock " + sum.rewardDays + " days for both of you."
                : ("Reward claimed: " + (res.days || sum.rewardDays) + " days of Pro added.");
              renderCardContent(card, (next && next.ok) ? next : st, okMsg, "ok");
            });
            return;
          }
          if (msgEl) {
            msgEl.className = "ref-msg err";
            msgEl.textContent = errorText(res && res.error, res);
          }
        });
      };
      subBtn.addEventListener("click", runSubmit);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); runSubmit(); } });
    }
  }

  function mountProfileCard(root) {
    if (!enabled() || !root) return;
    injectCSS();
    var card = root.querySelector("#pfReferralCard") || root.querySelector("#refSheetCard");
    if (!card) return;
    _mountedRoot = root;
    if (!uidOf()) {
      card.innerHTML = '<div class="ref-load">Sign in to view your invite code and claim referral rewards.</div>';
      return;
    }
    card.innerHTML = '<div class="ref-load">Loading your invite code...</div>';
    fetchStatus(false).then(function (st) {
      if (!D.body.contains(card)) return;
      if (!st || !st.ok) {
        card.innerHTML = '<div class="ref-load">' + esc(errorText(st && st.error)) + ' <button type="button" class="ref-link-btn" data-ref-retry="1">Retry</button></div>';
        var rb = card.querySelector("[data-ref-retry]");
        if (rb) rb.addEventListener("click", function () { invalidate(); mountProfileCard(root); });
        return;
      }
      renderCardContent(card, st);
      if (st.pendingCode && st.verified && st.verified.ready && !st.claimed) {
        autoClaimIfReady();
      }
    });
  }

  function refreshMounted() {
    if (_mountedRoot && D.body.contains(_mountedRoot)) mountProfileCard(_mountedRoot);
  }

  function openSheet() {
    if (!enabled()) return false;
    if (typeof G.SMD_openInviteSheet === "function") return G.SMD_openInviteSheet();
    if (typeof G.SMD_openProfile === "function") return G.SMD_openProfile();
    return false;
  }

  function mountListener() {
    if (mountListener._on) return;
    mountListener._on = true;
    D.addEventListener("smd:phone-verified", function () { if (enabled()) autoClaimIfReady(); });
    D.addEventListener("smd:clinician-verified", function () { if (enabled()) autoClaimIfReady(); });
    try {
      if (G.SMD_ACCOUNT && typeof G.SMD_ACCOUNT.onChange === "function") {
        G.SMD_ACCOUNT.onChange(function () {
          invalidate();
          if (enabled()) autoClaimIfReady();
        });
      }
    } catch (e) {}
  }

  if (D) {
    if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", mountListener);
    else mountListener();
  }

  G.SMD_REFERRAL = {
    enabled: enabled,
    normCode: normCode,
    formatShareText: formatShareText,
    errorText: errorText,
    statusSummary: statusSummary,
    fetchStatus: fetchStatus,
    savePending: savePending,
    claim: claim,
    submitCode: submitCode,
    autoClaimIfReady: autoClaimIfReady,
    shareCode: shareCode,
    mountProfileCard: mountProfileCard,
    refreshMounted: refreshMounted,
    openSheet: openSheet,
    invalidate: invalidate,
    getLocalPending: function () { return getLocalPending(uidOf()); },
    _pure: PURE
  };
})(typeof window !== "undefined" ? window : this);
