/* functions/_ratelimit.js - fixed-window request counter on KV, keyed by an opaque hash.
 *
 * Used for the per-IP guest burst limit on /api/ai/explain + /research, the per-IP limit on
 * /api/maik-feedback, and the daily /figures cap. The raw IP / id never lands in a key (sha256hex).
 *
 * FAIL-OPEN by design: no store, a read error or a missing id all ALLOW. A limiter that can take the
 * clinical AI down when KV hiccups is worse than the abuse it guards against. The read gates; the
 * increment can be deferred with waitUntil so it adds no latency in front of an answer.
 * ponytail: KV read-modify-write, so a concurrent burst can under-count by a few. Fine for a burst
 * speed-bump; move to a Durable Object if an exact limit is ever needed.
 */
import { sha256hex } from "./_usage.js";

export function clientIp(request) {
  return (request && request.headers && (request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For"))) || "";
}

/* KV serves stale reads for up to a minute, so a burst sees an old count. This isolate's own tally is a floor under it. */
const LOCAL = new WeakMap();

/* Exact counter for the places a burst must not slip through (emailed codes, password reset): one atomic D1 upsert.
 * -> the count including this hit, or null when there is no database or it errors (the caller keeps its KV check). */
export async function atomicCount(env, key, windowSec, now) {
  const db = env && env.UPDATES_DB;
  if (!db || !db.prepare) return null;
  try {
    const t = Math.floor((now || Date.now()) / 1000), k = await sha256hex(key);
    await db.prepare("CREATE TABLE IF NOT EXISTS security_counter (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)").run();
    const row = await db.prepare("INSERT INTO security_counter (k, n, exp) VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET " +
      "n = CASE WHEN exp < ?3 THEN 1 ELSE n + 1 END, exp = CASE WHEN exp < ?3 THEN ?2 ELSE exp END RETURNING n").bind(k, t + windowSec, t).first();
    if (row && Math.random() < 0.01) await db.prepare("DELETE FROM security_counter WHERE exp < ?1").bind(t).run();
    return row ? Number(row.n) : null;
  } catch (e) { return null; }
}

/* Gives back a slot taken by atomicCount, for a send that never left. */
export async function atomicRelease(env, key) {
  const db = env && env.UPDATES_DB;
  if (!db || !db.prepare) return;
  try { await db.prepare("UPDATE security_counter SET n = n - 1 WHERE k = ?1 AND n > 0").bind(await sha256hex(key)).run(); } catch (e) {}
}

/* hitLimit, made exact when the database is bound. Keeps the KV check as the fallback. */
export async function strictLimit(env, store, bucket, id, limit, windowSec) {
  if (!id) return { ok: true };
  const n = await atomicCount(env, bucket + ":" + id, windowSec);
  if (n !== null) return { ok: n <= limit, used: n, limit };
  return hitLimit(store, bucket, id, limit, windowSec);
}

/* -> { ok, used, limit }. windowSec >= 60 (KV's minimum TTL). */
export async function hitLimit(store, bucket, id, limit, windowSec, waitUntil, now) {
  if (!store || !id || !(limit > 0)) return { ok: true };
  try {
    const win = Math.max(60, windowSec | 0);
    const slot = Math.floor((now || Date.now()) / 1000 / win);
    const key = "rl:" + bucket + ":" + (await sha256hex(id)) + ":" + slot;
    let mine = LOCAL.get(store);
    if (!mine) LOCAL.set(store, (mine = new Map()));
    const used = Math.max(Number(await store.get(key)) || 0, mine.get(key) || 0);
    if (used >= limit) return { ok: false, used, limit };
    if (mine.size > 5000) mine.clear();
    mine.set(key, used + 1);
    const put = () => store.put(key, String(used + 1), { expirationTtl: win + 60 });
    if (typeof waitUntil === "function") { try { waitUntil(put().catch(() => {})); } catch (e) {} }
    else await put();
    return { ok: true, used: used + 1, limit };
  } catch (e) { return { ok: true }; }
}
