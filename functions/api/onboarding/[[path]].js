/* /api/onboarding/* - first-run onboarding v2 (vault/plans/Onboarding-Conversion-v2.md).
 *
 *   GET  /api/onboarding/arm      -> { arm: "a"|"b"|"none", reason?, doneAt? }   sticky A/B arm (auth)
 *   POST /api/onboarding/save     -> { ok }   the doctor's onboarding answers into THEIR profile doc (auth)
 *   GET  /api/onboarding/proof?role=&speciality=&practice=&state=
 *                                 -> { kind: "testimonial", items } | { kind: "stat", ... } | { kind: "none" }
 *
 * No patient data is accepted anywhere: profilePatch() takes enumerations and two capped names only.
 * The arm is decided on the server so a reinstall or a second device cannot re-roll it. */
import { verifyFirebaseClaims } from "../../_fbauth.js";
import { getUserClaims } from "../../_fbadmin.js";
import { isOwnerClaims } from "../../_entitlement.js";
import { getEntitlement } from "../../_entitlements.js";
import { fsCommit, wUpdate } from "../../_fbfirestore.js";
import { usageKv } from "../../_usage.js";
import { enrol, markDone, profilePatch, matchTestimonials, stateStat } from "../../_onboard_v2.js";

const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// The verified ID token's claims (sub = uid, email for the owner check), or null.
async function tokenOf(request, env) {
  const h = request.headers.get("Authorization") || "";
  const tok = h.indexOf("Bearer ") === 0 ? h.slice(7) : "";
  if (!tok) return null;
  try { return await verifyFirebaseClaims(tok, env); } catch (e) { return null; }
}

export async function onRequest({ request, env, params }) {
  const seg = (params && params.path && params.path[0]) || "";
  const method = request.method;
  const store = usageKv(env);

  if (method === "GET" && seg === "proof") {
    const u = new URL(request.url), q = {
      role: u.searchParams.get("role") || "", speciality: u.searchParams.get("speciality") || "",
      practice: u.searchParams.get("practice") || "", state: u.searchParams.get("state") || "",
    };
    let list = [], counts = null;
    try { const raw = store && await store.get("ob2:testimonials"); list = raw ? JSON.parse(raw) : []; } catch (e) { list = []; }
    const items = matchTestimonials(list, q);
    if (items.length) return json({ kind: "testimonial", items });
    try { const raw = store && await store.get("ob2:statecount"); counts = raw ? JSON.parse(raw) : null; } catch (e) { counts = null; }
    const st = stateStat(counts, q.state, q.role);
    return json(st ? Object.assign({ kind: "stat" }, st) : { kind: "none" });
  }

  const tk = await tokenOf(request, env);
  const uid = tk && tk.sub;
  if (!uid) return json({ error: "signin-required" }, 401);

  if (method === "GET" && seg === "arm") {
    let claims = {};
    try { claims = (await getUserClaims(env, uid)) || {}; } catch (e) { claims = {}; }
    let owner = false, tier = null;
    try { owner = isOwnerClaims(env, tk); } catch (e) { owner = false; }
    try { const ent = await getEntitlement(env, uid); tier = ent && ent.tier; } catch (e) { tier = null; }
    const rec = await enrol(env, store, uid, Object.assign({}, claims, tier ? { tier } : {}), { owner });
    return json({ arm: rec.arm || "none", reason: rec.reason || null, doneAt: rec.doneAt || null, enrolledAt: rec.enrolledAt || null });
  }

  if (method === "POST" && seg === "save") {
    const body = await request.json().catch(() => ({}));
    const now = Date.now();
    const patch = profilePatch(body, now);
    if (!Object.keys(patch).length) return json({ ok: false, error: "empty" }, 400);
    try { await fsCommit(env, [wUpdate(env, "users/" + uid + "/profile/self", patch)]); }
    catch (e) { return json({ ok: false, error: "write-failed" }, 502); }
    if (body.done === true) await markDone(store, uid, now);
    return json({ ok: true });
  }

  return json({ error: "not-found" }, 404);
}
