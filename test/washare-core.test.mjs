/* Unit tests for washare-flags.js, washare-core.js, and washare.js:
 *  - flag defaults (smd_wa_share default OFF, smd_wa_share_footer default ON)
 *  - phone normalisation to +91
 *  - message builder & wa.me URL builder (doctor/clinic, footer toggle, no PHI in URL)
 *  - de-identification on the colleague path (stripIdentifiers + SMD_redactPHI)
 *  - ES5 compliance for shipped client JS
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const FLAGS = require("../washare-flags.js");
const CORE = require("../washare-core.js");
const DEID = await import("../functions/_deid.js");

// Extract the real redactPHI from reasoning.js so colleague de-id tests verify real integration.
const reasoningSrc = readFileSync(join(ROOT, "reasoning.js"), "utf8");
const redactMatch = reasoningSrc.match(/function redactPHI\(text\) \{[\s\S]*?\n  \}\n  window\.SMD_redactPHI = redactPHI;/);
assert.ok(redactMatch, "extracted real redactPHI from reasoning.js");
const realRedactPHI = new Function(redactMatch[0].replace(/window\.SMD_redactPHI = redactPHI;/, "return redactPHI;"))();

test("flags: smd_wa_share defaults ON and smd_wa_share_footer defaults ON", () => {
  assert.equal(FLAGS.on(), true);
  assert.equal(FLAGS.bool("smd_wa_share"), true);
  assert.equal(FLAGS.footerOn(), true);
  assert.equal(FLAGS.bool("smd_wa_share_footer"), true);
  assert.equal(FLAGS.defs().smd_wa_share.query, "washare");
  assert.equal(FLAGS.defs().smd_wa_share_footer.query, "washarefoot");
});

test("phone normalisation: normalises valid Indian mobile formats to +91", () => {
  for (const input of [
    "9876543210",
    "98765 43210",
    "98765-43210",
    "(98765) 43210",
    "09876543210",
    "919876543210",
    "+919876543210",
    "+91 98765-43210",
    "00919876543210"
  ]) {
    const r = CORE.normalizePhoneIndia(input);
    assert.equal(r.ok, true, "expected ok for " + input + ": " + r.error);
    assert.equal(r.e164, "+919876543210");
    assert.equal(r.waNumber, "919876543210");
    assert.equal(r.national, "9876543210");
    assert.equal(r.formatted, "+91 98765 43210");
  }

  for (const bad of ["", "   ", "98765", "5876543210", "1234567890", "+14155551234", "9876543210123", "abcdefghij"]) {
    const r = CORE.normalizePhoneIndia(bad);
    assert.equal(r.ok, false, "expected rejection for " + bad);
    assert.ok(r.error && r.error.length > 0);
  }
});

test("message builder: patient mode includes doctor, clinic, and toggleable Sent via StewardMD footer", () => {
  const onMsg = CORE.buildMessage({
    mode: "patient",
    docTitle: "Prescription",
    doctorName: "Asha Rao",
    clinicName: "City Care Clinic",
    patientName: "Lakshmi Devi",
    includeFooter: true
  });
  assert.match(onMsg.text, /^Hello Lakshmi Devi,/);
  assert.match(onMsg.text, /Prescription from Dr\. Asha Rao, City Care Clinic\./);
  assert.match(onMsg.text, /\n\nSent via StewardMD$/);
  assert.equal(onMsg.deidentified, false);
  assert.ok(!/[\u2013\u2014]/.test(onMsg.text), "no em-dash or en-dash in patient message");

  const offMsg = CORE.buildMessage({
    mode: "patient",
    docTitle: "Follow-up & Diet Plan",
    doctorName: "Dr. Asha Rao",
    clinicName: "City Care Clinic",
    patientName: "Lakshmi Devi",
    includeFooter: false
  });
  assert.ok(!/Dr\. Dr\./.test(offMsg.text), "does not duplicate Dr. prefix");
  assert.ok(!/Sent via StewardMD/.test(offMsg.text), "footer omitted when toggled off");
});

test("wa.me URL builder: normalises phone to 91... and excludes patient/clinical PHI from URL", () => {
  const built = CORE.buildWaUrl({
    phone: "098765 43210",
    mode: "patient",
    docTitle: "Prescription",
    doctorName: "Asha Rao",
    clinicName: "City Care Clinic",
    patientName: "Lakshmi Devi",
    summaryText: "Diagnosis: Type 2 Diabetes; Tab Metformin 500 mg BD",
    includeFooter: true
  });
  assert.equal(built.ok, true);
  assert.ok(built.url.startsWith("https://wa.me/919876543210?text="));
  const decoded = decodeURIComponent(built.url.split("?text=")[1]);
  assert.match(decoded, /Dr\. Asha Rao, City Care Clinic/);
  assert.match(decoded, /Sent via StewardMD/);
  assert.ok(!/Lakshmi|Diabetes|Metformin/.test(decoded), "URL query carries zero patient name or clinical PHI");

  const bad = CORE.buildWaUrl({ phone: "12345", docTitle: "Prescription" });
  assert.equal(bad.ok, false);
  assert.equal(bad.url, "");
});

test("colleague de-identification: strips identifiers via SMD_redactPHI + stripIdentifiers while keeping clinical facts", () => {
  const raw = "Patient: Ramesh Kumar, UHID: 4481123, MRN SMD-CLN-0012, Bed 12, Ward 4, phone +91 98765 43210, email ramesh.k@gmail.com, DOB 14/05/1980.\n45M with sepsis, BP 90/60, Tab Metformin 1000 mg BD, Paracetamol 500 mg SOS.";
  const cleaned = CORE.deidentifyText(raw, { redactFn: realRedactPHI, patientName: "Ramesh Kumar" });
  assert.ok(!/Ramesh|Kumar|4481123|SMD-CLN-0012|98765|43210|ramesh\.k@gmail\.com|14\/05\/1980/i.test(cleaned), "identifiers removed: " + cleaned);
  assert.ok(!/Bed 12|Ward 4/i.test(cleaned), "bed and ward removed: " + cleaned);
  assert.match(cleaned, /45M with sepsis, BP 90\/60/, "clinical vitals and age/sex preserved");
  assert.match(cleaned, /Metformin 1000 mg/, "4-digit dose with unit preserved");
  assert.match(cleaned, /Paracetamol 500 mg/, "3-digit dose preserved");

  // Also check parity with server stripIdentifiers on raw identifier patterns
  const serverClean = DEID.stripIdentifiers("bed 12 UHID 4481123 call 9876543210 sepsis");
  const clientClean = CORE.deidentifyText("bed 12 UHID 4481123 call 9876543210 sepsis", { redactFn: realRedactPHI });
  assert.ok(!/4481123|9876543210|bed 12/i.test(serverClean));
  assert.ok(!/4481123|9876543210|bed 12/i.test(clientClean));
  assert.match(clientClean, /sepsis/);
});

test("colleague payload & message builder: removes structured identifiers and states de-identification", () => {
  const cleanPayload = CORE.deidentifyPayload({
    patientName: "Sita Devi",
    patientPhone: "+91 9876543210",
    mrn: "MRN-998877",
    displayId: "SMD-CLN-004",
    stewardId: "STW-1234",
    age: "52",
    sex: "Female",
    dx: "Community acquired pneumonia; Sita Devi admitted Bed 7",
    meds: ["Tab Amoxiclav 625 mg TDS x 5 days", "Call 9876543210 if fever"],
    followup: "Review after 3 days at Ward 2"
  }, { redactFn: realRedactPHI });

  assert.equal(cleanPayload.patientName, "");
  assert.equal(cleanPayload.patientPhone, "");
  assert.equal(cleanPayload.mrn, "");
  assert.equal(cleanPayload.displayId, "");
  assert.equal(cleanPayload.stewardId, "");
  assert.equal(cleanPayload.age, "52");
  assert.equal(cleanPayload.sex, "Female");
  assert.ok(!/Sita|Devi|Bed 7|9876543210|Ward 2/i.test(JSON.stringify(cleanPayload)));
  assert.match(cleanPayload.dx, /Community acquired pneumonia/);
  assert.match(cleanPayload.meds[0], /Amoxiclav 625 mg TDS/);

  const colMsg = CORE.buildMessage({
    mode: "colleague",
    docTitle: "Referral letter",
    doctorName: "Asha Rao",
    clinicName: "City Care Clinic",
    patientName: "Sita Devi",
    summaryText: "52F with CAP, UHID 4481123, Sita Devi, Amoxiclav 625 mg",
    includeFooter: true,
    redactFn: realRedactPHI
  });
  assert.equal(colMsg.deidentified, true);
  assert.ok(!/Sita|Devi|4481123/.test(colMsg.text), "colleague message removes patient identifiers");
  assert.match(colMsg.text, /Patient identifiers removed\./);
  assert.match(colMsg.text, /Sent via StewardMD/);
});

test("ES5 compliance & no em-dash/en-dash: washare-flags.js, washare-core.js, washare.js, washare.css", () => {
  for (const file of ["washare-flags.js", "washare-core.js", "washare.js"]) {
    const src = readFileSync(join(ROOT, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    assert.equal(/\b(?:let|const|class)\s+/.test(src), false, file + " uses let/const/class");
    assert.equal(/=>/.test(src), false, file + " uses arrow function");
    assert.equal(/`/.test(src), false, file + " uses template literal");
    assert.equal(/[\u2013\u2014]/.test(src), false, file + " contains em-dash or en-dash");
  }
  const css = readFileSync(join(ROOT, "washare.css"), "utf8");
  assert.equal(/[\u2013\u2014]/.test(css), false, "washare.css contains em-dash or en-dash");
});

test("washare.js inert when smd_wa_share is OFF; Settings footer toggle renders only when ON", () => {
  // Default is ON (owner 2026-12-09), so test the OFF path with the user's switch stored as "0".
  const prevLS0 = globalThis.localStorage;
  try {
    globalThis.localStorage = { getItem: (k) => (k === "smd_wa_share" ? "0" : null), setItem() {} };
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare.js")];
    require("../washare-flags.js");
    const WA = require("../washare.js");
    assert.equal(WA.on(), false);
    assert.equal(WA.settingsHTML(), "");
    assert.equal(WA.openConfirm({ docTitle: "Prescription" }), false);
  } finally {
    globalThis.localStorage = prevLS0;
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare.js")];
  }

  // In Node without localStorage, test query/override via global localStorage shim:
  const mem = { smd_wa_share: "1", smd_wa_share_footer: "1" };
  const prevLS = globalThis.localStorage;
  try {
    globalThis.localStorage = {
      getItem: (k) => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); }
    };
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare.js")];
    const F2 = require("../washare-flags.js");
    const WA2 = require("../washare.js");
    assert.equal(F2.on(), true);
    assert.equal(WA2.on(), true);
    assert.match(WA2.settingsHTML(), /WhatsApp footer signature/);
    assert.match(WA2.settingsHTML(), /Sent via StewardMD/);
    F2.set("smd_wa_share_footer", false);
    assert.equal(WA2.footerOn(), false);
    assert.match(WA2.settingsHTML(), /Off\. No StewardMD footer line/);
  } finally {
    globalThis.localStorage = prevLS;
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare.js")];
  }
});
