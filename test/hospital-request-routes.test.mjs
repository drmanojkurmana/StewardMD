/* test/hospital-request-routes.test.mjs — route split (secvlink Finding 2).
 *
 * Bare POST /api/hospital-request belongs to the Ward Sync EMR-request EMAIL handler
 * (functions/api/hospital-request.js, used by ghis-ward.js). The home.js
 * add-my-hospital feature (submit + owner review list + approve/decline) used to live
 * at functions/api/hospital-request/[[path]].js, so its bare POST hit the email
 * handler and its owner GET list got a 405. It now lives at its own route,
 * /api/hospital-add-requests, and home.js points there. This suite drives both real
 * handlers with in-memory Firestore / captured email fetch, and pins the client
 * wiring (home.js on the new route, ghis-ward.js unchanged on the bare path).
 *
 * node --test --experimental-test-module-mocks test/hospital-request-routes.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// In-memory Firestore (same shape as test/accounts-routes.test.mjs).
const docs = new Map();
mock.module("../functions/_fbfirestore.js", {
  namedExports: {
    fsGet: async (_e, path) => { const d = docs.get(path); return d ? { id: path.split("/").pop(), name: path, fields: { ...d.fields } } : null; },
    fsQuery: async (_e, coll, opts) => [...docs].filter(([p, d]) => p.startsWith(coll + "/") && (!opts?.where || String(d.fields[opts.where.field]) === String(opts.where.value))).map(([p, d]) => ({ id: p.slice(coll.length + 1), fields: { ...d.fields } })),
    fsCommit: async (_e, writes) => {
      for (const w of writes || []) { const prev = docs.get(w.update.name); docs.set(w.update.name, { fields: { ...(prev ? prev.fields : {}), ...w.update.fields } }); }
      return { ok: true };
    },
    wCreate: (_e, path, fields) => ({ update: { name: path, fields }, mustNotExist: true }),
    wUpdate: (_e, path, fields) => ({ update: { name: path, fields } }),
  },
});
let owner = false;
mock.module("../functions/_adminauth.js", { namedExports: { ownerOK: async () => owner } });
mock.module("../functions/_fbauth.js", { namedExports: { identify: async () => "uid-requester" } });
const sent = [];
mock.module("../functions/_fetch.js", {
  namedExports: {
    fetchWithTimeout: async (url, opts) => { sent.push({ url, opts }); return { ok: true, status: 200 }; },
  },
});

const addRequests = await import("../functions/api/hospital-add-requests/[[path]].js");
const emrEmail = await import("../functions/api/hospital-request.js");

const ENV = { RESEND_API_KEY: "re_key" }; // no KV binding: both rate limiters fail open
const callAdd = async (method, seg, body) => {
  const r = await addRequests.onRequest({
    request: new Request("https://x.test/api/hospital-add-requests" + (seg ? "/" + seg : ""), {
      method, headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    env: ENV, params: { path: seg ? [seg] : [] },
  });
  return { http: r.status, ...(await r.json()) };
};

test("add-my-hospital POST submits a pending request", async () => {
  docs.clear();
  const r = await callAdd("POST", "", { name: "KIMS Hubli", state: "Karnataka" });
  assert.equal(r.http, 200);
  assert.equal(r.ok, true);
  assert.ok(r.id);
  const doc = docs.get("hospitalRequests/" + r.id);
  assert.equal(doc.fields.name, "KIMS Hubli");
  assert.equal(doc.fields.status, "pending");
  assert.equal(doc.fields.requestedBy, "uid-requester");
});

test("add-my-hospital POST with a too-short name is refused", async () => {
  const r = await callAdd("POST", "", { name: "Ki" });
  assert.equal(r.http, 400);
  assert.equal(r.error, "bad-name");
});

test("owner GET list reaches the add-requests handler; non-owner is forbidden", async () => {
  docs.clear();
  docs.set("hospitalRequests/r1", { fields: { name: "Apollo <x>", state: "TS", status: "pending", requestedBy: "u9", ts: "2026-12-12T00:00:00Z" } });
  owner = false;
  let r = await callAdd("GET", "");
  assert.equal(r.http, 403);
  assert.equal(r.error, "forbidden");
  owner = true;
  r = await callAdd("GET", "");
  assert.equal(r.http, 200);
  assert.equal(r.requests.length, 1);
  assert.equal(r.requests[0].id, "r1");
  assert.equal(r.requests[0].name, "Apollo <x>");
});

test("owner approve copies the request into the approved directory; decline does not", async () => {
  docs.clear();
  docs.set("hospitalRequests/r1", { fields: { name: "KIMS Hubli", state: "KA", status: "pending", requestedBy: "u9", ts: "2026-12-12T00:00:00Z" } });
  docs.set("hospitalRequests/r2", { fields: { name: "Metro", state: "DL", status: "pending", requestedBy: "u9", ts: "2026-12-12T00:00:00Z" } });
  owner = true;
  let r = await callAdd("POST", "approve", { id: "r1" });
  assert.equal(r.http, 200);
  assert.equal(docs.get("hospitalRequests/r1").fields.status, "approved");
  assert.equal(docs.get("hospitalsApproved/r1").fields.name, "KIMS Hubli");
  r = await callAdd("POST", "decline", { id: "r2" });
  assert.equal(r.http, 200);
  assert.equal(docs.get("hospitalRequests/r2").fields.status, "declined");
  assert.equal(docs.has("hospitalsApproved/r2"), false);
});

test("EMR request email path unchanged: bare /api/hospital-request POST emails the owner", async () => {
  sent.length = 0;
  const r = await emrEmail.onRequestPost({
    request: new Request("https://x.test/api/hospital-request", {
      method: "POST", headers: { "Content-Type": "application/json", "Origin": "https://stewardmd.in" },
      body: JSON.stringify({ hospital: "City <Care>", emr: "Epic", name: "Dr A", email: "a@b.in", msg: "please\nadd" }),
    }),
    env: ENV,
  });
  assert.equal(r.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.resend.com/emails");
  const payload = JSON.parse(sent[0].opts.body);
  assert.equal(payload.subject, "StewardMD Ward Sync request: City <Care>");
  assert.match(payload.html, /City &lt;Care&gt;/, "hospital name is escaped in the email HTML");
  assert.doesNotMatch(payload.html, /<Care>/);
});

test("the bare EMR handler owns no GET (the 405 owner list came from here)", () => {
  assert.equal(typeof emrEmail.onRequestPost, "function");
  assert.equal(emrEmail.onRequestGet, undefined);
  assert.equal(emrEmail.onRequest, undefined);
});

test("client wiring: home.js uses the new route, ghis-ward.js keeps the bare path", () => {
  const home = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  assert.equal((home.match(/"\/api\/hospital-add-requests/g) || []).length, 3,
    "submit + owner list + approve/decline all point at the new route");
  assert.doesNotMatch(home, /"\/api\/hospital-request["/]/, "home.js no longer posts to the EMR email handler");
  const ward = readFileSync(new URL("../ghis-ward.js", import.meta.url), "utf8");
  assert.match(ward, /fetch\('\/api\/hospital-request', \{ method: 'POST'/, "ghis-ward.js EMR request unchanged");
  assert.equal(existsSync(new URL("../functions/api/hospital-request/[[path]].js", import.meta.url)), false,
    "the shadowed handler is gone from the bare route");
  assert.equal(existsSync(new URL("../functions/api/hospital-add-requests/[[path]].js", import.meta.url)), true);
});
