/* functions/_wardsynq/deterioration-alerts.js — a deteriorating patient is told to somebody, once.
 *
 * Before this a NEWS2 of 9 and a positive sepsis screen were numbers on a screen: nobody was told unless
 * somebody opened the chart. Both now open the SAME loop a critical result opens (critical-results.js):
 * the same recipients by level, the same push, the same acknowledgement with a sentence saying what was
 * done, the same escalation on the tick and the same board. `kind` on the loop says which it is.
 *
 * THRESHOLDS: Royal College of Physicians, National Early Warning Score (NEWS) 2, 2017 (RCP Chart 2,
 * thresholds and triggers). NEEDS CLINICIAN SIGN-OFF at each hospital before it is relied on.
 *   emergency  aggregate 7 or more                       (the module's "high" band)
 *   urgent     3 in any single parameter, below 7        (its "low-medium" band, or "medium" with a 3)
 * An aggregate of 5 or 6 with no single 3 is shown and not paged; the RCP calls for an urgent review there
 * too, so paging it is one line in tierOf() for the clinical lead to decide.
 * The sepsis screen is sepsisScreen() in icu-care.js, unchanged.
 *
 * ONE EPISODE, ONE ALERT. After an alert, the same patient is alerted again only when the score rises
 * further: a higher tier, above the last alerted total once at 7 or more, or 2 or more above the lowest
 * complete score since (the "significant rise" of trendOf() in wardsynq-deterioration.js). A gap of more
 * than 12 hours between complete scores (the longest NEWS2 monitoring interval) is a new episode.
 *
 * AN INCOMPLETE SCORE IS NEVER PAGED and never called a score: the screen says what is missing. A child is
 * scored by PEWS and a pregnant or postpartum woman by MEOWS, neither of which is paged from here, and the
 * screen says that too.
 *
 * WRITTEN BY THE SYSTEM, after the observation is already on the record, so an alert never depends on the
 * role of the person who charted it. The loop is written BEFORE anyone is told: two charts saved together
 * race for one loop id and one of them loses, so nobody is paged twice, and a crash after the write leaves an
 * open loop the escalation tick still picks up.
 *
 * NOTHING PATIENT-IDENTIFYING IN THE PUSH: push-alerts.js thinPayload, a fixed title, ward and bed.
 */

import { news2 } from "../../wardsynq/wardsynq-deterioration.js";
import { CriticalResultLoop } from "./critical-results.js";
import { VersionConflictError } from "./repository.js";
import { dispatchLevel } from "./push-alerts.js";
import { sepsisScreen, worstLactate, TYPE as ICU_TYPE } from "./icu-care.js";

const str = (v) => (v == null ? "" : String(v).trim());
const LOOP = "CriticalResultLoop";
const NEWS2_URGENT_PARAMETER = 3;                 // RCP 2017: 3 in any single parameter. Needs clinician sign-off.
const SIGNIFICANT_RISE = 2;                       // trendOf() in wardsynq-deterioration.js
const EPISODE_GAP_MS = 12 * 3600e3;               // RCP 2017: longest routine monitoring interval
const SEPSIS_REPEAT_MS = 4 * 3600e3;              // icu-care.js sepsis screen window
const TIER_RANK = Object.freeze({ urgent: 1, emergency: 2 });
const LACTATE = "2524-7";
const WEIGHT = "29463-7";
const ACTOR = "system:deterioration";

const timeOf = (o) => Date.parse(str((o && o.meta && o.meta.effectiveAt) || (o && o.effectiveAt) || (o && o.meta && o.meta.recordedAt)));
const iso = (ms) => new Date(ms).toISOString();
const isDeteriorationLoop = (l) => !!(l && (l.kind === "deterioration" || l.kind === "sepsis"));

/** PURE. Whether a COMPLETE score asks for somebody now: "emergency", "urgent" or null. */
function tierOf(score) {
  if (!score || score.scorable !== true || score.total == null) return null;
  if (score.risk === "high") return "emergency";
  if (Object.values(score.parameters || {}).some((p) => p && p.points === NEWS2_URGENT_PARAMETER)) return "urgent";
  return null;
}

/** PURE. Is this a new alert, given the last one in this stay and the complete values seen since it?
 * last: { value, tier?, at (ms) } or null. since: [{ at, value }] oldest first. */
function isNewAlert({ value, tier, at }, last, since) {
  if (!last) return true;
  const rows = since || [];
  const previous = rows.length ? rows[rows.length - 1].at : last.at;
  if (at - previous > EPISODE_GAP_MS) return true;
  if (tier && (TIER_RANK[tier] || 0) > (TIER_RANK[last.tier] || 0)) return true;
  if (tier === "emergency" && value > last.value) return true;
  return value - Math.min(last.value, ...rows.map((r) => r.value)) >= SIGNIFICANT_RISE;
}

const latestOf = (loops, kind, encounterId) => (loops || [])
  .filter((l) => l && l.kind === kind && str(l.encounterId) === str(encounterId))
  .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;

/**
 * PURE. What the record says now, and whether it is something nobody has been told yet.
 * d: { observations, patient, icuRecords, loops, now }
 * -> { encounterId, news2: {score, tier, due, last, at}, sepsis: {screen, positive, due, last, at} }
 */
function assess(d) {
  const nowMs = Date.parse(str(d.now)) || Date.now();
  const vitals = (d.observations || []).filter((o) => o && o.category === "vital-signs" && o.code !== WEIGHT && Number.isFinite(timeOf(o)) && timeOf(o) <= nowMs);
  const newest = vitals.reduce((a, b) => (!a || timeOf(b) > timeOf(a) ? b : a), null);
  const encounterId = (newest && newest.encounterId) || null;
  const at = newest ? timeOf(newest) : nowMs;
  // Scale 2 only from the prescription recorded on the patient, which news2() itself insists on; never inferred.
  const scale = d.patient && d.patient.spo2ScaleTwoPrescribed === true ? 2 : 1;
  const scoreAt = (t) => news2({ observations: vitals.filter((o) => timeOf(o) <= t), patient: d.patient, scale, now: iso(t) });
  const timesSince = (t0) => [...new Set(vitals.map(timeOf))].filter((t) => t > t0 && t < at).sort((a, b) => a - b).slice(-50);
  const lastMs = (l) => Date.parse(l.observedAt);

  const score = news2({ observations: vitals, patient: d.patient, scale, now: iso(nowMs) });
  const tier = tierOf(score);
  const lastN = latestOf(d.loops, "deterioration", encounterId);
  const n = { score, tier, due: false, last: lastN, at };
  if (tier) {
    const since = lastN ? timesSince(lastMs(lastN)).map((t) => ({ at: t, s: scoreAt(t) })).filter((x) => x.s.scorable).map((x) => ({ at: x.at, value: x.s.total })) : [];
    // The same reading time again is a correction or an addition: judged on its value, like any other rise.
    n.due = !(lastN && lastMs(lastN) > at) && isNewAlert({ value: score.total, tier, at }, lastN && { value: Number(lastN.value), tier: lastN.tier, at: lastMs(lastN) }, since);
  }

  const gases = (d.icuRecords || []).filter((r) => r && r.kind === "abg").map((r) => ({ at: r.at, ...(r.values || {}) }));
  const screenAt = (t) => sepsisScreen({ observations: vitals.filter((o) => timeOf(o) <= t), patient: d.patient, lactate: worstLactate(d.observations, gases, t), now: iso(t) });
  const screen = screenAt(nowMs);
  const lastS = latestOf(d.loops, "sepsis", encounterId);
  const s = { screen, positive: screen.result === "screen-positive", due: false, last: lastS, at };
  if (s.positive) {
    if (!lastS) s.due = true;
    else {
      const since = timesSince(lastMs(lastS)).map((t) => ({ at: t, r: screenAt(t).result }));
      const seen = since.filter((x) => x.r === "screen-positive").map((x) => x.at);
      s.due = screen.qsofa.score > Number(lastS.value)
        || at - Math.max(lastMs(lastS), ...seen) > EPISODE_GAP_MS
        || (since.some((x) => x.r === "not-screen-positive") && nowMs - lastMs(lastS) > SEPSIS_REPEAT_MS);
    }
  }
  return { encounterId, news2: n, sepsis: s };
}

const audit = (action, loop, at) => ({ ts: at, actor: ACTOR, connectorId: "wardsynq", action, resourceCounts: null, scope: { resourceType: LOOP, id: loop.id, kind: loop.kind }, patientRefHash: null, outcome: "ok" });
const stamp = (at) => ({ id: ACTOR, kind: "service", at });

/** Writes the loop (new, or the still-open one with its raised value), then tells the ladder and records what happened. */
async function raise(ctx, kind, finding) {
  const at = iso(Date.parse(str(ctx.now)) || Date.now());
  let last = finding.last, loop = null;
  for (let attempt = 0; !loop; attempt++) {
    const openNow = !!(last && last.state === "open");
    let want;
    if (openNow) {
      // Still unacknowledged and now worse: one loop, one acknowledgement, told again. Its escalation clock (reportedAt) does not restart.
      want = { ...last, version: last.version + 1, value: finding.value, tier: finding.tier, display: finding.display, observedAt: iso(finding.at),
        rises: [...(last.rises || []), { from: last.value, to: finding.value, at: iso(finding.at) }], writtenBy: stamp(at) };
    } else {
      want = { ...CriticalResultLoop({
        id: `wsq-${kind}-${ctx.patientId}-${finding.at}-${finding.value}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        kind, tier: finding.tier, patientId: ctx.patientId, encounterId: ctx.encounterId, code: finding.code, display: finding.display,
        value: finding.value, unit: finding.unit, basis: finding.basis, state: "open", reportedAt: iso(finding.at), observedAt: iso(finding.at), openedAt: at,
      }), version: 1, writtenBy: stamp(at) };
    }
    try { await ctx.repository.append(ctx.tenantId, [want], { audit: audit("deterioration.alert.raised", want, at) }); loop = want; }
    catch (e) {
      if (!(e instanceof VersionConflictError) || attempt >= 4) throw e;
      const theirs = await ctx.repository.latest(ctx.tenantId, LOOP, want.id);
      // The same finding, written by another request a moment earlier: theirs stands, and theirs told people.
      if (!openNow || (theirs && Number(theirs.value) >= finding.value && Date.parse(theirs.observedAt) >= finding.at)) return theirs;
      last = theirs;   // a receipt or an acknowledgement got in first: the rise is still news
    }
  }
  const { notification, notices } = await dispatchLevel(ctx.notifyDeps, loop, loop.escalatedLevel || "due");
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = attempt ? await ctx.repository.latest(ctx.tenantId, LOOP, loop.id) : loop;
    const next = { ...cur, version: cur.version + 1, notification: { ...notification, at }, notifications: [...(cur.notifications || []), ...notices], writtenBy: stamp(at) };
    try { await ctx.repository.append(ctx.tenantId, [next], { audit: audit("deterioration.alert.sent", loop, at) }); return next; }
    catch (e) { if (!(e instanceof VersionConflictError)) throw e; }
  }
  throw new Error("the alert was raised but what was sent could not be recorded");
}

/**
 * Reads the patient's record after new observations (or a lactate) and raises whatever nobody has been told.
 * ctx: { repository, tenantId, patientId, notifyDeps, now? }. Never throws: a failure is an answer the screen shows.
 * -> { checked: true, paging: {news2, sepsis} } or { checked: false, say }
 */
async function checkDeterioration(ctx) {
  try {
    const [observations, loops, icuRecords, patient] = await Promise.all([
      ctx.repository.byPatient(ctx.tenantId, "Observation", ctx.patientId), ctx.repository.byPatient(ctx.tenantId, LOOP, ctx.patientId),
      ctx.repository.byPatient(ctx.tenantId, ICU_TYPE, ctx.patientId), ctx.repository.latest(ctx.tenantId, "Patient", ctx.patientId),
    ]);
    const a = assess({ observations, loops, icuRecords, patient, now: ctx.now });
    const base = { ...ctx, encounterId: a.encounterId };
    if (a.news2.due) {
      a.news2.last = await raise(base, "deterioration", { ...a.news2, value: a.news2.score.total, unit: "points", code: "NEWS2", display: `NEWS2 early warning score (${a.news2.tier})`, basis: "news2" });
      a.news2.due = false;
    }
    if (a.sepsis.due) {
      a.sepsis.last = await raise(base, "sepsis", { ...a.sepsis, tier: "emergency", value: a.sepsis.screen.qsofa.score, unit: "qSOFA", code: "SEPSIS-SCREEN", display: "Sepsis screen positive", basis: "sepsis-screen" });
      a.sepsis.due = false;
    }
    return { checked: true, paging: { news2: news2Paging(a.news2), sepsis: sepsisPaging(a.sepsis) } };
  } catch (e) {
    return { checked: false, say: "The observations were saved, but whether this patient needs an alert could not be checked. Nobody has been paged. Check the early warning score and call the doctor if it is high." };
  }
}

/* ------------------------------------------------------------------ what the screen says, per state */

const NOT_SENT = Object.freeze({
  NO_CHANNEL: "this hospital's phone alerts are off",
  NO_RECIPIENT: "nobody on duty could be found to alert",
  NO_DEVICE: "nobody on duty has a phone registered for alerts",
  PUSH_NOT_CONFIGURED: "phone alerts are not set up on the server",
});
const CALL = " Call the doctor now.";

/** PURE. { state, paged, say } for the loop that covers this finding. paged: true, false, or null (nothing to page). */
function loopPaging(loop, what) {
  const notes = (loop && loop.notifications) || [];
  const sent = notes.filter((x) => x && x.sent > 0);
  const texted = notes.some((x) => x && x.sms && x.sms.sent > 0);
  if (loop.state !== "open") return { state: "acknowledged", paged: sent.length > 0 || texted, loopId: loop.id, say: `${what} was acknowledged${loop.acknowledgedByName ? " by " + loop.acknowledgedByName : ""}. A further rise raises a new alert.` };
  const newest = notes[notes.length - 1];
  if (newest && newest.sent > 0) return { state: "sent", paged: true, loopId: loop.id, say: `Alert sent to ${newest.sent} phone${newest.sent === 1 ? "" : "s"}. Nobody has acknowledged it yet.` };
  if (sent.length || texted) return { state: "sent", paged: true, loopId: loop.id, say: `An earlier alert was sent, but the latest one reached no phone.${CALL}` };
  const why = NOT_SENT[(newest && newest.reason) || (loop.notification && loop.notification.reason)] || (loop.notification ? "the alert could not be sent" : "the alert has not been sent yet");
  return { state: "not-paged", paged: false, loopId: loop.id, say: `Nobody has been paged: ${why}.${CALL}` };
}

/** PURE. What to say about paging beside a NEWS2 score. n: assess().news2, or null when it could not be read. */
function news2Paging(n) {
  if (!n) return { state: "unknown", paged: null, say: "Whether anyone was paged could not be read. Do not assume somebody was." };
  const s = n.score;
  if (!s.scorable) {
    if (s.code !== "INCOMPLETE") return { state: "not-scored", paged: null, say: "No phone alert is sent for this patient, because NEWS2 does not apply. Nobody has been paged. If you are worried, call the doctor." };
    return s.total >= 7
      ? { state: "incomplete", paged: false, say: `Nobody has been paged: the score is incomplete, so no alert is sent. What was recorded already adds up to ${s.total}. Complete the observations and call the doctor now.` }
      : { state: "incomplete", paged: null, say: "Nobody has been paged: no alert is sent from an incomplete score. Complete the observations." };
  }
  if (!n.tier) return { state: "below", paged: null, say: s.total >= 5 ? "Nobody is paged at this score. It needs an urgent review: call the doctor." : "Nobody is paged at this score." };
  if (n.due || !n.last) return { state: "not-paged", paged: false, say: `Nobody has been paged for this score.${CALL}` };
  return loopPaging(n.last, "This deterioration");
}

/** PURE. The same for the sepsis screen. */
function sepsisPaging(s) {
  if (!s) return news2Paging(null);
  if (!s.positive) return { state: "below", paged: null, say: "" };
  if (s.due || !s.last) return { state: "not-paged", paged: false, say: `Nobody has been paged for this screen.${CALL}` };
  return loopPaging(s.last, "This positive screen");
}

/** Does this report carry a lactate? The one laboratory result the sepsis screen reads. Never throws. */
async function lactateReportPatient(repository, tenantId, reportId) {
  const report = await repository.latest(tenantId, "DiagnosticReport", reportId);
  for (const id of (report && report.resultObservationIds) || []) {
    const o = await repository.latest(tenantId, "Observation", id);
    if (o && o.code === LACTATE) return report.patientId;
  }
  return null;
}

export { tierOf, isNewAlert, assess, checkDeterioration, news2Paging, sepsisPaging, isDeteriorationLoop, lactateReportPatient };
