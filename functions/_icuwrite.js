/* StewardMD — server-side ICU writes for the Apple Watch (direct-API path).
 *
 * The watch can't run the Firestore client SDK, so instead of only relaying
 * through the phone it calls these endpoints directly (authed with its bridged
 * Firebase ID token). We write to Firestore via the Admin REST API + the
 * service account, exactly mirroring what the phone's SMD_ICU_GROUPS does:
 *   - setTaskStatus  → PATCH the task doc (+ append a "Task completed" timeline)
 *   - appendTimeline → POST a timeline event (used for critical-ack)
 *
 * Security: the caller's uid comes from the VERIFIED token (never the body), and
 * every write is gated on the caller being a member of the unit (isGroupMember).
 */
import { serviceAccountToken } from "./_fbadmin.js";
import { isGroupMember } from "./_taskpush.js";

const PROJECT_DEFAULT = "stewardmd-498ec";
const TTL_MS = 7 * 24 * 3600 * 1000;
function docRoot(env) { return `projects/${env.FIREBASE_PROJECT_ID || PROJECT_DEFAULT}/databases/(default)/documents`; }
function fsBase(env) { return `https://firestore.googleapis.com/v1/${docRoot(env)}`; }
function docName(env, path) { return docRoot(env) + path; }
function saTok(env) { return serviceAccountToken(env, "https://www.googleapis.com/auth/datastore"); }
const ID_NS = "fb:";
const rawUid = (u) => (typeof u === "string" && u.indexOf(ID_NS) === 0 ? u.slice(ID_NS.length) : u);

function validDocId(s) {
  return typeof s === "string" && s.trim().length > 0 && s.length <= 128 &&
    !/[\/\\%?#\x00-\x1f\x7f]/.test(s) && s !== "." && s !== "..";
}
function parseOperationId(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, id: null };
  if (typeof raw !== "string") return { ok: false };
  const id = raw.trim();
  if (!id || id.length > 128 || /[\x00-\x1f\x7f]/.test(id)) return { ok: false };
  return { ok: true, id };
}
async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
function randomDocId() {
  const u = crypto.getRandomValues(new Uint8Array(16));
  return "watch_" + Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function opDocId(kind, raw, gid, pid, opId) {
  return "watch_" + (await sha256Hex(JSON.stringify([kind, raw, gid, pid, opId]))).slice(0, 40);
}

// JS → Firestore REST typed value.
function enc(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}
function encFields(obj) { const f = {}; for (const k in obj) if (obj[k] !== undefined) f[k] = enc(obj[k]); return f; }

async function fsGetDoc(env, tok, path) {
  let r;
  try {
    r = await fetch(fsBase(env) + path, { headers: { Authorization: `Bearer ${tok}` } });
  } catch (e) {
    return { ok: false, status: 0, notFound: false, fields: null };
  }
  if (!r.ok) return { ok: false, status: r.status, notFound: r.status === 404, fields: null };
  const d = await r.json().catch(() => null);
  return { ok: true, status: r.status, notFound: false, fields: d && d.fields ? d.fields : (d ? {} : null) };
}
async function fsGetRaw(env, tok, path) {
  const res = await fsGetDoc(env, tok, path);
  return res.ok ? res.fields : null;
}
async function fsCreate(env, tok, collectionPath, fields) {
  const r = await fetch(fsBase(env) + collectionPath, {
    method: "POST",
    headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: encFields(fields) }),
  });
  return r.ok;
}
async function fsCommit(env, tok, writes) {
  let r;
  try {
    r = await fetch(fsBase(env) + ":commit", {
      method: "POST",
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes }),
    });
  } catch (e) {
    return { ok: false, status: 0, alreadyExists: false, notFound: false };
  }
  if (r.ok) return { ok: true, status: r.status, alreadyExists: false, notFound: false };
  const body = await r.json().catch(() => null);
  const code = (body && body.error && body.error.status) || "";
  const msg = (body && body.error && body.error.message) || "";
  const alreadyExists = r.status === 409 || code === "ALREADY_EXISTS" || /already exists/i.test(msg);
  const notFound = !alreadyExists && (r.status === 404 || code === "NOT_FOUND" || /no document to update/i.test(msg));
  return { ok: false, status: r.status, alreadyExists, notFound };
}
async function memberName(env, tok, gid, rawId) {
  try {
    const m = await fsGetRaw(env, tok, `/icuGroups/${gid}/members/${rawId}`);
    return (m && m.name && m.name.stringValue) || "Clinician";
  } catch (e) { return "Clinician"; }
}
function timelineFields(ev, now) {
  return {
    ts: now, type: ev.type || "note", title: ev.title || "", detail: ev.detail || "",
    by: ev.by || null, byName: ev.byName || "", byRole: ev.byRole || null,
    expiresAt: new Date(now.getTime() + TTL_MS),   // matches the client TTL
  };
}
async function verifyOperation(env, tok, opPath, raw, opHash) {
  const existing = await fsGetDoc(env, tok, opPath);
  if (!existing.ok || !existing.fields) return { error: "write-failed" };
  const f = existing.fields;
  if (f.by && f.by.stringValue === raw && f.opHash && f.opHash.stringValue === opHash) {
    return { ok: true, idempotent: true };
  }
  return { error: "operation-conflict" };
}

/// Set a task's status atomically with its timeline event (on done) and optional idempotency marker.
/// `uid` is the verified caller (namespaced or raw). Returns {ok, idempotent?} or {error}.
export async function watchSetTaskStatus(env, uid, gid, pid, taskId, status, opts) {
  if (!validDocId(gid) || !validDocId(pid) || !validDocId(taskId) || !status) return { error: "bad-args" };
  if (!["pending", "progress", "done"].includes(status)) return { error: "bad-status" };
  const op = parseOperationId(opts && opts.operationId);
  if (!op.ok) return { error: "bad-operation-id" };
  const raw = rawUid(uid);
  if (!validDocId(raw)) return { error: "forbidden" };
  if (!(await isGroupMember(env, gid, uid))) return { error: "forbidden" };
  const tok = await saTok(env);
  const taskPath = `/icuGroups/${gid}/patients/${pid}/tasks/${taskId}`;
  const opId = op.id;
  const opHash = opId ? await sha256Hex(JSON.stringify(["task", taskId, status])) : "";
  const opPath = opId ? `/icuGroups/${gid}/patients/${pid}/watchOps/${await opDocId("task", raw, gid, pid, opId)}` : "";

  const taskDoc = await fsGetDoc(env, tok, taskPath);
  if (!taskDoc.ok) {
    if (taskDoc.notFound && opId) {
      const seen = await verifyOperation(env, tok, opPath, raw, opHash);
      if (seen.ok || seen.error === "operation-conflict") return seen;
    }
    return { error: taskDoc.notFound ? "not-found" : "write-failed" };
  }

  const done = status === "done";
  const now = new Date();
  const name = done ? await memberName(env, tok, gid, raw) : "";
  const patch = done
    ? { status, completedBy: raw, completedByName: name, completedAt: now }
    : { status, completedBy: null, completedByName: null, completedAt: null };
  const writes = [{
    update: { name: docName(env, taskPath), fields: encFields(patch) },
    updateMask: { fieldPaths: Object.keys(patch) },
    currentDocument: { exists: true },
  }];
  if (opId) {
    // Reject the whole commit if this caller already recorded this operationId.
    writes.push({
      update: {
        name: docName(env, opPath),
        fields: encFields({
          kind: "task", opHash, status, by: raw, ts: now,
          expiresAt: new Date(now.getTime() + TTL_MS),
        }),
      },
      currentDocument: { exists: false },
    });
  }
  if (done) {
    const text = (taskDoc.fields && taskDoc.fields.text && taskDoc.fields.text.stringValue) || "task";
    const tlId = opId ? await opDocId("task-tl", raw, gid, pid, opId) : randomDocId();
    const tlPath = `/icuGroups/${gid}/patients/${pid}/timeline/${tlId}`;
    writes.push({
      update: {
        name: docName(env, tlPath),
        fields: encFields(timelineFields({ type: "task", title: "Task completed — " + text, by: raw, byName: name }, now)),
      },
      currentDocument: { exists: false },
    });
  }

  const cr = await fsCommit(env, tok, writes);
  if (cr.ok) return { ok: true };
  if (cr.alreadyExists && opId) return verifyOperation(env, tok, opPath, raw, opHash);
  if (cr.notFound) return { error: "not-found" };
  return { error: "write-failed" };
}

/// Post a round instruction from the watch (e.g. after a critical-value ack the senior dictates an
/// order). Creates a PENDING task + an audit timeline event, and returns {ok, text, priority} so the
/// route can fan the new-instruction push out to the unit. `uid` is the verified caller.
export async function watchPostInstruction(env, uid, gid, pid, text, priority, operationId) {
  const op = parseOperationId(operationId);
  if (!op.ok) return { error: "bad-operation-id" };
  const txt = String(text || "").trim();
  if (txt.length > 400) return { error: "too-long" };
  if (!validDocId(gid) || !validDocId(pid) || !txt) return { error: "bad-args" };
  const raw = rawUid(uid);
  if (!validDocId(raw)) return { error: "forbidden" };
  if (!(await isGroupMember(env, gid, uid))) return { error: "forbidden" };
  const tok = await saTok(env);
  const m = await fsGetRaw(env, tok, `/icuGroups/${gid}/members/${raw}`);
  const name = (m && m.name && m.name.stringValue) || "Clinician";
  const role = (m && m.role && m.role.stringValue) || null;
  const prio = ["immediate", "high", "moderate", "low"].includes(priority) ? priority : "high";
  if (!["head", "professor", "assistant", "senior_resident"].includes(role)) return { error: "forbidden" };
  const patient = `/icuGroups/${gid}/patients/${pid}`;
  if (!(await fsGetDoc(env, tok, patient)).ok) return { error: "not-found" };
  const id = op.id ? await opDocId("instruction", raw, gid, pid, op.id) : randomDocId();
  const opHash = await sha256Hex(JSON.stringify(["instruction", txt, prio]));
  const timeline = patient + "/timeline/" + id;
  const now = new Date();
  const task = { text: txt, priority: prio, status: "pending", ts: now, by: raw, byName: name,
    byRole: role, source: "watch", expiresAt: new Date(now.getTime() + TTL_MS) };
  const event = timelineFields({ type: "instruction", title: "Round instruction — " + name,
    detail: txt, by: raw, byName: name, byRole: role }, now);
  const create = (path, fields) => ({
    update: { name: docName(env, path), fields: encFields(fields) },
    currentDocument: { exists: false }
  });
  const result = await fsCommit(env, tok, [
    create(patient + "/tasks/" + id, task), create(timeline, { ...event, opHash })
  ]);
  if (result.alreadyExists && op.id) return verifyOperation(env, tok, timeline, raw, opHash);
  if (!result.ok) return { error: "write-failed" };
  return { ok: true, text: txt, priority: prio };
}

/// Append a timeline event server-side (critical-ack), idempotent when operationId is provided.
/// Returns {ok, idempotent?} or {error}.
export async function watchAppendTimeline(env, uid, gid, pid, ev, opts) {
  if (!validDocId(gid) || !validDocId(pid)) return { error: "bad-args" };
  const rawOp = opts && opts.operationId !== undefined ? opts.operationId : (ev && ev.operationId);
  const op = parseOperationId(rawOp);
  if (!op.ok) return { error: "bad-operation-id" };
  const raw = rawUid(uid);
  if (!validDocId(raw)) return { error: "forbidden" };
  if (!(await isGroupMember(env, gid, uid))) return { error: "forbidden" };
  const evType = typeof (ev && ev.type) === "string" && ev.type.trim() ? ev.type.trim().slice(0, 40) : "note";
  const evTitle = typeof (ev && ev.title) === "string" ? ev.title.slice(0, 180) : "";
  const evDetail = typeof (ev && ev.detail) === "string" ? ev.detail.slice(0, 500) : "";
  const tok = await saTok(env);
  const name = await memberName(env, tok, gid, raw);
  const fields = timelineFields({ type: evType, title: evTitle, detail: evDetail, by: raw, byName: name }, new Date());
  if (!op.id) {
    return (await fsCreate(env, tok, `/icuGroups/${gid}/patients/${pid}/timeline`, fields))
      ? { ok: true }
      : { error: "write-failed" };
  }
  const opHash = await sha256Hex(JSON.stringify(["timeline", evType, evTitle, evDetail]));
  const tlPath = `/icuGroups/${gid}/patients/${pid}/timeline/${await opDocId("timeline", raw, gid, pid, op.id)}`;
  const cr = await fsCommit(env, tok, [{
    update: { name: docName(env, tlPath), fields: encFields({ ...fields, opHash }) },
    currentDocument: { exists: false },
  }]);
  if (cr.ok) return { ok: true };
  if (cr.alreadyExists) {
    const existing = await fsGetDoc(env, tok, tlPath);
    if (!existing.ok || !existing.fields) return { error: "write-failed" };
    const f = existing.fields;
    if (f.by && f.by.stringValue === raw && f.opHash && f.opHash.stringValue === opHash) {
      return { ok: true, idempotent: true };
    }
    return { error: "operation-conflict" };
  }
  return { error: "write-failed" };
}
