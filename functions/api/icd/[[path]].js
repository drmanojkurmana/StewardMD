/* StewardMD — ICD Search API (Cloudflare Pages Function).
 *
 * Public, READ-ONLY, non-PHI reference data (WHO ICD-10 + ICD-11 disease codes/titles, sourced
 * from public WHO/CMS releases - see scripts/icd/README.md). Mirrors functions/api/schemes/
 * exactly: same auth gate, same fail-safe contract, same shape.
 *
 * Backed by Cloudflare D1 (binding ICD_DB, "stewardmd-icd"). FAIL-SAFE: any DB/binding error
 * returns 200 with an empty result + {error:"unavailable"} - never a 5xx.
 *
 * Routes (GET only):
 *   /api/icd/search?q=&system=&limit=   -> { results:[{id,system,code,title,chapter,is_leaf}] }
 *   /api/icd/code/<id>                  -> the single code row + scheme_packages[] (government
 *                                          scheme packages applicable to this code, exact +
 *                                          children; [] when none/unmapped), or 404
 */
import * as repo from "../../_icd_repo.js";
import * as schemesRepo from "../../_schemes_repo.js";
import { cfAccessEmail, verifiedClaimsFor } from "../../_fbauth.js";
import { verifyAppCheck } from "../../_appcheck.js";
import { tokenMatch } from "../../_adminauth.js";
import { liveStaffSession } from "../../_opd_org_store.js";

const json = (obj, opts) => {
  opts = opts || {};
  return new Response(JSON.stringify(obj), {
    status: opts.status || 200,
    headers: { "Content-Type": "application/json", "Cache-Control": opts.cache || "no-store" },
  });
};
const PUB_CACHE = "public, max-age=3600"; // static WHO/CMS reference data - safe to cache longer than scheme rates

// Same coarse app gate as functions/api/schemes/[[path]].js, plus hospital staff: wardsynq.com has no App Check.
async function authorise(request, env) {
  if (await cfAccessEmail(request, env)) return true;
  const tok = request.headers.get("X-App-Token");
  if (tokenMatch(tok || "", env.GHIS_APP_TOKEN)) return true;
  const claims = await verifiedClaimsFor(request, env).catch(() => null);
  if (claims && claims.sub) return true;
  if (await verifyAppCheck(request, env).catch(() => null)) return true;
  const staff = env.QUEUE_STAFF_ENABLED === "1" && request.headers.get("X-Staff-Token");
  const ss = staff ? await liveStaffSession(env, staff, Date.now()).catch(() => null) : null; // revoked, disabled or owing two-step = no session
  if (ss && ss.member && ss.member.active && !ss.mfaSetupOnly) return true;
  return false; // Origin (incl. empty) never authorizes: any HTTP client can forge/omit it
}

function validQuery(raw) {
  const q = String(raw || "").trim();
  return (q.length >= 2 && q.length <= 80) ? q : "";
}

async function safeRead(request, env, empty, fn) {
  if (!(await authorise(request, env)) || !repo.hasDb(env)) return Object.assign({}, empty, { error: "unavailable" });
  try { return await fn(); } catch (e) { return Object.assign({}, empty, { error: "unavailable" }); }
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, { status: 405 });

  const url = new URL(request.url);
  const parts = Array.isArray(params.path) ? params.path.filter(Boolean) : (params.path ? [params.path] : []);
  const head = parts[0] || "";

  if (head === "search" && !parts[1]) {
    const q = validQuery(url.searchParams.get("q"));
    if (!q) return json({ error: "query_too_short" }, { status: 400 });
    const system = repo.normSystem(url.searchParams.get("system"));
    const limit = repo.clampLimit(url.searchParams.get("limit"));
    const body = await safeRead(request, env, { results: [] }, async () => ({ results: await repo.searchCodes(env, { q, system, limit }) }));
    return json(body, { cache: body.error ? "no-store" : PUB_CACHE });
  }

  if (head === "code" && parts[1]) {
    let status = 200;
    // icd_codes.id is "icd10:<code>" / "icd11:<code>" - it contains a colon, so the client always
    // encodeURIComponent()s it before building the URL. Cloudflare's [[path]] catch-all does NOT
    // decode individual path segments, so parts[1] arrives here still literally "icd10%3AE11.9" -
    // decode it before querying D1, where the stored id has a real colon.
    let id = parts[1];
    try { id = decodeURIComponent(id); } catch (e) {}
    const body = await safeRead(request, env, {}, async () => {
      const row = await repo.getCodeById(env, id);
      if (!row) { status = 404; return { error: "not_found" }; }
      // Bidirectional crosswalk: scheme packages applicable to this ICD code.
      // GOVSCHEMES_DB is a separate D1 binding; absent/error degrades to []
      // (the code detail itself must never fail because schemes are down).
      let schemePackages = [];
      try {
        schemePackages = await schemesRepo.searchPackagesByIcd(env, { code: row.code, system: row.system, limit: 40 });
      } catch (e) { schemePackages = []; }
      return Object.assign({}, row, { scheme_packages: schemePackages });
    });
    return json(body, { status, cache: (status === 200 && !body.error) ? PUB_CACHE : "no-store" });
  }

  return json({ error: "not_found" }, { status: 404 });
}
