// functions/_onboard_jobs.js: the daily state count and the 14-day A/B cohort behind onboarding v2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { councilState, stateCounts, cohort, runStateCount, runCohort, COHORT_DAYS } from "../functions/_onboard_jobs.js";

const DAY = 864e5;
function kv(init) {
  const m = new Map(Object.entries(init || {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    m,
    async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
    async list({ prefix, cursor }) {
      const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? +cursor : 0, page = all.slice(start, start + 2);   // tiny pages: exercises the cursor
      const done = start + 2 >= all.length;
      return { keys: page.map((name) => ({ name })), list_complete: done, cursor: done ? undefined : String(start + 2) };
    },
  };
}

test("council names map to their state, including the historic names, and the longer name wins", () => {
  assert.equal(councilState("Travancore Cochin Medical Council"), "Kerala");
  assert.equal(councilState("Maharashtra Medical Council"), "Maharashtra");
  assert.equal(councilState("Bombay Medical Council"), "Maharashtra");
  assert.equal(councilState("Orissa Council of Medical Registration"), "Odisha");
  assert.equal(councilState("Arunachal Pradesh Medical Council"), "Arunachal Pradesh");
  assert.equal(councilState("Andhra Pradesh Medical Council"), "Andhra Pradesh");
  assert.equal(councilState("Uttarakhand Medical Council"), "Uttarakhand");
  assert.equal(councilState("Uttar Pradesh Medical Council"), "Uttar Pradesh");
  assert.equal(councilState("Jammu & Kashmir Medical Council"), "Jammu and Kashmir");
  assert.equal(councilState("Delhi Medical Council"), "Delhi");
  assert.equal(councilState("Tamil Nadu Medical Council"), "Tamil Nadu");
  assert.equal(councilState("Medical Council of India"), null, "a national council has no state");
  assert.equal(councilState("National Medical Commission"), null);
  assert.equal(councilState(""), null);
});

test("only verified accounts count; trainee_verified counts as a student; pending and no-state are skipped", () => {
  const r = stateCounts([
    { status: "verified", council: "Kerala Medical Council" },
    { status: "verified", council: "Travancore Cochin Medical Council" },
    { status: "trainee_verified", council: "Kerala Medical Council" },
    { status: "pending", council: "Kerala Medical Council" },
    { status: "rejected", council: "Kerala Medical Council" },
    { status: "verified", council: "Medical Council of India" },
    null,
  ]);
  assert.deepEqual(r.states, { Kerala: { doctor: 2, student: 1 } });
  assert.equal(r.counted, 3); assert.equal(r.skipped, 1);
});

test("cohort: only accounts past 14 days are matured; a purchase counts only inside the window", () => {
  const now = Date.UTC(2026, 11, 4);
  const old = now - 20 * DAY, young = now - 3 * DAY;
  const enr = [
    { uid: "a1", arm: "a", enrolledAt: old, doneAt: old + 1 },
    { uid: "a2", arm: "a", enrolledAt: old },
    { uid: "b1", arm: "b", enrolledAt: old, doneAt: old + 1 },
    { uid: "b2", arm: "b", enrolledAt: old },
    { uid: "b3", arm: "b", enrolledAt: young },
    { uid: "x", arm: "z", enrolledAt: old },
  ];
  const paid = { a1: old + 2 * DAY, a2: old + 15 * DAY /* outside */, b1: old + 13 * DAY, b3: young + DAY /* too young to count */ };
  const c = cohort(enr, paid, now);
  assert.equal(c.windowDays, COHORT_DAYS);
  assert.deepEqual(c.arms.a, { enrolled: 2, matured: 2, done: 1, paid: 1, rate: 0.5 });
  assert.deepEqual(c.arms.b, { enrolled: 3, matured: 2, done: 1, paid: 1, rate: 0.5 });
  assert.equal(c.arms.z, undefined);
});

test("runStateCount pages through every icu:doctor record and writes ob2:statecount", async () => {
  const docs = kv({
    "icu:doctor:u1": { status: "verified", council: "Kerala Medical Council", regNo: "1" },
    "icu:doctor:u2": { status: "verified", council: "Karnataka Medical Council", regNo: "2" },
    "icu:doctor:u3": { status: "trainee_verified", council: "Karnataka Medical Council" },
    "icu:doctor:u4": { status: "pending", council: "Kerala Medical Council" },
    "icu:other:u5": { status: "verified", council: "Kerala Medical Council" },
  });
  const usage = kv();
  const r = await runStateCount({}, { docs, usage, now: Date.UTC(2026, 11, 4) });
  assert.equal(r.ok, true); assert.equal(r.counted, 3);
  const doc = JSON.parse(usage.m.get("ob2:statecount"));
  assert.equal(doc.asOf, "2026-12-04"); assert.equal(doc.basis, "verified-council");
  assert.deepEqual(doc.states, { Kerala: { doctor: 1, student: 0 }, Karnataka: { doctor: 1, student: 1 } });
  assert.ok(!JSON.stringify(doc).includes("regNo"), "no registration numbers leave the record");
});

test("runCohort skips the rollup keys, reads purchases only for matured accounts, writes ob2:cohort", async () => {
  const now = Date.UTC(2026, 11, 4), old = now - 20 * DAY;
  const usage = kv({
    "ob2:u1": { arm: "a", enrolledAt: old }, "ob2:u2": { arm: "b", enrolledAt: old }, "ob2:u3": { arm: "b", enrolledAt: now - DAY },
    "ob2:testimonials": [{ q: "x" }], "ob2:statecount": { states: {} }, "ob2:cohort": { arms: {} },
  });
  const read = [];
  const getEntitlement = async (env, uid) => { read.push(uid); return uid === "u2" ? { tier: "pro", firstPurchaseAt: old + DAY } : { tier: "free" }; };
  const r = await runCohort({}, { usage, getEntitlement, now });
  assert.equal(r.ok, true);
  assert.deepEqual(read.sort(), ["u1", "u2"], "the young account needs no purchase read");
  const doc = JSON.parse(usage.m.get("ob2:cohort"));
  assert.equal(doc.arms.a.matured, 1); assert.equal(doc.arms.a.paid, 0); assert.equal(doc.arms.a.rate, 0);
  assert.equal(doc.arms.b.enrolled, 2); assert.equal(doc.arms.b.paid, 1); assert.equal(doc.arms.b.rate, 1);
});

test("both jobs refuse cleanly with no KV", async () => {
  assert.equal((await runStateCount({}, {})).ok, false);
  assert.equal((await runCohort({}, {})).ok, false);
});

test("a purchase stamps firstPurchaseAt once and lastPurchaseAt every time", async () => {
  const { recordTierPurchase } = await import("../functions/_entitlements.js");
  const NOW = Date.UTC(2026, 11, 4);
  let w = null;
  const deps = (rec) => ({ getEntitlement: async () => rec, writeEntitlement: async (e, u, p) => { w = p; } });
  await recordTierPurchase({}, "u1", "coresident:monthly", { months: 1, now: NOW }, deps({ role: "resident" }));
  assert.equal(w.firstPurchaseAt, NOW); assert.equal(w.lastPurchaseAt, NOW);
  await recordTierPurchase({}, "u1", "coresident:monthly", { months: 1, now: NOW + DAY }, deps({ role: "resident", firstPurchaseAt: NOW }));
  assert.equal(w.firstPurchaseAt, undefined, "the first purchase time is never moved");
  assert.equal(w.lastPurchaseAt, NOW + DAY);
});

test("jobs-run and cohort are admin-only; a run writes both rollups", async () => {
  const { onRequest } = await import("../functions/api/onboarding/[[path]].js");
  const MAIK_KV = kv({ "ob2:u1": { arm: "a", enrolledAt: 1 } }), CASES_KV = kv({ "icu:doctor:d1": { status: "verified", council: "Goa Medical Council" } });
  const env = { UPDATES_ADMIN_TOKEN: "s3cret-token", MAIK_KV, CASES_KV };
  const call = (path, method, tok) => onRequest({ env, params: { path: [path] },
    request: new Request("https://x/api/onboarding/" + path, { method, headers: tok ? { "X-Admin-Token": tok } : {} }) });
  assert.equal((await call("jobs-run", "POST")).status, 401);
  assert.equal((await call("jobs-run", "POST", "wrong-token!")).status, 401);
  assert.equal((await call("cohort", "GET", "s3cret-tokex")).status, 401);
  assert.equal((await onRequest({ env: { MAIK_KV }, params: { path: ["jobs-run"] }, request: new Request("https://x", { method: "POST", headers: { "X-Admin-Token": "" } }) })).status, 401, "no token configured: closed");
  const r = await call("jobs-run", "POST", "s3cret-token");
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.stateCount.counted, 1);
  const c = await (await call("cohort", "GET", "s3cret-token")).json();
  assert.equal(c.cohort.arms.a.matured, 1);
});
