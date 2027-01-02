/* test/opd-scribe-to-record.test.mjs - where a consult goes AFTER the scribe has filled the form.
 *
 * Runs the real queue.js + opd-emr.js together and watches every request they make. The rules:
 *   - a connected (non-GIMSR) hospital never reaches /api/ghis, with or without a live GIMSR session;
 *   - a WardSynQ hospital never reaches /api/ghis either, including "Send to ER";
 *   - a reopened WardSynQ assessment shows the saved note, and one that could not be read cannot be saved over;
 *   - dictated medicines carry into the ordering form.
 * node --test test/opd-scribe-to-record.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const EMR = read("opd-emr.js"), QUEUE = read("queue.js"), CLINIC = read("personal-clinic.js");
const realTimeout = globalThis.setTimeout;
const settle = () => new Promise((r) => realTimeout(r, 15));

function world(opts = {}) {
  const urls = [], posts = [], toasts = [], events = [], ls = opts.ls || { smd_opd_emr: "1" }, keys = opts.keys || {};
  let ensure = 0, held = null;
  const mk = () => { const cls = new Set(); return { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle() {}, contains: (c) => cls.has(c) },
    style: {}, dataset: {}, appendChild() {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], innerHTML: "" }; };
  const el = mk();
  const storage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; }, key: (i) => Object.keys(ls)[i] ?? null, get length() { return Object.keys(ls).length; } };
  const keychain = { get: ({ key }) => (key in keys ? Promise.resolve({ value: keys[key] }) : Promise.reject(new Error("none"))), set: ({ key, value }) => { keys[key] = value; return Promise.resolve({ value: true }); }, remove: ({ key }) => { delete keys[key]; return Promise.resolve(); } };
  const fetch = (u, o) => {
    urls.push(u); if (o && o.method === "POST") posts.push({ url: u, body: JSON.parse(o.body) });
    const r = (opts.reply && opts.reply(u, o)) || { status: 200, body: { ok: true } };
    return (held && /assessment-save/.test(u) ? held : Promise.resolve()).then(() => ({ ok: r.status < 300, status: r.status, json: () => Promise.resolve(r.body) }));
  };
  const win = { localStorage: storage, addEventListener() {}, clearTimeout() {}, clearInterval() {}, confirm: () => true, toast: (m) => toasts.push(m), fetch, crypto: globalThis.crypto, Capacitor: { Plugins: { SecureStoragePlugin: keychain } },
    SMD_AUTH: { currentUser: { getIdToken: () => Promise.resolve("fb") } }, SMD_QUEUE_FLAGS: { bool: () => true, on: () => true },
    location: { hostname: "localhost", search: "" },
    GHIS: { ensureSession: () => { ensure++; return Promise.resolve(!!opts.gimsr); }, getToken: () => (opts.gimsr ? "GIMSR" : ""), getProxyBase: () => "/api/ghis" } };
  const doc = { getElementById: () => el, querySelector: () => null, querySelectorAll: () => [], createElement: mk, body: { appendChild() {}, classList: el.classList },
    documentElement: el, addEventListener() {}, dispatchEvent: (e) => events.push(e), activeElement: null };
  class CE { constructor(t, o) { this.type = t; Object.assign(this, o); } }
  const run = (src) => new Function("window", "document", "location", "navigator", "localStorage", "fetch", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "CustomEvent", "module", src)(
    win, doc, win.location, { language: "en" }, storage, fetch, () => 0, () => 0, () => {}, () => {}, CE, undefined);
  run(CLINIC); run(EMR); run(QUEUE);
  return { win, el, ls, keys, urls, posts, toasts, events, ensure: () => ensure, hold: (p) => { held = p; }, E: win.OPDEMR, st: () => win.OPDEMR._state(), ghis: () => urls.filter((u) => /\/api\/ghis/.test(u)) };
}
async function openFrom(source, ticket, opts) {
  const w = world(opts);
  if (!(opts && opts.locked)) assert.ok((await w.win.SMD_CLINIC.init()).ok, "My Clinic unlocks with the phone's own key");
  Object.assign(w.win.QUEUE._st, { session: { id: "s1", doctorName: "Dr Asha" }, orgId: null, ghisToken: null,
    openOpts: { hospitalId: "org1", source }, tickets: [Object.assign({ id: "t1", name: "Ramesh", visitId: "V9" }, ticket)] });
  w.win.QUEUE._openTicketEmr("t1", "assess"); await settle();
  return w;
}

for (const gimsr of [false, true]) {
  test(`connected hospital, GIMSR session ${gimsr ? "live" : "absent"}: opens the assessment and never asks GIMSR for this patient`, async () => {
    const w = await openFrom("connect", { ghisPatientId: "FHIR-77" }, { gimsr });
    assert.equal(w.ensure(), 0, "no GIMSR sign-in");
    assert.deepEqual(w.ghis(), []);
    assert.equal(w.st().tab, "assess"); assert.ok(w.st().assessLoaded, "the form is open");
    assert.equal(w.st().patient.displayId, "FHIR-77", "the hospital's own number is what the doctor sees");
  });
}

test("connected hospital: the consult is kept on the phone, says it was not sent, and comes back on reopening", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" }, { gimsr: true });
  w.st().assessVals.Chief_complaints_duration = "Fever 3 days";
  w.E._submitAssessment(); await settle();
  assert.deepEqual(w.ghis(), []);
  assert.match(w.toasts.at(-1), /not sent to the hospital/i);
  w.win.QUEUE._openTicketEmr("t1", "assess"); await settle();
  assert.equal(w.st().assessVals.Chief_complaints_duration, "Fever 3 days");
  // Another hospital's patient must not enter the doctor's own clinic list, which is what Google Drive backs up.
  assert.equal(w.win.SMD_CLINIC.listPatients().length, 0);
  assert.ok(!w.win.SMD_CLINIC.exportJSON().includes("Fever 3 days"));
});

test("connected hospital: the consult is still there after the app is closed and opened again", async () => {
  const a = await openFrom("connect", { ghisPatientId: "FHIR-77" });
  a.st().assessVals.Chief_complaints_duration = "Fever 3 days"; a.E._submitAssessment(); await settle();
  const b = await openFrom("connect", { ghisPatientId: "FHIR-77" }, { ls: a.ls, keys: a.keys });
  assert.equal(b.st().assessVals.Chief_complaints_duration, "Fever 3 days");
  assert.equal(b.win.SMD_CLINIC.listPatients().length, 0);
});

test("connected hospital: a phone that has not unlocked My Clinic yet unlocks it, then opens the form", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" }, { locked: true }); await settle();
  assert.equal(w.st().patient.displayId, "FHIR-77");
  w.st().assessVals.Chief_complaints_duration = "Fever"; w.E._submitAssessment(); await settle();
  assert.ok(w.st().savedConsult); assert.deepEqual(w.ghis(), []);
});

test("connected hospital: with My Clinic locked by the doctor, it asks for the passcode before showing any form", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" });
  assert.ok((await w.win.SMD_CLINIC.setupPasscode("clinic-pass")).ok); w.E.close(); await w.win.SMD_CLINIC.lock();
  let asked = null; w.win.SMD_CLINIC.open = (o) => { asked = o; };
  w.win.QUEUE._openTicketEmr("t1", "assess"); await settle();
  assert.ok(asked && asked.afterUnlock, "the unlock sheet is opened, and the patient follows it"); assert.ok(!w.el.classList.contains("on"));
});

test("connected hospital: a new clinic passcode keeps the consult readable", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" });
  w.st().assessVals.Chief_complaints_duration = "Fever"; w.E._submitAssessment(); await settle();
  assert.ok((await w.win.SMD_CLINIC.setupPasscode("a-new-passcode")).ok);
  await w.win.SMD_CLINIC.lock(); assert.ok((await w.win.SMD_CLINIC.unlock("a-new-passcode")).ok);
  assert.equal(w.win.SMD_CLINIC.localStore.getConsult("cx:org1:FHIR-77:V9").Chief_complaints_duration, "Fever");
});

test("connected hospital: the same patient number at two hospitals is two records", async () => {
  const w = await openFrom("connect", { ghisPatientId: "77" });
  w.st().assessVals.Chief_complaints_duration = "Hospital one"; w.E._submitAssessment(); await settle();
  w.win.QUEUE._st.openOpts.hospitalId = "org2";
  w.win.QUEUE._openTicketEmr("t1", "assess"); await settle();
  assert.ok(!w.st().assessVals.Chief_complaints_duration);
});

test("phone storage full: the doctor is told it was not saved, and the consult is not marked saved", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" });
  w.win.localStorage.setItem = () => { throw new Error("quota"); };
  w.st().assessVals.Chief_complaints_duration = "Fever"; w.E._submitAssessment(); await settle();
  assert.match(w.toasts.at(-1), /not saved/i); assert.ok(!w.st().savedConsult);
});

test("on-device consult: Authorise finishes the visit instead of asking for a save that already happened", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" });
  w.E._submitAssessment(); await settle(); w.E._authoriseConsult(); await settle();
  assert.ok(w.events.some((e) => e.type === "smd:consult-end"));
});

const isNote = (u) => /\/api\/queue\/assessment\?/.test(u);
const wsq = (o = {}) => ({ gimsr: o.gimsr, reply: (u, q) => isNote(u) ? (o.note || { status: 200, body: { ok: true, found: false, version: 0 } })
  : (q && q.method === "POST" && /timeline/.test(u)) ? (o.save || { status: 200, body: { ok: true, wardsynq: { ok: true, version: 4 } } }) : null });

test("WardSynQ, Send to ER: the note goes to the WardSynQ record, never GIMSR, then the visit closes", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq({ gimsr: true }));
  w.st().assessVals.Chief_complaints_duration = "Chest pain";
  w.E._consultToER(); await settle();
  assert.deepEqual(w.ghis(), []);
  const p = w.posts.find((x) => /queue\/timeline/.test(x.url));
  assert.equal(p.body.vals.Chief_complaints_duration, "Chest pain"); assert.match(p.body.vals.refered_management_plan, /Emergency/);
  assert.ok(w.events.some((e) => e.type === "smd:consult-emergency"));
  assert.ok(!w.el.classList.contains("on"), "closed once saved");
});

test("WardSynQ, Send to ER when the save fails: the patient is still escalated, once, and the note stays open", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq({ save: { status: 502, body: { ok: false, error: "x" } } }));
  w.E._consultToER(); await settle(); w.E._consultToER(); await settle();
  assert.equal(w.events.filter((e) => e.type === "smd:consult-emergency").length, 1, "the queue must not advance twice");
  assert.ok(w.el.classList.contains("on"), "typed notes are not thrown away");
});

test("on-device consult, Send to ER: saved on the phone, nothing sent to GIMSR", async () => {
  const w = await openFrom("connect", { ghisPatientId: "FHIR-77" }, { gimsr: true });
  w.st().assessVals.Chief_complaints_duration = "Chest pain"; w.E._consultToER(); await settle();
  assert.deepEqual(w.ghis(), []); assert.equal(w.win.SMD_CLINIC.localStore.getConsult("cx:org1:FHIR-77:V9").Chief_complaints_duration, "Chest pain");
  assert.ok(!Object.values(w.ls).some((v) => v.includes("Chest pain")), "and it is encrypted on the phone");
  assert.ok(w.events.some((e) => e.type === "smd:consult-emergency"));
});

test("WardSynQ reopen: the saved note is back in the form and the next save names the version it edits", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1", vitals: { pulse: "90", spo2: "97" } },
    wsq({ note: { status: 200, body: { ok: true, found: true, version: 3, vals: { Chief_complaints_duration: "Fever", Pulse: "88", Diabetes_yesNo: "Y" } } } }));
  const v = w.st().assessVals;
  assert.equal(v.Chief_complaints_duration, "Fever"); assert.equal(v.Diabetes_yesNo, "Y");
  assert.equal(v.Pulse, "88", "the saved value wins over triage"); assert.equal(v.spo2, "97", "triage fills what the note left blank");
  w.E._submitAssessment(); await settle();
  assert.equal(w.posts.at(-1).body.baseVersion, 3);
  w.E._submitAssessment(); await settle();
  assert.equal(w.posts.at(-1).body.baseVersion, 4, "and the save after that edits the version just written");
});

test("WardSynQ reopen: an unreadable note shows an error and cannot be saved over", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq({ note: { status: 502, body: { ok: false } } }));
  assert.ok(w.st().assessErr);
  w.E._submitAssessment(); w.E._consultToER(); await settle();
  assert.deepEqual(w.posts.filter((p) => /timeline/.test(p.url)), []);
  assert.ok(w.events.some((e) => e.type === "smd:consult-emergency"), "an emergency is never held up by a failed read");
});

test("WardSynQ reopen: a signed note opens locked", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq({ note: { status: 200, body: { ok: true, found: true, version: 2, vals: {}, signedBy: "fb:dr", signedOn: "2027-01-01T10:00:00Z" } } }));
  assert.ok(w.st().assessAuthorized);
  w.E._submitAssessment(); await settle();
  assert.deepEqual(w.posts, []);
});

test("WardSynQ save refused because someone else saved first: says so in plain words", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq({ save: { status: 409, body: { ok: false, error: "record_refused", wardsynq: { error: "version_conflict" } } } }));
  w.E._submitAssessment(); await settle();
  assert.match(w.toasts.at(-1), /changed|someone else/i); assert.ok(!/version_conflict/.test(w.toasts.at(-1)));
});

test("WardSynQ ticket with no hospital number: never falls back to phone storage", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "" }, wsq());
  assert.equal(w.st().source, "wardsynq");
  assert.equal(w.win.SMD_CLINIC.listPatients().length, 0);
});

test("a dictated medicine opens the ordering form with what was dictated, and the drug is still picked by the doctor", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq());
  w.st().scribeRx = { rows: [{ drug: "Dolo", generic: "Paracetamol", strength: "650 mg", dose: "1 tab", freq: "TDS", duration: "5 days", route: "oral", verbatim: "x" }], unparsed: [] };
  w.E._scribeRxOrder(0);
  assert.equal(w.st().tab, "meds"); assert.equal(w.st().medQuery, "Paracetamol");
  assert.ok(!w.st().medDraft.drug, "nothing is ordered or chosen for the doctor");
  w.st().medResults = [{ id: "D1", name: "Paracetamol 650" }]; w.E._pickDrug(0);
  const d = w.st().medDraft;
  assert.equal(d.drug.id, "D1"); assert.equal(d.frequency, "TDS"); assert.equal(d.duration, "5 days"); assert.equal(d.route, "oral");
  assert.match(d.remarks, /650 mg/); assert.match(d.remarks, /1 tab/);
});

test("GIMSR save that lands after the doctor moved on is filed under the patient it was written for", async () => {
  let release; const held = new Promise((r) => { release = r; });
  const w = await openFrom("ghis", { ghisPatientId: "G1" }, { gimsr: true });
  const st = w.st(); st.assessLoaded = true; st.assessErr = ""; st.assessVals = { Chief_complaints_duration: "Patient one" };
  w.hold(held);
  w.E._submitAssessment(); await settle();
  w.win.QUEUE._st.tickets.push({ id: "t2", name: "Second", ghisPatientId: "G2", visitId: "V2" });
  w.win.QUEUE._openTicketEmr("t2", "assess"); await settle();
  w.st().assessVals = { Chief_complaints_duration: "Patient two, still typing" };
  release(); await settle(); await settle();
  const p = w.posts.find((x) => /queue\/timeline/.test(x.url));
  assert.ok(p); assert.equal(p.body.ticketId, "t1");
  assert.ok(!w.st().savedConsult, "patient two is not marked saved");
});

test("review panel: evidence named by scribe key is matched to the form field it filled", async () => {
  const w = await openFrom("wardsynq", { ghisPatientId: "SMD-1" }, wsq());
  w.E._applyRefine({ emrFields: { cc: "Fever x 3 days", pastHx: "Asthma" }, suggestions: {}, ground: { sources: { cc: "I have fever for 3 days", pastHx: "x" }, ungroundedFields: ["pastHx"] } });
  w.E._applyVoice({ updates: [{ field: "pulse", value: "88", applied: true }] });
  const s = w.st(), rows = w.E._buildReviewRows([...new Set([...s.scribeFilledFields, "Pulse"])], s.assessVals, {}, s.scribeGround);
  const sup = Object.fromEntries(rows.map((r) => [r.field, r.supported]));
  assert.notEqual(sup.Chief_complaints_duration, false, "said in the recording");
  assert.equal(sup.History_past_illness, false, "its quote was not in the recording");
  assert.equal(sup.Pulse, null, "read straight from the speech on the phone: the model cites nothing for it, which is not a warning");
});
