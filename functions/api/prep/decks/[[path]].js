/* /api/prep/decks - PrepNucleus deck backup (client: prep-decks.js PREP_DECKS.backup). A student's own decks, one
 * encrypted blob per deck, so they come back on a new phone or after a reinstall once the student signs in.
 *
 * Same threat model as /api/prep/sync: the client encrypts with AES-GCM under HKDF(uid, salt, "prepnucleus-decks-v1");
 * the server keeps the blob and a per-user salt keyed by sha256("prep-decks|" + uid) (the uid is never stored). A leaked
 * database or backup is unreadable without the uids; the operator running this code is not kept out (it sees the uid).
 * What a blob holds (client side): the manifest, the questions, the flashcards and the facts not yet used (with the one
 * or two sentences each cites), never the source file, the rest of the page text or the images. Visible here: sizes,
 * update times, deck ids (gen_<sha12>, a hash), the uid hash.
 *
 *   GET            -> 200 { salt: <base64 32 bytes>, decks: [{ id, size, at }] } (the first GET creates the salt)
 *   GET    /<id>   -> 200 text/plain: the blob as base64; 404 none
 *   PUT    /<id>   body = base64 blob -> 200 { id, at }; 413 over 512 KB; 409 too-many (over 120 decks); 400 malformed
 *   DELETE /<id>   -> 200 { deleted: true }
 * Imported modules (imp_<sha12>, prep-import.js) also send X-Prep-Count (questions) and X-Prep-Created (ms) on PUT, and
 * live within IMP_MAX questions in the account and IMP_MONTH new questions a calendar month (IST): a new one pushes the
 * oldest imported decks out (row kept as gone, so it is not sent again). 429 month-limit, 409 older (it would push out a
 * newer deck), 410 removed (already pushed out), 413 too-many-questions.
 * Delete is everywhere (owner 2026-12-07): DELETE leaves a tombstone (gone = 2) that the list returns as
 * deleted: [{ id, at }], so every phone removes its copy. A PUT of a deleted id is 410 unless the deck was made after
 * the delete (X-Prep-Created > at: a PDF deck remade from the same file has the same id), which revives it.
 * Tombstones older than 180 days are dropped (a phone offline longer keeps its copy).
 * Base64 text, not octet-stream, for the native CapacitorHttp adapter (see the sync route). Bearer Firebase token
 * (401 otherwise). Binding PREP_ARENA_DB (503 without). Tables: prep-arena-worker/migrations/0004_prep_decks.sql.
 */
import { verifiedClaimsFor } from "../../../_fbauth.js";

export const DECK_BLOB_MAX = 524288;
export const DECKS_MAX = 120;
export const IMP_MAX = 500, IMP_MONTH = 500, TOMB_MS = 180 * 86400000;
const ID = /^(gen|imp)_[a-f0-9]{12}$/;
const ym = (now) => new Date(now + 19800000).toISOString().slice(0, 7);   // IST calendar month
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const b64 = (u) => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch (e) { return null; } };
const bytes = (x) => (x == null ? null : x instanceof Uint8Array ? x : new Uint8Array(x));
/* Second key ingredient (H-2). Off until PREP_DECK_KEY_SECRET (32+ characters) exists: then the signed-in student gets
 * HMAC(secret, uid) with the list, so a copy of the database plus a uid no longer opens a blob. Never rotate or remove
 * the secret once set: blobs sealed with it open only with it. Older app builds cannot read the new blobs. */
async function deckPepper(env, uid) {
  const secret = String((env && env.PREP_DECK_KEY_SECRET) || "");
  if (secret.length < 32) return null;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("prep-decks|" + uid))));
}
async function rowKey(uid) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("prep-decks|" + uid)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function handle(request, env, path, now = Date.now()) {
  const claims = await verifiedClaimsFor(request, env);
  if (!claims || !claims.sub) return json({ error: "sign-in-required" }, 401);
  const db = env && env.PREP_ARENA_DB;
  if (!db) return json({ error: "not-configured" }, 503);
  if (path && !ID.test(path)) return json({ error: "not-found" }, 404);
  const uh = await rowKey(claims.sub), method = request.method;

  if (method === "GET" && !path) {
    await db.prepare("INSERT OR IGNORE INTO prep_deck_keys (uh, salt) VALUES (?, ?)").bind(uh, crypto.getRandomValues(new Uint8Array(32)).buffer).run();
    const k = await db.prepare("SELECT salt FROM prep_deck_keys WHERE uh = ?").bind(uh).first();
    await db.prepare("DELETE FROM prep_decks WHERE uh = ? AND gone = 2 AND updated_at < ?").bind(uh, now - TOMB_MS).run();
    const r = ((await db.prepare("SELECT id, size, updated_at, gone FROM prep_decks WHERE uh = ? AND gone != 1 ORDER BY updated_at DESC").bind(uh).all()).results) || [];
    const pepper = await deckPepper(env, claims.sub);
    return json({ salt: b64(bytes(k.salt)), ...(pepper ? { pepper } : {}), decks: r.filter((x) => !x.gone).map((x) => ({ id: x.id, size: x.size, at: x.updated_at })),
      deleted: r.filter((x) => x.gone === 2).map((x) => ({ id: x.id, at: x.updated_at })) });
  }
  if (!path) return json({ error: "method-not-allowed" }, 405);

  if (method === "GET") {
    const row = await db.prepare("SELECT blob FROM prep_decks WHERE uh = ? AND id = ? AND gone = 0").bind(uh, path).first();
    if (!row) return json({ error: "not-found" }, 404);
    return new Response(b64(bytes(row.blob)), { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  }

  if (method === "PUT") {
    if (+request.headers.get("Content-Length") > Math.ceil(DECK_BLOB_MAX / 3) * 4 + 8) return json({ error: "too-large" }, 413);
    const text = (await request.text()).trim();
    if (text.length > Math.ceil(DECK_BLOB_MAX / 3) * 4) return json({ error: "too-large" }, 413);
    const blob = unb64(text);
    if (!blob || blob.length < 29) return json({ error: "bad-request" }, 400);
    if (blob.length > DECK_BLOB_MAX) return json({ error: "too-large" }, 413);
    const k = await db.prepare("SELECT 1 AS k FROM prep_deck_keys WHERE uh = ?").bind(uh).first();
    if (!k) return json({ error: "no-key" }, 409);   // GET the list first: it creates the salt the blob was sealed with
    let has = await db.prepare("SELECT gone, updated_at FROM prep_decks WHERE uh = ? AND id = ?").bind(uh, path).first();
    if (has && has.gone === 1) return json({ error: "removed" }, 410);
    if (has && has.gone === 2) {
      if (!(+request.headers.get("X-Prep-Created") > has.updated_at)) return json({ error: "deleted" }, 410);
      await db.prepare("DELETE FROM prep_decks WHERE uh = ? AND id = ?").bind(uh, path).run();   // made again after the delete
      has = null;
    }
    const imp = path.startsWith("imp_");
    let n = 0, created = 0;
    if (!has) {
      const c = await db.prepare("SELECT COUNT(*) AS n FROM prep_decks WHERE uh = ? AND gone = 0").bind(uh).first();
      if (c && c.n >= DECKS_MAX) return json({ error: "too-many" }, 409);
      if (imp) {
        n = Math.floor(+request.headers.get("X-Prep-Count")); created = Math.floor(+request.headers.get("X-Prep-Created")) || now;
        if (!(n >= 1)) return json({ error: "bad-request" }, 400);
        if (n > IMP_MAX) return json({ error: "too-many-questions", max: IMP_MAX }, 413);
        const mo = await db.prepare("SELECT used FROM prep_deck_month WHERE uh = ? AND ym = ?").bind(uh, ym(now)).first();
        const used = (mo && mo.used) || 0;
        if (used + n > IMP_MONTH) return json({ error: "month-limit", used, max: IMP_MONTH }, 429);
        // shortcut: no transaction; two phones importing in the same second can overshoot IMP_MAX once. Use db.batch if that matters.
        const live = ((await db.prepare("SELECT id, n, created_at FROM prep_decks WHERE uh = ? AND gone = 0 AND id LIKE 'imp_%' ORDER BY created_at ASC").bind(uh).all()).results) || [];
        let total = live.reduce((t, x) => t + x.n, 0);
        const out = [];
        for (const x of live) {
          if (total + n <= IMP_MAX) break;
          if (x.created_at > created) return json({ error: "older" }, 409);
          out.push(x.id); total -= x.n;
        }
        for (const id of out) await db.prepare("UPDATE prep_decks SET blob = X'', size = 0, n = 0, gone = 1, updated_at = ? WHERE uh = ? AND id = ?").bind(now, uh, id).run();
        await db.prepare("INSERT INTO prep_deck_month (uh, ym, used) VALUES (?, ?, ?) ON CONFLICT(uh, ym) DO UPDATE SET used = used + excluded.used").bind(uh, ym(now), n).run();
      }
    }
    // An update keeps the count and creation time it was first stored with (imported decks do not grow).
    await db.prepare("INSERT INTO prep_decks (uh, id, blob, size, updated_at, n, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(uh, id) DO UPDATE SET blob = excluded.blob, size = excluded.size, updated_at = excluded.updated_at")
      .bind(uh, path, blob.buffer, blob.length, now, n, created).run();
    return json({ id: path, at: now });
  }

  if (method === "DELETE") {
    // X'' in SQL: an empty blob bound as a value arrives as NULL on some drivers (NOT NULL column).
    await db.prepare("INSERT INTO prep_decks (uh, id, blob, size, updated_at, gone) VALUES (?, ?, X'', 0, ?, 2) ON CONFLICT(uh, id) DO UPDATE SET blob = X'', size = 0, n = 0, gone = 2, updated_at = excluded.updated_at")
      .bind(uh, path, now).run();
    return json({ deleted: true });
  }
  return json({ error: "method-not-allowed" }, 405);
}

export async function onRequest({ request, env, params }) {
  const path = [].concat((params && params.path) || []).map(String).join("/");
  try { return await handle(request, env, path); }
  catch (e) { return json({ error: "server-error" }, 500); }
}
