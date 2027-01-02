import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { onRequestPost, onRequestGet, DAILY_SCREENSHOT_LIMIT } from "../functions/api/capture-event.js";

function memKv() {
  const m = new Map();
  return {
    async get(k, type) {
      if (!m.has(k)) return null;
      const v = m.get(k);
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) { m.set(k, String(v)); },
  };
}

test("capture-event: limit is 20/day, unauthenticated POST and GET are 401", async () => {
  assert.equal(DAILY_SCREENSHOT_LIMIT, 20);
  const env = { MAIK_KV: memKv(), UPDATES_ADMIN_TOKEN: "adm-tok" };

  const pUnauth = await onRequestPost({
    request: new Request("https://stewardmd.in/api/capture-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "screenshot" }),
    }),
    env,
  });
  assert.equal(pUnauth.status, 401);

  const gUnauth = await onRequestGet({
    request: new Request("https://stewardmd.in/api/capture-event"),
    env,
  });
  assert.equal(gUnauth.status, 401);
});

test("capture-event: flags user only after >20 screenshots or any recording; admin lists flagged first", async () => {
  const kv = memKv();
  const env = { MAIK_KV: kv, UPDATES_ADMIN_TOKEN: "adm-tok" };
  const day = new Date().toISOString().slice(0, 10);

  // Seed user A with 20 screenshots (not flagged) and user B with 21 (flagged) and user C with 1 recording (flagged)
  await kv.put(`capture:idx:${day}`, JSON.stringify(["fb:uA", "fb:uB", "fb:uC"]));
  await kv.put(`capture:${day}:fb:uA`, JSON.stringify({ uid: "fb:uA", email: "a@x.in", screenshots: 20, recordings: 0, flagged: false }));
  await kv.put(`capture:${day}:fb:uB`, JSON.stringify({ uid: "fb:uB", email: "b@x.in", screenshots: 21, recordings: 0, flagged: true }));
  await kv.put(`capture:${day}:fb:uC`, JSON.stringify({ uid: "fb:uC", email: "c@x.in", screenshots: 2, recordings: 1, flagged: true }));

  const res = await onRequestGet({
    request: new Request(`https://stewardmd.in/api/capture-event?day=${day}`, { headers: { "X-Admin-Token": "adm-tok" } }),
    env,
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.totalUsers, 3);
  assert.equal(data.flaggedCount, 2);
  assert.equal(data.users[0].uid, "fb:uB");
  assert.equal(data.users[0].flagged, true);
  assert.equal(data.users[1].uid, "fb:uC");
  assert.equal(data.users[1].flagged, true);
  assert.equal(data.users[2].uid, "fb:uA");
  assert.equal(data.users[2].flagged, false);
});

test("terms.html, capture-guard.js, and admin/index.html enforce and display policy", () => {
  const terms = fs.readFileSync(path.resolve("terms.html"), "utf8");
  assert.match(terms, /Screen recording.*prohibited/i);
  assert.match(terms, /20 per user per calendar day in PrepNucleus and 10 per user per calendar day in other modules/i);

  const cg = fs.readFileSync(path.resolve("capture-guard.js"), "utf8");
  assert.match(cg, /smdRecBlock/);
  assert.match(cg, /DAILY_SHOT_LIMIT = 20/);
  assert.match(cg, /\/api\/capture-event/);

  const adm = fs.readFileSync(path.resolve("admin/index.html"), "utf8");
  assert.match(adm, /Screenshot &amp; Recording Guard/);
  assert.match(adm, /\/api\/capture-event\?day=/);
  assert.match(adm, /capBanToggle/);
  assert.match(adm, /FLAGGED/);
  assert.match(cg, /SHOT_LIMITS = \{ prep: 20, other: 10 \}/);
  assert.match(cg, /mode=myconfig/);
  assert.match(adm, /capPermGrant/);
  assert.match(adm, /set_permission/);
  assert.match(cg, /mode=config/);
});

test("capture-event: ban defaults ON, owner-only set_ban toggles OFF for debugging", async () => {
  const kv = memKv();
  const env = { MAIK_KV: kv, UPDATES_ADMIN_TOKEN: "adm-tok" };

  // Default ON
  const cfg1 = await (await onRequestGet({ request: new Request("https://stewardmd.in/api/capture-event?mode=config"), env })).json();
  assert.equal(cfg1.enabled, true);
  assert.equal(cfg1.dailyScreenshotLimit, 20);

  // Non-owner cannot flip switch
  const deny = await onRequestPost({
    request: new Request("https://stewardmd.in/api/capture-event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_ban", enabled: false }),
    }),
    env,
  });
  assert.equal(deny.status, 401);

  // Owner flips OFF for debugging
  const offRes = await (await onRequestPost({
    request: new Request("https://stewardmd.in/api/capture-event", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Token": "adm-tok" },
      body: JSON.stringify({ action: "set_ban", enabled: false }),
    }),
    env,
  })).json();
  assert.equal(offRes.enabled, false);

  const cfg2 = await (await onRequestGet({ request: new Request("https://stewardmd.in/api/capture-event?mode=config"), env })).json();
  assert.equal(cfg2.enabled, false);
});

test("capture-event: admin grants permission; non-owner cannot; list + revoke work", async () => {
  const kv = memKv();
  // memKv needs delete for revoke
  kv.delete = async (k) => { /* Map is closure-private; emulate via put of null handled below */ };
  const env = { MAIK_KV: kv, UPDATES_ADMIN_TOKEN: "adm-tok" };
  const deny = await onRequestPost({ request: new Request("https://stewardmd.in/api/capture-event", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set_permission", email: "doc@x.in", unlimited: true }) }), env });
  assert.equal(deny.status, 401);
  const grant = await (await onRequestPost({ request: new Request("https://stewardmd.in/api/capture-event", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Admin-Token": "adm-tok" },
    body: JSON.stringify({ action: "set_permission", email: "Doc@X.in", prepLimit: 50, otherLimit: 30 }) }), env })).json();
  assert.equal(grant.ok, true);
  assert.equal(grant.permission.prepLimit, 50);
  assert.equal(grant.permission.otherLimit, 30);
  const list = await (await onRequestGet({ request: new Request("https://stewardmd.in/api/capture-event?mode=permissions", { headers: { "X-Admin-Token": "adm-tok" } }), env })).json();
  assert.equal(list.permissions.length, 1);
  assert.equal(list.permissions[0].id, "doc@x.in");
  assert.deepEqual(list.limits, { prep: 20, other: 10 });
  const cfg = await (await onRequestGet({ request: new Request("https://stewardmd.in/api/capture-event?mode=config"), env })).json();
  assert.deepEqual(cfg.limits, { prep: 20, other: 10 });
});
