import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { onRequest } from "../functions/api/billing/[[path]].js";
import {
  createRzpSubscription,
  cancelRzpSubscription,
  handleRzpSubWebhook,
} from "../functions/_rzp_subs.js";

function memKv() {
  const store = new Map();
  return {
    store,
    async get(k, type) {
      if (!store.has(k)) return null;
      const v = store.get(k);
      if (type === "json" && typeof v === "string") return JSON.parse(v);
      return v;
    },
    async put(k, v) {
      store.set(k, typeof v === "string" ? v : JSON.stringify(v));
    },
    async delete(k) {
      store.delete(k);
    },
  };
}

async function hmacHex(secret, raw) {
  const key = await crypto.webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.webcrypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

test("v54 billing webhook: tampered Razorpay signature is rejected 401 and valid signed webhook passes", async () => {
  const kv = memKv();
  const webhookSecret = "whsec_unit_test_secret_54";
  const env = {
    MAIK_KV: kv,
    RZP_SUBS_ON: "1",
    RAZORPAY_KEY_ID: "rzp_test_unit_key",
    RAZORPAY_KEY_SECRET: "rzp_test_unit_secret",
    RAZORPAY_WEBHOOK_SECRET: webhookSecret,
  };
  const evtBody = JSON.stringify({
    event: "subscription.halted",
    payload: { subscription: { entity: { id: "", notes: {} } } },
  });

  const tamperedReq = new Request("https://stewardmd.in/api/billing/razorpay/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Razorpay-Signature": "0".repeat(64),
    },
    body: evtBody,
  });
  const badRes = await onRequest({ request: tamperedReq, env });
  assert.equal(badRes.status, 401);
  assert.deepEqual(await badRes.json(), { error: "bad-signature" });

  const validSig = await hmacHex(webhookSecret, evtBody);
  const okReq = new Request("https://stewardmd.in/api/billing/razorpay/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Razorpay-Signature": validSig,
    },
    body: evtBody,
  });
  const okRes = await onRequest({ request: okReq, env });
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { ok: true });
});

test("v54 subscription lifecycle: create -> signed activated webhook enables Pro -> replay idempotent -> cancelled revokes Pro", async () => {
  const kv = memKv();
  const claimsByUid = {};
  const entByUid = {};
  const uid = "uid_rzp_e2e_test_1";
  let nowMs = Date.parse("2026-12-18T00:00:00.000Z");

  const deps = {
    kv,
    now: nowMs,
    getUserClaims: async (_env, id) => claimsByUid[id] || {},
    grantPro: async (_env, id, opts) => {
      const days = Number(opts && opts.days) || 30;
      const proExp = nowMs + days * 86400000;
      claimsByUid[id] = { pro: true, proExp, source: (opts && opts.source) || "razorpay-sub" };
      return { proExp };
    },
    revokePro: async (_env, id) => {
      claimsByUid[id] = { pro: false, proExp: null, source: null };
    },
    getEntitlement: async (_env, id) => entByUid[id] || null,
    recordTierPurchase: async (_env, id, planKey, opts) => {
      entByUid[id] = { tier: planKey, tierExp: nowMs + (Number(opts && opts.days) || 30) * 86400000 };
      return entByUid[id];
    },
    fetch: async (url, init) => {
      const u = String(url);
      if (u.endsWith("/v1/subscriptions")) {
        return new Response(
          JSON.stringify({ id: "sub_test_redacted_001", status: "created", short_url: "https://rzp.io/i/redacted" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (u.includes("/cancel")) {
        const body = JSON.parse(String((init && init.body) || "{}"));
        assert.equal(body.cancel_at_cycle_end, 1);
        return new Response(JSON.stringify({ id: "sub_test_redacted_001", status: "cancelled" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error("Unexpected fetch URL: " + u);
    },
  };

  const env = {
    RZP_SUBS_ON: "1",
    RZP_PLAN_PRO_MONTHLY: "plan_pro_mo_test",
  };
  const rzCfg = { keyId: "rzp_test_k", keySecret: "rzp_test_s", webhookSecret: "whsec_test" };
  const plansObj = {
    monthly: { months: 1, amount: 59900, label: "Pro Monthly" },
    tiers: { pro: { months: 1, amount: 59900, label: "Pro Monthly" } },
  };
  const selectAmount = () => ({ key: "pro:monthly", months: 1, amount: 59900, label: "Pro Monthly" });

  // 1. Checkout subscription creation
  const created = await createRzpSubscription(env, uid, { plan: "monthly" }, rzCfg, plansObj, selectAmount, null, deps);
  assert.equal(created.status, 200);
  assert.equal(created.body.subscriptionId, "sub_test_redacted_001");

  // 2. Signed webhook: subscription.activated enables Pro
  const periodEndSec = Math.floor((nowMs + 30 * 86400000) / 1000);
  const activateEvt = {
    event: "subscription.activated",
    payload: {
      subscription: {
        entity: {
          id: "sub_test_redacted_001",
          plan_id: "plan_pro_mo_test",
          current_start: Math.floor(nowMs / 1000),
          current_end: periodEndSec,
          notes: { uid, plan: "pro:monthly" },
        },
      },
      payment: { entity: { id: "pay_test_redacted_001", amount: 59900 } },
    },
  };
  const actRes = await handleRzpSubWebhook(env, activateEvt, deps);
  assert.equal(actRes.ok, true);
  assert.equal(actRes.granted, true);
  assert.equal(claimsByUid[uid].pro, true);

  // 3. Duplicate webhook delivery is idempotent
  const replayRes = await handleRzpSubWebhook(env, activateEvt, deps);
  assert.equal(replayRes.ok, true);
  assert.equal(replayRes.already, true);

  // 4. Cancel mandate + terminal webhook after period end revokes Pro
  const cancelApiRes = await cancelRzpSubscription(env, uid, {}, rzCfg, deps);
  assert.equal(cancelApiRes.status, 200);
  assert.equal(cancelApiRes.body.subscription.cancelAtPeriodEnd, true);

  nowMs += 31 * 86400000;
  const cancelDeps = { ...deps, now: nowMs };
  const cancelledEvt = {
    event: "subscription.cancelled",
    payload: {
      subscription: {
        entity: {
          id: "sub_test_redacted_001",
          current_end: periodEndSec,
          ended_at: periodEndSec,
          notes: { uid, plan: "pro:monthly" },
        },
      },
    },
  };
  const cancelWhRes = await handleRzpSubWebhook(env, cancelledEvt, cancelDeps);
  assert.equal(cancelWhRes.ok, true);
  assert.equal(cancelWhRes.revokedNow, true);
  assert.equal(claimsByUid[uid].pro, false);
});
