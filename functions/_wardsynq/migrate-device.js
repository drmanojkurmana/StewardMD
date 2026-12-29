/* functions/_wardsynq/migrate-device.js — bed/device association for the ICU vertical (Task 2.2),
 * persisted.
 *
 * wardsynq/wardsynq-iomt.js's DeviceGateway already has everything this hazard needs: it refuses a
 * reading from a device with no positive patient association, it derives artifact/scoreEligible
 * server-side so a device cannot assert its own data clean, and it will not associate a device
 * without BOTH the patient's wristband and the device's own asset tag being scanned. NONE of that
 * is reimplemented here.
 *
 * WHAT THIS FILE ADDS, AND ONLY THIS: a Cloudflare Pages Function is stateless between requests.
 * DeviceGateway keeps its associations in an in-memory Map, which is correct for one long-lived
 * process and useless across two HTTP requests a second apart - the very next request would find no
 * association and refuse every reading as NOT_ASSOCIATED. So a gateway is REHYDRATED from the last
 * stored DeviceAssociation record on every call, exactly the pattern migrate-resus.js already uses
 * to rehydrate an EmergencyBundle: the real class runs, its own validation and derivation intact,
 * seeded from disk instead of from memory that was never going to survive the request.
 *
 * A LINK BELONGS TO A PATIENT IN A BED. A transfer, a discharge and a death end it (endDeviceLinks). A link that
 * outlived any of those because ending it failed charts nothing: every reading re-checks the stay and the bed
 * (linkRefusal) and is refused when they no longer match, so it never lands on the patient who left.
 *
 * node --test test/wardsynq-transfer-class-devices.test.mjs test/wardsynq-icu.test.mjs
 */

import { DeviceGateway, DeviceGatewayError } from "../../wardsynq/wardsynq-iomt.js";
import { GovernanceError } from "../../wardsynq/wardsynq-actors.js";
import { VersionConflictError } from "./repository.js";
import { resolveClinicalActor } from "./actor.js";
import { RecordService } from "./service.js";
import { AuthError, PermissionError } from "../_connect/permission.js";

const str = (v) => (v == null ? "" : String(v).trim());
const TYPE = "DeviceAssociation";

async function openService(request, env, ctx, need) {
  try {
    const resolved = await resolveClinicalActor(request, env, ctx.migration.tenantId, need, ctx.actorDeps);
    const svc = new RecordService({
      repository: ctx.recordDeps.repository, pseudonym: ctx.recordDeps.pseudonym,
      tenant: resolved.tenant, actor: resolved.actor, role: resolved.role, roleSource: resolved.source,
    });
    return { svc, resolved };
  } catch (e) {
    const status = e instanceof AuthError ? 401 : e instanceof PermissionError ? 403 : 502;
    return { error: { ok: false, status, error: e instanceof AuthError ? "auth" : e instanceof PermissionError ? "permission" : "error", detail: str(e && e.message) } };
  }
}

function writeFailure(e, extra) {
  if (e instanceof GovernanceError) return { ok: false, status: 403, error: "governance", reasons: e.reasons.map((r) => r.code), ...extra };
  if (e instanceof VersionConflictError) return { ok: false, status: 409, error: "version_conflict", detail: e.detail, ...extra };
  if (e instanceof DeviceGatewayError) return { ok: false, status: 422, error: e.code, detail: e.message, ...extra };
  return { ok: false, status: 502, error: "record_write_failed", detail: str(e && e.message), ...extra };
}

function deviceAssociationId(deviceId) {
  const slug = str(deviceId).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug ? `wsq-device-${slug}` : null;
}

/**
 * Rehydrates a DeviceGateway whose in-memory map holds exactly the one stored association for this
 * device (if any, and if it has not already ended) - real prior state, read from the record.
 */
async function hydrateGateway(svc, deviceId) {
  const gw = new DeviceGateway({});
  const id = deviceAssociationId(deviceId);
  const current = id ? await svc.get("DeviceAssociation", id).catch(() => null) : null;
  if (current && !current.endedAt) gw.associations.set(deviceId, { ...current });
  return { gw, current };
}

const CLOSED = Object.freeze(["finished", "cancelled"]);
const low = (v) => str(v).toLowerCase();
/* The stay and the death are read from the repository, not through the caller's read scope: this is the server's own
 * check, nothing read here is returned, and a role that may chart from a monitor but not read stays must still be
 * protected by it (claimBed in migrate-inpatient.js reads the same way). */
const readRaw = (svc, type, id) => svc.repository.latest(svc.tenantId, type, id);

/**
 * Why a reading must NOT be charted on this link, or null when the link still holds. FAILS CLOSED: a stay that
 * cannot be read, or that the link never named, is a refusal and not a pass.
 * -> { status, error, detail, ended } ; `ended` is true when the link itself is stale and should be closed.
 */
async function linkRefusal(svc, a) {
  const no = (error, detail, status) => ({ error, detail, status: status || 409, ended: !status });
  if (!str(a.encounterId)) return no("DEVICE_STAY_UNKNOWN", "This monitor was linked without a stay. Scan it to the patient again.");
  let enc, patient;
  try { [enc, patient] = [await readRaw(svc, "Encounter", a.encounterId), await readRaw(svc, "Patient", a.patientId)]; }
  catch { return no("DEVICE_CHECK_FAILED", "The patient's stay could not be checked, so the reading was not charted. Try again.", 502); }
  if (!enc || str(enc.patientId) !== str(a.patientId)) return no("DEVICE_STAY_UNKNOWN", "This monitor's stay was not found. Scan it to the patient again.");
  if (CLOSED.includes(enc.status)) return no("DEVICE_STAY_CLOSED", "The patient this monitor was linked to has left. Scan it to the patient now in the bed.");
  if (patient && patient.deceased) return no("DEVICE_PATIENT_DECEASED", "The patient this monitor was linked to is recorded as deceased. Nothing was charted.");
  const loc = enc.location || {};
  const moved = a.linkedAt
    ? low(a.linkedAt.ward) !== low(loc.ward) || low(a.linkedAt.bed) !== low(loc.bed)
    // A link made before the bed was kept on it: the stay's own move time is what there is.
    : !!enc.movedAt && !(Date.parse(enc.movedAt) < Date.parse(a.at));
  if (moved) return no("DEVICE_PATIENT_MOVED", "The patient this monitor was linked to has moved to another bed. Scan it again.");
  return null;
}

/* Ending a link is a consequence of the move, the discharge or the death, so whoever may do that may end it, whether or
 * not their own role may scan a monitor (a bed manager may not). It is written as them, through the governed store. */
function linkCloser(svc) {
  const a = svc.actor || {}, scope = a.scope || {};
  const add = (list) => (Array.isArray(list) && !list.includes(TYPE) ? [...list, TYPE] : list);
  return new RecordService({
    repository: svc.repository, pseudonym: svc.pseudonym, tenant: svc.tenant, role: svc.role, roleSource: svc.roleSource,
    actor: { ...a, scope: { ...scope, read: add(scope.read), write: add(scope.write) } },
  });
}

/** Closes one stored link. Reads it again on a conflict: someone else may have just moved the monitor. */
async function endLink(svc, link, by, reason) {
  let current = link;
  for (let tries = 0; ; tries++) {
    const next = { ...current, endedAt: new Date().toISOString(), endedBecause: reason, endedBy: by || null };
    delete next.version; delete next.meta; delete next.writtenBy;
    try { await svc.put(next, { expectedVersion: current.version }); return true; }
    catch (e) {
      if (!(e instanceof VersionConflictError) || tries >= 2) throw e;
      current = await svc.get(TYPE, link.id);
      if (!current || current.endedAt || str(current.patientId) !== str(link.patientId)) return false;
    }
  }
}

/**
 * Ends every device link this patient has: they have moved, left or died. Never throws and never undoes the move; a
 * link that could not be ended is NAMED so the screen can say so.
 * -> { devicesUnlinked: [deviceId], devicesNotUnlinked?: [{ deviceId, error }] } ; a null deviceId = the links could
 * not even be read.
 */
async function endDeviceLinks(svc, { patientId, by, reason }) {
  const devicesUnlinked = [], failed = [];
  let closer, rows;
  try { closer = linkCloser(svc); rows = (await closer.byPatient(TYPE, patientId)) || []; }
  catch { return { devicesUnlinked, devicesNotUnlinked: [{ deviceId: null, error: "links_unreadable" }] }; }
  for (const r of rows) {
    if (!r || r.endedAt || str(r.patientId) !== str(patientId)) continue;
    try { if (await endLink(closer, r, by, reason)) devicesUnlinked.push(r.deviceId); }
    catch (e) { failed.push({ deviceId: r.deviceId || null, error: e instanceof VersionConflictError ? "changed_meanwhile" : "write_failed" }); }
  }
  return { devicesUnlinked, ...(failed.length ? { devicesNotUnlinked: failed } : {}) };
}

/** DeviceAssociation, plain and versioned like every other record in this codebase. */
function associationRecord(id, association, patientId) {
  return { resourceType: TYPE, id, patientId, ...association, source: { system: "wardsynq-native", sourceId: `device-association:${id}` } };
}

/**
 * Binds a device to a patient. Both barcodes must have been physically scanned.
 * ctx: { migration, association: { device:{deviceId,assetTag,kind}, patient:{id}, encounterId,
 *   scannedWristband, scannedAssetTag }, actorDeps, recordDeps }
 *
 * `patient.mrn`/`patient.wristbandBarcode` are NEVER taken from the caller - only `patient.id` says
 * WHICH patient, and the MRN the scanned wristband is checked against is read from that patient's
 * own canonical record. Trusting a client-supplied MRN here would let the wristband check be
 * satisfied by whatever the request merely claimed, which defeats the entire reason two barcodes
 * must be scanned in the first place.
 */
async function deviceAssociate(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const input = ctx.association || {};
  const deviceId = str(input.device && input.device.deviceId);
  const id = deviceAssociationId(deviceId);
  if (!id) return { ...base, ok: false, status: 422, error: "device_required", written: 0 };
  const patientId = str(input.patient && input.patient.id);
  if (!patientId) return { ...base, ok: false, status: 422, error: "patient_required", written: 0 };

  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  let realPatient;
  try { realPatient = await svc.get("Patient", patientId); }
  catch (e) { return { ...base, ...writeFailure(e, { written: 0 }) }; }
  if (!realPatient) return { ...base, ok: false, status: 404, error: "patient_not_found", written: 0 };
  const mrn = ((realPatient.identifiers || []).find((i) => i && i.system === "opd-mrn") || {}).value || null;

  /* The link is to a stay in a bed, and is checked against both on every reading, so it is refused here when the
   * stay is not this patient's or has ended. */
  let stay;
  try { stay = str(input.encounterId) ? await readRaw(svc, "Encounter", str(input.encounterId)) : null; }
  catch (e) { return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), written: 0 }; }
  if (!stay || str(stay.patientId) !== patientId) return { ...base, ok: false, status: 422, error: "stay_required", detail: "Open the patient's current stay and link the monitor from there.", written: 0 };
  if (CLOSED.includes(stay.status) || realPatient.deceased) return { ...base, ok: false, status: 409, error: "stay_closed", detail: "This stay has ended, so a monitor cannot be linked to it.", written: 0 };

  const { gw, current } = await hydrateGateway(svc, deviceId);
  let association;
  try {
    association = await gw.associate({
      device: input.device, encounterId: stay.id,
      patient: { id: patientId, mrn, wristbandBarcode: mrn },
      scannedWristband: input.scannedWristband, scannedAssetTag: input.scannedAssetTag,
      actorId: resolved.actor.id,
    });
  } catch (e) {
    return { ...base, ...writeFailure(e, { written: 0 }) };
  }
  association.linkedAt = { ward: (stay.location && stay.location.ward) || null, bed: (stay.location && stay.location.bed) || null };

  try {
    const out = await svc.put(associationRecord(id, association, patientId), {
      expectedVersion: current ? current.version : undefined, idempotencyKey: ctx.idempotencyKey || null,
    });
    return { ...base, ok: true, written: 1, deviceId, association, version: out.record.version, actor: resolved.actor.id, role: resolved.role };
  } catch (e) {
    return { ...base, ...writeFailure(e, { written: 0, actor: resolved.actor.id }) };
  }
}

/** Ends an association deliberately (patient discharged, monitor freed). ctx: { migration, deviceId, reason?, actorDeps, recordDeps } */
async function deviceDissociate(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const deviceId = str(ctx.deviceId);
  const id = deviceAssociationId(deviceId);
  if (!id) return { ...base, ok: false, status: 422, error: "device_required", written: 0 };

  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  const { gw, current } = await hydrateGateway(svc, deviceId);
  if (!current || current.endedAt) return { ...base, ok: true, written: 0, skipped: "not_associated", deviceId };

  const association = await gw.dissociate(deviceId, resolved.actor.id, str(ctx.reason) || null);
  try {
    const out = await svc.put(associationRecord(id, association, current.patientId), {
      expectedVersion: current.version, idempotencyKey: ctx.idempotencyKey || null,
    });
    return { ...base, ok: true, written: 1, deviceId, association, version: out.record.version, actor: resolved.actor.id, role: resolved.role };
  } catch (e) {
    return { ...base, ...writeFailure(e, { written: 0, actor: resolved.actor.id }) };
  }
}

/**
 * One device reading, turned into a canonical Observation by the real DeviceGateway logic, then
 * persisted through the SAME governed door every other Observation goes through. Refuses outright
 * (NOT_ASSOCIATED) if the device has no active, stored association - a reading nobody owns must not
 * reach a chart, whether the process just started or has been running for a day. Refuses too when the link has
 * outlived the stay or the bed it was made in (linkRefusal); the stale link is then closed.
 * ctx: { migration, reading: {deviceId, code, value, unit?, signalQualityIndex?, measuredAt?, codeSystem?}, actorDeps, recordDeps }
 */
async function deviceIngest(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", written: 0 };

  const reading = ctx.reading || {};
  const deviceId = str(reading.deviceId);
  if (!deviceId) return { ...base, ok: false, status: 422, error: "device_required", written: 0 };

  const { svc, resolved, error } = await openService(request, env, ctx, "record:write");
  if (error) return { ...base, ...error, written: 0 };

  const { gw, current } = await hydrateGateway(svc, deviceId);
  if (current && !current.endedAt) {
    const refused = await linkRefusal(svc, current);
    if (refused) {
      // So the ward's own screen stops showing this monitor as linked. The refusal stands whether or not this lands.
      if (refused.ended) await endLink(linkCloser(svc), current, resolved.actor.id, `link no longer valid: ${refused.error}`).catch(() => {});
      return { ...base, ok: false, status: refused.status, error: refused.error, detail: refused.detail, deviceId, charted: false, written: 0 };
    }
  }
  let observation;
  try {
    observation = await gw.ingest(reading);
  } catch (e) {
    return { ...base, ...writeFailure(e, { written: 0 }) };
  }

  try {
    const out = await svc.put(observation, { idempotencyKey: ctx.idempotencyKey || null });
    return { ...base, ok: true, written: 1, observationId: observation.id, patientId: observation.patientId, artifact: observation.artifact, scoreEligible: observation.scoreEligible, qualityFlags: observation.qualityFlags, version: out.record.version, actor: resolved.actor.id, role: resolved.role };
  } catch (e) {
    return { ...base, ...writeFailure(e, { written: 0, actor: resolved.actor.id }) };
  }
}

/** The active association for one device, or null. ctx: { migration, deviceId, actorDeps, recordDeps } */
async function deviceStatus(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", association: null };

  const deviceId = str(ctx.deviceId);
  const id = deviceAssociationId(deviceId);
  if (!id) return { ...base, ok: false, status: 422, error: "device_required", association: null };

  const { svc, error } = await openService(request, env, ctx, "record:read");
  if (error) return { ...base, ...error, association: null };

  let current;
  try { current = await svc.get("DeviceAssociation", id); }
  catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "permission", reasons: (e.reasons || []).map((r) => r.code), association: null };
    return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), association: null };
  }
  return { ...base, ok: true, deviceId, association: current && !current.endedAt ? current : null };
}

/** Every ACTIVE device association for one patient - what is actually on them right now. ctx: { migration, patientId, actorDeps, recordDeps } */
async function deviceList(request, env, ctx) {
  const mig = ctx.migration;
  const base = { mode: mig && mig.mode, tenantId: (mig && mig.tenantId) || null };
  if (!mig || mig.mode === "off") return { ...base, ok: true, skipped: "off", devices: [] };

  const patientId = str(ctx.patientId);
  if (!patientId) return { ...base, ok: false, status: 422, error: "patient_required", devices: [] };

  const { svc, error } = await openService(request, env, ctx, "record:read");
  if (error) return { ...base, ...error, devices: [] };

  let rows;
  try { rows = await svc.byPatient("DeviceAssociation", patientId); }
  catch (e) {
    if (e instanceof GovernanceError) return { ...base, ok: false, status: 403, error: "permission", reasons: (e.reasons || []).map((r) => r.code), devices: [] };
    return { ...base, ok: false, status: 502, error: "record_read_failed", detail: str(e && e.message), devices: [] };
  }
  return { ...base, ok: true, devices: (rows || []).filter((r) => r && !r.endedAt) };
}

export { TYPE, deviceAssociationId, deviceAssociate, deviceDissociate, deviceIngest, deviceStatus, deviceList, endDeviceLinks };
