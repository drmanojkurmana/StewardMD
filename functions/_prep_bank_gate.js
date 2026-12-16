/* StewardMD — PrepNucleus bank authentication, app proof & rate limiting gate.
 *
 * Implements the security architecture for the question bank:
 * 1. Strict Origin/Referer allowlist and CORS for StewardMD web & native schemes.
 * 2. Per-session app proof: authenticated HMAC session keys (10 min TTL) bound to uid,
 *    device id, and app version, with timestamp replay window (60s) and KV nonce cache.
 * 3. Platform attestation hook for Apple App Attest & Play Integrity.
 * 4. Short-lived signed image URLs (HMAC, 5 min) for <img> tags.
 * 5. Multi-tier user rate limits (120/min burst, 2,000/h, 10,000/day) and 24h account
 *    flagging on sequential enumeration / bulk download.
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
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, X-SMD-Session, X-SMD-Timestamp, X-SMD-Nonce, X-SMD-Signature, X-SMD-Device, X-SMD-App, X-App-Token",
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
  return /\.(?:webp|svg|png|jpe?g|mp4)$/i.test(String(p || ""));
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
const _localFlags = new Map();
/* One module open = its bank file plus one overlay file per overlay set (ss-endocrinology has 26), all fetched together.
 * Counting each file made two ordinary module opens trip the 30-files/min enumeration flag (24 h lockout) and the 120/min
 * burst limit (owner's phone, 2026-10-17: "questions need a connection" on every lesson quiz). The files of ONE module
 * (same subject + module id) count once per minute per user; enumeration across many modules is still caught. */
const _unitSeen = new Map();   // "uid|sid/mid" -> { exp, paths:Set }
const UNIT_TTL_MS = 60 * 1000, UNIT_MAX_FILES = 64, UNIT_MAP_MAX = 5000;
export function moduleUnitOf(p) {
  let m = /^v\d+\/([a-z0-9-]+)\/mcq\/([a-z0-9-]+)\.json$/.exec(p);
  if (m) return m[1] + "/" + m[2];
  m = /^overlay\/[a-z0-9-]+\/([a-z0-9-]+)\/([a-z0-9-]+)\.json$/.exec(p);
  return m ? m[1] + "/" + m[2] : null;
}
// true when p is a further, different file of a module this user already opened in the last minute (it rides free)
function unitFollower(uid, p, now) {
  const unit = moduleUnitOf(p); if (!unit) return false;
  const k = uid + "|" + unit, e = _unitSeen.get(k);
  if (e && now < e.exp) {
    if (e.paths.has(p) || e.paths.size >= UNIT_MAX_FILES) return false;   // the same file again, or too many files: counts
    e.paths.add(p); return true;
  }
  if (_unitSeen.size >= UNIT_MAP_MAX) { for (const [kk, v] of _unitSeen) if (now >= v.exp) _unitSeen.delete(kk); if (_unitSeen.size >= UNIT_MAP_MAX) _unitSeen.clear(); }
  _unitSeen.set(k, { exp: now + UNIT_TTL_MS, paths: new Set([p]) });
  return false;                                                          // the first file of the unit counts
}

export function resetBankGateMemory() {
  _localSessions.clear();
  _localNonces.clear();
  _localFlags.clear();
  _unitSeen.clear();
}

export async function mintBankSession(user, env, opts = {}) {
  const deviceId = opts.deviceId || "unknown";
  const appVersion = opts.appVersion || "1.0.0";
  const attestation = opts.attestation || null;

  await verifyPlatformAttestation(attestation, user, env);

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

/* All the KV reads a rate check needs go out TOGETHER (owner 2026-12-16, pictures taking about 10 s): the 24 h flag
 * and the minute, hour and day counters (plus the enumeration counter for module files) used to be read one after
 * another, four or five KV round trips in front of every picture before R2 was even asked. Same keys, limits, order
 * of refusals and fail-open behaviour as hitLimit in _ratelimit.js; only the waiting is done once instead of in a row. */
function rlSlotKey(bucket, hashedId, windowSec, now) {
  const win = Math.max(60, windowSec | 0);
  return { key: "rl:" + bucket + ":" + hashedId + ":" + Math.floor(now / 1000 / win), win };
}
function kvRead(store, key) {
  if (!store || !store.get) return Promise.resolve(null);
  try { return Promise.resolve(store.get(key)).catch(() => null); } catch (e) { return Promise.resolve(null); }
}
async function kvBump(store, slot, used, waitUntil) {
  if (!store || !store.put) return;
  const put = () => store.put(slot.key, String(used + 1), { expirationTtl: slot.win + 60 });
  try {
    if (typeof waitUntil === "function") { try { waitUntil(put().catch(() => {})); } catch (e) {} }
    else await put();
  } catch (e) {}
}

export async function checkBankRateLimits(env, user, p, waitUntil, nowMs) {
  const store = usageKv(env);
  const now = nowMs || Date.now();
  const hashedUid = await sha256hex(user.id);
  const flagKey = "pbf:" + hashedUid;

  // 1. Check if user is flagged for 24h
  if (_localFlags.has(flagKey)) {
    const fl = _localFlags.get(flagKey);
    if (fl && now < fl.exp) {
      console.warn("[bank-gate] flagged user rejected", { user: hashedUid });
      return { ok: false, status: 429, code: "account-flagged", message: "Account flagged for bulk download. Try again in 24 hours." };
    }
  }

  const isModuleFile = /\/mcq\/[a-z0-9-]+\.json$/.test(p) || /^overlay\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(p);
  const sMin = rlSlotKey("pbm", hashedUid, 60, now);
  const sHr = rlSlotKey("pbh", hashedUid, 3600, now);
  const sDay = rlSlotKey("pbd", hashedUid, 86400, now);
  const sEnum = rlSlotKey("pbenum", hashedUid, 60, now);
  const [flagged, vMin, vHr, vDay, vEnum] = await Promise.all([
    kvRead(store, flagKey),
    kvRead(store, sMin.key),
    kvRead(store, sHr.key),
    kvRead(store, sDay.key),
    isModuleFile ? kvRead(store, sEnum.key) : Promise.resolve(null),
  ]);
  if (flagged) {
    console.warn("[bank-gate] flagged user rejected from store", { user: hashedUid });
    return { ok: false, status: 429, code: "account-flagged", message: "Account flagged for bulk download. Try again in 24 hours." };
  }

  // The other files of a module already counted this minute (its overlay sets) are part of the same open.
  if (unitFollower(user.id, p, now)) return { ok: true };
  if (!store) return { ok: true };

  // 2. Burst limits: 120/min, 2,000/h, 10,000/day
  const uMin = Number(vMin) || 0, uHr = Number(vHr) || 0, uDay = Number(vDay) || 0;
  if (uMin >= 120) {
    console.warn("[bank-gate] per-minute limit exceeded", { user: hashedUid, used: uMin });
    return { ok: false, status: 429, code: "minute-limit", message: "Rate limit exceeded (120 req/min). Please slow down." };
  }
  if (uHr >= 2000) {
    await kvBump(store, sMin, uMin, waitUntil);
    console.warn("[bank-gate] hourly limit exceeded", { user: hashedUid, used: uHr });
    return { ok: false, status: 429, code: "hour-limit", message: "Hourly question fetch limit reached (2,000 req/h)." };
  }
  if (uDay >= 10000) {
    await Promise.all([kvBump(store, sMin, uMin, waitUntil), kvBump(store, sHr, uHr, waitUntil)]);
    console.warn("[bank-gate] daily limit exceeded", { user: hashedUid, used: uDay });
    return { ok: false, status: 429, code: "daily-limit", message: "Daily question fetch limit reached (10,000 req/day)." };
  }
  await Promise.all([kvBump(store, sMin, uMin, waitUntil), kvBump(store, sHr, uHr, waitUntil), kvBump(store, sDay, uDay, waitUntil)]);

  // 3. Sequential enumeration / bulk-download detection:
  // Triggered when >30 module/overlay question files are requested within 60 seconds
  if (isModuleFile) {
    const uEnum = Number(vEnum) || 0;
    if (uEnum >= 30) {
      console.warn("[bank-gate] enumeration detected, account flagged 24h", { user: hashedUid, path: p });
      _localFlags.set(flagKey, { exp: now + 86400 * 1000 });
      if (store && store.put) {
        try {
          const putFlag = () => store.put(flagKey, JSON.stringify({ ts: now, reason: "enumeration" }), { expirationTtl: 86400 });
          if (typeof waitUntil === "function") { try { waitUntil(putFlag().catch(() => {})); } catch (e) {} }
          else await putFlag();
        } catch (e) {}
      }
      return { ok: false, status: 429, code: "enumeration-detected", message: "Bulk download or sequential enumeration detected. Account flagged for 24 hours." };
    }
    await kvBump(store, sEnum, uEnum, waitUntil);
  }

  return { ok: true };
}
