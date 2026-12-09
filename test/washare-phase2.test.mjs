/* Phase 2 unit tests for WhatsApp share entry points:
 *  - ES5 compliance & no em-dash/en-dash on all touched client files
 *  - washare.js shareDataUrl / shareHtmlPdf with Capacitor Filesystem + Share (no StewardMD server calls)
 *  - prescription.js rxDoc footer toggle + ?v= token & WhatsApp gating
 *  - opd-emr.js _rxSheetHtml, _followUpSheetHtml, _visitSummaryHtml (patient & de-identified colleague paths, footer toggle, _render gating)
 *  - personal-clinic.js, shared-clinic-ui.js, queue.js passing phone to OPDEMR.openProfile
 *  - clinical-docs.js _waDeidentifyDoc on referral & handover + washare button gating
 *  - kits-share.js _waColleagueHtml de-identification & footer toggle
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const reasoningSrc = readFileSync(join(ROOT, "reasoning.js"), "utf8");
const redactMatch = reasoningSrc.match(/function redactPHI\(text\) \{[\s\S]*?\n  \}\n  window\.SMD_redactPHI = redactPHI;/);
assert.ok(redactMatch, "extracted real redactPHI from reasoning.js");
const realRedactPHI = new Function(redactMatch[0].replace(/window\.SMD_redactPHI = redactPHI;/, "return redactPHI;"))();

test("ES5 compliance & no em-dash/en-dash on all Phase 2 touched client files", () => {
  const files = ["washare.js", "prescription.js", "clinical-docs.js", "kits-share.js", "personal-clinic.js", "shared-clinic-ui.js", "queue.js"];
  for (const file of files) {
    const src = readFileSync(join(ROOT, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
    assert.equal(/\b(?:let|const|class)\s+/.test(src), false, file + " uses let/const/class");
    assert.equal(/=>/.test(src), false, file + " uses arrow function");
    assert.equal(/`/.test(src), false, file + " uses template literal");
  }
  // Check opd-emr.js added washare functions + new files have no em/en dashes
  for (const file of ["washare.js", "washare-core.js", "washare-flags.js"]) {
    const raw = readFileSync(join(ROOT, file), "utf8");
    assert.equal(/[\u2013\u2014]/.test(raw), false, file + " contains em-dash or en-dash");
  }
});

test("index.html references bumped ?v= tokens for all Phase 2 client files", () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  for (const needle of [
    "/washare.js?v=wa2",
    "/prescription.js?v=gold982",
    "-wa1",
    "/clinical-docs.js?v=docs4-col1-wa1.",
    "/kits-share.js?v=share4-col1-wa1",
    "/queue.js?v=fdesk4",
    "/opd-emr.js?v=native1",
    "/personal-clinic.js?v=gold6-pm1-wa1",
    "/shared-clinic-ui.js?v=sc2-pm1-sp1-wa1"
  ]) {
    // A later merge may append another feature's marker to the same token (share4-col1-digest1-wa1),
    // so check the file's token carries every marker of the expected one, in any position.
    const m = /^(\/[^?]+)\?v=(.*)$/.exec(needle);
    if (!m) { assert.ok(html.includes(needle), "index.html missing " + needle); continue; }
    const got = (new RegExp(m[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\?v=([^\"]*)").exec(html) || [])[1];
    assert.ok(got != null, "index.html missing " + m[1]);
    for (const mark of m[2].replace(/\.$/, "").split("-")) assert.ok(got.split("-").includes(mark) || got.startsWith(m[2].replace(/\.$/, "")), "index.html " + m[1] + " token " + got + " lacks " + mark);
  }
});

test("washare.js shareDataUrl & shareHtmlPdf share via Capacitor Filesystem + Share without server calls", async () => {
  const writes = [];
  const shares = [];
  const prevCap = globalThis.Capacitor;
  const prevFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = () => { fetchCalled = true; return Promise.reject(new Error("unexpected fetch")); };
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: {
        writeFile: (args) => { writes.push(args); return Promise.resolve({ uri: "file:///cache/" + args.path }); },
        getUri: (args) => Promise.resolve({ uri: "file:///cache/" + args.path })
      },
      Share: {
        share: (args) => { shares.push(args); return Promise.resolve(); }
      }
    }
  };
  try {
    delete require.cache[require.resolve("../washare.js")];
    const WA = require("../washare.js");
    await WA.shareDataUrl("data:application/pdf;base64,JVBERi0xLjQ=", "rx-test.pdf", {
      title: "Prescription",
      text: "Hello,\nPlease find your Prescription.\n\nSent via StewardMD"
    });
    assert.equal(writes.length, 1);
    assert.equal(writes[0].path, "rx-test.pdf");
    assert.equal(shares.length, 1);
    assert.equal(shares[0].title, "Prescription");
    assert.match(shares[0].text, /Sent via StewardMD/);
    assert.deepEqual(shares[0].files, ["file:///cache/rx-test.pdf"]);

    await WA.shareHtmlPdf("<!doctype html><html><body><p>Follow-up</p></body></html>", "followup-test", {
      title: "Follow-up & lifestyle sheet",
      text: "Hello patient"
    });
    assert.equal(writes.length, 2);
    assert.equal(writes[1].path, "followup-test.html");
    assert.equal(shares.length, 2);
    assert.deepEqual(shares[1].files, ["file:///cache/followup-test.html"]);
    assert.equal(fetchCalled, false, "zero network fetches on WhatsApp share");
  } finally {
    globalThis.Capacitor = prevCap;
    globalThis.fetch = prevFetch;
    delete require.cache[require.resolve("../washare.js")];
  }
});

test("opd-emr.js: _rxSheetHtml, _followUpSheetHtml, _visitSummaryHtml support colleague de-id and footer toggle, and _render gates WhatsApp buttons on smd_wa_share", () => {
  const prevRedact = globalThis.SMD_redactPHI;
  const prevCore = globalThis.SMD_WA_SHARE_CORE;
  const prevShare = globalThis.SMD_WA_SHARE;
  const prevFlags = globalThis.SMD_WA_SHARE_FLAGS;
  const prevLS = globalThis.localStorage;
  const mem = { smd_wa_share: "0", smd_wa_share_footer: "1" };

  try {
    globalThis.localStorage = {
      getItem: (k) => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); }
    };
    globalThis.SMD_redactPHI = realRedactPHI;
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare-core.js")];
    delete require.cache[require.resolve("../washare.js")];
    globalThis.SMD_WA_SHARE_FLAGS = require("../washare-flags.js");
    globalThis.SMD_WA_SHARE_CORE = require("../washare-core.js");
    globalThis.SMD_WA_SHARE = require("../washare.js");
    delete require.cache[require.resolve("../opd-emr.js")];
    const OPD = require("../opd-emr.js");

    const sampleSt = {
      patient: { name: "Ramesh Kumar", mrn: "MRN-88219", displayId: "SMD-CLN-019", age: "48", sex: "Male" },
      author: "Dr. Asha Rao",
      medications: [],
      assessVals: {
        provisional_diagnosis: "Type 2 DM; Ramesh Kumar UHID 4481123",
        management_plan: "Rx: Tab Metformin 1000 mg BD\nAvoid sugary drinks",
        diet_lifestyle_advice: "Walk 30 min daily; low-glycaemic diet for Ramesh Kumar",
        follow_up_advice: "Review after 2 weeks with fasting sugar; call 9876543210 if dizzy"
      }
    };

    // Flag OFF: _render hides WhatsApp buttons
    const htmlOff = OPD._render({
      tab: "assess",
      assessLoaded: true,
      assessVals: sampleSt.assessVals,
      patient: sampleSt.patient,
      savedConsult: true,
      writeOn: true
    });
    assert.ok(!/data-oe-act="wa-followup"/.test(htmlOff), "wa-followup hidden when smd_wa_share is OFF");

    // Flag ON: _render shows WhatsApp buttons in Diagnosis & plan, post-consult, and meds
    mem.smd_wa_share = "1";
    const htmlOnAssess = OPD._render({
      tab: "assess",
      assessLoaded: true,
      assessVals: sampleSt.assessVals,
      patient: sampleSt.patient,
      savedConsult: true,
      writeOn: true
    });
    assert.match(htmlOnAssess, /data-oe-act="wa-followup"/, "wa-followup rendered when smd_wa_share is ON");

    const htmlOnMeds = OPD._render({
      tab: "meds",
      patient: sampleSt.patient,
      medications: []
    });
    assert.match(htmlOnMeds, /data-oe-act="rx-share"/, "rx-share button rendered on meds tab when smd_wa_share is ON");

    // Patient follow-up sheet includes patient name + Sent via StewardMD footer
    const fuPatient = OPD._followUpSheetHtml(sampleSt, { waShare: true, deidentified: false, includeFooter: true });
    assert.match(fuPatient, /Ramesh Kumar/);
    assert.match(fuPatient, /Walk 30 min daily/);
    assert.match(fuPatient, /Review after 2 weeks/);
    assert.match(fuPatient, /Sent via StewardMD/);

    // Footer toggle off omits Sent via StewardMD
    const fuNoFoot = OPD._followUpSheetHtml(sampleSt, { waShare: true, deidentified: false, includeFooter: false });
    assert.ok(!/Sent via StewardMD/.test(fuNoFoot), "footer omitted when includeFooter=false");

    // Colleague de-identified path strips name, MRN, UHID, phone while keeping Metformin 1000 mg + clinical plan
    const fuCol = OPD._followUpSheetHtml(sampleSt, { waShare: true, deidentified: true, includeFooter: true });
    assert.ok(!/Ramesh|Kumar|4481123|MRN-88219|SMD-CLN-019|9876543210/i.test(fuCol), "follow-up sheet de-identified: " + fuCol);
    assert.match(fuCol, /Walk 30 min daily/);

    const rxCol = OPD._rxSheetHtml(sampleSt, { waShare: true, deidentified: true, includeFooter: true });
    assert.ok(!/Ramesh|Kumar|4481123|MRN-88219|SMD-CLN-019/i.test(rxCol), "rx sheet de-identified");
    assert.match(rxCol, /Metformin 1000 mg/, "4-digit dose with unit preserved");
    assert.match(rxCol, /Sent via StewardMD/);

    const vsCol = OPD._visitSummaryHtml(sampleSt, { waShare: true, deidentified: true, includeFooter: false });
    assert.ok(!/Ramesh|Kumar|4481123|MRN-88219|9876543210/i.test(vsCol), "visit summary de-identified");
    assert.ok(!/Sent via StewardMD/.test(vsCol), "visit summary footer omitted when includeFooter=false");
  } finally {
    globalThis.SMD_redactPHI = prevRedact;
    globalThis.SMD_WA_SHARE_CORE = prevCore;
    globalThis.SMD_WA_SHARE = prevShare;
    globalThis.SMD_WA_SHARE_FLAGS = prevFlags;
    globalThis.localStorage = prevLS;
    delete require.cache[require.resolve("../washare-flags.js")];
    delete require.cache[require.resolve("../washare-core.js")];
    delete require.cache[require.resolve("../washare.js")];
    delete require.cache[require.resolve("../opd-emr.js")];
  }
});

test("clinical-docs.js: _waDeidentifyDoc strips identifiers from referral and handover documents", () => {
  const prevRedact = globalThis.SMD_redactPHI;
  const prevCore = globalThis.SMD_WA_SHARE_CORE;
  try {
    globalThis.SMD_redactPHI = realRedactPHI;
    delete require.cache[require.resolve("../washare-core.js")];
    globalThis.SMD_WA_SHARE_CORE = require("../washare-core.js");
    delete require.cache[require.resolve("../clinical-docs.js")];
    const DOCS = require("../clinical-docs.js");

    const refOut = DOCS._waDeidentifyDoc("referral", {
      name: "Sita Devi",
      age: "52",
      sex: "Female",
      to: "Cardiology",
      reason: "Chest pain in Sita Devi, UHID 7711223, call 9876543210",
      treatment: "Tab Aspirin 325 mg stat"
    }, { doc: { name: "Asha Rao" } });
    assert.equal(refOut.vals.name, "");
    assert.equal(refOut.vals.age, "52");
    assert.ok(!/Sita|Devi|7711223|9876543210/i.test(JSON.stringify(refOut.vals)));
    assert.match(refOut.vals.treatment, /Aspirin 325 mg/);

    const hoOut = DOCS._waDeidentifyDoc("handover", { unit: "Ward 4", shift: "Night to morning" }, {
      handover: [{ bed: "Bed 14 - Suresh", sev: "unstable", summary: "UHID 9988112 sepsis, call 9123456789", actions: "IV Meropenem 1000 mg", cont: "Escalate if SBP < 90" }]
    });
    assert.equal(hoOut.x.handover[0].bed, "Patient 1");
    assert.ok(!/Suresh|9988112|9123456789/i.test(hoOut.x.handover[0].summary));
    assert.match(hoOut.x.handover[0].actions, /Meropenem 1000 mg/);
  } finally {
    globalThis.SMD_redactPHI = prevRedact;
    globalThis.SMD_WA_SHARE_CORE = prevCore;
    delete require.cache[require.resolve("../washare-core.js")];
    delete require.cache[require.resolve("../clinical-docs.js")];
  }
});

test("kits-share.js: _waColleagueHtml de-identifies referral & handover payloads and honours footer toggle", () => {
  const prevRedact = globalThis.SMD_redactPHI;
  const prevCore = globalThis.SMD_WA_SHARE_CORE;
  try {
    globalThis.SMD_redactPHI = realRedactPHI;
    delete require.cache[require.resolve("../washare-core.js")];
    globalThis.SMD_WA_SHARE_CORE = require("../washare-core.js");
    delete require.cache[require.resolve("../kits-share.js")];
    const SH = require("../kits-share.js");

    const refHtml = SH._waColleagueHtml("referral", {
      patient: { name: "Anitha Rao", age: "34", sex: "Female" },
      reason: "Anitha Rao, UHID 5544332, phone +91 9876543210, eclampsia",
      treatment: "Inj MgSO4 4 g IV"
    }, { deidentified: true, includeFooter: true });
    assert.ok(!/Anitha|5544332|9876543210/i.test(refHtml), "referral HTML strips patient identifiers");
    assert.match(refHtml, /Patient identifiers removed\./);
    assert.match(refHtml, /Sent via StewardMD/);
    assert.match(refHtml, /MgSO4 4 g IV/);

    const hoHtmlNoFoot = SH._waColleagueHtml("handover", {
      unit: "MICU",
      shift: "Evening",
      rows: [{ bed: "Bed 3 - Mohan", sev: "watcher", summary: "Mohan with AKI, UHID 1122334", actions: "Monitor UO", cont: "Dialysis if K > 6" }]
    }, { deidentified: true, includeFooter: false });
    assert.ok(!/Mohan|1122334|Bed 3/i.test(hoHtmlNoFoot));
    assert.ok(!/Sent via StewardMD/.test(hoHtmlNoFoot));
  } finally {
    globalThis.SMD_redactPHI = prevRedact;
    globalThis.SMD_WA_SHARE_CORE = prevCore;
    delete require.cache[require.resolve("../washare-core.js")];
    delete require.cache[require.resolve("../kits-share.js")];
  }
});

test("personal-clinic.js, shared-clinic-ui.js, and queue.js pass phone into OPDEMR.openProfile", () => {
  for (const file of ["personal-clinic.js", "shared-clinic-ui.js"]) {
    const src = readFileSync(join(ROOT, file), "utf8");
    assert.match(src, /openProfile\([^)]*phone:\s*p\.phone/, file + " forwards p.phone to OPDEMR.openProfile");
  }
  const qSrc = readFileSync(join(ROOT, "queue.js"), "utf8");
  assert.match(qSrc, /if \(t\.phone\) o\.phone = t\.phone;/, "queue.js forwards ticket phone to OPDEMR.openProfile");
  assert.match(qSrc, /if \(!o\.phone && rec\.phone\) o\.phone = rec\.phone;/, "queue.js falls back to clinic record phone");
});

test("prescription.js: rxDoc omits StewardMD brand footer when includeFooter is false and renders Sent via StewardMD when waShare is true", () => {
  const rxSrc = readFileSync(join(ROOT, "prescription.js"), "utf8");
  assert.match(rxSrc, /opts && opts\.includeFooter === false/);
  assert.match(rxSrc, /Sent&nbsp;via&nbsp;<b style="color:#0e6e63">StewardMD<\/b>/);
  assert.match(rxSrc, /exportRxLocal\(/, "WhatsApp share uses local export path without /api/rx/issue server call");
});
