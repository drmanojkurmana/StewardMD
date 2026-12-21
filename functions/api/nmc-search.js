/* StewardMD — Search the Indian Medical Register (Cloudflare Pages Function).
 * ---------------------------------------------------------------------------
 * DEPLOY PATH:  functions/api/nmc-search.js  ->  https://stewardmd.in/api/nmc-search
 *
 * GET /api/nmc-search?q=<name or reg no>[&type=name|reg]  (Authorization: Bearer <firebase idToken>)
 *   -> { results:[{name,regNo,council,year?,degree?,university?}], source:"nmc"|"register", mode }
 *
 * Searches the LIVE NMC register (nmc.org.in), falling back to the D1 mirror (binding stewardmd_nmc)
 * if the live service is down. Signed-in clinicians only (guests 401) — this proxies a public gov
 * endpoint, and gating avoids turning the Worker into an open proxy. Returns PUBLIC register data
 * only (no phone/email/Aadhaar/address); the same data anyone can search at nmc.org.in.
 */
import { identify } from "../_usage.js";
import { requireAppCheck } from "../_appcheck.js";
import { nmcQuery, looksLikeReg, regCore, normalizeResults } from "./_nmc.js";
import { hitLimit, clientIp } from "../_ratelimit.js";
import { usageKv } from "../_usage.js";

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function nmcSearch(body) {
  try { return await nmcQuery(body.registrationNo ? { regNo: body.registrationNo } : { name: body.name }); }
  catch (e) { return null; }   // down -> the offline mirror
}

async function d1Search(env, q, isReg) {
  const db = env.stewardmd_nmc;
  if (!db) return null;
  try {
    const rs = isReg
      ? await db.prepare("SELECT reg_no, name, council FROM doctors WHERE reg_core = ? LIMIT 25").bind(regCore(q)).all()
      : await db.prepare("SELECT reg_no, name, council FROM doctors WHERE name LIKE ? LIMIT 25").bind("%" + q.toUpperCase() + "%").all();
    const rows = (rs && rs.results) || [];
    return rows.map((r) => ({ registrationNo: r.reg_no, firstName: r.name, smcName: r.council }));
  } catch (e) { return null; }
}

export async function onRequest({ request, env, waitUntil }) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const acErr = await requireAppCheck(request, env);
  if (acErr) return acErr;
  // signed-in clinicians only — auth BEFORE input validation (uniform 401)
  const who = await identify(request, env).catch(() => null);
  if (!who || who.guest) return json({ error: "auth_required" }, 401);
  // This proxies a live government register: cap per account AND per IP so one signed-in (or
  // formerly anonymous) caller cannot turn it into a scraping proxy. 30/min is far above typing.
  const rlId = await hitLimit(usageKv(env), "nmc-search", who.id, 30, 60, waitUntil);
  if (!rlId.ok) return json({ error: "rate_limited" }, 429);
  const rlIp = await hitLimit(usageKv(env), "nmc-search-ip", clientIp(request) || "unknown", 60, 60, waitUntil);
  if (!rlIp.ok) return json({ error: "rate_limited" }, 429);
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
  if (q.length < 2) return json({ error: "query_too_short" }, 400);

  const typeParam = url.searchParams.get("type");
  const isReg = typeParam === "reg" ? true : typeParam === "name" ? false : looksLikeReg(q);

  let rows = await nmcSearch(isReg ? { registrationNo: regCore(q) } : { name: q });
  let source = "nmc";
  if (rows === null) { rows = await d1Search(env, q, isReg); source = "register"; }   // live down → offline mirror
  if (rows === null) return json({ error: "register_unavailable" }, 503);

  return json({ results: normalizeResults(rows.filter((r) => !(r && r.removed))).slice(0, 25), source, mode: isReg ? "reg" : "name" });
}
