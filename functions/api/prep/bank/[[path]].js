/* GET /api/prep/bank/<version>/<subject>/<file> - the PrepNucleus question bank.
 *
 * Security architecture:
 * 1. Auth required: Every request to MCQ content paths (module files, overlay files,
 *    search files, PYQ items/images, quality sidecar, tests papers, links data, share IDs)
 *    requires a valid signed-in user + active app proof.
 * 2. App binding: strict Origin allowlist, per-session HMAC proof (10 min key, 60s window,
 *    nonce cache in KV), and attestation hook.
 * 3. Images: short-lived HMAC-signed URLs (5 min TTL) for <img> tags.
 * 4. Cache-Control: gated responses are strictly private, no-store (or private, max-age=300
 *    for images), never public or immutable.
 * 5. Rate limits per kind of file (questions, overlays, pictures), see _prep_bank_gate.js.
 * 6. Public paths: lessons and cards (v<n>/lessons/..., v<n>/cards/...), image-credits.json,
 *    and health probe stay public.
 * 7. Rollout safety: PREP_BANK_ENFORCE env var (default OFF = shadow logging; 1 = enforce).
 * 8. Per-user watermark (WATERMARK_SECRET): gated JSON for a signed-in user gets invisible
 *    zero-width marks + one whitespace variant in explanation fields only (_prep_watermark.js).
 *    Missing secret -> unmarked + one log line; public / tool-token / image paths stay unmarked.
 */

import { identify, sha256hex } from "../../../_usage.js";
import { cfgFlag, warmBillingCfg } from "../../../_billingcfg.js";
import { moduleForBankPath, moduleAccess, subscriptionsLive } from "../../../_module_access.js";
import { needsProBody } from "../../../_entitlement.js";
import {
  isAllowedOrigin,
  corsHeaders,
  withCors,
  classifyBankPath,
  isGatedBankPath,
  isImagePath,
  verifyBankProof,
  verifyImageQuery,
  checkBankRateLimits,
  mintBankSession,
  signImagePath,
  resetBankGateMemory,
  LESSON_GATED_RE,
} from "../../../_prep_bank_gate.js";
import { watermarkJsonText } from "../../../_prep_watermark.js";

// Re-export helpers for consumers and tests
export {
  classifyBankPath,
  isGatedBankPath,
  isAllowedOrigin,
  corsHeaders,
  mintBankSession,
  verifyBankProof,
  signImagePath,
  resetBankGateMemory,
};

// search-<8 hex>.json: a rebuilt subject search index under a new immutable name (the subject index.json names it).
const PATH_RE = /^v\d{1,3}\/(?:manifest\.json|[a-z0-9-]{2,60}\/(?:index|search|search-[0-9a-f]{8})\.json|[a-z0-9-]{2,60}\/mcq\/[a-z0-9-]{2,80}\.json)$/;
// PYQ (tools/prep-pyq.mjs): v<n>/pyq/index.json, items-<8 hex>.json and img/<name>.webp; NEET-SS papers
// (tools/pyq-ss-build.mjs) and the oncology PYQ bank (tools/pyq-ss-pdf.mjs) use the same layout under v<n>/pyq-ss/ and v<n>/pyq-ssb/
const PYQ_RE = /^v\d{1,3}\/pyq(?:-ssb?)?\/(?:index\.json|items-[0-9a-f]{8}\.json|img\/[a-z0-9-]{2,80}\.webp)$/;
// Lessons and Flashcards (tools/prep-lessons.mjs, tools/prep-cards.mjs)
const STUDY_RE = /^v\d{1,3}\/(?:(?:lessons|cards)\/(?:index|[a-z0-9-]{2,80})\.json|lessons\/media\/[a-z0-9-]{2,80}\.(?:svg|webp)|kb\/media\/[a-z0-9-]{2,80}\.webp)$/;
// Radiology media (tools/prep-rad.mjs): img/<name>.webp and scroll stacks stack/<id>/<window>/<NNN>.webp
const RAD_RE = /^v\d{1,3}\/(?!pyq\/|lessons\/|cards\/)[a-z0-9-]{2,60}\/(?:img\/[a-z0-9-]{2,100}\.webp|stack\/[a-z0-9-]{2,60}\/(?:stack\.json|[a-z]{2,12}\/\d{3}\.webp))$/;
// Images a bank item carries: v<n>/img/<name>.webp
const IMG_RE = /^v\d{1,3}\/img\/[a-z0-9-]{2,80}\.webp$/;
// KB article illustrations (tools/kb-img-engine.mjs): v<n>/kb/media/<name>.webp, immutable
const KB_MEDIA_RE = /^v\d{1,3}\/kb\/media\/[a-z0-9-]{2,80}\.webp$/;
// Radiology notes & figures
const RADNOTES_RE = /^(?:img\/(?:radnotes\/rn|radmax\/rm)-[a-z0-9-]{2,80}\.webp|overlay\/(?:radnotes|radmax)(?:[2-9]|[1-9]\d)?\/[a-z0-9-]{2,60}\/[a-z0-9-]{2,80}\.json)$/;
// Medicine coverage MCQs
const MEDCOV_RE = /^overlay\/medcov(?:[2-9]|[1-9]\d)?\/[a-z0-9-]{2,60}\/[a-z0-9-]{2,80}\.json$/;
// Owner-reviewed MaiK questions
/* Overlay set names: letters plus a 1-3 digit number plus an optional letter, plus the two families the pattern missed:
 * maikir (IR wave 1) and gap1013a..f. They were uploaded and then never served (404): 84 modules without their questions
 * (owner 2026-10-17). Any other name stays refused (test/prep-server.test.mjs, prep-radss.test.mjs). */
const MAIK_RE = /^overlay\/(?:maikfill\d|maik(?:img)?[1-9]\d{0,2}|(?!(?:radnotes|radmax|medcov)\d)[a-z]{2,12}[1-9]\d{0,2}[a-z]?|maikir[1-9]?|gap[1-9]\d{3}[a-z])\/[a-z0-9-]{2,60}\/[a-z0-9-]{2,80}\.json$/;
// Openly licensed images for image MCQs: img/maikimg/i-<hash>.webp
const MAIK_IMG_RE = /^img\/maikimg\/i-[a-z0-9-]{8,40}\.webp$/;
// MaiK overlay manifest
const MAIK_MANIFEST_RE = /^overlay\/maik\/(?:index\.json|manifest-[0-9a-f]{8,16}\.json)$/;
// Share IDs (tools/prep-ids.mjs, prep-ids.js)
const IDS_RE = /^v\d{1,3}\/ids\/(?:index|[0-9a-z]{2}-[0-9a-f]{6})\.json$/;
// Knowledge links (tools/prep-links.mjs, prep-reason.js)
const LINKS_RE = /^v\d{1,3}\/links\/(?:index\.json|m\/[a-z0-9-]{2,80}-[0-9a-f]{8}\.json|c\/[a-z0-9-]{2,60}-[0-9a-f]{8}\.json)$/;
// Item-quality sidecar
const QUALITY_RE = /^quality\/(?:index\.json|v\d{1,3}\/[a-z0-9-]{2,60}\.json)$/;
// Pre-built common tests
const TESTS_RE = /^v\d{1,3}\/tests\/(?:index\.json|[a-z0-9-]{2,60}\/[a-z0-9_-]{2,60}\/[a-z0-9-]{2,120}\.json)$/;
// Attribution credits for freely licensed images: image-credits.json
const CREDITS_RE = /^image-credits\.json$/;
/* Content that used to ship inside the app and now loads from R2 on first open (owner 2026-11-12), at the SAME path it
 * had in the bundle under app/: PrepNucleus lessons and diagrams, CliniX photos, teaching animations, and the SurgX,
 * Kardia, Tokos and Ophthalmos pictures and clips, and the CliniX Heart and Lung sounds clips. JSON manifests stay in the app. Gated like the question bank
 * (signed-in user; pictures and clips through short-lived signed URLs). tools/upload-app-media.mjs puts them there.
 * ProbeLab is not here: its iframe does not use this route. */
const APP_RE = new RegExp("^app/(?:" + [
  "prep\\/lessons\\/v1\\/[a-z0-9-]{2,80}\\.json",
  "prep\\/lessons\\/media\\/[a-z0-9_-]{2,80}\\.(?:svg|webp)",
  "clinix\\/media\\/(?:practicals|skills)\\/[a-z0-9_-]{2,120}\\.webp",
  "media\\/anim\\/[a-z0-9_-]{2,80}\\.(?:webp|av1\\.mp4|mp4)",
  "surgx\\/media\\/[a-z0-9_-]{2,80}\\/[a-z0-9_-]{2,80}\\.(?:webp|png|jpe?g)",
  "kardia\\/media\\/clips\\/[a-z0-9_-]{2,80}\\.mp4",
  "kardia\\/learn\\/diagrams\\/[a-z0-9_-]{2,80}\\.svg",
  "tokos\\/media\\/[a-z0-9_-]{2,40}\\/[a-z0-9_-]{2,80}\\.(?:webp|svg|png|jpe?g)",
  "tokos\\/learn\\/(?:[a-z0-9_-]{1,40}\\/){1,2}[a-z0-9_-]{2,80}\\.(?:webp|svg|png|jpe?g)",
  "ophthalmos\\/learn\\/media\\/[a-z0-9_-]{2,40}\\/[a-z0-9_-]{2,80}\\.(?:webp|svg|png|jpe?g)",
  "ophthalmos\\/learn\\/diagrams\\/[a-z0-9_-]{2,80}\\.svg",
  "assets\\/kardiox-learn\\/[a-z0-9_-]{2,80}\\.(?:jpg|png)",
  // CliniX Heart and Lung sounds: AAC audio clips in .mp4 (tools/clinix-ausc-pack.mjs), one folder per lesson.
  "clinix\\/heart-sounds\\/audio\\/hs\\d{2}\\/[a-z0-9_-]{2,80}\\.mp4",
  "clinix\\/lung-sounds\\/audio\\/rs\\d{2}\\/[a-z0-9_-]{2,80}\\.mp4",
  // The shared 3D patient of the specialty modules (specialty-patient.mjs); the name carries its version.
  "patient\\/[a-z0-9-]{2,40}\\.(?:glb|webp)",
  // AnatoMotion 3D geometry packs (tools/upload-app-media.mjs; the name carries the content hash).
  "anatomotion\\/[a-z0-9-]{2,40}\\.[0-9a-f]{8}\\.bin\\.gz",
].join("|") + ")$");
// On-phone search vectors (kb/ai/embed-local.js): the EmbeddingGemma disease vectors,
// v<n>/kb/kb-vectors-q5.json (the id list plus dims/scale) and v<n>/kb/kb-vectors-q5.i8
// (the raw int8 rows). Immutable like every other versioned bank file: a rebuild goes to
// a new version folder, never new bytes under the same name.
const KB_RE = /^v\d{1,3}\/kb\/kb-vectors-q5\.(?:json|i8)$/;
// Redrawn textbook figures (tools/upload-redraw-figures.mjs): figs-redraw/<book>/<stem>.webp or .jpg (exact copies,
// owner 2026-12-17: photos keep the owner JPG bit for bit, drawings are lossless WebP),
// served gated for signed-in users via short-lived signed URLs.
const FIGS_REDRAW_RE = /^figs-redraw\/[a-z0-9-]{2,40}\/[a-z0-9_-]{2,80}\.(?:webp|jpg)$/;
const PREFIX = "prep-bank/";

function notFound() {
  return new Response(JSON.stringify({ error: "not-found" }), {
    status: 404,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function notAllowed(status, code, message) {
  return new Response(JSON.stringify({ error: status === 403 ? "forbidden" : "unauthorized", code, message }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function rateLimited(rl) {
  return new Response(JSON.stringify({ error: "rate-limited", code: rl.code || "rate-limited", message: rl.message || "Rate limit exceeded" }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": String(rl.retryAfter || 60) },
  });
}

export function bankPath(params) {
  const p = [].concat((params && params.path) || []).map(String).join("/");
  if (p === "health" || p === "status" || p === "session" || p === "sign-image") return p;
  return PATH_RE.test(p) ||
    PYQ_RE.test(p) ||
    STUDY_RE.test(p) ||
    IMG_RE.test(p) ||
    KB_MEDIA_RE.test(p) ||
    RADNOTES_RE.test(p) ||
    MEDCOV_RE.test(p) ||
    MAIK_RE.test(p) ||
    MAIK_MANIFEST_RE.test(p) ||
    MAIK_IMG_RE.test(p) ||
    RAD_RE.test(p) ||
    IDS_RE.test(p) ||
    LINKS_RE.test(p) ||
    QUALITY_RE.test(p) ||
    TESTS_RE.test(p) ||
    KB_RE.test(p) ||
    FIGS_REDRAW_RE.test(p) ||
    APP_RE.test(p) ||
    CREDITS_RE.test(p)
    ? p
    : null;
}

function contentTypeFor(p, obj) {
  if (/\.webp$/.test(p)) {
    return obj && obj.httpMetadata && /^image\/(?:webp|jpeg|png)$/.test(obj.httpMetadata.contentType || "")
      ? obj.httpMetadata.contentType
      : "image/webp";
  }
  if (/\.svg$/.test(p)) return "image/svg+xml";
  if (/\.png$/.test(p)) return "image/png";
  if (/\.jpe?g$/.test(p)) return "image/jpeg";
  if (/\.mp4$/.test(p)) return "video/mp4";
  if (/\.(?:i8|bin\.gz|glb)$/.test(p)) return "application/octet-stream";
  return "application/json; charset=utf-8";
}

/* The ECG atlas is deployed with the site, not in R2, and the site refuses it to the public (functions/_middleware.js),
 * so only KardiQx could show it, through /api/ecg-atlas. Here the same files pass this gate like every other picture. */
async function getAtlasObject(env, p) {
  if (!env || !env.ASSETS) return { error: notFound() };
  const r = await env.ASSETS.fetch(new Request("https://stewardmd.in/" + p.slice(4))).catch(() => null);
  if (!r || !r.ok || !/^image\//.test(r.headers.get("Content-Type") || "")) return { error: notFound() };
  return { obj: { body: r.body, size: Number(r.headers.get("Content-Length")) || 0 } };
}

async function getBankObject(env, p) {
  if (p.startsWith("app/assets/kardiox-learn/")) return getAtlasObject(env, p);
  const bucket = env && env.PREP_BANK_R2;
  if (!bucket || !bucket.get) {
    return {
      error: new Response(JSON.stringify({ error: "bank-not-configured" }), {
        status: 503,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      }),
    };
  }
  try {
    const obj = await bucket.get(PREFIX + p);
    if (!obj) return { error: notFound() };
    return { obj };
  } catch (e) {
    return {
      error: new Response(JSON.stringify({ error: "bank-unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": "5" },
      }),
    };
  }
}

function bankResponseHeaders(p, obj, cacheControl) {
  const headers = new Headers({
    "Content-Type": contentTypeFor(p, obj),
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  });
  if (/\.svg$/.test(p)) {
    headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  }
  if (obj && obj.httpEtag) headers.set("ETag", obj.httpEtag);
  if (cacheControl.includes("private")) {
    headers.set("Vary", "Authorization, Origin");
  }
  return headers;
}

async function serveR2Object(env, p, request, cacheControl) {
  const got = await getBankObject(env, p);
  if (got.error) return got.error;
  const { obj } = got;
  // obj.body is the R2 stream. Do not read it here: clips are large and must not be buffered into one string.
  return withCors(request, new Response(obj.body, { status: 200, headers: bankResponseHeaders(p, obj, cacheControl) }));
}

/* EDGE CACHE FOR GATED PICTURES AND CLIPS (owner 2026-12-16: "None of the image loads in 1s takes 10 seconds
 * everywhere"). A gated picture used to be read from R2 on EVERY request: the signed URL is unique each time, the
 * answer is private, and a Pages Function response is never cached unless the function puts it there itself (the
 * same finding as the OTA files, functions/api/ota). From India each R2 read added a long first-byte wait, and the
 * phone loads four pictures at a time, so a screen of pictures took seconds per wave.
 * Now, AFTER the request has passed the gate (signature or app proof, rate limits), the bytes come from Cloudflare's
 * edge cache in that data centre, keyed by the bank path without the signature. The cache is only ever read by this
 * function after the gate, exactly like the OTA files, and the phone still gets the same private Cache-Control.
 * The key carries a version (edge=img1) so entries can be dropped wholesale by bumping it. Entries live 7 days: an
 * app/ picture re-uploaded under the same name shows its new bytes within a week (the phone keeps its own copy
 * forever anyway, remote-media.js). Range requests skip the cache (Cache API does not store 206). */
const EDGE_IMG_VER = "img1";
const EDGE_IMG_TTL = 7 * 86400;
function edgeCache() {
  return typeof caches !== "undefined" && caches && caches.default ? caches.default : null;
}
export function edgeImageKeyUrl(requestUrl, p) {
  let origin = "https://stewardmd.in";
  try { origin = new URL(requestUrl).origin; } catch (e) {}
  return origin + "/api/prep/bank/" + p + "?edge=" + EDGE_IMG_VER;
}
function privateCopy(headers, cacheControl, edgeState) {
  const h = new Headers(headers);
  h.set("Cache-Control", cacheControl);
  if (cacheControl.includes("private")) h.set("Vary", "Authorization, Origin");
  h.set("X-SMD-Edge", edgeState);
  return h;
}
async function serveGatedMedia(env, p, request, cacheControl, waitUntil, cacheImpl) {
  const edge = cacheImpl !== undefined ? cacheImpl : edgeCache();
  const ranged = !!(request && request.headers && request.headers.get("Range"));
  const keyReq = edge && !ranged ? new Request(edgeImageKeyUrl(request && request.url, p), { method: "GET" }) : null;
  if (keyReq) {
    const hit = await edge.match(keyReq).catch(() => null);
    if (hit && hit.ok) {
      return withCors(request, new Response(hit.body, { status: 200, headers: privateCopy(hit.headers, cacheControl, "hit") }));
    }
  }
  const got = await getBankObject(env, p);
  if (got.error) return got.error;
  const { obj } = got;
  const headers = bankResponseHeaders(p, obj, cacheControl);
  const body = obj.body;
  if (!keyReq || !body || typeof body.tee !== "function") {
    return withCors(request, new Response(body, { status: 200, headers }));
  }
  // One copy of the stream goes to the phone, the other into the edge cache (never buffered whole here).
  const [toPhone, toEdge] = body.tee();
  const edgeHeaders = new Headers(headers);
  edgeHeaders.set("Cache-Control", "public, max-age=" + EDGE_IMG_TTL);
  edgeHeaders.delete("Vary");
  if (obj.size) edgeHeaders.set("Content-Length", String(obj.size));
  const put = Promise.resolve()
    .then(() => edge.put(keyReq, new Response(toEdge, { status: 200, headers: edgeHeaders })))
    .catch(() => {});
  if (typeof waitUntil === "function") { try { waitUntil(put); } catch (e) {} }
  headers.set("X-SMD-Edge", "miss");
  return withCors(request, new Response(toPhone, { status: 200, headers }));
}
export { serveGatedMedia as _serveGatedMedia };

/* Gated JSON for a signed-in user: buffer, embed per-user watermark in explanation fields, re-emit.
 * No extra KV/R2 reads. Missing secret -> unmarked body (logged once inside watermarkJsonText). */
async function serveGatedJsonWatermarked(env, p, request, cacheControl, user) {
  const got = await getBankObject(env, p);
  if (got.error) return got.error;
  const { obj } = got;
  let raw = "";
  try {
    raw = typeof obj.text === "function" ? await obj.text() : await new Response(obj.body).text();
  } catch (e) {
    // The body stream is spent after a failed read: ask the client to retry instead of sending it again.
    return new Response(JSON.stringify({ error: "bank-unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": "5" },
    });
  }
  const wm = await watermarkJsonText(raw, {
    userId: user && user.id,
    fileKey: p,
    secret: env && env.WATERMARK_SECRET,
  });
  const headers = bankResponseHeaders(p, obj, cacheControl);
  /* Body is per-user; never reuse a shared ETag for watermarked JSON. */
  headers.delete("ETag");
  return withCors(request, new Response(wm.text, { status: 200, headers }));
}

/* TOOLS CREDENTIAL (owner 2026-10-17: fix the 401 for CI `gaps` and prep-ids verify). A repo tool or CI job sends
 * X-SMD-Tool: <secret>; the function hashes it (SHA-256, hex) and compares with KV key bank:tool-hash (MAIK_KV) in
 * constant time. Match = read-only bank GET without user login or app proof. No KV key, no header or any mismatch
 * falls through to the normal gate. The secret itself lives only in the GitHub secret SMD_TOOL_TOKEN and
 * ~/.config/stewardmd/tool-token; the KV holds only its hash. Answers are never public-cacheable. */
async function toolOK(env, request) {
  const tok = request && request.headers && request.headers.get("X-SMD-Tool");
  const kv = env && env.MAIK_KV;
  if (!tok || tok.length < 24 || tok.length > 200 || !kv) return false;
  let want = "";
  try { want = String((await kv.get("bank:tool-hash")) || "").trim().toLowerCase(); } catch (e) { return false; }
  if (!/^[0-9a-f]{64}$/.test(want)) return false;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tok));
  const got = [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

/* Refusals carry the CORS headers too. Without them the phone cannot read a 401 or 429: it looks like a dead network,
 * so the app said "Connect to load this picture" instead of renewing the session or waiting. */
export async function onRequestGet(ctx) {
  const r = await handleGet(ctx);
  return r.status >= 400 && ctx.request ? withCors(ctx.request, r) : r;
}

async function handleGet(ctx) {
  const { env, params, request, waitUntil } = ctx;
  const p = bankPath(params);
  if (!p) return notFound();

  // Health and status probe
  if (p === "health" || p === "status") {
    return withCors(
      request,
      new Response(JSON.stringify({ status: "ok", timestamp: Date.now() }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      })
    );
  }

  let classification = classifyBankPath(p);
  // Live flag: KV billing:cfg flags.PREP_BANK_ENFORCE (owner-set, cached 30s) wins over the env value, so the
  // gate can be switched without a new Pages binding or a redeploy. No KV or no key falls back to env.
  try { await warmBillingCfg(env && env.MAIK_KV); } catch (e) {}
  let enforced = String(cfgFlag(env, "PREP_BANK_ENFORCE")) === "1";
  // Lessons and their pictures become signed-in only when PREP_LESSONS_GATED=1 (env or KV billing:cfg flags), and then
  // the gate is enforced for them whatever PREP_BANK_ENFORCE says.
  if (classification === "public" && LESSON_GATED_RE.test(p) && String(cfgFlag(env, "PREP_LESSONS_GATED")) === "1") { classification = "gated"; enforced = true; }
  // Content moved out of the app (app/...) is new, so no older app build depends on reaching it without proof: always enforced.
  if (/^app\//.test(p)) enforced = true;

  // Public paths: lessons, cards, credits
  if (classification === "public") {
    const isShortCache = /(?:manifest|(?:pyq(?:-ssb?)?|lessons|cards|ids|links|quality|maik|tests)\/index)\.json$/.test(p);
    const cc = isShortCache ? "public, max-age=300" : "public, max-age=31536000, immutable";
    return isImagePath(p) ? serveGatedMedia(env, p, request, cc, waitUntil) : serveR2Object(env, p, request, cc);
  }

  // Tools credential: a repo tool or CI job holding the secret reads the bank without a user login (read-only GET).
  if (request && request.headers.get("X-SMD-Tool") && (await toolOK(env, request))) {
    return serveR2Object(env, p, request, "private, no-store");
  }

  // --- Gated paths: authentication, app proof & rate limits ---
  const reqObj = request || new Request("https://stewardmd.in/api/prep/bank/" + p);
  let origin = reqObj.headers.get("Origin") || "";
  if (!origin && reqObj.headers.get("Referer")) {
    try { origin = new URL(reqObj.headers.get("Referer")).origin; } catch (e) {}
  }

  // 1. Strict Origin check
  if (origin && !isAllowedOrigin(origin)) {
    if (enforced) {
      return notAllowed(403, "foreign-origin", "Cross-origin requests from foreign origins are not allowed");
    } else {
      console.warn("[bank-gate-shadow] would-deny: foreign origin", { origin, path: p });
    }
  }

  // 2. Missing Origin (e.g. curl) must have valid app proof or signature
  const url = new URL(reqObj.url || ("https://stewardmd.in/api/prep/bank/" + p));
  const hasAppSig = reqObj.headers.get("X-SMD-Signature") || url.searchParams.get("sig");
  if (!origin && !hasAppSig) {
    if (enforced) {
      return notAllowed(401, "app-binding-required", "Requests must originate from the StewardMD application");
    } else {
      console.warn("[bank-gate-shadow] would-deny: missing origin and no app signature", { path: p });
    }
  }

  // 3. Image URL signed exception (query params: ?s=...&exp=...&sig=...)
  const isImg = isImagePath(p);
  const hasSigQuery = url.searchParams.has("sig") && url.searchParams.has("s");
  if (isImg && hasSigQuery) {
    const imgAuth = await verifyImageQuery(env, p, url.searchParams);
    if (!imgAuth.ok) {
      if (enforced) {
        return notAllowed(401, imgAuth.code, "Invalid or expired image signature");
      } else {
        console.warn("[bank-gate-shadow] would-deny: invalid image signature", { path: p, code: imgAuth.code });
      }
    } else {
      // Authenticated image request
      const rl = await checkBankRateLimits(env, { id: imgAuth.uid }, p, waitUntil);
      if (!rl.ok) {
        if (enforced) return rateLimited(rl);
        console.warn("[bank-gate-shadow] would-deny: rate limit", { path: p, user: imgAuth.uid });
      }
      return serveGatedMedia(env, p, reqObj, "private, max-age=300", waitUntil);
    }
  }

  // 4. User identity check
  const user = await identify(reqObj, env);
  if (!user || user.guest) {
    if (enforced) {
      return notAllowed(401, "login-required", "Sign-in required to access question bank content");
    } else {
      console.warn("[bank-gate-shadow] would-deny: unauthenticated request", { path: p });
    }
  }

  // 5. App proof header verification
  const proof = await verifyBankProof(reqObj, env, p, user || { id: "anon" }, waitUntil);
  if (!proof.ok) {
    if (user && !user.guest) {
      const hashedUid = await sha256hex(user.id);
      console.warn("[bank-gate] signed-in user without app proof refused", {
        user: hashedUid,
        path: p,
        code: proof.code,
      });
    }
    if (enforced) {
      return notAllowed(401, proof.code || "app-proof-required", proof.message || "Valid app proof signature required");
    } else {
      console.warn("[bank-gate-shadow] would-deny: missing or invalid app proof", { path: p, code: proof.code });
    }
  }

  // 5b. Module entitlement (functions/_module_access.js, owner 2026-12-19). A module's own files (app/<module>/...)
  // are served only to an account that holds the module. Off until MODULE_SUBSCRIPTIONS_LIVE=1: no change today.
  if (user && !user.guest && subscriptionsLive(env)) {
    const mod = moduleForBankPath(p);
    if (mod) {
      const acc = await moduleAccess(env, reqObj, mod);
      if (!acc.ok) {
        return new Response(JSON.stringify(needsProBody(acc.gate, { module: mod })), {
          status: 402,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      }
    }
  }

  // 6. User rate limits & bulk-download enumeration check
  if (user && !user.guest) {
    const rl = await checkBankRateLimits(env, user, p, waitUntil);
    if (!rl.ok) {
      if (enforced) return rateLimited(rl);
      console.warn("[bank-gate-shadow] would-deny: rate limit", { path: p, user: user.id });
    }
  }

  // 7. Gated content delivery: strictly private, never public or immutable.
  // Per-user watermark on gated JSON for a signed-in user (not images, not tool-token, not public).
  const cc = isImg ? "private, max-age=300" : "private, no-store";
  if (!isImg && user && !user.guest && /\.json$/i.test(p)) {
    return serveGatedJsonWatermarked(env, p, reqObj, cc, user);
  }
  if (isImg) return serveGatedMedia(env, p, reqObj, cc, waitUntil);
  return serveR2Object(env, p, reqObj, cc);
}

export async function onRequestHead(ctx) {
  const r = await onRequestGet(ctx);
  if (r.body && r.body.cancel) {
    try {
      await r.body.cancel();
    } catch (e) {}
  }
  return new Response(null, { status: r.status, headers: r.headers });
}

export async function onRequestOptions(ctx) {
  const req = ctx.request || new Request("https://stewardmd.in/api/prep/bank/");
  const o = req.headers.get("Origin") || "";
  if (!isAllowedOrigin(o)) {
    return new Response(null, { status: 403 });
  }
  return withCors(req, new Response(null, { status: 204 }));
}

export async function onRequestPost(ctx) {
  const { request, env, params } = ctx;
  const p = bankPath(params);

  // POST /api/prep/bank/session
  if (p === "session") {
    const { onRequestPost: handleSessionPost } = await import("../session.js");
    return handleSessionPost(ctx);
  }

  // POST /api/prep/bank/sign-image
  if (p === "sign-image") {
    const user = await identify(request, env);
    if (!user || user.guest) {
      return notAllowed(401, "login-required", "Sign-in required to sign image URLs");
    }
    let body = {};
    try {
      body = await request.json();
    } catch (e) {
      return notAllowed(400, "invalid-body", "Invalid JSON body");
    }
    const sessionId = request.headers.get("X-SMD-Session") || body.sessionId;
    const session = await (await import("../../../_prep_bank_gate.js")).getBankSession(env, sessionId);
    if (!session || session.uid !== user.id) {
      return notAllowed(401, "invalid-session", "Session not found or expired");
    }
    const imgPath = body.path || "";
    const query = await signImagePath(session.key, session.sessionId || sessionId, imgPath, 300);
    return withCors(
      request,
      new Response(JSON.stringify({ ok: true, url: "/api/prep/bank/" + imgPath + "?" + query }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
      })
    );
  }

  return notFound();
}
