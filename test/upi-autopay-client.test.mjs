import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FLAGS_SRC = readFileSync(new URL("../upi-autopay-flags.js", import.meta.url), "utf8");
const PAYWALL_SRC = readFileSync(new URL("../pro-paywall.js", import.meta.url), "utf8");
const SBR_SRC = readFileSync(new URL("../sidebar-redesign.js", import.meta.url), "utf8");

const TIERS = {
  student: { amount: 19900, annual: 199000, regular: 39900, label: "Trainee", requiresVerify: true },
  coresident: { amount: 29900, annual: 299000, regular: 99900, seats: 2, label: "Co-Resident" },
  pro: { amount: 59900, annual: 599000, regular: 99900, label: "Pro", popular: true },
  physician: { amount: 74900, annual: 749000, regular: 149900, label: "Physician" },
  physicianpro: { amount: 89900, annual: 899000, regular: 249900, label: "Physician Pro", premium: true },
};

function makePlans(extra = {}) {
  return Object.assign({
    plans: {
      monthly: { months: 1, amount: 59900 },
      annual: { months: 12, amount: 599000 },
      tiers: TIERS,
      addons: { onco: { amount: 8900, label: "Physician Onco" } },
      tokens: { boost: { mt: 50000, amount: 4900 } },
    },
  }, extra);
}

function makeStorage(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
  };
}

function loadFlags({ search = "", storage = {} } = {}) {
  const ls = makeStorage(storage);
  const win = { localStorage: ls, location: { search } };
  const fn = new Function("window", "globalThis", "module", FLAGS_SRC);
  const mod = { exports: {} };
  fn(win, win, mod);
  return { api: win.SMD_UPI_AUTOPAY_FLAGS, ls };
}

function runPaywall({ platform = "web", plans, status, search = "", storage = {}, fetchSpy, rzpSpy } = {}) {
  let captured = "";
  let elsFor = "";
  let els = [];
  function stubEls() {
    if (elsFor === captured) return els;
    const out = [];
    const re = /<(?:button|div|input)[^>]*data-pp="[^"]*"[^>]*>/g;
    let m;
    while ((m = re.exec(captured))) {
      const tag = m[0];
      out.push({
        onclick: null,
        disabled: false,
        style: {},
        textContent: "",
        getAttribute(k) {
          const mm = new RegExp(k + '="([^"]*)"').exec(tag);
          return mm ? mm[1] : null;
        },
      });
    }
    elsFor = captured;
    els = out;
    return out;
  }
  const capNode = { onclick: null, style: {}, set innerHTML(v) { captured = v; }, get innerHTML() { return captured; } };
  function node() {
    return {
      style: {},
      firstChild: null,
      set innerHTML(v) { this._h = v; this.firstChild = this; },
      get innerHTML() { return this._h; },
      querySelector: () => capNode,
      querySelectorAll: (sel) => (sel === "[data-pp]" ? stubEls() : []),
      appendChild() {},
      remove() {},
      addEventListener() {},
      getAttribute: () => "",
    };
  }

  const ls = makeStorage(storage);
  const flagMod = loadFlags({ search, storage });
  const rzpCalls = [];
  function RazorpayCtor(opts) {
    this.opts = opts;
    rzpCalls.push(opts);
    if (rzpSpy) rzpSpy(opts);
  }
  RazorpayCtor.prototype.on = function () {};
  RazorpayCtor.prototype.open = function () { this._opened = true; };

  const fetchImpl = async (url, init) => {
    if (fetchSpy) {
      const custom = await fetchSpy(url, init);
      if (custom) return custom;
    }
    if (String(url).indexOf("/plans") > -1) {
      return { status: 200, url, clone() { return this; }, json: async () => (plans || makePlans()) };
    }
    if (String(url).indexOf("/api/billing/razorpay/subscription") > -1) {
      return {
        status: 200, url, clone() { return this; },
        json: async () => ({ subscriptionId: "sub_mock_1", keyId: "rzp_test_k", plan: "physician:monthly", label: "Physician (Monthly)", amount: 74900, currency: "INR" }),
      };
    }
    return { status: 200, url, clone() { return this; }, json: async () => (status || { promo: false, pro: false }) };
  };

  const win = {
    SMD_PRO: {},
    SMD_API_BASE: "",
    SMD_UPI_AUTOPAY_FLAGS: flagMod.api,
    ICONS: { get: () => "" },
    fetch: fetchImpl,
    localStorage: ls,
    Razorpay: RazorpayCtor,
    SMD_IAP: platform === "ios" ? { purchase: () => Promise.resolve(), restore: () => Promise.resolve(), getProducts: async (ids) => ids.map((id) => ({ id, price: "\u20b9749.00", priceAmount: 749 })) } : undefined,
    SMD_AUTH: { currentUser: { getIdToken: () => Promise.resolve("tok") } },
    Capacitor: platform === "ios" || platform === "android" ? { getPlatform: () => platform } : undefined,
  };
  const doc = { createElement: () => node(), body: { style: {}, appendChild() {} }, head: { appendChild() {} }, addEventListener() {} };
  const fn = new Function("window", "document", "location", "localStorage", "setTimeout", "clearInterval", "setInterval", "history", "navigator", "ICONS", "fetch", "SMD_AUTH", "Razorpay", "SMD_UPI_AUTOPAY_FLAGS", "SMD_IAP", PAYWALL_SRC);
  fn(win, doc, { search, hash: "", pathname: "/" }, ls, (f) => (typeof f === "function" ? f() : 0), () => {}, () => 0, { replaceState() {} }, {}, win.ICONS, fetchImpl, win.SMD_AUTH, RazorpayCtor, flagMod.api, win.SMD_IAP);

  return {
    win,
    rzpCalls,
    get html() { return captured; },
    tap(pp, attr, val) {
      const el = stubEls().find((e) => e.getAttribute("data-pp") === pp && (!attr || e.getAttribute(attr) === val));
      assert.ok(el, "missing [data-pp=" + pp + (attr ? " " + attr + "=" + val : "") + "]");
      el.onclick();
      return el;
    },
  };
}

const settle = () => new Promise((r) => setTimeout(r, 40));

test("upi-autopay-flags.js defaults ON and resolves ?upiautopay -> localStorage -> default", () => {
  assert.equal(loadFlags().api.on(), true);
  assert.equal(loadFlags({ storage: { smd_upi_autopay: "1" } }).api.on(), true);
  assert.equal(loadFlags({ search: "?upiautopay=1" }).api.on(), true);
  assert.equal(loadFlags({ search: "?upiautopay=0", storage: { smd_upi_autopay: "1" } }).api.on(), false);

  const { api, ls } = loadFlags();
  assert.equal(api.set("smd_upi_autopay", true), true);
  assert.equal(ls.getItem("smd_upi_autopay"), "1");
  assert.equal(api.on(), true);
  assert.equal(api.set("smd_upi_autopay", false), true);
  assert.equal(ls.getItem("smd_upi_autopay"), "0");
  assert.equal(api.on(), false);
});

test("ES5 + no em-dash discipline on new client code", () => {
  assert.ok(!/\b(let|const|class)\s|=>|`/.test(FLAGS_SRC), "upi-autopay-flags.js must be pure ES5");
  const uiLines = FLAGS_SRC.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  assert.ok(!uiLines.includes("—") && !uiLines.includes("–"), "no em-dash or en-dash in flags");
  const sbrNew = SBR_SRC.slice(SBR_SRC.indexOf("function subSectionHTML"), SBR_SRC.indexOf("// Software Update"));
  assert.ok(!/\b(let|const|class)\s|=>|`/.test(sbrNew), "new Settings subscription code must be ES5");
  assert.ok(!sbrNew.includes("—") && !sbrNew.includes("–"), "no em-dash or en-dash in Settings subscription code");
});

test("UPI AutoPay button gating: flag OFF or server OFF or annual or iOS never offers it", async () => {
  // 1. Flag OFF + server ON + monthly -> hidden
  let r = runPaywall({
    platform: "web",
    search: "?upiautopay=0",
    plans: makePlans({ rzpSubsOn: true }),
    status: { pro: false, rzpSubsOn: true },
  });
  r.win.SMD_PRO.openPaywall();
  await settle();
  r.tap("cycle", "data-cycle", "monthly");
  assert.ok(!r.html.includes("Pay monthly with UPI AutoPay"), "hidden when flag is off");

  // 2. Flag ON + server OFF + monthly -> hidden
  r = runPaywall({
    platform: "web",
    search: "?upiautopay=1",
    plans: makePlans(),
    status: { pro: false },
  });
  r.win.SMD_PRO.openPaywall();
  await settle();
  r.tap("cycle", "data-cycle", "monthly");
  assert.ok(!r.html.includes("Pay monthly with UPI AutoPay"), "hidden when server RZP_SUBS_ON is off");

  // 3. Flag ON + server ON + annual -> hidden
  r = runPaywall({
    platform: "web",
    search: "?upiautopay=1",
    plans: makePlans({ rzpSubsOn: true }),
    status: { pro: false, rzpSubsOn: true },
  });
  r.win.SMD_PRO.openPaywall();
  await settle();
  assert.ok(!r.html.includes("Pay monthly with UPI AutoPay"), "hidden on annual cycle");

  // 4. Flag ON + server ON + iOS + monthly -> hidden (iOS keeps App Store IAP)
  r = runPaywall({
    platform: "ios",
    search: "?upiautopay=1",
    plans: makePlans({ rzpSubsOn: true }),
    status: { pro: false, rzpSubsOn: true },
  });
  r.win.SMD_PRO.openPaywall();
  await settle();
  r.tap("cycle", "data-cycle", "monthly");
  assert.ok(!r.html.includes("Pay monthly with UPI AutoPay"), "never offered on iOS");
});

test("UPI AutoPay button shows on monthly web & Android when flag+server ON, respects plan map, and opens Razorpay subscription_id", async () => {
  const requests = [];
  for (const plat of ["web", "android"]) {
    const r = runPaywall({
      platform: plat,
      search: "?upiautopay=1",
      plans: makePlans({ rzpSubsOn: true, rzpSubsPlans: { "physician:monthly": true, "pro:monthly": false } }),
      status: { pro: false, rzpSubsOn: true },
      fetchSpy: async (url, init) => { requests.push({ url, init }); return null; },
    });
    r.win.SMD_PRO.openPaywall();
    await settle();
    r.tap("cycle", "data-cycle", "monthly");
    assert.ok(r.html.includes("Pay monthly with UPI AutoPay"), plat + " shows UPI AutoPay button on monthly configured tier");
    assert.ok(r.html.includes('data-pp="buy-sub"'));

    // Switch to Pro (unconfigured in rzpSubsPlans) -> hidden
    r.tap("tier", "data-tier", "pro");
    assert.ok(!r.html.includes("Pay monthly with UPI AutoPay"), plat + " hides AutoPay for tier with no RZP_PLAN_ID");

    // Back to Physician -> tap Pay monthly with UPI AutoPay -> calls /api/billing/razorpay/subscription and passes subscription_id to Razorpay
    r.tap("tier", "data-tier", "physician");
    r.tap("buy-sub");
    await settle();
    const subReq = requests.find((x) => String(x.url).includes("/api/billing/razorpay/subscription"));
    assert.ok(subReq, plat + " posted to /api/billing/razorpay/subscription");
    assert.deepEqual(JSON.parse(subReq.init.body), { tier: "physician", cycle: "monthly" });
    assert.equal(r.rzpCalls.length, 1);
    assert.equal(r.rzpCalls[0].subscription_id, "sub_mock_1");
    assert.equal(r.rzpCalls[0].order_id, undefined, "subscription checkout passes subscription_id, not order_id");
    assert.equal(r.rzpCalls[0].key, "rzp_test_k");
  }
});

test("active mandate in /api/billing/status shows manage button and status note in paywall", async () => {
  const r = runPaywall({
    platform: "android",
    search: "?upiautopay=1",
    plans: makePlans({ rzpSubsOn: true }),
    status: {
      pro: true,
      rzpSubsOn: true,
      until: Date.UTC(2026, 11, 25),
      subscription: {
        subscriptionId: "sub_live_1",
        planKey: "physician:monthly",
        planLabel: "Physician (Monthly)",
        status: "active",
        cancelAtPeriodEnd: false,
        chargeAt: Date.UTC(2026, 11, 25),
        currentEnd: Date.UTC(2026, 11, 25),
        canCancel: true,
      },
    },
  });
  r.win.SMD_PRO.openPaywall();
  await settle();
  r.tap("cycle", "data-cycle", "monthly");
  assert.ok(r.html.includes("UPI AutoPay active"), "shows active mandate status note");
  assert.ok(r.html.includes('data-pp="manage-sub"'), "offers manage in Settings when mandate already active");
  assert.ok(!r.html.includes('data-pp="buy-sub"'), "does not duplicate create-mandate button when already active");
});
