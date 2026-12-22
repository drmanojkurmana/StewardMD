import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const realOrg = await import("../functions/_opd_org_store.js");
mock.module("../functions/_opd_org_store.js", { namedExports: { ...realOrg, getOrg: async () => null } });
const { onRequest } = await import("../functions/api/portal/[[path]].js");

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("pass-through folders answer unknown paths with a not-found page, not the app", () => {
  assert.equal(existsSync(new URL("../404.html", import.meta.url)), false, "a root 404.html would change the whole site");
  for (const d of ["_site", "wardsynq", "admin"]) assert.match(read(d + "/404.html"), /Not found/);
});

test("the enforced policy names the script origins and allows no other host", () => {
  const line = read("_headers").split("\n").find((l) => /^\s+Content-Security-Policy: script-src /.test(l));
  assert.ok(line);
  const sources = line.split("script-src ")[1].split(";")[0].split(" ");
  assert.ok(!sources.includes("*") && !sources.includes("https:") && !sources.includes("data:"), sources.join(" "));
});

test("portal: guessing hospital ids or codes is rate limited", async () => {
  const kv = new Map(), env = { MAIK_KV: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } } };
  let last;
  for (let i = 0; i < 21; i++) {
    last = await onRequest({ request: new Request("https://stewardmd.in/api/portal/redeem", { method: "POST", headers: { "CF-Connecting-IP": "9.9.9.9" }, body: JSON.stringify({ orgId: "nope" + i, grantId: "g", code: "000000" }) }), env, params: { path: ["redeem"] } });
  }
  assert.equal(last.status, 429);
});
