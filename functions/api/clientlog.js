/* POST /api/clientlog — receive one client crash/error report and store it (metadata only, no PHI).
 * Public + unauthenticated on purpose: errors can happen before sign-in, and telemetry must never be
 * blocked. Always returns 200 so a reporting failure can't cascade into another client error.
 * Also the CSP report collector: _headers points report-uri/report-to here, and browsers POST
 * violation reports (application/csp-report or application/reports+json) in a shape the clientlog
 * allowlist would strip to nothing. cspReportToClientLog adapts them into deduped warn rows in the
 * same admin crash log. CSP traffic gets its own, tighter rate-limit bucket so a violation flood
 * (e.g. a hospital NAT full of extension noise) can never starve real crash reports. */
import { usageKv } from "../_usage.js";
import { ipHit } from "../_wardsynq/rate-limit.js";
import { recordClientError, cspReportToClientLog } from "../_clientlog.js";

const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestPost({ request, env }) {
  try {
    const raw = await request.text().catch(() => "");
    const ctype = String((request.headers && request.headers.get && request.headers.get("content-type")) || "").toLowerCase();
    const isCspType = ctype.indexOf("application/csp-report") > -1 || ctype.indexOf("application/reports+json") > -1;
    // Reporting API batches several violations per POST, so CSP bodies get a larger cap;
    // the adapter still records at most 5 and every field is clipped/scrubbed downstream.
    if (raw.length > (isCspType ? 16384 : 4096)) return json({ ok: false, error: "too_large" }, 413);
    let body = null; try { body = JSON.parse(raw); } catch (e) {}
    const cspRecords = cspReportToClientLog(body);
    if (cspRecords.length) {
      const rl = await ipHit(env, request, "clientlog-csp", 20, 60000).catch(() => ({ allowed: true }));
      if (!rl.allowed) return json({ ok: false, error: "rate_limited" }, 429);
      for (const rec of cspRecords) await recordClientError(usageKv(env), rec, Date.now());
      return json({ ok: true });
    }
    const rl = await ipHit(env, request, "clientlog", 60, 60000).catch(() => ({ allowed: true }));
    if (!rl.allowed) return json({ ok: false, error: "rate_limited" }, 429);
    if (body && typeof body === "object" && !Array.isArray(body)) { const allow = ["level","message","stack","url","build","platform","ua","uidHash"]; const clean = {}; for (const k of allow) if (k in body) clean[k] = body[k]; body = clean; }
    if (body && typeof body === "object" && !Array.isArray(body)) {
      await recordClientError(usageKv(env), body, Date.now());
    }
  } catch (e) { /* swallow — never let telemetry error out */ }
  return json({ ok: true });
}

// A GET is harmless (health check); reading the log is the admin route, not here.
export async function onRequestGet() { return json({ ok: true }); }
