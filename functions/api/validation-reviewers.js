import { ownerOK } from "../_adminauth.js";
import { getReviewers, setReviewers, normEmail, validEmail } from "../_validation_reviewers.js";
/* Owner-only management of RadioAnatome validation reviewer emails.
 * Admin Console → Validation reviewers. GET lists, POST {action:"add"|"remove", email} edits. */
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

export async function onRequestGet({ request, env }) {
  if (!(await ownerOK(request, env).catch(() => false))) return json({ ok: false, error: "unauthorized" }, 401);
  return json({ ok: true, reviewers: await getReviewers(env) });
}

export async function onRequestPost({ request, env }) {
  if (!(await ownerOK(request, env).catch(() => false))) return json({ ok: false, error: "unauthorized" }, 401);
  let body = {};
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400); }
  const email = normEmail(body.email);
  if (!validEmail(email)) return json({ ok: false, error: "bad_email" }, 400);
  let list = await getReviewers(env);
  if (body.action === "add") { if (list.indexOf(email) < 0) list.push(email); }
  else if (body.action === "remove") { list = list.filter((e) => e !== email); }
  else return json({ ok: false, error: "bad_action" }, 400);
  const saved = await setReviewers(env, list);
  if (!saved) return json({ ok: false, error: "store_unavailable" }, 503);
  return json({ ok: true, reviewers: saved });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
