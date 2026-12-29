/* The real ghis-ward.js + autofetch.js + icu.js together: labs are fetched over the network and land
 * seconds later. They must only ever land in the patient they were fetched for. */
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { loadIcu } from "./_icu-harness.mjs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

function boot(patients) {
  const h = loadIcu(), w = h.win, gates = {};
  w.GHIS_PROXY = "/api/ghis"; w.URL = URL; w.Response = Response; w.encodeURIComponent = encodeURIComponent;
  h.store["smd_ghis_token:docA"] = "tok";
  w.fetch = (url) => {
    const u = String(url), pid = decodeURIComponent((u.match(/patientId=([^&]+)/) || [])[1] || "");
    const json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (/\/patients/.test(u)) return Promise.resolve(json(patients));
    if (/\/lab-detail/.test(u)) return Promise.resolve(json({ tests: [{ test: "Sodium", result: String(patients.find((p) => p.patientId === pid).na), units: "mmol/L" }] }));
    if (/\/lab\?/.test(u)) return new Promise((r) => { (gates[pid] = gates[pid] || []).push(() => r(json({ orders: [{ renderId: "r" + pid, episodeId: "e", orderDate: "28-Dec-2026 08:00" }] }))); });
    return Promise.resolve(json({ orders: [] }));
  };
  const els = {};
  w.document.getElementById = (id) => (/^ghis/i.test(id) ? (els[id] = els[id] || w.document.createElement("div")) : null);
  w.document.readyState = "complete";
  vm.runInContext(read("ghis-ward.js"), w);
  w.closeGHIS = w.closeGHIS || (() => {});
  const land = async (pid) => { (gates[pid] || []).splice(0).forEach((f) => f()); for (let i = 0; i < 4; i++) await h.settle(); };
  return { ...h, w, GHIS: w.GHIS, land };
}
const PTS = [{ patientId: "A", na: 140 }, { patientId: "B", na: 101 }, { patientId: "C", na: 122 }];

test("a load that finishes after the doctor opened someone else adds nothing and says so", async () => {
  const x = boot(PTS);
  x.GHIS.loadIntoICU("A"); await x.settle(); await x.land("A");
  assert.equal(x.S().labs.recent.na, 140);
  x.GHIS.loadIntoICU("B"); await x.settle();
  x.ICU.beginPatientImport({ source: "WardSynQ", hospitalId: "H", patientId: "Z", name: "Zoya" });
  await x.land("B");
  assert.equal(x.S().wardSync.patientId, "Z"); assert.equal(x.S().labs.recent.na, undefined);
  assert.ok(x.toasts.some((t) => /Another patient was opened/.test(t)), x.toasts.join("|"));
});

test("two quick taps: the last patient tapped wins, whichever answer comes back first", async () => {
  for (const order of [["B", "C"], ["C", "B"]]) {
    const x = boot(PTS); x.GHIS.loadIntoICU("B"); x.GHIS.loadIntoICU("C"); await x.settle();
    for (const p of order) await x.land(p);
    assert.equal(x.S().wardSync.patientId, "C", order.join()); assert.equal(x.S().labs.recent.na, 122);
  }
});

test("auto-fetch: updates the patient still open, never opens or fills another one", async () => {
  const x = boot(PTS); x.w.SMD_IS_NATIVE = true; x.store.smd_autofetch = "1";
  x.GHIS.isConnected = () => true;
  vm.runInContext(read("autofetch.js"), x.w);
  x.GHIS.loadIntoICU("A"); await x.settle(); await x.land("A");
  x.w.SMD_AUTOFETCH.refreshNow("A"); await x.settle();
  x.ICU.beginPatientImport({ patientId: "C", name: "Chitra" });
  await x.land("A");
  assert.equal(x.S().wardSync.patientId, "C"); assert.equal(x.S().labs.recent.na, undefined);
  assert.ok(x.toasts.some((t) => /Not refreshed: another patient is open/.test(t)));
  // Same number, other hospital: GHIS must not be asked about it.
  x.ICU.beginPatientImport({ source: "WardSynQ", hospitalId: "H", patientId: "A", name: "Zoya" });
  assert.equal(x.w.SMD_AUTOFETCH.curWardPid(), "");
});

test("two samples of one day: the report's own collection time decides, not which answer came back last", async () => {
  const x = boot(PTS);
  const base = x.w.fetch, slow = [];
  x.w.fetch = (url) => {
    const u = String(url), json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (/\/lab-detail/.test(u)) {
      const am = /renderId=am/.test(u), body = { collected: am ? "28/12/2026 06:10" : "28/12/2026 09:30", tests: [{ test: "Potassium", result: am ? "6.8" : "4.4", units: "mmol/L" }] };
      return am ? new Promise((r) => slow.push(() => r(json(body)))) : Promise.resolve(json(body));   // the older one is slow
    }
    if (/\/lab\?/.test(u)) return Promise.resolve(json({ orders: [{ renderId: "pm", episodeId: "e", orderDate: "28-Dec-2026" }, { renderId: "am", episodeId: "e", orderDate: "28-Dec-2026" }] }));
    return base(url);
  };
  x.GHIS.loadIntoICU("A"); await x.settle(); slow.forEach((f) => f()); await x.settle(); await x.settle();
  assert.equal(x.S().labs.recent.k, 4.4); assert.equal(x.S().conflicts.length, 0); assert.equal(x.S().labs.trends.length, 2);
});
