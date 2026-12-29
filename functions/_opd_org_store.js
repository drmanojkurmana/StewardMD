/* functions/_opd_org_store.js — Firestore I/O for OPD orgs/departments/OPDs/rooms/members (Phase 3).
 *
 * Thin CRUD over the PURE model in _opd_org.js; every DECISION (validation, isolation, scope) is that
 * pure, unit-tested layer. Tenant isolation is enforced by authorizeOrg() (below) BEFORE any read/write —
 * the frontend never decides. All create/update/delete are audited via the queue engine's qAudit.
 *
 * Backward-compatible + additive: legacy doctor-sessions keep working untouched; backfillOrg() is an
 * idempotent, non-destructive migration that materialises a q_orgs doc for a legacy hospitalId.
 */
import { fsGet, fsQuery, fsCommit, wCreate, wUpdate, wDelete } from "./_fbfirestore.js";
import { readAllOrThrow } from "./_fs_read_all.js";
import { qAudit } from "./_queue_engine.js";
import { appendOrgAudit } from "./_q_audit_chain.js";
import * as M from "./_opd_org.js";
import { genSalt, hashSecret, passwordProblem, pinProblem } from "./_opd_auth.js";
import * as A from "./_opd_auth.js";
import { encPHI, decPHI } from "./_queue.js";

const now = () => Date.now();
function newId() { return crypto.randomUUID().replace(/-/g, ""); }
function sanitize(x) { return String(x == null ? "" : x).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 80); }
const withId = (id, f) => Object.assign({ id }, f || {});
const audit = (env, orgId, actor, action, meta) => qAudit(env, { hospitalId: orgId, ticketId: "", actor: actor || "", action, meta: meta || "" });

// ---- organizations -----------------------------------------------------------------------------
async function uniqueOrgCode(env) {
  for (let i = 0; i < 6; i++) { const c = M.genSmdCode("SMD-", 6); if (!(await getOrgByCode(env, c))) return c; }
  return M.genSmdCode("SMD-", 8);   // wider space fallback (collisions astronomically unlikely)
}
/* THE ID IS THE SERVER'S. A tenant with no linked organisation resolves to the organisation that shares
 * its id (_wardsynq/org.js), so whoever could name an id could own a hospital's staff registry. `body` is
 * often a request body, so an id in it is ignored; the platform operator's two routes, which carry a
 * legacy hospital id over, pass it separately as opts.chosenId. An id already taken is refused:
 * wCreate never overwrites. */
export async function createOrg(env, body, ownerUid, opts) {
  body = body || {};
  const id = opts && opts.chosenId ? sanitize(opts.chosenId) : newId();
  const code = await uniqueOrgCode(env);
  // region: which country this hospital is in. Absent means India (M.org decides), so every existing
  // caller is unchanged; a US hospital has to be created as one, which was impossible before.
  const f = M.org({ id, code, name: body.name, kind: body.kind, mode: body.mode, region: body.region, connectorId: body.connectorId, ownerUid, thresholds: body.thresholds, createdAt: now() });
  await fsCommit(env, [wCreate(env, "q_orgs/" + id, f)]);
  await audit(env, id, ownerUid, "org:create", f.mode + " " + code);
  return f;
}
export async function getOrg(env, orgId) {
  let id = sanitize(orgId);
  /* No hospital named is no hospital found. Reading "q_orgs/" answered with a document that has no id, and
   * M.org threw "opd_org: id required": a request that forgot ?orgId= became a 500 instead of a refusal
   * (LT-16, GET /ward/pathway-progress). */
  if (!id) return null;
  let d = await fsGet(env, "q_orgs/" + id);
  /* Document ids are lower-case hex, and clients have upper-cased them: the pglog setup screen
   * applied .toUpperCase() to every handle a user typed, which is correct for an SMD-XXXXXX code
   * and fatal for a pasted org id. Retry once folded so those devices resolve instead of 404ing. */
  if (!d && /^[0-9A-F]{32}$/.test(id)) { id = id.toLowerCase(); d = await fsGet(env, "q_orgs/" + id); }
  if (!d) return null;
  const o = M.org(withId(id, d.fields));
  if (!o.code) {   // lazy-assign a StewardMD ID to a legacy org on first load
    o.code = await uniqueOrgCode(env);
    try { await fsCommit(env, [wUpdate(env, "q_orgs/" + id, { code: o.code })]); } catch (e) {}
  }
  return o;
}
// Resolve a clinic StewardMD code (SMD-XXXXXX) OR a raw orgId to the orgId.
export async function getOrgByCode(env, code) {
  let c = M.normalizeSmdId(code); if (!c) return null;
  let r = await fsQuery(env, "q_orgs", { where: { field: "code", value: c }, limit: 1 });
  if ((!r || !r[0]) && !c.startsWith("SMD-")) {
    const stripped = c.replace(/^SMD-?/, "");
    const withPrefix = "SMD-" + stripped;
    r = await fsQuery(env, "q_orgs", { where: { field: "code", value: withPrefix }, limit: 1 });
  }
  return r && r[0] ? M.org(withId(r[0].id, r[0].fields)) : null;
}
export async function resolveOrgId(env, codeOrId) {
  const raw = String(codeOrId || "").trim();
  if (!raw) return "";

  // 1. Try finding org by code candidates (handles SMD-XXXXXX, smd-xxxxxx, XXXXXX, smdxxxxxx, etc.)
  const stripped = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const candidates = new Set();
  const normSmd = M.normalizeSmdId(raw);
  if (normSmd) candidates.add(normSmd);

  if (stripped.startsWith("SMD")) {
    const rest = stripped.slice(3);
    if (rest.startsWith("U")) {
      candidates.add("SMD-U-" + rest.slice(1));
    } else {
      candidates.add("SMD-" + rest);
    }
  } else if (/^[0-9A-Z]{4,10}$/.test(stripped) && !/^[0-9A-F]{32}$/i.test(stripped)) {
    candidates.add("SMD-" + stripped);
  }

  for (const c of candidates) {
    const o = await getOrgByCode(env, c);
    if (o && o.id) return o.id;
  }

  // 2. Try raw orgId via getOrg (handles 32-char hex, UUID, case folding, legacy code backfill)
  let cleanId = raw;
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(raw)) {
    cleanId = raw.replace(/-/g, "").toLowerCase();
  }
  const direct = await getOrg(env, cleanId);
  if (direct && direct.id) return direct.id;
  if (cleanId.toLowerCase() !== cleanId) {
    const folded = await getOrg(env, cleanId.toLowerCase());
    if (folded && folded.id) return folded.id;
  }

  // 3. Fallback: sanitize and return
  return sanitize(cleanId);
}
// Stable StewardMD ID per Google account (uid) — get-or-create.
export async function userSmdId(env, uid, email) {
  const id = sanitize(uid); if (!id) return "";
  const d = await fsGet(env, "q_users/" + id);
  if (d && d.fields && d.fields.smdId) return d.fields.smdId;
  const smdId = M.genSmdCode("SMD-U-", 5);
  try { await fsCommit(env, [wUpdate(env, "q_users/" + id, { smdId, email: String(email || "").toLowerCase(), createdAt: now() })]); } catch (e) {}
  return smdId;
}
// G11: the email recorded for a Google account (q_users, written by userSmdId), so the security review can
// count one person's Google and email sign-ins as one reader. null when none is recorded.
export async function accountEmail(env, actorId) {
  const id = sanitize(actorId); if (!id) return null;
  const d = await fsGet(env, "q_users/" + id);
  return d && d.fields && d.fields.email ? String(d.fields.email).toLowerCase() : null;
}
// Every institution, for the PLATFORM owner's tenant console only (never an org-scoped caller).
// Decoding goes through M.org/withId like every other read in this file, so the shape cannot drift.
export async function listAllOrgs(env, limit) {
  const r = await fsQuery(env, "q_orgs", { limit: limit || 300 });
  return r.map((x) => M.org(withId(x.id, x.fields)));
}
export async function listOrgsForOwner(env, ownerUid) {
  const r = await fsQuery(env, "q_orgs", { where: { field: "ownerUid", value: String(ownerUid) }, limit: 100 });
  return r.filter((x) => !(x.fields && x.fields.deleted)).map((x) => M.org(withId(x.id, x.fields)));
}
// Orgs where `identities` (uid and/or email) hold an ACTIVE q_members row, for a doctor invited to
// a hospital they don't own. Multiple identities can name the same org (uid AND email both enrolled,
// or the same org via two identities) so dedupe by org id; the FIRST identity's membership wins, and
// the caller (GET /api/queue/orgs) passes [uid, email] in that priority order.
export async function listOrgsForMember(env, identities) {
  const ids = Array.from(new Set((identities || []).map((x) => String(x || "").trim()).filter(Boolean)));
  const seen = new Set(); const out = [];
  for (const id of ids) {
    const rows = await fsQuery(env, "q_members", { where: { field: "identity", value: id }, limit: 100 });
    for (const row of rows) {
      const f = row.fields || {};
      if (f.active === false) continue;
      const orgId = f.orgId; if (!orgId || seen.has(orgId)) continue;
      seen.add(orgId);
      const d = await fsGet(env, "q_orgs/" + sanitize(orgId));
      if (!d || (d.fields && d.fields.deleted)) continue;   // dropped/missing org: no dangling membership shown
      out.push(Object.assign({}, M.publicOrg(M.org(withId(sanitize(orgId), d.fields))), { memberRole: f.role || "viewer" }));
    }
  }
  return out;
}
/* SOFT DELETE ONLY. The hospital leaves every list; its clinical record, documents and audit trail are
 * untouched (medical records must be retained). BUG-MU2PHANW: the flag and its hash-chained audit row
 * are ONE commit, so a removed hospital without its audit row cannot exist (it was a best-effort row
 * written after the fact). */
export async function deleteOrg(env, orgId, actorId) {
  const ts = now();
  await appendOrgAudit(env, { ts, hospitalId: String(orgId), ticketId: "", actor: String(actorId || ""), action: "org:delete", meta: "soft delete; records retained" },
    [wUpdate(env, "q_orgs/" + sanitize(orgId), { deleted: true, deletedAt: ts, deletedBy: String(actorId || "") })]);
  return { ok: true };
}
/* auditEvent: { action, meta } to write the audit row IN THE SAME COMMIT as the change, for a change that must
 * not exist without its audit row (D11 clinical settings). Without it the audit is best-effort, as before. */
export async function updateOrg(env, orgId, patch, actorId, auditEvent) {
  const cur = await getOrg(env, orgId); if (!cur) return null;
  /* THE WARDSYNQ CONFIG MERGES; IT DOES NOT GET REPLACED.
   *
   * Object.assign is a SHALLOW merge, so a caller sending `{wardsynq: {noteWriterRoles: [...]}}` -
   * the obvious thing for any screen that edits one setting - replaced the whole object and silently
   * deleted every other setting the hospital had: its critical limits, its drug round times, its bed
   * layout, its formulary, its escalation policy. Nothing would have complained; the ward would just
   * have quietly reverted to defaults, which on critical limits means a potassium a hospital had
   * carefully configured going back to WardSynQ's own numbers.
   *
   * Merging one level into `wardsynq` means a screen can save the field it owns without having to
   * resend, and risk mangling, the entire configuration of the hospital. */
  const p = patch || {};
  const merged = Object.assign({}, cur, p, { id: cur.id, ownerUid: cur.ownerUid, createdAt: cur.createdAt }); // ownerUid immutable
  if (p.wardsynq && typeof p.wardsynq === "object" && !Array.isArray(p.wardsynq)) {
    merged.wardsynq = Object.assign({}, (cur && cur.wardsynq) || {}, p.wardsynq);
    // SEC-04: a screen sending back the redacted projection (tokenSet, no token) keeps the stored token.
    const te = p.wardsynq.transmitEndpoints, oldTe = (cur && cur.wardsynq && cur.wardsynq.transmitEndpoints) || {};
    if (te && typeof te === "object") {
      const kept = {};
      for (const [k, v] of Object.entries(te)) {
        const was = oldTe[k];
        kept[k] = v && typeof v === "object" && v.tokenSet === true && !v.token && was && typeof was === "object" && was.token && was.url === v.url
          ? (({ tokenSet, ...rest }) => ({ ...rest, token: was.token }))(v) : v;
      }
      merged.wardsynq.transmitEndpoints = kept;
    }
  }
  // Same one-level merge for the region profile: saving a GSTIN must not erase the HFR id.
  if (p.regionProfile && typeof p.regionProfile === "object" && !Array.isArray(p.regionProfile)) {
    merged.regionProfile = Object.assign({}, (cur && cur.regionProfile) || {}, p.regionProfile);
  }
  const f = M.org(merged);
  if (auditEvent) {
    // G3: the change and its hash-chained audit row in one commit.
    await appendOrgAudit(env, { ts: now(), hospitalId: String(orgId), ticketId: "", actor: String(actorId || ""), action: auditEvent.action, meta: String(auditEvent.meta || "").slice(0, 200) },
      [wUpdate(env, "q_orgs/" + sanitize(orgId), f)]);
    return f;
  }
  await fsCommit(env, [wUpdate(env, "q_orgs/" + sanitize(orgId), f)]);
  await audit(env, orgId, actorId, "org:update", "");
  return f;
}
/* Public page slug registry (q_public_slugs/<slug> = {orgId}). A slug is reserved globally with a
 * create-only write in the SAME commit as the org change and its audit row, so two clinics can
 * never own one slug. Changing a slug frees the old one only for the same clinic. */
export async function publicSlugOwner(env, slug) {
  const d = await fsGet(env, "q_public_slugs/" + sanitize(slug));
  return d && d.fields && d.fields.orgId ? String(d.fields.orgId) : "";
}
/* expected: the page the caller read. The commit is guarded by the org's read version, so two saves at once
 * cannot each reserve an address (one would stay taken forever) or overwrite each other. */
export async function savePublicPage(env, orgId, value, actorId, action, expected) {
  const cur = await getOrg(env, orgId); if (!cur) return { ok: false, error: "org_not_found" };
  const doc = await fsGet(env, "q_orgs/" + sanitize(cur.id));
  const page = (v) => JSON.stringify(M.org(Object.assign({}, cur, { publicPage: v })).publicPage);
  if (!doc || page(doc.fields.publicPage) !== page(expected)) return { ok: false, error: "conflict" };
  Object.assign(cur, M.org(Object.assign({ id: cur.id }, doc.fields)));
  const before = (cur.publicPage && cur.publicPage.slug) || "";
  const after = (value && value.slug) || "";
  const writes = [wUpdate(env, "q_orgs/" + sanitize(orgId), M.org(Object.assign({}, cur, { publicPage: value })), { updateTime: doc.updateTime })];
  if (after && after !== before) {
    const owner = await publicSlugOwner(env, after);
    if (owner && owner !== String(orgId)) return { ok: false, error: "slug_taken" };
    if (!owner) writes.push(wCreate(env, "q_public_slugs/" + after, { orgId: String(orgId), slug: after, updatedAt: now() }));
    if (before) {
      const oldOwner = await publicSlugOwner(env, before);
      if (oldOwner === String(orgId)) writes.push(wDelete(env, "q_public_slugs/" + before));
    }
  } else if (!after && before) {
    const oldOwner = await publicSlugOwner(env, before);
    if (oldOwner === String(orgId)) writes.push(wDelete(env, "q_public_slugs/" + before));
  } else if (after && after === before) {
    const owner = await publicSlugOwner(env, after);
    if (owner && owner !== String(orgId)) return { ok: false, error: "slug_taken" };
    if (!owner) writes.push(wCreate(env, "q_public_slugs/" + after, { orgId: String(orgId), slug: after, updatedAt: now() }));
  }
  try {
    await appendOrgAudit(env, { ts: now(), hospitalId: String(orgId), ticketId: "", actor: String(actorId || ""), action: action || "org:public_page", meta: JSON.stringify({ slug: after, published: value && value.published === true }).slice(0, 200) }, writes);
  } catch (e) {
    if (!e || e.code !== "precondition") throw e;
    const owner = after ? await publicSlugOwner(env, after) : "";
    return { ok: false, error: owner && owner !== String(orgId) ? "slug_taken" : "conflict" };
  }
  return { ok: true, org: await getOrg(env, orgId) };
}

// ---- departments / OPDs (optional layers) ------------------------------------------------------
/* Master lists are read WHOLE (every page, R4-3). One query used to be the answer: 200 departments, rooms or wards and
 * 500 beds, so a larger hospital lost beds from the board and wards from every picker without a word. Past the ceiling
 * the read throws (507) and the screens say the list could not be read; a partial bed board is never returned. */
export const MASTER_CAP = 5000;
export const BED_CAP = 10000;
export async function createDepartment(env, orgId, body, actorId) {
  const b = body || {};
  const id = newId(); const f = M.department({ id, orgId, name: b.name, code: b.code, type: b.type, active: b.active });
  await fsCommit(env, [wCreate(env, "q_departments/" + id, f)]);
  await audit(env, orgId, actorId, "dept:create", f.name); return f;
}
export async function listDepartments(env, orgId) {
  const r = await readAllOrThrow(env, "q_departments", { field: "orgId", value: sanitize(orgId) }, MASTER_CAP, "departments_too_many");
  return r.map((x) => M.department(withId(x.id, x.fields)));
}
export async function createOpd(env, orgId, body, actorId) {
  const b = body || {};
  const id = newId(); const f = M.opd({ id, orgId, departmentId: b.departmentId, name: b.name, active: b.active });
  await fsCommit(env, [wCreate(env, "q_opds/" + id, f)]);
  await audit(env, orgId, actorId, "opd:create", f.name); return f;
}

// ---- rooms (room != doctor: configurable assignment) -------------------------------------------
export async function getDepartment(env, deptId) {
  const id = sanitize(deptId); if (!id) return null;
  const d = await fsGet(env, "q_departments/" + id);
  return d ? M.department(withId(id, d.fields)) : null;
}
/* A room's department NAME is read from q_departments by the room's departmentId on every read and never
 * stored on the room, so a renamed department shows its new name everywhere at once. */
const roomOut = (fields, id, depts) => {
  const rm = M.room(withId(id, fields));
  const d = rm.departmentId ? (depts || []).find((x) => x.id === rm.departmentId) : null;
  rm.department = d ? d.name : "";
  return rm;
};
const roomStored = (rm) => { const f = Object.assign({}, rm); delete f.department; return f; };
export async function createRoom(env, orgId, body, actorId) {
  const b = body || {};
  const id = newId();
  const f = roomStored(M.room({ id, orgId, departmentId: b.departmentId, opdId: b.opdId, name: b.name, number: b.number, assignment: b.assignment, doctorName: b.doctorName || (b.assignment && b.assignment.doctorName), active: b.active }));
  await fsCommit(env, [wCreate(env, "q_rooms/" + id, f)]);
  await audit(env, orgId, actorId, "room:create", f.name);
  return roomOut(f, id, f.departmentId ? [await getDepartment(env, f.departmentId)].filter((x) => x && x.orgId === f.orgId) : []);
}
export async function getRoom(env, roomId) {
  const d = await fsGet(env, "q_rooms/" + sanitize(roomId)); if (!d) return null;
  const dep = d.fields && d.fields.departmentId ? await getDepartment(env, d.fields.departmentId) : null;
  return roomOut(d.fields, sanitize(roomId), dep && dep.orgId === String(d.fields.orgId || "") ? [dep] : []);
}
export async function listRooms(env, orgId) {
  const r = await readAllOrThrow(env, "q_rooms", { field: "orgId", value: sanitize(orgId) }, MASTER_CAP, "rooms_too_many");
  const depts = r.some((x) => x.fields && x.fields.departmentId) ? await listDepartments(env, orgId) : [];
  return r.map((x) => roomOut(x.fields, x.id, depts));
}
export async function updateRoom(env, roomId, patch, actorId) {
  const cur = await getRoom(env, roomId); if (!cur) return null;
  const f = roomStored(M.room(Object.assign({}, cur, patch || {}, { id: cur.id, orgId: cur.orgId })));   // orgId immutable
  await fsCommit(env, [wUpdate(env, "q_rooms/" + sanitize(roomId), f)]);
  await audit(env, cur.orgId, actorId, "room:update", (patch && patch.assignment) ? "assignment" : (patch && patch.departmentId !== undefined) ? "department" : "");
  return roomOut(f, cur.id, f.departmentId ? [await getDepartment(env, f.departmentId)].filter((x) => x && x.orgId === f.orgId) : []);
}

// ---- wards / beds (TASK 4.1: Enterprise -> ... -> Ward -> Bed) ----------------------------------
export async function createWard(env, orgId, body, actorId) {
  const b = body || {};
  const id = newId(); const f = M.ward({ id, orgId, departmentId: b.departmentId, name: b.name, code: b.code, type: b.type, active: b.active });
  await fsCommit(env, [wCreate(env, "q_wards/" + id, f)]);
  await audit(env, orgId, actorId, "ward:create", f.name); return f;
}
export async function getWard(env, wardId) { const d = await fsGet(env, "q_wards/" + sanitize(wardId)); return d ? M.ward(withId(sanitize(wardId), d.fields)) : null; }
export async function listWards(env, orgId) {
  const r = await readAllOrThrow(env, "q_wards", { field: "orgId", value: sanitize(orgId) }, MASTER_CAP, "wards_too_many");
  return r.map((x) => M.ward(withId(x.id, x.fields)));
}
export async function updateWard(env, wardId, patch, actorId) {
  const cur = await getWard(env, wardId); if (!cur) return null;
  const f = M.ward(Object.assign({}, cur, patch || {}, { id: cur.id, orgId: cur.orgId }));   // orgId immutable
  await fsCommit(env, [wUpdate(env, "q_wards/" + sanitize(wardId), f)]);
  await audit(env, cur.orgId, actorId, "ward:update", patch && patch.active === false ? "deactivated" : ""); return f;
}
export async function createBed(env, orgId, body, actorId) {
  const b = body || {};
  const id = newId(); const f = M.bed({ id, orgId, wardId: b.wardId, name: b.name, state: b.state, genderRestriction: b.genderRestriction, isolation: b.isolation, active: b.active, since: now() });
  await fsCommit(env, [wCreate(env, "q_beds/" + id, f)]);
  await audit(env, orgId, actorId, "bed:create", f.name); return f;
}
export async function getBed(env, bedId) { const d = await fsGet(env, "q_beds/" + sanitize(bedId)); return d ? M.bed(withId(sanitize(bedId), d.fields)) : null; }
export async function listBeds(env, orgId, wardId) {
  const r = await readAllOrThrow(env, "q_beds", { field: "orgId", value: sanitize(orgId) }, BED_CAP, "beds_too_many");
  /* A bed added before bed history was kept has no `since`: Firestore's own creation time of its document
   * is when it was registered, and `legacy` says its turn-offs before then were not recorded. */
  const beds = r.map((x) => {
    const b = M.bed(withId(x.id, x.fields));
    if (!b.since && x.createTime && Date.parse(x.createTime) > 0) { b.since = Date.parse(x.createTime); b.legacy = true; }
    return b;
  });
  return wardId ? beds.filter((b) => b.wardId === sanitize(wardId)) : beds;
}
// Name-based lookups: ADT (migrate-inpatient.js) works with the free-text ward/bed NAMES a caller
// types, never with a master record's own id - the same reason getOrgByCode() exists alongside
// getOrg(). Case-insensitive, matching sameBed()'s own comparator in migrate-inpatient.js.
export async function getWardByName(env, orgId, name) {
  const want = String(name || "").trim().toLowerCase(); if (!want) return null;
  const wards = await listWards(env, orgId);
  return wards.find((w) => w.name.trim().toLowerCase() === want) || null;
}
export async function getBedByName(env, orgId, wardId, name) {
  const want = String(name || "").trim().toLowerCase(); if (!want) return null;
  const beds = await listBeds(env, orgId, wardId);
  return beds.find((b) => b.name.trim().toLowerCase() === want) || null;
}
// TASK 4.3: SERVER-SIDE CONCURRENCY, NOT TRUST IN THE CLIENT. Two staff assigning/releasing/
// blocking the same bed at once is exactly the race a read-modify-write with no version check
// allows - the second write wins silently and the first caller's premise (the state they read) is
// now false with nobody told. Guarded here with the SAME optimistic-concurrency primitive
// (wUpdate's opts.updateTime, _fbfirestore.js) every single-use activation record in this codebase
// already relies on - not a new locking system. A genuine conflict throws `bed_changed` instead of
// silently overwriting; the caller (functions/api/queue/[[path]].js's bed/update route) turns that
// into a 409 for the client to refetch and retry.
export async function updateBed(env, bedId, patch, actorId) {
  const id = sanitize(bedId);
  const raw = await fsGet(env, "q_beds/" + id); if (!raw) return null;
  const cur = M.bed(withId(id, raw.fields));
  const f = M.bed(Object.assign({}, cur, patch || {}, { id: cur.id, orgId: cur.orgId, wardId: cur.wardId, since: cur.since, activeHistory: cur.activeHistory, stateSince: cur.stateSince }));
  if (f.state !== cur.state) f.stateSince = now();   // orgId/wardId immutable - move a bed by retiring and recreating it, never by relabeling it into a different ward's history
  if (f.active !== cur.active) f.activeHistory = cur.activeHistory.concat([{ active: f.active, at: now() }]);
  try {
    await fsCommit(env, [wUpdate(env, "q_beds/" + id, f, { updateTime: raw.updateTime })]);
  } catch (e) {
    if (e && e.code === "precondition") throw Object.assign(new Error("bed_changed"), { code: "bed_changed" });
    throw e;
  }
  await audit(env, cur.orgId, actorId, "bed:update", patch && patch.state ? "state:" + patch.state : ""); return f;
}

// ---- membership (org-based access: role + scope) -----------------------------------------------
function memberId(orgId, identity) { return sanitize(orgId) + "__" + sanitize(identity); }
export async function setMembership(env, orgId, identity, body, actorId) {
  const normIdentity = String(identity || "").trim().toLowerCase();
  /* MERGE, do not overwrite. M.membership() fills an omitted scope with {departments:[],opds:[],
   * rooms:[]}, and an EMPTY scope means whole-org (see withinScope in _opd_org.js). wUpdate's mask
   * covers every key present, so a caller that sends no scope - /api/pglog/enrol never does -
   * silently promoted an HoD scoped to one department into institution-wide access, and flipped
   * `active` back to true. Re-enrolling someone to fix a typo must not widen what they can see. */
  const prev = (await getMembership(env, orgId, normIdentity))
    || (normIdentity !== String(identity || "").trim() ? await getMembership(env, orgId, identity) : null);
  const targetId = (prev && prev.id) || memberId(orgId, normIdentity);
  const b = body || {};

  /* ROLE FALLS BACK TO THE EXISTING ROLE, exactly as scope and active do below.
   *
   * It did not, and M.membership defaults a missing role to "viewer" - which holds queue.view and
   * nothing else. So re-saving a member to change their scope, or to flip them active again, wiped
   * a nurse to read-only. The only symptom is that check-in starts answering 403 forbidden, with
   * nothing on screen connecting that to an edit nobody thought was about roles.
   *
   * A member created with no role at all cannot do the one job the staff console exists for, so
   * that is refused rather than quietly written as a viewer. Never defaulted UPWARDS - guessing
   * "nurse" would hand out queue control nobody granted. */
  const role = String(b.role || (prev && prev.role) || "").trim();
  if (!role) return { ok: false, error: "role_required", message: "Choose a role for this person - a member with no role can only watch the queue." };

  const f = M.membership({
    id: targetId, orgId: sanitize(orgId), identity: normIdentity,
    role: role,
    scope: b.scope !== undefined ? b.scope : (prev && prev.scope),
    /* Falls back to the stored value for the same reason role and scope do: an edit that was about
     * something else must never silently strip a doctor's registration and leave them unable to
     * sign. Sending an explicit empty string DOES clear it, which is how a hospital withdraws the
     * assertion. */
    regNo: b.regNo !== undefined ? b.regNo : (prev && prev.regNo),
    regionProfile: b.regionProfile !== undefined ? b.regionProfile : (prev && prev.regionProfile),
    alertMobile: b.alertMobile !== undefined ? b.alertMobile : (prev && prev.alertMobile),
    displayName: b.displayName !== undefined ? b.displayName : (prev && prev.displayName),
    employeeId: b.employeeId !== undefined ? b.employeeId : (prev && prev.employeeId),
    active: b.active !== undefined ? b.active !== false : (prev ? prev.active !== false : true),
    createdAt: (prev && prev.createdAt) || now(),
  });
  await fsCommit(env, [wUpdate(env, "q_members/" + targetId, f)]);
  await audit(env, orgId, actorId, "member:set", normIdentity + ":" + f.role); return f;
}
export async function getMembership(env, orgId, identity) {
  const cleanOrg = sanitize(orgId);
  if (!cleanOrg) return null;
  const rawId = String(identity || "").trim();
  const normId = rawId.toLowerCase();
  let d = await fsGet(env, "q_members/" + memberId(cleanOrg, normId));
  let foundDocId = memberId(cleanOrg, normId);
  if (!d && normId !== rawId) {
    d = await fsGet(env, "q_members/" + memberId(cleanOrg, rawId));
    if (d) foundDocId = memberId(cleanOrg, rawId);
  }
  if (!d) {
    try {
      const members = await fsQuery(env, "q_members", { where: { field: "orgId", value: cleanOrg }, limit: 100 });
      const match = (members || []).find((m) => {
        const mid = String((m.fields && m.fields.identity) || "").trim().toLowerCase();
        return mid === normId;
      });
      if (match) {
        d = match;
        foundDocId = match.id;
      }
    } catch (e) {}
  }
  const docId = String(d && d.id ? d.id : foundDocId).replace(/^q_members\//, "");
  return d ? M.membership(withId(docId, d.fields)) : null;
}
// Public projection — NEVER leak secret hashes to the client. `email`/`hasPin` are safe hints.
function publicMember(id, f) {
  const docId = String(id).replace(/^q_members\//, "");
  const m = M.membership(withId(docId, f));
  /* lockedUntil answers the owner's actual question when a nurse says "it says my PIN is wrong": five
   * bad attempts lock the account for fifteen minutes, and until this was returned the staff list
   * looked identical whether the PIN was unset, wrong, or simply locked. The sign-in page still says
   * nothing (it must not confirm which login names exist); this list is staff.admin only, so the
   * person who can fix it can see it. */
  const lockedUntil = Number((f && f.pinLockedUntil) || 0) || 0;
  return { id: m.id, orgId: m.orgId, identity: m.identity, role: m.role, scope: m.scope, active: m.active, regNo: m.regNo, regionProfile: m.regionProfile, alertMobile: m.alertMobile, displayName: m.displayName, employeeId: m.employeeId, email: (f && f.email) || "", hasPin: !!(f && f.pinHash), lockedUntil, createdAt: m.createdAt };
}
/* EVERY member, in pages of 300 (includes disabled so admin can restore; active flag shown). One query of 300 used to be
 * the whole answer, so a staff member beyond the first 300 was not named on a chart: an Access sign-in id ("cfa:" +
 * email hash) cannot be read directly by id and is only matched against this list (staff-identity.js).
 * ponytail: 20 pages (6000 members) is the ceiling; a hospital near it wants an identity index instead of a scan. */
const MEMBER_PAGE = 300;
export async function listMembers(env, orgId) {
  const out = [];
  let after = null;
  for (let page = 0; page < 20; page++) {
    const r = await fsQuery(env, "q_members", { where: { field: "orgId", value: sanitize(orgId) }, limit: MEMBER_PAGE, orderByName: true, ...(after ? { startAfter: after } : {}) });
    for (const x of r) out.push(publicMember(x.id, x.fields));
    if (r.length < MEMBER_PAGE) break;
    after = r[r.length - 1].name;
  }
  return out;
}
/* wUpdate UPSERTS. Without this check a mistyped identity on disable/restore/PIN/password/reset
 * created a brand-new member row, and a PIN or password on it was a working sign-in (getMemberAuth
 * defaults the missing role to "viewer") that nobody chose to create. Members are only ever
 * deactivated, never deleted, so reading first leaves no window for one to vanish. */
const NO_MEMBER = { ok: false, error: "member_not_found", message: "No staff member with that ID or email in this hospital. Add them first." };
async function memberMissing(env, orgId, identity) { return !(await getMembership(env, orgId, identity)); }
// Lifecycle. disable/remove -> active:false blocks OPD access IMMEDIATELY (authorizeOrg checks active).
export async function setMemberActive(env, orgId, identity, active, actorId) {
  const m = await getMembership(env, orgId, identity);
  if (!m) return NO_MEMBER;
  const docId = String(m.id).replace(/^q_members\//, "");
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { active: !!active, ...(active ? {} : { sessionsRevokedAt: now() }), updatedAt: now() })]);
  await audit(env, orgId, actorId, active ? "member:restore" : "member:disable", m.identity); return { ok: true };
}
export async function removeMembership(env, orgId, identity, actorId) { return setMemberActive(env, orgId, identity, false, actorId); }

// ---- staff credentials (email + PIN) — hashed at rest, owner-managed ----------------------------
export async function setMemberPin(env, orgId, identity, pin, actorId) {
  const cleanPin = String(pin || "").trim();
  const weakPin = pinProblem(cleanPin);
  if (weakPin) return { ok: false, error: "weak_pin", message: weakPin };
  const m = await getMembership(env, orgId, identity);
  if (!m) return NO_MEMBER;
  const docId = String(m.id).replace(/^q_members\//, "");
  const salt = genSalt(); const pinHash = await hashSecret(cleanPin, salt);
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { pinSalt: salt, pinHash: pinHash, pinAttempts: 0, pinLockedUntil: 0, sessionsRevokedAt: now(), updatedAt: now() })]);
  await audit(env, orgId, actorId, "member:set_pin", m.identity); return { ok: true };
}
export async function setMemberPassword(env, orgId, identity, email, password, actorId) {
  const weakPass = passwordProblem(password, email);
  if (weakPass) return { ok: false, error: "weak_password", message: weakPass };
  const m = await getMembership(env, orgId, identity);
  if (!m) return NO_MEMBER;
  const docId = String(m.id).replace(/^q_members\//, "");
  const salt = genSalt(); const passHash = await hashSecret(String(password), salt);
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { email: String(email || "").toLowerCase().trim(), passSalt: salt, passHash: passHash, passAttempts: 0, passLockedUntil: 0, sessionsRevokedAt: now(), updatedAt: now() })]);
  await audit(env, orgId, actorId, "member:set_password", m.identity); return { ok: true };
}
export async function resetMemberAccess(env, orgId, identity, actorId) {
  const m = await getMembership(env, orgId, identity);
  if (!m) return NO_MEMBER;
  const docId = String(m.id).replace(/^q_members\//, "");
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { pinHash: "", pinSalt: "", passHash: "", passSalt: "", pinAttempts: 0, pinLockedUntil: 0, passAttempts: 0, passLockedUntil: 0, ...MFA_OFF, sessionsRevokedAt: now(), updatedAt: now() })]);
  await audit(env, orgId, actorId, "member:reset_access", m.identity); return { ok: true };
}
// Raw auth record for the login path (NEVER returned to a client).
/* A staff session that is still ALIVE, or null (SEC-10). Signature and expiry are not enough: a reset,
 * a disable, a new PIN or password ends every session issued before it (sessionRevoked). A member whose
 * role the hospital requires two-step sign-in for, and who has not set it up, holds a session that can
 * only set it up: `mfaSetupOnly`. The queue router honours that flag; every other door refuses it. */
export async function liveStaffSession(env, token, nowMs) {
  const ss = await A.verifyStaffSession(env, token, nowMs);
  if (!ss) return null;
  const member = await getMemberAuth(env, ss.orgId, ss.identity);
  if (A.sessionRevoked(ss, member)) return null;
  let mfaSetupOnly = false;
  if (member && !member.mfaEnabled) {
    const o = await getOrg(env, ss.orgId);
    mfaSetupOnly = !!(o && o.security && o.security.requireTwoStepRoles.indexOf(member.role) >= 0);
  }
  return { ...ss, member, mfaSetupOnly };
}
export async function getMemberAuth(env, orgId, identity) {
  const cleanOrg = sanitize(orgId);
  if (!cleanOrg) return null;
  const rawId = String(identity || "").trim();
  const lowerId = rawId.toLowerCase();
  let d = await fsGet(env, "q_members/" + memberId(cleanOrg, lowerId));
  let foundDocId = memberId(cleanOrg, lowerId);
  if (!d && rawId !== lowerId) {
    d = await fsGet(env, "q_members/" + memberId(cleanOrg, rawId));
    if (d) foundDocId = memberId(cleanOrg, rawId);
  }
  if (!d) {
    try {
      const members = await fsQuery(env, "q_members", { where: { field: "orgId", value: cleanOrg }, limit: 100 });
      const match = (members || []).find((m) => {
        const mid = String((m.fields && m.fields.identity) || "").trim().toLowerCase();
        return mid === lowerId;
      });
      if (match) {
        d = match;
        foundDocId = match.id;
      }
    } catch (e) {}
  }
  if (!d) return null;
  const f = d.fields || {};
  const docId = String(foundDocId).replace(/^q_members\//, "");
  return {
    docId: docId,
    orgId: cleanOrg,
    identity: String(f.identity || rawId),
    active: f.active !== false,
    role: f.role || "viewer",
    email: f.email || "",
    pinSalt: f.pinSalt || "",
    pinHash: f.pinHash || "",
    passSalt: f.passSalt || "",
    passHash: f.passHash || "",
    pinAttempts: f.pinAttempts || 0,
    pinLockedUntil: f.pinLockedUntil || 0,
    sessionsRevokedAt: f.sessionsRevokedAt || 0,
    mfaEnabled: !!f.mfaEnabled
  };
}
/* ---- two-step sign-in ----------------------------------------------------------------------------
 * The authenticator secret is encrypted at rest with the same key as clinical text, and never leaves
 * the server after enrolment. Codes are checked here, not in the route, so the secret is decrypted in
 * exactly one place. Every spend of a code (the TOTP step, a backup code) is written with the read's
 * updateTime as a precondition: two sign-ins racing on the same code cannot both win. */
const MFA_OFF = { mfaEnabled: false, mfaSecretEnc: "", mfaPendingEnc: "", mfaLastStep: 0, mfaRecovery: [], mfaAttempts: 0, mfaLockedUntil: 0 };
async function memberDoc(env, orgId, identity) {
  const m = await getMembership(env, orgId, identity);
  if (!m) return null;
  const docId = String(m.id).replace(/^q_members\//, "");
  const d = await fsGet(env, "q_members/" + docId);
  return d ? { path: "q_members/" + docId, f: d.fields || {}, updateTime: d.updateTime } : null;
}
export async function mfaStatus(env, orgId, identity) {
  const m = await memberDoc(env, orgId, identity);
  if (!m) return NO_MEMBER;
  return { ok: true, enabled: !!m.f.mfaEnabled, pending: !!m.f.mfaPendingEnc, recoveryLeft: (m.f.mfaRecovery || []).length };
}
export async function beginMfaEnrol(env, orgId, identity, account) {
  const m = await memberDoc(env, orgId, identity);
  if (!m) return NO_MEMBER;
  if (m.f.mfaEnabled) return { ok: false, error: "mfa_already_on", message: "Two-step sign-in is already on. Turn it off first to move it to a new phone." };
  const secret = A.newTotpSecret();
  await fsCommit(env, [wUpdate(env, m.path, { mfaPendingEnc: await encPHI(env, secret), updatedAt: now() })]);
  await audit(env, orgId, identity, "mfa:enrol_started", "");
  return { ok: true, secret, uri: A.otpauthUri(secret, account || identity) };
}
export async function confirmMfaEnrol(env, orgId, identity, code) {
  const m = await memberDoc(env, orgId, identity);
  if (!m) return NO_MEMBER;
  if (!m.f.mfaPendingEnc) return { ok: false, error: "mfa_not_started", message: "Start setting up two-step sign-in first." };
  const secret = await decPHI(env, m.f.mfaPendingEnc);
  const step = await A.verifyTotp(secret, code, now(), 0);
  if (!step) return { ok: false, error: "wrong_code", message: "That code did not match. Check the phone's clock and try the newest code." };
  const recoveryCodes = A.newRecoveryCodes(8);
  const mfaRecovery = await Promise.all(recoveryCodes.map(A.hashRecoveryCode));
  await fsCommit(env, [wUpdate(env, m.path, { mfaEnabled: true, mfaSecretEnc: await encPHI(env, secret), mfaPendingEnc: "", mfaLastStep: step, mfaRecovery, mfaAttempts: 0, mfaLockedUntil: 0, sessionsRevokedAt: now(), updatedAt: now() })]);
  await audit(env, orgId, identity, "mfa:enabled", "");
  return { ok: true, enabled: true, recoveryCodes };
}
/** The second step. Returns { ok, via: "code"|"backup", recoveryLeft } or { ok:false, error }. */
export async function checkMfa(env, orgId, identity, code) {
  const m = await memberDoc(env, orgId, identity);
  if (!m || !m.f.mfaEnabled) return { ok: false, error: "mfa_not_on" };
  const gate = A.pinLocked({ pinLockedUntil: m.f.mfaLockedUntil }, now());
  if (gate.locked) return { ok: false, error: "locked", retryInMs: gate.remainingMs };
  const secret = await decPHI(env, m.f.mfaSecretEnc);
  const step = await A.verifyTotp(secret, code, now(), m.f.mfaLastStep);
  const hashes = m.f.mfaRecovery || [];
  const hit = step ? -1 : hashes.indexOf(await A.hashRecoveryCode(code));
  const good = !!step || hit >= 0;
  const att = A.nextPinState({ pinAttempts: m.f.mfaAttempts }, now(), good);
  const patch = { mfaAttempts: att.pinAttempts, mfaLockedUntil: att.pinLockedUntil, updatedAt: now() };
  if (step) patch.mfaLastStep = step;
  if (hit >= 0) patch.mfaRecovery = hashes.filter((_, i) => i !== hit);
  try { await fsCommit(env, [wUpdate(env, m.path, patch, good ? { updateTime: m.updateTime } : undefined)]); }
  catch (e) { return { ok: false, error: "wrong_code" }; }   // lost a race for the same code: it is spent
  await audit(env, orgId, identity, good ? (step ? "mfa:ok" : "mfa:backup_code_used") : att.pinLockedUntil ? "mfa:lockout" : "mfa:failed", good ? "" : "attempt " + att.pinAttempts);
  if (!good) return { ok: false, error: att.pinLockedUntil ? "locked" : "wrong_code", attemptsLeft: Math.max(0, A.PIN_MAX_ATTEMPTS - att.pinAttempts) };
  return { ok: true, via: step ? "code" : "backup", recoveryLeft: hit >= 0 ? hashes.length - 1 : hashes.length };
}
export async function disableMfa(env, orgId, identity, code) {
  const c = await checkMfa(env, orgId, identity, code);
  if (!c.ok) return { ...c, message: c.error === "locked" ? "Too many wrong codes. Try again later." : "A current code (or a backup code) is needed to turn two-step sign-in off." };
  const m = await memberDoc(env, orgId, identity);
  await fsCommit(env, [wUpdate(env, m.path, { ...MFA_OFF, updatedAt: now() })]);
  await audit(env, orgId, identity, "mfa:disabled", "");
  return { ok: true, enabled: false };
}
export async function recordMemberPinAttempt(env, orgId, identity, patch) {
  const m = await getMembership(env, orgId, identity);
  const docId = String(m ? m.id : memberId(orgId, identity)).replace(/^q_members\//, "");
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { pinAttempts: patch.pinAttempts, pinLockedUntil: patch.pinLockedUntil, updatedAt: now() })]);
}
export async function findMemberByEmail(env, email) {
  const r = await fsQuery(env, "q_members", { where: { field: "email", value: String(email || "").toLowerCase().trim() }, limit: 5 });
  const row = r.find((x) => x.fields && x.fields.active !== false) || r[0];
  if (!row) return null;
  const f = row.fields || {};
  return { orgId: f.orgId || "", identity: f.identity || "", active: f.active !== false, email: f.email || "", passSalt: f.passSalt || "", passHash: f.passHash || "", passAttempts: f.passAttempts || 0, passLockedUntil: f.passLockedUntil || 0, mfaEnabled: !!f.mfaEnabled };
}
export async function recordMemberPassAttempt(env, orgId, identity, patch) {
  const m = await getMembership(env, orgId, identity);
  const docId = String(m ? m.id : memberId(orgId, identity)).replace(/^q_members\//, "");
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { passAttempts: patch.passAttempts, passLockedUntil: patch.passLockedUntil, updatedAt: now() })]);
}
// Sign-in outcomes, audited under the hospital. Never the secret; the identity is a staff ID, not PHI.
export async function auditLogin(env, orgId, identity, action, meta) {
  await audit(env, orgId, String(identity || ""), action, meta || "");
}
/* The member's OWN sign-in history: successes, failures, lockouts and two-step events, newest first,
 * with the device each came from. Read from the hospital's audit, which is capped, so a full page is
 * reported as partial rather than as "that is everything". */
const SIGNIN_SCAN = 500;
export async function recentSignIns(env, orgId, identity) {
  const rows = await fsQuery(env, "q_events", { where: { field: "hospitalId", value: String(orgId) }, limit: SIGNIN_SCAN });
  const mine = rows.map((r) => r.fields || {})
    .filter((e) => e.actor === String(identity) && /^(login|mfa):/.test(e.action || ""))
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .slice(0, 30)
    .map((e) => ({ ts: e.ts, action: e.action, detail: e.meta || "" }));
  return { ok: true, events: mine, partial: rows.length >= SIGNIN_SCAN };
}
/* The hospital's event log (sign-ins, admin acts) for the security review. Unordered and capped,
 * so a full page is reported as partial. ponytail: one capped query; page by ts if a hospital
 * routinely exceeds it. */
const ORG_EVENT_SCAN = 2000;
export async function orgAuditEvents(env, orgId) {
  const rows = await fsQuery(env, "q_events", { where: { field: "hospitalId", value: String(orgId) }, limit: ORG_EVENT_SCAN });
  return { events: rows.map((r) => withId(r.id, r.fields)), partial: rows.length >= ORG_EVENT_SCAN };
}
export async function signOutEverywhere(env, orgId, identity) {
  const m = await getMembership(env, orgId, identity);
  if (!m) return NO_MEMBER;
  const docId = String(m.id).replace(/^q_members\//, "");
  await fsCommit(env, [wUpdate(env, "q_members/" + docId, { sessionsRevokedAt: now(), updatedAt: now() })]);
  await audit(env, orgId, identity, "login:signed_out_everywhere", "");
  return { ok: true };
}

// ---- THE isolation gate (I/O wrapper over the pure authorizeOrgAccess) --------------------------
// Fetches the org + the actor's membership, then lets the pure layer decide. Returns { ok, role, ... }.
export async function authorizeOrg(env, actor, orgId, cap, target) {
  // Staff PIN sessions are minted org-bound (the signed token carries orgId). Pin them: a "reception"
  // session for org A must never authorize against org B - identity strings ("reception", "nurse1")
  // are not globally unique, so without this a colliding username could inherit another clinic's role.
  // GHIS/employee actors carry no token orgId; their q_members membership legitimately spans orgs.
  if (actor && actor.kind === "staff" && actor.orgId && String(actor.orgId) !== String(orgId)) {
    return { ok: false, reason: "org_mismatch" };
  }
  const orgDoc = await getOrg(env, orgId);
  if (!orgDoc) return { ok: false, reason: "org_not_found" };
  const actorId = actor && actor.id ? actor.id : "";
  if (M.isOwnerOfOrg(orgDoc, actorId)) return M.authorizeOrgAccess(orgDoc, null, actorId, orgId, cap, target);
  let m = await getMembership(env, orgId, actorId);
  // An invited doctor/staffer is added by EMAIL or login name (the console's member form), but a
  // Firebase sign-in presents the account UID as actor.id - so the uid lookup misses and the person is
  // "not a member" in the phone app while the SAME account works on the console (a staff session
  // carries the identity as its id). Fall back to the email before deciding they have no membership.
  // Owners never reach here: isOwnerOfOrg short-circuits above, which is why this only ever bit the
  // second doctor in a clinic.
  if (!m && actor && actor.email) m = await getMembership(env, orgId, actor.email);
  return M.authorizeOrgAccess(orgDoc, m, actorId, orgId, cap, target);
}

// ---- migration: idempotent, non-destructive backfill of a legacy hospitalId into a q_orgs doc ---
export async function backfillOrg(env, hospitalId, ownerUid, mode, connectorId) {
  const existing = await getOrg(env, hospitalId);
  if (existing) return existing;
  return createOrg(env, { name: hospitalId, mode: mode || "native", connectorId: connectorId || null }, ownerUid || "", { chosenId: hospitalId });
}
