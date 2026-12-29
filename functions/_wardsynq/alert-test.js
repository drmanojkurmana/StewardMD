/* functions/_wardsynq/alert-test.js — proof that this hospital's phone alerts reach a phone.
 *
 * An administrator turning alerts on proves nothing: the push keys, the device token, the phone's own
 * settings and the sign-in can each be wrong, and every one of them is silent. So a hospital's alerts read
 * "on, not yet tested" until a test alert sent to an administrator's own phone has been opened there and
 * confirmed by the person holding it. REAL ALERTS ARE SENT EITHER WAY: a test gates the wording, never a
 * critical result.
 *
 * The test is one versioned record per hospital, so who sent it, who confirmed it and when is kept. It
 * holds no patient data. Sending another test starts again: an old confirmation does not vouch for a path
 * somebody has just found reason to test.
 */

import { thinPayload } from "./push-alerts.js";
import { VersionConflictError } from "./repository.js";

const TYPE = "AlertChannelTest", ID = "wsq-alert-test";
const str = (v) => (v == null ? "" : String(v).trim());
const randomNid = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
const auditEvent = (actorId, action, at) => ({ ts: at, actor: str(actorId), connectorId: "wardsynq", action, resourceCounts: null, scope: { resourceType: TYPE, id: ID }, patientRefHash: null, outcome: "ok" });

const readTest = (repository, tenantId) => repository.latest(String(tenantId), TYPE, ID);

/** PURE. { tested, sentAt, sentBy, confirmedAt, confirmedBy } for a screen. Ids of staff only. */
function testState(t) {
  return { tested: !!(t && t.confirmedAt), sentAt: (t && t.sentAt) || null, sentBy: (t && t.sentBy) || null, confirmedAt: (t && t.confirmedAt) || null, confirmedBy: (t && t.confirmedBy) || null };
}

/** Sends a test to the caller's own phones. ctx: { repository, tenantId, orgId, actorId, directory, sendToTokens } */
async function sendTestAlert(ctx) {
  const at = new Date().toISOString();
  if (!ctx.directory) return { ok: false, status: 501, error: "push_not_configured", message: "Phone alerts are not set up on the server, so no test can be sent." };
  const ids = await ctx.directory.devicesFor(ctx.orgId, ctx.actorId);
  if (!ids.length) return { ok: false, status: 409, error: "no_phone", message: "Your own phone is not registered for this hospital. On your phone, open StewardMD, sign in as yourself, choose this hospital and allow notifications. Then send the test again." };
  const nid = randomNid();
  await ctx.directory.putNotice(nid, { orgId: ctx.orgId, tenantId: String(ctx.tenantId), testId: ID });
  const cur = await readTest(ctx.repository, ctx.tenantId);
  const rec = { resourceType: TYPE, id: ID, version: cur ? cur.version + 1 : 1, nid, sentAt: at, sentBy: str(ctx.actorId), recipient: `${ctx.orgId}~${str(ctx.actorId)}`, confirmedAt: null, confirmedBy: null, writtenBy: { id: str(ctx.actorId), kind: "human", at } };
  // On the record before it leaves, so a phone never holds a test nobody can confirm.
  try { await ctx.repository.append(String(ctx.tenantId), [rec], { audit: auditEvent(ctx.actorId, "alert.test.sent", at) }); }
  catch (e) {
    if (e instanceof VersionConflictError) return { ok: false, status: 409, error: "test_in_progress", message: "Someone else has just sent a test. Reload and try again." };
    return { ok: false, status: 502, error: "record_write_failed", message: "The test could not be recorded, so it was not sent. Try again." };
  }
  let out;
  try { out = await ctx.sendToTokens(ids, thinPayload("test", nid, null)); } catch (e) { out = { sent: 0, total: ids.length }; }
  if (out.disabled) return { ok: false, status: 501, error: "push_not_configured", message: "Phone alerts are not set up on the server, so the test was not sent." };
  if (!out.sent) return { ok: false, status: 502, error: "not_sent", message: "The test could not be sent to your phone. On your phone, turn critical alerts off and on again, then retry." };
  return { ok: true, sent: out.sent, total: out.total, test: testState(rec) };
}

/** The test this notice points at, for the person it was sent to; 404 for anyone else, or once a newer test was sent. */
async function mine(ctx) {
  const t = await readTest(ctx.repository, ctx.tenantId);
  return t && t.nid === ctx.nid && (ctx.callerIds || []).includes(t.recipient) ? t : null;
}
const NOT_FOUND = { ok: false, status: 404, error: "not_found" };

async function readTestNotice(ctx) {
  const t = await mine(ctx);
  return t ? { ok: true, notice: { nid: t.nid, kind: "test", orgId: ctx.pointer.orgId, hospital: ctx.orgName || null, sentAt: t.sentAt, state: t.confirmedAt ? "confirmed" : "open" } } : NOT_FOUND;
}

/** The person holding the phone says the test arrived. Idempotent. */
async function confirmTestNotice(ctx) {
  const t = await mine(ctx);
  if (!t) return NOT_FOUND;
  if (t.confirmedAt) return { ok: true, duplicate: true, test: testState(t) };
  const at = new Date().toISOString();
  const next = { ...t, version: t.version + 1, confirmedAt: at, confirmedBy: str(ctx.actorId), writtenBy: { id: str(ctx.actorId), kind: "human", at } };
  try { await ctx.repository.append(String(ctx.tenantId), [next], { audit: auditEvent(ctx.actorId, "alert.test.confirmed", at) }); }
  catch (e) { return { ok: false, status: e instanceof VersionConflictError ? 409 : 502, error: "record_write_failed", detail: "try again" }; }
  return { ok: true, test: testState(next) };
}

/**
 * PURE. The one answer every ward screen shows about phone alerts, worst first.
 * i: { enabled, configured, duty: {ok, onDuty, withPhone}, test }
 *   off | not-configured | unknown | nobody-on-duty | no-phone | untested | live. Real alerts go out in the last two.
 */
function phoneAlertState(i) {
  if (!i.enabled) return "off";
  if (!i.configured) return "not-configured";
  if (!i.duty || !i.duty.ok) return "unknown";
  if (!i.duty.onDuty) return "nobody-on-duty";
  if (!i.duty.withPhone) return "no-phone";
  return i.test && i.test.tested ? "live" : "untested";
}

export { readTest, testState, sendTestAlert, readTestNotice, confirmTestNotice, phoneAlertState };
