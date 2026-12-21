/* StewardMD — Screen recording ban & daily screenshot cap telemetry/admin API.
 *
 *   POST /api/capture-event   { kind: "screenshot" | "recording" }   (signed-in user)
 *     -> { ok, day, screenshots, recordings, limit: 20, flagged }
 *
 *   GET  /api/capture-event?day=YYYY-MM-DD                           (owner only)
 *     -> { ok, day, limit: 20, totalUsers, flaggedCount, users: [...] }
 *
 * Privacy: stores ONLY per-user daily counters (uid, email/name if present, counts, last timestamp).
 * Never captures or stores screen content, URLs, or patient data.
 */
import { identify } from "../_usage.js";
import { ownerOK } from "../_adminauth.js";

export const DAILY_SCREENSHOT_LIMIT = 20;
const TTL_SECONDS = 35 * 24 * 3600;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

function todayUtc() { return new Date().toISOString().slice(0, 10); }
function validDay(raw) { const s = String(raw || "").trim(); return DAY_RE.test(s) ? s : todayUtc(); }
function storeOf(env) { return (env && (env.MAIK_KV || env.UPDATES_KV || env.GHIS_KV)) || null; }

export async function onRequestPost({ request, env }) {
  const who = await identify(request, env).catch(() => null);
  if (!who || who.guest || !who.id) return json({ error: "auth_required" }, 401);

  const body = await request.json().catch(() => null);
  const kind = body && (body.kind === "recording" ? "recording" : body.kind === "screenshot" ? "screenshot" : "");
  if (!kind) return json({ error: "invalid_kind" }, 400);

  const kv = storeOf(env);
  const day = todayUtc();
  if (!kv) return json({ ok: true, day, screenshots: 0, recordings: 0, limit: DAILY_SCREENSHOT_LIMIT, flagged: false });

  const uid = String(who.id).slice(0, 128);
  const key = `capture:${day}:${uid}`;
  let cur = null;
  try { cur = await kv.get(key, "json"); } catch (_) { cur = null; }
  const rec = {
    uid,
    email: who.email || who.accountEmail || (cur && cur.email) || null,
    name: who.name || (cur && cur.name) || null,
    screenshots: Number((cur && cur.screenshots) || 0) + (kind === "screenshot" ? 1 : 0),
    recordings: Number((cur && cur.recordings) || 0) + (kind === "recording" ? 1 : 0),
    lastAt: new Date().toISOString(),
  };
  rec.flagged = rec.screenshots > DAILY_SCREENSHOT_LIMIT || rec.recordings > 0;
  await kv.put(key, JSON.stringify(rec), { expirationTtl: TTL_SECONDS });

  // Maintain daily index of active user IDs for the admin console.
  const idxKey = `capture:idx:${day}`;
  let idx = [];
  try { const parsed = await kv.get(idxKey, "json"); if (Array.isArray(parsed)) idx = parsed; } catch (_) {}
  if (!idx.includes(uid) && idx.length < 5000) {
    idx.push(uid);
    await kv.put(idxKey, JSON.stringify(idx), { expirationTtl: TTL_SECONDS });
  }

  // Fire one webhook alert per user per day when newly flagged.
  const wasFlagged = !!(cur && cur.flagged);
  if (rec.flagged && !wasFlagged && env.ALERT_WEBHOOK_URL) {
    await fetch(env.ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: kind === "recording" ? "capture_recording_banned" : "capture_screenshot_limit_exceeded",
        day,
        uid,
        screenshots: rec.screenshots,
        recordings: rec.recordings,
        limit: DAILY_SCREENSHOT_LIMIT,
      }),
    }).catch(() => {});
  }

  return json({
    ok: true,
    day,
    screenshots: rec.screenshots,
    recordings: rec.recordings,
    limit: DAILY_SCREENSHOT_LIMIT,
    flagged: rec.flagged,
  });
}

export async function onRequestGet({ request, env }) {
  if (!(await ownerOK(request, env))) return json({ error: "unauthorized" }, 401);
  const url = new URL(request.url);
  const day = validDay(url.searchParams.get("day"));
  const kv = storeOf(env);
  if (!kv) return json({ ok: true, day, limit: DAILY_SCREENSHOT_LIMIT, totalUsers: 0, flaggedCount: 0, users: [] });

  let idx = [];
  try { const parsed = await kv.get(`capture:idx:${day}`, "json"); if (Array.isArray(parsed)) idx = parsed; } catch (_) {}

  const users = [];
  for (const uid of idx.slice(0, 500)) {
    try {
      const r = await kv.get(`capture:${day}:${uid}`, "json");
      if (r && typeof r === "object") {
        users.push({
          uid: r.uid || uid,
          email: r.email || null,
          name: r.name || null,
          screenshots: Number(r.screenshots || 0),
          recordings: Number(r.recordings || 0),
          flagged: !!(r.flagged || Number(r.screenshots || 0) > DAILY_SCREENSHOT_LIMIT || Number(r.recordings || 0) > 0),
          lastAt: r.lastAt || null,
        });
      }
    } catch (_) {}
  }

  users.sort((a, b) => {
    if (a.flagged !== b.flagged) return a.flagged ? -1 : 1;
    if (b.screenshots !== a.screenshots) return b.screenshots - a.screenshots;
    return b.recordings - a.recordings;
  });

  const flaggedCount = users.filter((u) => u.flagged).length;
  return json({ ok: true, day, limit: DAILY_SCREENSHOT_LIMIT, totalUsers: users.length, flaggedCount, users });
}
