/* A GHIS write lands on whichever visit GHIS's own session has open. These drive the real server
 * functions against a fake GHIS that keeps exactly that one piece of state, so a wrong-patient write
 * shows up as an order filed on the wrong chart. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orderInvestigation, saveAssessment, pageNamesPatient, orderAccepted } from "../functions/api/ghis/[[path]].js";

function rig(o = {}) {
  const sess = { cookie: "a=1", csrf: "tok", ts: Date.now() };
  const env = { GHIS_KV: { get: async (k) => (k === "sess:T" ? JSON.stringify(sess) : null), put: async () => {} } };
  const G = { active: "MR0000999-OLD", filed: [], posts: [], opens: 0 };
  const form = (doc, pid) => '<form><input name="assessment.Initial_Assessment_doc_id" value="' + doc + '"><input name="assessment.patient_id" value="' + pid + '"><input name="assessment.episode_id" value=""><textarea name="assessment.management_plan">old plan</textarea></form>';
  const old = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url), body = String((init && init.body) || "");
    const R = (t, s) => new Response(t, { status: s || 200 });
    if (u.includes("/Searchnew")) {
      G.opens++;
      const rec = new URLSearchParams(body).get("recordNo");
      if (o.open && !o.open(rec, G)) return R("<html>stub</html>");
      G.active = rec; return R("<html>MR No " + rec.split("-")[0] + "</html>");
    }
    if (u.includes("/addservices")) { if (o.lookup) o.lookup(G); return R('{"Packrate_id":"7","price":"100"}'); }
    if (u.includes("/CreateServices")) {
      G.posts.push(body); G.filed.push(G.active);
      if (o.drop) throw new Error("reset");
      return R(o.reply == null ? "Successfully submitted" : o.reply, o.status);
    }
    if (u.includes("/GetInitialAssessmentnew")) return R(form(o.doc || "0", o.pid || ""));
    if (u.includes("/CreateinitialAssessmentnew")) { G.posts.push(body); G.filed.push(G.active); return R("Successfully submitted"); }
    return R("[]");
  };
  return { env, G, done: () => { globalThis.fetch = old; } };
}
async function run(o, f) { const r = rig(o); try { return [await f(r.env), r.G]; } finally { r.done(); } }
const ORDER = { serviceId: "S1", deptId: "1", patientId: "MR0000123", episodeId: "OPMR55" };

test("an order is filed on the patient it names, not on the visit GHIS last had open", async () => {
  const [r, G] = await run({}, (e) => orderInvestigation(e, "T", ORDER));
  assert.equal(r.ok, true);
  assert.deepEqual(G.filed, ["MR0000123-OPMR55"]);
});
test("an older app that names no patient, or no visit, is refused and nothing is sent", async () => {
  for (const b of [{ serviceId: "S1" }, { serviceId: "S1", patientId: "MR0000123" }, { serviceId: "S1", episodeId: "OPMR55" }]) {
    const [r, G] = await run({}, (e) => orderInvestigation(e, "T", b));
    assert.equal(r.ok, false); assert.equal(r.error, "visit_required"); assert.match(r.resp, /^Order not sent\./);
    assert.equal(G.posts.length, 0);
  }
});
test("a visit that did not open stops the order", async () => {
  const [r, G] = await run({ open: () => false }, (e) => orderInvestigation(e, "T", ORDER));
  assert.equal(r.error, "visit_not_open"); assert.ok(!r.unconfirmed); assert.equal(G.posts.length, 0);
});
test("another screen moving the session during the price lookup does not move the order", async () => {
  const [r, G] = await run({ lookup: (g) => { g.active = "MR0000777-X"; } }, (e) => orderInvestigation(e, "T", ORDER));
  assert.equal(r.ok, true); assert.deepEqual(G.filed, ["MR0000123-OPMR55"]);
});
test("a reply that does not say it worked is 'not confirmed', and is posted once only", async () => {
  for (const o of [{ reply: "Unable to process your request !" }, { reply: "" }, { reply: "<html>login</html>" }, { reply: "Not successfully submitted" }, { status: 500 }, { drop: true }]) {
    const [r, G] = await run(o, (e) => orderInvestigation(e, "T", ORDER));
    assert.equal(r.ok, false, JSON.stringify(o)); assert.equal(r.unconfirmed, true);
    assert.match(r.resp, /^Order not confirmed\. Check GHIS/); assert.equal(G.posts.length, 1);
  }
});
test("MR match is whole-token, and success wording is strict", () => {
  assert.ok(pageNamesPatient("<b>MR2609736</b>", "mr2609736 "));
  assert.ok(!pageNamesPatient("<b>MR26097363</b>", "MR2609736"));
  assert.ok(!pageNamesPatient("1", "1")); assert.ok(!pageNamesPatient("anything", ""));
  assert.ok(orderAccepted('"Successfully submitted"')); assert.ok(!orderAccepted("Unsuccessful"));
});

const SAVE = { patientId: "MR0000123", episodeId: "OPMR55", fields: { management_plan: "new" } };
test("a visit that did not open is never written to, even when the app has a record id", async () => {
  for (const docId of ["", "0", "884211"]) {
    const [r, G] = await run({ open: () => false }, (e) => saveAssessment(e, "T", { ...SAVE, docId }));
    assert.equal(r.ok, false); assert.match(r.resp, /no_active_assessment/); assert.equal(G.posts.length, 0);
  }
});
test("GHIS's '0' is empty: a known record id is used, so the save updates instead of making a second", async () => {
  const [r, G] = await run({}, (e) => saveAssessment(e, "T", { ...SAVE, docId: "884211" }));
  assert.equal(r.ok, true); assert.equal(r.mode, "update");
  assert.equal(new URLSearchParams(G.posts[0]).get("assessment.Initial_Assessment_doc_id"), "884211");
});
test("a first assessment on an opened visit is still created", async () => {
  const [r, G] = await run({}, (e) => saveAssessment(e, "T", SAVE));
  assert.equal(r.mode, "create"); assert.deepEqual(G.filed, ["MR0000123-OPMR55"]);
  assert.equal(new URLSearchParams(G.posts[0]).get("assessment.Initial_Assessment_doc_id"), "0");
});
test("a loaded record that names no patient is not written unless its visit opened", async () => {
  const [r, G] = await run({ doc: "5", open: () => false }, (e) => saveAssessment(e, "T", SAVE));
  assert.equal(r.ok, false); assert.equal(G.posts.length, 0);
  const [ok] = await run({ doc: "5", pid: "MR0000123", open: () => false }, (e) => saveAssessment(e, "T", SAVE));
  assert.equal(ok.ok, true, "the loaded record itself names this patient");
});
test("a note is not appended to a record whose current text could not be read", async () => {
  const [r, G] = await run({}, (e) => saveAssessment(e, "T", { patientId: "MR0000123", episodeId: "OPMR55", docId: "884211", appendFields: { management_plan: "note" } }));
  assert.equal(r.ok, false); assert.equal(G.posts.length, 0);
});

// ── the app side ─────────────────────────────────────────────────────────────
const OPD = readFileSync(new URL("../opd-emr.js", import.meta.url), "utf8");
function lift(name) {
  const at = OPD.indexOf("function " + name + "("); let i = OPD.indexOf("{", at), d = 0;
  for (; i < OPD.length; i++) { if (OPD[i] === "{") d++; else if (OPD[i] === "}" && !--d) break; }
  return OPD.slice(at, i + 1);
}
async function clientOrder(st, reply) {
  const sent = [], toasts = [], tl = [];
  const f = async (u, i) => { sent.push(JSON.parse(i.body)); return reply(); };
  new Function("st", "fetch", "toast", "addToTimeline",
    "function ghisAuth(){return{base:''}} function authHeaders(h){return h} function emrLabel(){return 'GHIS'} function confirmed(){return true} function paint(){} function loadTimeline(){} function loadProfile(){} function setTimeout(){}" +
    lift("ghisSay") + lift("postWrite") + lift("submitInvOrder") + "submitInvOrder();")(st, f, (m) => toasts.push(m), (...a) => tl.push(a));
  await new Promise((r) => setTimeout(r, 5));
  return { sent, toasts, tl };
}
const state = () => ({ patient: { mrn: "MR0000123" }, episodeId: "OPMR55", invDraft: { service: { id: "S1", name: "CBC" } } });
test("the app names the patient and the visit, and sends nothing when it has neither", async () => {
  const a = await clientOrder(state(), async () => Response.json({ ok: true }));
  assert.equal(a.sent[0].patientId, "MR0000123"); assert.equal(a.sent[0].episodeId, "OPMR55"); assert.equal(a.tl.length, 1);
  const s = state(); s.episodeId = "";
  assert.equal((await clientOrder(s, async () => Response.json({ ok: true }))).sent.length, 0);
});
test("not confirmed, a dropped line and a server error all say check GHIS, and take the draft away", async () => {
  for (const reply of [async () => Response.json({ ok: false, resp: "Order not confirmed. Check GHIS before you order it again." }), async () => { throw new Error("offline"); }, async () => Response.json({ error: "x" }, { status: 502 })]) {
    const s = state(), a = await clientOrder(s, reply);
    assert.match(a.toasts[0], /^Order not confirmed\. Check GHIS/); assert.equal(a.tl.length, 0);
    assert.ok(!s.invDraft.service); assert.match(s.invNote, /CBC: Order not confirmed/);
  }
});
test("an order that was not sent keeps the draft", async () => {
  const s = state(), a = await clientOrder(s, async () => Response.json({ ok: false, resp: "Order not sent. This visit did not open. Reopen the patient and try again." }));
  assert.match(a.toasts[0], /^Order not sent\./); assert.ok(s.invDraft.service);
});
test("a GHIS answer that arrives after another patient was opened is filed on the patient it was for", async () => {
  const visit = (mrn, t) => ({ patient: { mrn }, ticketId: t, sessionId: "s1", invDraft: { draftOf: mrn }, medDraft: {} });
  const a = visit("MR-A", "tick-A"), b = visit("MR-B", "tick-B"), posted = [], profiles = [], ended = [];
  let answer; const ghis = new Promise((r) => { answer = r; });
  const f = async (u, i) => { if (/timeline$/.test(u)) { posted.push(JSON.parse(i.body)); return Response.json({ ok: true }); } return ghis; };
  const api = new Function("st", "fetch", "loadProfile", "ended",
    "function ghisAuth(){return{base:''}} function authHeaders(h){return h} function emrLabel(){return 'GHIS'} function confirmed(){return true} function paint(){} function loadTimeline(){} function setTimeout(){} function toast(){} function qBase(){return ''} function oeDocId(){return '9'} function endConsult(){ended.push(st.patient.mrn)} function fbTok(){return Promise.resolve('t')}" +
    lift("ghisSay") + lift("addToTimeline") + lift("postWrite") + lift("authoriseConsult") + "return { go: authoriseConsult, open: function (n) { st = n; } };")(a, f, (p) => profiles.push(p), ended);
  api.go(); api.open(b);
  answer(Response.json({ ok: true }));
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(posted.map((p) => p.ticketId), ["tick-A", "tick-A"]);
  assert.deepEqual(ended, [], "the patient now open keeps their consult"); assert.equal(b.assessAuthorized, undefined);
  assert.deepEqual(b.invDraft, { draftOf: "MR-B" }, "and their draft"); assert.ok(a.assessAuthorized);
});
test("the same for a WardSynQ hospital: the order goes to the visit it was placed for even if the sign-in token is slow", async () => {
  const visit = (mrn, t) => ({ source: "wardsynq", savedConsult: true, patient: { mrn }, ticketId: t, sessionId: "s1", invDraft: { service: { id: "S1", name: "CBC" } } });
  const a = visit("MR-A", "tick-A"), b = visit("MR-B", "tick-B"), posted = [], ended = [];
  let token; const tok = new Promise((r) => { token = r; });
  const f = async (u, i) => { posted.push(JSON.parse(i.body)); return Response.json({ ok: true }); };
  const api = new Function("st", "fetch", "ended", "tok",
    "function emrLabel(){return 'W'} function confirmed(){return true} function paint(){} function loadTimeline(){} function setTimeout(){} function toast(){} function qBase(){return ''} function endConsult(){ended.push(st.patient.mrn)} function fbTok(){return tok} function followUpLink(){return ''} function assessSummary(){return 'x'}" +
    lift("wardsynqSay") + lift("postWardsynqTimeline") + lift("postWardsynqAssessment") + lift("submitInvOrder") + lift("authoriseConsult") + "return { order: submitInvOrder, sign: authoriseConsult, open: function (n) { st = n; } };")(a, f, ended, tok);
  api.order(); api.sign(); api.open(b); token("t");
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(posted.map((p) => p.ticketId), ["tick-A", "tick-A"]);
  assert.deepEqual(ended, []); assert.ok(b.invDraft.service, "the open patient's draft is untouched"); assert.equal(b.assessAuthorized, undefined);
});
