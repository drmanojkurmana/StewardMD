// ResearchMD admin: live switch, per-plan credits/MaiK Tokens overrides, and one-account actions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setBillingCfg } from "../functions/_billingcfg.js";
import { rmdPlansOn, researchPlanTable, includedTable, rmdSources, rmdPurchasePatch } from "../functions/_research_plans.js";
import { rmdOverview, rmdUserView, rmdUserAction } from "../functions/_rmd_admin.js";

function kv() {
  const m = new Map();
  return { m, get: async (k, t) => { const v = m.has(k) ? m.get(k) : null; return t === "json" && v ? JSON.parse(v) : v; },
    put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
}
function fakeDeps(rec) {
  const wallet = {};
  return {
    rec, wallet,
    getEntitlement: async () => rec,
    writeEntitlement: async (env, uid, patch) => Object.assign(rec, patch),
    recordTierPurchase: async (env, uid, planKey, opts) => { const p = rmdPurchasePatch(rec, planKey, opts, Date.now()); Object.assign(rec, p); return p; },
    addTokens: async (store, id, mt) => { wallet[id] = (wallet[id] || 0) + mt; },
    getCredits: async (store, id) => (wallet[id] || 0) / 6000,
    inrToMt: (inr) => Math.round(inr * 6000),
  };
}

test("admin flag beats env for the switch, and blank falls back to env", async () => {
  const store = kv(); const env = { MAIK_KV: store, RMD_PLANS_ON: "0" };
  await setBillingCfg(store, { flags: { RMD_PLANS_ON: "1" } });
  assert.equal(rmdPlansOn(env), true);
  await setBillingCfg(store, { flags: { RMD_PLANS_ON: "0" } });
  assert.equal(rmdPlansOn({ RMD_PLANS_ON: "1" }), false);
  await setBillingCfg(store, { flags: { RMD_PLANS_ON: "" } });
  assert.equal(rmdPlansOn({ RMD_PLANS_ON: "1" }), true);
  assert.equal(rmdPlansOn({}), false);
});

test("credits and MaiK Tokens per plan and per included tier follow admin overrides", async () => {
  const store = kv();
  await setBillingCfg(store, { flags: { RMD_CREDITS_STARTER: "3", RMD_MT_PUBLISHER: "900000", RMD_MT_PRO: "0", RMD_CREDITS_ULTIMATE: "junk" } });
  const t = researchPlanTable();
  assert.equal(t.starter.credits, 3);
  assert.equal(t.publisher.mt, 900000);
  assert.equal(t.researcher.mt, 250000);            // untouched default
  const inc = includedTable();
  assert.equal(inc.pro.mt, 0);                       // 0 is a real value
  assert.equal(inc.ultimate.credits, 6);             // junk falls back
  assert.equal(rmdSources({ tier: "pro" }, Date.now(), false)[0].mt, 0);
  await setBillingCfg(store, { flags: { RMD_CREDITS_STARTER: "", RMD_MT_PUBLISHER: "", RMD_MT_PRO: "", RMD_CREDITS_ULTIMATE: "" } });
  assert.equal(researchPlanTable().starter.credits, 2);
});

test("overview reports the live state and where it comes from", async () => {
  const store = kv(); const env = { MAIK_KV: store };
  await setBillingCfg(store, { flags: { RMD_PLANS_ON: "1" }, prices: { RMD_STARTER_MONTHLY: "45000" } });
  const o = await rmdOverview(env);
  assert.equal(o.on, true);
  assert.equal(o.source, "admin");
  assert.equal(o.plans.starter.amount, 45000);
  assert.equal(o.included.physicianpro.credits, 6);
  await setBillingCfg(store, { flags: { RMD_PLANS_ON: "" }, prices: { RMD_STARTER_MONTHLY: "" } });
  assert.equal((await rmdOverview(env)).source, "default");
});

test("give plan, add tokens, reset credits and preview, end plan", async () => {
  const store = kv(); const env = { MAIK_KV: store };
  const d = fakeDeps({});
  assert.deepEqual(await rmdUserAction(env, "u1", "a@b.in", { action: "give_plan", plan: "publisher", days: 30 }, d), { ok: true });
  let v = await rmdUserView(env, "u1", "a@b.in", d);
  assert.equal(v.plan.rmdPlan, "publisher");
  assert.equal(v.holding[0].creditsLeft, 10);

  assert.equal((await rmdUserAction(env, "u1", "a@b.in", { action: "add_tokens", tokens: 50000 }, d)).ok, true);
  assert.equal(d.wallet["em:a@b.in"], 50000);
  assert.equal((await rmdUserView(env, "u1", "a@b.in", d)).walletMt, 50000);

  await store.put("rmd:state:u1", JSON.stringify({ used: { x: 2 }, thesisUsed: { y: 1 }, previewUsed: 123 }));
  await rmdUserAction(env, "u1", "a@b.in", { action: "reset_credits" }, d);
  await rmdUserAction(env, "u1", "a@b.in", { action: "reset_preview" }, d);
  const st = JSON.parse(store.m.get("rmd:state:u1"));
  assert.deepEqual(st.used, {}); assert.deepEqual(st.thesisUsed, {}); assert.equal(st.previewUsed, false);

  assert.equal((await rmdUserAction(env, "u1", "a@b.in", { action: "end_plan", plan: "monthly" }, d)).ok, true);
  assert.equal((await rmdUserView(env, "u1", "a@b.in", d)).holding.length, 0);
});

test("bad input is refused and changes nothing", async () => {
  const store = kv(); const env = { MAIK_KV: store }; const d = fakeDeps({});
  assert.equal((await rmdUserAction(env, "u1", "", { action: "drop_table" }, d)).error, "bad-action");
  assert.equal((await rmdUserAction(env, "u1", "", { action: "give_plan", plan: "gold", days: 30 }, d)).error, "bad-plan");
  assert.equal((await rmdUserAction(env, "u1", "", { action: "give_plan", plan: "starter", days: 0 }, d)).error, "bad-days");
  assert.equal((await rmdUserAction(env, "u1", "", { action: "give_plan", plan: "starter", days: 9999 }, d)).error, "bad-days");
  assert.equal((await rmdUserAction(env, "u1", "", { action: "add_tokens", tokens: -5 }, d)).error, "bad-tokens");
  assert.equal((await rmdUserAction(env, "u1", "", { action: "end_plan", plan: "x" }, d)).error, "bad-plan");
  assert.deepEqual(d.rec, {});
  assert.deepEqual(d.wallet, {});
});
