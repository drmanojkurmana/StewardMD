/* test/iap-client.test.mjs — client iap.js finish-after-confirm & unfinished recovery tests.
 * Loads the real ES5 IIFE (iap.js) in a minimal window stub with mocked Capacitor.Plugins.Iap and fetch. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const IAP_SRC = readFileSync(new URL("../iap.js", import.meta.url), "utf8");
const settle = () => new Promise((r) => setTimeout(r, 20));

function createHarness(opts = {}) {
  const events = [];
  const finishCalls = [];
  const verifyRequests = [];
  const syncCalls = [];
  const listeners = {};
  let unfinishedList = (opts.unfinished || []).slice();
  let authCb = null;
  let user = opts.signedIn === false ? null : {
    uid: opts.uid || "u1",
    getIdToken: async () => opts.idToken || "fb-tok-1",
  };

  const plugin = {
    getProducts: async ({ productIds }) => ({ products: productIds.map((id) => ({ id, price: "₹49" })) }),
    purchase: async ({ productId }) => {
      events.push("native.purchase:" + productId);
      if (opts.onPurchase) return opts.onPurchase(productId);
      return { transactionId: opts.txId || "TX-100", originalTransactionId: opts.txId || "TX-100", productId };
    },
    restore: async () => {
      events.push("native.restore");
      return { entitlements: opts.entitlements || [] };
    },
    finishTransaction: async ({ transactionId }) => {
      events.push("native.finishTransaction:" + transactionId);
      finishCalls.push(transactionId);
      unfinishedList = unfinishedList.filter((t) => t.transactionId !== transactionId);
      if (opts.onFinish) return opts.onFinish(transactionId);
      return { finished: true, transactionId };
    },
    unfinishedTransactions: async () => {
      events.push("native.unfinishedTransactions");
      return { transactions: unfinishedList.slice() };
    },
    addListener: (name, fn) => {
      listeners[name] = listeners[name] || [];
      listeners[name].push(fn);
      return { remove: () => {} };
    },
  };

  const fetchImpl = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : {};
    events.push("server.verify:" + body.purchaseToken);
    verifyRequests.push({ url, headers: (init && init.headers) || {}, body });
    if (opts.onVerify) return opts.onVerify(body, verifyRequests.length);
    return { status: 200, json: async () => ({ ok: true, valid: true, expiresAt: null }) };
  };

  const win = {
    SMD_API_BASE: "https://stewardmd.in",
    Capacitor: {
      getPlatform: () => opts.platform || "ios",
      Plugins: opts.noPlugin ? {} : { Iap: plugin },
    },
    SMD_AUTH: opts.noAuth ? undefined : {
      get currentUser() { return user; },
      onAuthStateChanged: (cb) => { authCb = cb; },
    },
    SMD_PRO: {
      sync: () => { syncCalls.push(Date.now()); return Promise.resolve({}); },
    },
    fetch: fetchImpl,
    localStorage: opts.storage ? { getItem: (k) => (k in opts.storage ? opts.storage[k] : null) } : undefined,
  };

  const fn = new Function("window", "fetch", "setTimeout", IAP_SRC);
  fn(win, fetchImpl, setTimeout);

  return {
    win,
    iap: win.SMD_IAP,
    events,
    finishCalls,
    verifyRequests,
    syncCalls,
    emitUpdate: (tx) => (listeners.transactionUpdated || []).forEach((f) => f(tx)),
    signIn: (nextUser) => {
      user = nextUser || { uid: "u2", getIdToken: async () => "fb-tok-2" };
      if (authCb) authCb(user);
    },
    setUnfinished: (next) => { unfinishedList = next.slice(); },
  };
}

test("iap.js is valid ES5-style IIFE without let/const/arrow/class/template literals", () => {
  assert.ok(!/\b(let|const|class)\b/.test(IAP_SRC), "no let/const/class in client ES5 IIFE");
  assert.ok(!/=>/.test(IAP_SRC), "no arrow functions in client ES5 IIFE");
  assert.ok(!/`/.test(IAP_SRC), "no template literals in client ES5 IIFE");
});

test("purchase() calls finishTransaction ONLY AFTER server 2xx verify succeeds", async () => {
  const h = createHarness({
    txId: "TX-500",
    onVerify: async () => ({ status: 200, json: async () => ({ ok: true, valid: true, tokens: 50000 }) }),
  });
  await settle();
  h.events.length = 0;
  const res = await h.iap.purchase("in.stewardmd.tokens.boost");
  assert.equal(res.ok, true);
  assert.equal(res.productId, "in.stewardmd.tokens.boost");
  assert.deepEqual(h.events, [
    "native.purchase:in.stewardmd.tokens.boost",
    "server.verify:TX-500",
    "native.finishTransaction:TX-500",
  ]);
  assert.deepEqual(h.finishCalls, ["TX-500"]);
  assert.equal(h.verifyRequests[0].body.platform, "apple");
  assert.equal(h.verifyRequests[0].body.productId, "in.stewardmd.tokens.boost");
  assert.equal(h.verifyRequests[0].body.purchaseToken, "TX-500");
  assert.equal(h.verifyRequests[0].headers.Authorization, "Bearer fb-tok-1");
});

test("purchase() does NOT call finishTransaction on network error", async () => {
  const h = createHarness({
    txId: "TX-NET-ERR",
    onVerify: async () => { throw new Error("network down"); },
  });
  await assert.rejects(() => h.iap.purchase("in.stewardmd.tokens.boost"), /network down/);
  assert.deepEqual(h.finishCalls, [], "transaction must remain unfinished on network failure");
});

test("purchase() does NOT call finishTransaction on non-2xx server responses (500, 502, 402, 501, 409)", async () => {
  for (const c of [
    { status: 500, body: { ok: false, error: "fulfil-failed" }, expected: "fulfil-failed" },
    { status: 502, body: { ok: false, valid: true, reason: "credit-failed" }, expected: "credit-failed" },
    { status: 402, body: { ok: false, valid: false, reason: "product-mismatch" }, expected: "product-mismatch" },
    { status: 501, body: { error: "iap-not-configured" }, expected: "not-configured" },
    { status: 409, body: { ok: false, valid: true, already: true }, expected: "verify-failed" },
  ]) {
    const h = createHarness({
      txId: "TX-" + c.status,
      onVerify: async () => ({ status: c.status, json: async () => c.body }),
    });
    await assert.rejects(
      () => h.iap.purchase("in.stewardmd.care.25"),
      (err) => err && err.code === c.expected
    );
    assert.deepEqual(h.finishCalls, [], "HTTP " + c.status + " must NOT finish transaction");
  }
});

test("purchase() finishes transaction on 2xx already:true (idempotent recovery) and handles cancel/pending", async () => {
  const hAlready = createHarness({
    txId: "TX-DUP",
    onVerify: async () => ({ status: 200, json: async () => ({ ok: true, valid: true, already: true }) }),
  });
  const okRes = await hAlready.iap.purchase("in.stewardmd.tokens.plus");
  assert.equal(okRes.ok, true);
  assert.deepEqual(hAlready.finishCalls, ["TX-DUP"]);

  const hCancel = createHarness({ onPurchase: async () => ({ cancelled: true }) });
  await assert.rejects(() => hCancel.iap.purchase("in.stewardmd.pro.monthly"), (e) => e.code === "cancelled");
  assert.equal(hCancel.verifyRequests.length, 0);
  assert.equal(hCancel.finishCalls.length, 0);

  const hPend = createHarness({ onPurchase: async () => ({ pending: true }) });
  await assert.rejects(() => hPend.iap.purchase("in.stewardmd.pro.monthly"), (e) => e.code === "pending");
  assert.equal(hPend.verifyRequests.length, 0);
  assert.equal(hPend.finishCalls.length, 0);
});

test("startup recovery drains Transaction.unfinished in verify-then-finish order when signed in", async () => {
  const h = createHarness({
    unfinished: [
      { transactionId: "TX-U1", originalTransactionId: "TX-U1", productId: "in.stewardmd.tokens.boost" },
      { transactionId: "TX-U2", originalTransactionId: "TX-U2", productId: "in.stewardmd.care.25" },
    ],
  });
  await settle();
  assert.deepEqual(h.events, [
    "native.unfinishedTransactions",
    "server.verify:TX-U1",
    "native.finishTransaction:TX-U1",
    "server.verify:TX-U2",
    "native.finishTransaction:TX-U2",
  ]);
  assert.deepEqual(h.finishCalls, ["TX-U1", "TX-U2"]);
  assert.ok(h.syncCalls.length >= 1, "SMD_PRO.sync called after recovering unfinished transactions");
});

test("signed-out startup defers unfinishedTransactions until onAuthStateChanged signs user in", async () => {
  const h = createHarness({
    signedIn: false,
    unfinished: [
      { transactionId: "TX-WAIT-1", originalTransactionId: "TX-WAIT-1", productId: "in.stewardmd.scribe.50" },
    ],
  });
  await settle();
  assert.equal(h.verifyRequests.length, 0, "does not post to server before sign-in");
  assert.deepEqual(h.finishCalls, [], "does not finish before sign-in");

  h.signIn();
  await settle();
  assert.equal(h.verifyRequests.length, 1);
  assert.equal(h.verifyRequests[0].body.purchaseToken, "TX-WAIT-1");
  assert.deepEqual(h.finishCalls, ["TX-WAIT-1"]);
});

test("unfinished failure on first item leaves it unfinished without blocking second item", async () => {
  const h = createHarness({
    unfinished: [
      { transactionId: "TX-FAIL", originalTransactionId: "TX-FAIL", productId: "in.stewardmd.tokens.boost" },
      { transactionId: "TX-OK", originalTransactionId: "TX-OK", productId: "in.stewardmd.care.100" },
    ],
    onVerify: async (body) => {
      if (body.purchaseToken === "TX-FAIL") return { status: 500, json: async () => ({ ok: false, error: "fulfil-failed" }) };
      return { status: 200, json: async () => ({ ok: true, valid: true }) };
    },
  });
  await settle();
  assert.deepEqual(h.finishCalls, ["TX-OK"]);
});

test("Transaction.updates listener verifies and finishes, and dedupes concurrent updates for same id", async () => {
  let releaseVerify;
  const verifyGate = new Promise((r) => { releaseVerify = r; });
  const h = createHarness({
    onVerify: async () => {
      await verifyGate;
      return { status: 200, json: async () => ({ ok: true, valid: true }) };
    },
  });
  await settle();

  const tx = { transactionId: "TX-UPD-1", originalTransactionId: "TX-UPD-1", productId: "in.stewardmd.pro.monthly" };
  h.emitUpdate(tx);
  h.emitUpdate(tx);
  await settle();
  assert.equal(h.verifyRequests.length, 1, "concurrent duplicate update coalesced");
  assert.deepEqual(h.finishCalls, [], "still waiting for verify");

  releaseVerify();
  await settle();
  assert.equal(h.verifyRequests.length, 1, "no second verify call after settle");
  assert.deepEqual(h.finishCalls, ["TX-UPD-1"]);
  assert.ok(h.syncCalls.length >= 1);
});

test("non-iOS platform leaves SMD_IAP.available() false and performs zero startup plugin/network calls", async () => {
  const h = createHarness({
    platform: "android",
    unfinished: [{ transactionId: "TX-IGNORED", productId: "in.stewardmd.tokens.boost" }],
  });
  await settle();
  assert.equal(h.iap.available(), false);
  assert.equal(h.events.length, 0);
  assert.equal(h.verifyRequests.length, 0);
});

test("Android with smd_play_billing on: Play purchase is verified as platform google with the account id", async () => {
  const purchases = [];
  const h = createHarness({ platform: "android", storage: { smd_play_billing: "1" }, txId: "PLAY-TOKEN-1",
    onPurchase: (productId) => { purchases.push(productId); return { transactionId: "PLAY-TOKEN-1", purchaseToken: "PLAY-TOKEN-1", productId, platform: "google" }; } });
  await settle();
  assert.equal(h.iap.available(), true);
  assert.equal(h.iap.isPlay(), true);
  const r = await h.iap.purchase("in.stewardmd.rmd.publisher");
  assert.equal(r.ok, true);
  const v = h.verifyRequests.find((x) => x.body.purchaseToken === "PLAY-TOKEN-1");
  assert.equal(v.body.platform, "google");
  assert.equal(v.body.productId, "in.stewardmd.rmd.publisher");
});

test("Android with smd_play_billing off: still unavailable (Razorpay path unchanged)", async () => {
  const h = createHarness({ platform: "android", storage: { smd_play_billing: "0" } });
  await settle();
  assert.equal(h.iap.available(), false);
  assert.equal(h.iap.isPlay(), false);
});
