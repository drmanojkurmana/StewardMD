// The server refuses API calls without X-Firebase-AppCheck, so app-check-init.js attaches it to StewardMD's API only.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app-check-init.js", import.meta.url), "utf8");

function load(token, plugin) {
  const sent = [];
  const fake = (url, init) => { sent.push({ url, init }); return Promise.resolve("ok"); };
  const window = {
    Capacitor: { isNativePlatform: () => true, Plugins: { FirebaseAppCheck: plugin || { initialize: async () => {}, getToken: async () => ({ token }) } } },
    fetch: fake, CapacitorWebFetch: fake, Headers, localStorage: { removeItem() {} },
  };
  vm.runInNewContext(SRC, { window, console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: () => {}, Promise, Date });
  return { window, sent };
}

test("StewardMD API calls carry the App Check token, other headers kept", async () => {
  const { window, sent } = load("tok123");
  for (const url of ["/api/ai/explain", "https://stewardmd.in/api/queue/orgs", "https://api.stewardmd.in/drug?q=a"]) {
    await window.fetch(url, { method: "POST", headers: { Authorization: "Bearer x" } });
    await window.CapacitorWebFetch(url);
  }
  assert.equal(sent.length, 6);
  for (const s of sent) assert.equal(s.init.headers["X-Firebase-AppCheck"], "tok123", s.url);
  assert.equal(sent[0].init.headers.Authorization, "Bearer x");
  assert.equal(sent[0].init.method, "POST");
  await window.fetch("/api/x", { headers: new Headers({ A: "1" }) });
  assert.equal(sent.at(-1).init.headers.get("X-Firebase-AppCheck"), "tok123");
});

test("the token never goes to another host, and no token leaves the request unchanged", async () => {
  const a = load("tok123");
  for (const url of ["https://example.com/api/x", "https://stewardmd.in.evil.com/api/x", "https://media.stewardmd.in/a.jpg", "/vendor/x.js"]) await a.window.fetch(url);
  assert.ok(a.sent.every((s) => s.init === undefined));
  const b = load("");
  await b.window.fetch("/api/ai/explain");
  assert.equal(b.sent[0].init, undefined);
});

test("a token is asked for only after the native side is ready, and a failure is not retried at once", async () => {
  const log = [];
  let ready = false;
  const a = load("", { initialize: async () => { log.push("init"); await new Promise((r) => setTimeout(r, 20)); ready = true; }, getToken: async () => { log.push("get:" + ready); return { token: "t1" }; } });
  await Promise.all([a.window.fetch("/api/a"), a.window.fetch("/api/b")]);
  assert.deepEqual(log, ["init", "get:true", "get:true"]);
  assert.ok(a.sent.every((s) => s.init.headers["X-Firebase-AppCheck"] === "t1"));
  let asked = 0;
  const b = load("", { initialize: async () => {}, getToken: async () => { asked++; throw new Error("attest-failed"); } });
  await b.window.fetch("/api/a");
  await b.window.fetch("/api/b");
  assert.equal(asked, 1);
  assert.equal(b.sent.length, 2);
});
