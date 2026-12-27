/* One rule for which modules an account may open (owner 2026-12-19: "based on subscription available to user or not
 * it should allow to open that module ... subscriptions are not active, will be active after payments and roll out
 * to public").
 *
 * The app's one sign-in (smd-sso.js) asks GET /api/access, and the bank route asks moduleAccess() before it serves a
 * module's own files from R2 (app/<module>/...). Both read THIS file, so turning subscriptions on is one switch:
 *
 *   MODULE_SUBSCRIPTIONS_LIVE = "1"   (env var, or KV billing:cfg flags, which wins and needs no redeploy)
 *
 * While it is off (today) every signed-in account holds every module and nothing here changes a response.
 * When it is on, a "pro" module needs a Pro entitlement (functions/_entitlement.js requirePro: verified free week,
 * paid plan, owner), and a refusal is the same 402 needsProBody() every Pro feature answers, so the app shows the
 * right explainer (verify vs subscribe). Per-plan module lists can later replace planHolds() without touching callers.
 * Identity is always the verified Firebase token (identify / verifiedClaimsFor); nothing the app sends is trusted.
 */
import { cfgFlag, warmBillingCfg } from "./_billingcfg.js";
import { requirePro } from "./_entitlement.js";

// Same ids as smd-sso.js MODULES. bank: app/<prefix> folders that belong to the module.
export const MODULES = {
  anatomotion: { name: "AnatoMotion", plan: "pro", bank: ["anatomotion/"] },
  clinix: { name: "CliniX", plan: "pro", bank: ["clinix/"] },
  prep: { name: "PrepNucleus", plan: "pro", bank: ["prep/"] },
  narke: { name: "Anaesthetica", plan: "pro", bank: [] },
  tokos: { name: "Tokos", plan: "pro", bank: ["tokos/"] },
  otos: { name: "Otós", plan: "free", bank: [] },
  neuron: { name: "Neûron", plan: "free", bank: [] },
  psyche: { name: "Psychē", plan: "free", bank: [] },
  osteon: { name: "Ostéon", plan: "free", bank: [] },
  endolab: { name: "EndoVision", plan: "pro", bank: [] },
  kardiox: { name: "KardiQ X", plan: "pro", bank: ["kardia/", "assets/kardiox-learn/"] },
  kxlearn: { name: "Learn ECG", plan: "pro", bank: [] },
  kardia: { name: "KardiQ X", plan: "pro", bank: [] },
  ophthalmos: { name: "Ophthalmos", plan: "pro", bank: ["ophthalmos/"] },
  atlas: { name: "RadioAnatome", plan: "pro", bank: [] },
  surgx: { name: "SURGX", plan: "pro", bank: ["surgx/"] },
  thorex: { name: "ThoreX", plan: "pro", bank: [] },
  sknx: { name: "SknX", plan: "pro", bank: [] },
  retinalscan: { name: "FundX", plan: "pro", bank: [] },
  pglog: { name: "PG Logbook", plan: "pro", bank: [] },
  cme: { name: "CME", plan: "pro", bank: [] },
  research: { name: "ResearchMD", plan: "pro", bank: [] },
};

export function subscriptionsLive(env) {
  return String(cfgFlag(env, "MODULE_SUBSCRIPTIONS_LIVE")) === "1";
}

/* moduleForBankPath("app/anatomotion/upper-limb.1234abcd.bin.gz") -> "anatomotion"; null for anything else. */
export function moduleForBankPath(p) {
  const m = /^app\/(.+)$/.exec(String(p || ""));
  if (!m) return null;
  for (const id of Object.keys(MODULES)) {
    for (const pre of MODULES[id].bank) if (m[1].indexOf(pre) === 0) return id;
  }
  return null;
}

async function planHolds(env, request, plan) {
  if (plan === "free") return { ok: true };
  return requirePro(env, request);   // { ok, reason, verified, pendingReview }
}

/* moduleAccess(env, request, moduleId) -> { ok, live, reason?, gate? }. Unknown module ids are open. */
export async function moduleAccess(env, request, moduleId) {
  try { await warmBillingCfg(env && env.MAIK_KV); } catch (e) {}
  const live = subscriptionsLive(env);
  const mod = MODULES[moduleId];
  if (!live || !mod) return { ok: true, live };
  const gate = await planHolds(env, request, mod.plan);
  return gate && gate.ok ? { ok: true, live } : { ok: false, live, reason: (gate && gate.reason) || "none", gate };
}

/* accessMap(env, request) -> { subscriptionsLive, modules: { id: true|false } } for GET /api/access. One entitlement
 * read for the whole map. */
export async function accessMap(env, request) {
  try { await warmBillingCfg(env && env.MAIK_KV); } catch (e) {}
  const live = subscriptionsLive(env);
  const out = {};
  let pro = null;
  for (const id of Object.keys(MODULES)) {
    if (!live || MODULES[id].plan === "free") { out[id] = true; continue; }
    if (!pro) pro = await planHolds(env, request, "pro");
    out[id] = !!(pro && pro.ok);
  }
  return { subscriptionsLive: live, modules: out, reason: pro && !pro.ok ? (pro.reason || "none") : null };
}
