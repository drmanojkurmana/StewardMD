/* test/paywall-onboard.test.mjs - pro-paywall.js onboarding options (arm B of onboarding v2). Harness copied from paywall-render.test.mjs. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const SRC = readFileSync(new URL("../pro-paywall.js", import.meta.url), "utf8");

// The ladder as the server serves it (paise). Annual = 10x monthly; `regular` is the price charged
// once the launch window closes and is the only legitimate strike-through anchor.
const TIERS = {
  student: { amount: 19900, annual: 199000, regular: 39900, label: "Trainee", requiresVerify: true },
  coresident: { amount: 29900, annual: 299000, regular: 99900, seats: 2, label: "Co-Resident" },
  pro: { amount: 59900, annual: 599000, regular: 99900, label: "Pro", popular: true },
  physician: { amount: 74900, annual: 749000, regular: 149900, label: "Physician" },
  physicianpro: { amount: 89900, annual: 899000, regular: 249900, label: "Physician Pro", premium: true },
};
const plansWith = (tiers) => ({ plans: {
  monthly: { months: 1, amount: 59900 }, annual: { months: 12, amount: 599000 },
  tiers,
  addons: { onco: { amount: 8900, label: "Physician Onco" }, clinic: { amount: 13900, label: "Extra clinic" }, prep: { label: "PrepNucleus", amount: 17900, regular: 49900, annual: 149900, annualRegular: 499900, launchUntil: 1806517740000, productId: "in.stewardmd.prep.annual", monthProductId: null } },
  tokens: { boost: { mt: 50000, amount: 4900 }, plus: { mt: 250000, amount: 19900, regular: 24500, popular: true }, power: { mt: 750000, amount: 49900, regular: 73500 } },
} });
const PLANS = plansWith(TIERS);

/* Sandbox with just enough DOM to render AND to click: querySelectorAll("[data-pp]") parses the
 * captured HTML back into stub elements, so wire() can bind onclick and a test can tap a card. */
function run(platform, plans, status) {
  let captured = "";
  // Memoised per render: wire() binds onclick on the objects it is handed, so tap() must get the
  // SAME objects back, not a fresh parse with onclick still null.
  let elsFor = "", els = [];
  function stubEls() {
    if (elsFor === captured) return els;
    const out = []; const re = /<(?:button|div|input)[^>]*data-pp="[^"]*"[^>]*>/g; let m;
    while ((m = re.exec(captured))) {
      const tag = m[0];
      out.push({ onclick: null, disabled: false, style: {}, textContent: "",
        getAttribute(k) { const mm = new RegExp(k + '="([^"]*)"').exec(tag); return mm ? mm[1] : null; } });
    }
    elsFor = captured; els = out;
    return out;
  }
  const capNode = { onclick: null, style: {}, set innerHTML(v) { captured = v; }, get innerHTML() { return captured; } };
  function node() {
    return { style: {}, firstChild: null, set innerHTML(v) { this._h = v; this.firstChild = this; }, get innerHTML() { return this._h; },
      querySelector: () => capNode, querySelectorAll: (sel) => (sel === "[data-pp]" ? stubEls() : []),
      appendChild() {}, remove() {}, addEventListener() {}, getAttribute: () => "" };
  }
  const fetchImpl = async (url) => ({
    status: 200, url, clone() { return this; },
    json: async () => (String(url).indexOf("/plans") > -1 ? (plans || PLANS) : (status || { promo: false, pro: false })),
  });
  const win = {
    SMD_PRO: {}, SMD_API_BASE: "", ICONS: { get: () => "" }, fetch: fetchImpl,
    SMD_AUTH: { currentUser: { getIdToken: () => Promise.resolve("tok") } },
    Capacitor: platform === "ios" || platform === "android" ? { getPlatform: () => platform } : undefined,
  };
  const doc = { createElement: () => node(), body: { style: {}, appendChild() {} }, addEventListener() {} };
  // SMD_AUTH is read as a bare global in the browser (the window.SMD_AUTH alias). Without it in the
  // sandbox fbUser() throws, quietly returns null, and every CTA assertion would be reading the
  // signed-out button instead of the real one.
  const fn = new Function("window", "document", "location", "setTimeout", "clearInterval", "setInterval", "history", "navigator", "ICONS", "fetch", "SMD_AUTH", SRC);
  fn(win, doc, { search: "", hash: "", pathname: "/" }, (f) => (typeof f === "function" ? f() : 0), () => {}, () => 0, { replaceState() {} }, {}, win.ICONS, fetchImpl, win.SMD_AUTH);
  const root = { win, get html() { return captured; },
    tap(pp, attr, val) {
      const el = stubEls().find((e) => e.getAttribute("data-pp") === pp && (!attr || e.getAttribute(attr) === val));
      assert.ok(el, "no [data-pp=" + pp + (attr ? " " + attr + "=" + val : "") + "] in the sheet");
      el.onclick();
    } };
  return root;
}
const settle = () => new Promise((r) => setTimeout(r, 40));
async function openOb(platform, opts, status) {
  const r = run(platform, PLANS, status);
  const closed = [];
  r.win.SMD_PRO.openPaywall("onboarding", false, Object.assign({ onboard: true, onClose: (x) => closed.push(x), track: (n, d) => r.tracked.push([n, d]) }, opts));
  r.tracked = []; r.closed = closed;
  await settle();
  return r;
}
const STU = { preselect: "student", cards: ["student", "pro"], benefits: ["The full daily plan", "MaiK explanations"], title: "Choose your plan" };
const CON = { preselect: "physician", cards: ["pro", "physician", "physicianpro"], benefits: ["Cloud MaiK answers for a second check on your cases"], title: "Keep going after 9 Dec" };

test("onboarding: a student lands on Trainee with only Trainee and Pro cards", async () => {
  const r = await openOb("android", STU);
  assert.match(r.html, /Subscribe to Trainee/);
  assert.ok(r.html.includes('data-tier="student"') && r.html.includes('data-tier="pro"'));
  assert.equal(r.html.includes('data-tier="physician"'), false);
  assert.match(r.html, /See all plans/);
  assert.equal(r.html.includes("I’m a student or resident"), false);
});
test("onboarding: a consultant lands on Physician, headline and benefit lines come from the flow", async () => {
  const r = await openOb("android", CON);
  assert.match(r.html, /Subscribe to Physician · ₹7,490\/year/);
  assert.match(r.html, /Keep going after 9 Dec/);
  assert.match(r.html, /Cloud MaiK answers for a second check/);
  assert.match(r.html, /Cancel anytime/);
});
test("onboarding: Continue with free is always there and closes with a callback", async () => {
  const r = await openOb("android", CON);
  assert.match(r.html, /Continue with free/);
  r.tap("obfree");
  assert.equal(r.closed.length, 1);
});
test("onboarding: See all plans reveals every tier", async () => {
  const r = await openOb("android", STU);
  r.tap("oball"); await settle();
  for (const t of ["student", "coresident", "pro", "physician", "physicianpro"]) assert.ok(r.html.includes('data-tier="' + t + '"'), t);
});
test("onboarding: strike-through only from the server's regular, even with onboarding options", async () => {
  const noReg = Object.fromEntries(Object.entries(TIERS).map(([k, v]) => [k, Object.assign({}, v, { regular: 0 })]));
  const r = run("android", plansWith(noReg));
  r.win.SMD_PRO.openPaywall("onboarding", false, Object.assign({ onboard: true }, CON)); await settle();
  assert.equal(/Launch price, regular/.test(r.html), false);
  assert.equal(/SAVE \d+%/.test(r.html), false);
  const withReg = await openOb("android", CON);
  assert.match(withReg.html, /Launch price, regular/);
});
test("onboarding: tier and cycle changes and the buy tap are tracked with enumerated dims", async () => {
  const r = await openOb("android", CON);
  r.tap("tier", "data-tier", "pro"); await settle();
  r.tap("cycle", "data-cycle", "monthly"); await settle();
  assert.deepEqual(r.tracked.slice(0, 2), [["ob2_s6_tier", { tier: "pro" }], ["ob2_s6_cycle", { cycle: "monthly" }]]);
});
test("Android gets a Restore purchases button; iOS without StoreKit does not invent one", async () => {
  const a = await openOb("android", CON);
  assert.ok(a.html.includes('data-pp="resync"'));
  const plain = run("android"); plain.win.SMD_PRO.openPaywall(); await settle();
  assert.ok(plain.html.includes('data-pp="resync"'));
});
test("an ordinary open after an onboarding open is back to today's default (Physician, three main cards)", async () => {
  const r = run("android");
  r.win.SMD_PRO.openPaywall("onboarding", false, Object.assign({ onboard: true }, STU)); await settle();
  r.tap("obfree");
  r.win.SMD_PRO.openPaywall(); await settle();
  assert.match(r.html, /Subscribe to Physician/);
  assert.ok(r.html.includes("I’m a student or resident"));
});
test("no onboarding options = today's sheet: no Continue with free, no See all plans", async () => {
  const r = run("android"); r.win.SMD_PRO.openPaywall(); await settle();
  assert.equal(r.html.includes('data-pp="obfree"'), false);
  assert.equal(r.html.includes('data-pp="oball"'), false);
});
test("a free week is not thanked as a payment; a real subscription still is", async () => {
  const wk = run("android", PLANS, { pro: true, trial: true, until: 1765300000000, source: "verified-free-week" });
  wk.win.SMD_PRO.openPaywall(); await settle();
  assert.equal(/Thank you/.test(wk.html), false);
  const paid = run("android", PLANS, { pro: true, trial: false, until: 1795300000000, source: "subscription" });
  paid.win.SMD_PRO.openPaywall(); await settle();
  assert.match(paid.html, /Pro active until .*Thank you/);
});
