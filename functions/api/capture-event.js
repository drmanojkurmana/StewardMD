/* StewardMD — Screen recording ban & daily screenshot cap telemetry/admin API.
 *
 *   GET  /api/capture-event?mode=config                              (public, non-PII)
 *     -> { ok, enabled, limits: { prep: 20, other: 10 } }
 *
 *   GET  /api/capture-event?mode=myconfig                            (signed-in user)
 *     -> { ok, enabled, limits, permission, counts }  (own admin-granted permission + today's counts)
 *
 *   POST /api/capture-event   { action: "set_ban", enabled: bool }   (owner only)
 *   POST /api/capture-event   { action: "set_permission", email|uid, unlimited?, prepLimit?, otherLimit? } (owner only)
 *   POST /api/capture-event   { action: "remove_permission", email|uid } (owner only)
 *   GET  /api/capture-event?mode=permissions                         (owner only) -> { ok, permissions: [...] }
 *
 *   POST /api/capture-event   { kind: "screenshot" | "recording", module: "prep" | "other" } (signed-in user)
 *     -> { ok, day, screenshots, screenshotsPrep, screenshotsOther, recordings, limits, permission, flagged, banEnabled }
 *
 *   GET  /api/capture-event?day=YYYY-MM-DD                           (owner only)
 *     -> { ok, day, limits, banEnabled, totalUsers, flaggedCount, users: [...] }
 *
 * Daily screenshot allowance (owner 2026-12-23): 20/day in PrepNucleus, 10/day in other modules.
 * Admins can grant a user permission (unlimited, or custom per-module limits) from the admin console.
 *
 * Privacy: stores ONLY per-user daily counters (uid, email/name if present, counts, last timestamp).
 * Never captures or stores screen content, URLs, or patient data.
 */
import { identify } from "../_usage.js";
import { ownerOK } from "../_adminauth.js";

export const DAILY_SCREENSHOT_LIMIT = 20; // PrepNucleus allowance (kept name for existing imports/tests)
export const SCREENSHOT_LIMITS = { prep: 20, other: 10 };
const BAN_KEY = "capture:ban:cfg";
const PERM_IDX_KEY = "capture:perm:idx";
const TTL_SECONDS = 35 * 24 * 3600;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const json = (obj, status = 200, cache = "no-store") => new Response(JSON.stringify(obj), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": cache },
});

function todayUtc() { return new Date().toISOString().slice(0, 10); }
function validDay(raw) { const s = String(raw || "").trim(); return DAY_RE.test(s) ? s : todayUtc(); }
function storeOf(env) { return (env && (env.MAIK_KV || env.UPDATES_KV || env.GHIS_KV)) || null; }

async function getBanEnabled(kv) {
  if (!kv) return true; // default ON when KV is unset
  try {
    const cfg = await kv.get(BAN_KEY, "json");
    if (cfg && typeof cfg.enabled === "boolean") return cfg.enabled;
  } catch (_) {}
  return true;
}

function permKey(id) { return `capture:perm:${String(id).trim().toLowerCase().slice(0, 160)}`; }
async function getPermission(kv, ids) {
  if (!kv) return null;
  for (const id of ids || []) {
    if (!id) continue;
    try { const p = await kv.get(permKey(id), "json"); if (p && typeof p === "object") return p; } catch (_) {}
  }
  return null;
}
function effectiveLimits(perm) {
  if (perm && perm.unlimited) return { prep: Infinity, other: Infinity };
  const n = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : d);
  return {
    prep: perm && perm.prepLimit != null ? n(perm.prepLimit, SCREENSHOT_LIMITS.prep) : SCREENSHOT_LIMITS.prep,
    other: perm && perm.otherLimit != null ? n(perm.otherLimit, SCREENSHOT_LIMITS.other) : SCREENSHOT_LIMITS.other,
  };
}
const pubLimits = (lim) => ({ prep: lim.prep === Infinity ? null : lim.prep, other: lim.other === Infinity ? null : lim.other });
const pubPerm = (perm) => perm ? { unlimited: !!perm.unlimited, prepLimit: perm.prepLimit ?? null, otherLimit: perm.otherLimit ?? null, note: perm.note || null, updatedAt: perm.updatedAt || null } : null;

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => null);
  const kv = storeOf(env);

  // Owner-only app-wide ON/OFF switch for debugging.
  if (body && body.action === "set_ban") {
    if (!(await ownerOK(request, env))) return json({ error: "unauthorized" }, 401);
    const enabled = !!body.enabled;
    const updatedAt = new Date().toISOString();
    if (kv) await kv.put(BAN_KEY, JSON.stringify({ enabled, updatedAt }));
    return json({ ok: true, enabled, dailyScreenshotLimit: DAILY_SCREENSHOT_LIMIT, limits: SCREENSHOT_LIMITS, updatedAt });
  }

  // Owner-only per-user screenshot permission, granted from the admin console.
  if (body && (body.action === "set_permission" || body.action === "remove_permission")) {
    if (!(await ownerOK(request, env))) return json({ error: "unauthorized" }, 401);
    const id = String(body.email || body.uid || "").trim().toLowerCase();
    if (!id || id.length > 160) return json({ error: "email_or_uid_required" }, 400);
    if (!kv) return json({ error: "store_unavailable" }, 503);
    let idx = [];
    try { const parsed = await kv.get(PERM_IDX_KEY, "json"); if (Array.isArray(parsed)) idx = parsed; } catch (_) {}
    if (body.action === "remove_permission") {
      if (kv.delete) await kv.delete(permKey(id));
      idx = idx.filter((x) => x !== id);
      await kv.put(PERM_IDX_KEY, JSON.stringify(idx));
      return json({ ok: true, removed: id });
    }
    const lim = (v) => (v == null || v === "" ? null : Math.max(0, Math.min(100000, Math.floor(Number(v)) || 0)));
    const perm = {
      id, email: body.email ? String(body.email).trim().toLowerCase() : null, uid: body.uid ? String(body.uid).trim() : null,
      unlimited: !!body.unlimited, prepLimit: lim(body.prepLimit), otherLimit: lim(body.otherLimit),
      note: body.note ? String(body.note).slice(0, 200) : null, updatedAt: new Date().toISOString(),
    };
    await kv.put(permKey(id), JSON.stringify(perm));
    if (!idx.includes(id) && idx.length < 5000) { idx.push(id); await kv.put(PERM_IDX_KEY, JSON.stringify(idx)); }
    return json({ ok: true, permission: { ...pubPerm(perm), id } });
  }

  const who = await identify(request, env).catch(() => null);
  if (!who || who.guest || !who.id) return json({ error: "auth_required" }, 401);

  const kind = body && (body.kind === "recording" ? "recording" : body.kind === "screenshot" ? "screenshot" : "");
  if (!kind) return json({ error: "invalid_kind" }, 400);

  const day = todayUtc();
  const banEnabled = await getBanEnabled(kv);
  const mod = body && body.module === "prep" ? "prep" : "other";
  const perm = await getPermission(kv, [who.email, who.accountEmail, who.id]);
  const limits = effectiveLimits(perm);
  if (!kv) return json({ ok: true, day, screenshots: 0, screenshotsPrep: 0, screenshotsOther: 0, recordings: 0, limit: DAILY_SCREENSHOT_LIMIT, limits: pubLimits(limits), permission: pubPerm(perm), flagged: false, banEnabled });

  const uid = String(who.id).slice(0, 128);
  const key = `capture:${day}:${uid}`;
  let cur = null;
  try { cur = await kv.get(key, "json"); } catch (_) { cur = null; }
  const rec = {
    uid,
    email: who.email || who.accountEmail || (cur && cur.email) || null,
    name: who.name || (cur && cur.name) || null,
    screenshots: Number((cur && cur.screenshots) || 0) + (kind === "screenshot" ? 1 : 0),
    screenshotsPrep: Number((cur && cur.screenshotsPrep) || 0) + (kind === "screenshot" && mod === "prep" ? 1 : 0),
    screenshotsOther: Number((cur && cur.screenshotsOther) || 0) + (kind === "screenshot" && mod === "other" ? 1 : 0),
    recordings: Number((cur && cur.recordings) || 0) + (kind === "recording" ? 1 : 0),
    lastAt: new Date().toISOString(),
  };
  rec.flagged = rec.screenshotsPrep > limits.prep || rec.screenshotsOther > limits.other || rec.recordings > 0;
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
        limit: DAILY_SCREENSHOT_LIMIT, limits: pubLimits(limits),
        screenshotsPrep: rec.screenshotsPrep, screenshotsOther: rec.screenshotsOther,
      }),
    }).catch(() => {});
  }

  return json({
    ok: true,
    day,
    screenshots: rec.screenshots,
    screenshotsPrep: rec.screenshotsPrep,
    screenshotsOther: rec.screenshotsOther,
    recordings: rec.recordings,
    limit: DAILY_SCREENSHOT_LIMIT,
    limits: pubLimits(limits),
    permission: pubPerm(perm),
    flagged: rec.flagged,
    banEnabled,
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const kv = storeOf(env);

  // Public non-PII switch read so the app knows whether capture ban is ON or in debug OFF mode.
  if (url.searchParams.get("mode") === "config") {
    const enabled = await getBanEnabled(kv);
    return json({ ok: true, enabled, dailyScreenshotLimit: DAILY_SCREENSHOT_LIMIT, limits: SCREENSHOT_LIMITS }, 200, "public, max-age=30");
  }

  // Signed-in user's own permission + today's counts, so the app can apply the allowance.
  if (url.searchParams.get("mode") === "myconfig") {
    const who = await identify(request, env).catch(() => null);
    if (!who || who.guest || !who.id) return json({ error: "auth_required" }, 401);
    const enabled = await getBanEnabled(kv);
    const perm = await getPermission(kv, [who.email, who.accountEmail, who.id]);
    const limits = effectiveLimits(perm);
    let counts = { prep: 0, other: 0, recordings: 0 };
    if (kv) {
      try {
        const r = await kv.get(`capture:${todayUtc()}:${String(who.id).slice(0, 128)}`, "json");
        if (r) counts = { prep: Number(r.screenshotsPrep || 0), other: Number(r.screenshotsOther || 0), recordings: Number(r.recordings || 0) };
      } catch (_) {}
    }
    return json({ ok: true, enabled, limits: pubLimits(limits), permission: pubPerm(perm), counts });
  }

  if (url.searchParams.get("mode") === "permissions") {
    if (!(await ownerOK(request, env))) return json({ error: "unauthorized" }, 401);
    const permissions = [];
    if (kv) {
      let idx = [];
      try { const parsed = await kv.get(PERM_IDX_KEY, "json"); if (Array.isArray(parsed)) idx = parsed; } catch (_) {}
      for (const id of idx.slice(0, 500)) {
        try { const perm = await kv.get(permKey(id), "json"); if (perm) permissions.push({ ...pubPerm(perm), id, email: perm.email || null, uid: perm.uid || null }); } catch (_) {}
      }
    }
    return json({ ok: true, limits: SCREENSHOT_LIMITS, permissions });
  }

  if (!(await ownerOK(request, env))) return json({ error: "unauthorized" }, 401);
  const day = validDay(url.searchParams.get("day"));
  const banEnabled = await getBanEnabled(kv);
  if (!kv) return json({ ok: true, day, limit: DAILY_SCREENSHOT_LIMIT, limits: SCREENSHOT_LIMITS, banEnabled, totalUsers: 0, flaggedCount: 0, users: [] });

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
          screenshotsPrep: Number(r.screenshotsPrep || 0),
          screenshotsOther: Number(r.screenshotsOther || 0),
          permission: pubPerm(await getPermission(kv, [r.email, r.uid || uid])),
          recordings: Number(r.recordings || 0),
          flagged: !!r.flagged,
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
  return json({ ok: true, day, limit: DAILY_SCREENSHOT_LIMIT, limits: SCREENSHOT_LIMITS, banEnabled, totalUsers: users.length, flaggedCount, users });
}
