/* StewardMD — Learn-ECG atlas v2 image, behind sign-in (Cloudflare Pages Function)
 * ---------------------------------------------------------------------------
 * DEPLOY PATH:  functions/api/ecg-atlas/[name].js  ->  https://stewardmd.in/api/ecg-atlas/<file>
 *
 * Legacy third-party images under /assets/kardiox-learn/ were withdrawn (licence fix).
 * This route ONLY serves StewardMD-rendered v2 images under /assets/kardiox-learn-v2/
 * once generated; until then, requests return 404.
 *
 * SECURITY
 *   • Firebase ID token required, same check as every other authed endpoint.
 *   • The filename is whitelisted to a flat [\w.-] .webp image name — no slashes, no "..", no query —
 *     and always resolved under /assets/kardiox-learn-v2/, so this can never read any other path.
 *   • env.ASSETS.fetch() reads the deployed asset directly and does NOT re-enter _middleware.js.
 *   • Cached PRIVATE: no shared cache.
 */

import { verifyFirebaseToken } from "../../_fbauth.js";

const deny = (status, msg) => new Response(msg, {
  status, headers: { "content-type": "text/plain", "cache-control": "no-store" }
});

// Flat WebP image filename only — v2 atlas uses self-rendered WebP files only.
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.webp$/i;

export async function onRequestGet(context) {
  const { request, env, params } = context;

  const name = String((params && params.name) || "");
  if (!SAFE_NAME.test(name) || name.includes("..")) return deny(400, "Bad request");

  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return deny(401, "Sign in required");
  let claims = null;
  try { claims = await verifyFirebaseToken(token, env); } catch (e) { claims = null; }
  if (!claims || !claims.sub) return deny(401, "Sign in required");

  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== "function") {
    console.warn("[ecg-atlas] env.ASSETS binding unavailable");
    return deny(503, "Atlas unavailable");
  }
  const assetUrl = new URL("/assets/kardiox-learn-v2/" + name, request.url);
  let res;
  try {
    res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: "GET" }));
  } catch (e) {
    console.warn("[ecg-atlas] asset fetch threw:", String((e && e.message) || e));
    return deny(502, "Atlas unavailable");
  }
  if (!res || !res.ok) return deny(404, "Not found");

  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "private, max-age=86400");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.delete("set-cookie");
  return out;
}

// Anything other than GET here is a mistake; say so rather than falling through to the asset read.
export async function onRequest(context) {
  if (context.request.method !== "GET") return deny(405, "Method not allowed");
  return onRequestGet(context);
}
