import { test, mock } from "node:test";
import assert from "node:assert/strict";
import * as realAuth from "../functions/_fbauth.js";
import * as realAdmin from "../functions/_fbadmin.js";

function fakeKv(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    m,
    async get(k, t) {
      const v = m.has(k) ? m.get(k) : null;
      return t === "json" && v != null ? JSON.parse(v) : v;
    },
    async put(k, v) { m.set(k, String(v)); },
    async delete(k) { m.delete(k); },
    async list() { return { keys: [...m.keys()].map((name) => ({ name })) }; },
  };
}

async function signRzp(secret, rawBody) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const DAY_MS = 86400000;

test("UPI AutoPay server routes, webhooks, idempotency, non-stacking & cancel", async (t) => {
  let activeUid = "fb:u1";
  const claimsByUid = new Map();
  let lastClaimsSet = null;
  let revokeCalls = 0;

  // namedExports, not exports: CI runs Node 22, where mock.module only understands namedExports.
  mock.module("../functions/_fbauth.js", {
    namedExports: Object.assign({}, realAuth, {
      identify: async () => activeUid,
      verifiedClaimsFor: async () => (activeUid ? { sub: activeUid.replace(/^fb:/, ""), email: "doc@hospital.in", email_verified: true } : null),
    }),
  });
  mock.module("../functions/_fbadmin.js", {
    namedExports: Object.assign({}, realAdmin, {
      getUserClaims: async (_env, uid) => Object.assign({}, claimsByUid.get(uid) || {}),
      setUserClaims: async (_env, uid, obj) => {
        lastClaimsSet = { uid, obj };
        if (obj && obj.pro == null && claimsByUid.has(uid) && claimsByUid.get(uid).pro) revokeCalls++;
        claimsByUid.set(uid, Object.assign({}, obj));
      },
      mergeUserClaims: async (_env, uid, patch) => {
        const cur = Object.assign({}, claimsByUid.get(uid) || {});
        const next = realAdmin.mergeClaims(cur, patch);
        if (patch && patch.pro === null && cur.pro) revokeCalls++;
        claimsByUid.set(uid, next);
        lastClaimsSet = { uid, obj: next };
        return next;
      },
      lookupUserByUid: async (_env, uid) => ({ uid, email: "doc@hospital.in", name: "Dr Test" }),
    }),
  });

  const { onRequest } = await import("../functions/api/billing/[[path]].js?upi-srv");
  const { setBillingCfg } = await import("../functions/_billingcfg.js");

  const SECRET = "whsec_test_123";
  const baseEnv = (kv, extra = {}) => Object.assign({
    MAIK_KV: kv,
    RAZORPAY_KEY_ID: "rzp_test_key",
    RAZORPAY_KEY_SECRET: "rzp_test_sec",
    RAZORPAY_WEBHOOK_SECRET: SECRET,
    RZP_SUBS_ON: "1",
    RZP_PLAN_PHYSICIAN_MONTHLY: "plan_phys_m",
    RZP_PLAN_PRO_MONTHLY: "plan_pro_m",
    PRO_FREE_UNTIL: "2020-01-01T00:00:00Z",
    VERIFY_REQUIRED_FOR_PRO: "0",
  }, extra);

  const req = (path, method = "GET", body = null, headers = {}) => {
    const init = { method, headers: Object.assign({}, headers) };
    if (body != null) {
      init.body = typeof body === "string" ? body : JSON.stringify(body);
      if (!init.headers["Content-Type"]) init.headers["Content-Type"] = "application/json";
    }
    return new Request("https://stewardmd.in/api/billing" + path, init);
  };

  await t.test("default-off flag keeps routes 501 and responses unchanged", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv, { RZP_SUBS_ON: "0" });
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "0" } });

    const rPlans = await onRequest({ env, request: req("/plans") });
    const jPlans = await rPlans.json();
    assert.equal(rPlans.status, 200);
    assert.equal("rzpSubsOn" in jPlans, false);

    const rStatus = await onRequest({ env, request: req("/status") });
    const jStatus = await rStatus.json();
    assert.equal(rStatus.status, 200);
    assert.equal("rzpSubsOn" in jStatus, false);
    assert.equal("subscription" in jStatus, false);

    const rCreate = await onRequest({ env, request: req("/razorpay/subscription", "POST", { tier: "physician", cycle: "monthly" }) });
    assert.equal(rCreate.status, 501);
    assert.equal((await rCreate.json()).error, "subscriptions-not-configured");

    const rCancel = await onRequest({ env, request: req("/razorpay/subscription/cancel", "POST", {}) });
    assert.equal(rCancel.status, 501);
    assert.equal((await rCancel.json()).error, "subscriptions-not-configured");

    // Signed subscription webhook is ignored when disabled.
    const raw = JSON.stringify({ event: "subscription.activated", payload: { subscription: { entity: { id: "sub_off", notes: { uid: "u1" } } } } });
    const sig = await signRzp(SECRET, raw);
    const rWh = await onRequest({ env, request: req("/razorpay/webhook", "POST", raw, { "X-Razorpay-Signature": sig }) });
    assert.equal(rWh.status, 200);
    assert.equal((claimsByUid.get("u1") || {}).pro, undefined);
  });

  await t.test("not-configured paths: missing plan id or missing Razorpay keys return 501 subscriptions-not-configured", async () => {
    const kv = fakeKv();
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });

    const rNoPlan = await onRequest({
      env: baseEnv(kv),
      request: req("/razorpay/subscription", "POST", { tier: "coresident", cycle: "monthly" }),
    });
    assert.equal(rNoPlan.status, 501);
    assert.equal((await rNoPlan.json()).error, "subscriptions-not-configured");

    const rNoCreds = await onRequest({
      env: baseEnv(kv, { RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "" }),
      request: req("/razorpay/subscription", "POST", { tier: "physician", cycle: "monthly" }),
    });
    assert.equal(rNoCreds.status, 501);
    assert.equal((await rNoCreds.json()).error, "subscriptions-not-configured");
  });

  await t.test("auth and monthly-only input validation", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv);
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });

    activeUid = "";
    const rUnauth = await onRequest({ env, request: req("/razorpay/subscription", "POST", { tier: "physician", cycle: "monthly" }) });
    assert.equal(rUnauth.status, 401);
    const rUnauthCancel = await onRequest({ env, request: req("/razorpay/subscription/cancel", "POST", {}) });
    assert.equal(rUnauthCancel.status, 401);

    activeUid = "fb:u1";
    const rAnnual = await onRequest({ env, request: req("/razorpay/subscription", "POST", { tier: "physician", cycle: "annual" }) });
    assert.equal(rAnnual.status, 400);
    assert.equal((await rAnnual.json()).error, "monthly-plan-required");

    const rPack = await onRequest({ env, request: req("/razorpay/subscription", "POST", { pack: "boost" }) });
    assert.equal(rPack.status, 400);

    const rBogus = await onRequest({ env, request: req("/razorpay/subscription", "POST", { planKey: "nope:monthly" }) });
    assert.equal(rBogus.status, 400);
    assert.equal((await rBogus.json()).error, "unknown-plan");

    // Trainee plan requires verified account.
    claimsByUid.set("u1", {});
    const rTrainee = await onRequest({
      env: baseEnv(kv, { RZP_PLAN_STUDENT_MONTHLY: "plan_stu_m" }),
      request: req("/razorpay/subscription", "POST", { tier: "student", cycle: "monthly" }),
    });
    assert.equal(rTrainee.status, 403);
    assert.equal((await rTrainee.json()).error, "verify-first");
  });

  await t.test("create subscription calls mocked Razorpay API and plans/status advertise RZP_SUBS_ON", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv);
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });
    claimsByUid.clear();
    activeUid = "fb:u1";

    const origFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: "sub_created_1", status: "created", plan_id: "plan_phys_m" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    try {
      const rPlans = await onRequest({ env, request: req("/plans") });
      const jPlans = await rPlans.json();
      assert.equal(jPlans.rzpSubsOn, true);
      assert.equal(jPlans.rzpSubsPlans["physician:monthly"], true);
      assert.equal(jPlans.rzpSubsPlans["pro:monthly"], true);
      assert.equal(jPlans.rzpSubsPlans["coresident:monthly"], false);

      const rCreate = await onRequest({
        env,
        request: req("/razorpay/subscription", "POST", { tier: "physician", cycle: "monthly" }),
      });
      const jCreate = await rCreate.json();
      assert.equal(rCreate.status, 200, JSON.stringify(jCreate));
      assert.equal(jCreate.subscriptionId, "sub_created_1");
      assert.equal(jCreate.keyId, "rzp_test_key");
      assert.equal(jCreate.plan, "physician:monthly");
      assert.equal(jCreate.amount, 149900);

      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, "https://api.razorpay.com/v1/subscriptions");
      assert.equal(calls[0].init.headers.Authorization, "Basic " + btoa("rzp_test_key:rzp_test_sec"));
      const sent = JSON.parse(calls[0].init.body);
      assert.equal(sent.plan_id, "plan_phys_m");
      assert.equal(sent.notes.uid, "u1");
      assert.equal(sent.notes.plan, "physician:monthly");

      // Unpaid "created" subscription must NOT appear as an active mandate in /status yet.
      const rStatus = await onRequest({ env, request: req("/status") });
      const jStatus = await rStatus.json();
      assert.equal(jStatus.rzpSubsOn, true);
      assert.equal(jStatus.subscription, null);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test("webhook signature verification rejects missing secret / bad sig", async () => {
    const kv = fakeKv();
    const raw = JSON.stringify({ event: "subscription.activated", payload: {} });

    const rNoSec = await onRequest({
      env: baseEnv(kv, { RAZORPAY_WEBHOOK_SECRET: "" }),
      request: req("/razorpay/webhook", "POST", raw, { "X-Razorpay-Signature": "deadbeef" }),
    });
    assert.equal(rNoSec.status, 501);

    const rBadSig = await onRequest({
      env: baseEnv(kv),
      request: req("/razorpay/webhook", "POST", raw, { "X-Razorpay-Signature": "0".repeat(64) }),
    });
    assert.equal(rBadSig.status, 401);
    assert.equal((await rBadSig.json()).error, "bad-signature");
  });

  await t.test("webhook events: activated, charged, replay idempotency, non-stacking, halted, cancelled, completed", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv);
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });
    claimsByUid.clear();
    revokeCalls = 0;
    activeUid = "fb:u1";

    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ id: "sub_live_1", status: "created" }), { status: 200 });
    try {
      const rc = await onRequest({ env, request: req("/razorpay/subscription", "POST", { planKey: "pro:monthly" }) });
      assert.equal(rc.status, 200);
    } finally {
      globalThis.fetch = origFetch;
    }

    const sendWh = async (evt) => {
      const raw = JSON.stringify(evt);
      const sig = await signRzp(SECRET, raw);
      return onRequest({ env, request: req("/razorpay/webhook", "POST", raw, { "X-Razorpay-Signature": sig }) });
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const p1Start = nowSec;
    const p1End = nowSec + 30 * 86400;

    // 1. subscription.activated -> grants Pro up to p1End
    const rAct = await sendWh({
      event: "subscription.activated",
      payload: {
        subscription: { entity: { id: "sub_live_1", plan_id: "plan_pro_m", status: "active", current_start: p1Start, current_end: p1End, charge_at: p1End, notes: { uid: "u1", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_1", amount: 59900, method: "upi" } },
      },
    });
    assert.equal(rAct.status, 200);
    let c1 = claimsByUid.get("u1");
    assert.equal(c1.pro, true);
    assert.equal(c1.source, "razorpay-sub");
    assert.ok(Math.abs(c1.proExp - p1End * 1000) < 1000, "Pro ends at the paid period end (grantPro reads its own clock, so allow ms drift)");

    // Duplicate payment id in subscription.charged -> idempotent no-op (no stacking!)
    const rDup1 = await sendWh({
      event: "subscription.charged",
      payload: {
        subscription: { entity: { id: "sub_live_1", plan_id: "plan_pro_m", status: "active", current_start: p1Start, current_end: p1End, notes: { uid: "u1", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_1", amount: 59900, method: "upi" } },
      },
    });
    assert.equal(rDup1.status, 200);
    assert.ok(Math.abs(claimsByUid.get("u1").proExp - p1End * 1000) < 1000, "Pro ends at the paid period end");   // grantPro reads its own clock: allow ms drift

    // payment.captured for the same subscription payment -> ignored (no double-grant!)
    const rCap = await sendWh({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: "pay_1", subscription_id: "sub_live_1", amount: 59900, notes: { uid: "u1", plan: "pro:monthly", months: 1 } } },
      },
    });
    assert.equal(rCap.status, 200);
    assert.ok(Math.abs(claimsByUid.get("u1").proExp - p1End * 1000) < 1000, "Pro ends at the paid period end");   // grantPro reads its own clock: allow ms drift

    // Different payment id in the SAME paid period -> non-stacking (proExp stays at p1End * 1000)
    const rSamePeriod = await sendWh({
      event: "subscription.charged",
      payload: {
        subscription: { entity: { id: "sub_live_1", plan_id: "plan_pro_m", status: "active", current_start: p1Start, current_end: p1End, notes: { uid: "u1", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_1b", amount: 59900, method: "upi" } },
      },
    });
    assert.equal(rSamePeriod.status, 200);
    assert.ok(Math.abs(claimsByUid.get("u1").proExp - p1End * 1000) < 1000, "Pro ends at the paid period end");   // grantPro reads its own clock: allow ms drift

    // 2. subscription.charged for NEXT cycle -> extends to p2End without stacking
    const p2End = p1End + 30 * 86400;
    const rChg = await sendWh({
      event: "subscription.charged",
      payload: {
        subscription: { entity: { id: "sub_live_1", plan_id: "plan_pro_m", status: "active", current_start: p1End, current_end: p2End, charge_at: p2End, paid_count: 2, notes: { uid: "u1", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_2", amount: 59900, method: "upi" } },
      },
    });
    assert.equal(rChg.status, 200);
    assert.ok(Math.abs(claimsByUid.get("u1").proExp - p2End * 1000) < 1000, "Pro ends at the paid period end");   // grantPro reads its own clock: allow ms drift

    // Duplicate subscription creation is blocked while active
    const rDupCreate = await onRequest({ env, request: req("/razorpay/subscription", "POST", { planKey: "pro:monthly" }) });
    assert.equal(rDupCreate.status, 409);

    // 3. subscription.cancelled with future current_end -> keeps Pro until period end!
    const rCancMid = await sendWh({
      event: "subscription.cancelled",
      payload: {
        subscription: { entity: { id: "sub_live_1", status: "cancelled", current_start: p1End, current_end: p2End, ended_at: p2End } },
      },
    });
    assert.equal(rCancMid.status, 200);
    assert.equal(claimsByUid.get("u1").pro, true, "Pro remains active until period end");
    assert.equal(revokeCalls, 0);

    const stCancMid = await (await onRequest({ env, request: req("/status") })).json();
    assert.equal(stCancMid.pro, true);
    assert.equal(stCancMid.subscription.status, "cancelled");
    assert.equal(stCancMid.subscription.cancelAtPeriodEnd, true);
    assert.equal(stCancMid.subscription.canCancel, false);

    // 4. subscription.cancelled when period ended (current_end in the past) -> revokes Pro!
    const pastEnd = nowSec - 60;
    const rCancEnd = await sendWh({
      event: "subscription.cancelled",
      payload: {
        subscription: { entity: { id: "sub_live_1", status: "cancelled", current_end: pastEnd, ended_at: pastEnd } },
      },
    });
    assert.equal(rCancEnd.status, 200);
    assert.equal(claimsByUid.get("u1").pro, undefined, "Pro claim cleared at period end");
    assert.equal(revokeCalls, 1);

    // 5. subscription.halted -> updates status and revokes if period ended
    claimsByUid.set("u1", { pro: true, proExp: Date.now() + DAY_MS, source: "razorpay-sub" });
    const rHalt = await sendWh({
      event: "subscription.halted",
      payload: {
        subscription: { entity: { id: "sub_live_1", status: "halted", current_end: pastEnd, notes: { uid: "u1" } } },
      },
    });
    assert.equal(rHalt.status, 200);
    assert.equal(claimsByUid.get("u1").pro, undefined);
    const stHalt = await (await onRequest({ env, request: req("/status") })).json();
    assert.equal(stHalt.subscription.status, "halted");

    // 6. subscription.completed -> updates status and revokes when period ends
    claimsByUid.set("u1", { pro: true, proExp: Date.now() + DAY_MS, source: "razorpay-sub" });
    const rComp = await sendWh({
      event: "subscription.completed",
      payload: {
        subscription: { entity: { id: "sub_live_1", status: "completed", current_end: pastEnd, notes: { uid: "u1" } } },
      },
    });
    assert.equal(rComp.status, 200);
    assert.equal(claimsByUid.get("u1").pro, undefined);
    const stComp = await (await onRequest({ env, request: req("/status") })).json();
    assert.equal(stComp.subscription.status, "completed");
  });

  await t.test("user cancel endpoint calls Razorpay cancel_at_cycle_end and preserves Pro until period end", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv);
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });
    claimsByUid.clear();
    revokeCalls = 0;
    activeUid = "fb:u1";

    const nowSec = Math.floor(Date.now() / 1000);
    const endSec = nowSec + 25 * 86400;

    // Seed active subscription via webhook
    const actBody = JSON.stringify({
      event: "subscription.activated",
      payload: {
        subscription: { entity: { id: "sub_u1_cancel", plan_id: "plan_phys_m", status: "active", current_start: nowSec, current_end: endSec, notes: { uid: "u1", plan: "physician:monthly" } } },
        payment: { entity: { id: "pay_u1_1", amount: 149900, method: "upi" } },
      },
    });
    await onRequest({ env, request: req("/razorpay/webhook", "POST", actBody, { "X-Razorpay-Signature": await signRzp(SECRET, actBody) }) });
    assert.equal(claimsByUid.get("u1").pro, true);

    // Another user (u2) cannot cancel u1's subscription
    activeUid = "fb:u2";
    const rOther = await onRequest({ env, request: req("/razorpay/subscription/cancel", "POST", { subscriptionId: "sub_u1_cancel" }) });
    assert.equal(rOther.status, 404);

    // u1 cancels their own subscription
    activeUid = "fb:u1";
    const origFetch = globalThis.fetch;
    const cancelCalls = [];
    globalThis.fetch = async (url, init) => {
      cancelCalls.push({ url: String(url), init });
      return new Response(JSON.stringify({ id: "sub_u1_cancel", status: "active", current_end: endSec }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    try {
      const rCancel = await onRequest({ env, request: req("/razorpay/subscription/cancel", "POST", {}) });
      const jCancel = await rCancel.json();
      assert.equal(rCancel.status, 200, JSON.stringify(jCancel));
      assert.equal(jCancel.ok, true);
      assert.equal(jCancel.subscription.cancelAtPeriodEnd, true);
      assert.equal(jCancel.subscription.canCancel, false);
      assert.equal(cancelCalls.length, 1);
      assert.equal(cancelCalls[0].url, "https://api.razorpay.com/v1/subscriptions/sub_u1_cancel/cancel");
      assert.deepEqual(JSON.parse(cancelCalls[0].init.body), { cancel_at_cycle_end: 1 });

      // Pro remains active until period end
      assert.equal(claimsByUid.get("u1").pro, true);
      assert.equal(revokeCalls, 0);

      // Re-cancelling is idempotent and does not hit Razorpay again
      const rAgain = await onRequest({ env, request: req("/razorpay/subscription/cancel", "POST", {}) });
      const jAgain = await rAgain.json();
      assert.equal(rAgain.status, 200);
      assert.equal(jAgain.already, true);
      assert.equal(cancelCalls.length, 1);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test("non-stacking: never extends Pro beyond paid period end, and never revokes non-subscription Pro", async () => {
    const kv = fakeKv();
    const env = baseEnv(kv);
    await setBillingCfg(kv, { flags: { RZP_SUBS_ON: "1" } });
    claimsByUid.clear();
    revokeCalls = 0;

    const sendWh = async (evt) => {
      const raw = JSON.stringify(evt);
      const sig = await signRzp(SECRET, raw);
      return onRequest({ env, request: req("/razorpay/webhook", "POST", raw, { "X-Razorpay-Signature": sig }) });
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const p30 = nowSec + 30 * 86400;
    const p45 = nowSec + 45 * 86400;

    // Case A: user already has Pro until T+45d; subscription pays until T+30d -> proExp stays T+45d
    claimsByUid.set("u_stack", { pro: true, proExp: p45 * 1000, source: "trial" });
    await sendWh({
      event: "subscription.activated",
      payload: {
        subscription: { entity: { id: "sub_stack_1", status: "active", current_start: nowSec, current_end: p30, notes: { uid: "u_stack", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_stack_1", amount: 59900 } },
      },
    });
    assert.ok(Math.abs(claimsByUid.get("u_stack").proExp - p45 * 1000) < 1000, "must not stack beyond existing further expiry");   // grantPro reads its own clock: allow ms drift

    // Case B: user has 10 days left (T+10d); subscription pays until T+30d -> lands at T+30d (not T+40d)
    const p10 = nowSec + 10 * 86400;
    claimsByUid.set("u_gap", { pro: true, proExp: p10 * 1000, source: "verified-free-week" });
    await sendWh({
      event: "subscription.activated",
      payload: {
        subscription: { entity: { id: "sub_gap_1", status: "active", current_start: nowSec, current_end: p30, notes: { uid: "u_gap", plan: "pro:monthly" } } },
        payment: { entity: { id: "pay_gap_1", amount: 59900 } },
      },
    });
    assert.ok(Math.abs(claimsByUid.get("u_gap").proExp - p30 * 1000) < 1000, "extends only to paid period end, not 10d + 30d");   // grantPro reads its own clock: allow ms drift

    // Case C: halted subscription does not revoke an IAP / owner-comp Pro claim
    claimsByUid.set("u_iap", { pro: true, proExp: p45 * 1000, source: "iap-apple" });
    await sendWh({
      event: "subscription.halted",
      payload: {
        subscription: { entity: { id: "sub_iap_1", status: "halted", current_end: nowSec - 60, notes: { uid: "u_iap" } } },
      },
    });
    assert.equal(claimsByUid.get("u_iap").pro, true, "IAP Pro is untouched");
    assert.equal(revokeCalls, 0);
  });
});
