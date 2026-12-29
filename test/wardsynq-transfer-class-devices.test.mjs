import "./helpers/trust-cf-access-header.mjs"; // test identity = the Cf-Access email header (production verifies the Access JWT)
/* test/wardsynq-transfer-class-devices.test.mjs - what a move does besides moving the patient, through the REAL routes.
 *
 * 1. The stay's class follows the destination ward's TYPE in both directions, so the ICU census and the ICU cards see
 *    a patient moved into intensive care and stop seeing one moved out. An untyped ward keeps the class and says so.
 * 2. A monitor stops charting to a patient who moved, left or died, even when ending its link failed.
 *
 * Same harness as wardsynq-icu.test.mjs.
 * node --test --experimental-test-module-mocks test/wardsynq-transfer-class-devices.test.mjs
 */
import { registerHooks } from "node:module";
registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); if (r.url.endsWith(".json")) r.importAttributes = { type: "json" }; return r; } });

import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createHash } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const docs = new Map();
let clock = 1;
mock.module("../functions/_fbfirestore.js", {
  namedExports: {
    fsGet: async (_e, path) => { const d = docs.get(path); return d ? { id: path, name: path, fields: { ...d.fields }, updateTime: d.updateTime } : null; },
    fsQuery: async (_e, coll, opts) => {
      const where = opts && opts.where, limit = (opts && opts.limit) || 100, out = [];
      for (const [path, d] of docs) {
        if (!path.startsWith(coll + "/")) continue;
        if (where && String(d.fields[where.field]) !== String(where.value)) continue;
        out.push({ id: path.slice(coll.length + 1), name: path, fields: { ...d.fields }, updateTime: d.updateTime });
        if (out.length >= limit) break;
      }
      return out;
    },
    fsCommit: async (_e, writes) => {
      for (const w of writes || []) {
        if (w.delete) { docs.delete(w.delete); continue; }
        const prev = docs.get(w.update.name);
        docs.set(w.update.name, { fields: { ...(prev ? prev.fields : {}), ...w.update.fields }, updateTime: "t" + (++clock) });
      }
      return { ok: true };
    },
    wCreate: (_e, path, fields) => ({ update: { name: path, fields }, currentDocument: { exists: false } }),
    wUpdate: (_e, path, fields) => ({ update: { name: path, fields } }),
    wDelete: (_e, path) => ({ delete: path }),
    fsProject: () => "test", fsDocName: (_e, p) => p,
    encodeValue: (v) => v, encodeFields: (o) => o, decodeValue: (v) => v, decodeFields: (f) => f,
  },
});

const { MemoryRepository } = await import("../functions/_wardsynq/repository.js");
const { identify } = await import("../functions/_usage.js");
const { verifyStaffSession } = await import("../functions/_opd_auth.js");
const { orgForTenant, authorizeOrg } = await import("../functions/_wardsynq/org.js");
let RECORD = new MemoryRepository();
const T = "tenant-wsq", ORG = "org-wsq";
const TENANT_ROW = { id: T, name: "WSQ Ward", status: "active", mode: "live", settings: JSON.stringify({ wardsynq: { orgId: ORG } }) };
const tenantDb = {
  prepare: () => ({ bind: (...a) => ({
    first: async () => (String(a[0]) === T ? { ...TENANT_ROW } : null),
    all: async () => ({ results: [] }), run: async () => ({ success: true, meta: {} }),
  }) }),
  batch: async () => [],
};
mock.module("../functions/_wardsynq/deps.js", {
  namedExports: {
    claimsOf: async () => ({}),
    actorDeps: () => ({
      db: tenantDb, identifyFn: identify, staffSession: verifyStaffSession, orgForTenant, authorizeOrg,
      claimsFn: async (request) => String(request.headers.get("Cf-Access-Authenticated-User-Email") || "").startsWith("doctor") ? { regNo: "TSMC-2019-44821", name: "Dr Test" } : {},
    }),
    recordDeps: () => ({ repository: RECORD, pseudonym: async () => null }),
  },
});
const { onRequest } = await import("../functions/api/queue/[[path]].js");
const { nextStayClass, classOfWard } = await import("../functions/_wardsynq/ward-class.js");

const sanitize = (x) => String(x == null ? "" : x).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80);
const idFor = (email) => "cfa:" + createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 24);
const DOCTOR = "doctor@example.test", NURSE = "nurse@example.test", DESK = "desk@example.test";
const ENV = { QUEUE_ENABLED: "1", QUEUE_TOKEN_SECRET: "test-secret-that-is-long-enough-for-hmac", FOLLOWCARE_PHI_KEY: Buffer.alloc(32, 7).toString("base64url"), CONNECT_DB: tenantDb };
const WARDS = [["w1", "Ward A", "general"], ["w2", "Critical Care", "ICU"], ["w3", "Labour", "maternity"], ["w4", "Ward B", "surgical"], ["w5", "Cardiac ICU", "general"]];

let n = 0;
function seed() {
  docs.clear(); RECORD = new MemoryRepository();
  docs.set(`q_orgs/${ORG}`, { fields: { id: ORG, code: "SMD-WARD01", name: "WSQ", kind: "clinic", mode: "wardsynq", connectTenantId: T, ownerUid: "cfa:nobody", createdAt: 1, wardsynq: {} }, updateTime: "t1" });
  for (const [email, role] of [[DOCTOR, "doctor"], [NURSE, "nurse"], [DESK, "reception"]]) docs.set(`q_members/${sanitize(ORG)}__${sanitize(idFor(email))}`, { fields: { orgId: ORG, identity: idFor(email), role, active: true }, updateTime: "t1" });
  for (const [id] of WARDS) for (const b of ["1", "2", "3", "4", "5"]) docs.set(`q_beds/${id}-${b}`, { fields: { id: `${id}-${b}`, orgId: ORG, wardId: id, name: b, state: "available", active: true }, updateTime: "t1" });
  for (const [id, name, type] of WARDS) docs.set(`q_wards/${id}`, { fields: { id, orgId: ORG, departmentId: null, name, code: "", type, active: true }, updateTime: "t1" });
}
async function as(email, path, method, body) {
  const res = await onRequest({ request: new Request("https://x/api/queue" + path, { method: method || "GET", headers: { "Cf-Access-Authenticated-User-Email": email, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env: ENV });
  let j; try { j = await res.json(); } catch { j = {}; }
  j.__status = res.status;
  return j;
}
const post = (who, path, body) => as(who, path, "POST", { orgId: ORG, ...body });
async function admit(ward, bed, cls) {
  const reg = await post(DOCTOR, "/patient/register", { name: "Move Test " + (++n), mobile: "98765" + String(10000 + n), gender: "female", ageYears: 44 });
  const adm = await post(DOCTOR, "/ward/admit", { mrn: reg.mrn, ward, bed, class: cls, admittedAt: "2026-09-09T09:00:00.000Z" });
  assert.equal(adm.__status, 200, JSON.stringify(adm));
  return { ...adm, mrn: reg.mrn };
}
const move = (who, a, ward, bed) => post(who, "/ward/transfer", { encounterId: a.encounterId, ward, bed, reason: "test" });
async function link(a, deviceId) {
  const r = await post(NURSE, "/ward/device-associate", { association: { device: { deviceId, assetTag: "AT-" + deviceId, kind: "monitor" }, patient: { id: a.patientId }, encounterId: a.encounterId, scannedWristband: a.mrn, scannedAssetTag: "AT-" + deviceId } });
  assert.equal(r.__status, 200, JSON.stringify(r));
  return r;
}
const reading = (deviceId) => post(NURSE, "/ward/device-ingest", { reading: { deviceId, code: "8867-4", value: 88, unit: "/min", signalQualityIndex: 95, measuredAt: new Date().toISOString() } });
const enc = (a) => RECORD.latest(T, "Encounter", a.encounterId);
const obsCount = async (a) => (await RECORD.byPatient(T, "Observation", a.patientId)).filter((o) => o.category === "device").length;
const row = async (ward, a) => (await as(NURSE, `/ward/list?orgId=${ORG}&ward=${encodeURIComponent(ward)}`)).patients.find((p) => p.encounterId === a.encounterId);

/** The store refuses every DeviceAssociation write while `on`, as an outage would. */
async function withLinkWritesFailing(fn) {
  const real = RECORD.append;
  RECORD.append = function (tenant, rows, ctx) {
    if ((rows || []).some((r) => r && r.resourceType === "DeviceAssociation")) return Promise.reject(new Error("storage down"));
    return real.call(this, tenant, rows, ctx);
  };
  try { return await fn(); } finally { RECORD.append = real; }
}

test("ward to ICU makes it an ICU stay the census shows; back to a ward ends it; every version is kept", async () => {
  seed();
  const a = await admit("Ward A", "1");
  assert.equal((await enc(a)).class, "IPD");
  const inn = await move(DOCTOR, a, "Critical Care", "3");
  assert.equal(inn.__status, 200, JSON.stringify(inn));
  assert.equal(inn.stayClass, "ICU"); assert.equal(inn.stayClassBefore, "IPD"); assert.equal(inn.stayClassKept, null);
  assert.equal((await row("Critical Care", a)).class, "ICU", "the ward list, which the ICU cards are drawn from, says ICU");
  const back = await move(DOCTOR, a, "Ward B", "2");
  assert.equal(back.stayClass, "IPD");
  assert.equal((await row("Ward B", a)).class, "IPD");
  const h = await RECORD.history(T, "Encounter", a.encounterId);
  assert.deepEqual(h.map((v) => v.class).sort(), ["ICU", "IPD", "IPD"], "appended, never rewritten");
});

test("a ward whose type is not set keeps the stay type and says so, whatever its name", async () => {
  seed();
  const a = await admit("Ward A", "1");
  const r = await move(DOCTOR, a, "Cardiac ICU", "1");
  assert.equal(r.stayClass, "IPD"); assert.equal(r.stayClassKept, "ward_type_not_set");
  const u = await move(DOCTOR, a, "Annexe", "1");
  assert.equal(u.stayClass, "IPD"); assert.equal(u.stayClassKept, "ward_type_not_set");
});

test("an admission with no unit named takes an ICU ward's type, so ED to ICU is an ICU stay", async () => {
  seed();
  assert.equal((await enc(await admit("Critical Care", "1"))).class, "ICU");
});

test("an accepted transfer request moves the class and the monitors too", async () => {
  seed();
  const a = await admit("Ward A", "1");
  await link(a, "mon-r");
  let q = await post(DOCTOR, "/ward/transfer-request", { encounterId: a.encounterId, toUnit: "icu", toWard: "Critical Care", urgency: "urgent", reason: "worsening" });
  assert.equal(q.__status, 200, JSON.stringify(q));
  const id = q.request ? q.request.id : q.requestId;
  let version = q.version || (q.request && q.request.version);
  for (const [route, extra] of [["transfer-respond", { decision: "accept" }], ["transfer-assign-bed", { bed: "4" }], ["transfer-execute", {}]]) {
    q = await post(DOCTOR, "/ward/" + route, { requestId: id, expectedVersion: version, ...extra });
    assert.equal(q.__status, 200, route + " " + JSON.stringify(q));
    version = q.version || (q.request && q.request.version);
  }
  assert.equal(q.stayClass, "ICU"); assert.deepEqual(q.devicesUnlinked, ["mon-r"]);
  assert.equal((await enc(a)).class, "ICU");
});

test("PURE: a child or a mother keeps who they are through ICU, and a rooming-in baby is not a maternity patient", () => {
  const typed = (cls) => ({ cls, isDefault: false, typesIcu: true });
  assert.deepEqual(nextStayClass({ current: { class: "PEDIATRICS" }, known: typed("ICU") }), { cls: "ICU", kept: null, classBeforeIcu: "PEDIATRICS" });
  assert.equal(nextStayClass({ current: { class: "ICU", classBeforeIcu: "MATERNITY" }, known: typed("IPD") }).cls, "MATERNITY");
  assert.equal(nextStayClass({ current: { class: "NICU" }, known: typed("MATERNITY") }).cls, "NICU");
  assert.equal(nextStayClass({ current: { class: "ICU" }, known: { cls: null, reason: "ward_type_not_set" } }).cls, "ICU");
  assert.equal(classOfWard({ name: "Step", type: "step-down icu" }, null).cls, null, "HDU and step-down are not guessed");
});

test("a transfer unlinks every monitor, by whoever may move the patient, and the next reading is refused", async () => {
  seed();
  const a = await admit("Critical Care", "1");
  await link(a, "mon-1"); await link(a, "mon-2");
  assert.equal((await reading("mon-1")).__status, 200);
  const r = await move(DESK, a, "Ward A", "5");
  assert.equal(r.__status, 200, JSON.stringify(r));
  assert.deepEqual(r.devicesUnlinked.sort(), ["mon-1", "mon-2"]); assert.equal(r.devicesNotUnlinked, undefined);
  assert.deepEqual((await as(DOCTOR, `/ward/device-list?orgId=${ORG}&patientId=${a.patientId}`)).devices, []);
  const late = await reading("mon-1");
  assert.equal(late.ok, false); assert.equal(late.error, "NOT_ASSOCIATED");
  assert.equal(await obsCount(a), 1);
  const denied = await post(DESK, "/ward/device-dissociate", { deviceId: "mon-1" });
  assert.equal(denied.__status, 403, "moving a patient does not give the desk the monitors themselves");
});

test("ending a link fails during a transfer: the move stands, the answer names it, and nothing is charted to the patient who left or to the next one", async () => {
  seed();
  const a = await admit("Critical Care", "1");
  await link(a, "mon-1");
  const r = await withLinkWritesFailing(() => move(DOCTOR, a, "Ward A", "5"));
  assert.equal(r.ok, true);
  assert.deepEqual(r.devicesUnlinked, []); assert.deepEqual(r.devicesNotUnlinked, [{ deviceId: "mon-1", error: "write_failed" }]);
  const b = await admit("Critical Care", "1");                 // the bed is reassigned with the old monitor still on it
  const refused = await reading("mon-1");
  assert.equal(refused.ok, false); assert.equal(refused.error, "DEVICE_PATIENT_MOVED"); assert.equal(refused.charted, false);
  assert.equal(await obsCount(a), 0); assert.equal(await obsCount(b), 0);
  assert.equal((await as(DOCTOR, `/ward/device-status?orgId=${ORG}&deviceId=mon-1`)).association, null, "the stale link is closed on the refusal");
  await link(b, "mon-1");
  assert.equal((await reading("mon-1")).patientId, b.patientId);
});

test("a discharge and a death unlink the monitors; a link that outlived them still charts nothing", async () => {
  seed();
  const leave = (a) => post(DOCTOR, "/ward/discharge", { encounterId: a.encounterId, dischargedAt: new Date().toISOString(), disposition: "home", billDeferredReason: "test", overrideReason: "test" });
  const a = await admit("Critical Care", "1"); await link(a, "mon-1");
  const d = await leave(a);
  assert.equal(d.__status, 200, JSON.stringify(d)); assert.deepEqual(d.devicesUnlinked, ["mon-1"]);

  const b = await admit("Critical Care", "2"); await link(b, "mon-2");
  assert.equal((await withLinkWritesFailing(() => leave(b))).devicesNotUnlinked[0].deviceId, "mon-2");
  assert.equal((await reading("mon-2")).error, "DEVICE_STAY_CLOSED");

  const c = await admit("Critical Care", "3"); await link(c, "mon-3");
  const died = { patientId: c.patientId, deceased: { at: new Date().toISOString(), cause: "test" }, confirm: true };
  const dead = await withLinkWritesFailing(() => post(DOCTOR, "/ward/deceased", died));
  assert.equal(dead.__status, 200, JSON.stringify(dead)); assert.equal(dead.devicesNotUnlinked[0].deviceId, "mon-3");
  assert.equal((await reading("mon-3")).error, "DEVICE_PATIENT_DECEASED");
  assert.equal(await obsCount(b) + await obsCount(c), 0);
});

test("a stay that cannot be read charts nothing, and the link is left for the next try", async () => {
  seed();
  const a = await admit("Critical Care", "1"); await link(a, "mon-1");
  const real = RECORD.latest;
  RECORD.latest = function (t, type, id) { return type === "Encounter" ? Promise.reject(new Error("storage down")) : real.call(this, t, type, id); };
  let r; try { r = await reading("mon-1"); } finally { RECORD.latest = real; }
  assert.equal(r.__status, 502); assert.equal(r.error, "DEVICE_CHECK_FAILED"); assert.equal(await obsCount(a), 0);
  assert.equal((await reading("mon-1")).__status, 200);
});

test("a monitor is linked only to this patient's open stay", async () => {
  seed();
  const a = await admit("Critical Care", "1"), b = await admit("Critical Care", "2");
  const r = await post(NURSE, "/ward/device-associate", { association: { device: { deviceId: "m", assetTag: "T" }, patient: { id: a.patientId }, encounterId: b.encounterId, scannedWristband: a.mrn, scannedAssetTag: "T" } });
  assert.equal(r.__status, 422); assert.equal(r.error, "stay_required");
});

test("the admission waiting list still says 'already admitted' for a patient whose stay became an ICU stay", async () => {
  seed();
  const a = await admit("Ward A", "1");
  const q = await post(DOCTOR, "/ward/request-admission", { patientId: a.patientId, mrn: a.mrn, specialty: "Medicine", urgency: "urgent", reason: "bed" });
  assert.equal(q.__status, 200, JSON.stringify(q));
  const flagged = async () => (await as(DOCTOR, `/ward/waiting-list?orgId=${ORG}`)).requests.map((r) => !!r.patientAlreadyAdmitted);
  assert.deepEqual(await flagged(), [true]);
  await move(DOCTOR, a, "Critical Care", "3");
  assert.deepEqual(await flagged(), [true]);
});
