/* functions/_iap.js - store In-App-Purchase verification for the native-only lock (Phase 3).
 *
 * Verifies a Play / App Store SUBSCRIPTION purchase SERVER-SIDE and reports { valid, expiresAt }, so the
 * caller (functions/api/billing/[[path]].js) can grantPro() into the SAME entitlement store Razorpay + admin
 * comps already use. The actual store API calls live behind per-platform seams gated on the owner's
 * credentials; until those are set the verify() returns { configured:false } and the route replies 501 -
 * it NEVER returns valid:true without a real store confirmation (no fake grants).
 *
 * OWNER PROVISIONING (then the seams below become live):
 *   Google Play: env GOOGLE_PLAY_SA_JSON (service-account JSON) + GOOGLE_PLAY_PACKAGE (in.stewardmd.app).
 *   Apple:       env APPLE_ASC_KEY (.p8 contents) + APPLE_ASC_KEY_ID + APPLE_ASC_ISSUER + APPLE_BUNDLE_ID.
 * Plus a native billing plugin on the client (Play Billing / StoreKit) that makes the purchase and POSTs the
 * token/transaction to /api/billing/iap/verify. See docs/native-only-lock.md.
 */

// ---- crypto / encoding helpers (pure; unit-tested) ---------------------------------------------
export function b64url(bytes) {
  let s = ""; const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64urlStr(str) { return b64url(new TextEncoder().encode(str)); }
export function b64urlDecodeToStr(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
  const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(u);
}
// PEM (any label) -> DER ArrayBuffer.
export function pemToDer(pem) {
  const b64 = String(pem || "").replace(/-----BEGIN [^-]+-----/, "").replace(/-----END [^-]+-----/, "").replace(/\s+/g, "");
  const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
// Build + sign a JWT. alg "RS256" (RSASSA-PKCS1-v1_5) or "ES256" (ECDSA P-256). key is a PKCS8 PEM.
async function signJwt(header, claim, pem, alg, subtle) {
  subtle = subtle || (typeof crypto !== "undefined" && crypto.subtle);
  const signingInput = b64urlStr(JSON.stringify(header)) + "." + b64urlStr(JSON.stringify(claim));
  const algParams = alg === "ES256"
    ? { name: "ECDSA", namedCurve: "P-256" }
    : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await subtle.importKey("pkcs8", pemToDer(pem), algParams, false, ["sign"]);
  const signParams = alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" };
  const sig = await subtle.sign(signParams, key, new TextEncoder().encode(signingInput));
  return signingInput + "." + b64url(new Uint8Array(sig));
}

// One JSON secret {key,keyId,issuer,bundleId} keeps Cloudflare Pages under its 128-text-binding cap
// (4 separate APPLE_* vars pushed production deploys over it); the separate vars still work as fallback.
export function appleCfg(env) {
  try {
    if (env && env.APPLE_ASC_JSON) {
      const j = JSON.parse(env.APPLE_ASC_JSON);
      return { key: j.key, keyId: j.keyId, issuer: j.issuer, bundleId: j.bundleId || "in.stewardmd.app" };
    }
  } catch (e) {}
  return env ? { key: env.APPLE_ASC_KEY, keyId: env.APPLE_ASC_KEY_ID, issuer: env.APPLE_ASC_ISSUER, bundleId: env.APPLE_BUNDLE_ID } : {};
}

export function iapConfigured(env, platform) {
  if (platform === "google") return !!(env && env.GOOGLE_PLAY_SA_JSON && env.GOOGLE_PLAY_PACKAGE);
  if (platform === "apple") { const a = appleCfg(env); return !!(a.key && a.keyId && a.issuer && a.bundleId); }
  return false;
}

// Verify a purchase. -> { configured, valid, expiresAt?, source, reason? }. Fail-closed: any error/unknown
// platform/absent creds => not valid (the route then 501s or 402s; a purchase is never trusted client-side).
export async function verifyPurchase(env, purchase, io) {
  io = io || {};
  const fetchFn = io.fetch || (typeof fetch !== "undefined" ? fetch : null);
  const platform = purchase && purchase.platform;
  if (platform !== "google" && platform !== "apple") return { configured: false, valid: false, reason: "unknown-platform" };
  if (!iapConfigured(env, platform)) return { configured: false, valid: false, reason: "not-configured" };
  try {
    return platform === "google" ? await verifyGooglePlay(env, purchase, fetchFn) : await verifyAppStore(env, purchase, fetchFn);
  } catch (e) { return { configured: true, valid: false, reason: "verify-error" }; }
}

// Play one-time products (not subscriptions). Today only the ResearchMD Thesis pass.
export function isPlayOneTimeProductId(productId) {
  return /^in\.stewardmd\.rmd\.thesis$/.test(String(productId || ""));
}

async function playAccessToken(env, fetchFn) {
  let sa; try { sa = JSON.parse(env.GOOGLE_PLAY_SA_JSON); } catch (e) { return { reason: "bad-sa-json" }; }
  if (!sa.client_email || !sa.private_key) return { reason: "bad-sa-json" };
  const nowS = Math.floor(Date.now() / 1000);
  const assertion = await signJwt(
    { alg: "RS256", typ: "JWT" },
    { iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: nowS, exp: nowS + 3600 },
    sa.private_key, "RS256");
  const tr = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + encodeURIComponent(assertion),
  });
  const td = await tr.json();
  if (!tr.ok || !td.access_token) return { reason: "oauth-failed" };
  return { token: td.access_token };
}

function playBase(env) {
  return "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + encodeURIComponent(env.GOOGLE_PLAY_PACKAGE) + "/purchases/";
}

// Google Play: subscriptions via purchases.subscriptionsv2.get (ACTIVE / IN_GRACE => valid);
// one-time products via purchases.products.get (purchaseState 0 => valid). The OAuth token is minted from
// GOOGLE_PLAY_SA_JSON (RS256 JWT bearer grant, androidpublisher scope).
async function verifyGooglePlay(env, purchase, fetchFn) {
  const token = purchase && (purchase.purchaseToken || purchase.receipt);
  if (!token) return { configured: true, valid: false, reason: "no-token" };
  const at = await playAccessToken(env, fetchFn);
  if (!at.token) return { configured: true, valid: false, reason: at.reason };
  const auth = { headers: { Authorization: "Bearer " + at.token } };
  if (isPlayOneTimeProductId(purchase.productId)) {
    const pr = await fetchFn(playBase(env) + "products/" + encodeURIComponent(purchase.productId) + "/tokens/" + encodeURIComponent(token), auth);
    const pd = await pr.json();
    if (!pr.ok) return { configured: true, valid: false, reason: "play-lookup-failed" };
    return {
      configured: true,
      valid: pd.purchaseState === 0,
      expiresAt: null,
      source: "google-play",
      kind: "product",
      state: "PURCHASE_STATE_" + pd.purchaseState,
      acknowledged: pd.acknowledgementState === 1 || pd.consumptionState === 1,
      obfuscatedExternalAccountId: pd.obfuscatedExternalAccountId || null,
      productId: pd.productId || purchase.productId
    };
  }
  const sr = await fetchFn(playBase(env) + "subscriptionsv2/tokens/" + encodeURIComponent(token), auth);
  const sd = await sr.json();
  if (!sr.ok) return { configured: true, valid: false, reason: "play-lookup-failed" };
  const state = sd.subscriptionState || "";
  const valid = state === "SUBSCRIPTION_STATE_ACTIVE" || state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD";
  const expiry = sd.lineItems && sd.lineItems.length ? sd.lineItems[sd.lineItems.length - 1].expiryTime : null;
  return {
    configured: true,
    valid: valid,
    expiresAt: expiry ? Date.parse(expiry) : null,
    source: "google-play",
    kind: "subscription",
    state: state,
    acknowledged: sd.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED",
    obfuscatedExternalAccountId: (sd.externalAccountIdentifiers && sd.externalAccountIdentifiers.obfuscatedAccountId) || null,
    productId: (sd.lineItems && sd.lineItems.length && sd.lineItems[0].productId) || null
  };
}

/* Tell Google a verified purchase was granted. Play refunds a purchase that is not acknowledged within 3
 * days. Subscriptions are acknowledged; one-time products are consumed (consuming also acknowledges and
 * lets the doctor buy another Thesis pass later). Returns { ok, reason? }; never throws. The verify route
 * calls this again whenever the same token comes back, so a failed call is retried on the next verify. */
export async function acknowledgeGooglePlay(env, purchase, io) {
  io = io || {};
  const fetchFn = io.fetch || (typeof fetch !== "undefined" ? fetch : null);
  try {
    const token = purchase && (purchase.purchaseToken || purchase.receipt);
    const productId = purchase && purchase.productId;
    if (!token || !productId) return { ok: false, reason: "no-token" };
    if (!iapConfigured(env, "google")) return { ok: false, reason: "not-configured" };
    const at = await playAccessToken(env, fetchFn);
    if (!at.token) return { ok: false, reason: at.reason };
    const oneTime = isPlayOneTimeProductId(productId);
    const url = playBase(env) + (oneTime ? "products/" : "subscriptions/") + encodeURIComponent(productId) +
      "/tokens/" + encodeURIComponent(token) + (oneTime ? ":consume" : ":acknowledge");
    const r = await fetchFn(url, { method: "POST", headers: { Authorization: "Bearer " + at.token, "Content-Type": "application/json" }, body: "{}" });
    return r.ok ? { ok: true } : { ok: false, reason: "play-ack-" + r.status };
  } catch (e) { return { ok: false, reason: "ack-error" }; }
}

// Consumables in StewardMD: MaiK Token packs (in.stewardmd.tokens.<pack>) and quota packs
// (in.stewardmd.<care|scribe|msg|dict>.<units>). Auto-renewable subscriptions (including
// in.stewardmd.msg.small|big.monthly) stay on the /subscriptions/ endpoint.
export function isConsumableProductId(productId) {
  return /^in\.stewardmd\.(?:tokens\.[a-z]+|(?:care|scribe|msg|dict)\.\d+)$/i.test(String(productId || ""));
}

function decodeJwsPayload(jws) {
  try {
    const seg = String(jws || "").split(".")[1] || "";
    if (!seg) return null;
    const payload = JSON.parse(b64urlDecodeToStr(seg));
    return payload && typeof payload === "object" ? payload : null;
  } catch (e) { return null; }
}

async function fetchAppStoreJson(fetchFn, path, jwt) {
  // Production host first; on 404 (transaction unknown there) retry sandbox - matches Apple's guidance.
  const hosts = ["https://api.storekit.itunes.apple.com", "https://api.storekit-sandbox.itunes.apple.com"];
  for (const h of hosts) {
    const r = await fetchFn(h + path, { headers: { Authorization: "Bearer " + jwt } });
    if (r.ok) return { ok: true, data: await r.json() };
    if (r.status !== 404) return { ok: false, reason: "apple-lookup-" + r.status };
  }
  return { ok: false, reason: "apple-not-found" };
}

// Apple App Store Server API:
//   - Consumables:   GET /inApps/v1/transactions/{transactionId}  (verify productId + bundleId)
//   - Subscriptions: GET /inApps/v1/subscriptions/{transactionId} (decode status + expiresDate)
async function verifyAppStore(env, purchase, fetchFn) {
  const txId = purchase && (purchase.transactionId || purchase.purchaseToken || purchase.receipt);
  if (!txId) return { configured: true, valid: false, reason: "no-transaction-id" };
  const nowS = Math.floor(Date.now() / 1000);
  // Sign the App Store Server API token (ES256, aud appstoreconnect-v1, bundle id in `bid`).
  const a = appleCfg(env);
  const jwt = await signJwt(
    { alg: "ES256", kid: a.keyId, typ: "JWT" },
    { iss: a.issuer, iat: nowS, exp: nowS + 1800, aud: "appstoreconnect-v1", bid: a.bundleId },
    a.key, "ES256");

  const expectedProductId = purchase && purchase.productId ? String(purchase.productId) : "";
  const isConsumable = !!(purchase && (purchase.consumable === true || isConsumableProductId(expectedProductId)));
  if (isConsumable) {
    const res = await fetchAppStoreJson(fetchFn, "/inApps/v1/transactions/" + encodeURIComponent(txId), jwt);
    if (!res.ok) return { configured: true, valid: false, reason: res.reason };
    const payload = decodeJwsPayload(res.data && res.data.signedTransactionInfo);
    if (!payload) return { configured: true, valid: false, reason: "bad-transaction-info", source: "app-store" };
    if (!payload.bundleId || payload.bundleId !== a.bundleId) {
      return { configured: true, valid: false, reason: "bundle-mismatch", source: "app-store" };
    }
    if (!payload.productId || (expectedProductId ? payload.productId !== expectedProductId : !isConsumableProductId(payload.productId))) {
      return { configured: true, valid: false, reason: "product-mismatch", source: "app-store" };
    }
    if (payload.revocationDate) {
      return { configured: true, valid: false, reason: "transaction-revoked", source: "app-store" };
    }
    if (payload.transactionId && String(payload.transactionId) !== String(txId)) {
      return { configured: true, valid: false, reason: "transaction-mismatch", source: "app-store" };
    }
    return {
      configured: true, valid: true, expiresAt: null,
      productId: payload.productId,
      transactionId: payload.transactionId ? String(payload.transactionId) : String(txId),
      source: "app-store",
    };
  }

  const res = await fetchAppStoreJson(fetchFn, "/inApps/v1/subscriptions/" + encodeURIComponent(txId), jwt);
  if (!res.ok) return { configured: true, valid: false, reason: res.reason };
  const sd = res.data;
  if (!sd) return { configured: true, valid: false, reason: "apple-not-found" };
  // data[].lastTransactions[].{status, signedTransactionInfo(JWS)}. status 1 = active, 2 = expired,
  // 3 = billing retry, 4 = grace, 5 = revoked. Active or grace => valid.
  const groups = sd.data || [];
  for (const g of groups) {
    for (const t of (g.lastTransactions || [])) {
      const active = t.status === 1 || t.status === 4;
      const payload = decodeJwsPayload(t.signedTransactionInfo);
      const expiresAt = payload && payload.expiresDate ? +payload.expiresDate : null;
      if (active) return { configured: true, valid: true, expiresAt: expiresAt, source: "app-store", status: t.status };
    }
  }
  return { configured: true, valid: false, reason: "no-active-subscription", source: "app-store" };
}

// Days of Pro to grant from a store expiry (ms epoch). Grants up to the store's expiry (>= 1 day).
export function daysFromExpiry(expiresAtMs, now) {
  now = now || Date.now();
  const d = Math.ceil((Number(expiresAtMs) - now) / (24 * 3600 * 1000));
  return Math.max(1, isFinite(d) ? d : 1);
}

// ---- Server-to-server notification verification (Apple ASSN v2 JWS + Google Play RTDN) ----------
export function b64urlDecodeToBytes(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

function b64ToBytes(s) {
  const bin = atob(String(s || "").replace(/\s+/g, ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

function timingSafeStrEq(a, b) {
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readDerNode(bytes, offset) {
  if (offset >= bytes.length) throw new Error("asn1-eof");
  if (offset + 1 >= bytes.length) throw new Error("asn1-truncated");
  const tag = bytes[offset];
  let lenByte = bytes[offset + 1];
  let headerLen = 2;
  let len = 0;
  if ((lenByte & 0x80) === 0) {
    len = lenByte;
  } else {
    const numOctets = lenByte & 0x7f;
    if (numOctets === 0 || numOctets > 4 || offset + 2 + numOctets > bytes.length) throw new Error("asn1-bad-len");
    for (let i = 0; i < numOctets; i++) len = len * 256 + bytes[offset + 2 + i];
    headerLen = 2 + numOctets;
  }
  const start = offset + headerLen;
  const end = start + len;
  if (end > bytes.length) throw new Error("asn1-truncated");
  return { tag, offset, start, end, totalEnd: end };
}

// Extract SubjectPublicKeyInfo (DER) from an X.509 DER certificate (pure JS; Workers + Node compatible).
export function extractSpkiFromX509Der(derBytes) {
  const u = derBytes instanceof Uint8Array ? derBytes : new Uint8Array(derBytes);
  const cert = readDerNode(u, 0);
  if (cert.tag !== 0x30) throw new Error("x509-not-seq");
  const tbs = readDerNode(u, cert.start);
  if (tbs.tag !== 0x30) throw new Error("x509-tbs-not-seq");
  let pos = tbs.start;
  let n = readDerNode(u, pos);
  if (n.tag === 0xa0) { pos = n.totalEnd; n = readDerNode(u, pos); } // optional [0] version
  // serialNumber, signature, issuer, validity, subject -> skip 5 nodes
  for (let i = 0; i < 5; i++) {
    pos = n.totalEnd;
    n = readDerNode(u, pos);
  }
  // 6th node is subjectPublicKeyInfo (SEQUENCE)
  if (n.tag !== 0x30) throw new Error("x509-spki-not-seq");
  return u.slice(n.offset, n.totalEnd);
}

// Apple Root CA - G3 (DER SHA-256 fingerprint). The x5c chain on every Apple
// JWS must anchor to this exact root certificate unless a test injects a
// trustedRootCertSha256List (unit tests only; never passed by the billing route).
export const APPLE_ROOT_CA_G3_SHA256 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";

function derOidToString(content) {
  if (!content || content.length === 0) throw new Error("asn1-bad-oid");
  const parts = [Math.floor(content[0] / 40), content[0] % 40];
  let val = 0;
  for (let i = 1; i < content.length; i++) {
    val = (val << 7) | (content[i] & 0x7f);
    if ((content[i] & 0x80) === 0) { parts.push(val); val = 0; }
  }
  return parts.join(".");
}

function parseDerTime(tag, content) {
  const s = new TextDecoder().decode(content);
  let year, restOff;
  if (tag === 0x17) { // UTCTime YYMMDDHHMM[SS]
    const yy = parseInt(s.slice(0, 2), 10);
    year = yy < 50 ? 2000 + yy : 1900 + yy;
    restOff = 2;
  } else if (tag === 0x18) { // GeneralizedTime YYYYMMDDHHMM[SS]
    year = parseInt(s.slice(0, 4), 10);
    restOff = 4;
  } else {
    throw new Error("x509-bad-time-tag");
  }
  const mo = parseInt(s.slice(restOff, restOff + 2), 10);
  const dy = parseInt(s.slice(restOff + 2, restOff + 4), 10);
  const hh = parseInt(s.slice(restOff + 4, restOff + 6), 10);
  const mm = parseInt(s.slice(restOff + 6, restOff + 8), 10);
  let idx = restOff + 8;
  let ss = 0;
  if (s[idx] >= "0" && s[idx] <= "9" && s[idx + 1] >= "0" && s[idx + 1] <= "9") { ss = parseInt(s.slice(idx, idx + 2), 10); idx += 2; }
  let ms = 0;
  if (s[idx] === "." || s[idx] === ",") {
    let frac = "";
    idx++;
    while (s[idx] >= "0" && s[idx] <= "9") { frac += s[idx]; idx++; }
    ms = parseInt((frac + "000").slice(0, 3), 10) || 0;
  }
  if (!(mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31 && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59)) throw new Error("x509-bad-time-range");
  let t = Date.UTC(year, mo - 1, dy, hh, mm, ss, ms);
  const dt0 = new Date(t);
  if (dt0.getUTCFullYear() !== year || dt0.getUTCMonth() !== mo - 1 || dt0.getUTCDate() !== dy) throw new Error("x509-bad-time-date");
  if (s[idx] === "Z") {
    idx++;
  } else if (s[idx] === "+" || s[idx] === "-") {
    const sign = s[idx] === "+" ? 1 : -1;
    const oh = parseInt(s.slice(idx + 1, idx + 3), 10) || 0;
    const om = parseInt(s.slice(idx + 3, idx + 5), 10) || 0;
    t -= sign * ((oh * 60 + om) * 60000);
  } else {
    throw new Error("x509-bad-time-tz");
  }
  return t;
}

function ecdsaDerToRaw(sigContent, curveBytes) {
  const seq = readDerNode(sigContent, 0);
  if (seq.tag !== 0x30) throw new Error("ecdsa-sig-not-seq");
  const rn = readDerNode(sigContent, seq.start);
  const sn = readDerNode(sigContent, rn.totalEnd);
  if (rn.tag !== 0x02 || sn.tag !== 0x02) throw new Error("ecdsa-sig-not-ints");
  if (sn.totalEnd !== seq.end || seq.totalEnd !== sigContent.length) throw new Error("ecdsa-sig-trailing-bytes");
  const out = new Uint8Array(curveBytes * 2);
  const coords = [sigContent.slice(rn.start, rn.end), sigContent.slice(sn.start, sn.end)];
  for (let c = 0; c < 2; c++) {
    let v = coords[c];
    let off = 0;
    while (off < v.length - 1 && v[off] === 0) off++;
    v = v.slice(off);
    if (v.length > curveBytes) throw new Error("ecdsa-sig-coord-too-long");
    out.set(v, c * curveBytes + (curveBytes - v.length));
  }
  return out;
}

// Minimal strict X.509 DER parse: tbsCertificate raw bytes, validity window,
// subjectPublicKeyInfo DER, signatureAlgorithm OID, signature BIT STRING bytes.
function parseX509Cert(derBytes) {
  const u = derBytes instanceof Uint8Array ? derBytes : new Uint8Array(derBytes);
  const cert = readDerNode(u, 0);
  if (cert.tag !== 0x30) throw new Error("x509-not-seq");
  if (cert.totalEnd !== u.length) throw new Error("x509-trailing-bytes");
  const tbs = readDerNode(u, cert.start);
  if (tbs.tag !== 0x30) throw new Error("x509-tbs-not-seq");
  const tbsRaw = u.slice(tbs.offset, tbs.totalEnd);
  const sigAlgNode = readDerNode(u, tbs.totalEnd);
  if (sigAlgNode.tag !== 0x30) throw new Error("x509-sigalg-not-seq");
  const sigOidNode = readDerNode(u, sigAlgNode.start);
  const sigAlgOid = derOidToString(u.slice(sigOidNode.start, sigOidNode.end));
  const sigNode = readDerNode(u, sigAlgNode.totalEnd);
  if (sigNode.tag !== 0x03) throw new Error("x509-sig-not-bitstring");
  const sigContent = u.slice(sigNode.start, sigNode.end);
  if (sigContent.length === 0 || sigContent[0] !== 0) throw new Error("x509-sig-bad-unused-bits");
  const sigBytes = sigContent.slice(1);
  let pos = tbs.start;
  let n = readDerNode(u, pos);
  if (n.tag === 0xa0) { pos = n.totalEnd; n = readDerNode(u, pos); } // [0] version
  // After serialNumber: signature, issuer, validity, subject, subjectPublicKeyInfo
  let cur = n;
  const skip1 = readDerNode(u, cur.totalEnd); // signature
  const skip2 = readDerNode(u, skip1.totalEnd); // issuer
  const validity = readDerNode(u, skip2.totalEnd);
  if (validity.tag !== 0x30) throw new Error("x509-validity-not-seq");
  const nbNode = readDerNode(u, validity.start);
  const naNode = readDerNode(u, nbNode.totalEnd);
  const notBeforeMs = parseDerTime(nbNode.tag, u.slice(nbNode.start, nbNode.end));
  const notAfterMs = parseDerTime(naNode.tag, u.slice(naNode.start, naNode.end));
  const subject = readDerNode(u, validity.totalEnd);
  const spki = readDerNode(u, subject.totalEnd);
  if (spki.tag !== 0x30) throw new Error("x509-spki-not-seq");
  const spkiRaw = u.slice(spki.offset, spki.totalEnd);
  let isCa = false;
  {
    let epos = spki.totalEnd;
    while (epos < tbs.end) {
      const enode = readDerNode(u, epos);
      if (enode.tag === 0xa3) {
        const extSeq = readDerNode(u, enode.start);
        if (extSeq.tag === 0x30) {
          let xpos = extSeq.start;
          while (xpos < extSeq.end) {
            const ext = readDerNode(u, xpos);
            if (ext.tag !== 0x30) break;
            const eoid = readDerNode(u, ext.start);
            const oidStr = derOidToString(u.slice(eoid.start, eoid.end));
            let vpos = eoid.totalEnd;
            let vnode = vpos < ext.end ? readDerNode(u, vpos) : null;
            if (vnode && vnode.tag === 0x01) { vpos = vnode.totalEnd; vnode = vpos < ext.end ? readDerNode(u, vpos) : null; }
            if (oidStr === "2.5.29.19" && vnode && vnode.tag === 0x04) {
              const bcBytes = u.slice(vnode.start, vnode.end);
              const bcSeq = readDerNode(bcBytes, 0);
              if (bcSeq.tag === 0x30 && bcSeq.start < bcSeq.end) {
                const first = readDerNode(bcBytes, bcSeq.start);
                if (first.tag === 0x01 && first.end > first.start && bcBytes[first.start] !== 0) isCa = true;
              }
            }
            xpos = ext.totalEnd;
            if (isCa) break;
          }
        }
        break;
      }
      epos = enode.totalEnd;
    }
  }
  return { der: u, tbsRaw, spkiRaw, notBeforeMs, notAfterMs, sigAlgOid, sigBytes: sigBytes, isCa: isCa };
}

const X509_SIG_ALGS = {
  "1.2.840.10045.4.3.2": { kind: "ECDSA", hash: "SHA-256" },
  "1.2.840.10045.4.3.3": { kind: "ECDSA", hash: "SHA-384" },
  "1.2.840.10045.4.3.4": { kind: "ECDSA", hash: "SHA-512" },
  "1.2.840.113549.1.1.11": { kind: "RSA", hash: "SHA-256" },
  "1.2.840.113549.1.1.12": { kind: "RSA", hash: "SHA-384" },
  "1.2.840.113549.1.1.13": { kind: "RSA", hash: "SHA-512" }
};
const EC_CURVES = {
  "1.2.840.10045.3.1.7": { namedCurve: "P-256", curveBytes: 32 },
  "1.3.132.0.34": { namedCurve: "P-384", curveBytes: 48 },
  "1.3.132.0.35": { namedCurve: "P-521", curveBytes: 66 }
};

async function importChainParentKey(spkiRaw, subtle, rsaHash) {
  const u = spkiRaw instanceof Uint8Array ? spkiRaw : new Uint8Array(spkiRaw);
  const seq = readDerNode(u, 0);
  const algSeq = readDerNode(u, seq.start);
  const oidNode = readDerNode(u, algSeq.start);
  const algOid = derOidToString(u.slice(oidNode.start, oidNode.end));
  let paramOid = "";
  if (oidNode.totalEnd < algSeq.end) {
    const paramNode = readDerNode(u, oidNode.totalEnd);
    if (paramNode.tag === 0x06) paramOid = derOidToString(u.slice(paramNode.start, paramNode.end));
  }
  const buf = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
  if (algOid === "1.2.840.10045.2.1") {
    let c = EC_CURVES[paramOid] || null;
    if (!c) {
      // Explicit EC parameters (no named-curve OID): infer the curve from the
      // uncompressed public-key point length 0x04 || X || Y in the BIT STRING.
      const bitNode = readDerNode(u, algSeq.totalEnd);
      const pointLen = (bitNode.end - bitNode.start) - 2;
      const byLen = { 32: EC_CURVES["1.2.840.10045.3.1.7"], 48: EC_CURVES["1.3.132.0.34"], 66: EC_CURVES["1.3.132.0.35"] };
      c = byLen[Math.floor(pointLen / 2)] || null;
    }
    if (c) {
      const key = await subtle.importKey("spki", buf, { name: "ECDSA", namedCurve: c.namedCurve }, false, ["verify"]);
      return { key, kind: "ECDSA", curveBytes: c.curveBytes };
    }
  }
  if (algOid === "1.2.840.113549.1.1.1") {
    const key = await subtle.importKey("spki", buf, { name: "RSASSA-PKCS1-v1_5", hash: rsaHash || "SHA-256" }, false, ["verify"]);
    return { key, kind: "RSA", curveBytes: 0 };
  }
  throw new Error("x509-unsupported-spki-alg");
}

function bytesToHex(bytes) {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
  return hex;
}

// Verify an x5c chain (leaf -> ... -> root): every cert in validity window,
// last cert pinned by DER SHA-256 to Apple Root CA - G3 (or a test-injected
// trusted root), and each cert signature verified with its parent's key.
async function verifyX5cChain(derList, opts, subtle) {
  if (derList.length > 6) return { ok: false, status: 401, reason: "x5c-chain-too-long" };
  let parsed;
  try {
    parsed = derList.map((d) => parseX509Cert(d));
  } catch (e) {
    return { ok: false, status: 401, reason: "invalid-x5c-cert" };
  }
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i].isCa !== true) return { ok: false, status: 401, reason: "invalid-x5c-ca-constraint" };
  }
  const nowMs = typeof opts.nowMs === "number" ? opts.nowMs : Date.now();
  for (let i = 0; i < parsed.length; i++) {
    if (!(parsed[i].notBeforeMs <= nowMs && nowMs <= parsed[i].notAfterMs)) {
      return { ok: false, status: 401, reason: "x5c-cert-expired" };
    }
  }
  let rootHex;
  try {
    const digest = await subtle.digest("SHA-256", parsed[parsed.length - 1].der);
    rootHex = bytesToHex(new Uint8Array(digest));
  } catch (e) {
    return { ok: false, status: 401, reason: "invalid-x5c-cert" };
  }
  const trusted = [APPLE_ROOT_CA_G3_SHA256]
    .concat(Array.isArray(opts.trustedRootCertSha256List) ? opts.trustedRootCertSha256List : [])
    .map((v) => String(v || "").trim().toLowerCase());
  if (trusted.indexOf(rootHex) === -1) {
    return { ok: false, status: 401, reason: "untrusted-x5c-root" };
  }
  for (let i = 0; i < parsed.length - 1; i++) {
    const cert = parsed[i];
    const parent = parsed[i + 1];
    const sigAlg = X509_SIG_ALGS[cert.sigAlgOid];
    if (!sigAlg) return { ok: false, status: 401, reason: "invalid-x5c-chain-signature" };
    let okSig = false;
    try {
      const parentKey = await importChainParentKey(parent.spkiRaw, subtle, sigAlg.hash);
      if (sigAlg.kind === "ECDSA") {
        if (parentKey.kind !== "ECDSA") return { ok: false, status: 401, reason: "invalid-x5c-chain-signature" };
        const rawSig = ecdsaDerToRaw(cert.sigBytes, parentKey.curveBytes);
        okSig = await subtle.verify({ name: "ECDSA", hash: sigAlg.hash }, parentKey.key, rawSig, cert.tbsRaw);
      } else {
        if (parentKey.kind !== "RSA") return { ok: false, status: 401, reason: "invalid-x5c-chain-signature" };
        okSig = await subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, parentKey.key, cert.sigBytes, cert.tbsRaw);
      }
    } catch (e) {
      return { ok: false, status: 401, reason: "invalid-x5c-chain-signature" };
    }
    if (!okSig) return { ok: false, status: 401, reason: "invalid-x5c-chain-signature" };
  }
  return { ok: true };
}

export function decodeJwsParts(jws) {
  const parts = String(jws || "").split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { ok: false, reason: "malformed-jws" };
  }
  try {
    const header = JSON.parse(b64urlDecodeToStr(parts[0]));
    const payload = JSON.parse(b64urlDecodeToStr(parts[1]));
    if (!header || typeof header !== "object" || !payload || typeof payload !== "object") {
      return { ok: false, reason: "malformed-jws" };
    }
    return {
      ok: true,
      header,
      payload,
      signingInput: parts[0] + "." + parts[1],
      signature: b64urlDecodeToBytes(parts[2])
    };
  } catch (e) {
    return { ok: false, reason: "malformed-jws" };
  }
}

// Verify an ES256 JWS (RFC 7515 raw 64-byte IEEE P1363 signature) using either an injected CryptoKey
// or the leaf certificate's SPKI extracted from header.x5c[0]. Enforces alg=ES256 and x5c chain presence.
export async function verifyJwsEs256(jws, opts) {
  opts = opts || {};
  const parsed = decodeJwsParts(jws);
  if (!parsed.ok) return { ok: false, status: 400, reason: parsed.reason };
  if (parsed.header.alg !== "ES256") return { ok: false, status: 401, reason: "unsupported-jws-alg" };
  if (parsed.signature.length !== 64) return { ok: false, status: 401, reason: "bad-signature-length" };

  const subtle = opts.subtle || (typeof crypto !== "undefined" && crypto.subtle);
  if (!subtle) return { ok: false, status: 500, reason: "no-webcrypto" };

  let pubKey = opts.publicKey || null;
  if (!pubKey) {
    const x5c = parsed.header.x5c;
    if (!Array.isArray(x5c) || x5c.length === 0) return { ok: false, status: 401, reason: "missing-x5c" };
    if (x5c.length < 2 && !opts.allowSelfSignedForTest) return { ok: false, status: 401, reason: "incomplete-x5c-chain" };
    if (!opts.allowSelfSignedForTest) {
      let derList;
      try { derList = x5c.map((c) => b64ToBytes(c)); } catch (e) {
        return { ok: false, status: 401, reason: "invalid-x5c-cert" };
      }
      const chain = await verifyX5cChain(derList, opts, subtle);
      if (!chain.ok) return chain;
    }
    try {
      const spki = extractSpkiFromX509Der(b64ToBytes(x5c[0]));
      pubKey = await subtle.importKey("spki", spki.buffer.slice(spki.byteOffset, spki.byteOffset + spki.byteLength),
        { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    } catch (e) {
      return { ok: false, status: 401, reason: "invalid-x5c-cert" };
    }
  }

  let validSig = false;
  try {
    validSig = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pubKey,
      parsed.signature,
      new TextEncoder().encode(parsed.signingInput)
    );
  } catch (e) {
    return { ok: false, status: 401, reason: "signature-verify-error" };
  }
  if (!validSig) return { ok: false, status: 401, reason: "invalid-jws-signature" };

  return { ok: true, status: 200, header: parsed.header, payload: parsed.payload };
}

// Apple App Store Server Notifications v2 verifier (pure + injectable crypto/io for unit tests).
// Grants on SUBSCRIBED/DID_RENEW/OFFER_REDEEMED/DID_CHANGE_RENEWAL_STATUS(autoRenew); revokes on EXPIRED/REVOKE/REFUND/GRACE_PERIOD_EXPIRED.
export async function verifyAppleNotificationV2(env, body, io) {
  io = io || {};
  const signedPayload = body && typeof body.signedPayload === "string" ? body.signedPayload.trim() : "";
  if (!signedPayload) return { ok: false, status: 400, reason: "missing-signed-payload" };

  const a = appleCfg(env);
  const expectedBundleId = a.bundleId || (env && env.APPLE_BUNDLE_ID) || "in.stewardmd.app";
  const outer = await verifyJwsEs256(signedPayload, {
    publicKey: io.publicKey || null,
    allowSelfSignedForTest: Boolean(io.allowSelfSignedForTest),
    trustedRootCertSha256List: io.trustedRootCertSha256List,
    nowMs: io.nowMs
  });
  if (!outer.ok) return outer;

  const np = outer.payload || {};
  const notificationType = String(np.notificationType || "");
  const subtype = String(np.subtype || "");
  const notificationUUID = String(np.notificationUUID || "");
  const data = np.data && typeof np.data === "object" ? np.data : {};

  if (!notificationType || !notificationUUID) {
    return { ok: false, status: 400, reason: "missing-notification-fields" };
  }
  if (data.bundleId && String(data.bundleId) !== expectedBundleId) {
    return { ok: false, status: 403, reason: "bundle-mismatch" };
  }

  let tx = null;
  if (typeof data.signedTransactionInfo === "string" && data.signedTransactionInfo) {
    const inner = await verifyJwsEs256(data.signedTransactionInfo, {
      publicKey: io.publicKey || null,
      allowSelfSignedForTest: Boolean(io.allowSelfSignedForTest),
      trustedRootCertSha256List: io.trustedRootCertSha256List,
      nowMs: io.nowMs
    });
    if (!inner.ok) return { ok: false, status: inner.status, reason: "inner-tx-" + inner.reason };
    tx = inner.payload || {};
    if (!tx.bundleId || String(tx.bundleId) !== expectedBundleId) {
      return { ok: false, status: 403, reason: "bundle-mismatch" };
    }
    if (tx.environment && data.environment && String(tx.environment) !== String(data.environment)) {
      return { ok: false, status: 403, reason: "environment-mismatch" };
    }
  } else if (data.bundleId !== expectedBundleId) {
    return { ok: false, status: 400, reason: "missing-signed-transaction-info" };
  }

  const GRANT_TYPES = new Set(["SUBSCRIBED", "DID_RENEW", "OFFER_REDEEMED"]);
  const REVOKE_TYPES = new Set(["EXPIRED", "REVOKE", "REFUND", "GRACE_PERIOD_EXPIRED"]);
  let action = "ignore";
  if (GRANT_TYPES.has(notificationType)) action = "grant";
  else if (REVOKE_TYPES.has(notificationType)) action = "revoke";
  else if (notificationType === "DID_CHANGE_RENEWAL_PREF" || notificationType === "DID_CHANGE_RENEWAL_STATUS") action = "ignore";

  const expiresAt = tx && tx.expiresDate ? Number(tx.expiresDate) : null;
  const originalTransactionId = tx && tx.originalTransactionId ? String(tx.originalTransactionId) : null;
  const transactionId = tx && tx.transactionId ? String(tx.transactionId) : null;
  const productId = tx && tx.productId ? String(tx.productId) : null;
  const appAccountToken = tx && tx.appAccountToken ? String(tx.appAccountToken) : null;

  return {
    ok: true,
    status: 200,
    action,
    notificationType,
    subtype,
    notificationUUID,
    originalTransactionId,
    transactionId,
    productId,
    expiresAt,
    appAccountToken,
    environment: (tx && tx.environment) || data.environment || null
  };
}

// Google Play RTDN (Pub/Sub push) verifier: validates the configured token (fail-closed 501 when
// PLAY_RTDN_TOKEN is unset), decodes base64 message.data, checks packageName, then ALWAYS
// re-verifies subscription state server-side via Play Developer API.
export async function verifyGooglePlayRtdn(env, body, request, io) {
  io = io || {};
  const fetchFn = io.fetch || (typeof fetch !== "undefined" ? fetch : null);
  const expectedToken = env && env.PLAY_RTDN_TOKEN ? String(env.PLAY_RTDN_TOKEN).trim() : "";
  if (!expectedToken) {
    return { ok: false, status: 501, reason: "rtdn-token-not-configured" };
  }
  let supplied = "";
  if (request) {
    const auth = String(request.headers.get("Authorization") || "").trim();
    if (auth.toLowerCase().startsWith("bearer ")) supplied = auth.slice(7).trim();
    if (!supplied) {
      try { supplied = new URL(request.url).searchParams.get("token") || ""; } catch (e) {}
    }
  }
  if (!timingSafeStrEq(supplied, expectedToken)) {
    return { ok: false, status: 401, reason: "invalid-rtdn-token" };
  }

  const msg = body && body.message && typeof body.message === "object" ? body.message : null;
  if (!msg || typeof msg.data !== "string" || !msg.data.trim()) {
    return { ok: false, status: 400, reason: "missing-pubsub-data" };
  }
  const messageId = String(msg.messageId || "");
  if (!messageId) return { ok: false, status: 400, reason: "missing-pubsub-message-id" };

  let decoded;
  try {
    const raw = b64urlDecodeToStr(msg.data);
    decoded = JSON.parse(raw);
  } catch (e) {
    return { ok: false, status: 400, reason: "malformed-pubsub-data" };
  }
  if (!decoded || typeof decoded !== "object") return { ok: false, status: 400, reason: "malformed-pubsub-data" };

  const expectedPkg = String((env && env.GOOGLE_PLAY_PACKAGE) || "in.stewardmd.app");
  if (!decoded.packageName || String(decoded.packageName) !== expectedPkg) {
    return { ok: false, status: 403, reason: "package-mismatch" };
  }

  if (decoded.testNotification) {
    return { ok: true, status: 200, action: "ignore", messageId, notificationType: "TEST" };
  }
  const subNotif = decoded.subscriptionNotification && typeof decoded.subscriptionNotification === "object"
    ? decoded.subscriptionNotification : null;
  if (!subNotif || !subNotif.purchaseToken) {
    return { ok: true, status: 200, action: "ignore", messageId, reason: "non-subscription-notification" };
  }

  const notifType = Number(subNotif.notificationType || 0);
  const purchaseToken = String(subNotif.purchaseToken);
  const verified = await verifyGooglePlay(env, { purchaseToken }, fetchFn);
  if (!verified || verified.configured === false) {
    return { ok: false, status: 501, reason: "play-not-configured" };
  }
  if (verified.reason && !verified.state) {
    return { ok: false, status: 502, reason: verified.reason };
  }

  // Play RTDN notificationType: 1=RECOVERED, 2=RENEWED, 3=CANCELED, 4=PURCHASED, 7=RESTARTED, 12=REVOKED, 13=EXPIRED
  const GRANT_TYPES = new Set([1, 2, 4, 7]);
  const REVOKE_TYPES = new Set([12, 13]);
  let action = "ignore";
  if (GRANT_TYPES.has(notifType) && verified.valid) action = "grant";
  else if (REVOKE_TYPES.has(notifType) || verified.state === "SUBSCRIPTION_STATE_EXPIRED" || verified.state === "SUBSCRIPTION_STATE_REVOKED") action = "revoke";
  else if (notifType === 3 && !verified.valid) action = "revoke";

  return {
    ok: true,
    status: 200,
    action,
    messageId,
    notificationType: notifType,
    purchaseToken,
    subscriptionId: subNotif.subscriptionId || verified.productId || null,
    state: verified.state || "",
    expiresAt: verified.expiresAt || null,
    obfuscatedExternalAccountId: verified.obfuscatedExternalAccountId || null
  };
}
