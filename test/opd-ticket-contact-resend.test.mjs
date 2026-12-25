/* test/opd-ticket-contact-resend.test.mjs - correct a live ticket mobile and resend its queue message.
 * Real router over the in-memory Firestore harness; WhatsApp goes through the real sender with fetch
 * stubbed, so the recipient is the provider payload's own "to" field.
 * Run: node --test --experimental-test-module-mocks --experimental-sqlite test/opd-ticket-contact-resend.test.mjs
 */
import "./helpers/trust-cf-access-header.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as H from "./helpers/opd-router-harness.mjs";
const { api, docs, DAY } = H;
const Q = await import("../functions/_queue_engine.js");
const { verifyTicketToken } = await import("../functions/_queue.js");
const { resendEvent } = await import("../functions/_queue_notify.js");

const OLD = "9876500010", NEW = "9876500099";
const ticket = (id) => docs.get("q_tickets/" + id).fields;
const events = (action) => [...docs.values()].map((d) => d.fields).filter((f) => f.action === action);
let NURSE, VIEWER, OTHER, fetchCalls, waFail, logs;
const realFetch = globalThis.fetch, realWarn = console.warn, realError = console.error, realLog = console.log;

async function setup() {
  H.seed();
  H.ENV.FOLLOWCARE_WA_PROVIDER = "meta"; H.ENV.META_WA_TOKEN = "test-wa-token"; H.ENV.APPCHECK_EMERGENCY_OFF = "1";
  fetchCalls = []; waFail = false; logs = [];
  console.warn = (...a) => logs.push(a.join(" ")); console.error = (...a) => logs.push(a.join(" ")); console.log = (...a) => logs.push(a.join(" "));
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse((opts && opts.body) || "{}");
    fetchCalls.push({ url: String(url), to: body.to || "", body });
    return waFail
      ? new Response(JSON.stringify({ error: { code: 131030, message: "refused" } }), { status: 400, headers: { "Content-Type": "application/json" } })
      : new Response(JSON.stringify({ messages: [{ id: "wamid.1", message_status: "accepted" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  NURSE = await H.staffToken("org-a", "nurse1", "nurse");
  VIEWER = await H.staffToken("org-a", "view1", "viewer");
  OTHER = await H.staffToken("org-b", "nurse9", "admin");
  const r = await api("/pool", "POST", { orgId: "org-a", name: "Asha Kumar", mobile: OLD, date: DAY }, NURSE);
  assert.equal(r.__status, 200, JSON.stringify(r));
  fetchCalls.length = 0; logs.length = 0;
  return r.ticket;
}
function teardown() { globalThis.fetch = realFetch; console.warn = realWarn; console.error = realError; console.log = realLog; }

test("pure: the resend message fits the current state", () => {
  assert.equal(resendEvent({ status: "waiting", position: 1 }), "next");
  assert.equal(resendEvent({ status: "called", position: 3 }), "next");
  assert.equal(resendEvent({ status: "waiting", position: 2 }), "ahead2");
  assert.equal(resendEvent({ status: "waiting", position: 4 }), "ahead5");
  assert.equal(resendEvent({ status: "waiting", position: 9 }), "registered");
  assert.equal(resendEvent({ status: "completed" }), "complete");
  assert.equal(resendEvent({ status: "in_consultation", position: 0 }), "");
  assert.equal(resendEvent({ status: "cancelled" }), "");
});

test("contact: 401, 403, other hospital, invalid number, all with nothing written", async () => {
  const t = await setup(); try {
    const body = { sessionId: t.sessionId, ticketId: t.id, mobile: NEW };
    const before = JSON.stringify(ticket(t.id));
    assert.equal((await api("/ticket/contact", "POST", body)).__status, 401);
    assert.equal((await api("/ticket/contact", "POST", body, VIEWER)).__status, 403);
    assert.ok([403, 404].includes((await api("/ticket/contact", "POST", body, OTHER)).__status));
    const bad = await api("/ticket/contact", "POST", { ...body, mobile: "12345" }, NURSE);
    assert.equal(bad.__status, 422); assert.equal(bad.error, "invalid_mobile"); assert.ok(bad.message);
    assert.equal(JSON.stringify(ticket(t.id)), before);
    assert.equal(events("ticket_contact").length, 0);
  } finally { teardown(); }
});

test("contact: new number read back, old live link dead, audit holds only last 4, patient record not changed", async () => {
  const t = await setup(); try {
    const oldLink = await Q.linkFor(H.ENV, { id: t.id, expiresAt: ticket(t.id).expiresAt, tokenVer: 1 });
    assert.equal((await Q.portalContext(H.ENV, oldLink.token)).ok, true);
    const r = await api("/ticket/contact", "POST", { sessionId: t.sessionId, ticketId: t.id, mobile: NEW }, NURSE);
    assert.equal(r.__status, 200, JSON.stringify(r));
    assert.equal(r.ticket.mobile, "+91" + NEW, "read back from the server");
    assert.equal(r.patientRecordChanged, false);
    assert.equal(ticket(t.id).tokenVer, 2);
    assert.equal((await verifyTicketToken(H.ENV, oldLink.token, ticket(t.id).tokenVer)).ok, false, "old link dead");
    assert.equal((await Q.portalContext(H.ENV, oldLink.token)).ok, false);
    const ev = events("ticket_contact");
    assert.equal(ev.length, 1); assert.equal(ev[0].actor, "nurse1");
    assert.deepEqual(JSON.parse(ev[0].meta), { oldLast4: "0010", newLast4: "0099" });
    assert.doesNotMatch(JSON.stringify(ev), /9876500010|9876500099|Asha/, "no full number or name in audit");
    assert.equal([...docs.keys()].filter((k) => k.startsWith("q_patients/")).length, 0, "no patient master was created or changed");
    assert.equal(fetchCalls.length, 0, "nothing was sent, to the old number or any other");
  } finally { teardown(); }
});

test("contact: a finished ticket is refused", async () => {
  const t = await setup(); try {
    docs.get("q_tickets/" + t.id).fields.status = "completed";
    const r = await api("/ticket/contact", "POST", { sessionId: t.sessionId, ticketId: t.id, mobile: NEW }, NURSE);
    assert.equal(r.__status, 409); assert.equal(r.error, "visit_finished");
    assert.equal(ticket(t.id).tokenVer, 1);
  } finally { teardown(); }
});

test("resend: 401, 403, other hospital; sent to the corrected number only, never called delivered", async () => {
  const t = await setup(); try {
    const body = { sessionId: t.sessionId, ticketId: t.id };
    assert.equal((await api("/ticket/resend", "POST", body)).__status, 401);
    assert.equal((await api("/ticket/resend", "POST", body, VIEWER)).__status, 403);
    assert.ok([403, 404].includes((await api("/ticket/resend", "POST", body, OTHER)).__status));
    await api("/ticket/contact", "POST", { ...body, mobile: NEW }, NURSE);
    fetchCalls.length = 0;
    const r = await api("/ticket/resend", "POST", body, NURSE);
    assert.equal(r.__status, 200, JSON.stringify(r));
    assert.equal(r.state, "sent"); assert.equal(r.channel, "whatsapp");
    assert.ok(!("delivered" in r), "sent is not delivered");
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].to, "91" + NEW, "sent to the new number");
    assert.doesNotMatch(JSON.stringify(fetchCalls), /Asha/, "no name to the provider");
    assert.doesNotMatch(JSON.stringify(events("ticket_contact")) + JSON.stringify([...docs.values()].map((d) => d.fields).filter((f) => String(f.action).startsWith("notify:"))), /9876500010|9876500099|Asha/, "no full number or name in audit");
    assert.doesNotMatch(logs.join(" "), /9876500010|9876500099|Asha/, "no full number or name in logs");
  } finally { teardown(); }
});

test("resend: 60 second and 3 per visit limits, and a two-desk race sends once", async () => {
  const t = await setup(); try {
    const body = { sessionId: t.sessionId, ticketId: t.id };
    assert.equal((await api("/ticket/resend", "POST", body, NURSE)).state, "sent");
    const again = await api("/ticket/resend", "POST", body, NURSE);
    assert.equal(again.__status, 429); assert.equal(again.state, "limit_reached");
    assert.equal(fetchCalls.length, 1, "the limited resend sent nothing");
    // Race: both desks read the same ticket; the guarded claim lets one send.
    const f = docs.get("q_tickets/" + t.id); f.fields.n_resendAt = Date.now() - 61000; f.fields.n_resendCount = 1;
    fetchCalls.length = 0;
    const pair = await Promise.all([api("/ticket/resend", "POST", body, NURSE), api("/ticket/resend", "POST", body, NURSE)]);
    assert.deepEqual(pair.map((x) => x.state).sort(), ["limit_reached", "sent"], JSON.stringify(pair));
    assert.equal(fetchCalls.length, 1, "one provider send for two desks");
    const f2 = docs.get("q_tickets/" + t.id); f2.fields.n_resendAt = Date.now() - 61000; f2.fields.n_resendCount = 3;
    const third = await api("/ticket/resend", "POST", body, NURSE);
    assert.equal(third.__status, 429); assert.equal(third.state, "limit_reached");
    assert.equal(fetchCalls.length, 1);
  } finally { teardown(); }
});

test("resend: provider failure is failed with a reason; not set up sends nothing and claims no slot", async () => {
  const t = await setup(); try {
    const body = { sessionId: t.sessionId, ticketId: t.id };
    waFail = true;
    const bad = await api("/ticket/resend", "POST", body, NURSE);
    assert.equal(bad.state, "failed"); assert.ok(bad.reason, JSON.stringify(bad));
    assert.equal(fetchCalls.length, 1);
    assert.doesNotMatch(logs.join(" "), /9876500010|Asha/, "no full number or name in logs on failure");
    const f = docs.get("q_tickets/" + t.id); f.fields.n_resendAt = Date.now() - 61000;
    delete H.ENV.FOLLOWCARE_WA_PROVIDER; delete H.ENV.META_WA_TOKEN;
    fetchCalls.length = 0;
    const none = await api("/ticket/resend", "POST", body, NURSE);
    assert.equal(none.state, "not_configured", JSON.stringify(none));
    assert.equal(fetchCalls.length, 0);
    assert.equal(ticket(t.id).n_resendCount, 1, "a not-set-up resend claims no slot");
  } finally { teardown(); }
});

test("screens: the console row actions in all three row builders, no em dash in the new text", () => {
  const opd = readFileSync(new URL("../opd.html", import.meta.url), "utf8");
  assert.match(opd, /data-a="fixmobile"/); assert.match(opd, /data-a="resendmsg"/);
  assert.match(opd, /Fix mobile number/); assert.match(opd, /Send message again/);
  assert.match(opd, /api\("ticket\/contact"/); assert.match(opd, /api\("ticket\/resend"/);
  assert.match(opd, /The patient record will not be changed/);
  assert.match(opd, /This does not confirm delivery/);
  assert.ok((opd.match(/contactButtons\(/g) || []).length >= 3, "classic, room and pool rows");
  const block = opd.slice(opd.indexOf("function contactButtons"), opd.indexOf("function resendMessage") + 1200);
  assert.doesNotMatch(block, /[—–]/, "no em or en dash");
});

test("resend: after a patient is moved back, one resend never makes the automatic messages repeat", async () => {
  const t = await setup(); try {
    Object.assign(docs.get("q_tickets/" + t.id).fields, { status: "waiting", position: 4, n_stage: 3 });
    const r = await api("/ticket/resend", "POST", { sessionId: t.sessionId, ticketId: t.id }, NURSE);
    assert.equal(r.state, "sent", JSON.stringify(r)); assert.equal(r.event, "ahead5");
    assert.equal(ticket(t.id).n_stage, 3);
  } finally { teardown(); }
});
