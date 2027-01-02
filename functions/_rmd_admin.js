/* ResearchMD admin (owner, 2027-01-01): everything /admin shows and changes for ResearchMD.
 *   GET  /api/ai/admin/rmd-overview          switch, plan table and included tiers as they are live now
 *   GET  /api/ai/admin/rmd-user?uid=|email=  one account: plan, credits left, papers, MaiK Token wallet
 *   POST /api/ai/admin/rmd-user              {uid|email, action, plan?, days?, tokens?}
 * The switch, prices, paper credits and MaiK Tokens per plan are billing:cfg overrides written through
 * the existing POST /api/billing/admin/config (flags RMD_PLANS_ON, RMD_CREDITS_*, RMD_MT_*; prices
 * RMD_*_MONTHLY / RMD_THESIS_ONCE). Owner-gated by the caller (aiAdminAuthed). */
import { cfgFlag, cfgPrice } from "./_billingcfg.js";
import { researchPlanTable, includedTable, rmdPlansOn, warmRmdCfg, rmdSources, creditsLeft, thesisLeft,
  loadState, saveState, clearGrantCache, PAPER_OPEN_MS } from "./_research_plans.js";

export const RMD_ACTIONS = ["give_plan", "end_plan", "add_tokens", "reset_credits", "reset_preview"];

function kvOf(env) { return (env && (env.MAIK_KV || env.CASES_KV || env.GHIS_KV || env.UPDATES_KV)) || null; }
function walletKey(uid, email) { const e = String(email || "").trim().toLowerCase(); return e ? "em:" + e : "fb:" + uid; }

export async function rmdOverview(env) {
  await warmRmdCfg(env);
  const flag = cfgFlag(null, "RMD_PLANS_ON");
  return {
    ok: true,
    on: rmdPlansOn(env),
    source: flag != null && flag !== "" ? "admin" : "default",
    plans: researchPlanTable((k, d) => cfgPrice(env, k, d)),
    included: includedTable(),
  };
}

async function deps(d) {
  if (d) return d;
  const ent = await import("./_entitlements.js");
  const cr = await import("./_credits.js");
  return { getEntitlement: ent.getEntitlement, writeEntitlement: ent.writeEntitlement, recordTierPurchase: ent.recordTierPurchase,
    addTokens: cr.addTokens, getCredits: cr.getCredits, inrToMt: cr.inrToMt };
}

export async function rmdUserView(env, uid, email, d) {
  d = await deps(d);
  await warmRmdCfg(env);
  const now = Date.now();
  const ent = (await d.getEntitlement(env, uid, d)) || {};
  const st = await loadState(env, uid);
  const sources = rmdSources(ent, now, false);
  sources.forEach((s) => { st.seen[s.period] = 1; });
  const kv = kvOf(env);
  let walletMt = null;
  try { walletMt = kv ? d.inrToMt(await d.getCredits(kv, walletKey(uid, email))) : null; } catch (e) { walletMt = null; }
  return {
    ok: true, uid, email: email || null,
    plan: { rmdPlan: ent.rmdPlan || null, rmdPlanExp: +ent.rmdPlanExp || null, rmdThesisExp: +ent.rmdThesisExp || null, tier: ent.tier || null },
    holding: sources.map((s) => ({ id: s.id, plan: s.plan, label: s.label, credits: s.credits, creditsLeft: creditsLeft(s, st),
      thesisLeft: thesisLeft(s, st), mtPerPeriod: s.mt, periodEnd: s.periodEnd })),
    previewUsed: !!st.previewUsed,
    papers: Object.keys(st.papers).map((pid) => ({ projectId: pid, kind: st.papers[pid].kind, openUntil: st.papers[pid].ts + PAPER_OPEN_MS })),
    walletMt,
  };
}

/* One change to one account. Returns { ok, error? }. */
export async function rmdUserAction(env, uid, email, body, d) {
  d = await deps(d);
  const action = String((body && body.action) || "");
  if (RMD_ACTIONS.indexOf(action) < 0) return { ok: false, error: "bad-action" };
  const now = Date.now();
  if (action === "give_plan") {
    const plan = String(body.plan || "").toLowerCase();
    if (!researchPlanTable()[plan]) return { ok: false, error: "bad-plan" };
    const days = Math.round(+body.days);
    if (!(days >= 1 && days <= 730)) return { ok: false, error: "bad-days" };
    const rec = await d.recordTierPurchase(env, uid, "rmd:" + plan, { days }, d);
    if (!rec) return { ok: false, error: "record-failed" };
    await clearGrantCache(env, uid);
    return { ok: true };
  }
  if (action === "end_plan") {
    const which = String(body.plan || "");
    const patch = which === "thesis" ? { rmdThesisExp: now } : which === "monthly" ? { rmdPlanExp: now } : null;
    if (!patch) return { ok: false, error: "bad-plan" };
    await d.writeEntitlement(env, uid, patch, d);
    await clearGrantCache(env, uid);
    return { ok: true };
  }
  if (action === "add_tokens") {
    const mt = Math.round(+body.tokens);
    if (!(mt >= 1 && mt <= 100000000)) return { ok: false, error: "bad-tokens" };
    const kv = kvOf(env);
    if (!kv) return { ok: false, error: "no-store" };
    await d.addTokens(kv, walletKey(uid, email), mt);
    return { ok: true };
  }
  const st = await loadState(env, uid);
  if (action === "reset_credits") { st.used = {}; st.thesisUsed = {}; }
  if (action === "reset_preview") st.previewUsed = false;
  await saveState(env, uid, st);
  return { ok: true };
}
