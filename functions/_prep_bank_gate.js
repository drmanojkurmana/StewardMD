/* StewardMD — PrepNucleus bank authentication, app proof & rate limiting gate.
 *
 * Implements the security architecture for the question bank:
 * 1. Strict Origin/Referer allowlist and CORS for StewardMD web & native schemes.
 * 2. Per-session app proof: authenticated HMAC session keys (10 min TTL) bound to uid,
 *    device id, and app version, with timestamp replay window (60s) and KV nonce cache.
 * 3. Platform attestation hook for Apple App Attest & Play Integrity.
 * 4. Short-lived signed image URLs (HMAC, 5 min) for <img> tags.
 * 5. User rate limits with separate counters for questions, overlay files and pictures; opening too many modules in
 *    one minute is refused until that minute ends (no account lock).
 * 6. Rollout safety: PREP_BANK_ENFORCE env flag (default OFF = shadow logging; ON = gating).
 */

import { identify, sha256hex, usageKv } from "./_usage.js";

export const ALLOWED_ORIGINS = new Set([
  "https://stewardmd.in",
  "https://www.stewardmd.in",
  "https://localhost",
  "capacitor://localhost",
  "http://localhost",
  "ionic://localhost",
]);

export function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== "string") return false;
  origin = origin.trim();
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https?:\/\/localhost(:\d+)?$/.test(origin) || /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) return true;
  return false;
}

export function corsHeaders(request) {
  const o = request && request.headers ? request.headers.get("Origin") || "" : "";
  if (!isAllowedOrigin(o)) return {};
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, X-SMD-Session, X-SMD-Timestamp, X-SMD-Nonce, X-SMD-Signature, X-SMD-Device, X-SMD-App, X-App-Token, X-Firebase-AppCheck",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin, Authorization",
  };
}

export function withCors(request, resp) {
  const ch = corsHeaders(request);
  if (!Object.keys(ch).length) return resp;
  const h = new Headers(resp.headers);
  for (const k in ch) h.set(k, ch[k]);
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
}

export const STUDY_RE = /^v\d{1,3}\/(?:(?:lessons|cards)\/(?:index|[a-z0-9-]{2,80})\.json|lessons\/media\/[a-z0-9-]{2,80}\.(?:svg|webp)|kb\/media\/[a-z0-9-]{2,80}\.webp)$/;
/* A lesson itself and its pictures (not the lesson list): signed-in only once PREP_LESSONS_GATED=1 (owner 2026-11-12).
 * Behind a flag because app builds already on phones fetch these without app proof; the current client always signs
 * them (prep-bank-client.js classifies them gated), so it works in both modes. */
export const LESSON_GATED_RE = /^v\d{1,3}\/lessons\/(?:(?!index\.json$)[a-z0-9-]{2,80}\.json|media\/[a-z0-9-]{2,80}\.(?:svg|webp))$/;
export const CREDITS_RE = /^image-credits\.json$/;

export function classifyBankPath(p) {
  if (!p || typeof p !== "string") return null;
  if (p === "health" || p === "status") return "public";
  if (CREDITS_RE.test(p)) return "public";
  if (STUDY_RE.test(p)) return "public";
  return "gated";
}

export function isGatedBankPath(p) {
  return classifyBankPath(p) === "gated";
}

/* Pictures and clips. A matching path uses the short-lived signed URL and is streamed, not watermarked. */
export function isImagePath(p) {
  return /\.(?:webp|svg|png|jpe?g|mp4|glb)$/i.test(String(p || ""));
}

/* HMAC-SHA256 via WebCrypto (standard in Cloudflare Workers and Node.js >= 18) */
export async function hmacSha256Hex(keyHexOrStr, message) {
  const enc = new TextEncoder();
  const keyBytes = typeof keyHexOrStr === "string" && /^[0-9a-f]{64}$/i.test(keyHexOrStr)
    ? new Uint8Array(keyHexOrStr.match(/../g).map((b) => parseInt(b, 16)))
    : enc.encode(String(keyHexOrStr));
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(String(message)));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* Attestation hook: Apple App Attest / Play Integrity */
export async function verifyPlatformAttestation(attestation, user, env) {
  if (!attestation) {
    // Web clients and environments without native hardware attestation
    return { ok: true, attestationType: "none" };
  }
  // TODO: Verify Apple App Attest statement with Apple / Play Integrity verdict with Google Play Integrity API
  return { ok: true, attestationType: attestation.type || "passed" };
}

// In-memory session and nonce cache (for isolates, unit tests, or when KV is not bound)
const _localSessions = new Map();
const _localNonces = new Map();
export function resetBankGateMemory() {
  _localSessions.clear();
  _localNonces.clear();
}

/* SEALED SESSIONS (owner 2026-12-16, pictures missing half of the time). A session used to live in the memory of the
 * server that made it plus KV, and KV can take up to a minute to show a new key to another data centre, so the first
 * pictures after a new session could be refused. The session id now carries its own data, encrypted and authenticated
 * (AES-GCM), and the signing key is derived from it, so every server accepts it at once without a KV read.
 * Uses the existing WATERMARK_SECRET with its own labels; without that secret the KV session below is used. */
const SEAL_PREFIX = "pt_";
function b64u(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(str) {
  return Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
async function sealKey(secret) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("smd-bank-session-seal:" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const sealedSessionKey = (secret, sessionId) => hmacSha256Hex("smd-bank-session-key:" + secret, sessionId);
async function sealSession(secret, data) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(secret), new TextEncoder().encode(JSON.stringify(data))));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv); all.set(ct, 12);
  return SEAL_PREFIX + b64u(all);
}
async function openSession(secret, sessionId) {
  try {
    const all = unb64u(sessionId.slice(SEAL_PREFIX.length));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await sealKey(secret), all.slice(12));
    const d = JSON.parse(new TextDecoder().decode(pt));
    return d && d.uid && d.exp ? { ...d, key: await sealedSessionKey(secret, sessionId) } : null;
  } catch (e) { return null; }
}

export async function mintBankSession(user, env, opts = {}) {
  const deviceId = opts.deviceId || "unknown";
  const appVersion = opts.appVersion || "1.0.0";
  const attestation = opts.attestation || null;

  await verifyPlatformAttestation(attestation, user, env);

  const secret = env && env.WATERMARK_SECRET;
  if (secret) {
    const expiresAt = Math.floor(Date.now() / 1000) + 600;
    const sessionId = await sealSession(secret, { uid: user.id, deviceId: String(deviceId).slice(0, 80), appVersion: String(appVersion).slice(0, 20), exp: expiresAt });
    return { ok: true, sessionId, sessionKey: await sealedSessionKey(secret, sessionId), expiresAt };
  }

  const sessionId = "ps_" + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2) + Date.now().toString(36));
  const keyBytes = new Uint8Array(32);
  crypto.getRandomValues(keyBytes);
  const sessionKey = Array.from(keyBytes, (b) => b.toString(16).padStart(2, "0")).join("");

  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + 600; // 10 minutes

  const sessionData = {
    key: sessionKey,
    uid: user.id,
    deviceId,
    appVersion,
    exp: expiresAt,
  };

  _localSessions.set(sessionId, sessionData);

  const store = usageKv(env);
  if (store && store.put) {
    try {
      await store.put("psess:" + sessionId, JSON.stringify(sessionData), { expirationTtl: 900 });
    } catch (e) {}
  }

  return { ok: true, sessionId, sessionKey, expiresAt };
}

export async function getBankSession(env, sessionId) {
  if (!sessionId) return null;
  const now = Math.floor(Date.now() / 1000);

  const hit = _localSessions.get(sessionId);
  if (hit && hit.exp > now) return hit;

  if (sessionId.startsWith(SEAL_PREFIX)) {
    const open = env && env.WATERMARK_SECRET ? await openSession(env.WATERMARK_SECRET, sessionId) : null;
    if (!open || open.exp <= now) return null;
    if (_localSessions.size > 5000) _localSessions.clear();
    _localSessions.set(sessionId, open);
    return open;
  }

  const store = usageKv(env);
  if (store && store.get) {
    try {
      const raw = await store.get("psess:" + sessionId);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.exp > now) {
          _localSessions.set(sessionId, parsed);
          return parsed;
        }
      }
    } catch (e) {}
  }
  return null;
}

export async function signImagePath(sessionKey, sessionId, p, ttlSec = 300) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(60, ttlSec);
  const sig = await hmacSha256Hex(sessionKey, p + ":" + exp);
  return `s=${encodeURIComponent(sessionId)}&exp=${exp}&sig=${sig}`;
}

export async function verifyImageQuery(env, p, searchParams) {
  if (!searchParams) return { ok: false, code: "missing-params" };
  const s = searchParams.get("s");
  const exp = Number(searchParams.get("exp"));
  const sig = searchParams.get("sig");
  if (!s || !exp || !sig) return { ok: false, code: "missing-params" };

  const now = Math.floor(Date.now() / 1000);
  if (isNaN(exp) || exp <= now || exp > now + 360) {
    return { ok: false, code: "expired-or-invalid-expiry" };
  }

  const session = await getBankSession(env, s);
  if (!session || session.exp < now) {
    return { ok: false, code: "invalid-session" };
  }

  const expectedSig = await hmacSha256Hex(session.key, p + ":" + exp);
  if (sig.toLowerCase() !== expectedSig.toLowerCase()) {
    return { ok: false, code: "invalid-signature" };
  }

  return { ok: true, session, uid: session.uid };
}

export async function verifyBankProof(request, env, p, user, waitUntil) {
  const sessionId = request.headers.get("X-SMD-Session");
  const timestamp = request.headers.get("X-SMD-Timestamp");
  const nonce = request.headers.get("X-SMD-Nonce");
  const sig = request.headers.get("X-SMD-Signature");

  if (!sessionId || !timestamp || !nonce || !sig) {
    return { ok: false, code: "missing-proof", message: "Missing app proof headers" };
  }

  const now = Math.floor(Date.now() / 1000);
  const ts = Number(timestamp);
  if (isNaN(ts) || Math.abs(now - ts) > 60) {
    return { ok: false, code: "stale-timestamp", message: "Timestamp outside 60-second window" };
  }

  // Nonce replay check (KV + local memory)
  const nonceKey = "pbn:" + sessionId + ":" + nonce;
  if (_localNonces.has(nonceKey)) {
    return { ok: false, code: "replayed-nonce", message: "Replayed nonce detected" };
  }
  _localNonces.set(nonceKey, now);

  const store = usageKv(env);
  if (store && store.get) {
    try {
      const seen = await store.get(nonceKey);
      if (seen) return { ok: false, code: "replayed-nonce", message: "Replayed nonce detected in store" };
      const put = () => store.put(nonceKey, "1", { expirationTtl: 120 });
      if (typeof waitUntil === "function") { try { waitUntil(put().catch(() => {})); } catch (e) {} }
      else await put();
    } catch (e) {}
  }

  const session = await getBankSession(env, sessionId);
  if (!session || session.exp < now) {
    return { ok: false, code: "invalid-session", message: "Session expired or invalid" };
  }

  if (session.uid !== user.id) {
    return { ok: false, code: "session-user-mismatch", message: "Session does not match authenticated user" };
  }

  // Verification: signature covers timestamp:path:nonce
  const toSign = `${ts}:${p}:${nonce}`;
  const expectedSig = await hmacSha256Hex(session.key, toSign);
  if (sig.toLowerCase() !== expectedSig.toLowerCase()) {
    return { ok: false, code: "invalid-signature", message: "Invalid request signature" };
  }

  return { ok: true, session };
}

/* All the KV reads a rate check needs go out together, not one after another (owner 2026-12-16, pictures taking about
 * 10 s). Fail-open, like hitLimit in _ratelimit.js. */
function rlSlotKey(bucket, hashedId, windowSec, now) {
  const win = Math.max(60, windowSec | 0);
  return { key: "rl:" + bucket + ":" + hashedId + ":" + Math.floor(now / 1000 / win), win };
}
function kvRead(store, key) {
  if (!store || !store.get) return Promise.resolve(null);
  try { return Promise.resolve(store.get(key)).catch(() => null); } catch (e) { return Promise.resolve(null); }
}
async function kvBump(store, slot, used, waitUntil, add) {
  if (!store || !store.put) return;
  const put = () => store.put(slot.key, String(used + (add || 1)), { expirationTtl: slot.win + 60 });
  try {
    if (typeof waitUntil === "function") { try { waitUntil(put().catch(() => {})); } catch (e) {} }
    else await put();
  } catch (e) {}
}

/* LIMITS (owner 2026-12-16: "i dont see images half of time"). One 120-a-minute counter used to cover pictures, question
 * files and overlay files together, and more than 30 question files in a minute locked the account for 24 h, pictures
 * included. Ordinary use reached both: one module is 1 file plus up to 26 overlay files, and one screen of the Image
 * Library is dozens of pictures. Each kind now has its own counters, and going over one only refuses that kind until
 * the window ends. Bulk copying is still held by the hour and day caps. Old 24 h locks (KV pbf:*) are no longer read. */
const LIMITS = {
  image: [["pih", 3600, 3000, "hour-limit"], ["pid", 86400, 10000, "daily-limit"]],
  overlay: [["poh", 3600, 6000, "hour-limit"], ["pod", 86400, 20000, "daily-limit"]],
  module: [["pbenum", 60, 60, "enumeration-detected"], ["pbh", 3600, 2000, "hour-limit"], ["pbd", 86400, 10000, "daily-limit"]],
  other: [["pbm", 60, 120, "minute-limit"], ["pbh", 3600, 2000, "hour-limit"], ["pbd", 86400, 10000, "daily-limit"]],
};
/* KV writes are the costly part of a request (about ten times a read). Pictures and overlay files come in bursts and
 * have large caps, so one request in SAMPLE, picked at random, counts for SAMPLE: the caps hold on average. */
const SAMPLE = 20;
export function bankFileKind(p) {
  if (isImagePath(p)) return "image";
  if (/^overlay\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(p)) return "overlay";
  return /\/mcq\/[a-z0-9-]+\.json$/.test(p) ? "module" : "other";
}

export async function checkBankRateLimits(env, user, p, waitUntil, nowMs) {
  const store = usageKv(env);
  if (!store) return { ok: true };
  const now = nowMs || Date.now();
  const hashedUid = await sha256hex(user.id);
  const kind = bankFileKind(p), rules = LIMITS[kind];
  const add = kind === "image" || kind === "overlay" ? SAMPLE : 1;
  const slots = rules.map((r) => rlSlotKey(r[0], hashedUid, r[1], now));
  const used = (await Promise.all(slots.map((sl) => kvRead(store, sl.key)))).map((v) => Number(v) || 0);
  for (let i = 0; i < rules.length; i++) {
    if (used[i] < rules[i][2]) continue;
    console.warn("[bank-gate] limit reached", { user: hashedUid, bucket: rules[i][0], used: used[i] });
    return { ok: false, status: 429, code: rules[i][3], retryAfter: rules[i][1] > 60 ? 600 : 60, message: "Too many files opened at once. Please wait a little and try again." };
  }
  if (add === 1 || Math.random() * add < 1) await Promise.all(slots.map((sl, i) => kvBump(store, sl, used[i], waitUntil, add)));
  return { ok: true };
}
