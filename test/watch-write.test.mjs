import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const auth = { uid: "fb:doc-1" };
const membership = { allow: new Set(["g1:fb:doc-1", "g1:fb:doc-2"]), calls: [] };
const envBase = { FIREBASE_PROJECT_ID: "test-proj" };

// Use module hooks so sibling imports resolve even in a minimal checkout.
globalThis.__smdWatchTestHooks = {
  identify: async () => auth.uid,
  ownerOK: async () => false,
  requirePro: async () => ({ ok: true }),
  needsProBody: () => ({ error: "pro-required" }),
  watchConfigured: () => false,
  serviceAccountToken: async () => "sa-token",
  isGroupMember: async (_env, gid, uid) => {
    membership.calls.push(`${gid}:${uid}`);
    return membership.allow.has(`${gid}:${uid}`);
  },
  notifyNewInstruction: async () => {},
  sendNativeToAll: async () => ({ sent: 0, total: 0 }),
  noop: async () => null,
  noopArr: async () => [],
};

const stubs = new Map([
  ["../../_fbauth.js", `export const identify = (...a) => globalThis.__smdWatchTestHooks.identify(...a);`],
  ["../../_adminauth.js", `export const ownerOK = (...a) => globalThis.__smdWatchTestHooks.ownerOK(...a);`],
  ["../../_entitlement.js", `export const requirePro = (...a) => globalThis.__smdWatchTestHooks.requirePro(...a); export const needsProBody = (...a) => globalThis.__smdWatchTestHooks.needsProBody(...a);`],
  ["../../_watch.js", `
    export const watchConfigured = (...a) => globalThis.__smdWatchTestHooks.watchConfigured(...a);
    export const saveCred = (...a) => globalThis.__smdWatchTestHooks.noop(...a);
    export const getCred = (...a) => globalThis.__smdWatchTestHooks.noop(...a);
    export const getList = (...a) => globalThis.__smdWatchTestHooks.noopArr(...a);
    export const addWatch = (...a) => globalThis.__smdWatchTestHooks.noopArr(...a);
    export const removeWatch = (...a) => globalThis.__smdWatchTestHooks.noopArr(...a);
    export const forget = (...a) => globalThis.__smdWatchTestHooks.noop(...a);
    export const getSeen = (...a) => globalThis.__smdWatchTestHooks.noop(...a);
    export const setSeen = (...a) => globalThis.__smdWatchTestHooks.noop(...a);
    export const listWatchUids = (...a) => globalThis.__smdWatchTestHooks.noopArr(...a);
  `],
  ["../../_nativepush.js", `export const sendNativeToAll = (...a) => globalThis.__smdWatchTestHooks.sendNativeToAll(...a);`],
  ["./_fbadmin.js", `export const serviceAccountToken = (...a) => globalThis.__smdWatchTestHooks.serviceAccountToken(...a);`],
  ["./_taskpush.js", `export const isGroupMember = (...a) => globalThis.__smdWatchTestHooks.isGroupMember(...a); export const notifyNewInstruction = (...a) => globalThis.__smdWatchTestHooks.notifyNewInstruction(...a);`],
  ["../../_taskpush.js", `export const isGroupMember = (...a) => globalThis.__smdWatchTestHooks.isGroupMember(...a); export const notifyNewInstruction = (...a) => globalThis.__smdWatchTestHooks.notifyNewInstruction(...a);`],
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (stubs.has(specifier)) {
      return { url: `stub:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) {
      return { format: "module", source: stubs.get(url.slice(5)), shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { onRequest } = await import("../functions/api/watch/[[path]].js");
const { watchSetTaskStatus, watchAppendTimeline } = await import("../functions/_icuwrite.js");

function makeKv(delayMs = 0) {
  const data = new Map();
  const meta = new Map();
  const puts = [];
  return {
    data,
    meta,
    puts,
    async get(key, type) {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      if (!data.has(key)) return null;
      const val = data.get(key);
      return type === "json" ? JSON.parse(val) : val;
    },
    async put(key, val, opts) {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      data.set(key, String(val));
      meta.set(key, opts || {});
      puts.push({ key, val: String(val), opts });
    },
  };
}

function makeFirestore() {
  const docs = new Map();
  const commits = [];
  const creates = [];
  let nextId = 1;
  let forceCommitStatus = 0;
  let forceCreateStatus = 0;
  let commitGate = null;

  const root = "projects/test-proj/databases/(default)/documents";
  const rel = (full) => (full.startsWith(root) ? full.slice(root.length) : full);
  const res = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

  function setDoc(path, fields) {
    docs.set(path, structuredClone(fields));
  }
  function listDocs(prefix) {
    const out = [];
    for (const [k, v] of docs.entries()) {
      if (k.startsWith(prefix)) out.push([k, v]);
    }
    return out;
  }

  async function fetchMock(url, init = {}) {
    const u = String(url);
    const method = init.method || "GET";
    const base = `https://firestore.googleapis.com/v1/${root}`;
    assert.ok(u.startsWith(base), `unexpected fetch url: ${u}`);
    const tail = u.slice(base.length);

    if (method === "POST" && tail === ":commit") {
      if (commitGate) await commitGate();
      const body = JSON.parse(init.body || "{}");
      const writes = body.writes || [];
      commits.push(writes);
      if (forceCommitStatus) {
        return res({ error: { status: "INTERNAL", message: "forced failure" } }, forceCommitStatus);
      }
      // Validate all preconditions before applying any write.
      for (const w of writes) {
        const path = rel(w.update.name);
        const exists = docs.has(path);
        if (w.currentDocument && w.currentDocument.exists === false && exists) {
          return res({ error: { status: "ALREADY_EXISTS", message: "Document already exists" } }, 409);
        }
        if (w.currentDocument && w.currentDocument.exists === true && !exists) {
          return res({ error: { status: "NOT_FOUND", message: "No document to update" } }, 404);
        }
      }
      for (const w of writes) {
        const path = rel(w.update.name);
        const current = docs.has(path) ? structuredClone(docs.get(path)) : {};
        if (w.updateMask && Array.isArray(w.updateMask.fieldPaths)) {
          for (const fp of w.updateMask.fieldPaths) {
            current[fp] = structuredClone(w.update.fields[fp]);
          }
          docs.set(path, current);
        } else {
          docs.set(path, structuredClone(w.update.fields));
        }
      }
      return res({ writeResults: writes.map(() => ({})) }, 200);
    }

    if (method === "POST") {
      const body = JSON.parse(init.body || "{}");
      creates.push({ path: tail, fields: body.fields });
      if (forceCreateStatus) {
        return res({ error: { status: "INTERNAL", message: "forced failure" } }, forceCreateStatus);
      }
      const path = `${tail}/auto_${nextId++}`;
      docs.set(path, structuredClone(body.fields));
      return res({ name: root + path, fields: body.fields }, 200);
    }

    if (method === "GET") {
      if (!docs.has(tail)) return res({ error: { status: "NOT_FOUND" } }, 404);
      return res({ name: root + tail, fields: docs.get(tail) }, 200);
    }

    throw new Error(`unsupported ${method} ${tail}`);
  }

  return {
    docs,
    commits,
    creates,
    setDoc,
    listDocs,
    fetchMock,
    setForceCommitStatus: (s) => { forceCommitStatus = s; },
    setForceCreateStatus: (s) => { forceCreateStatus = s; },
    setCommitGate: (fn) => { commitGate = fn; },
  };
}

function callRoute(seg, body, env) {
  const req = new Request(`https://stewardmd.test/api/watch/${seg}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return onRequest({ request: req, env, params: { path: seg.split("/") } });
}

test("ack: auth, validation, and missing store checks", async () => {
  const kv = makeKv();
  auth.uid = null;
  let r = await callRoute("ack", { id: "a1" }, { ...envBase, CASES_KV: kv });
  assert.equal(r.status, 401);

  auth.uid = "fb:doc-1";
  r = await callRoute("ack", { id: "a1" }, { ...envBase });
  assert.equal(r.status, 501);

  for (const bad of [{}, { id: "" }, { id: "   " }, { id: { nested: 1 } }]) {
    r = await callRoute("ack", bad, { ...envBase, CASES_KV: kv });
    assert.equal(r.status, 400);
  }
});

test("ack: concurrent distinct acks never overwrite each other", async () => {
  auth.uid = "fb:doc-1";
  const kv = makeKv(5);
  const env = { ...envBase, CASES_KV: kv };
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) => callRoute("ack", { id: `ack-${i}`, labId: `lab-${i}` }, env))
  );
  assert.equal(results.length, 10);
  for (const res of results) {
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.idempotent, undefined);
  }
  assert.equal(kv.data.size, 10);
});

test("ack: minimizes PHI, is idempotent, isolates users, and respects legacy log read-only", async () => {
  const kv = makeKv();
  const env = { ...envBase, CASES_KV: kv };

  // Seed a pre-migration legacy entry.
  const legacyKey = "watchack:fb:doc-1";
  const legacyVal = JSON.stringify([{ id: "legacy-1", at: 1000 }]);
  kv.data.set(legacyKey, legacyVal);

  auth.uid = "fb:doc-1";
  let r = await callRoute("ack", { id: "legacy-1", patientLabel: "Old Name" }, env);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, idempotent: true });
  assert.equal(kv.data.get(legacyKey), legacyVal);
  assert.equal(kv.puts.length, 0);

  r = await callRoute("ack", {
    id: "ack-phi-1",
    labId: "LAB-9988",
    patientLabel: "Jane Doe MRN-12345",
    uid: "fb:spoof",
    ackedAt: 1700000000,
  }, env);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });

  const newKeys = Array.from(kv.data.keys()).filter((k) => k !== legacyKey);
  assert.equal(newKeys.length, 1);
  const storedKey = newKeys[0];
  const storedVal = kv.data.get(storedKey);
  for (const forbidden of ["Jane Doe", "MRN-12345", "patientLabel", "\"patient\"", "LAB-9988", "ack-phi-1", "fb:doc-1", "fb:spoof"]) {
    assert.ok(!storedKey.includes(forbidden), `key leaked ${forbidden}`);
    assert.ok(!storedVal.includes(forbidden), `value leaked ${forbidden}`);
  }
  assert.ok(kv.meta.get(storedKey).expirationTtl > 0);
  const parsed = JSON.parse(storedVal);
  assert.equal(parsed.v, 2);
  assert.equal(parsed.ackedAt, 1700000000);
  assert.match(parsed.idHash, /^[0-9a-f]{64}$/);
  assert.match(parsed.labIdHash, /^[0-9a-f]{64}$/);

  // Same user retry is idempotent.
  r = await callRoute("ack", { id: "ack-phi-1" }, env);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, idempotent: true });

  // Different verified user with same ack id gets its own key.
  auth.uid = "fb:doc-2";
  r = await callRoute("ack", { id: "ack-phi-1", uid: "fb:doc-1" }, env);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.equal(Array.from(kv.data.keys()).filter((k) => k !== legacyKey).length, 2);
});

test("task: permissions, path traversal, and input validation", async () => {
  const fs = makeFirestore();
  const origFetch = globalThis.fetch;
  globalThis.fetch = fs.fetchMock;
  try {
    membership.calls.length = 0;

    auth.uid = null;
    let r = await callRoute("task", { gid: "g1", pid: "p1", taskId: "t1", status: "done" }, envBase);
    assert.equal(r.status, 401);

    auth.uid = "fb:outsider";
    r = await callRoute("task", { gid: "g1", pid: "p1", taskId: "t1", status: "done" }, envBase);
    assert.equal(r.status, 403);
    assert.equal(fs.commits.length, 0);

    auth.uid = "fb:doc-1";
    membership.calls.length = 0;
    for (const bad of [
      { gid: "g1/patients/other", pid: "p1", taskId: "t1", status: "done" },
      { gid: "g1", pid: "../p2", taskId: "t1", status: "done" },
      { gid: "g1", pid: "p1", taskId: "t1?x=1", status: "done" },
      { gid: "g1", pid: "p1", taskId: "t1", status: "archived" },
      { gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: "   " },
      { gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: 123 },
    ]) {
      r = await callRoute("task", bad, envBase);
      assert.equal(r.status, 400);
    }
    assert.equal(membership.calls.length, 0);
    assert.equal(fs.commits.length, 0);

    r = await callRoute("task", { gid: "g1", pid: "p1", taskId: "missing", status: "done" }, envBase);
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { error: "not-found" });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("task: atomic completion + timeline, rollback on failure, and compat without operationId", async () => {
  const fs = makeFirestore();
  fs.setDoc("/icuGroups/g1/members/doc-1", { name: { stringValue: "Dr. Rao" } });
  fs.setDoc("/icuGroups/g1/patients/p1/tasks/t1", {
    text: { stringValue: "Repeat ABG" },
    status: { stringValue: "pending" },
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = fs.fetchMock;
  try {
    // Forced commit failure must leave task pending and create no timeline entry.
    fs.setForceCommitStatus(500);
    const failRes = await watchSetTaskStatus(envBase, "fb:doc-1", "g1", "p1", "t1", "done");
    assert.deepEqual(failRes, { error: "write-failed" });
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").status.stringValue, "pending");
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/timeline/").length, 0);

    fs.setForceCommitStatus(0);
    const okRes = await watchSetTaskStatus(envBase, "fb:doc-1", "g1", "p1", "t1", "done");
    assert.deepEqual(okRes, { ok: true });
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").status.stringValue, "done");
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").completedBy.stringValue, "doc-1");
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").completedByName.stringValue, "Dr. Rao");
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").text.stringValue, "Repeat ABG");

    const tls = fs.listDocs("/icuGroups/g1/patients/p1/timeline/");
    assert.equal(tls.length, 1);
    assert.equal(tls[0][1].title.stringValue, "Task completed — Repeat ABG");
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/watchOps/").length, 0);
    // Both task update and timeline create rode in a single atomic commit.
    assert.equal(fs.commits[fs.commits.length - 1].length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("task: idempotent retries, concurrent duplicates, cross-user isolation, conflict, and deleted retry", async () => {
  const fs = makeFirestore();
  fs.setDoc("/icuGroups/g1/members/doc-1", { name: { stringValue: "Dr. One" } });
  fs.setDoc("/icuGroups/g1/members/doc-2", { name: { stringValue: "Dr. Two" } });
  fs.setDoc("/icuGroups/g1/patients/p1/tasks/t1", {
    text: { stringValue: "Draw lactate" },
    status: { stringValue: "pending" },
  });
  fs.setDoc("/icuGroups/g1/patients/p1/tasks/t2", {
    text: { stringValue: "Check urine output" },
    status: { stringValue: "pending" },
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = fs.fetchMock;
  try {
    auth.uid = "fb:doc-1";
    let r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: "op-task-1",
    }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/timeline/").length, 1);

    // Another clinician reopens t1; retrying doc-1's op-task-1 must NOT overwrite or duplicate.
    fs.setDoc("/icuGroups/g1/patients/p1/tasks/t1", {
      text: { stringValue: "Draw lactate" },
      status: { stringValue: "progress" },
    });
    r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: "op-task-1",
    }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, idempotent: true });
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t1").status.stringValue, "progress");
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/timeline/").length, 1);

    // Reusing the same operationId for a different task or status must conflict (409).
    r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t2", status: "done", operationId: "op-task-1",
    }, envBase);
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: "operation-conflict" });

    r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t1", status: "progress", operationId: "op-task-1",
    }, envBase);
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: "operation-conflict" });

    // Retry after task deletion still returns idempotent success.
    fs.docs.delete("/icuGroups/g1/patients/p1/tasks/t1");
    r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t1", status: "done", operationId: "op-task-1",
    }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, idempotent: true });

    // Different verified user with same operationId does not collide.
    auth.uid = "fb:doc-2";
    r = await callRoute("task", {
      gid: "g1", pid: "p1", taskId: "t2", status: "done", operationId: "op-task-1", uid: "fb:doc-1",
    }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    assert.equal(fs.docs.get("/icuGroups/g1/patients/p1/tasks/t2").completedBy.stringValue, "doc-2");
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/timeline/").length, 2);

    // Concurrent duplicate retries for non-done status execute exactly once.
    fs.setDoc("/icuGroups/g1/patients/p1/tasks/t2", {
      text: { stringValue: "Check urine output" },
      status: { stringValue: "pending" },
    });
    const pair = await Promise.all([
      watchSetTaskStatus(envBase, "fb:doc-2", "g1", "p1", "t2", "progress", { operationId: "op-prog" }),
      watchSetTaskStatus(envBase, "fb:doc-2", "g1", "p1", "t2", "progress", { operationId: "op-prog" }),
    ]);
    assert.equal(pair.filter((x) => x.ok && !x.idempotent).length, 1);
    assert.equal(pair.filter((x) => x.ok && x.idempotent).length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("timeline: permissions, compat without operationId, idempotency, cross-user isolation, and conflict", async () => {
  const fs = makeFirestore();
  fs.setDoc("/icuGroups/g1/members/doc-1", { name: { stringValue: "Dr. One" } });
  fs.setDoc("/icuGroups/g1/members/doc-2", { name: { stringValue: "Dr. Two" } });

  const origFetch = globalThis.fetch;
  globalThis.fetch = fs.fetchMock;
  try {
    auth.uid = null;
    assert.equal((await callRoute("timeline", { gid: "g1", pid: "p1", title: "Ack" }, envBase)).status, 401);

    auth.uid = "fb:outsider";
    assert.equal((await callRoute("timeline", { gid: "g1", pid: "p1", title: "Ack" }, envBase)).status, 403);

    auth.uid = "fb:doc-1";
    assert.equal((await callRoute("timeline", { gid: "g1/x", pid: "p1", title: "Ack" }, envBase)).status, 400);
    assert.equal((await callRoute("timeline", { gid: "g1", pid: "p1", title: "Ack", operationId: "  " }, envBase)).status, 400);

    // Without operationId, Firestore failure must propagate instead of returning ok.
    fs.setForceCreateStatus(500);
    let r = await callRoute("timeline", { gid: "g1", pid: "p1", type: "ack", title: "Critical ack" }, envBase);
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: "write-failed" });

    fs.setForceCreateStatus(0);
    r = await callRoute("timeline", { gid: "g1", pid: "p1", type: "ack", title: "Critical ack" }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    assert.equal(fs.creates.length, 2);

    // With operationId, concurrent retries create exactly one doc.
    const pair = await Promise.all([
      watchAppendTimeline(envBase, "fb:doc-1", "g1", "p1", {
        type: "ack", title: "K+ 6.4 ack", detail: "seen", operationId: "op-tl-1",
      }),
      watchAppendTimeline(envBase, "fb:doc-1", "g1", "p1", {
        type: "ack", title: "K+ 6.4 ack", detail: "seen", operationId: "op-tl-1",
      }),
    ]);
    assert.equal(pair.filter((x) => x.ok && !x.idempotent).length, 1);
    assert.equal(pair.filter((x) => x.ok && x.idempotent).length, 1);
    assert.equal(fs.listDocs("/icuGroups/g1/patients/p1/timeline/watch_").length, 1);

    // Reusing operationId with a different payload conflicts (409).
    r = await callRoute("timeline", {
      gid: "g1", pid: "p1", type: "ack", title: "Different title", detail: "seen", operationId: "op-tl-1",
    }, envBase);
    assert.equal(r.status, 409);
    assert.deepEqual(await r.json(), { error: "operation-conflict" });

    // Different verified user using same operationId creates a distinct doc; spoofed `by` ignored.
    auth.uid = "fb:doc-2";
    r = await callRoute("timeline", {
      gid: "g1", pid: "p1", type: "ack", title: "K+ 6.4 ack", detail: "seen", operationId: "op-tl-1", by: "doc-1",
    }, envBase);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
    const watchDocs = fs.listDocs("/icuGroups/g1/patients/p1/timeline/watch_");
    assert.equal(watchDocs.length, 2);
    assert.deepEqual(
      watchDocs.map(([, f]) => f.by.stringValue).sort(),
      ["doc-1", "doc-2"]
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("instructions require an instructor and commit once with the audit event", async () => {
  const fs = makeFirestore();
  const orig = globalThis.fetch;
  globalThis.fetch = fs.fetchMock;
  auth.uid = "fb:doc-1";
  const member = "/icuGroups/g1/members/doc-1";
  const patient = "/icuGroups/g1/patients/p1";
  fs.setDoc(patient, {});
  const body = { gid:"g1", pid:"p1", text:"Review note", operationId:"order-1" };
  const send = (b=body) => callRoute("instruction", b, envBase);
  try {
    fs.setDoc(member, { role:{stringValue:"intern"} });
    assert.equal((await send()).status,403);
    fs.setDoc(member, { role:{stringValue:"head"} });
    assert.equal((await send({...body,text:"x".repeat(401)})).status,400);
    fs.setForceCommitStatus(500);
    assert.equal((await send()).status,502);
    assert.equal(fs.listDocs(patient+"/tasks/").length,0);
    fs.setForceCommitStatus(0);
    assert.equal((await send()).status,200);
    assert.equal((await (await send()).json()).idempotent,true);
    assert.equal((await send({...body,text:"different"})).status,409);
    assert.equal(fs.listDocs(patient+"/tasks/").length,1);
    assert.equal(fs.listDocs(patient+"/timeline/").length,1);
  } finally { globalThis.fetch=orig; }
});
