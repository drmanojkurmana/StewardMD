/* test/wardsynq-disabled-member-refused.test.mjs - a person the hospital disabled is refused the chart, whichever
 * membership list still names them.
 *
 * The record asks the hospital's staff registry first and used to ask the Connect membership table when the registry
 * said no. A disabled doctor with an old Connect row, or on the platform allow-list, kept the whole chart.
 *
 * The real resolver, the real pure gate (authorizeOrgAccess) and the real resolveTenant; only the I/O is faked.
 * node --test --experimental-test-module-mocks test/wardsynq-disabled-member-refused.test.mjs
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";

let query = async () => [];
mock.module("../functions/_fbfirestore.js", { namedExports: {
  fsGet: async () => null, fsQuery: (...a) => query(...a), fsCommit: async () => ({}), wCreate: () => ({}), wUpdate: () => ({}), wDelete: () => ({}),
  fsProject: () => "t", fsDocName: (_e, p) => p, encodeValue: (v) => v, encodeFields: (v) => v, decodeValue: (v) => v, decodeFields: (v) => v, fsBatchGet: async () => [],
} });
const { resolveClinicalActorFor } = await import("../functions/_wardsynq/actor.js");
const { authorizeOrgAccess, membership } = await import("../functions/_opd_org.js");
const { orgForTenant } = await import("../functions/_wardsynq/org.js");
const { PermissionError } = await import("../functions/_connect/permission.js");

const ORG = { id: "org1", name: "H", ownerUid: "fb:owner" }, TENANT = { id: "ten1", name: "H", status: "active" };
const connectRows = [{ user_id: "fb:dr", tenant_id: "ten1", role: "clinician" }, { user_id: "fb:visiting", tenant_id: "ten1", role: "clinician" }];
const db = { prepare: (sql) => ({ bind: (v) => ({
  first: async () => (String(v) === "ten1" ? TENANT : null),
  all: async () => ({ results: /connect_membership/.test(sql) ? connectRows.filter((r) => r.user_id === v) : [] }),
}) }) };
const member = (active, over = {}) => membership({ id: "m", orgId: "org1", identity: "fb:dr", role: "doctor", active, ...over });
const deps = (rows) => ({ db, orgForTenant: async () => ORG, authorizeOrg: async (_e, a, orgId, cap) => authorizeOrgAccess(ORG, rows[a.id] || rows[a.email] || null, a.id, orgId, cap) });
const ask = (id, d, need, env, email) => resolveClinicalActorFor(new Request("https://x/"), env || {}, { kind: "firebase", id, email: email || id + "@h.test" }, "ten1", need || "record:read", d);

test("the hospital's own active member is let in by the registry", async () => {
  assert.equal((await ask("fb:dr", deps({ "fb:dr": member(true) }))).source, "opd");
});

test("a disabled member with a live Connect row is refused, to read and to write, by id or by email", async () => {
  for (const need of ["record:read", "record:write"]) {
    await assert.rejects(ask("fb:dr", deps({ "fb:dr": member(false) }), need), (e) => e instanceof PermissionError && /ended/.test(e.message));
  }
  await assert.rejects(ask("fb:dr", deps({ "fb:dr@h.test": member(false) })), PermissionError);
});

test("the platform allow-list does not open a chart the hospital closed to that person either", async () => {
  const env = { SUPER_ADMIN_EMAILS: "boss@h.test", SUPERADMIN_EMAILS: "boss@h.test", OWNER_EMAILS: "boss@h.test" };
  await assert.rejects(ask("fb:dr", deps({ "fb:dr": member(false) }), "record:read", env, "boss@h.test"), PermissionError);
});

test("someone the registry has never heard of may still be a Connect clinician, and a disabled row elsewhere is not theirs", async () => {
  assert.equal((await ask("fb:visiting", deps({}))).source, "connect");
  assert.equal(authorizeOrgAccess(ORG, member(false, { orgId: "org2" }), "fb:dr", "org1").disabled, undefined);
});

test("a registry that exists and did not answer fails the request; it never means 'no registry'", async () => {
  query = async () => { throw Object.assign(new Error("fs_query_failed"), { code: "fs_query", status: 503 }); };
  await assert.rejects(orgForTenant({}, TENANT), /fs_query_failed/);
  query = async () => { throw new Error("no service account"); };
  assert.equal(await orgForTenant({}, TENANT), null, "a deployment with no registry still runs on Connect alone");
  await assert.rejects(orgForTenant({ FIREBASE_SERVICE_ACCOUNT: "{}" }, TENANT), /no service account/);
});

test("a service account kept only for sign-in, with no Firestore database, is still 'no registry'", async () => {
  query = async () => { throw Object.assign(new Error("fs_query_failed"), { code: "fs_query", status: 404 }); };
  assert.equal(await orgForTenant({ FIREBASE_SERVICE_ACCOUNT: "{}" }, TENANT), null);
});
