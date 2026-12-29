/* The children's early-warning score needs breathing effort and capillary refill, and no screen recorded either, so it
 * could never complete. The whole path, with the real ward.js and ward-offline.js in a VM talking to the real router:
 * the ward list says who is scored as a child, the vitals form asks for the two, saving (online, and offline then
 * synced) stores them, and /ward/news2 returns a complete PEWS. A blank stays incomplete.
 *
 * node --test --experimental-test-module-mocks --experimental-sqlite test/wardsynq-pews-ward-form.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const { as, seedHospital, H, ORG, DOCTOR, NURSE, WARD } = await import("./_wardsynq-alert-harness.mjs");
const { pews, pewsApplies, EFFORT } = await import("../wardsynq/wardsynq-pews.js");
const { vitalsToObservations } = await import("../functions/_wardsynq/migrate-vitals.js");

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));
let bed = 20;
async function admit(ageYears) {
  bed++;
  const reg = await as(DOCTOR, "/patient/register", "POST", { orgId: ORG, name: "Pews Test", mobile: "98765033" + bed, gender: "male", ageYears });
  const adm = await as(DOCTOR, "/ward/admit", "POST", { orgId: ORG, mrn: reg.mrn, ward: WARD, bed: String(bed) });
  assert.equal(adm.__status, 200, JSON.stringify(adm));
  const list = await as(NURSE, `/ward/list?orgId=${ORG}`);
  return list.patients.find((p) => p.encounterId === adm.encounterId);
}
/** The real ward screen, its inputs read from `form`, its fetch answered by the real router as the nurse. */
function screen(row) {
  const net = { online: true }, form = {};
  const el = (id) => (id in form ? { get value() { return form[id]; }, set value(v) { form[id] = v; } } : null);
  const node = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, focus() {}, contains: () => false, querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, set innerHTML(v) {}, get innerHTML() { return ""; } });
  const nodes = {};
  const sb = {
    navigator: { userAgent: "node", get onLine() { return net.online; } }, location: { hash: "", href: "" }, addEventListener() {},
    document: { getElementById: (id) => el(id) || (/^(wv_|wc_)/.test(id) ? null : (nodes[id] ||= node())), createElement: node, addEventListener() {}, body: node(), documentElement: {}, querySelector: () => null, querySelectorAll: () => [], activeElement: null },
    localStorage: { getItem: () => "", setItem() {}, removeItem() {} },
    fetch: async (u, o) => {
      if (!net.online) throw new Error("offline");
      const r = await as(NURSE, String(u).replace(/^.*\/api\/queue/, ""), (o && o.method) || "GET", o && o.body ? JSON.parse(o.body) : undefined);
      return { ok: r.__status < 400, status: r.__status, json: async () => r };
    },
    setTimeout, clearTimeout, console, Promise,
    firebase: { auth: () => ({ currentUser: { uid: "nurse", getIdToken: async () => "t" } }) },
    crypto: globalThis.crypto,
  };
  sb.window = sb; sb.self = sb;
  vm.createContext(sb);
  vm.runInContext(read("ward-offline.js"), sb);
  // The device's IndexedDB, as a durable memory store; everything else is ward-offline.js's own.
  let dev = null;
  sb.WARD_OFFLINE.deviceFor = (deps) => dev || (dev = sb.WARD_OFFLINE.create({ ...deps, store: Object.assign(sb.WARD_OFFLINE.memoryStore(), { durable: true }), fetch: sb.fetch, online: () => net.online }));
  sb.WARD_OFFLINE.device = () => dev;
  vm.runInContext(read("ward.js"), sb);
  const W = sb.WARD;
  Object.assign(W._st, { orgId: ORG, sel: row, view: "chart", region: "IN" });
  return { W, form, net, sb };
}
const NORMAL = { wv_rr: "20", wv_pulse: "95", wv_spo2: "98", wv_sbp: "100", wv_acvpu: "A" };
const scoreOf = (p) => as(DOCTOR, `/ward/news2?orgId=${ORG}&patientId=${p.patientId}`);

test("the form asks a child for breathing effort and capillary refill, and not an adult, by the score's own age rule", async () => {
  seedHospital();
  const child = await admit(8), adult = await admit(60);
  assert.equal(child.pews, true); assert.equal(adult.pews, false);
  const c = screen(child).W, a = screen(adult).W;
  const html = c._render(c._st);
  assert.ok(html.includes('id="wv_effort"') && html.includes('id="wv_crt"'));
  // Every choice offered is one the score knows, plus blank.
  const opts = [...html.match(/<select id="wv_effort">(.*?)<\/select>/)[1].matchAll(/value="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(opts, ["", ...Object.values(EFFORT)]);
  assert.ok(!a._render(a._st).includes('id="wv_effort"'));
  // The score's own answer is enough where the row does not say (an emergency patient, an older server).
  const s = screen({ ...child, pews: undefined }).W;
  s._st.news2 = { tool: "PEWS", patientId: child.patientId, score: { scorable: false, band: "child" } };
  assert.ok(s._render(s._st).includes('id="wv_effort"'));
  s._st.news2.patientId = "somebody-else";
  assert.ok(!s._render(s._st).includes('id="wv_effort"'));
  assert.equal(pewsApplies({ ageDays: 5 }), false, "a neonate is not scored by this chart");
  assert.equal(pewsApplies({}), false);
});

test("form to record to a COMPLETE score", async () => {
  seedHospital();
  const p = await admit(8), s = screen(p);
  Object.assign(s.form, NORMAL, { wv_effort: "severe", wv_crt: "3.5" });
  s.W._dispatch("vitals"); for (let i = 0; i < 6; i++) await tick();
  assert.equal(s.form.wv_effort, "", "cleared once saved: " + s.W._st.err);
  const obs = await H.RECORD.latestByPatient?.("tenant-wsq", "Observation", p.patientId);
  if (obs) assert.ok(obs.some((o) => o.code === "respiratoryEffort" && o.value === "severe"));
  const n = await scoreOf(p);
  assert.equal(n.tool, "PEWS");
  assert.equal(n.score.scorable, true, JSON.stringify(n.score));
  assert.equal(n.score.parameters.respiratoryEffort.points, 3);
  assert.equal(n.score.parameters.capillaryRefillSeconds.value, 3.5);
  assert.equal(n.score.parameters.capillaryRefillSeconds.points, 2);
  assert.equal(n.score.total, 5); assert.equal(n.score.risk, "medium");
});

test("charted offline, sent on reconnection, and scored", async () => {
  seedHospital();
  const p = await admit(8), s = screen(p);
  Object.assign(s.form, NORMAL, { wv_effort: "normal", wv_crt: "2" });
  s.net.online = false;
  s.W._dispatch("vitals"); for (let i = 0; i < 4; i++) await tick();
  assert.match(s.W._st.note || String(s.W._st.err), /saved on this device/);
  assert.equal((await scoreOf(p)).score.scorable, false);
  s.net.online = true;
  await s.sb.WARD_OFFLINE.device().sync(); await tick();
  const n = await scoreOf(p);
  assert.equal(n.score.scorable, true, JSON.stringify(n.score));
  assert.equal(n.score.total, 0);
});

test("left blank or unreadable, the score is incomplete and never normal", async () => {
  seedHospital();
  const p = await admit(8), s = screen(p);
  Object.assign(s.form, NORMAL, { wv_effort: "", wv_crt: "" });
  s.W._dispatch("vitals"); for (let i = 0; i < 6; i++) await tick();
  const n = await scoreOf(p);
  assert.equal(n.score.code, "INCOMPLETE");
  assert.deepEqual([...n.score.missing].sort(), ["capillaryRefillSeconds", "respiratoryEffort"]);

  const codes = (v) => vitalsToObservations({ vitals: v, patientId: "p", ticketId: "t" }).map((o) => o.code);
  for (const bad of [{ effort: "fine" }, { effort: "constructor" }, { crt: "0" }, { crt: "-1" }, { crt: "2-3" }, { crt: "200" }]) assert.deepEqual(codes(bad), [], JSON.stringify(bad));
  const base = { respiratoryRate: 20, oxygenSaturation: 98, pulse: 95, consciousness: "A", respiratoryEffort: "normal", capillaryRefillSeconds: 2 };
  assert.equal(pews(base, { ageYears: 8 }).scorable, true);
  for (const bad of [{ respiratoryEffort: "constructor" }, { capillaryRefillSeconds: 0 }, { capillaryRefillSeconds: NaN }]) assert.equal(pews({ ...base, ...bad }, { ageYears: 8 }).code, "INCOMPLETE");
  assert.equal(pews({ ...base, consciousness: "C" }, { ageYears: 8 }).parameters.consciousness.points, 3, "new confusion is not 'not recorded'");
});
