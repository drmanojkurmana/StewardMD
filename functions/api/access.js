/* GET /api/access -> { subscriptionsLive, modules: { <moduleId>: true|false }, reason }
 *
 * The app's one sign-in (smd-sso.js) asks this after every sign-in and keeps the answer per account, so every module
 * opens through one rule. Signed-in callers only (verified Firebase token); a guest gets 401 and the app keeps its
 * default (all modules open while subscriptions are off). The rule itself lives in functions/_module_access.js and is
 * the same one the bank route enforces on each module's files.
 */
import { identify } from "../_usage.js";
import { accessMap } from "../_module_access.js";

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

export async function onRequestGet({ request, env }) {
  const who = await identify(request, env);
  if (!who || who.guest) return json({ error: "sign-in-required" }, 401);
  try {
    return json(await accessMap(env, request));
  } catch (e) {
    // Never lock a doctor out because the entitlement read failed: the bank route still enforces on the files.
    return json({ subscriptionsLive: false, modules: {}, reason: "unavailable" });
  }
}
