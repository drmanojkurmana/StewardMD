/* StewardMD — Firebase App Check bridge (native attestation → compat JS SDK).  window.SMD_APPCHECK
 *
 * The app runs the Firebase COMPAT JS SDK (v10.12.0, /vendor/firebase) inside a native WebView.
 * Strong App Check attestation — Apple App Attest (iOS 14+) / DeviceCheck (iOS 13) / Play Integrity
 * (Android) — can only be produced NATIVELY, so this module initialises the native
 * @capacitor-firebase/app-check plugin and bridges its token into the JS SDK via a CustomProvider.
 * That way the existing firebase.firestore()/auth() calls in app.js carry a verified App Check token
 * WITHOUT touching the (minified) app.js boot code.
 *
 * Token fetch is NON-BLOCKING on the client (a missing plugin/token never delays Firestore/Auth or
 * the clinical UI), but enforcement is FAIL-CLOSED on the server: every server gate that accepts
 * App Check (functions/_appcheck.js, worker/src/auth.js) treats a missing/invalid token as no
 * credential at all, and there is NO client kill-switch that can turn attestation off.
 *
 * ENFORCEMENT for Firestore/Auth is a Firebase-console setting, NOT here. Keep them on **Monitor**
 * until the App Check dashboard shows this shipped build producing verified tokens; only THEN
 * switch to Enforce. Browsers (preview/QA) intentionally skip App Check — the app is mobile-only.
 */
(function () {
  "use strict";

  function isNative() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
    catch (e) { return false; }
  }
  // Mobile-only: attestation is native. A browser has no App Attest/Play Integrity, so skip (safe
  // under Monitor). If web enforcement is ever wanted, register the web app + a reCAPTCHA provider.
  if (!isNative()) return;

  // RE-ENABLED (2026-08-16): the app is now registered in the Firebase App Check console (owner). It was
  // DISABLED 2026-07-30 because an UNREGISTERED app's DeviceCheck/Play-Integrity exchange failed and the
  // SDK retry-STORMED ("Too many attempts"), saturating the WebView bridge and starving /api/ai (the
  // on-device slowness). The guard that keeps that from recurring is auto-refresh OFF below: no
  // background refresh loop to storm even if a given build's attestation fails (on-demand only).
  // There is deliberately NO localStorage kill-switch: a value any script on the device can set must
  // not be able to switch attestation off (removed 2026-12-22; a stale key is cleared and ignored).
  // ROLLOUT: keep Firestore/Auth on MONITOR in the console until the App Check dashboard shows
  // THIS shipped RELEASE build producing verified tokens; only THEN switch to Enforce. A DEBUG build
  // may fail attestation (debug cert not registered) — register its debug token in the console instead.
  try { if (window.localStorage) window.localStorage.removeItem("smd_appcheck_off"); } catch (e) {}

  function plugin() {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseAppCheck) || null; }
    catch (e) { return null; }
  }
  function fbReady() {
    return !!(window.firebase && window.firebase.apps && window.firebase.apps.length &&
              window.firebase.appCheck && window.firebase.appCheck.CustomProvider);
  }

  /* The native provider (App Attest / Play Integrity) exists only after initialize(), so every token request waits for
   * it, once, whether or not the Firebase web SDK has loaded yet. A failed attestation is not retried for a minute:
   * without that, every API call would start another exchange (the 2026-07-30 retry storm). */
  var readyP = null, failedAt = 0, RETRY_MS = 60000;
  function nativeReady() {
    if (!readyP) {
      var P = plugin();
      if (!P || !P.initialize) return Promise.reject(new Error("no-app-check"));
      readyP = Promise.resolve().then(function () { return P.initialize({ isTokenAutoRefreshEnabled: false }); });
      readyP.catch(function () { readyP = null; });
    }
    return readyP;
  }
  /* Token helper for native-ota.js and the API header below. Resolves to null instead of rejecting. */
  function getAppCheckToken(forceRefresh) {
    if (failedAt && Date.now() - failedAt < RETRY_MS) return Promise.resolve(null);
    return nativeReady().then(function () { return plugin().getToken({ forceRefresh: !!forceRefresh }); }).then(function (r) {
      var tok = (r && r.token) || null;
      failedAt = tok ? 0 : Date.now();
      return tok;
    }, function () { failedAt = Date.now(); return null; });
  }
  try {
    window.SMD_APPCHECK = window.SMD_APPCHECK || {};
    window.SMD_APPCHECK.getToken = getAppCheckToken;
  } catch (e) {}

  /* The API now refuses a request without X-Firebase-AppCheck (functions/_appcheck.js requireAppCheck), and most
   * callers never added it. It is attached here, once, for StewardMD's own API only, never to another host. A missing
   * or slow token (4 s) sends the request unchanged: the server decides. Loads after native-bridge.js. */
  var OWN_API = /^(?:\/api\/|https:\/\/(?:www\.)?stewardmd\.in\/api\/|https:\/\/api\.stewardmd\.in\/)/;
  function tokenSoon() {
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(null); }, 4000);
      getAppCheckToken(false).then(function (tok) { clearTimeout(t); resolve(tok); });
    });
  }
  function withToken(orig) {
    return function (input, init) {
      var self = this;
      var url = typeof input === "string" ? input : (input && (input.url || input.href)) || "";
      if (!OWN_API.test(url)) return orig.call(self, input, init);
      return tokenSoon().then(function (tok) {
        if (!tok) return orig.call(self, input, init);
        var src = (init && init.headers) || (input && input.headers) || {};
        var headers;
        if (typeof window.Headers === "function" && src instanceof window.Headers) {
          headers = new window.Headers(src);
          if (!headers.has("X-Firebase-AppCheck")) headers.set("X-Firebase-AppCheck", tok);
        } else {
          headers = {};
          for (var k in src) headers[k] = src[k];
          if (!headers["X-Firebase-AppCheck"]) headers["X-Firebase-AppCheck"] = tok;
        }
        var next = {};
        for (var i in (init || {})) next[i] = init[i];
        next.headers = headers;
        return orig.call(self, input, next);
      });
    };
  }
  if (typeof window.fetch === "function") window.fetch = withToken(window.fetch);
  if (typeof window.CapacitorWebFetch === "function") window.CapacitorWebFetch = withToken(window.CapacitorWebFetch);

  var initStarted = false, activated = false;

  function start() {
    if (initStarted || activated) return true;   // already kicked off / done → stop polling
    var P = plugin();
    if (!P || !fbReady()) return false;           // wait for the plugin + a booted compat SDK
    initStarted = true;
    // Native provider is chosen automatically when no `provider` is passed on native platforms
    // (App Attest / DeviceCheck / Play Integrity). initialize() is async; activate AFTER it resolves
    // so the first getToken() the JS SDK triggers has a live native provider behind it.
    // auto-refresh OFF on purpose (nativeReady): a background refresh loop is what retry-stormed (2026-07-30).
    nativeReady()
      .then(function () {
        var provider = new window.firebase.appCheck.CustomProvider({
          getToken: function () {
            return P.getToken({ forceRefresh: false }).then(function (r) {
              var exp = (r && r.expiresAt) ? r.expiresAt : (Date.now() + 30 * 60 * 1000);
              if (exp && exp < 1e12) exp = exp * 1000;   // guard: seconds → ms, if ever returned in seconds
              return { token: (r && r.token) || "", expireTimeMillis: exp };
            });
          }
        });
        // isTokenAutoRefreshEnabled = FALSE, matching the native initialize() above and the note at
        // the top of this file. It used to be `true` here, which quietly re-enabled in the JS SDK the
        // very background refresh loop the native side had just disabled - and a failing attestation
        // on that loop is what retry-STORMED on 2026-07-30, saturating the WebView bridge. On-demand
        // fetch is storm-safe: a registered build still gets a fresh token whenever a
        // Firestore or Auth call actually needs one.
        window.firebase.appCheck().activate(provider, false);
        activated = true;
        try {
          window.SMD_APPCHECK = window.SMD_APPCHECK || {};
          window.SMD_APPCHECK.active = true;
          window.SMD_APPCHECK.getToken = getAppCheckToken;
        } catch (e) {}
        try { console.log("[app-check] active (native attestation bridged to JS SDK)"); } catch (e) {}
      })
      .catch(function (e) {
        // Non-blocking: leave Firestore/Auth unverified (Monitor) and let the server gates decide.
        // Never block the clinical UI on attestation; protected APIs fail closed without a token.
        try { console.warn("[app-check] init skipped:", (e && e.message) || e); } catch (x) {}
      });
    return true;
  }

  // firebase is loaded + booted lazily (see the loader in index.html), so poll briefly until it's up,
  // then kick off native init once. Bounded (~10s) so we never spin forever; once init has started,
  // the async chain above completes activation on its own regardless of the poll loop.
  if (!start()) {
    var tries = 0;
    var iv = setInterval(function () {
      if (start() || ++tries > 200) { try { clearInterval(iv); } catch (e) {} }
    }, 50);
  }
})();
