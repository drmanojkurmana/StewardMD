/* One rule for which modules an account may open (functions/_module_access.js, owner 2026-12-19).
 * Off today (subscriptions not live): every signed-in account gets every module and the bank serves module files as
 * before. On (MODULE_SUBSCRIPTIONS_LIVE=1): a module's own files answer 402 to an account without the plan. */
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const CLAIMS = { "tok-a": { sub: "u-a", email: "a@example.com", email_verified: true } };
const realAuth = await import("../functions/_fbauth.js");
const claimsOf = (req) => CLAIMS[(req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")] || null;
mock.module("../functions/_fbauth.js", {
  namedExports: { ...realAuth, verifiedClaimsFor: async (req) => claimsOf(req) },
});

const MA = await import("../functions/_module_access.js");
const bank = await import("../functions/api/prep/bank/[[path]].js");
const gate = await import("../functions/_prep_bank_gate.js");
const access = await import("../functions/api/access.js");

const PACK = "app/anatomotion/upper-limb.1234abcd.bin.gz";
function r2(files) { return { get: async (k) => (k in files ? { body: files[k], httpEtag: '"e1"', size: 3 } : null) }; }
async function signed(path, token, sess) {
  const ts = Math.floor(Date.now() / 1000), nonce = "n_" + Math.random().toString(36).slice(2);
  const h = new Headers({ Origin: "https://localhost", "X-SMD-Device": "dev-1", Authorization: "Bearer " + token,
    "X-SMD-Session": sess.sessionId, "X-SMD-Timestamp": String(ts), "X-SMD-Nonce": nonce,
    "X-SMD-Signature": await gate.hmacSha256Hex(sess.sessionKey, `${ts}:${path}:${nonce}`) });
  return new Request("https://stewardmd.in/api/prep/bank/" + path, { method: "GET", headers: h });
}
function env(extra) {
  return Object.assign({ PREP_BANK_ENFORCE: "1", WATERMARK_SECRET: "test-secret", PREP_BANK_R2: r2({ ["prep-bank/" + PACK]: "abc" }) }, extra || {});
}

test("module ids map their own bank folders, and nothing else", () => {
  assert.equal(MA.moduleForBankPath(PACK), "anatomotion");
  assert.equal(MA.moduleForBankPath("app/clinix/heart-sounds/audio/hs01/a.mp4"), "clinix");
  assert.equal(MA.moduleForBankPath("app/kardia/media/clips/x.mp4"), "kardiox");
  assert.equal(MA.moduleForBankPath("v5/pyq/index.json"), null);
  assert.equal(MA.moduleForBankPath("app/unknown/x.webp"), null);
});

test("the client and the server list the same module ids", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../smd-sso.js", import.meta.url), "utf8");
  const block = src.slice(src.indexOf("var MODULES = {"), src.indexOf("};", src.indexOf("var MODULES = {")));
  const ids = [...block.matchAll(/^\s+([a-z]+): \{ name:/gm)].map((m) => m[1]).sort();
  assert.deepEqual(ids, Object.keys(MA.MODULES).sort());
});

test("subscriptions off: a signed-in account opens every module and gets the module's files", async () => {
  gate.resetBankGateMemory();
  const e = env();
  assert.equal(MA.subscriptionsLive(e), false);
  const map = await MA.accessMap(e, new Request("https://stewardmd.in/api/access", { headers: { Authorization: "Bearer tok-a" } }));
  assert.equal(map.subscriptionsLive, false);
  assert.ok(Object.values(map.modules).every((v) => v === true));
  const sess = await gate.mintBankSession({ id: "fb:u-a" }, e);
  const r = await bank.onRequestGet({ env: e, params: { path: PACK.split("/") }, request: await signed(PACK, "tok-a", sess) });
  assert.equal(r.status, 200);
});

test("subscriptions live: the module's files answer 402 with the Pro explainer for an account without the plan", async () => {
  gate.resetBankGateMemory();
  const e = env({ MODULE_SUBSCRIPTIONS_LIVE: "1" });
  const sess = await gate.mintBankSession({ id: "fb:u-a" }, e);
  const r = await bank.onRequestGet({ env: e, params: { path: PACK.split("/") }, request: await signed(PACK, "tok-a", sess) });
  assert.equal(r.status, 402);
  const j = await r.json();
  assert.equal(j.needsPro, true);
  assert.equal(j.module, "anatomotion");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://localhost", "the app can read the refusal");
  const map = await MA.accessMap(e, new Request("https://stewardmd.in/api/access", { headers: { Authorization: "Bearer tok-a" } }));
  assert.equal(map.subscriptionsLive, true);
  assert.equal(map.modules.anatomotion, false);
});

test("GET /api/access: signed-in only, and the map for that account", async () => {
  const guest = await access.onRequestGet({ request: new Request("https://stewardmd.in/api/access"), env: env() });
  assert.equal(guest.status, 401);
  const r = await access.onRequestGet({ request: new Request("https://stewardmd.in/api/access", { headers: { Authorization: "Bearer tok-a" } }), env: env() });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.subscriptionsLive, false);
  assert.equal(j.modules.anatomotion, true);
});
