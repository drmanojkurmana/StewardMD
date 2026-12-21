/* /api/prep/flag - students report a PrepNucleus question as wrong or unclear (plan: vault/plans/PrepNucleus.md 5.2).
 *
 * POST { itemId, subject, module, reason }   signed-in users only (identify: Firebase or Cloudflare Access).
 *   reason: wrong-key | unclear | outdated | typo | other
 *   One report per user per item counts (a second report of the same item by the same user changes nothing).
 *   At most 60 reports per user per day. Stores KV prep:flag:<itemId> = { n, reasons, subject, module, first, last }
 *   and bumps the D1 day counter prep.flag.<subject> (functions/_counters.js) for the Review Desk.
 * GET ?top=1   editors only (owners and registered signers, functions/_prepfix.js): the most-reported items, for the Review Desk.
 * GET ?hidden=1   public: ids of items hidden from every student after HIDE_AT separate reports (plan 11: auto-hide).
 *   The server never sees attempt counts, so the plan's "3% of attempts" is approximated as 3 separate reporters.
 *   KV prep:hidden = { <itemId>: <ts> }. The app fetches it at most every 6 hours and leaves those items out.
 * DELETE { itemId }   editors only: restore an item (drops it from prep:hidden and clears its report record).
 *
 * No question text is accepted. The Report-reason sheet may add a short note (at most 500 chars,
 * control characters stripped) plus the item type and app version; only the latest note is kept
 * on the record for the Review Desk. Older clients send none of them. KV binding: UPDATES_KV
 * (falls back to MAIK_KV).
 */
import { identify } from "../../_fbauth.js";
import { requireAppCheck } from "../../_appcheck.js";
import { isEditor } from "../../_prepfix.js";
import { bump } from "../../_counters.js";

export const REASONS = ["wrong-key", "unclear", "outdated", "typo", "other", "wrong-fact", "wrong-answer", "image-problem", "offensive"];
const TYPES = ["question", "lesson", "pearl", "kb", "card"];
const ID_RE = /^[a-z0-9-]{4,80}$/i;
const SLUG_RE = /^[a-z0-9-]{2,80}$/;
const DAILY_CAP = 60;
export const HIDE_AT = 3;
const HIDDEN_KEY = "prep:hidden";
const KEEP_S = 180 * 86400;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const kvOf = (env) => (env && (env.UPDATES_KV || env.MAIK_KV)) || null;
const istDay = (t) => new Date((t || Date.now()) + 5.5 * 3600e3).toISOString().slice(0, 10);

export async function onRequestPost({ request, env }) {
  const acErr = await requireAppCheck(request, env);
  if (acErr) return acErr;
  const who = await identify(request, env);
  if (!who) return json({ error: "sign-in-required" }, 401);
  const kv = kvOf(env);
  if (!kv) return json({ error: "not-configured" }, 503);
  let b = {}; try { b = (await request.json()) || {}; } catch (e) {}
  const itemId = String(b.itemId || ""), subject = String(b.subject || ""), mod = String(b.module || ""), reason = String(b.reason || "");
  if (!ID_RE.test(itemId) || !SLUG_RE.test(subject) || !SLUG_RE.test(mod) || REASONS.indexOf(reason) < 0) return json({ error: "bad-request" }, 400);
  /* Optional fields from the Report-reason sheet (older clients send none of them and work as
   * before): the item type, a short note (500 chars, control characters stripped) kept only on
   * the latest report for the Review Desk, and the app version that sent it. */
  const itemType = TYPES.indexOf(String(b.itemType || "")) >= 0 ? String(b.itemType) : "";
  const note = String(b.text || "").replace(/[<>\u0000-\u001f\u007f]/g, " ").trim().slice(0, 500);
  if (reason === "other" && b.text != null && !note) return json({ error: "bad-request" }, 400);
  const appVersion = String(b.appVersion || "").replace(/[<>\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);

  const now = Date.now(), day = istDay(now);
  const capKey = `prep:flagcap:${who}:${day}`;
  const used = Number(await kv.get(capKey)) || 0;
  if (used >= DAILY_CAP) return json({ error: "daily-limit" }, 429);
  const mine = `prep:flagu:${who}:${itemId}`;
  if (await kv.get(mine)) return json({ ok: true, counted: false });

  const key = `prep:flag:${itemId}`;
  let rec = null; try { rec = JSON.parse((await kv.get(key)) || "null"); } catch (e) { rec = null; }
  rec = rec && typeof rec === "object" ? rec : { n: 0, reasons: {}, subject, module: mod, first: now };
  rec.n = (rec.n || 0) + 1;
  rec.reasons[reason] = (rec.reasons[reason] || 0) + 1;
  rec.last = now;
  if (itemType) rec.itemType = itemType;
  if (note) rec.lastNote = note;
  if (appVersion) rec.lastApp = appVersion;
  await Promise.all([
    kv.put(key, JSON.stringify(rec), { expirationTtl: KEEP_S }),
    kv.put(mine, "1", { expirationTtl: KEEP_S }),
    kv.put(capKey, String(used + 1), { expirationTtl: 2 * 86400 }),
  ]);
  try { await bump(env, day, { ["prep.flag." + subject]: 1 }); } catch (e) {}
  if (rec.n === HIDE_AT) {
    let hid = {}; try { hid = JSON.parse((await kv.get(HIDDEN_KEY)) || "{}") || {}; } catch (e) { hid = {}; }
    hid[itemId] = now;
    await kv.put(HIDDEN_KEY, JSON.stringify(hid));
    const reasonsStr = Object.entries(rec.reasons || {}).map(([k, v]) => k + "x" + v).join(", ") || reason;
    const qKey = `prep:quality:${itemId}`;
    let qRec = null; try { qRec = JSON.parse((await kv.get(qKey)) || "null"); } catch (e) {}
    qRec = (qRec && typeof qRec === "object") ? qRec : {
      item_id: itemId,
      subject,
      module: mod,
      status: "requires_review",
      status_changed_at: new Date(now).toISOString(),
      history: []
    };
    qRec.status = "requires_review";
    qRec.status_changed_at = new Date(now).toISOString();
    qRec.history = Array.isArray(qRec.history) ? qRec.history : [];
    qRec.history.push({
      at: new Date(now).toISOString(),
      by: "prep-flag",
      action: "flagged",
      reason: `${rec.n} separate student reports (${reasonsStr})`,
      source: "student report"
    });
    await kv.put(qKey, JSON.stringify(qRec));
  }
  return json({ ok: true, counted: true, n: rec.n });
}

async function hiddenMap(kv) { try { return JSON.parse((kv && (await kv.get(HIDDEN_KEY))) || "{}") || {}; } catch (e) { return {}; } }

export async function onRequestGet({ request, env }) {
  if (new URL(request.url).searchParams.get("hidden") === "1") {
    const ids = Object.keys(await hiddenMap(kvOf(env))).sort();
    return new Response(JSON.stringify({ ids }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } });
  }
  if (!(await isEditor(request, env))) return json({ error: "forbidden" }, 403);
  const kv = kvOf(env);
  if (!kv || !kv.list) return json({ items: [] });
  const out = [];
  let cursor;
  for (let page = 0; page < 10; page++) {
    const r = await kv.list({ prefix: "prep:flag:", cursor });
    for (const k of r.keys || []) {
      let rec = null; try { rec = JSON.parse((await kv.get(k.name)) || "null"); } catch (e) {}
      if (rec) out.push({ itemId: k.name.slice("prep:flag:".length), ...rec });
    }
    if (r.list_complete || !r.cursor) break;
    cursor = r.cursor;
  }
  const hid = await hiddenMap(kv);
  out.sort((a, b) => (b.n || 0) - (a.n || 0) || (b.last || 0) - (a.last || 0));
  return json({ items: out.slice(0, 200).map((x) => (hid[x.itemId] ? { ...x, hidden: true } : x)) });
}

export async function onRequestDelete({ request, env }) {
  if (!(await isEditor(request, env))) return json({ error: "forbidden" }, 403);
  const kv = kvOf(env);
  if (!kv) return json({ error: "not-configured" }, 503);
  let b = {}; try { b = (await request.json()) || {}; } catch (e) {}
  const itemId = String(b.itemId || "");
  if (!ID_RE.test(itemId)) return json({ error: "bad-request" }, 400);
  const hid = await hiddenMap(kv);
  delete hid[itemId];
  await kv.put(HIDDEN_KEY, JSON.stringify(hid));
  if (kv.delete) await kv.delete(`prep:flag:${itemId}`);
  return json({ ok: true });
}
