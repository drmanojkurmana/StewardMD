/* functions/_queue_engine.js — Smart OPD Queue engine: Firestore orchestration over the pure logic in
 * _queue_eta.js. All writes go through the service account (deny-all client rules). PHI (name/mobile) is
 * encrypted at rest; nothing here puts PHI in a URL, query, or audit row.
 *
 * NOTE: this is the I/O layer — exercised by the API + on-device/integration, not by node --test (which
 * can't reach Firestore). Every DECISION (transitions, ordering, ETA, learning) is delegated to the
 * unit-tested _queue_eta.js, so the untested surface here is thin CRUD.
 */
import { fsGet, fsCommit, wCreate, wUpdate } from "./_fbfirestore.js";
import { readAllOrThrow } from "./_fs_read_all.js";
import { brandingFor } from "./_clinic_branding.js";
import { writeOrgAudit, appendOrgAudit } from "./_q_audit_chain.js";
import { encPHI, decPHI, mintTicketToken, verifyTicketToken, ticketIdFromToken } from "./_queue.js";
import { orderQueue, reorderSeq, isQueued, computeEtas, canTransition, isTerminal, updateStats, meanFor, mergeConfig, aggregate, recallRefusal, NO_SHOW_RECALL_MS, DEFAULT_CONSULT_MIN, priorityRule } from "./_queue_eta.js";
import { runQueueNotifications, notifyTicket, resendEvent, resendConfigured } from "./_queue_notify.js";
import { normalizePhone } from "./_region.js";
import { isRole } from "./_queue_roles.js";
import { resolveRoomDoctor, tokenScope, tokenConfig, formatToken, resolveTokenDepartment, department as M_department } from "./_opd_org.js";
import { newRoomName, joinState } from "./_telehealth.js";

const now = () => Date.now();
const EMERGENCY_PAD_MIN = 10;
function newId() { return crypto.randomUUID().replace(/-/g, ""); }
function sanitize(s) { return String(s == null ? "" : s).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60); }
function sessionId(hospitalId, doctorUid, dept, date) { return [hospitalId, doctorUid, dept, date].map(sanitize).join("__"); }
function endOfDayMs(date) { const t = Date.parse(String(date) + "T23:59:59Z"); return Number.isFinite(t) ? t : now() + 12 * 3600e3; }
function clampPriority(p) { p = Number(p) || 0; return p < 0 ? 0 : p > 2 ? 2 : Math.round(p); }
const withId = (id, f) => Object.assign({ id }, f || {});

// ---- sessions -----------------------------------------------------------------------------
export async function getOrCreateSession(env, p) {
  const id = sessionId(p.hospitalId, p.doctorUid, p.department, p.date);
  const existing = await fsGet(env, "q_sessions/" + id);
  if (existing) return withId(id, existing.fields);
  const f = {
    hospitalId: p.hospitalId || "", doctorUid: p.doctorUid || "", doctorName: p.doctorName || "",
    department: p.department || "", date: p.date, status: "active", doctorStatus: "consulting",
    currentTicketId: "", source: p.source || "manual", createdAt: now(), updatedAt: now(), expiresAt: endOfDayMs(p.date)
  };
  try { await fsCommit(env, [wCreate(env, "q_sessions/" + id, f)]); }
  catch (e) { if (e && e.code === "precondition") { const again = await fsGet(env, "q_sessions/" + id); if (again) return withId(id, again.fields); } throw e; }
  return withId(id, f);
}
export async function getSession(env, id) { const d = await fsGet(env, "q_sessions/" + id); return d ? withId(id, d.fields) : null; }
export async function getTicket(env, id) { const d = await fsGet(env, "q_tickets/" + id); return d ? withId(id, d.fields) : null; }

/* Lists here read every page (R4-3): one query of 500 tickets, 200 sessions or 200 staff used to be the whole answer.
 * A session's queue is ordered and reflowed from its tickets, so a partial read throws (507) rather than reorder half. */
export const LIST_CAP = 5000;
export async function listTickets(env, sid) {
  const rows = await readAllOrThrow(env, "q_tickets", { field: "sessionId", value: sid }, LIST_CAP, "tickets_too_many");
  return rows.map((r) => withId(r.id, r.fields));
}
// Doctor-facing view: decrypt name/mobile (the authed owner may see them). Never sent to a patient page.
export async function decorateForDoctor(env, tickets) {
  return Promise.all(tickets.map(async (t) => {
    const mrn = t.mrn || t.ghisPatientId || "";
    return Object.assign({}, t, {
      name: await decPHI(env, t.encName), mobile: await decPHI(env, t.encMobile), encName: undefined, encMobile: undefined,
      // The room name is the room's only lock: it leaves the server only through /tele/start (audited) and the patient's link.
      teleRoom: undefined, teleconsult: !!t.teleconsult,
      mrn: mrn,
      patientId: t.patientId || mrn || t.id,
      ghisPatientId: mrn,   // full MR# for the View-EMR-profile action (smd_opd_emr)
      vitals: t.vitals || null,   // MaikOS vitals sync: triage-recorded vitals ride to the doctor's EMR (Initial Assessment prefill)
      roomId: t.roomId || "", department: t.department || "", departmentId: t.departmentId || ""   // OPD platform: room + department (Phase 4); departmentId since D7
    });
  }));
}

async function getStats(env, doctorUid) {
  try { const d = await fsGet(env, "q_stats/" + sanitize(doctorUid)); if (d && d.fields && d.fields.data) return JSON.parse(d.fields.data); } catch (e) {}
  return null;
}
export async function getConfig(env, doctorUid) {
  try { const d = await fsGet(env, "q_config/" + sanitize(doctorUid)); if (d && d.fields && d.fields.data) return mergeConfig(JSON.parse(d.fields.data)); } catch (e) {}
  return mergeConfig(null);
}
export async function saveConfig(env, doctorUid, patch) {
  const merged = mergeConfig(Object.assign({}, await getConfig(env, doctorUid), patch || {}));
  await fsCommit(env, [wUpdate(env, "q_config/" + sanitize(doctorUid), { data: JSON.stringify(merged), updatedAt: now() })]);
  return merged;
}
export async function analytics(env, session) { return aggregate(await listTickets(env, session.id), now()); }

// ---- recompute positions + ETAs (delegates to the pure engine); returns the updated tickets ----------
export async function recompute(env, session, tickets) {
  tickets = tickets || await listTickets(env, session.id);
  const cfg = await getConfig(env, session.doctorUid);
  const stats = cfg.etaLearning ? await getStats(env, session.doctorUid) : null;   // learning toggle
  const ordered = orderQueue(tickets);
  const cur = tickets.find((t) => t.id === session.currentTicketId && t.status === "in_consultation");
  let inFlight = 0;
  if (cur) { const mean = meanFor(stats, cur.visitType) || cfg.defaultConsultMin; const elapsed = (now() - (cur.consultStartAt || now())) / 60000; inFlight = Math.max(0, mean - elapsed); }
  const pad = (session.doctorStatus === "emergency" || session.status === "paused") ? EMERGENCY_PAD_MIN : 0;
  const etas = computeEtas(ordered, { nowMs: now(), stats, defaultConsultMin: cfg.defaultConsultMin, inFlightRemainingMin: inFlight, emergencyPadMin: pad });
  const byId = {}; etas.forEach((e) => (byId[e.id] = e));
  const writes = [];
  tickets.forEach((t) => {
    const e = byId[t.id];
    const pos = e ? e.position : 0, es = e ? e.etaStart : 0, ee = e ? e.etaEnd : 0, ec = e ? e.etaConfidence : 0;
    if (t.position !== pos || t.etaStart !== es || t.etaEnd !== ee || t.etaConfidence !== ec) {
      t.position = pos; t.etaStart = es; t.etaEnd = ee; t.etaConfidence = ec; t.updatedAt = now();
      writes.push(wUpdate(env, "q_tickets/" + t.id, { position: pos, etaStart: es, etaEnd: ee, etaConfidence: ec, updatedAt: t.updatedAt }));
    }
  });
  if (writes.length) await fsCommit(env, writes);
  if (cfg.smsEnabled || cfg.waEnabled) { try { await runQueueNotifications(env, session, tickets, { early: cfg.early, prep: cfg.prep }); } catch (e) {} }
  return tickets;
}

// ---- OPD token number: allocated WITH the ticket, never after it -----------------------------------
// Counter q_token_counters/<hospital>__<OPD day>__<scope>. The ticket create and the counter increment go
// in ONE commit guarded on the counter being unchanged since it was read (compare-and-set), so a failed
// commit neither burns a number nor leaves a ticket without one, and two desks registering at once can
// never both take the same number: the loser re-reads and takes the next. The token is written only here,
// so a move, reassignment, reprioritisation or recall keeps it, and a cancelled number is never reissued
// (the counter only ever goes up). A new day is a new counter, so it starts again at 1.
const TOKEN_TRIES = 5;
/* D7: which department this ticket belongs to, decided here on the server from the picker's
 * departmentId, the room, the ticket's own department name, then the session's (see _opd_org.js
 * resolveTokenDepartment). The hospital's departments are read only when they can matter: department
 * scope, or a picker id to check. A picker id that is not an active department of this hospital is
 * refused rather than replaced by a guess. */
async function tokenDepartment(env, session, body, org) {
  let cfg = org && org.tokens;
  if (!org) { const o = await fsGet(env, "q_orgs/" + sanitize(session.hospitalId)); cfg = o && o.fields && o.fields.tokens; }
  cfg = tokenConfig(cfg);
  const hosp = (org && org.id) || session.hospitalId || "";
  if (!hosp || (cfg.scope !== "department" && !body.departmentId)) return { cfg, department: null };
  const rows = await readAllOrThrow(env, "q_departments", { field: "orgId", value: sanitize(hosp) }, LIST_CAP, "departments_too_many");
  const departments = rows.map((r) => M_department(withId(r.id, r.fields)));
  let roomDepartmentId = "";
  const roomId = body.roomId || session.roomId;
  if (!body.departmentId && roomId) { const rm = await fsGet(env, "q_rooms/" + sanitize(roomId)); roomDepartmentId = (rm && rm.fields && rm.fields.orgId === hosp && rm.fields.departmentId) || ""; }
  const r = resolveTokenDepartment(departments, cfg, { departmentId: body.departmentId, roomDepartmentId, department: body.department, sessionDepartment: session.department });
  if (r.badId) throw Object.assign(new Error("department_not_found"), { status: 422, detail: "That department is not an active department of this hospital." });
  return Object.assign({ cfg }, r);
}
async function allocateToken(env, session, f, id, cfg, dept, unmatched) {
  const scope = tokenScope(cfg, dept);
  // D14: refused before anything is read or written, so a refusal burns no number and leaves no ticket.
  if (scope.error) throw Object.assign(new Error(scope.error), { status: 422, departmentName: scope.departmentName || unmatched || "" });
  const hosp = session.hospitalId || ("doc-" + session.doctorUid);
  const path = "q_token_counters/" + [hosp, session.date, scope.key].map(sanitize).join("__");
  const legacyPath = scope.legacyKey ? "q_token_counters/" + [hosp, session.date, scope.legacyKey].map(sanitize).join("__") : "";
  for (let i = 0; i < TOKEN_TRIES; i++) {
    const d = await fsGet(env, path);
    /* A department counter keyed by id that does not exist yet today may have a sequence already running
     * under the name-slug key counters used before D7. Continue it, or the morning's C-001 is issued twice. */
    let start = (d && d.fields && d.fields.n) || 0;
    if (!d && legacyPath) { const old = await fsGet(env, legacyPath); start = (old && old.fields && old.fields.n) || 0; }
    const n = (start | 0) + 1;
    f.token = formatToken(scope.prefix, n); f.tokenNo = n; f.tokenScope = scope.key;
    const counter = d
      ? wUpdate(env, path, { n: n, updatedAt: now() }, { updateTime: d.updateTime })
      : wCreate(env, path, { n: n, hospitalId: String(hosp), date: String(session.date || ""), scope: scope.key, createdAt: now(), expiresAt: endOfDayMs(session.date) + 2 * 86400e3 });
    try { await fsCommit(env, [counter, wCreate(env, "q_tickets/" + id, f)]); return; }
    catch (e) {
      if (!(e && e.code === "precondition")) throw e;
      await new Promise((r) => setTimeout(r, 3 + Math.floor(Math.random() * 12)));
    }
  }
  throw Object.assign(new Error("token_contention"), { status: 409, detail: "Another desk registered at the same moment. Try again." });
}

/* ---- plan item 13: degraded desk mode ------------------------------------------------------------
 * While online, a desk reserves a series letter for the day (create-only, so two desks never share one);
 * offline it prints OA-1, OA-2 ... from it. On sync the ticket keeps that token and the time it was taken
 * (arrival order), and the token itself is reserved create-only in the same commit as the ticket, so a
 * retried sync can never queue the same slip twice. The day's numbered sequence is not touched. */
const OFFLINE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const OFFLINE_TOKEN_RE = /^O([A-HJ-NP-Z])-(\d{1,3})$/;
const offlinePath = (coll, hosp, date, key) => coll + "/" + [hosp, date, key].map(sanitize).join("__");
export async function reserveOfflineSeries(env, hospitalId, date, actor) {
  for (const L of OFFLINE_LETTERS) {
    try {
      await fsCommit(env, [wCreate(env, offlinePath("q_offline_series", hospitalId, date, L), { hospitalId: String(hospitalId), date: String(date), letter: L, actor: String(actor || ""), createdAt: now(), expiresAt: endOfDayMs(date) + 2 * 86400e3 })]);
      return { series: "O" + L };
    } catch (e) { if (!(e && e.code === "precondition")) throw e; }
  }
  throw Object.assign(new Error("no_offline_series"), { status: 409, detail: "Every offline series for today is taken." });
}
async function commitOfflineTicket(env, session, f, id, body) {
  const tok = String(body.offlineToken || "").trim().toUpperCase();
  const m = OFFLINE_TOKEN_RE.exec(tok);
  const hosp = session.hospitalId || ("doc-" + session.doctorUid);
  if (!m || !(await fsGet(env, offlinePath("q_offline_series", hosp, session.date, m[1])))) throw Object.assign(new Error("bad_offline_token"), { status: 422 });
  const t = now(), at = Number(body.offlineAt) || 0;
  f.registeredAt = at > t - 12 * 3600e3 && at <= t ? at : t;   // the patient's place is when the slip was printed
  f.token = tok; f.tokenNo = Number(m[2]); f.tokenScope = "offline"; f.offline = true;
  try { await fsCommit(env, [wCreate(env, offlinePath("q_offline_tokens", hosp, session.date, tok), { ticketId: id, createdAt: t, expiresAt: endOfDayMs(session.date) + 2 * 86400e3 }), wCreate(env, "q_tickets/" + id, f)]); }
  catch (e) { if (e && e.code === "precondition") throw Object.assign(new Error("offline_token_used"), { status: 409 }); throw e; }
}

// ---- add a ticket (manual or import) ------------------------------------------------------
/* Video visit fields. `tele` = { givenBy, by } comes only from the router after it has checked the hospital's video
 * setting and the consent, never from a request body, so a crafted /pool body cannot make a ticket a teleconsult. */
function teleFields(tele, actor) {
  return { teleconsult: true, teleRoom: newRoomName(), teleConsentBy: String(tele.givenBy || "patient"), teleConsentAt: now(), teleConsentRecordedBy: String(tele.by || actor || "") };
}
export async function addTicket(env, session, body, actor, org, tele) {
  // Plan item 12: a patient registered ahead of the queue says why, and the reason sets the level.
  const prio = clampPriority(body.priority) > 0 || body.priorityReason ? priorityRule(body.priorityReason, body.priorityNote) : null;
  if ((clampPriority(body.priority) > 0 || body.priorityReason) && !(prio && prio.priority > 0)) throw Object.assign(new Error("reason_required"), { status: 400, detail: "Say why this patient goes ahead of the queue." });
  const id = newId();
  const mrn = String(body.mrn || "");
  const f = {
    sessionId: session.id, hospitalId: session.hospitalId, status: "registered", position: 0,
    visitType: body.visitType === "followup" ? "followup" : "new", priority: 0,
    tokenVer: 1, encName: await encPHI(env, body.name), encMobile: await encPHI(env, body.mobile),
    mrn: mrn,
    patientId: String(body.patientId || mrn || id),
    mrnLast4: mrn.replace(/\D/g, "").slice(-4),
    ghisPatientId: mrn,   // full MR# (for GHIS OPD profile lookups; smd_opd_emr)
    department: String(body.department || ""), roomId: String(body.roomId || ""),   // OPD platform (Phase 4)
    visitId: String(body.visitId || ""), ghisEpisodeId: String(body.ghisEpisodeId || ""),
    lang: String(body.lang || "en"),
    n_stage: 0, n_reg: false, n_complete: false,
    registeredAt: now(), calledAt: 0, consultStartAt: 0, consultEndAt: 0, etaStart: 0, etaEnd: 0, etaConfidence: 0,
    createdAt: now(), updatedAt: now(), expiresAt: session.expiresAt
  };
  /* ABDM Scan and Share (functions/_wardsynq/abdm-share.js): the ABDM-verified profile the patient shared rides the
   * ticket sealed like the name, so the desk can register them pre-filled. abdmShareOrg is the lookup key. */
  if (body.abdmShare && typeof body.abdmShare === "object") {
    f.abdmShareOrg = String(session.hospitalId || "");
    f.encShare = await encPHI(env, JSON.stringify(body.abdmShare));
  }
  const td = await tokenDepartment(env, session, body, org);
  // The ticket carries the resolved department's id and its CURRENT name; the name is display only.
  if (td.department) { f.departmentId = td.department.id; f.department = td.department.name; }
  if (prio) { f.priority = prio.priority; f.priorityReason = prio.reason; }
  if (tele) Object.assign(f, teleFields(tele, actor));
  if (body.offlineToken) await commitOfflineTicket(env, session, f, id, body);
  else await allocateToken(env, session, f, id, td.cfg, td.department, td.unmatched);
  await qAudit(env, { hospitalId: session.hospitalId, ticketId: id, actor, action: "register", meta: f.visitType + (f.teleconsult ? " video consent:" + f.teleConsentBy : "") + " token:" + f.token + (prio ? " priority:" + prio.reason + (prio.note ? " (" + prio.note.slice(0, 60) + ")" : "") : "") });
  const queued = await recompute(env, session);
  const ticket = withId(id, f);
  // The estimate recompute just gave this ticket: the registration SMS template names a time.
  const mine = (queued || []).find((x) => x.id === id);
  if (mine) ticket.etaStart = mine.etaStart;
  try { await notifyTicket(env, session, ticket, "registered", {}); } catch (e) {}   // best-effort SMS/WhatsApp
  return ticket;
}

// ---- explicit status change (call / no_show / cancel / investigation / followup / complete / start) --
export async function setStatus(env, session, ticketId, to, actor) {
  const t = await getTicket(env, ticketId);
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  const from = t.status;
  // D13: out of no_show only through recallNoShow, which carries the reason, the capability and the window.
  if (from === "no_show") throw Object.assign(new Error("use_recall"), { status: 400, detail: "A no-show is brought back with Recall, which records why." });
  if (!canTransition(from, to)) throw Object.assign(new Error("bad_transition"), { status: 400, detail: from + "->" + to });
  const patch = { status: to, updatedAt: now() };
  const sessPatch = {};
  if (to === "no_show") patch.noShowAt = now();   // starts the recall window
  if (to === "called" && !t.calledAt) patch.calledAt = now();
  if (to === "in_consultation") { patch.consultStartAt = now(); if (!t.calledAt) patch.calledAt = now(); sessPatch.currentTicketId = ticketId; }
  // Send back to the waiting hall, or out to diagnostics ("Send for Tests" mid-consult): free the room,
  // drop the partial-consult timer so it is not counted, and (for waiting) re-queue the patient
  // (recompute reassigns position/ETA). A patient at diagnostics is out of the room queue entirely, so the
  // doctor can call the next patient; "Tests Done" returns them with priority.
  if (from === "in_consultation" && (to === "waiting" || to === "at_diagnostics")) { patch.consultStartAt = 0; patch.calledAt = 0; if (session.currentTicketId === ticketId) sessPatch.currentTicketId = ""; }
  let learn = null;
  if (from === "in_consultation" && (to === "completed" || to === "investigation" || to === "followup" || to === "cancelled")) {
    patch.consultEndAt = now();
    if (session.currentTicketId === ticketId) sessPatch.currentTicketId = "";
    if (t.consultStartAt) learn = Math.max(0.5, (now() - t.consultStartAt) / 60000);
  }
  // Privacy: at visit end the patient link must die. Bumping tokenVer makes every outstanding token fail
  // verifyTicketToken, so a shared/forwarded link stops resolving the moment the visit closes.
  if (isTerminal(to)) patch.tokenVer = (t.tokenVer || 1) + 1;
  const writes = [wUpdate(env, "q_tickets/" + ticketId, patch)];
  if (Object.keys(sessPatch).length) { sessPatch.updatedAt = now(); writes.push(wUpdate(env, "q_sessions/" + session.id, sessPatch)); Object.assign(session, sessPatch); }
  if (learn != null && (await getConfig(env, session.doctorUid)).etaLearning) { const s2 = updateStats(await getStats(env, session.doctorUid), learn, t.visitType); writes.push(wUpdate(env, "q_stats/" + sanitize(session.doctorUid), { data: JSON.stringify(s2), updatedAt: now() })); }
  await fsCommit(env, writes);
  await qAudit(env, { hospitalId: session.hospitalId, ticketId, actor, action: to, meta: from });
  if (to === "completed") { try { await notifyTicket(env, session, Object.assign({}, t, patch), "complete", {}); } catch (e) {} }
  return recompute(env, session);
}

/* ---- D13: recall a no-show with the SAME token ------------------------------------------------------
 * The patient heard their number, was not there, and has now arrived. They go back to waiting (or straight
 * to called) keeping the token, at the head of their own priority band (an emergency still comes first,
 * and their priority is unchanged). A reason is mandatory. The ticket change and its audit row (who, when,
 * why) are ONE commit guarded on the ticket being unchanged since it was read, so two desks recalling at
 * once cannot both succeed and a recall without its audit row cannot exist. */
export async function recallNoShow(env, session, ticketId, opts, actor) {
  opts = opts || {};
  const reason = String(opts.reason || "").trim().slice(0, 180);
  const to = opts.to === "called" ? "called" : "waiting";
  if (reason.length < 3) throw Object.assign(new Error("reason_required"), { status: 400, detail: "Say why the patient is recalled." });
  const d = await fsGet(env, "q_tickets/" + ticketId);
  const t = d ? withId(ticketId, d.fields) : null;
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  const why = recallRefusal(t, session, now());
  if (why) throw Object.assign(new Error(why), { status: 409 });
  const band = orderQueue(await listTickets(env, session.id)).filter((x) => (x.priority || 0) === (t.priority || 0));
  const head = band.length ? Math.min.apply(null, band.map((x) => (x.seq != null && isFinite(x.seq) ? x.seq : x.registeredAt || 0))) : (t.registeredAt || now());
  const patch = { status: to, seq: head - 1000, calledAt: to === "called" ? now() : 0, recalledAt: now(), recallCount: (t.recallCount || 0) + 1, updatedAt: now() };
  // The audit meta holds 200 characters; the reason is shortened to fit rather than cutting the JSON.
  let meta, r = reason;
  do { meta = JSON.stringify({ to, reason: r, noShowAt: t.noShowAt, token: t.token || "" }); r = r.slice(0, -10); } while (meta.length > 200);
  const ev = { ts: now(), hospitalId: session.hospitalId || "", ticketId, actor: String(actor || ""), action: "recall_no_show", meta };
  // G3: the recall and its hash-chained audit row in one commit; the ticket guard's refusal comes back as precondition.
  try { await appendOrgAudit(env, ev, [wUpdate(env, "q_tickets/" + ticketId, patch, { updateTime: d.updateTime })]); }
  catch (e) { if (e && e.code === "precondition") throw Object.assign(new Error("ticket_changed"), { status: 409, detail: "This patient changed while you were recalling them. Reload and try again." }); throw e; }
  await liveBump(env, session.hospitalId);
  return recompute(env, session);
}
// The no-shows still inside their recall window, for the desk's and the doctor's "Recall no-shows" list.
export async function recallableNoShows(env, session) {
  const at = now();
  return (await listTickets(env, session.id)).filter((t) => !recallRefusal(t, session, at))
    .map((t) => Object.assign(t, { recallableUntil: Math.min(t.noShowAt + NO_SHOW_RECALL_MS, session.expiresAt || Infinity) }));
}

// DPDP erasure: kill the patient link (bump ver) AND wipe the encrypted name/mobile at rest. Used for an
// explicit "remove/forget" and by discharge. Audit records the action, never the data.
export async function revokeTicket(env, session, ticketId, actor) {
  const t = await getTicket(env, ticketId);
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  // SEC-12: revoking the ticket stops its clinical timeline link too, in the same commit.
  const tl = await fsGet(env, "q_timeline/" + ticketId);
  const tlStop = tl ? [wUpdate(env, "q_timeline/" + ticketId, { tokenVer: (Number(tl.fields.tokenVer) || 1) + 1, token: "", updatedAt: now() })] : [];
  await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, { tokenVer: (t.tokenVer || 1) + 1, encName: "", encMobile: "", updatedAt: now() }), ...tlStop]);
  await qAudit(env, { hospitalId: session.hospitalId, ticketId, actor, action: "revoke", meta: "erase" });
  return { ok: true };
}
/* Correct the mobile on a live ticket. The old number holds a signed live link, so tokenVer moves in
 * the same guarded commit and nothing is ever sent to the old number. Audit holds only last 4 digits.
 * No existing helper updates the patient master safely for a ticket (registerPatient mints a new
 * record and a shared-number index can name another patient), so this changes the ticket only. */
export async function updateTicketContact(env, session, ticketId, rawMobile, actor) {
  const orgDoc = await fsGet(env, "q_orgs/" + sanitize(session.hospitalId)).catch(() => null);
  const mobile = normalizePhone(rawMobile, orgDoc && orgDoc.fields && orgDoc.fields.region);
  if (!mobile) throw Object.assign(new Error("invalid_mobile"), { status: 422, detail: "Enter a valid mobile number, as at registration." });
  const d = await fsGet(env, "q_tickets/" + ticketId);
  const t = d ? withId(ticketId, d.fields) : null;
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  if (isTerminal(t.status)) throw Object.assign(new Error("visit_finished"), { status: 409, detail: "This visit has finished, so its mobile number cannot be changed." });
  const oldMobile = await decPHI(env, t.encMobile).catch(() => "");
  if (oldMobile === mobile) { const back = await getTicket(env, ticketId); if (back) return back; }
  const patch = { encMobile: await encPHI(env, mobile), tokenVer: (t.tokenVer || 1) + 1, updatedAt: now() };
  const last4 = (x) => String(x || "").replace(/\D/g, "").slice(-4);
  const ev = { ts: now(), hospitalId: session.hospitalId || "", ticketId, actor: String(actor || ""), action: "ticket_contact", meta: JSON.stringify({ oldLast4: last4(oldMobile), newLast4: last4(mobile) }) };
  try { await appendOrgAudit(env, ev, [wUpdate(env, "q_tickets/" + ticketId, patch, { updateTime: d.updateTime })]); }
  catch (e) { if (e && e.code === "precondition") throw Object.assign(new Error("ticket_changed"), { status: 409, detail: "This patient changed while you were saving. Reload and try again." }); throw e; }
  await liveBump(env, session.hospitalId);
  const back = await getTicket(env, ticketId);
  const readMobile = back ? await decPHI(env, back.encMobile).catch(() => "") : "";
  if (!back || readMobile !== mobile || back.tokenVer !== patch.tokenVer) throw Object.assign(new Error("not_saved"), { status: 502, detail: "The new number did not read back as saved. Check before relying on it." });
  return back;
}

/* Resend the message fitting the ticket now, through notifyTicket (WhatsApp first, SMS fallback,
 * meter and masked audit unchanged). The slot is claimed first with a guarded write: 1 per 60
 * seconds, 3 per visit, so two desks cannot both send. A provider attempt counts as a slot. */
export async function resendTicketMessage(env, session, ticketId, actor) {
  const d = await fsGet(env, "q_tickets/" + ticketId);
  const t = d ? withId(ticketId, d.fields) : null;
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  const event = resendEvent(t);
  if (!event) throw Object.assign(new Error("no_resend_message"), { status: 409, detail: "There is no queue message to send again for this patient's current state." });
  const count = Number(t.n_resendCount) || 0, last = Number(t.n_resendAt) || 0, at = now();
  if (count >= 3) return { state: "limit_reached", reason: "resend_limit", event, resendCount: count, retryAfterSeconds: 0 };
  if (last && at - last < 60000) return { state: "limit_reached", reason: "resend_limit", event, resendCount: count, retryAfterSeconds: Math.ceil((60000 - (at - last)) / 1000) };
  const mobile = await decPHI(env, t.encMobile).catch(() => "");
  if (!mobile) return { state: "failed", reason: "no_phone", event, resendCount: count };
  if (!resendConfigured(env, session, t, event)) return { state: "not_configured", reason: "not_configured", event, resendCount: count };
  const patch = { n_resendCount: count + 1, n_resendAt: at, updatedAt: at };
  try { await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, patch, { updateTime: d.updateTime })]); }
  catch (e) { if (e && e.code === "precondition") return { state: "limit_reached", reason: "resend_limit", event, resendCount: count, retryAfterSeconds: 60 }; throw e; }
  const updated = Object.assign({}, t, patch);
  const res = await notifyTicket(env, session, updated, event, { force: true, ahead: Math.max(0, (t.position || 1) - 1) });
  const back = await getTicket(env, ticketId).catch(() => updated);
  if (res && res.ok) return { state: "sent", event, channel: res.channel || "", resendCount: count + 1, ticket: back || updated };
  if (res && res.skipped && res.reason === "not_configured") return { state: "not_configured", reason: "not_configured", event, resendCount: count + 1, ticket: back || updated };
  return { state: "failed", reason: (res && res.reason) || "send_failed", event, channel: (res && res.channel) || "", resendCount: count + 1, ticket: back || updated };
}

/* Plan item 12: every priority change carries a reason from the rule list, the reason sets the level, and
 * the change and its hash-chained audit row (who, when, from, to, why) are ONE commit guarded on the
 * ticket being unchanged since it was read. `opts` = { reason, note }. */
export async function setPriority(env, session, ticketId, opts, actor) {
  const rule = priorityRule(opts && opts.reason, opts && opts.note);
  if (!rule) throw Object.assign(new Error("reason_required"), { status: 400, detail: "Pick why this patient's priority changes." });
  const d = await fsGet(env, "q_tickets/" + ticketId);
  const t = d ? withId(ticketId, d.fields) : null;
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  const meta = JSON.stringify({ from: t.priority || 0, to: rule.priority, reason: rule.reason, note: rule.note });
  const ev = { ts: now(), hospitalId: session.hospitalId || "", ticketId, actor: String(actor || ""), action: "priority", meta };
  const patch = { priority: rule.priority, priorityReason: rule.priority ? rule.reason : "", updatedAt: now() };
  try { await appendOrgAudit(env, ev, [wUpdate(env, "q_tickets/" + ticketId, patch, { updateTime: d.updateTime })]); }
  catch (e) { if (e && e.code === "precondition") throw Object.assign(new Error("ticket_changed"), { status: 409, detail: "This patient changed while you were setting priority. Reload and try again." }); throw e; }
  await liveBump(env, session.hospitalId);
  return recompute(env, session);
}

// ---- staff manual reorder (move up/down/to-#1) with a MANDATORY reason -> full audit trail --------
// Anti-misuse: no reorder without a category or reason, and every move records who/when/from->to/why.
// Only queued (registered/waiting/called) patients can be reordered; the pure reorderSeq keeps
// emergencies on top. `opts` = { toIndex, reason, category }.
export async function moveTicket(env, session, ticketId, opts, actor) {
  opts = opts || {};
  const reason = String(opts.reason || "").slice(0, 180);
  const category = String(opts.category || "").slice(0, 40);
  if (!category && !reason) throw Object.assign(new Error("reason_required"), { status: 400 });
  const t = await getTicket(env, ticketId);
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  if (!isQueued(t.status)) throw Object.assign(new Error("not_queued"), { status: 400, detail: t.status });
  const ordered = orderQueue(await listTickets(env, session.id));
  const fromPos = ordered.findIndex((x) => x.id === ticketId) + 1;
  const toIndex = Math.max(0, Number(opts.toIndex) | 0);
  const r = reorderSeq(ordered, ticketId, toIndex);
  if (!r) return recompute(env, session);   // no-op move (already there / invalid)
  await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, { seq: r.seq, updatedAt: now() })]);
  await qAudit(env, { hospitalId: session.hospitalId, ticketId, actor, action: "move",
    meta: JSON.stringify({ from: fromPos, to: toIndex + 1, category: category, reason: reason }) });
  return recompute(env, session);
}

// ---- assign / transfer a patient to (a different) doctor's OPD queue for the same day -------------
// The front desk assigns each auto-fetched / walk-in patient to one of the doctors (by doctorUid). The
// ticket is re-parented to the target doctor's session (same hospital+date), its manual seq reset to
// arrival order, status reset to registered. Both queues reflow. Audited from->to doctor.
export async function assignTicket(env, fromSession, ticketId, toDoctorUid, opts, actor) {
  opts = opts || {};
  const t = await getTicket(env, ticketId);
  if (!t || t.sessionId !== fromSession.id) throw Object.assign(new Error("not_found"), { status: 404 });
  if (!isQueued(t.status)) throw Object.assign(new Error("not_queued"), { status: 400, detail: t.status });
  const target = await getOrCreateSession(env, { hospitalId: fromSession.hospitalId, doctorUid: String(toDoctorUid),
    department: opts.department || fromSession.department, date: fromSession.date, source: "assign" });
  if (target.id === fromSession.id) return recompute(env, fromSession);   // same doctor -> no-op
  await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, { sessionId: target.id, seq: (t.registeredAt || now()),
    status: "registered", position: 0, updatedAt: now(), expiresAt: target.expiresAt })]);
  await qAudit(env, { hospitalId: fromSession.hospitalId, ticketId, actor, action: "assign",
    meta: JSON.stringify({ fromDoctor: fromSession.doctorUid, toDoctor: String(toDoctorUid), reason: String(opts.reason || "").slice(0, 120) }) });
  await recompute(env, fromSession);   // reflow the old queue
  return recompute(env, target);       // and the target queue
}

// ---- audit timeline: decode q_events for a session's tickets (newest first). NO PHI (ticketId +
// masked mrnLast4 only). `meta` for move/assign is JSON; left as-is for the client to render. --------
/* q_events rows carry no session field (_q_audit_chain.js eventFields: ts, hospitalId, ticketId, actor, action, meta),
 * so each ticket's events are asked for by hospitalId AND ticketId, every page. It used to read the hospital's first
 * 500 events of all kinds and filter, so once a hospital passed 500 events every timeline came back empty.
 * ponytail: one query per ticket, EVENT_BATCH at a time; a session field on the chain row is the upgrade if a large
 * session makes this slow. More than LIST_CAP events on one ticket throws rather than show part of its history. */
const EVENT_BATCH = 10;
export async function auditTimeline(env, session, limit) {
  const tickets = await listTickets(env, session.id);
  const byId = {}; tickets.forEach((t) => (byId[t.id] = t));
  const rows = [];
  for (let i = 0; i < tickets.length; i += EVENT_BATCH) {
    const pages = await Promise.all(tickets.slice(i, i + EVENT_BATCH).map((t) =>
      readAllOrThrow(env, "q_events", [{ field: "hospitalId", value: session.hospitalId }, { field: "ticketId", value: t.id }], LIST_CAP, "events_too_many")));
    pages.forEach((p) => rows.push(...p));
  }
  return rows
    .map((r) => withId(r.id, r.fields))
    .filter((e) => e.ticketId && byId[e.ticketId] && e.hospitalId === session.hospitalId)
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .slice(0, Math.max(1, Math.min(200, Number(limit) || 100)))
    .map((e) => ({ ts: e.ts, actor: e.actor, action: e.action, meta: e.meta,
      mrnLast4: (byId[e.ticketId] && byId[e.ticketId].mrnLast4) || "" }));
}

// ---- staff role mapping (employeeId -> role) : owner-managed, server-side RBAC source of truth -----
// A recognised login with NO q_staff record resolves to least-privilege "viewer" (see _queue_roles).
export async function getStaff(env, employeeId) {
  const id = sanitize(employeeId); if (!id) return null;
  try { const d = await fsGet(env, "q_staff/" + id); return d ? withId(id, d.fields) : null; } catch (e) { return null; }
}
export async function setStaff(env, employeeId, patch, actor) {
  const id = sanitize(employeeId); patch = patch || {};
  if (patch.role && !isRole(patch.role)) throw Object.assign(new Error("bad_role"), { status: 400, detail: patch.role });
  const cur = (await getStaff(env, employeeId)) || {};
  const f = {
    employeeId: String(employeeId), role: patch.role || cur.role || "viewer",
    name: patch.name != null ? String(patch.name).slice(0, 80) : (cur.name || ""),
    doctors: Array.isArray(patch.doctors) ? patch.doctors.map(String) : (cur.doctors || []),
    hospitalId: patch.hospitalId || cur.hospitalId || "", updatedAt: now()
  };
  await fsCommit(env, [wUpdate(env, "q_staff/" + id, f)]);
  await qAudit(env, { hospitalId: f.hospitalId, ticketId: "", actor, action: "staff:set", meta: String(employeeId) + ":" + f.role });
  return withId(id, f);
}
export async function removeStaff(env, employeeId, actor) {
  const id = sanitize(employeeId); if (!id) return { ok: true };
  await fsCommit(env, [wUpdate(env, "q_staff/" + id, { role: "viewer", removedAt: now() })]);   // demote, don't hard-delete (audit trail)
  await qAudit(env, { hospitalId: "", ticketId: "", actor, action: "staff:remove", meta: String(employeeId) });
  return { ok: true };
}
export async function listStaff(env, hospitalId) {
  const rows = await readAllOrThrow(env, "q_staff", hospitalId ? { field: "hospitalId", value: hospitalId } : null, LIST_CAP, "staff_too_many");
  return rows.map((r) => withId(r.id, r.fields)).filter((s) => s.removedAt == null);
}
// ---- sessions for a hospital+day (the multi-doctor front-desk board) -------------------------------
export async function listSessions(env, hospitalId, date) {
  // By hospital AND day (both equality): the hospital's whole history used to fill the 200 first, so today's board went empty.
  const where = [{ field: "hospitalId", value: hospitalId }, ...(date ? [{ field: "date", value: date }] : [])];
  const rows = await readAllOrThrow(env, "q_sessions", where, LIST_CAP, "sessions_too_many");
  return rows.map((r) => withId(r.id, r.fields)).filter((s) => !date || s.date === date);
}
// Call the next queued patient (used by slide-to-checkout: close one -> call the next). No-op if none
// waiting or one is already called/consulting.
export async function callNext(env, session, actor) {
  const tickets = await listTickets(env, session.id);
  const next = orderQueue(tickets)[0];
  if (next && next.status !== "called" && next.status !== "in_consultation") return setStatus(env, session, next.id, "called", actor);
  return tickets;
}

// ---- OPD platform runtime: unassigned pool + assign-to-room (Phase 4) ---------------------------
// BRIDGE: a room's queue is its RESOLVED doctor's existing session (so the doctor app + legacy queue are
// untouched). Only the pool is a new, doctor-less holding session (doctorUid = POOL_DOCTOR). Assigning a
// pool patient to a room = re-parent the ticket to the room-doctor's session — the proven mechanism.
export const POOL_DOCTOR = "__pool__";
export const opdDate = (d) => { if (d) return String(d); try { return new Date(now() + 19800000).toISOString().slice(0, 10); } catch (e) { return ""; } }; // IST day

export async function getOrCreatePoolSession(env, org, date) {
  return getOrCreateSession(env, { hospitalId: org.id, doctorUid: POOL_DOCTOR, department: "", date: opdDate(date), source: "pool", doctorName: "Unassigned" });
}
// Register an unassigned (department-level) patient into the central pool.
export async function addToPool(env, org, body, actor, tele) {
  const pool = await getOrCreatePoolSession(env, org, body && body.date);
  return addTicket(env, pool, body || {}, actor, org, tele);
}
/* Make a registered visit a video visit. The consent (who gave it, who took it) and its audit row are ONE commit,
 * guarded on the ticket being unchanged since it was read. Already a video visit: returned unchanged, so a double tap
 * mints no second room. Refused once the visit has ended. */
export async function makeTeleconsult(env, session, ticketId, tele, actor) {
  const d = await fsGet(env, "q_tickets/" + ticketId);
  const t = d ? withId(ticketId, d.fields) : null;
  if (!t || t.sessionId !== session.id) throw Object.assign(new Error("not_found"), { status: 404 });
  if (t.teleconsult) return t;
  const patch = Object.assign(teleFields(tele, actor), { updatedAt: now() });
  if (!joinState(Object.assign({}, t, patch)).live) throw Object.assign(new Error("visit_closed"), { status: 409, detail: "This visit has ended, so it cannot become a video visit." });
  const ev = { ts: now(), hospitalId: session.hospitalId || "", ticketId, actor: String(actor || ""), action: "tele_consent", meta: "given by " + patch.teleConsentBy };
  try { await appendOrgAudit(env, ev, [wUpdate(env, "q_tickets/" + ticketId, patch, { updateTime: d.updateTime })]); }
  catch (e) { if (e && e.code === "precondition") throw Object.assign(new Error("ticket_changed"), { status: 409, detail: "This patient changed while you were saving. Reload and try again." }); throw e; }
  await liveBump(env, session.hospitalId);
  return Object.assign({}, t, patch);
}
// The session backing a room = its resolved doctor's session (roomId stamped for the board label).
export async function getOrCreateRoomSession(env, org, room, date, doctorName) {
  const doctorUid = resolveRoomDoctor(room);
  if (!doctorUid) return null;   // temporarily-unassigned room has no queue to route into
  /* department "" ON PURPOSE. The session id is built from the department, and until 2026-09-14 a room's
   * department always read as "" (M.room dropped it). Now that rooms carry their department name, passing
   * it here would move every departmental room onto a NEW session id mid-day and strand the tickets
   * already in the old one. The room's department reaches tickets through roomId -> room.departmentId. */
  const s = await getOrCreateSession(env, { hospitalId: org.id, doctorUid: doctorUid, department: "", date: opdDate(date), source: "room", doctorName: doctorName || "" });
  if (s.roomId !== room.id) { try { await fsCommit(env, [wUpdate(env, "q_sessions/" + s.id, { roomId: room.id, updatedAt: now() })]); s.roomId = room.id; } catch (e) {} }
  return s;
}
// Nurse assigns a (pool or any) ticket to a room. Re-parents to the room-doctor's session, sets roomId,
// resets to registered at arrival order (or front if priority), audits from->to, reflows both queues.
export async function assignToRoom(env, org, ticketId, room, opts, actor) {
  opts = opts || {};
  if (opts.priorityReason && !priorityRule(opts.priorityReason, opts.reason)) throw Object.assign(new Error("reason_required"), { status: 400, detail: "Say why this patient goes ahead of the queue." });
  const t = await getTicket(env, ticketId);
  if (!t) throw Object.assign(new Error("not_found"), { status: 404 });
  if (t.hospitalId && String(t.hospitalId) !== String(org.id)) throw Object.assign(new Error("cross_org"), { status: 403 });
  const doctorUid = resolveRoomDoctor(room, opts);
  if (!doctorUid) throw Object.assign(new Error("room_unassigned"), { status: 400 });
  const target = await getOrCreateRoomSession(env, org, room, opts.date, opts.doctorName);
  const fromSessionId = t.sessionId;
  /* A ticket moved into another department's room shows that department from now on, and KEEPS its token:
   * the patient has already heard that number, and the counter it came from is not reopened. */
  await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, {
    sessionId: target.id, roomId: room.id, department: room.department || t.department || "", departmentId: room.departmentId || t.departmentId || "",
    status: "registered", position: 0, seq: (t.registeredAt || now()), updatedAt: now(), expiresAt: target.expiresAt
  })]);
  if (opts.priorityReason) await setPriority(env, target, ticketId, { reason: opts.priorityReason, note: opts.reason }, actor);   // priority -> front, with its reason on the audit row
  await qAudit(env, { hospitalId: org.id, ticketId: ticketId, actor: actor, action: "assign_room", meta: JSON.stringify({ room: room.id, doctor: doctorUid, reason: String(opts.reason || "").slice(0, 120) }) });
  if (fromSessionId && fromSessionId !== target.id) { const src = await getSession(env, fromSessionId); if (src) await recompute(env, src); }
  return recompute(env, target);
}

// "Next Patient": finish the current consult (with learning), start the next ordered ticket. Bespoke
// (compound) op — stamps call+start together, which is how a real OPD "next" works.
export async function advance(env, session, actor) {
  let tickets = await listTickets(env, session.id);
  const cur = tickets.find((t) => t.id === session.currentTicketId && t.status === "in_consultation");
  if (cur) { await setStatus(env, session, cur.id, "completed", actor); tickets = await listTickets(env, session.id); }
  const next = orderQueue(tickets)[0];
  if (next) await setStatus(env, session, next.id, "in_consultation", actor);
  return listTickets(env, session.id);
}

export async function setSessionStatus(env, session, patch, actor) {
  const f = { updatedAt: now() };
  if (patch.status && ["active", "paused", "finished"].indexOf(patch.status) >= 0) f.status = patch.status;
  if (patch.doctorStatus && ["consulting", "break", "emergency", "procedure", "meeting", "finished"].indexOf(patch.doctorStatus) >= 0) f.doctorStatus = patch.doctorStatus;
  await fsCommit(env, [wUpdate(env, "q_sessions/" + session.id, f)]);
  Object.assign(session, f);
  await qAudit(env, { hospitalId: session.hospitalId, ticketId: "", actor, action: "session:" + (f.status || f.doctorStatus || "update"), meta: "" });
  return session;
}

// ---- patient link + PHI-free portal -------------------------------------------------------
export function linkFor(env, ticket) {
  const base = (env && env.QUEUE_LINK_BASE) || "https://stewardmd.in";
  return mintTicketToken(env, ticket.id, ticket.expiresAt || endOfDayMs(ticket.date), ticket.tokenVer || 1)
    .then((tok) => ({ token: tok, url: base.replace(/\/+$/, "") + "/queue?t=" + tok }));
}
// Verify a patient token → PHI-FREE snapshot. Never returns name/MRN/phone.
export async function portalContext(env, token) {
  const id = ticketIdFromToken(token);
  if (!id) return { ok: false, error: "invalid_link" };
  const t = await getTicket(env, id);
  if (!t) return { ok: false, error: "invalid_link" };
  const v = await verifyTicketToken(env, token, t.tokenVer || 1);
  if (!v.ok) return { ok: false, error: v.reason === "expired" ? "link_expired" : "invalid_link" };
  const session = await getSession(env, t.sessionId);
  const tickets = await listTickets(env, t.sessionId);
  const ordered = orderQueue(tickets);
  const idx = ordered.findIndex((x) => x.id === id);
  const ahead = idx < 0 ? 0 : idx;                     // people ahead (0 = you're next / being seen)
  await qAudit(env, { hospitalId: t.hospitalId, ticketId: id, actor: "patient", action: "portal_view", meta: "" });
  const brand = (await brandingFor(env, t.hospitalId)) || {};   // Pro white-label; empty -> StewardMD default on the client
  return {
    ok: true,
    clinicLogo: brand.clinicLogo || "", clinicName: brand.clinicName || "",
    department: session ? session.department : "", doctorName: session ? session.doctorName : "", doctorStatus: session ? session.doctorStatus : "consulting",
    status: t.status, position: idx < 0 ? 0 : idx + 1, ahead: ahead, token: t.token || "",
    etaStart: t.etaStart || 0, etaEnd: t.etaEnd || 0, confidence: t.etaConfidence || 0,
    journey: { registeredAt: t.registeredAt || 0, calledAt: t.calledAt || 0, consultStartAt: t.consultStartAt || 0, done: isTerminal(t.status) },
    lastUpdated: now()
  };
}

// ---- append-only audit (PHI-free; fixed field allow-list) ---------------------------------
// G3: each row is hash-chained per hospital (_q_audit_chain.js). Still best-effort; never blocks the action.
export async function qAudit(env, ev) {
  await writeOrgAudit(env, { ...ev, ts: now() });
  await liveBump(env, ev && ev.hospitalId);
}
/* Plan item 16: the live boards. Every queue change is audited, so the audit is where the hospital's revision stamp
 * moves: q_live/<hospital> { rev }. The /live stream watches that one small document and tells the boards to
 * refresh, instead of each board re-reading every room every few seconds. It holds a time, never a patient.
 * Best-effort: a stamp that failed to move costs a board one slow-poll interval, never a change. */
export function liveWrite(env, hospitalId) { return wUpdate(env, "q_live/" + sanitize(hospitalId), { rev: now(), hospitalId: String(hospitalId) }); }
export async function liveBump(env, hospitalId) {
  if (!hospitalId) return;
  try { await fsCommit(env, [liveWrite(env, hospitalId)]); } catch (e) {}
}
export async function liveRev(env, hospitalId) {
  const d = await fsGet(env, "q_live/" + sanitize(hospitalId));
  return (d && d.fields && Number(d.fields.rev)) || 0;
}

// ---- ABDM Scan and Share: the tokens issued to shared profiles, and their registration ---------------
/** Tickets issued to an ABDM profile share at this hospital that have not expired, newest first. */
export async function listShareTickets(env, orgId) {
  if (!orgId) return [];
  const rows = await readAllOrThrow(env, "q_tickets", { field: "abdmShareOrg", value: String(orgId) }, LIST_CAP, "share_tickets_too_many");
  const t = now();
  return (rows || []).map((r) => withId(r.id, r.fields)).filter((x) => !x.expiresAt || x.expiresAt > t)
    .sort((a, b) => (b.registeredAt || 0) - (a.registeredAt || 0));
}
/** The desk registered a shared profile as MR `mrn`: the ticket carries the number, the sealed profile is dropped
 *  (the register now holds it), and the act is audited. Refuses a ticket of another hospital or one never shared. */
export async function attachShareRegistration(env, org, ticketId, mrn, actor) {
  const t = await getTicket(env, ticketId);
  if (!t || t.abdmShareOrg !== String(org.id)) throw Object.assign(new Error("not_found"), { status: 404 });
  if (t.ghisPatientId) throw Object.assign(new Error("already_registered"), { status: 409, mrn: t.ghisPatientId });
  const m = String(mrn || "").trim();
  if (!m) throw Object.assign(new Error("mrn_required"), { status: 422 });
  await fsCommit(env, [wUpdate(env, "q_tickets/" + ticketId, { ghisPatientId: m, mrnLast4: m.replace(/\D/g, "").slice(-4), encShare: "", shareRegisteredAt: now(), updatedAt: now() })]);
  await qAudit(env, { hospitalId: org.id, ticketId, actor, action: "abdm_share_registered", meta: "" });
  return Object.assign({}, t, { ghisPatientId: m, encShare: "" });
}

// ---- ABDM: the mobile to send a link OTP to ------------------------------------------------------
// ABDM sends a pseudonymous patient reference, never a phone number, so the number is ours to find. The
// most recent ticket for this MR# carries it under encPHI, which is the same number the queue already
// texts. Returned for ONE send; never stored, never logged, never audited.
//
// Asked for by MR# AND hospital, every page (it read 50 tickets of the MR# and could miss the newest number); the org is
// still checked in JS - it MUST be: another hospital's ticket for a colliding MR# would be somebody else's phone number.
export async function findMobileByPatientId(env, hospitalId, patientId) {
  if (!hospitalId || !patientId) return null;
  const rows = await readAllOrThrow(env, "q_tickets", [{ field: "ghisPatientId", value: String(patientId) }, { field: "hospitalId", value: hospitalId }], LIST_CAP, "tickets_too_many");
  const mine = (rows || []).filter((r) => r.fields && r.fields.hospitalId === hospitalId)
    .sort((a, b) => (b.fields.registeredAt || 0) - (a.fields.registeredAt || 0));
  for (const r of mine) {
    const mobile = await decPHI(env, r.fields.encMobile);
    if (mobile) return mobile;     // the newest ticket that actually has a number on it
  }
  return null;
}
