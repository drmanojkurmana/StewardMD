/* A WardSynQ hospital opens only when the server says this person belongs to it, and it opens its REAL
 * ward. A typed code was once stored as "linked" with no check and then opened the demo hospital. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadWard, json, settle } from "./helpers/ghis-ward-vm.mjs";

const ORGS = { ok: true, orgs: [{ id: "org-1", name: "City Hospital", code: "SMD-AB12CD", mode: "wardsynq" }, { id: "c-9", name: "My clinic", code: "SMD-ZZ99ZZ", mode: "native" }] };
const orgsFetch = (body, status) => (url) => (/\/api\/queue\/orgs$/.test(url) ? json(body, status) : json({}, 404));
const isDemo = (h) => /Ramesh Iyer|DEMO/.test(h.html("ghisPatientList") + h.html("ghisSubTtl"));

test("old unchecked links are removed on load and open nothing", async () => {
  const opened = [];
  const h = loadWard({ fetch: orgsFetch(ORGS), WARD: { open: (o) => opened.push(o) },
    storage: { smd_wardsynq_hospitals: JSON.stringify([{ code: "smd-metro", name: "METRO" }]), smd_active_hospital_id: "smd-metro" } });
  assert.equal(h.ls.has("smd_wardsynq_hospitals"), false);
  assert.equal(h.ls.has("smd_active_hospital_id"), false);
  h.w.ghisSelectHospital("smd-metro"); await settle();
  assert.equal(opened.length, 0);
  assert.equal(h.w.GHIS.getPatients().length, 0, "no demo patients under a hospital's name");
  assert.equal(isDemo(h), false);
  assert.match(h.toasts.join(" "), /not linked to your account/);
});

test("the picker lists confirmed WardSynQ hospitals and a tap opens the real ward", async () => {
  const opened = [];
  const h = loadWard({ fetch: orgsFetch(ORGS), WARD: { open: (o) => opened.push(o.orgId) } });
  h.w.openGHIS(); await settle();
  const box = h.el("ghisWardSynqHosp");
  assert.match(box.innerHTML, /City Hospital/);
  assert.doesNotMatch(box.innerHTML, /My clinic/, "a clinic that does not run WardSynQ has no ward");
  assert.equal(h.calls.find((c) => /queue\/orgs/.test(c.url)).opts.headers.Authorization, "Bearer tok-u1");
  assert.equal(h.ls.has("smd_opd_workplace"), false, "looking is not choosing");
  box.querySelectorAll("[data-ws-hosp]")[0].onclick();
  assert.deepEqual(opened, ["org-1"]);
  assert.equal(h.ls.get("smd_opd_workplace"), "wardsynq:org-1");
  assert.equal(h.w.GHIS.getPatients().length, 0);
});

for (const [name, opts, state] of [
  ["not a member", { fetch: orgsFetch(ORGS) }, "notmember"],
  ["offline", {}, "offline"],
  ["server error", { fetch: orgsFetch({ ok: false, error: "x" }, 500) }, "offline"],
  ["refused by the server", { fetch: orgsFetch({ ok: false }, 401) }, "signedout"],
  ["signed out", { uid: null, fetch: orgsFetch(ORGS) }, "signedout"],
]) test("code check, " + name + ": refused, nothing stored", async () => {
  const opened = [], h = loadWard({ ...opts, WARD: { open: () => opened.push(1) } });
  const before = [...h.ls.keys()].join();
  const r = await h.w.SMD_WSQ_LINK.find("smd-metro");
  assert.equal(r.state, state); assert.equal(r.org, null);
  assert.ok(h.w.SMD_WSQ_LINK.message(r.state).length > 10);
  assert.equal(h.w.SMD_WSQ_LINK.open("smd-metro"), "notmember");
  assert.equal(opened.length, 0); assert.equal([...h.ls.keys()].join(), before);
});

test("a member's own code is found in any case, with or without the prefix", async () => {
  const h = loadWard({ fetch: orgsFetch(ORGS), WARD: { open() {} } });
  for (const c of ["SMD-AB12CD", "smd-ab12cd", " ab12cd "]) assert.equal((await h.w.SMD_WSQ_LINK.find(c)).org.id, "org-1");
  assert.equal((await h.w.SMD_WSQ_LINK.find("")).state, "empty");
  assert.equal((await h.w.SMD_WSQ_LINK.find("smd-zz99zz")).state, "notmember", "a non-WardSynQ clinic");
});

test("a hospital confirmed for one account does not open for the next one on the phone", async () => {
  const opened = [], h = loadWard({ fetch: orgsFetch(ORGS), WARD: { open: () => opened.push(1) } });
  await h.w.SMD_WSQ_LINK.hospitals();
  h.w.SMD_AUTH.currentUser = { uid: "u2", getIdToken: () => Promise.resolve("t2") };
  assert.equal(h.w.SMD_WSQ_LINK.open("org-1"), "notmember");
  assert.equal(opened.length, 0);
});

test("home.js no longer stores or invents a link", () => {
  const src = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  const start = src.indexOf("      var WSQL = window.SMD_WSQ_LINK"), end = src.indexOf("    } catch (e) {\n      if (window.toast) toast(\"AgentConnect failed");
  const mk = () => ({ style: {}, children: [], textContent: "", value: "", setAttribute() {}, appendChild(c) { this.children.push(c); } });
  const input = mk(), btn = mk(), msg = mk(), list = mk(); let writes = 0, closed = 0; const opened = [];
  const card3 = { querySelector: (s) => ({ "#smdBtnLinkWardSynq": btn, "#smdWardSynqInput": input, "#smdWardSynqMsg": msg, "#smdWardSynqList": list })[s] };
  let answer = { state: "notmember", org: null };
  const LINK = { hospitals: () => Promise.resolve({ state: "ok", orgs: [] }), find: () => Promise.resolve(answer), message: (s) => "refused:" + s, open: (id) => { opened.push(id); return "ok"; } };
  new Function("window", "document", "localStorage", "card3", "closeHub", src.slice(start, end))({ SMD_WSQ_LINK: LINK }, { createElement: mk }, { setItem() { writes++; } }, card3, () => { closed++; });
  input.value = "smd-anything"; btn.onclick();
  return settle(3).then(() => {
    assert.equal(msg.textContent, "refused:notmember"); assert.equal(writes, 0); assert.equal(opened.length, 0); assert.equal(closed, 0);
    answer = { state: "ok", org: { id: "org-1" } }; btn.onclick(); return settle(3);
  }).then(() => { assert.deepEqual(opened, ["org-1"]); assert.equal(closed, 1); assert.equal(writes, 0); });
});
