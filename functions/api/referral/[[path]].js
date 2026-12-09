/* functions/api/referral/[[path]].js — Two-sided referral API.
 *
 * Flag-gated by env.REFERRAL2_ON === "1" (default OFF -> 404).
 * All routes require Firebase user authentication (identify -> fb:<uid>).
 *
 *   GET  /api/referral           -> { ok, code, count, daysEarned, monthCount, maxPerMonth, rewardDays, claimed, pendingCode, verified }
 *   GET  /api/referral/code      -> same
 *   GET  /api/referral/status    -> same
 *   POST /api/referral/claim     { code, product? } -> rewards both referrer & referee (30 days Pro / Prep)
 *   POST /api/referral/pending   { code }           -> stores pending code before verification completes
 */
import { identify, verifiedClaimsFor } from "../../_fbauth.js";
import { referral2Enabled, getReferralStatus, claimReferral, savePendingReferral } from "../../_referral.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

function segOf(params) {
  const r = (params && params.path) || [];
  return Array.isArray(r) ? (r[0] || "") : String(r || "");
}

async function fbCaller(request, env) {
  const id = await identify(request, env);
  if (typeof id !== "string" || id.indexOf("fb:") !== 0) return null;
  const uid = id.slice(3);
  const claims = (await verifiedClaimsFor(request, env).catch(() => null)) || {};
  return { uid, claims };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!referral2Enabled(env)) return json({ ok: false, error: "off" }, 404);

  const caller = await fbCaller(request, env);
  if (!caller) return json({ ok: false, error: "signin-required" }, 401);

  const seg = segOf(params);
  const method = request.method;

  try {
    if (method === "GET") {
      if (!seg || seg === "code" || seg === "status") {
        const r = await getReferralStatus(env, caller.uid, { request, claims: caller.claims });
        const st = r.status || 200; delete r.status;
        return json(r, st);
      }
      return json({ ok: false, error: "not_found" }, 404);
    }

    if (method === "POST") {
      let body = {};
      try { body = (await request.json()) || {}; } catch (e) { body = {}; }

      if (seg === "claim") {
        const r = await claimReferral(env, caller.uid, body, { request, claims: caller.claims });
        const st = r.status || 200; delete r.status;
        return json(r, st);
      }

      if (seg === "pending") {
        const r = await savePendingReferral(env, caller.uid, body.code);
        const st = r.status || 200; delete r.status;
        return json(r, st);
      }

      return json({ ok: false, error: "not_found" }, 404);
    }

    return json({ ok: false, error: "method_not_allowed" }, 405);
  } catch (e) {
    try { console.warn("[referral] error:", String((e && e.message) || e).slice(0, 160)); } catch (x) {}
    return json({ ok: false, error: "server_error" }, 500);
  }
}
