/* POST /api/analytics — count one allow-listed product event (no PHI, no per-user detail). Public,
 * always-200 (analytics must never break a request). Read is the owner route /api/ai/admin/analytics. */
import { usageKv } from "../_usage.js";
import { ipHit } from "../_wardsynq/rate-limit.js";
import { recordEvent, recordEvents } from "../_analytics.js";
import { dimKeys } from "../_onboard_v2.js";

const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestPost({ request, env }) {
  try {
    const rl = await ipHit(env, request, "analytics", 120, 60000).catch(() => ({ allowed: true }));
    if (!rl.allowed) return json({ ok: false, error: "rate_limited" }, 429);
    const raw = await request.text().catch(() => "");
    if (raw.length > 4096) return json({ ok: false, error: "too_large" }, 413);
    let b = null; try { b = JSON.parse(raw); } catch (e) {}
    if (b && typeof b === "object") b = { event: typeof b.event === "string" ? b.event.slice(0, 64) : "", d: (b.d && typeof b.d === "object" && !Array.isArray(b.d)) ? b.d : undefined };
    if (b && b.event && b.d && typeof b.event === "string") await recordEvents(usageKv(env), [b.event].concat(dimKeys(b.event, b.d)), Date.now());
    else if (b && b.event) await recordEvent(usageKv(env), b.event, Date.now());
  } catch (e) {}
  return json({ ok: true });
}
