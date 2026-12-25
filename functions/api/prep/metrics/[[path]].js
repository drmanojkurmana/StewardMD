/* /api/prep/metrics - PrepNucleus usage counters (functions/_prep-metrics.js). Off unless PREP_METRICS_ON === "1"
 * (404 otherwise, and the app then stops sending for the day).
 *   POST (Bearer Firebase ID token) { v: 1, dn, exam, q, ok, plan: [done, total], daily, streak, pts, goal, s } -> { ok: true }
 *   GET  summary?days=7..90 (owner only, ownerOK) -> functions/_prep-metrics.js summary()
 * Binding PREP_ARENA_DB (D1, migration 0013). Account deletion removes the rows (functions/_lifecycle.js). */
import { verifiedClaimsFor } from "../../../_fbauth.js";
import { ownerOK } from "../../../_adminauth.js";
import { uidHash } from "../../../_prep-arena.js";
import { clean, record, summary, ensureMetricsTables } from "../../../_prep-metrics.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function handle(request, env, path, now = Date.now()) {
  if (String(env && env.PREP_METRICS_ON) !== "1") return json({ error: "not-found" }, 404);
  const db = env && env.PREP_ARENA_DB;
  if (!db) return json({ error: "not-configured" }, 503);
  await ensureMetricsTables(db);
  const p = String(path || "").split("/").filter(Boolean);
  if (request.method === "GET" && p[0] === "summary") {
    if (!(await ownerOK(request, env))) return json({ error: "forbidden" }, 403);
    const days = Math.max(7, Math.min(90, parseInt(new URL(request.url).searchParams.get("days") || "30", 10) || 30));
    return json(await summary(db, now, days));
  }
  if (request.method !== "POST" || p.length) return json({ error: "not-found" }, 404);
  const claims = await verifiedClaimsFor(request, env);
  if (!claims || !claims.sub) return json({ error: "sign-in-required" }, 401);
  const len = Number(request.headers.get("content-length") || 0);
  if (len > 4096) return json({ error: "too-large" }, 413);
  let b = null; try { b = JSON.parse((await request.text()).slice(0, 4096)); } catch (e) { b = null; }
  const row = clean(b, now);
  if (!row) return json({ error: "bad-request" }, 400);
  await record(db, uidHash(claims.sub), row);
  return json({ ok: true });
}

export async function onRequest(ctx) {
  const path = Array.isArray(ctx.params && ctx.params.path) ? ctx.params.path.join("/") : String((ctx.params && ctx.params.path) || "");
  try { return await handle(ctx.request, ctx.env, path); } catch (e) { return json({ error: "server" }, 500); }
}
