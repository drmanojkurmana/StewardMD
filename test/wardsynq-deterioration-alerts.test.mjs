/* A high NEWS2 and a positive sepsis screen are told to the clinicians on duty through the critical-result
 * loop: once per episode, again on a further rise, never from an incomplete score, and the screen says what
 * really happened. Also the hospital's phone-alert state and its test alert. Real routers, real push senders,
 * in-memory stores. Thresholds: RCP NEWS2 2017 (needs clinician sign-off).
 *
 * node --test --experimental-test-module-mocks test/wardsynq-deterioration-alerts.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  H, ENV, KV, sent, docs, seedHospital as seedRaw, as, pushAs, admittedPatient, registerDevice, releasePotassium, tickAll, idFor,
  ORG, DOCTOR, NURSE, SUPERVISOR, LAB, ADMIN, PATIENT_NAME, WARD,
} from "./_wardsynq-alert-harness.mjs";
const { resetRateMemory } = await import("../functions/_wardsynq/rate-limit.js");
const { isNewAlert, assess, tierOf } = await import("../functions/_wardsynq/deterioration-alerts.js");
const { computeMeasures } = await import("../functions/_wardsynq/quality.js");
const seedHospital = (w) => { resetRateMemory(); return seedRaw(w); };
const ON = { alerts: { push: { enabled: true } } };
const T = "tenant-wsq";
const apns = () => sent.filter((s) => s.kind === "apns");
const ago = (m) => new Date(Date.now() - m * 60000).toISOString();

const WELL = { rr: "16", spo2: "98", o2: false, sbp: "120", pulse: "80", temp: "37.0", tempUnit: "C", acvpu: "A" };       // 0
const SEVEN = { ...WELL, rr: "22", spo2: "94", sbp: "108", pulse: "112", temp: "35.5" };                                   // 2+1+1+2+1, and no fever: one qSOFA criterion alone is no sepsis screen
const NINE = { ...SEVEN, spo2: "92", o2: true, sbp: "108", temp: "37.5" };                                                 // 2+2+2+1+2+0
const chart = (p, vitals, min) => as(NURSE, "/ward/vitals", "POST", { orgId: ORG, encounterId: p.encounterId, patientId: p.patientId, vitals, recordedAt: ago(min) });
// The harness admits to one bed; a second patient in the same test needs another.
async function anotherPatient(bed) {
  const reg = await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Second Testpatient", mobile: "98765013" + bed, gender: "male", ageYears: 60 });
  const adm = await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG, mrn: reg.mrn, ward: WARD, bed });
  assert.equal(adm.__status, 200, JSON.stringify(adm));
  return { mrn: reg.mrn, patientId: adm.patientId, encounterId: adm.encounterId };
}
const score = (p) => as(NURSE, `/ward/news2?orgId=${ORG}&patientId=${p.patientId}`);
const loops = async (p, kind) => (await H.RECORD.byPatient(T, "CriticalResultLoop", p.patientId)).filter((l) => l.kind === kind);

test("NEWS2 7 pages the on-duty doctor once, through the critical-result loop, with nothing about the patient in the push", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "a".repeat(64));
  const r = await chart(p, SEVEN, 60);
  assert.equal(r.__status, 200, JSON.stringify(r));
  assert.equal((await score(p)).score.total, 7);
  assert.equal(r.deterioration.paging.news2.state, "sent", JSON.stringify(r.deterioration));
  assert.equal(apns().length, 1);
  const push = JSON.parse(apns()[0].body);
  assert.match(JSON.stringify(push), /patient needs review/i);
  assert.ok(!new RegExp([PATIENT_NAME, p.mrn, p.patientId, "NEWS2", '"7"'].join("|")).test(JSON.stringify(push).replace(/bed 7/g, "")), JSON.stringify(push));
  const [loop] = await loops(p, "deterioration");
  assert.equal(loop.state, "open"); assert.equal(loop.value, 7); assert.equal(loop.tier, "emergency");
  assert.deepEqual(loop.notifications[0].recipients, [ORG + "~" + idFor(DOCTOR)]);

  // The same episode, charted again at the same score, and the same set saved twice: silent.
  await chart(p, SEVEN, 40); await chart(p, SEVEN, 40);
  assert.equal(apns().length, 1, "one episode, one page");
  assert.equal((await loops(p, "deterioration")).length, 1);

  // It is on the same board, and the same acknowledgement answers it.
  const board = await as(DOCTOR, `/ward/criticals?orgId=${ORG}&patientId=${p.patientId}`);
  assert.equal(board.loops.find((l) => l.loopId === loop.id).kind, "deterioration");
  const ack = await as(DOCTOR, "/ward/acknowledge", "POST", { orgId: ORG, loopId: loop.id, action: "Reviewed at the bedside, fluids started" });
  assert.equal(ack.written, 1, JSON.stringify(ack));
  assert.equal((await loops(p, "deterioration"))[0].kind, "deterioration", "still known as this after the acknowledgement");
  await chart(p, SEVEN, 20);
  assert.equal(apns().length, 1, "acknowledged and no worse: silent");
  assert.equal((await score(p)).paging.state, "acknowledged");
});

test("a further rise pages again: on the open loop while nobody has answered, as a new one after an acknowledgement", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "b".repeat(64));
  await chart(p, SEVEN, 60);
  const first = (await loops(p, "deterioration"))[0];
  await chart(p, NINE, 40);
  assert.equal((await score(p)).score.total, 9);
  assert.equal(apns().length, 2);
  let all = await loops(p, "deterioration");
  assert.equal(all.length, 1, "one thing to acknowledge");
  assert.equal(all[0].value, 9); assert.equal(all[0].reportedAt, first.reportedAt, "the escalation clock did not restart");
  assert.equal(all[0].notifications.length, 2);
  await as(DOCTOR, "/ward/acknowledge", "POST", { orgId: ORG, loopId: all[0].id, action: "Seen" });
  await chart(p, { ...NINE, temp: "35.5" }, 20);
  assert.equal(apns().length, 3);
  all = await loops(p, "deterioration");
  assert.equal(all.length, 2); assert.equal(all.filter((l) => l.state === "open").length, 1);
});

test("an incomplete score pages nobody and the screen says so, even when what was recorded already adds up to 7 or more", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "c".repeat(64));
  const { acvpu, ...missing } = NINE;
  const r = await chart(p, missing, 10);
  assert.equal(r.deterioration.paging.news2.state, "incomplete");
  assert.equal(r.deterioration.paging.news2.paged, false);
  assert.match(r.deterioration.paging.news2.say, /incomplete.*adds up to 9.*call the doctor now/i);
  assert.equal(apns().length, 0);
  assert.equal((await loops(p, "deterioration")).length, 0);
  // Completing the same set at the same reading time is then a real score, and it pages.
  await chart(p, NINE, 10);
  assert.equal(apns().length, 1);
});

test("a single parameter of 3 pages as urgent; 5 or 6 without one pages nobody and says to call", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "d".repeat(64));
  await chart(p, { ...WELL, pulse: "135" }, 60);
  assert.equal((await loops(p, "deterioration"))[0].tier, "urgent");
  assert.equal(apns().length, 1);
  await chart(p, NINE, 30);
  assert.equal(apns().length, 2, "urgent becoming an emergency pages again");
  const q = await anotherPatient("21");
  const r = await chart(q, { ...SEVEN, spo2: "97" }, 10);
  assert.equal((await score(q)).score.total, 6);
  assert.equal(r.deterioration.paging.news2.state, "below");
  assert.match(r.deterioration.paging.news2.say, /Nobody is paged at this score.*call the doctor/);
  assert.equal(apns().length, 2);
});

test("a positive sepsis screen pages through the same loop, once; a lactate released later can make it positive", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "e".repeat(64));
  await chart(p, { ...WELL, rr: "24", sbp: "98" }, 50);
  assert.equal(apns().filter((s) => /sepsis alert/i.test(s.body)).length, 1);
  assert.equal((await loops(p, "sepsis")).length, 1);
  await chart(p, { ...WELL, rr: "24", sbp: "97" }, 30);
  assert.equal((await loops(p, "sepsis")).length, 1, "still the same episode");
  assert.equal(apns().filter((s) => /sepsis alert/i.test(s.body)).length, 1);

  const q = await anotherPatient("22");
  await chart(q, { ...WELL, rr: "23" }, 30);
  assert.equal((await loops(q, "sepsis")).length, 0, "one criterion alone");
  const rel = await releasePotassium(q, 3.4, 5, "Lactate");
  assert.equal(rel.deterioration.paging.sepsis.state, "sent", JSON.stringify(rel.deterioration));
  assert.equal((await loops(q, "sepsis")).length, 1);
});

test("nobody answers: the escalation tick tells the next level, as it does for a critical result", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "1".repeat(64)); await registerDevice(SUPERVISOR, "2".repeat(64));
  await chart(p, SEVEN, 45);
  const before = apns().length;
  await tickAll();
  const [loop] = await loops(p, "deterioration");
  assert.equal(loop.escalatedLevel, "overdue");
  assert.ok(apns().length > before);
  assert.ok(apns().slice(before).every((s) => /patient needs review/i.test(s.body)), "still the deterioration title");
});

test("hospital alerts off, or no phone on duty: the loop is open, the save and the score both say nobody was paged", async () => {
  seedHospital({});
  const p = await admittedPatient();
  await registerDevice(DOCTOR, "f".repeat(64));
  const r = await chart(p, SEVEN, 10);
  assert.equal(apns().length, 0);
  assert.equal(r.deterioration.paging.news2.paged, false);
  assert.match(r.deterioration.paging.news2.say, /Nobody has been paged: this hospital's phone alerts are off\. Call the doctor now\./);
  assert.match((await score(p)).monitoring, /phone alerts are off/);
  assert.equal((await loops(p, "deterioration"))[0].state, "open", "on the critical results board all the same");
  const row = (await as(NURSE, `/ward/nurse-worklist?orgId=${ORG}`)).rows.find((x) => x.patientId === p.patientId);
  assert.match(row.escalation.text, /Nobody has been paged/);

  seedHospital(ON);
  const q = await admittedPatient();
  const r2 = await chart(q, SEVEN, 10);
  assert.match(r2.deterioration.paging.news2.say, /nobody on duty has a phone registered.*Call the doctor now/);
});

test("the record cannot be read: said as not checked, never as nothing to page", async () => {
  seedHospital(ON);
  const p = await admittedPatient();
  const real = H.RECORD.byPatient.bind(H.RECORD);
  H.RECORD.byPatient = (t, type, id) => (type === "CriticalResultLoop" ? Promise.reject(new Error("down")) : real(t, type, id));
  const r = await chart(p, SEVEN, 10);
  assert.equal(r.__status, 200, "the observations are saved");
  assert.equal(r.deterioration.checked, false);
  assert.match(r.deterioration.say, /could not be checked. Nobody has been paged/);
  assert.equal((await score(p)).paging.state, "unknown");
});

test("PURE: what counts as a new alert", () => {
  const h = 3600e3, last = { value: 7, tier: "emergency", at: 0 }, now = (value, since, at = 2 * h) => isNewAlert({ value, tier: "emergency", at }, last, since || []);
  assert.equal(isNewAlert({ value: 7, tier: "emergency", at: 0 }, null, []), true);
  assert.equal(now(7), false); assert.equal(now(8), true);
  assert.equal(now(7, [{ at: h, value: 6 }]), false, "wavering by one is not a new episode");
  assert.equal(now(7, [{ at: h, value: 5 }]), true, "recovered, then up by 2 or more");
  assert.equal(now(7, [], 13 * h), true, "nothing complete for over 12 hours");
  assert.equal(now(7, [{ at: 6 * h, value: 7 }], 13 * h), false, "watched throughout");
  assert.equal(tierOf({ scorable: false, partial: true, total: 12, risk: null, parameters: {} }), null);
});

test("PURE: Scale 2 only when prescribed on the patient's record; a child is not scored here", () => {
  const at = new Date().toISOString();
  const obs = (code, value, unit) => ({ resourceType: "Observation", id: code, category: "vital-signs", code, value, unit: unit || null, encounterId: "e1", meta: { effectiveAt: at } });
  const observations = [obs("9279-1", 16, "/min"), obs("59408-5", 90, "%"), obs("80288-4", 0), obs("8480-6", 120, "mm[Hg]"), obs("8867-4", 80, "/min"), obs("8310-5", 37, "Cel"), obs("80339-5", "A")];
  const adult = { id: "p", dob: "1950-01-01" };
  assert.equal(assess({ observations, patient: adult, loops: [], now: at }).news2.tier, "urgent");
  assert.equal(assess({ observations, patient: { ...adult, spo2ScaleTwoPrescribed: true }, loops: [], now: at }).news2.tier, null);
  assert.equal(assess({ observations, patient: { id: "c", dob: at.slice(0, 4) - 5 + "-01-01" }, loops: [], now: at }).news2.due, false);
});

test("the laboratory's critical-result indicator does not count these alerts", () => {
  const at = new Date().toISOString();
  const m = computeMeasures({ loops: [{ id: "a", reportedAt: at, acknowledgedAt: at }, { id: "b", kind: "deterioration", reportedAt: at }], administrations: [], encounters: [], summaries: [], fromMs: Date.now() - 1e6, toMs: Date.now() + 1e6, ackWindowMinutes: 30 })
    .find((x) => x.id === "critical-ack-within-window");
  assert.equal(m.denominator, 1, JSON.stringify(m));
});

// ---- the hospital side -------------------------------------------------------------------------------

const cover = (who) => as(who || NURSE, "/ward/alert-cover?orgId=" + ORG);

test("the ward is told the state of the hospital's phone alerts: off, nobody with a phone, not yet tested, live", async () => {
  seedHospital({});
  assert.equal((await cover()).phoneAlerts.state, "off");
  seedHospital(ON);
  let c = (await cover()).phoneAlerts;
  assert.equal(c.state, "no-phone"); assert.equal(c.onDuty, 3); assert.equal(c.withPhone, 0);
  await registerDevice(NURSE, "3".repeat(64));
  c = (await cover()).phoneAlerts;
  assert.equal(c.state, "untested"); assert.equal(c.withPhone, 1);
  assert.ok(!JSON.stringify(c).includes(idFor(NURSE)), "counts only");
  assert.equal((await as(NURSE, "/ward/alert-cover?orgId=" + ORG + "&ward=Surgery%20B")).phoneAlerts.state, "nobody-on-duty");
  const kv = KV.current.get; KV.current.get = async () => { throw new Error("down"); };
  try { assert.equal((await cover()).phoneAlerts.state, "unknown"); } finally { KV.current.get = kv; }
});

test("test alert: administrators only, needs a phone, and only the person it reached can confirm it; until then alerts are on, not yet tested, and real ones still go out", async () => {
  seedHospital(ON);
  await registerDevice(DOCTOR, "4".repeat(64));
  const send = (who) => as(who, "/ward/alert-test", "POST", { orgId: ORG });
  assert.equal((await send(null)).__status, 401);
  assert.equal((await send(DOCTOR)).__status, 403);
  const none = await send(ADMIN);
  assert.equal(none.error, "no_phone"); assert.match(none.message, /Your own phone is not registered/);

  await registerDevice(ADMIN, "5".repeat(64));
  const r = await send(ADMIN);
  assert.equal(r.__status, 200, JSON.stringify(r));
  assert.equal(r.sent, 1); assert.equal(r.test.tested, false);
  const push = JSON.parse(apns().at(-1).body);
  assert.match(JSON.stringify(push), /test alert/i);
  const nid = [...KV.current.m.keys()].filter((k) => k.startsWith("push:notice:")).at(-1).slice("push:notice:".length);

  assert.equal((await cover()).phoneAlerts.state, "untested", "sent is not confirmed");
  // The handset's own receipt is not a person saying it arrived.
  assert.equal((await pushAs(ADMIN, "/wardsynq-receipt", "POST", { noticeId: nid, kind: "delivered" })).ok, true);
  assert.equal((await as(ADMIN, "/ward/alert-status?orgId=" + ORG)).test.tested, false);
  // A real critical result is not held back by an unconfirmed test.
  const before = apns().length;
  await releasePotassium(await admittedPatient(), 7.4);
  assert.equal(apns().length, before + 1);

  assert.equal((await pushAs(DOCTOR, `/notice/${nid}/confirm`, "POST", {})).__status, 404, "not theirs to confirm");
  const open = await pushAs(ADMIN, `/notice/${nid}?orgId=${ORG}`);
  assert.equal(open.notice.kind, "test"); assert.equal(open.notice.patient, undefined);
  assert.equal((await pushAs(ADMIN, `/notice/${nid}/confirm`, "POST", {})).ok, true);
  const st = await as(ADMIN, "/ward/alert-status?orgId=" + ORG);
  assert.equal(st.test.tested, true);
  assert.equal(st.test.confirmedBy, idFor(ADMIN)); assert.ok(st.test.confirmedAt >= st.test.sentAt);
  assert.equal((await cover()).phoneAlerts.state, "live");

  // Testing again starts again, and the old test can no longer vouch for it.
  await send(ADMIN);
  assert.equal((await cover()).phoneAlerts.state, "untested");
  assert.equal((await pushAs(ADMIN, `/notice/${nid}/confirm`, "POST", {})).__status, 404);
});
