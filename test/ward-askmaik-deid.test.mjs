/* Unit tests for Ward Sync Ask MaiK PHI de-identification and fail-closed guard. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../ward-askmaik.js", import.meta.url), "utf8");

function loadModule(opts = {}) {
  const storage = new Map(Object.entries(opts.localStorage || {}));
  const sandbox = {
    window: null,
    location: { search: opts.search || "", hostname: opts.hostname || "stewardmd.in" },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    Date,
    setTimeout,
    clearTimeout,
    module: { exports: {} }
  };
  sandbox.window = sandbox;
  if (opts.redactPHI) sandbox.SMD_redactPHI = opts.redactPHI;
  if (opts.smdAi) sandbox.SMD_AI = opts.smdAi;
  if (opts.ghis) sandbox.GHIS = opts.ghis;
  if (opts.stewardRag) sandbox.StewardRAG = opts.stewardRag;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { api: sandbox.SMD_WARD_ASKMAIK, sandbox };
}

test("buildDeidPacket strips all planted PHI, converts dates to relative days, and keeps clinical values", () => {
  const { api } = loadModule();
  const patient = {
    patientFirstName: "Ravi Kumar Teja",
    patientId: "GH123456",
    episodeId: "IP2026-7788",
    bedName: "B-12",
    wardName: "MICU-2",
    employeeFirstName: "Dr Sharma",
    phone: "9876543210",
    dob: "64",
    gender: "M",
    hospital: "GITAM Hospital"
  };
  const labs = [
    {
      test: "Creatinine",
      result: "2.1",
      units: "mg/dL",
      low: 0.6,
      high: 1.3,
      date: "2026-12-10 08:30"
    },
    {
      test: "Blood Culture",
      order: "Microbiology",
      result: "Blood culture for Ravi Kumar (GH123456, bed B-12, MICU-2) drawn on 10/12/2026 by Dr Sharma: E. coli sensitive to meropenem, resistant to ceftriaxone. Contact 9876543210.",
      antibiogram: "Meropenem: Sensitive | Ceftriaxone: Resistant (IP2026-7788)",
      collected: "2026-12-13 08:00"
    }
  ];
  const imaging = [
    {
      studyName: "Chest X-Ray",
      date: "2026-12-12 09:15",
      doctor: "Dr Sharma",
      report: "Patient Ravi Kumar, GH123456, seen by Dr Sharma on 10/12/2026. Right lower zone consolidation."
    }
  ];
  const meds = [
    {
      drugText: "Inj Meropenem 1 g",
      dosage: "1 g",
      route: "IV",
      frequency: "TDS",
      dateTime: "2026-12-13 08:00"
    }
  ];
  const question = "For Ravi Kumar Teja (GH123456, IP2026-7788, bed B-12, MICU-2, Dr Sharma, 9876543210) on 2026-12-13, adjust meropenem dose for creatinine 2.1?";

  const pkt = api.buildDeidPacket({ patient, labs, imaging, meds, question });
  const low = pkt.text.toLowerCase();

  // None of the identifiers or absolute dates/years survive anywhere (case-insensitive)
  const forbidden = [
    "ravi", "kumar", "teja", "gh123456", "ip2026-7788", "ip2026",
    "b-12", "micu-2", "sharma", "9876543210", "gitam hospital",
    "2026-12-10", "10/12/2026", "2026-12-12", "2026-12-13", "2026"
  ];
  for (const tok of forbidden) {
    assert.ok(!low.includes(tok), `forbidden token "${tok}" leaked into packet:\n${pkt.text}`);
  }

  // Age band & sex present
  assert.match(pkt.text, /Age:\s*60-69/);
  assert.match(pkt.text, /Sex:\s*M/);

  // Relative dates in "Day 0 08:30" / "Day +3 08:00" form
  assert.match(pkt.text, /Day 0 08:30/);
  assert.match(pkt.text, /Day \+3 08:00/);
  assert.match(pkt.text, /Day \+2 09:15/);

  // Clinical values preserved
  assert.match(pkt.text, /Creatinine 2\.1 mg\/dL/);
  assert.match(pkt.text, /E\. coli sensitive to meropenem/);
  assert.match(pkt.text, /Right lower zone consolidation/);
  assert.match(pkt.text, /Inj Meropenem 1 g/);
  assert.ok(pkt.text.length <= 6000, "packet capped at 6000 chars");
});

test("buildDeidPacket also invokes window.SMD_redactPHI when present and honours Day 0 from admissionDate", () => {
  let redactCalls = 0;
  const { api } = loadModule({
    redactPHI: (t) => {
      redactCalls++;
      return String(t).replace(/secret-email@example\.com/gi, "[redacted]");
    }
  });
  const pkt = api.buildDeidPacket({
    patient: {
      patientFirstName: "Lakshmi Devi",
      patientId: "P9988",
      dob: "1960-01-15",
      gender: "F",
      admissionDate: "2026-12-01"
    },
    labs: [
      { test: "Sodium", result: "126", units: "mEq/L", low: 135, high: 145, date: "2026-12-04 08:00" }
    ],
    imaging: [
      { studyName: "USG Abdomen", date: "2026-12-02", report: "Normal study. Contact secret-email@example.com." }
    ],
    meds: [],
    question: "Why is sodium low?"
  });
  assert.ok(redactCalls > 0, "window.SMD_redactPHI should be called on free text");
  assert.ok(!pkt.text.includes("secret-email@example.com"));
  assert.ok(!pkt.text.includes("1960-01-15"));
  assert.match(pkt.text, /Day \+3 08:00/, "Day 0 = admissionDate (2026-12-01), so Dec 4 is Day +3");
  assert.match(pkt.text, /Sodium 126 mEq\/L/);
});

test("checkNoIdentifiers fail-closed blocks surviving identifier and prevents AI call", async () => {
  const patient = {
    patientFirstName: "Ravi Kumar Teja",
    patientId: "GH123456",
    episodeId: "IP2026-7788",
    bedName: "B-12",
    wardName: "MICU-2",
    employeeFirstName: "Dr Sharma"
  };

  let aiCalled = false;
  const { api } = loadModule({
    ghis: {
      _patientId: "GH123456",
      getPatientRecord: () => patient,
      fetchLabTests: () => Promise.resolve([]),
      fetchImaging: () => Promise.resolve([]),
      fetchMedications: () => Promise.resolve({ rows: [], failed: false })
    },
    smdAi: {
      on: () => true,
      explain: () => { aiCalled = true; return Promise.resolve({ text: "should not run" }); },
      explainGrounded: () => { aiCalled = true; return Promise.resolve({ text: "should not run" }); }
    }
  });

  // Direct unit check on a hand-made prompt containing GH123456
  const ids = api.extractIdentifiers(patient);
  const chk = api.checkNoIdentifiers("Summary for patient GH123456 with creatinine 2.1", ids);
  assert.equal(chk.ok, false);
  assert.ok(chk.found.some((f) => f.toUpperCase() === "GH123456"));

  // Lowercase variant must also be blocked
  const chkLower = api.checkNoIdentifiers("summary for gh123456", ids);
  assert.equal(chkLower.ok, false);

  // Clean de-identified prompt passes
  const chkOk = api.checkNoIdentifiers("Ward inpatient | Age: 60-69 | Creatinine 2.1 mg/dL (Day +1 08:00)", ids);
  assert.equal(chkOk.ok, true);

  // End-to-end sendAsk fail-closed guard: hand-made leaked prompt must NOT call AI
  api.onOpenPatient("GH123456");
  const res = await api.sendAsk("Summarise", "Summarise", {
    overridePrompt: "Patient GH123456 creatinine 2.1"
  });
  assert.equal(aiCalled, false, "AI must never be called when checkNoIdentifiers fails");
  assert.equal(res.blocked, true);
  assert.equal(res.error, "phi-blocked");
  assert.equal(api._getState().errMsg, "Could not remove all identifiers. Nothing was sent.");
});

test("missing/unloaded sections are marked explicitly and packet prioritises abnormal labs within 6000 chars", () => {
  const { api } = loadModule();
  const manyNormal = [];
  for (let i = 0; i < 140; i++) {
    manyNormal.push({ test: "NormalAnalytes_" + i + "_LongPanelNameForBudgetCheck", result: "42", units: "U/L", low: 10, high: 80, date: "2026-12-10 08:00" });
  }
  manyNormal.push({ test: "Serum Creatinine", result: "4.8", units: "mg/dL", low: 0.6, high: 1.3, date: "2026-12-11 08:00" });

  const pkt = api.buildDeidPacket({
    patient: { dob: "55", gender: "F" },
    labs: manyNormal,
    imaging: [],
    meds: [],
    labsLoaded: true,
    imagingLoaded: false,
    medsLoaded: false
  });
  assert.ok(pkt.text.length <= 6000);
  assert.match(pkt.text, /Serum Creatinine 4\.8 mg\/dL \[HIGH/);
  assert.match(pkt.text, /Radiology: not loaded/);
  assert.match(pkt.text, /Medications: not loaded/);
});

test("wardAskMaikOn honours smd_ward_askmaik, ?wardaskmaik=0|1, and Ask MaiK master switch", () => {
  assert.equal(loadModule().api.wardAskMaikOn(), true, "default ON");
  assert.equal(loadModule({ search: "?wardaskmaik=0" }).api.wardAskMaikOn(), false, "?wardaskmaik=0 disables");
  assert.equal(loadModule({ localStorage: { smd_ward_askmaik: "0" } }).api.wardAskMaikOn(), false, "localStorage 0 disables");
  assert.equal(loadModule({ search: "?wardaskmaik=1", localStorage: { smd_ward_askmaik: "0" } }).api.wardAskMaikOn(), true, "query 1 overrides localStorage 0");
  assert.equal(loadModule({ localStorage: { smd_ai: "0" } }).api.wardAskMaikOn(), false, "master switch smd_ai=0 disables");
  assert.equal(loadModule({ search: "?wardaskmaik=1", smdAi: { on: () => false } }).api.wardAskMaikOn(), false, "master switch off overrides ?wardaskmaik=1");
});
