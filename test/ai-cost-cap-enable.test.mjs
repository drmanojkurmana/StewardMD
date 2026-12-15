/* test/ai-cost-cap-enable.test.mjs — what actually happens when AI_COST_CAP_ON is switched on.
 *
 * THE BUG THIS PINS: aiu:doc:<key>:<day>.cost is what checkCostCap reads to decide the free allowance
 * and to debit the prepaid wallet. It was written only by recordAiUsage, which runs PRE-call from
 * gateAndCount and therefore always recorded estCostInr 0. So the field was structurally always zero:
 * enabling the cap would have been completely inert, and a doctor's purchased tokens could never be
 * deducted. addAiSpend (called from _usage.js recordUsage, where the real token counts exist) is the fix.
 *
 * It also pins the SAFETY property the owner needs before flipping the flag: with the flag off, or with
 * no rupee cap set, nothing blocks and nothing is debited — free/Pro usage is untouched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addAiSpend, doctorUsageSummary, gateAndCount } from "../functions/_ai_usage.js";
import { clearBudgetCache } from "../functions/_aibudget.js";
import { recordTierPurchase } from "../functions/_entitlements.js";
import { checkCostCap, costCapOn, costCapRoleFor, resolveCostCapRole, clearCostCapRoleCache, capRoleCacheKey, uidFromWho, dailyCostCap, addTokens, getCredits, inrToMt } from "../functions/_credits.js";

function fakeKv(seed = {}) {
  const m = new Map(Object.entries(seed));
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return t === "json" && v != null ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } };
}
const KEY = "em:doc@x.in", DAY = "2026-08-25", NOW = Date.parse(DAY + "T10:00:00Z");
const ON = { AI_COST_CAP_ON: "1" };

test("the flag is off by default — production's current state", () => {
  assert.equal(costCapOn({}), false);
  assert.equal(costCapOn({ AI_COST_CAP_ON: "0" }), false);
  assert.equal(costCapOn(ON), true);
});

test("REGRESSION: real spend now reaches the record the cap reads", async () => {
  const kv = fakeKv();
  const before = await doctorUsageSummary({}, kv, KEY, NOW);
  assert.equal(before.estCostInr, 0);
  assert.equal(before.tokens, 0);

  await addAiSpend(kv, KEY, DAY, 0.42, 3000);
  await addAiSpend(kv, KEY, DAY, 0.58, 1000);

  const after = await doctorUsageSummary({}, kv, KEY, NOW);
  assert.equal(after.estCostInr, 1, "two calls of ₹0.42 + ₹0.58 accumulate to ₹1.00");
  assert.equal(after.tokens, 4000, "and the token counts accumulate (dashboard tile was always 0)");
  assert.equal(inrToMt(after.estCostInr), 6000, "which the dashboard shows as 6,000 MT spent (₹1 * 6x)");
});

test("addAiSpend never touches the counts recordAiUsage keeps (its own key: no lost updates), yet the summary sums both", async () => {
  const doc = JSON.stringify({ req: 4, tok: 0, cost: 0, latSum: 900, fail: 1, byModule: { maik: 4 } });
  const kv = fakeKv({ ["aiu:doc:" + KEY + ":" + DAY]: doc });
  await addAiSpend(kv, KEY, DAY, 0.25, 500);
  assert.equal(kv.m.get("aiu:doc:" + KEY + ":" + DAY), doc, "the request-count record is byte-for-byte untouched");
  assert.deepEqual(await kv.get("aiu:spend:" + KEY + ":" + DAY, "json"), { cost: 0.25, tok: 500 });
  const s = await doctorUsageSummary({}, kv, KEY, NOW);
  assert.equal(s.req, 4); assert.deepEqual(s.byModule, { maik: 4 });
  assert.equal(s.estCostInr, 0.25); assert.equal(s.tokens, 500);
});

test("a zero-cost call (cache hit / failure) writes nothing", async () => {
  const kv = fakeKv();
  await addAiSpend(kv, KEY, DAY, 0, 0);
  assert.equal(kv.m.size, 0, "no key created, so a cached answer never burns allowance");
});

test("SAFETY: flag OFF -> free/Pro usage is completely untouched", async () => {
  const kv = fakeKv();
  await addTokens(kv, KEY, 500000);
  await addAiSpend(kv, KEY, DAY, 50, 100000);          // a huge day of AI
  assert.equal(costCapOn({}), false, "gateAndCount therefore never calls checkCostCap at all");
  assert.equal(inrToMt(await getCredits(kv, KEY)), 500000, "wallet untouched while the flag is off");
});

test("SAFETY: flag ON but no rupee cap set -> still nothing blocks, nothing is debited", async () => {
  const kv = fakeKv();
  await addTokens(kv, KEY, 500000);
  await addAiSpend(kv, KEY, DAY, 50, 100000);
  const cap = await dailyCostCap(ON, kv, "doc@x.in", null);
  assert.equal(cap, 0, "AI_DAILY_COST_CAP_INR unset => 0 => unlimited");
  const c = await checkCostCap(ON, kv, KEY, cap, NOW);
  assert.equal(c.ok, true);
  assert.equal(c.unlimited, true);
  assert.equal(inrToMt(await getCredits(kv, KEY)), 500000, "no cap means no debit — the flag alone does nothing");
});

test("ENABLED end to end: free allowance first, then the wallet, then a clean block", async () => {
  const kv = fakeKv();
  const env = Object.assign({ AI_DAILY_COST_CAP_INR: "5" }, ON);
  await addTokens(kv, KEY, 500000);                     // the ₹499 Power pack
  const cap = await dailyCostCap(env, kv, "doc@x.in", null);
  assert.equal(cap, 5);

  await addAiSpend(kv, KEY, DAY, 3, 20000);             // ₹3 of AI — inside the free ₹5
  let c = await checkCostCap(env, kv, KEY, cap, NOW);
  assert.equal(c.ok, true);
  assert.ok(!c.onCredits, "free allowance is spent first");
  assert.equal(inrToMt(await getCredits(kv, KEY)), 500000, "wallet untouched");

  await addAiSpend(kv, KEY, DAY, 7, 40000);             // ₹10 total — ₹5 over
  c = await checkCostCap(env, kv, KEY, cap, NOW);
  assert.equal(c.ok, true);
  assert.equal(c.onCredits, true, "AI keeps working on the wallet — no interruption mid-consult");
  assert.equal(inrToMt(await getCredits(kv, KEY)), 500000 - 30000, "exactly the ₹5 overage = 30,000 MT");

  await addAiSpend(kv, KEY, DAY, 380, 2000000);         // blow through the whole pack
  c = await checkCostCap(env, kv, KEY, cap, NOW);
  assert.equal(await getCredits(kv, KEY), 0, "wallet floors at zero, never negative");
  assert.equal(c.ok, false);
  assert.equal(c.reason, "ai-cost-cap");
  assert.ok(c.resetAt > NOW, "and the sheet can say when the free allowance returns");
});

test("ENABLED: a doctor with NO wallet is blocked at the cap, not overcharged", async () => {
  const kv = fakeKv();
  const env = Object.assign({ AI_DAILY_COST_CAP_INR: "5" }, ON);
  await addAiSpend(kv, KEY, DAY, 6, 30000);
  const c = await checkCostCap(env, kv, KEY, 5, NOW);
  assert.equal(c.ok, false, "this is the visible change for free users — they hit a wall at ₹5/day");
  assert.equal(c.credits, 0);
  assert.equal(c.creditsMt, 0);
});

test("ENABLED: a per-user cap override beats the global one", async () => {
  const kv = fakeKv();
  const env = Object.assign({ AI_DAILY_COST_CAP_INR: "5" }, ON);
  await kv.put("ai:costcap:doc@x.in", "100");
  assert.equal(await dailyCostCap(env, kv, "doc@x.in", null), 100, "so a pilot user can be raised or exempted individually");
});

test("the wallet is keyed the same way the spend is — em:<email>, not fb:<uid>", async () => {
  const kv = fakeKv();
  const env = Object.assign({ AI_DAILY_COST_CAP_INR: "1" }, ON);
  await addTokens(kv, KEY, 50000);
  await addAiSpend(kv, "fb:some-uid", DAY, 20, 50000);   // spend recorded under the WRONG key
  const c = await checkCostCap(env, kv, KEY, 1, NOW);
  assert.equal(c.ok, true);
  assert.equal(inrToMt(await getCredits(kv, KEY)), 50000, "mismatched keys => spend lands nowhere: the exact failure gate.costKey prevents");
});

test("costCapRoleFor maps active paid tiers and billing-only admin roles without upgrading unpaid verification roles", () => {
  const future = NOW + 86400000;
  const past = NOW - 86400000;
  assert.equal(costCapRoleFor(null, NOW), null);
  assert.equal(costCapRoleFor({ tier: "free" }, NOW), null);
  assert.equal(costCapRoleFor({ role: "physician" }, NOW), null, "verified clinician without paid tier stays on Free daily cap");
  assert.equal(costCapRoleFor({ role: "resident", tier: "free" }, NOW), null);
  assert.equal(costCapRoleFor({ tier: "trainee", tierExp: future }, NOW), "trainee");
  assert.equal(costCapRoleFor({ tier: "pro", tierExp: future }, NOW), "pro");
  assert.equal(costCapRoleFor({ tier: "coresident", tierExp: future }, NOW), "coresident");
  assert.equal(costCapRoleFor({ tier: "physician", tierExp: future }, NOW), "physician");
  assert.equal(costCapRoleFor({ tier: "physicianpro", tierExp: null }, NOW), "physicianpro");
  assert.equal(costCapRoleFor({ tier: "ultimate", tierExp: future }, NOW), "ultimate");
  assert.equal(costCapRoleFor({ tier: "physicianpro", tierExp: past }, NOW), null, "expired tier drops back to Free");
  assert.equal(costCapRoleFor({ role: "physician_pro" }, NOW), "physician_pro");
  assert.equal(costCapRoleFor({ role: "co_resident" }, NOW), "co_resident");
  assert.equal(costCapRoleFor({ role: "pro" }, NOW), "pro");
});

test("resolveCostCapRole caches in KV, avoids repeat Firestore lookups, fails open without poisoning cache, and clears cleanly", async () => {
  const kv = fakeKv();
  let calls = 0;
  const r1 = await resolveCostCapRole({}, kv, "u_cache", NOW, {
    getEntitlement: async () => { calls++; return { tier: "physicianpro", tierExp: NOW + 999999 }; }
  });
  const r2 = await resolveCostCapRole({}, kv, "u_cache", NOW + 1000, {
    getEntitlement: async () => { calls++; return { tier: "free" }; }
  });
  assert.equal(r1, "physicianpro");
  assert.equal(r2, "physicianpro", "second read hits warm KV cache");
  assert.equal(calls, 1);

  const errRole = await resolveCostCapRole({}, kv, "u_err", NOW, {
    getEntitlement: async () => { throw new Error("firestore down"); }
  });
  assert.equal(errRole, null);
  assert.equal(kv.m.has(capRoleCacheKey("u_err")), false, "transient lookup errors must not write negative cache entries");

  await clearCostCapRoleCache({}, "u_cache", { kv });
  assert.equal(kv.m.has(capRoleCacheKey("u_cache")), false);

  await kv.put(capRoleCacheKey("u_bgt"), JSON.stringify({ r: "pro", exp: NOW + 999999 }));
  await clearBudgetCache({}, "u_bgt", { kv });
  assert.equal(kv.m.has(capRoleCacheKey("u_bgt")), false, "clearBudgetCache also invalidates ai:caprole");

  await kv.put(capRoleCacheKey("u_buy"), JSON.stringify({ r: null, exp: NOW + 999999 }));
  await recordTierPurchase({}, "u_buy", "physician:monthly", { now: NOW }, {
    kv,
    getEntitlement: async () => ({ tier: "free" }),
    writeEntitlement: async () => {},
  });
  assert.equal(kv.m.has(capRoleCacheKey("u_buy")), false, "recordTierPurchase invalidates ai:caprole immediately");
});

test("gateAndCount enforces tier daily free allowances: Free 1k MT, Clinician Pro 50k MT, owner exempt", async () => {
  const kv = fakeKv();
  const env = Object.assign({ AI_DAILY_COST_CAP_INR: "0.1667" }, ON);
  assert.equal(uidFromWho({ id: "fb:uid_123" }), "uid_123");
  assert.equal(uidFromWho({ id: "dev:abc" }), null);

  await kv.put(capRoleCacheKey("uid_free"), JSON.stringify({ r: null, exp: NOW + 999999 }));
  await kv.put(capRoleCacheKey("uid_ppro"), JSON.stringify({ r: "physicianpro", exp: NOW + 999999 }));

  await addAiSpend(kv, "em:free@x.in", DAY, 0.17, 1000);
  const freeBlocked = await gateAndCount(env, kv, "maik", "em:free@x.in", "unknown", NOW, "free@x.in", null, false, true, "uid_free");
  assert.equal(freeBlocked.ok, false);
  assert.equal(freeBlocked.reason, "ai-cost-cap");
  assert.equal(freeBlocked.capMt, 1000);

  await addAiSpend(kv, "em:ppro@x.in", DAY, 5, 20000);
  const pproAllowed = await gateAndCount(env, kv, "maik", "em:ppro@x.in", "unknown", NOW, "ppro@x.in", null, false, true, "uid_ppro");
  assert.equal(pproAllowed.ok, true, "Clinician Pro stays allowed inside 50,000 MT/day (₹8.3333)");

  await addAiSpend(kv, "em:ppro@x.in", DAY, 3.5, 30000);
  const pproBlocked = await gateAndCount(env, kv, "maik", "em:ppro@x.in", "unknown", NOW, "ppro@x.in", null, false, true, "uid_ppro");
  assert.equal(pproBlocked.ok, false);
  assert.equal(pproBlocked.reason, "ai-cost-cap");
  assert.equal(pproBlocked.capMt, 50000);

  await addAiSpend(kv, "em:owner@x.in", DAY, 100, 200000);
  const ownerOk = await gateAndCount(env, kv, "maik", "em:owner@x.in", "unknown", NOW, "owner@x.in", null, true, true, "uid_owner");
  assert.equal(ownerOk.ok, true, "owner accounts remain exempt");
});
