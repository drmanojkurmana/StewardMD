/* wardsynq-icu-bridge.js: the ward chart opened in the ICU dashboard, and typed ICU vitals saved back.
 * The REAL icu.js, autofetch.js and bridge run together in a vm. Only the ward side (WARD.bridge) and the browser are stood in;
 * ward.js's own half is exercised at the end with the real ward.js and ward-offline.js. */
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
const H = 3600000;

function browser() {
  const mem = {};
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === "style" || k === "dataset" ? {} : k === "classList" ? { add() {}, remove() {}, toggle() {}, contains: () => false } : k === "querySelectorAll" ? () => [] : k === "querySelector" ? () => null : k in t ? t[k] : () => null), set: (t, k, v) => { t[k] = v; return true; } });
  const w = { navigator: { onLine: true }, location: { search: "", hash: "", href: "https://x/" }, toasts: [], console, Date, Promise, Uint8Array, URL, URLSearchParams, atob, btoa };
  w.setTimeout = (f, n) => { const t = setTimeout(f, Math.min(n || 0, 5)); return t; }; w.clearTimeout = clearTimeout; w.setInterval = () => 0; w.clearInterval = () => {};
  w.requestAnimationFrame = (f) => setTimeout(f, 0);
  w.crypto = globalThis.crypto;
  w.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }, key: () => null, length: 0 };
  w.sessionStorage = w.localStorage;
  w.document = { readyState: "complete", body: el(), head: el(), documentElement: el(), createElement: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
  w.addEventListener = () => {}; w.removeEventListener = () => {}; w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} });
  w.toast = (m) => w.toasts.push(m);
  w.fetch = () => Promise.reject(new Error("no network in this test"));
  w.window = w; w.self = w; w.globalThis = w;
  return vm.createContext(w);
}
const CHART = { orgId: "hosp-a", patientId: "opd-pat-1001", encounterId: "wsq-enc-1", name: "Asha Rao", mrn: "MR1001", ward: "ICU 1", bed: "B4", demo: false };
const T = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const vit = (code, value, unit, ts, ref) => ({ resourceType: "Observation", id: "o" + Math.random(), subject: { reference: ref || "Patient/p1" }, category: [{ coding: [{ code: "vital-signs" }] }], code: { coding: [{ code }], text: code }, effectiveDateTime: ts == null ? undefined : iso(ts), valueQuantity: { value, unit } });
const lab = (name, value, unit, ts, ref) => ({ resourceType: "Observation", id: "l" + Math.random(), subject: { reference: ref || "Patient/p1" }, category: [{ coding: [{ code: "laboratory" }] }], code: { text: name }, effectiveDateTime: ts == null ? undefined : iso(ts), ...(typeof value === "number" ? { valueQuantity: { value, unit } } : { valueString: value }) });
const PATIENT = { resourceType: "Patient", id: "p1", identifier: [{ value: "MR1001" }], name: [{ text: "Asha Rao" }], gender: "female", birthDate: "1970-01-01" };
const RECORD = () => [PATIENT,
  vit("8867-4", 112, "/min", T - 2 * H), vit("8480-6", 88, "mm[Hg]", T - 2 * H), vit("8462-4", 50, "mm[Hg]", T - 2 * H), vit("8310-5", 101.3, "[degF]", T - 3 * H), vit("59408-5", 93, "%", T - 30 * H),
  vit("29463-7", 132, "[lb_av]", T - 50 * H),
  lab("Creatinine", 176.8, "umol/L", T - 40 * H), lab("Creatinine", 3.1, "mg/dL", T - 5 * H), lab("Potassium", 5.9, "mmol/L", T - 5 * H), lab("Haemoglobin", 92, "g/L", T - 5 * H), lab("Platelets", 1200, "10*9/L", T - 5 * H),
  lab("Sodium", 131, undefined, T - 5 * H), lab("Magnesium", 2.1, "mg/dL", null), lab("Lactate", "Haemolysed", "", T - 5 * H), lab("Chloride", 99, "mmol/L", T - 5 * H, "Patient/other"),
  { resourceType: "AllergyIntolerance", id: "a1", patient: { reference: "Patient/p1" }, code: { text: "Penicillin" }, clinicalStatus: { coding: [{ code: "active" }] }, reaction: [{ manifestation: [{ text: "rash" }] }] },
  { resourceType: "DiagnosticReport", id: "d1", status: "final", subject: { reference: "Patient/p1" }, code: { text: "Chest X-ray" }, conclusion: "Right lower zone consolidation", effectiveDateTime: iso(T - 6 * H) },
  { resourceType: "DiagnosticReport", id: "d2", status: "final", subject: { reference: "Patient/p1" }, code: { text: "Blood culture" }, conclusion: "No growth", effectiveDateTime: iso(T - 6 * H) }];

function app(opts = {}) {
  const w = browser();
  w.sent = []; w.reads = []; w.ghis = [];
  w.record = opts.record || RECORD();
  w.answer = opts.answer || ((b) => ({ state: "answered", answer: { ok: true, written: Object.keys(b.vitals).length, observations: Object.keys(b.vitals).filter((k) => !/Unit$/.test(k)).map((k) => ({ id: "wsq-ward-vitals-wsq-enc-1-1-" + k, written: 1 })) } }));
  w.WARD = { bridge: { chart: () => ({ ...CHART, ...(opts.chart || {}) }), hospital: () => Promise.resolve("City Hospital"), leave: () => true, show: (...a) => { w.shown = a; },
    read: (o, p, n) => { w.reads.push([o, p, n]); return opts.read ? opts.read(n) : Promise.resolve({ resourceType: "Bundle", entry: w.record.map((resource) => ({ resource })) }); },
    saveVitals: (b) => { w.sent.push(plain(b)); return Promise.resolve().then(() => w.answer(b)); } } };
  w.GHIS = { getToken: () => "t", isConnected: () => true, fetchImagingIntoICU: (p) => w.ghis.push(["img", p]), loadIntoICU: (p) => w.ghis.push(["load", p]), pickPatient: () => w.ghis.push(["pick"]) };
  vm.runInContext(read("icu.js"), w, { filename: "icu.js" });
  if (!w.ICU.beginPatientImport || opts.gate) {
    // The contract icu.js keeps (ok, switched, reason, message): stood in only where this icu.js has none.
    const real = !!w.ICU.beginPatientImport, id = (x) => [x.patientId, x.source, x.hospitalId || ""].join("|");
    w.ICU.beginPatientImport = opts.gate || ((b) => { const cur = w.ICU_STATE.wardSync, sw = !!cur.patientId && id(cur) !== id(b); if (sw) w.ICU.reset(); Object.assign(w.ICU_STATE.wardSync, { patientId: b.patientId, source: b.source, hospitalId: b.hospitalId || "" }); return { ok: true, switched: sw }; });
    if (!real) { const f = w.ICU.ingestWardHistory; w.ICU.ingestWardHistory = (b) => { if (b.patientId) w.ICU.beginPatientImport(b); return f(b); }; }
  }
  vm.runInContext(read("wardsynq-icu-bridge.js"), w, { filename: "wardsynq-icu-bridge.js" });
  w.B = w.SMD_WSQ_ICU; w.S = w.ICU_STATE;
  w.type = (vitals) => w.ICU.ingestFromWard({ source: "Manual", vitals });
  return w;
}
const states = (w) => Object.fromEntries((w.S.wsq.charted || []).map((c) => [c.k, c.st]));

test("the chart arrives with its own units and its own times", async () => {
  const w = app(); const r = await w.B.load({ ...CHART, hospital: "City Hospital" });
  assert.equal(r.ok, true, r.message);
  const S = plain(w.S);
  assert.equal(S.patient.name, "Asha Rao"); assert.equal(S.patient.mrn, "MR1001"); assert.equal(S.patient.bed, "B4"); assert.equal(S.patient.sex, "F");
  assert.equal(S.patient.weightKg, 59.9, "132 lb is 59.9 kg"); assert.equal(S.patient.allergies, "Penicillin (rash)");
  assert.equal(S.labs.recent.creat, 3.1, "newest creatinine"); assert.equal(S.labs.recent.k, 5.9); assert.equal(S.labs.recent.hb, 9.2, "92 g/L is 9.2 g/dL"); assert.equal(S.labs.recent.plt, 1200, "a high platelet count is not divided by 1000");
  assert.equal(S.labs.trends.find((t) => t.creat === 2).ts, T - 40 * H, "176.8 umol/L is 2 mg/dL, on its own date"); assert.equal(S.src.creat.ts, T - 5 * H);
  const hr = S.vitals.find((v) => v.hr === 112); assert.equal(hr.ts, T - 2 * H); assert.equal(hr.sbp, 88);
  assert.equal(S.vitals.find((v) => v.temp != null).temp, 38.5, "101.3 F is 38.5 C"); assert.equal(S.vitals.find((v) => v.temp != null).ts, T - 3 * H);
  assert.equal(S.imaging.length, 1, "an X-ray report, not a culture"); assert.equal(S.imaging[0].reportDateTime, T - 6 * H);
});
test("what cannot be trusted is left out and named: old vitals, no unit, no date, another patient's row", async () => {
  const w = app(); await w.B.load({ ...CHART, hospital: "City Hospital" }); const S = plain(w.S);
  assert.ok(!S.vitals.some((v) => v.spo2 != null), "a 30 hour old SpO2 is not current"); assert.equal(S.labs.recent.na, undefined); assert.equal(S.labs.recent.mg, undefined); assert.equal(S.labs.recent.lactate, undefined); assert.equal(S.labs.recent.cl, undefined);
  const b = w.B.banner();
  assert.match(b, /WardSynQ record: City Hospital, Asha Rao, MR1001\. Data as of /); assert.match(b, /Older than 24 hours, not loaded: SpO₂/); assert.match(b, /unit missing or not known: Sodium/); assert.match(b, /1 undated entry not loaded/); assert.match(b, /Refresh/); assert.match(b, /Back to ward/); assert.doesNotMatch(b, /Save to WardSynQ/, "nothing typed yet");
});
test("no guard in the ICU, or a guard that says no: nothing is loaded", async () => {
  let w = app(); delete w.ICU.beginPatientImport; let r = await w.B.load(CHART); assert.equal(r.ok, false); assert.match(r.message, /Update the app/); assert.equal(w.reads.length, 0);
  w = app({ gate: () => ({ ok: false, reason: "unsynced", message: "Save the open patient first." }) }); r = await w.B.load(CHART);
  assert.equal(r.message, "Save the open patient first."); assert.equal(w.S.vitals.length, 0); assert.deepEqual(plain(w.S.labs.recent), {}); assert.equal(w.S.wsq, null); assert.equal(w.S.patient.name, "");
  w = app({ gate: () => { throw new Error("x"); } }); r = await w.B.load(CHART); assert.equal(r.ok, false); assert.equal(w.S.wsq, null);
});
test("a record for a different MRN, a refusal or no connection loads nothing and says so plainly", async () => {
  let w = app({ record: [{ ...PATIENT, identifier: [{ value: "MR9" }] }, vit("8867-4", 80, "/min", T)] }); let r = await w.B.load(CHART); assert.equal(r.ok, false); assert.match(r.message, /not this patient's/); assert.equal(w.S.vitals.length, 0);
  w = app({ read: () => Promise.resolve({ resourceType: "OperationOutcome", issue: [{ code: "forbidden" }] }) }); r = await w.B.load(CHART); assert.match(r.message, /not allowed/);
  w = app({ read: () => Promise.reject(new TypeError("Failed to fetch")) }); r = await w.B.load(CHART); assert.match(r.message, /No connection/); assert.equal(w.S.wsq, null);
});
test("a long record is read page by page", async () => {
  const w = app({ read: (n) => Promise.resolve({ resourceType: "Bundle", link: n < 1 ? [{ relation: "next" }] : [], entry: (n ? [lab("Potassium", 4.4, "mmol/L", T - H)] : [PATIENT]).map((resource) => ({ resource })) }) });
  await w.B.load(CHART); assert.equal(w.reads.length, 2); assert.equal(w.S.labs.recent.k, 4.4);
});
test("typed vitals go back once, in the ward's own shape, with the time they were charted", async () => {
  const w = app(); await w.B.load(CHART);
  w.type({ hr: 98, sbp: 104, temp: 37.4, uop: 40, gcs: 11, lactate: 3, cvp: 8, map: 70 });
  assert.equal(w.sent.length, 0, "never silent"); assert.match(w.B.banner(), /Save to WardSynQ record \(3\)/);
  const row = plain(w.S.vitals[w.S.vitals.length - 1]);
  const [a, b] = await Promise.all([w.B.save(), w.B.save()]); assert.equal(a.ok, true); assert.equal(b.ok, true);
  assert.equal(w.sent.length, 1, "a double press is one request");
  const { idempotencyKey, ...body } = w.sent[0]; assert.match(idempotencyKey, /^icu-[0-9a-f]{32}$/);
  assert.deepEqual(body, { orgId: "hosp-a", encounterId: "wsq-enc-1", patientId: "opd-pat-1001", vitals: { pulse: "98", sbp: "104", temp: "37.4", tempUnit: "C" }, recordedAt: iso(row.ts) });
  assert.deepEqual(states(w), { hr: "saved", sbp: "saved", temp: "saved" });
  const again = await w.B.save(); assert.equal(again.message, "Nothing new to save."); assert.equal(w.sent.length, 1);
});
test("copied values are never sent back, on their own or beside a typed one", async () => {
  const w = app(); await w.B.load(CHART);
  assert.equal((await w.B.save()).message, "Nothing new to save.");
  w.type({ sbp: 96, dbp: 50 });   // the quick BP editor pre-fills both boxes; only the systolic was changed
  await w.B.save(); assert.deepEqual(w.sent[0].vitals, { sbp: "96" }); assert.equal(states(w).dbp, "same"); assert.match(w.B.banner(), /Not sent: same as the value already shown/);
  w.ICU.ingestFromWard({ source: "Imported report", vitals: { hr: 60 } }); w.ICU.ingestMonitor({ hr: 61 }); assert.equal(states(w).hr, undefined, "a photo or a device reading is not a typed entry");
});
test("each reading reports what the server said about it, and a retry keeps the same key and time", async () => {
  const w = app(); await w.B.load(CHART); w.type({ hr: 98, rr: 24 });
  w.answer = () => ({ state: "answered", answer: { ok: true, written: 1, observations: [{ id: "x-1-pulse", written: 1 }, { id: "x-1-rr", error: "write_failed" }] } });
  await w.B.save(); assert.deepEqual(states(w), { hr: "saved", rr: "failed" }); assert.match(w.B.banner(), /Not saved\. Try again\./);
  w.answer = () => ({ state: "answered", answer: { ok: true, written: 0, observations: [{ id: "x-1-rr", skipped: "already_recorded" }] } });
  await w.B.save(); assert.deepEqual(w.sent[1].vitals, { rr: "24" }); assert.equal(w.sent[1].idempotencyKey, w.sent[0].idempotencyKey); assert.equal(w.sent[1].recordedAt, w.sent[0].recordedAt); assert.equal(states(w).rr, "saved");
});
test("ok:true that recorded nothing, and a refusal, are not a save", async () => {
  const w = app(); await w.B.load(CHART); w.type({ hr: 98 });
  w.answer = () => ({ state: "answered", answer: { ok: true, written: 0, skipped: "off" } }); await w.B.save(); assert.equal(states(w).hr, "failed");
  w.answer = () => ({ state: "answered", answer: { ok: false, error: "permission" } }); await w.B.save(); assert.match(w.B.banner(), /You are not allowed to record vitals here/);
});
test("kept offline says it is not in the record, is not sent again, and reads saved once the record has it", async () => {
  const w = app(); await w.B.load(CHART); w.type({ hr: 98 }); const ts = w.S.wsq.charted[0].ts;
  w.answer = () => ({ state: "queued" }); await w.B.save(); assert.equal(states(w).hr, "queued"); assert.match(w.B.banner(), /not in the record yet/);
  await w.B.save(); assert.equal(w.sent.length, 1);
  w.type({ rr: 30 }); w.answer = () => ({ state: "refused", why: "device" }); await w.B.save(); assert.equal(states(w).rr, "failed"); assert.match(w.B.banner(), /could not keep it/);
  w.record = [...RECORD(), vit("8867-4", 98, "/min", ts)]; const n = w.S.vitals.length; await w.B.refresh(); assert.equal(states(w).hr, "saved"); assert.equal(w.S.vitals.length, n, "a refresh adds no copies");
});
test("identity: another patient, hospital, stay or MRN in the ICU and nothing is sent", async () => {
  for (const change of [(S) => { S.wardSync.patientId = "opd-pat-2"; }, (S) => { S.wardSync.hospitalId = "hosp-b"; }, (S) => { S.patient.mrn = "MR2002"; }, (S) => { S.wsq.encounterId = "wsq-enc-2"; }, (S) => { S.wsq.orgId = "hosp-b"; }]) {
    const w = app(); await w.B.load(CHART); w.type({ hr: 98 }); change(w.S); const r = await w.B.save(); assert.equal(r.ok, false); assert.equal(w.sent.length, 0, String(change));
  }
});
test("a GHIS patient, even with the same number, starts empty and takes no unsent entry with it", async () => {
  const w = app(); await w.B.load(CHART); w.type({ hr: 98 });
  w.ICU.ingestWardHistory({ source: "Ward Sync", patientId: CHART.patientId, labs: [] });
  assert.equal(w.S.wsq, null); assert.equal(w.S.vitals.length, 0); assert.equal(w.B.banner(), ""); assert.equal((await w.B.save()).ok, false); assert.equal(w.sent.length, 0);
});
test("a value corrected in the ICU survives a refresh; one that was only copied is updated", async () => {
  const w = app(); await w.B.load(CHART); w.S.patient.weightKg = 64; w.record = w.record.map((r) => (r === PATIENT ? { ...PATIENT, name: [{ text: "Asha R Rao" }] } : r));
  await w.B.refresh(); assert.equal(w.S.patient.weightKg, 64); assert.equal(w.S.patient.name, "Asha R Rao");
});
test("auto-fetch never asks GHIS for a WardSynQ patient, and still does for a GHIS one", async () => {
  const w = app(); vm.runInContext(read("autofetch.js"), w, { filename: "autofetch.js" });
  await w.B.load(CHART); assert.equal(w.SMD_AUTOFETCH.curWardPid(), "");
  assert.equal(await w.SMD_AUTOFETCH.refreshNow(CHART.patientId, { force: true }), false); assert.deepEqual(plain(w.ghis), []);
  w.ICU.ingestWardHistory({ source: "Ward Sync", patientId: "G77", labs: [] }); assert.equal(w.SMD_AUTOFETCH.curWardPid(), "G77");
  await w.SMD_AUTOFETCH.refreshNow("G77", { force: true }); assert.deepEqual(plain(w.ghis), [["load", "G77"]]);
});

test("the open button: the ward lets go, the ICU opens, and Back returns to the same chart", async () => {
  const w = app(); const left = []; w.WARD.bridge.leave = (ask) => { left.push(ask); return true; }; w.ICU.open = (t) => { w.opened = t; };
  const r = await w.B.open(); assert.equal(r.ok, true); assert.deepEqual(left, [true, false]); assert.equal(w.opened, "overview"); assert.match(w.B.banner(), /City Hospital/);
  w.ICU.close = () => { w.closed = 1; }; w.B.act("back"); assert.equal(w.closed, 1); assert.deepEqual(plain(w.shown), ["hosp-a", "wsq-enc-1"]);
  const no = app({ gate: () => ({ ok: false, message: "The open patient is still loading. Try again in a moment." }) }); no.WARD.bridge.leave = (ask) => { assert.equal(ask, true, "a refused open leaves the ward as it was"); return true; }; no.ICU.open = () => assert.fail("opened");
  await no.B.open(); assert.match(no.toasts.join(" "), /still loading/);
  const dirty = app(); dirty.WARD.bridge.leave = () => false; await dirty.B.open(); assert.equal(dirty.reads.length, 0); assert.match(dirty.toasts.join(" "), /unsaved entries/);
});
test("unsent entries stay with their own patient when another is opened, and can be sent when that patient is back", async (t) => {
  const w = app(); if (!w.ICU.importToken) return t.skip("needs the ICU's own import gate");
  await w.B.load(CHART); w.type({ hr: 98 }); w.ICU.ingestWardHistory({ source: "Ward Sync", patientId: "G77", patient: { name: "Someone Else" }, labs: [] });
  assert.equal((await w.B.save()).ok, false); assert.equal(w.sent.length, 0);
  await w.B.load(CHART); assert.equal(w.S.vitals.filter((v) => v.hr === 112).length, 1, "nothing doubled");
  assert.equal(w.S.vitals.filter((v) => v.hr === 98).length, 1, "what was charted before is still there"); assert.deepEqual(states(w), { hr: "ready" });
  await w.B.save(); assert.deepEqual(w.sent[0].vitals, { pulse: "98" });
});

/* ---- ward.js's half, on the real ward.js ---- */
function ward(fetch, online = true) {
  const w = browser(); w.navigator.onLine = online; w.localStorage.setItem("smd_opd_staff_tok", "tok"); w.calls = [];
  w.fetch = (u, o) => { w.calls.push([u, o]); return fetch(u, o); };
  vm.runInContext(read("ward-offline.js"), w); vm.runInContext(read("ward.js"), w, { filename: "ward.js" });
  w.WARD._st.orgId = "hosp-a"; w.WARD._st.view = "chart"; w.WARD._st.sel = { encounterId: "wsq-enc-1", patientId: "opd-pat-1001", name: "Asha Rao", mrn: "MR1001", ward: "ICU 1", bed: "B4", class: "ICU" };
  return w;
}
const BODY = { orgId: "hosp-a", encounterId: "wsq-enc-1", patientId: "opd-pat-1001", vitals: { pulse: "98" }, recordedAt: iso(T), idempotencyKey: "icu-1" };
test("ward.js posts the same route and body its own vitals card uses, and only for the hospital it is on", async () => {
  const w = ward(() => Promise.resolve({ json: () => Promise.resolve({ ok: true, written: 1, observations: [] }) }));
  assert.deepEqual(plain(w.WARD.bridge.chart()), { ...CHART });
  const r = await w.WARD.bridge.saveVitals({ ...BODY }); assert.equal(r.state, "answered");
  const [url, o] = w.calls[0]; assert.equal(url, "/api/queue/ward/vitals"); assert.equal(o.method, "POST"); assert.deepEqual(JSON.parse(o.body), BODY); assert.equal(o.headers["X-Staff-Token"], "tok");
  const no = await w.WARD.bridge.saveVitals({ ...BODY, orgId: "hosp-b" }); assert.equal(no.state, "refused"); assert.equal(w.calls.length, 1);
  await assert.rejects(w.WARD.bridge.read("hosp-b", "p", 0)); assert.equal(w.calls.length, 1);
});
test("offline, a device that cannot keep the entry says so instead of claiming it is queued", async () => {
  const w = ward(() => Promise.reject(new Error("down")), false); const r = await w.WARD.bridge.saveVitals({ ...BODY });
  assert.deepEqual(plain(r), { state: "refused", why: "device" }); assert.equal(w.calls.length, 0);
});
test("the ward draws the button only where the ICU bridge is loaded", () => {
  const w = ward(() => new Promise(() => {})); assert.doesNotMatch(w.WARD._render(w.WARD._st), /icubridge/);
  vm.runInContext(read("wardsynq-icu-bridge.js"), w); assert.match(w.WARD._render(w.WARD._st), /data-w-act="icubridge"/);
});
