/* POST /api/clientlog — receive one client crash/error report and store it (metadata only, no PHI).
 * Public + unauthenticated on purpose: errors can happen before sign-in, and telemetry must never be
 * blocked. Always returns 200 so a reporting failure can't cascade into another client error. */
import { usageKv } from "../_usage.js";
import { ipHit } from "../_wardsynq/rate-limit.js";
import { recordClientError } from "../_clientlog.js";

const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestPost({ request, env }) {
  try {
    const rl = await ipHit(env, request, "clientlog", 60, 60000).catch(() => ({ allowed: true }));
    if (!rl.allowed) return json({ ok: false, error: "rate_limited" }, 429);
    const raw = await request.text().catch(() => "");
    if (raw.length > 4096) return json({ ok: false, error: "too_large" }, 413);
    let body = null; try { body = JSON.parse(raw); } catch (e) {}
    if (body && typeof body === "object") { const allow = ["level","message","stack","url","build","platform","ua","uidHash"]; const clean = {}; for (const k of allow) if (k in body) clean[k] = body[k]; body = clean; }
    if (body && typeof body === "object") {
      await recordClientError(usageKv(env), body, Date.now());
    }
  } catch (e) { /* swallow — never let telemetry error out */ }
  return json({ ok: true });
}

// A GET is harmless (health check); reading the log is the admin route, not here.
export async function onRequestGet() { return json({ ok: true }); }
