/* StewardMD <-> WardSynQ, the whole way round: hospital picker, ward, transfer, ICU dashboard, save, back, another
 * hospital, sign-out, restart. The REAL client files run together in one window (test/helpers/mini-dom.mjs) and every
 * request goes to the REAL route handler over an in-memory store. Things are pressed on the screen, not called.
 *
 * Stood in for: the browser, Firebase sign-in and the check of its token (a made-up bearer becomes the harness's test
 * identity), Firestore and D1, Apple's push service, and home.js: its Ward Sync button is openGHIS() here, its ICU
 * button ICU.open(), and its Sign out button is added by the test. All patients are made up.
 * node --test --import ./test/_appcheck-standin.mjs --experimental-test-module-mocks --experimental-sqlite test/wardsynq-stewardmd-flow.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import {
  H, ENV, docs, queue, seedHospital, as, registerDevice, idFor, sanitize, EXTRA_TENANTS,
  sent as pushed, ORG, DOCTOR, NURSE, LAB,
} from "./_wardsynq-alert-harness.mjs";
import { miniDocument } from "./helpers/mini-dom.mjs";
const src = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Files the page is still loading on demand. quiet() waits for them, so a slow machine is not read as a screen that did not open.
let loading = 0; const SLOW = Number(process.env.FLOW_SLOW_LOAD) || 0;
const FILES = ["demo-hospital.js", "signout-fix.js", "hospital-auth.js", "ward-offline.js", "icu-timeline.js", "calculators.js", "icu-autoscores.js", "icu.js", "wardsynq-icu-bridge.js", "ward.js", "ghis-ward.js"];

// A button's own words: icon names are ligatures, not text a person reads.
const words = (b, sel) => (/^\[data-w-act\^?="open:/.test(sel) ? "(the patient)" : [...b.querySelectorAll("*")].reduce((t, e) => (e.classList.contains("material-symbols-outlined") ? t.replace(e.textContent, "") : t), b.textContent).replace(/[^\w\s()\/&-]/g, "").trim());

function phone(email, ls = new Map(), lazy = false) {
  const doc = miniDocument(), win = {}, calls = [], toasts = [], log = [], taps = [];
  const store = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k), key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
  const user = email && { uid: idFor(email), email, displayName: "Dr " + email.split("@")[0], getIdToken: () => Promise.resolve("jwt:" + email) };
  const w = {
    document: doc, localStorage: store, sessionStorage: store, console: { log() {}, warn() {}, error() {}, info() {} }, Date, Promise, URL, URLSearchParams, Uint8Array, atob, btoa, crypto: globalThis.crypto, TextEncoder, TextDecoder,
    navigator: { onLine: true, userAgent: "node", vibrate() {} }, location: { hostname: "stewardmd.in", href: "https://stewardmd.in/", search: "", hash: "", reload: () => log.push("reload") }, innerWidth: 400,
    setTimeout: (f, n) => setTimeout(f, Math.min(n || 0, 5)), clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: (f) => setTimeout(f, 0), matchMedia: () => ({ matches: false, addListener() {}, addEventListener() {} }), scrollTo() {}, scrollY: 0,
    getComputedStyle: () => ({}), confirm: () => true, alert: (m) => toasts.push(m), toast: (m) => toasts.push(m),
    addEventListener: (t, f) => (win[t] ||= []).push(f), removeEventListener() {}, dispatchEvent: (e) => { (win[e.type] || []).forEach((f) => f(e)); return true; }, Event: class { constructor(t) { this.type = t; } },
    fetch: async (url, o = {}) => {
      const path = String(url).replace(/^https?:\/\/[^/]+/, ""), h = { ...(o.headers || {}) }, m = /^Bearer jwt:(.+)$/.exec(h.Authorization || "");
      delete h.Authorization; if (m) h["Cf-Access-Authenticated-User-Email"] = m[1];
      const c = { path, method: o.method || "GET", headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : null }; calls.push(c);
      if (!path.startsWith("/api/queue/")) return new Response("{}", { status: 404 });
      const res = await queue({ request: new Request("https://x" + path, { method: c.method, headers: h, body: o.body }), env: ENV, params: { path: path.slice(11).split("?")[0].split("/") } });
      c.status = res.status; c.answer = await res.clone().json().catch(() => null); return res;
    },
  };
  let cb = []; w.SMD_AUTH = { currentUser: user || null, token: () => Promise.resolve(user && w.SMD_AUTH.currentUser ? "jwt:" + email : null), signOut: () => { w.SMD_AUTH.currentUser = null; log.push("firebase"); cb.forEach((f) => f(null)); return Promise.resolve(); }, onAuthStateChanged: (f) => { cb.push(f); setTimeout(() => f(w.SMD_AUTH.currentUser), 0); return () => {}; } };
  w.firebase = { auth: () => w.SMD_AUTH };
  w.window = w; w.self = w; w.globalThis = w; vm.createContext(w);
  const run = (f) => vm.runInContext(src(f), w, { filename: f });
  if (!lazy) FILES.forEach(run);
  else {
    // As the app starts: the real lazy-boot.js with index.html's own two module lists, each file run when its tag is added.
    const ran = []; run("lazy-boot.js"); w.SMD_LAZY_BOOT_RAN = ran;
    const add = doc.head.appendChild.bind(doc.head);
    doc.head.appendChild = (e) => { add(e); const f = String(e.src || "").split("?")[0].slice(1); if (e.localName === "script") { if (FILES.includes(f)) { ran.push(f); run(f); } loading++; setTimeout(() => { if (e.onload) e.onload(); setTimeout(() => loading--, 0); }, SLOW); } return e; };
    for (const name of ["icu", "ward"]) vm.runInContext(new RegExp(`<script>/\\* smd_lazy_boot:[^\\n]*\\("${name}",\\[.*?</script>`).exec(src("index.html"))[0].replace(/^<script>|<\/script>$/g, ""), w);
    FILES.filter((f) => !/^(icu|ward|icu-timeline|wardsynq-icu-bridge|ward-offline)\.js$/.test(f)).forEach(run);
  }
  const p = { w, doc, ls, calls, toasts, log, taps };
  p.quiet = async () => { let n; do { n = calls.length; await sleep(30); } while (loading || n !== calls.length || calls.some((c) => c.status === undefined && c.path.startsWith("/api/queue/"))); await sleep(15); };
  p.has = (sel) => !!doc.querySelector(sel);
  p.tap = async (sel, why) => { const b = doc.querySelector(sel); assert.ok(b, "on the screen: " + sel + "\n" + p.text().slice(0, 1500)); assert.ok(!b.disabled, "can be pressed: " + sel); taps.push(why || words(b, sel)); b.click(); await p.quiet(); };
  p.type = async (form, vals) => {   // Add / update data, the form, its Save and (for vitals) the review sheet
    await p.tap('[data-icu-act="adddata"]'); await p.tap(`[data-icu-act="edit:${form}"]`);
    for (const k in vals) { const e = doc.querySelector(`.icu-sheet [data-k="${k}"]`); assert.ok(e, "a box for " + k); e.value = vals[k]; }
    await p.tap(`[data-icu-act="save:${form}"]`);
    if (form === "monitor") await p.tap("#icuImpConfirm");
  };
  p.text = () => ["smdWard", "icuRoot"].map((id) => doc.getElementById(id)).filter((e) => e && e.classList.contains("on")).map((e) => e.textContent.replace(/\s+/g, " ")).join("\n");
  return p;
}

const T1 = "tenant-wsq", T2 = "tenant-two", ORG2 = "org-two";
async function hospitals() {
  seedHospital({ alerts: { push: { enabled: true } } });
  EXTRA_TENANTS.length = 0; EXTRA_TENANTS.push({ id: T2, name: "Second", status: "active", mode: "live", settings: JSON.stringify({ wardsynq: { orgId: ORG2 } }) });
  // On duty in intensive care around the clock, whatever the hour of the test.
  for (const [id, start, end] of [["ccday", "00:00", "12:00"], ["ccnight", "12:00", "00:00"]]) {
    docs.set(`q_roster_shifts/${ORG}__${id}`, { fields: { orgId: ORG, shiftId: id, name: id, unit: "Critical Care", start, end, minimum: {}, active: true }, updateTime: "t1" });
    for (const n of [-1, 0, 1]) { const date = new Date(Date.now() + n * 86400000).toISOString().slice(0, 10); docs.set(`q_roster_assign/${id}${n}`, { fields: { orgId: ORG, orgMonth: ORG + "|" + date.slice(0, 7), identity: idFor(DOCTOR), date, shiftId: id, status: "active" }, updateTime: "t1" }); }
  }
  docs.set(`q_orgs/${ORG2}`, { fields: { id: ORG2, code: "SMD-SECND2", name: "Second Hospital", kind: "clinic", mode: "wardsynq", connectTenantId: T2, ownerUid: "cfa:nobody", createdAt: 1, wardsynq: {} }, updateTime: "t1" });
  docs.set(`q_members/${sanitize(ORG2)}__${sanitize(idFor(DOCTOR))}`, { fields: { orgId: ORG2, identity: idFor(DOCTOR), role: "doctor", active: true }, updateTime: "t1" });
  for (const [org, id, name, type] of [[ORG, "w1", "Medical A", "general"], [ORG, "w2", "Critical Care", "ICU"], [ORG2, "z1", "Critical Care", "ICU"]]) {
    docs.set(`q_wards/${id}`, { fields: { id, orgId: org, departmentId: null, name, code: "", type, active: true }, updateTime: "t1" });
    for (const b of ["1", "2"]) docs.set(`q_beds/${id}-${b}`, { fields: { id: `${id}-${b}`, orgId: org, wardId: id, name: b, state: "available", active: true }, updateTime: "t1" });
  }
}
const H1 = 3600000;
const TYPED = { hr: "118", sbp: "92", dbp: "55", rr: "26", spo2: "90", temp: "38.6", o2: "Yes" };   // NEWS2 13 with the ward's "Alert"
const vitalsOf = async (pid, t = T1) => (await H.RECORD.byPatient(t, "Observation", pid)).filter((o) => o.category === "vital-signs").map((o) => ({ id: o.id, code: o.code, value: o.value, by: JSON.stringify(o.writtenBy) }));
const deviceOn = async (a, mrn, id) => ok(await as(NURSE, "/ward/device-associate", "POST", { orgId: ORG, association: { device: { deviceId: id, assetTag: "AT-" + id, kind: "monitor" }, patient: { id: a.patientId }, encounterId: a.encounterId, scannedWristband: mrn, scannedAssetTag: "AT-" + id } }));
const reading = (deviceId) => as(NURSE, "/ward/device-ingest", "POST", { orgId: ORG, reading: { deviceId, code: "8867-4", value: 88, unit: "/min", signalQualityIndex: 95, measuredAt: new Date().toISOString() } });
async function result(who, test, value, unit, at) {
  const o = ok(await as(DOCTOR, "/ward/investigation", "POST", { orgId: ORG, encounterId: who.encounterId, code: test, category: "laboratory" }));
  ok(await as(LAB, "/ward/collect", "POST", { orgId: ORG, serviceRequestId: o.orderId, specimenType: "Serum" }));
  ok(await as(LAB, "/ward/release-result", "POST", { orgId: ORG, serviceRequestId: o.orderId, status: "final", reportedAt: new Date(at).toISOString(), tests: [{ test, value, unit }] }));
}
const ok = (r) => { assert.equal(r.__status, 200, JSON.stringify(r)); return r; };


/** A second, plain start: one patient in the ICU ward with nothing charted, and the doctor on their chart. */
async function admitted() {
  const reg = ok(await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Dev Testpatient", mobile: "9876501209", gender: "male", ageYears: 50 }));
  const a = ok(await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG, mrn: reg.mrn, ward: "Critical Care", bed: "2" }));
  const p = phone(DOCTOR); await p.quiet(); p.w.openGHIS(); await p.quiet(); await p.tap(`[data-ws-hosp="${ORG}"]`); await p.tap(`[data-w-act="open:${a.encounterId}"]`);
  return { p, a };
}
async function flow() {
  await hospitals();
  // The hospital before the doctor arrives: a patient on a general ward with an allergy, results, vitals and a monitor.
  const reg = ok(await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Asha Testpatient", mobile: "9876501201", gender: "female", ageYears: 60 }));
  const a = ok(await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG, mrn: reg.mrn, ward: "Medical A", bed: "1" }));
  const who = { orgId: ORG, encounterId: a.encounterId, patientId: a.patientId };
  ok(await as(DOCTOR, "/ward/allergy", "POST", { orgId: ORG, patientId: a.patientId, substance: "Penicillin", reaction: "rash" }));
  ok(await as(DOCTOR, "/ward/allergy", "POST", { orgId: ORG, patientId: a.patientId, substance: "Banana", reaction: "wheeze" }));   // not in the hospital's content
  await registerDevice(DOCTOR, "a".repeat(64));
  const WARD_VITALS = { rr: "16", spo2: "98", o2: "0", sbp: "121", dbp: "77", pulse: "81", temp: "98.6", tempUnit: "F", weight: "61", weightUnit: "kg", acvpu: "A" };
  ok(await as(NURSE, "/ward/vitals", "POST", { ...who, vitals: WARD_VITALS, recordedAt: new Date(Date.now() - 2 * H1).toISOString() }));
  const labAt = Date.now() - 3 * H1;
  for (const [t, value, unit] of [["Potassium", 5.9, "mmol/L"], ["Creatinine", 176.8, "umol/L"]]) await result(who, t, value, unit, labAt);
  await deviceOn(a, reg.mrn, "mon-1"); assert.equal((await reading("mon-1")).__status, 200, "the monitor charts before the move");

  const p = phone(DOCTOR); await p.quiet();
  // The ICU dashboard already holds a different patient, typed by hand.
  p.w.ICU.open("overview"); await p.quiet();
  await p.type("patient", { name: "Bala Handtyped", mrn: "HT-1", weightKg: "88", allergies: "Aspirin" });
  await p.type("monitor", { hr: "61", sbp: "140", dbp: "90" });
  p.w.ICU.close(); p.taps.length = 0;

  // 1. Hospitals come from the server; a made-up code opens nothing.
  const bad = await p.w.SMD_WSQ_LINK.find("SMD-MADEUP");
  assert.equal(bad.state, "notmember"); assert.match(p.w.SMD_WSQ_LINK.message(bad.state), /not a member/);
  assert.equal(p.ls.has("smd_opd_workplace"), false);
  assert.equal((await p.w.SMD_WSQ_LINK.find("smd-ward01")).org.id, ORG);
  p.w.openGHIS(); await p.quiet();
  assert.deepEqual(p.doc.querySelectorAll("[data-ws-hosp]").map((b) => b.getAttribute("data-ws-hosp")).sort(), [ORG2, ORG].sort());
  await p.tap(`[data-ws-hosp="${ORG}"]`);

  // 2. That hospital's ward, the right person on the strip, the right chart.
  assert.equal(p.ls.get("smd_opd_workplace"), "wardsynq:" + ORG);
  assert.match(p.doc.getElementById("wActing").textContent, /Acting as Dr doctor, doctor/);
  await p.tap(`[data-w-act="open:${a.encounterId}"]`);
  assert.match(p.text(), /Asha Testpatient/); assert.match(p.text(), /Medical A/);

  // 3. The move to an ICU-type ward.
  await p.tap('[data-w-act="move"]'); await p.tap('[data-w-act="pickbed:Critical Care|1"]'); await p.tap('[data-w-act="askok"]');
  assert.match(p.text(), /Moved to Critical Care, bed 1\. Stay type is now ICU\. Monitors unlinked: mon-1/);
  const late = await reading("mon-1"); assert.equal(late.ok, false); assert.equal(late.error, "NOT_ASSOCIATED");
  assert.equal((await H.RECORD.latest(T1, "Encounter", a.encounterId)).class, "ICU");
  assert.equal(p.taps.length, 5, "taps, hospital picker to moved: " + p.taps.join(" | ")); p.taps.length = 0;

  // 4. Open in ICU.
  await p.tap(`[data-w-act="open:${a.encounterId}"]`);
  const before = await vitalsOf(a.patientId);
  await p.tap('[data-w-act="icubridge"]');
  let S = plain(p.w.ICU_STATE);
  assert.equal(S.patient.name, "Asha Testpatient"); assert.equal(S.patient.mrn, reg.mrn); assert.equal(S.patient.weightKg, 61); assert.equal(S.patient.allergies.split(", ").sort().join("; "), "Banana (wheeze); Penicillin [penicillins] (rash)", "in the words they were reported in"); assert.equal(S.patient.bed, "1");
  assert.equal(S.labs.recent.k, 5.9); assert.equal(S.labs.recent.creat, 2, "176.8 umol/L"); assert.equal(S.src.k.ts, labAt);
  assert.ok(S.vitals.some((v) => v.hr === 81 && v.sbp === 121 && v.spo2 === 98 && v.temp === 37), JSON.stringify(S.vitals));
  assert.doesNotMatch(JSON.stringify(S), /Handtyped|HT-1|Aspirin/); assert.ok(!S.vitals.some((v) => v.hr === 61 || v.sbp === 140));
  const kept = p.w.ICU.listPatients(); assert.equal(kept.length, 1); assert.equal(kept[0].name, "Bala Handtyped"); assert.equal(kept[0].state.patient.allergies, "Aspirin"); assert.ok(!kept[0].state.vitals.some((v) => v.hr === 81));
  assert.match(p.toasts.join(" "), /Bala Handtyped was kept in Saved patients/);
  assert.match(p.text(), /WardSynQ record: WSQ Ward Hospital, Asha Testpatient/);
  assert.ok(!p.has('[data-icu-act="wsq:save"]'), "nothing typed, nothing to save");

  // 5. New vitals typed in the ICU, saved to the record.
  await p.type("monitor", TYPED);
  assert.deepEqual(await vitalsOf(a.patientId), before, "typing alone sends nothing");
  await p.tap('[data-icu-act="wsq:save"]');
  const added = (await vitalsOf(a.patientId)).slice(before.length), codes = Object.fromEntries(added.map((o) => [o.code, o.value]));
  assert.deepEqual(codes, { "8480-6": 92, "8462-4": 55, "8867-4": 118, "9279-1": 26, "59408-5": 90, "8310-5": 38.6, "80288-4": 1 }, "exactly the typed ones");
  for (const o of added) assert.match(o.by, new RegExp(idFor(DOCTOR)));
  assert.ok(!p.has('[data-icu-act="wsq:save"]')); assert.match(p.text(), /Extra oxygen Yes , .*? Saved\./);
  const sentBody = p.calls.filter((c) => c.path === "/api/queue/ward/vitals").pop();
  await p.w.fetch("/api/queue/ward/vitals", { method: "POST", headers: sentBody.headers, body: JSON.stringify(sentBody.body) });
  assert.equal((await vitalsOf(a.patientId)).length, before.length + 7, "a lost answer sent again is the same write");
  // What the server did about it is on the ICU screen, in the server's words.
  const paging = sentBody.answer.deterioration.paging;
  assert.equal(paging.news2.state, "sent", JSON.stringify(paging)); assert.ok(p.text().includes("Early warning score: " + paging.news2.say), p.text().slice(0, 1500));
  const push = pushed.filter((x) => x.kind === "apns"); assert.ok(push.length >= 1); assert.doesNotMatch(JSON.stringify(push), new RegExp("Asha|" + reg.mrn));

  // 6. Back to the ward.
  p.calls.length = 0;
  await p.tap('[data-icu-act="wsq:back"]');
  assert.ok(!p.w.ICU.isOpen()); assert.match(p.text(), /Asha Testpatient/); assert.equal(p.w.WARD.bridge.chart().encounterId, a.encounterId);
  const score = p.calls.find((c) => /\/ward\/news2/.test(c.path)).answer;
  assert.equal(score.score.total, 13); assert.ok(score.score.scorable);
  const loop = p.calls.find((c) => /\/ward\/criticals/.test(c.path)).answer.loops.find((l) => l.kind === "deterioration");
  assert.equal(loop.value, 13); assert.equal(loop.state, "open"); assert.match(p.text(), /NEWS2/);
  assert.equal(p.calls.find((c) => /\/ward\/flowsheet/.test(c.path)).status, 200); assert.match(p.text(), /118/);
  assert.deepEqual(p.taps, ["(the patient)", "Open in ICU", "Add / update data", "Vitals (monitor)", "Save", "Add to patient context", "Save to WardSynQ record (7)", "Back to ward"], "what a person presses, ward list to ICU and back");
  return { p, a, reg, who };
}

test("Home to ICU and back", async () => { await flow(); });

test("the same patient id at another hospital is another person; signing out leaves nothing for the next account", async () => {
  const { p, a } = await flow();
  // The other hospital happens to use the same ids for somebody else.
  for (const [type, id, change] of [["Patient", a.patientId, { name: "Chitra Elsewhere" }], ["Encounter", a.encounterId, { ward: "Critical Care", bed: "2" }]]) {
    const row = { ...plain(await H.RECORD.latest(T1, type, id)), ...change, version: 1 }; await H.RECORD.append(T2, [row], { audit: [] });
  }
  await p.tap('[data-w-act="icubridge"]');
  await p.type("monitor", { hr: "101" });          // typed for the first hospital's patient, not saved yet
  const kept = await vitalsOf(a.patientId);
  p.w.ICU.close(); p.w.openGHIS(); await p.quiet();
  await p.tap(`[data-ws-hosp="${ORG2}"]`);
  // The ICU still shows the first hospital's patient: saving there now is refused and says what to do.
  p.w.ICU.open("overview"); await p.quiet();
  await p.tap('[data-icu-act="wsq:save"]');
  assert.match(p.text(), /Not saved\. Open this patient's hospital in the ward first/);
  assert.equal((await vitalsOf(a.patientId)).length, kept.length); assert.equal((await vitalsOf(a.patientId, T2)).length, 0);
  p.w.ICU.close();
  await p.tap(`[data-w-act="open:${a.encounterId}"]`); assert.match(p.text(), /Chitra Elsewhere/);
  await p.tap('[data-w-act="icubridge"]');
  const S = plain(p.w.ICU_STATE);
  assert.equal(S.patient.name, "Chitra Elsewhere"); assert.equal(S.wsq.orgId, ORG2); assert.equal(S.vitals.length, 0); assert.deepEqual(S.labs.recent, {}); assert.doesNotMatch(JSON.stringify(S), /Asha|enicillin/);
  assert.ok(!p.has('[data-icu-act="wsq:save"]')); assert.deepEqual(plain(p.w.ICU.listPatients().map((x) => x.name)).sort(), ["Asha Testpatient", "Bala Handtyped"]);
  // Back at the first hospital the unsaved reading is still there and goes to its own patient.
  p.w.ICU.close(); p.w.openGHIS(); await p.quiet(); await p.tap(`[data-ws-hosp="${ORG}"]`); await p.tap(`[data-w-act="open:${a.encounterId}"]`); await p.tap('[data-w-act="icubridge"]');
  assert.equal(p.w.ICU_STATE.patient.name, "Asha Testpatient"); await p.tap('[data-icu-act="wsq:save"]');
  assert.deepEqual((await vitalsOf(a.patientId)).slice(kept.length).map((o) => [o.code, o.value]), [["8867-4", 101]]); assert.equal((await vitalsOf(a.patientId, T2)).length, 0);

  // Sign out from the menu, then somebody else signs in on the same phone.
  const out = p.doc.body.appendChild(p.doc.createElement("button")); out.id = "smdSbSignOut";
  await p.tap("#smdSbSignOut"); await p.quiet();
  assert.deepEqual(p.log, ["firebase", "reload"]); assert.equal(p.w.ICU_STATE.patient.name, ""); assert.equal(p.w.WARD.bridge.chart(), null); assert.equal(p.ls.has("smd_opd_workplace"), false);
  const n = phone(NURSE, p.ls); await n.quiet();
  assert.equal(n.w.ICU_STATE.patient.name, ""); assert.equal(n.w.ICU.listPatients().length, 0); assert.equal(n.w.SMD_WSQ_LINK.open(ORG), "notmember", "not confirmed for this person yet");
  n.w.ICU.open("overview"); await n.quiet(); assert.doesNotMatch(n.text(), /Asha|Bala|Chitra|WardSynQ record/); n.w.ICU.close();
  n.w.openGHIS(); await n.quiet(); assert.deepEqual(n.doc.querySelectorAll("[data-ws-hosp]").map((b) => b.getAttribute("data-ws-hosp")), [ORG], "only their own hospital");
});

test("the app restarts in the ICU: the typed vitals can still be saved, and say what the ward does not take", async () => {
  const { p, a } = await flow();
  await p.tap('[data-w-act="icubridge"]');
  await p.type("monitor", { hr: "99", gcs: "14" });
  const n = phone(DOCTOR, p.ls, true); await n.quiet();
  assert.deepEqual(plain(n.w.SMD_LAZY_BOOT_RAN), [], "nothing of the ICU or the ward is loaded at start");
  n.w.ICU.open("overview"); await n.quiet();
  assert.ok(!n.w.WARD.bridge, "the ward is still only a stand-in");
  assert.match(n.text(), /Asha Testpatient/); assert.match(n.text(), /Typed here and not sent to the ward: GCS/);
  const before = await vitalsOf(a.patientId);
  await n.tap('[data-icu-act="wsq:save"]');
  assert.deepEqual((await vitalsOf(a.patientId)).slice(before.length).map((o) => [o.code, o.value]), [["8867-4", 99]], n.text().slice(0, 900));
  await n.tap('[data-icu-act="wsq:back"]'); assert.match(n.text(), /Asha Testpatient/);
  // From a cold start the picker's one tap opens the real ward too.
  const c = phone(DOCTOR, p.ls, true); await c.quiet(); c.w.openGHIS(); await c.quiet(); await c.tap(`[data-ws-hosp="${ORG}"]`); await c.quiet();
  assert.match(c.text(), /Acting as Dr doctor/); await c.tap(`[data-w-act="open:${a.encounterId}"]`); await c.tap('[data-w-act="icubridge"]'); assert.ok(c.w.ICU.isOpen()); assert.match(c.text(), /WardSynQ record/);
});

test("a score that is too incomplete to page says so in the ICU", async () => {
  await hospitals();
  const { p } = await admitted(); 
  await p.tap('[data-w-act="icubridge"]'); await p.type("monitor", TYPED); await p.tap('[data-icu-act="wsq:save"]');
  assert.match(p.text(), /Early warning score: Nobody has been paged: the score is incomplete.*adds up to 13.*call the doctor now\. Consciousness \(ACVPU\) is recorded on the ward chart/);
});

test("a half-typed form that outlived a restart is offered only for the patient it was typed for", async () => {
  await hospitals();
  const { p } = await admitted();
  p.w.ICU.open("overview"); await p.quiet(); await p.type("patient", { name: "Bala Handtyped", mrn: "HT-1" });
  const half = async (q) => { await q.tap('[data-icu-act="adddata"]'); await q.tap('[data-icu-act="edit:monitor"]'); return q.doc.querySelector('.icu-sheet [data-k="hr"]'); };
  (await half(p)).value = "61"; p.doc.querySelector('.icu-sheet').parentNode.oninput();
  const same = phone(DOCTOR, new Map(p.ls)); await same.quiet(); same.w.ICU.open("overview"); await same.quiet();
  assert.equal((await half(same)).value, "61", "the same patient gets it back");
  const n = phone(DOCTOR, p.ls); await n.quiet(); n.w.openGHIS(); await n.quiet(); await n.tap(`[data-ws-hosp="${ORG}"]`); await n.tap('[data-w-act^="open:"]'); await n.tap('[data-w-act="icubridge"]');
  assert.equal(n.w.ICU_STATE.patient.name, "Dev Testpatient"); assert.equal((await half(n)).value, "");
});

test("vitals typed into a score's own sheet, and the GCS scorer, are not lost to the ward", async () => {
  await hospitals();
  const { p } = await admitted();
  await p.tap('[data-w-act="icubridge"]'); await p.type("monitor", { hr: "118", sbp: "92", dbp: "55" });
  const act = p.doc.querySelectorAll('[data-icu-act^="scorefill:"]').map((e) => e.getAttribute("data-icu-act"));
  let box = null;
  for (const x of act) { await p.tap(`[data-icu-act="${x}"]`); box = p.doc.querySelector('[data-sf="monitor:rr"]'); if (box) break; await p.tap('[data-icu-act="closeform"]'); }
  assert.ok(box, "a score on screen still needs the resp rate: " + act); box.value = "26";
  await p.tap('[data-icu-act="sfsave"]'); if (p.has('[data-icu-act="closeform"]')) await p.tap('[data-icu-act="closeform"]');
  assert.match(p.text(), /Resp rate 26 \/min, .*? Not saved yet/); assert.match(p.text(), /Save to WardSynQ record \(4\)/);
  await p.tap('[data-icu-act="editvital:gcsopen"]');
  for (const x of ["e:3", "v:4", "m:6"]) await p.tap(`[data-icu-act="gcspick:${x}"]`);
  await p.tap('[data-icu-act="gcssave"]');
  assert.match(p.text(), /Typed here and not sent to the ward: GCS\. Chart it on the ward too\./);
});
