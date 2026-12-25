/* StewardMD — PrepNucleus bank client with authentication, app proof & image signing.
 * ES5 compatible IIFE.
 *
 * Implements:
 * 1. Per-session HMAC keys (10 min TTL) minted via POST /api/prep/session.
 * 2. Request signing: timestamp + path + nonce signed with HMAC-SHA256.
 * 3. Transparent session renewal: auto-refreshes before expiry; on 401 invalid-session retries once.
 * 4. Image URL signing: synchronous HMAC signature generation (?s=...&exp=...&sig=...).
 * 5. Platform attestation hook: forwards Apple App Attest / Play Integrity token when available.
 */
(function (G) {
  "use strict";

  // SHA-256 constants & pure JS implementation
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function utf8(s) {
    if (Array.isArray(s) || (s && s.buffer)) return Array.from(s);
    var out = [], i, c, d;
    s = String(s);
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
        d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d < 0xe000) {
          c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
          i++;
        }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function sha256Bytes(inp) {
    var b = utf8(inp), n = b.length, i, j, t;
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(n / 0x20000000), lo = (n * 8) >>> 0;
    b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var w = new Array(64);
    for (i = 0; i < b.length; i += 64) {
      for (j = 0; j < 16; j++) w[j] = (b[i + 4 * j] << 24) | (b[i + 4 * j + 1] << 16) | (b[i + 4 * j + 2] << 8) | b[i + 4 * j + 3];
      for (j = 16; j < 64; j++) {
        var x = w[j - 15], y = w[j - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      var a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (j = 0; j < 64; j++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (hh + S1 + ch + K[j] + w[j]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & bb) ^ (a & c) ^ (bb & c);
        t = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + bb) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var out = [];
    for (i = 0; i < 8; i++) out.push((h[i] >>> 24) & 255, (h[i] >>> 16) & 255, (h[i] >>> 8) & 255, h[i] & 255);
    return out;
  }

  function hex(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return s;
  }

  function hmacSha256Hex(keyHexOrStr, msg) {
    var k = typeof keyHexOrStr === "string" && /^[0-9a-f]{64}$/i.test(keyHexOrStr)
      ? (function () { var b = []; for (var i = 0; i < 64; i += 2) b.push(parseInt(keyHexOrStr.substr(i, 2), 16)); return b; })()
      : utf8(keyHexOrStr);
    if (k.length > 64) k = sha256Bytes(k);
    while (k.length < 64) k.push(0);
    var ipad = [], opad = [];
    for (var i = 0; i < 64; i++) {
      ipad.push(k[i] ^ 0x36);
      opad.push(k[i] ^ 0x5c);
    }
    var inner = sha256Bytes(ipad.concat(utf8(msg)));
    var outer = sha256Bytes(opad.concat(inner));
    return hex(outer);
  }

  // Path classification
  // Mirrors functions/_prep_bank_gate.js: a lesson and its pictures are gated (signed-in only); the lesson list is public.
  var STUDY_RE = /^v\d{1,3}\/(?:lessons\/index\.json|cards\/(?:index|[a-z0-9-]{2,80})\.json|kb\/media\/[a-z0-9-]{2,80}\.webp)$/;
  var CREDITS_RE = /^image-credits\.json$/;

  function classifyBankPath(p) {
    if (!p || typeof p !== "string") return null;
    p = p.replace(/^\/+/, "").replace(/^api\/prep\/bank\//, "");
    if (p === "health" || p === "status") return "public";
    if (CREDITS_RE.test(p)) return "public";
    if (STUDY_RE.test(p)) return "public";
    return "gated";
  }

  function isGatedPath(p) {
    return classifyBankPath(p) === "gated";
  }

  function isImagePath(p) {
    // Pictures, clips and the shared 3D patient (glb). mp4 and jpeg use the same short-lived signed URL as webp (the bank streams the bytes).
    return /\.(?:webp|svg|png|jpe?g|mp4|glb)$/i.test(String(p || ""));
  }

  function extractBankPath(urlOrPath) {
    var s = String(urlOrPath || "");
    var m = s.match(/(?:\/api\/prep\/bank\/|^api\/prep\/bank\/)([^?#]+)/);
    if (m) return m[1];
    var m2 = s.match(/^https?:\/\/[^\/]+\/api\/prep\/bank\/([^?#]+)/);
    if (m2) return m2[1];
    return s.replace(/^\/+/, "");
  }

  /* PICTURE HOST (owner 2026-12-16, slow pictures). stewardmd.in is answered from Europe for Indian networks, while the
   * same deployment at stewardmd.pages.dev is answered from India (measured: 20 pictures in 2 s against 12 to 60 s).
   * Pictures go there first. If that host fails, the next ones start at stewardmd.in, and the other way round.
   * Kill switch: localStorage smd_media_host = "0". */
  var MAIN_HOST = "https://stewardmd.in", NEAR_HOST = "https://stewardmd.pages.dev";
  var _hosts = [NEAR_HOST, MAIN_HOST];
  function mediaHosts() {
    var base = String(G.SMD_API_BASE || "").replace(/\/$/, ""), killed = false;
    try { killed = G.localStorage.getItem("smd_media_host") === "0"; } catch (e) {}
    return base !== MAIN_HOST || killed ? [base] : _hosts.slice();
  }
  function mediaHostFailed(host) { if (_hosts[0] === host) _hosts.reverse(); }
  function toHost(u, host) {
    var s = String(u);
    return s.indexOf(MAIN_HOST + "/api/") === 0 ? host + s.slice(MAIN_HOST.length) : s.indexOf(NEAR_HOST + "/api/") === 0 ? host + s.slice(NEAR_HOST.length) : s;
  }

  // Session state (held in memory only, never written to disk or localStorage)
  var _session = null;
  var _sessionP = null;
  // The account the session was minted for. A session never outlives a sign-out or an account switch.
  function ssoUid() { try { return (G.SMD_SSO && G.SMD_SSO.uid && G.SMD_SSO.uid()) || ""; } catch (e) { return ""; } }

  // clearSession(id) drops only that session: pictures refused together must not throw away the new one.
  function clearSession(id) {
    if (typeof id === "string" && id && (!_session || _session.sessionId !== id)) return;
    _session = null;
    _sessionP = null;
  }

  function getPlatformAttestation() {
    // Native hook: Apple App Attest / Play Integrity
    try {
      if (G.Capacitor && G.Capacitor.Plugins && G.Capacitor.Plugins.AppAttest) {
        return G.Capacitor.Plugins.AppAttest.getAttestation().catch(function () { return null; });
      }
    } catch (e) {}
    return Promise.resolve(null);
  }

  function getIdToken() {
    var tok = G.SMD_IDTOKEN ? G.SMD_IDTOKEN() : null;
    if (tok) return Promise.resolve(tok);
    /* One sign-in (smd-sso.js, owner 2026-12-19): ask the one pipeline. It waits for Firebase to restore the saved
     * session after the app opens, so a module opened early no longer reads "no token" as "signed out". */
    if (G.SMD_SSO && G.SMD_SSO.token) return G.SMD_SSO.token({ wait: 10000 });
    if (G.SMD_IDTOKEN_REFRESH) {
      return G.SMD_IDTOKEN_REFRESH(4000).then(function (tk) {
        if (tk) return tk;
        try {
          var a = G.SMD_AUTH || (G.firebase && G.firebase.auth && G.firebase.auth());
          var u = a && a.currentUser;
          if (u && u.getIdToken) return u.getIdToken();
        } catch (e) {}
        return null;
      });
    }
    try {
      var a2 = G.SMD_AUTH || (G.firebase && G.firebase.auth && G.firebase.auth());
      var u2 = a2 && a2.currentUser;
      if (u2 && u2.getIdToken) return u2.getIdToken();
    } catch (e2) {}
    return Promise.resolve(null);
  }

  /* A live session is used straight away while it has at least SESSION_MIN_LEFT seconds left (a request signed now
   * reaches the server in a second or two, and the server only checks the session is unexpired on arrival). When it
   * has less than SESSION_REFRESH_LEFT left, a fresh one is minted in the background, so a picture or question never
   * waits for the token + session round trips just because ten minutes passed (owner 2026-12-16, slow pictures). */
  var SESSION_MIN_LEFT = 20, SESSION_REFRESH_LEFT = 120;
  function getSession() {
    if (_session && _session.forUid && _session.forUid !== ssoUid()) clearSession();
    var now = Math.floor(Date.now() / 1000);
    if (_session && _session.expiresAt && _session.expiresAt > now + SESSION_MIN_LEFT) {
      if (_session.expiresAt <= now + SESSION_REFRESH_LEFT && !_sessionP) {
        mintSession().catch(function () {});
      }
      return Promise.resolve(_session);
    }
    if (_sessionP) return _sessionP;
    return mintSession();
  }

  function mintSession() {
    if (_sessionP) return _sessionP;

    // A request that never answers must not hold every later picture and question behind it.
    var late;
    var timeout = new Promise(function (_, rej) { late = setTimeout(function () { rej(new Error("Bank session timed out")); }, 20000); });
    _sessionP = Promise.race([timeout, getIdToken().then(function (tok) {
      if (!tok) {
        throw { error: "unauthorized", code: "login-required", status: 401, message: "Sign in to access question bank" };
      }
      var devId = (G.SMD_DEVICEID && G.SMD_DEVICEID()) || "unknown";
      return getPlatformAttestation().then(function (attestation) {
        var base = G.SMD_API_BASE || "";
        return G.fetch(base + "/api/prep/session", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + tok,
            "X-SMD-Device": devId
          },
          body: JSON.stringify({
            deviceId: devId,
            appVersion: "1.0.0",
            attestation: attestation
          })
        }).then(function (r) {
          if (!r.ok) {
            return r.json().catch(function () { return {}; }).then(function (j) {
              var err = new Error((j && j.message) || "Failed to obtain bank session (HTTP " + r.status + ")");
              err.status = r.status;
              err.code = (j && j.code) || "session-failed";
              throw err;
            });
          }
          return r.json();
        }).then(function (data) {
          if (!data || !data.sessionId || !data.sessionKey) {
            throw new Error("Invalid session response from bank server");
          }
          _session = {
            sessionId: data.sessionId,
            sessionKey: data.sessionKey,
            expiresAt: data.expiresAt || (Math.floor(Date.now() / 1000) + 600),
            uid: data.uid || "",
            forUid: ssoUid()
          };
          clearTimeout(late);
          _sessionP = null;
          return _session;
        });
      });
    })]).catch(function (err) {
      clearTimeout(late);
      _sessionP = null;
      throw err;
    });

    return _sessionP;
  }

  function signRequestHeaders(path) {
    return getSession().then(function (sess) {
      return getIdToken().then(function (tok) {
        var ts = Math.floor(Date.now() / 1000);
        var nonce = "n_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
        var toSign = ts + ":" + path + ":" + nonce;
        var sig = hmacSha256Hex(sess.sessionKey, toSign);

        var headers = {
          "Authorization": "Bearer " + (tok || ""),
          "X-SMD-Session": sess.sessionId,
          "X-SMD-Timestamp": String(ts),
          "X-SMD-Nonce": nonce,
          "X-SMD-Signature": sig
        };
        var dev = G.SMD_DEVICEID && G.SMD_DEVICEID();
        if (dev) headers["X-SMD-Device"] = dev;
        return headers;
      });
    });
  }

  function sessionValid() {
    var now = Math.floor(Date.now() / 1000);
    return !!(_session && _session.sessionKey && _session.sessionId && _session.expiresAt > now);
  }

  function ensureSession() {
    return getSession().then(function (sess) { return sess; }, function () { return null; });
  }

  function stripSigned(u) {
    var s = String(u || ""), hash = "", hi = s.indexOf("#");
    if (hi >= 0) { hash = s.slice(hi); s = s.slice(0, hi); }
    var q = s.indexOf("?");
    if (q < 0) return s + hash;
    var parts = s.slice(q + 1).split("&").filter(function (part) {
      var k = part.split("=")[0];
      return k !== "s" && k !== "exp" && k !== "sig";
    });
    return s.slice(0, q) + (parts.length ? "?" + parts.join("&") : "") + hash;
  }

  function isGatedImageUrl(urlOrPath) {
    var p = extractBankPath(stripSigned(urlOrPath));
    return isImagePath(p) && isGatedPath(p);
  }

  function alreadyResigned(el) {
    try {
      if (el.getAttribute && el.getAttribute("data-smd-resigned")) return true;
      if (el.dataset && el.dataset.smdResigned) return true;
    } catch (e) {}
    return !!el._smdResigned;
  }

  function markResigned(el) {
    try { el._smdResigned = 1; } catch (e) {}
    try {
      if (el.setAttribute) el.setAttribute("data-smd-resigned", "1");
      else if (el.dataset) el.dataset.smdResigned = "1";
    } catch (e) {}
  }

  function resignImg(imgEl, rawPath) {
    if (!imgEl) return Promise.resolve(false);
    if (alreadyResigned(imgEl)) return Promise.resolve(false);
    var raw = rawPath || (imgEl.getAttribute ? imgEl.getAttribute("src") : null) || imgEl.src || "";
    raw = stripSigned(raw);
    if (!isGatedImageUrl(raw)) return Promise.resolve(false);
    markResigned(imgEl);
    return ensureSession().then(function (sess) {
      if (!sess) return false;
      var hosts = mediaHosts();
      var signed = toHost(signImageUrl(raw), hosts[hosts.length - 1]);   // the second try uses the other host
      if (!signed || signed === raw || signed.indexOf("sig=") < 0) return false;
      try { if (imgEl.setAttribute) imgEl.setAttribute("src", signed); } catch (e) {}
      try { imgEl.src = signed; } catch (e) {}
      return true;
    }, function () { return false; });
  }

  function signImageUrl(urlOrPath) {
    var p = extractBankPath(urlOrPath);
    if (!isImagePath(p) || !isGatedPath(p)) return urlOrPath;

    var now = Math.floor(Date.now() / 1000);
    if (!sessionValid()) {
      try { ensureSession(); } catch (e) {}
      return urlOrPath;
    }

    var exp = now + 300;
    var sig = hmacSha256Hex(_session.sessionKey, p + ":" + exp);
    var query = "s=" + encodeURIComponent(_session.sessionId) + "&exp=" + exp + "&sig=" + sig;
    var sep = urlOrPath.indexOf("?") >= 0 ? "&" : "?";
    return toHost(urlOrPath, mediaHosts()[0]) + sep + query;
  }

  /* Sign-in lost (owner 2026-11-07): the saved account still shows "signed in" but Firebase has no user, so no token
   * goes out and every gated file answers 401. Screens used to say "need a connection"; PREP_BANK_MSG(fallback) gives
   * them the real cause and the fix while such a refusal is recent, else their own fallback text. */
  var SIGNIN_MSG = "Your sign-in has expired, so questions cannot load. Sign in again once and every module opens.";
  var _authFailAt = 0;
  G.PREP_BANK_MSG = function (fallback) { return Date.now() - _authFailAt < 120000 ? SIGNIN_MSG : fallback; };

  function fetchBankJSON(url, retryCount) {
    var p = extractBankPath(url);
    if (!isGatedPath(p)) {
      return G.fetch(url, { cache: "no-store" }).then(function (r) {
        if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
        return r.json();
      });
    }

    // Fail open while the server is in shadow mode: if no session can be minted (no token yet, session route down),
    // ask without proof. Once PREP_BANK_ENFORCE is on the server answers 401 and that error surfaces below.
    var signed = false;
    return signRequestHeaders(p).then(function (headers) { return headers; }, function () { return null; }).then(function (headers) {
      signed = !!headers;
      return G.fetch(url, headers ? { method: "GET", headers: headers, cache: "no-store" } : { method: "GET", cache: "no-store" });
    }).then(function (r) {
      if (r.status === 401 && !signed) {
        _authFailAt = Date.now();
        var se = new Error(SIGNIN_MSG); se.status = 401; se.code = "signin-expired";
        throw se;
      }
      if (r.ok) _authFailAt = 0;
      if (r.status === 401 && (!retryCount || retryCount < 1)) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (j && (j.code === "invalid-session" || j.code === "session-user-mismatch" || j.code === "missing-proof" || j.code === "stale-timestamp" || j.code === "login-required")) {
            clearSession();
            // A refused token (expired while the phone slept) is fetched again from Firebase before the retry.
            if (j.code === "login-required") { try { if (G.SMD_IDTOKEN_CLEAR) G.SMD_IDTOKEN_CLEAR(); } catch (e) {} }
            return fetchBankJSON(url, (retryCount || 0) + 1);
          }
          var err = new Error(j.message || "Sign in required to access question bank");
          err.status = 401;
          err.code = j.code || "unauthorized";
          throw err;
        });
      }
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          var err = new Error((j && j.message) || "HTTP " + r.status);
          err.status = r.status;
          err.code = (j && j.code) || "error";
          throw err;
        });
      }
      return r.json();
    });
  }

  /* PUBLIC MEDIA (owner 2026-11-11, Cloudflare bill): lesson and KB figures are public, immutable images. They load
   * from the R2 bucket stewardmd-public-media at media.stewardmd.in (cached at Cloudflare's edge: no Pages Function,
   * KV read or bank R2 read per view) instead of /api/prep/bank/. Only v<n>/lessons/media and v<n>/kb/media move;
   * every gated file (MCQs, PYQ, radiology, MaiK images) stays behind the bank gate. A figure that is not on the media
   * host yet (uploaded since the last sync) falls back to the bank URL once, on its load error.
   * Kill switch: window.SMD_PUBLIC_MEDIA = "" sends everything back through the bank. */
  var MEDIA_DEFAULT = "https://media.stewardmd.in/";
  var PUBLIC_MEDIA_RE = /^v\d{1,3}\/(?:lessons\/media\/[a-z0-9-]{2,80}\.(?:webp|svg)|kb\/media\/[a-z0-9-]{2,80}\.webp)$/;
  function mediaBase() {
    var b = G.SMD_PUBLIC_MEDIA;
    if (b === "" || b === false) return "";
    return String(b || MEDIA_DEFAULT).replace(/\/?$/, "/");
  }
  /* publicMediaUrl(u) -> the media.stewardmd.in URL for a public lesson/KB figure bank URL, else u unchanged. */
  function publicMediaUrl(u) {
    var base = mediaBase(), s = String(u || "");
    if (!base || s.indexOf("/api/prep/bank/") < 0) return u;
    var p = extractBankPath(stripSigned(s));
    return PUBLIC_MEDIA_RE.test(p) ? base + p : u;
  }
  /* mediaFallback(img) -> true when img was a media-host figure and now points at the bank URL instead (once). */
  function mediaFallback(el) {
    var base = mediaBase(), src = "";
    try { src = (el.getAttribute && el.getAttribute("src")) || el.src || ""; } catch (e) {}
    if (!base || src.indexOf(base) !== 0 || el._smdMediaFallback) return false;
    el._smdMediaFallback = 1;
    var api = String(G.SMD_PREP_BANK_API || "/api/prep/bank/").replace(/\/?$/, "/");
    var u = api + src.slice(base.length);
    if (u.charAt(0) === "/" && G.SMD_API_BASE) u = G.SMD_API_BASE + u;
    try { if (el.setAttribute) el.setAttribute("src", u); } catch (e) {}
    try { el.src = u; } catch (e) {}
    return true;
  }

  var CLIENT = {
    mediaHosts: mediaHosts,
    mediaHostFailed: mediaHostFailed,
    publicMediaUrl: publicMediaUrl,
    mediaFallback: mediaFallback,
    classifyBankPath: classifyBankPath,
    isGatedPath: isGatedPath,
    isImagePath: isImagePath,
    extractBankPath: extractBankPath,
    hmacSha256Hex: hmacSha256Hex,
    getSession: getSession,
    clearSession: clearSession,
    signRequestHeaders: signRequestHeaders,
    signImageUrl: signImageUrl,
    ensureSession: ensureSession,
    resignImg: resignImg,
    isGatedImageUrl: isGatedImageUrl,
    fetchBankJSON: fetchBankJSON
  };

  try {
    if (G.document && G.document.addEventListener) {
      G.document.addEventListener("error", function (e) {
        var t = e && e.target;
        if (t && t.tagName === "IMG" && !mediaFallback(t)) resignImg(t);
      }, true);
    }
  } catch (e) {}

  // Sign-in, sign-out or another account: the old session goes (smd-sso.js also calls clearSession on every change).
  try { if (G.SMD_SSO && G.SMD_SSO.onChange) G.SMD_SSO.onChange(function () { clearSession(); }); } catch (e) {}

  G.PREP_BANK_CLIENT = CLIENT;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = CLIENT;
  }
})(typeof window !== "undefined" ? window : globalThis);
