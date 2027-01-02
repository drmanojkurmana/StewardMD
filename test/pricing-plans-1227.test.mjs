// Pricing doc decisions 2, 3 and 7 (owner 2026-12-27): allowance by plan, gate shadow log, 6-month Resident Pro,
// owner's plan names. Pure functions only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tierAllowance, effectiveAllowance, allowanceMatrix } from "../functions/_aibudget.js";
import { plans, selectAmount, planKeyFromProductId } from "../functions/api/billing/[[path]].js";
import { featureAllowed, roleGatesShadowOn } from "../functions/_features.js";
import { tierFromPlanKey } from "../functions/_entitlements.js";

const FUTURE = Date.now() + 30 * 86400000;
const rec = (tier) => ({ tier, tierExp: FUTURE });

test("allowance follows the purchased plan", () => {
  assert.equal(tierAllowance({}, "trainee"), 120000);
  assert.equal(tierAllowance({}, "coresident"), 160000);
  assert.equal(tierAllowance({}, "pro"), 300000);
  assert.equal(tierAllowance({}, "physician"), 450000);
  assert.equal(tierAllowance({}, "physicianpro"), 600000);
  assert.equal(tierAllowance({}, "free"), null);
  assert.equal(tierAllowance({ BUDGET_TIER_TRAINEE_TOKENS: "90000" }, "trainee"), 90000);
  assert.equal(effectiveAllowance({}, true, "student", true, rec("trainee"), "2026-12"), 120000);
  assert.equal(effectiveAllowance({}, true, "physician", true, rec("physicianpro"), "2026-12"), 600000);
});

test("Pro claim without a purchased tier keeps the old allowance; expired tier falls back too", () => {
  assert.equal(effectiveAllowance({}, true, "doctor", true, {}, "2026-12"), 300000);
  assert.equal(effectiveAllowance({}, true, "doctor", true, { tier: "physicianpro", tierExp: Date.now() - 1000 }, "2026-12"), 300000);
  assert.equal(effectiveAllowance({}, false, null, true, rec("physicianpro"), "2026-12"), 5000);   // not Pro -> free
  assert.equal(effectiveAllowance({}, true, "doctor", true, Object.assign(rec("trainee"), { aiCapTokens: 7 }), "2026-12"), 7);   // per-account override wins
});

test("allowance matrix lists every sold plan, never Ultimate", () => {
  const m = allowanceMatrix({}, 20000);
  assert.equal(m.tiers.trainee.month, 120000);
  assert.equal(m.tiers.physician.month, 450000);
  assert.equal(m.tiers.ultimate, undefined);
});

test("plan names and the Onco add-on label", () => {
  const P = plans({});
  assert.equal(P.tiers.pro.label, "Resident Pro");
  assert.equal(P.tiers.physician.label, "Clinician");
  assert.equal(P.tiers.physicianpro.label, "Clinician Pro");
  assert.equal(P.addons.onco.label, "Onco add-on");
  assert.equal(P.tiers.pro.popular, undefined, "no Most popular claim without sales data");
  assert.equal(P.tiers.pro.amount, 59900, "prices unchanged");
  assert.equal(P.tiers.pro.regular, 99900, "crossed-out price kept (owner)");
});

test("6-month Resident Pro: web checkout, store id, tier", () => {
  const s = selectAmount({}, { tier: "pro", cycle: "halfyearly" });
  assert.deepEqual([s.amount, s.months, s.key], [299900, 6, "pro:halfyearly"]);
  const t = selectAmount({}, { tier: "physician", cycle: "halfyearly" });   // no 6-month Clinician -> monthly
  assert.deepEqual([t.months, t.key], [1, "physician:monthly"]);
  assert.equal(planKeyFromProductId("in.stewardmd.pro.halfyearly"), "pro:halfyearly");
  assert.equal(tierFromPlanKey("pro:halfyearly"), "pro");
  assert.equal(planKeyFromProductId("in.stewardmd.pro.weekly"), null);
});

test("shadow log: would-deny logged without identity, decision unchanged", () => {
  assert.equal(roleGatesShadowOn({}), true);
  assert.equal(roleGatesShadowOn({ ROLE_GATES_SHADOW: "0" }), false);
  assert.equal(roleGatesShadowOn({ ROLE_GATES_ON: "1" }), false);
  const lines = []; const orig = console.log; console.log = (x) => lines.push(String(x));
  let allowed;
  try { allowed = featureAllowed({}, Object.assign(rec("trainee"), { email: "a@b.in" }), "opd_clinic", "student"); }
  finally { console.log = orig; }
  assert.equal(allowed, featureAllowed({ ROLE_GATES_SHADOW: "0" }, rec("trainee"), "opd_clinic", "student"), "shadow never changes the answer");
  const hit = lines.map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).find((o) => o && o.tag === "role_gate_shadow");
  assert.ok(hit, "a trainee opening OPD is a would-deny");
  assert.deepEqual(Object.keys(hit).sort(), ["key", "role", "tag", "tier"]);
  assert.equal(hit.tier, "trainee");
});
