/* Demo patients are always marked, stay out of real units, and never survive into a real hospital. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWard, json, settle } from "./helpers/ghis-ward-vm.mjs";

const icu = (stuckUnit) => { const s = { added: [], unit: stuckUnit || "" }; s.api = {
  selectUnitByKey: (k) => { if (!stuckUnit) s.unit = decodeURIComponent(k.split(":")[2]); }, currentUnitLabel: () => s.unit,
  addWardPatientToRoster: (b) => { s.added.push(b); return Promise.resolve(b); } }; return s; };

test("loading the demo shows a banner on the list and in the patient, with no way to close it", async () => {
  const h = loadWard({});
  assert.equal(h.has("ghisDemoBar"), false);
  h.w.ghisSelectHospital("stewardmd"); await settle();
  assert.equal(h.w.GHIS.getPatients().length, 25);
  for (const id of ["ghisDemoBar", "ghisDemoBarPt"]) { assert.match(h.el(id).textContent, /DEMO.*not real/); assert.doesNotMatch(h.el(id).innerHTML, /button/); }
});

test("demo patients go only into the demo's own ICU unit, with DEMO in the name", async () => {
  const s = icu(), h = loadWard({ ICU: s.api });
  await settle(); assert.equal(s.added.length, 0, "nothing is added until the demo is chosen");
  h.w.ghisSelectHospital("stewardmd"); await settle();
  assert.equal(s.added.length, 5); assert.match(s.unit, /DEMO/);
  s.added.forEach((b) => { assert.match(b.patient.name, /^DEMO /); assert.equal(b.patient.hospital, "DEMO"); });
});

test("a real unit that stays active gets no demo patient", async () => {
  const s = icu("Real ICU"), h = loadWard({ ICU: s.api });
  h.w.ghisSelectHospital("stewardmd"); await settle();
  assert.equal(s.added.length, 0);
});

test("choosing GIMSR after the demo drops every demo patient and the banner", async () => {
  const h = loadWard({ fetch: (u) => (/\/login$/.test(u) ? json({ token: "g1" }) : /\/patients$/.test(u) ? json([{ patientId: "MR1", episodeId: "E1", patientFirstName: "REAL ONE" }]) : json({}, 404)) });
  h.w.ghisSelectHospital("stewardmd"); await settle();
  await h.w.GHIS.loginWith("id", "pw");
  assert.equal(h.w.GHIS.getPatients().length, 0); assert.equal(h.has("ghisDemoBar"), false);
  h.w.ghisSelectHospital("gimsr"); h.w.ghisRefresh; await settle();
  assert.equal(h.w.GHIS.getPatients().length, 0);
});

test("while the demo is open, a real patient's labs come from the hospital, not the demo", async () => {
  const h = loadWard({ storage: { "ghis_token:u1": "g1" }, fetch: (u) => (/\/lab\?/.test(u) ? json({ orders: [{ renderId: "r1", episodeId: "E1", orderDate: "03-JUL-2026 08:30" }] }) : /lab-detail/.test(u) ? json({ tests: [{ test: "Sodium", result: "140" }] }) : json({}, 404)) });
  h.w.ghisSelectHospital("stewardmd"); await settle();
  const rows = await h.w.GHIS.fetchLabTests("MR1");
  assert.equal(rows.length, 1); assert.equal(rows[0].result, "140");
});

test("a sign-in in the background leaves no demo patient on screen without the banner, loaded or still loading", async () => {
  for (const wait of [12, 0]) {
    const h = loadWard({});
    h.w.ghisSelectHospital("stewardmd"); if (wait) await settle(wait);
    h.w.GHIS.setToken("real"); await settle();
    assert.equal(h.has("ghisDemoBar"), false); assert.doesNotMatch(h.html("ghisPatientList"), /TH\d/, wait ? "loaded" : "loading");
    assert.equal(h.w.GHIS.getPatients().length, 0); assert.equal(h.el("ghisLabDrawer").style.display, "none");
  }
});

test("a slow hospital list never lands under the demo, or after signing out", async () => {
  let answer; const slow = () => new Promise((r) => { answer = () => json([{ patientId: "MR1", episodeId: "E1", patientFirstName: "REAL ONE" }]).then(r); });
  for (const next of ["demo", "out"]) {
    const h = loadWard({ storage: { "ghis_token:u1": "g1" }, fetch: (u) => (/\/patients$/.test(u) ? slow() : json({ ok: true, valid: true, loggedIn: true })) });
    h.w.GHIS.setToken("g1"); h.w.ghisRefresh(); await settle(2);
    if (next === "demo") h.w.ghisSelectHospital("stewardmd"); else h.w.ghisDisconnect();
    await settle(); answer(); await settle();
    assert.ok(!h.w.GHIS.getPatients().some((p) => p.patientId === "MR1"), next);
    assert.doesNotMatch(h.html("ghisPatientList"), /REAL ONE/, next);
  }
});
