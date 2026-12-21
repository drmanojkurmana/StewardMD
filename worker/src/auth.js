// Firebase ID-token verification for the Cloudflare Worker, via `jose`.
// Verifies RS256 against Google's public x509 certs, checks issuer/audience/expiry,
// and returns the decoded user incl. the `pro` claim. Gates the paid offline-DB download.
// Dependency: jose (npm i jose) — wrangler bundles it automatically.

import { importX509, jwtVerify } from "jose";

const CERT_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let _keys = null;
let _exp = 0;

async function getKeys() {
  const now = Date.now();
  if (_keys && now < _exp) return _keys;
  const res = await fetch(CERT_URL);
  const cc = res.headers.get("Cache-Control") || "";
  const m = /max-age=(\d+)/.exec(cc);
  _exp = now + (m ? parseInt(m[1], 10) * 1000 : 3600 * 1000);
  const certs = await res.json();
  const out = {};
  for (const kid of Object.keys(certs)) out[kid] = await importX509(certs[kid], "RS256");
  _keys = out;
  return _keys;
}

/** Verify a Firebase ID token from Authorization: Bearer. Returns {uid,email,pro} or throws (.status 401/403/500). */
export async function verifyFirebaseToken(request, env) {
  const authz = request.headers.get("Authorization") || "";
  const token = authz.startsWith("Bearer ") ? authz.slice(7).trim() : "";
  if (!token) { const e = new Error("no_token"); e.status = 401; throw e; }
  const projectId = env.FIREBASE_PROJECT_ID;
  if (!projectId) { const e = new Error("misconfigured"); e.status = 500; throw e; }
  let kid;
  try { kid = JSON.parse(atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).kid; }
  catch (_) { const e = new Error("malformed"); e.status = 401; throw e; }
  const keys = await getKeys();
  const key = keys[kid];
  if (!key) { const e = new Error("unknown_kid"); e.status = 401; throw e; }
  let payload;
  try {
    ({ payload } = await jwtVerify(token, key, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    }));
  } catch (_) { const e = new Error("invalid_token"); e.status = 401; throw e; }
  // Anonymous Auth tokens verify like real ones but prove no identity: never a signed-in user
  // (mirrors functions/_fbauth.js isAnonymousClaims). requireAppAuth may still pass on a valid
  // App Check token alone, which is the app-possession gate for this read-only drug DB.
  if (payload.firebase && payload.firebase.sign_in_provider === "anonymous") {
    const e = new Error("anonymous_not_allowed"); e.status = 401; throw e;
  }
  return { uid: payload.user_id || payload.sub, email: payload.email || null, pro: payload.pro === true };
}

/** Require a paid ("pro") user. Returns the user or throws with `.status`. */
export async function requirePro(request, env) {
  const user = await verifyFirebaseToken(request, env);
  if (!user.pro) { const e = new Error("upgrade_required"); e.status = 403; throw e; }
  return user;
}

const APPCHECK_JWKS_URL = "https://firebaseappcheck.googleapis.com/v1/jwks";
const APPCHECK_PROJECT_NUMBER_DEFAULT = "911280405587";
let _acKeys = null;
let _acExp = 0;

function b64urlToBytes(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

async function getAppCheckKeys(force) {
  const now = Date.now();
  if (!force && _acKeys && now < _acExp) return _acKeys;
  const r = await fetch(APPCHECK_JWKS_URL);
  if (!r.ok) return {};
  const data = await r.json();
  const map = {};
  for (const k of (data.keys || [])) if (k && k.kid) map[k.kid] = k;
  _acKeys = map;
  _acExp = now + 6 * 3600 * 1000;
  return map;
}

/** Verify X-Firebase-AppCheck JWT (RS256 against Google's App Check JWKS). Returns payload or null. */
export async function verifyAppCheck(request, env) {
  try {
    const token = request && request.headers && request.headers.get("X-Firebase-AppCheck");
    if (!token) return null;
    const parts = String(token).split(".");
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
    if (!header || header.alg !== "RS256" || !header.kid || !payload || typeof payload !== "object") return null;
    const num = String((env && (env.FIREBASE_PROJECT_NUMBER || env.APPCHECK_PROJECT_NUMBER)) || APPCHECK_PROJECT_NUMBER_DEFAULT).trim();
    const now = Math.floor(Date.now() / 1000);
    if (payload.iss !== "https://firebaseappcheck.googleapis.com/" + num) return null;
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!aud.some((a) => a === "projects/" + num)) return null;
    if (!(typeof payload.exp === "number" && payload.exp > now)) return null;
    let jwk = (await getAppCheckKeys(false))[header.kid];
    if (!jwk) jwk = (await getAppCheckKeys(true))[header.kid];
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    return ok ? payload : null;
  } catch (_) {
    return null;
  }
}

/** Require a valid Firebase ID token OR a valid Firebase App Check token. */
export async function requireAppAuth(request, env) {
  const authz = request.headers.get("Authorization") || "";
  if (authz.startsWith("Bearer ")) {
    try {
      const user = await verifyFirebaseToken(request, env);
      return { kind: "firebase", uid: user.uid };
    } catch (_) { /* fall through to App Check */ }
  }
  const ac = await verifyAppCheck(request, env);
  if (ac) return { kind: "appcheck" };
  const e = new Error("unauthorized");
  e.status = 401;
  throw e;
}
