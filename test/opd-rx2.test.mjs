// test/opd-rx2.test.mjs - Stage 2 prescription (flag smd_opd_rx2, default OFF).
// Letterhead, A4/A5 paper, second print language from reviewed catalogue strings only,
// repeat-last-visit and favourites/templates as an unticked draft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../opd-emr.js", import.meta.url), "utf8");
const FLAGS = readFileSync(new URL("../queue-flags.js", import.meta.url), "utf8");

function memLS(init) {
  const m = Object.assign({}, init || {});
  return { _m: m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
}
function load(opts) {
  opts = opts || {};
  const win = {};
  const ls = memLS(opts.ls);
  win.localStorage = ls;
  win.location = { hostname: "example.test", search: "" };
  const mkEl = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], appendChild() {} });
  const doc = { getElementById: () => null, createElement: mkEl, body: { appendChild() {} }, documentElement: mkEl(), addEventListener: () => {}, head: { appendChild() {} }, querySelectorAll: () => [] };
  win.SMD_QUEUE_FLAGS = { bool: (k) => ls.getItem(k) === "1", defs: () => ({}) };
  if (opts.rx) win.SMD_RX = opts.rx;
  if (opts.i18n) win.WSQI18n = opts.i18n;
  if (opts.print) win.WSQPrint = opts.print;
  if (opts.safety) win.SMD_SCRIBESAFETY = opts.safety;
  if (opts.confirm) win.confirm = opts.confirm;
  if (opts.fetch) win.fetch = opts.fetch;
  if (opts.toast) win.toast = opts.toast;
  if (opts.auth) win.SMD_AUTH = opts.auth;
  new Function("window", "document", "location", "localStorage", "fetch", "confirm", SRC)(win, doc, win.location, ls, win.fetch || (() => Promise.reject(new Error("no fetch stub"))), win.confirm || (() => true));
  return { OE: win.OPDEMR, win, ls };
}
function jsonRes(body, ok, status) {
  return Promise.resolve({ ok: ok !== false, status: status || 200, json: () => Promise.resolve(body) });
}
const CLINIC_RX = {
  getClinic: () => ({ name: "City <Care> Clinic", address: "1 Main Road", phone: "080-1234" }),
  getSign: () => "data:image/png;base64,AAA",
  _verifiedSync: () => true,
  _regNoSync: () => "KA-12345",
  _templates: () => [{ name: "URI", lines: [{ drug: "Tab Paracetamol", dose: "650 mg", freq: "TDS", duration: "3 days" }] }]
};
const ST = {
  patient: { name: "Asha Rao", mrn: "MR1", displayId: "SMD-1", age: "30", sex: "Female" },
  author: "Dr Asha Rao", qualification: "MBBS, MD",
  medications: [],
  assessVals: { provisional_diagnosis: "Fever", management_plan: "Rx: Tab Paracetamol 650 mg TDS 3 days After food\nRx: Tab Mystery 10 mg OD 5 days Take with a secret sauce" }
};
function i18nStub() {
  const en = { "print.dc.section.medications": "Medications", "rx.instr.after-food": "After food", "print.tr.authority.rx": "The English prescription is the authoritative one. Medicine names, doses, diagnoses, results and anything else your care team recorded are printed in English only." };
  const te = { "print.dc.section.medications": "MEDS_TE", "rx.instr.after-food": "AFTER_FOOD_TE", "print.tr.authority.rx": "AUTH_TE" };
  const cats = { en, te };
  return { _catalogs: cats, t: (k, v, lang) => (cats[lang] && cats[lang][k]) || en[k] || k, languages: () => [{ code: "en", name: "English" }, { code: "te", name: "Telugu" }], offered: (c) => !!cats[c] };
}

test("flag is declared default OFF in queue-flags DEFS", () => {
  assert.match(FLAGS, /smd_opd_rx2:\s*\{\s*type: "bool", def: false/);
});

test("flag off: prescription HTML is identical and Medications has no rx2 panel", () => {
  const off = load({ rx: CLINIC_RX }).OE._rxSheetHtml(ST);
  const off2 = load({}).OE._rxSheetHtml(ST);
  assert.equal(off, off2);
  assert.ok(!/rx-letterhead|Reg\. No\.|Prescription options|Repeat last visit/.test(off));
  const meds = load({ rx: CLINIC_RX }).OE._render({ tab: "meds", patient: ST.patient, medications: [] });
  assert.ok(!/Prescription options|rx2-/.test(meds));
});

test("flag on: letterhead prints clinic, doctor, qualification, verified reg and signature; missing values omitted", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX });
  const html = OE._rxSheetHtml(ST);
  assert.match(html, /City &lt;Care&gt; Clinic/);
  assert.match(html, /1 Main Road/);
  assert.match(html, /080-1234/);
  assert.match(html, /Dr Asha Rao/);
  assert.match(html, /MBBS, MD/);
  assert.match(html, /Reg\. No\. KA-12345/);
  assert.match(html, /data:image\/png;base64,AAA/);
  const bare = load({ ls: { smd_opd_rx2: "1" }, rx: { getClinic: () => ({}), getSign: () => "", _verifiedSync: () => false, _regNoSync: () => "", _templates: () => [] } })
    .OE._rxSheetHtml({ patient: ST.patient, author: "", medications: [], assessVals: {} });
  assert.ok(!/City/.test(bare));
  assert.match(bare, /Reg\. No\. ______________________/);
});

test("unverified registration number is never printed, only the blank line", () => {
  const rx = Object.assign({}, CLINIC_RX, { _verifiedSync: () => false, _regNoSync: () => "" });
  const html = load({ ls: { smd_opd_rx2: "1" }, rx }).OE._rxSheetHtml(ST);
  assert.ok(!/KA-12345/.test(html));
  assert.match(html, /Reg\. No\. ______________________/);
});

test("paper choice is remembered on the device and changes the sheet size", () => {
  const a5 = load({ ls: { smd_opd_rx2: "1", smd_opd_rx_paper: "A5" }, rx: CLINIC_RX });
  assert.equal(a5.OE._rx2Paper(), "A5");
  assert.match(a5.OE._rxSheetHtml(ST), /@page\{size:A5/);
  const a4 = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX });
  assert.equal(a4.OE._rx2Paper(), "A4");
  assert.match(a4.OE._rxSheetHtml(ST), /@page\{size:A4/);
});

test("de-identified share carries no patient identity and no letterhead", () => {
  const st = Object.assign({}, ST, { patient: { name: "Meera Nair", mrn: "MR1", displayId: "SMD-1", age: "30", sex: "Female" } });
  const html = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX }).OE._rxSheetHtml(st, { deidentified: true, waShare: true });
  assert.ok(!/Meera|Nair|SMD-1|MR1|City/.test(html), "no patient name, ID or letterhead in de-identified output");
  assert.match(html, /Patient \(de-identified\)/);
});

test("second language: only exact reviewed strings translate; unknown instruction stays English; drug and dose untouched", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1", smd_opd_rx_lang: "te" }, rx: CLINIC_RX, i18n: i18nStub() });
  const structured = { patient: ST.patient, author: ST.author, qualification: ST.qualification, medications: [{ drugText: "Tab Paracetamol", dosage: "650 mg", frequency: "After food", duration: "3 days" }], assessVals: {} };
  const html = OE._rxSheetHtml(structured);
  assert.match(html, /MEDS_TE/);
  assert.match(html, /AFTER_FOOD_TE/);
  assert.match(html, /Tab Paracetamol 650 mg After food 3 days/);
  const free = OE._rxSheetHtml(ST);
  assert.ok(!/AFTER_FOOD_TE/.test(free), "free-text plan line with no separate field is not translated");
  assert.match(free, /Tab Paracetamol 650 mg TDS 3 days After food/);
  assert.match(free, /Tab Mystery 10 mg OD 5 days/);
  assert.equal(OE._rx2TrExact("Medications", "te"), "MEDS_TE");
  assert.equal(OE._rx2TrExact("Investigations advised", "te"), null);
  assert.deepEqual(OE._rx2InstrFor("Tab X 5 mg OD Take with a secret sauce", "te"), []);
});

test("repeat: previous visit only, same patient only, nothing ticked by default", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1" } });
  const now = new Date(); now.setHours(12, 0, 0, 0);
  const prevTs = now.getTime() - 7 * 864e5, oldTs = now.getTime() - 14 * 864e5;
  const list = [
    { drug: "TodayDrug", dose: "1", ts: now.getTime() },
    { drug: "PrevDrug", dose: "2", freq: "BD", duration: "5 days", ts: prevTs },
    { drug: "OldDrug", dose: "3", ts: oldTs }
  ];
  const prev = OE._rx2PreviousVisit(list, now.getTime());
  assert.deepEqual(prev.lines.map((l) => l.drug), ["PrevDrug"]);
  const draft = OE._rx2Draft("From last visit, " + prev.dateLabel, prev.lines, "MR1");
  assert.ok(draft.lines.every((l) => l.checked === false));
  assert.equal(OE._rx2DraftForPatient(draft, "MR2"), null);
  assert.equal(OE._rx2DraftForPatient(draft, "MR1"), draft);
  const html = OE._render({ tab: "meds", patient: { name: "A", mrn: "MR1" }, medications: [], rx2Draft: draft });
  assert.match(html, /From last visit,/);
  assert.ok(!/checked/.test(html.split("From last visit")[1].split("Save ticked")[0].replace(/type="checkbox"/g, "")), "no line is pre-ticked in the draft markup");
});

test("checks run on draft lines: allergy conflict is reported", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1" } });
  const lines = OE._rx2Draft("From last visit, x", [{ drug: "Ibuprofen", dose: "400 mg", freq: "TDS", duration: "3 days" }], "MR1").lines;
  const findings = OE._rx2CheckLines(lines, { assessVals: { Known_allergies_details: "NSAID allergy" }, patient: {} });
  assert.ok(findings.some((f) => /allergy/i.test(f.message)));
  assert.deepEqual(OE._rx2CheckLines(lines, { assessVals: {}, patient: {} }).filter((f) => /allergy/i.test(f.message)), []);
});

test("favourites store no patient data and templates load as unticked drafts", () => {
  const { OE, ls } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX });
  assert.equal(OE._rx2SaveFav({ drug: "Tab Dolo", dose: "650 mg", freq: "TDS", duration: "3 days", patient: "Asha Rao", mrn: "MR1" }), true);
  const stored = JSON.stringify(ls._m);
  assert.ok(!/Asha Rao|MR1/.test(stored));
  assert.deepEqual(OE._rx2Favs(), [{ drug: "Tab Dolo", dose: "650 mg", freq: "TDS", duration: "3 days" }]);
  const tplDraft = OE._rx2Draft("Template: URI", CLINIC_RX._templates()[0].lines, "MR1");
  assert.equal(tplDraft.lines[0].checked, false);
  assert.match(tplDraft.lines[0].text, /Tab Paracetamol 650 mg TDS 3 days/);
});

test("item1: negated or partial instruction text never translates; only a full separate field does", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, i18n: i18nStub() });
  assert.deepEqual(OE._rx2InstrFor("not after food", "te"), []);
  assert.deepEqual(OE._rx2InstrFor("avoid before food", "te"), []);
  assert.deepEqual(OE._rx2InstrFor({ drug: "Tab X", text: "Tab X not after food" }, "te"), []);
  assert.deepEqual(OE._rx2InstrFor({ instruction: "not after food" }, "te"), []);
  assert.deepEqual(OE._rx2InstrFor({ instruction: " After Food " }, "te"), ["AFTER_FOOD_TE"]);
  assert.deepEqual(OE._rx2InstrFor({ freq: "after food" }, "te"), ["AFTER_FOOD_TE"]);
  assert.deepEqual(OE._rx2InstrFor({ frequency: "AFTER FOOD" }, "te"), ["AFTER_FOOD_TE"]);
});

test("item2: each translation prints directly under its own medicine, not in a pooled list", () => {
  const { OE } = load({ ls: { smd_opd_rx2: "1", smd_opd_rx_lang: "te" }, rx: CLINIC_RX, i18n: i18nStub() });
  const st = { patient: ST.patient, author: ST.author, medications: [
    { drugText: "Tab Paracetamol", dosage: "650 mg", frequency: "After food", duration: "3 days" },
    { drugText: "Tab Cetirizine", dosage: "10 mg", frequency: "After food", duration: "5 days" }
  ], assessVals: {} };
  const html = OE._rxSheetHtml(st);
  const first = html.indexOf("Tab Paracetamol"), second = html.indexOf("Tab Cetirizine");
  const tr1 = html.indexOf("AFTER_FOOD_TE"), tr2 = html.indexOf("AFTER_FOOD_TE", tr1 + 1);
  assert.ok(first >= 0 && second > first && tr1 > first && tr1 < second, "first translation sits under the first medicine");
  assert.ok(tr2 > second, "same instruction is repeated under the second medicine");
  const block = OE._rx2TranslatedBlock(st.medications, "te");
  assert.ok(block.indexOf("Tab Paracetamol") >= 0 && block.indexOf("Tab Paracetamol") < block.indexOf("AFTER_FOOD_TE"));
  assert.ok(block.indexOf("Tab Cetirizine") > block.indexOf("AFTER_FOOD_TE"));
});

test("item3: wardsynq save saves every ticked line in order, one waiting for the previous", async () => {
  const calls = [];
  const fetchStub = (url) => {
    calls.push(String(url));
    if (String(url).includes("rx-safety")) return jsonRes({ ok: true, safety: { findings: [] } });
    return jsonRes({ ok: true });
  };
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX, i18n: i18nStub(), fetch: fetchStub, confirm: () => true, auth: { currentUser: { getIdToken: () => Promise.resolve("tok") } }, safety: { check: () => ({ findings: [] }) } });
  const s = OE._state(); s.source = "wardsynq"; s.ticketId = "T1"; s.sessionId = "S1"; s.patient = { name: "A", mrn: "MR1" }; s.assessVals = {};
  const d = OE._rx2Draft("Draft", [{ drug: "Tab One", dose: "1" }, { drug: "Tab Two", dose: "2" }], "MR1");
  d.lines.forEach((l) => { l.checked = true; }); s.rx2Draft = d;
  await OE._rx2SaveTicked();
  const saves = calls.filter((u) => u.includes("/api/queue/timeline"));
  assert.equal(saves.length, 2);
  assert.equal(s.rx2Draft, null);
});

test("opening another patient mid-save writes nothing more", async () => {
  const calls = []; let s;
  const fetchStub = (url) => {
    calls.push(String(url)); if (String(url).includes("/api/queue/timeline")) s.patient = { name: "B", mrn: "MR2" };
    if (String(url).includes("rx-safety")) return jsonRes({ ok: true, safety: { findings: [] } });
    return jsonRes({ ok: true });
  };
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX, i18n: i18nStub(), fetch: fetchStub, confirm: () => true, auth: { currentUser: { getIdToken: () => Promise.resolve("tok") } }, safety: { check: () => ({ findings: [] }) } });
  s = OE._state(); s.source = "wardsynq"; s.ticketId = "T1"; s.sessionId = "S1"; s.patient = { name: "A", mrn: "MR1" }; s.assessVals = {};
  const d = OE._rx2Draft("Draft", [{ drug: "Tab One", dose: "1" }, { drug: "Tab Two", dose: "2" }], "MR1");
  d.lines.forEach((l) => { l.checked = true; }); s.rx2Draft = d;
  await OE._rx2SaveTicked();
  const saves = calls.filter((u) => u.includes("/api/queue/timeline"));
  assert.equal(saves.length, 1);
});

test("opening another patient during the safety check prescribes nothing", async () => {
  const calls = []; let s;
  const fetchStub = (url) => {
    calls.push(String(url)); if (String(url).includes("rx-safety")) s.patient = { name: "B", mrn: "MR2" };
    if (String(url).includes("rx-safety")) return jsonRes({ ok: true, safety: { findings: [] } });
    return jsonRes({ ok: true });
  };
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX, i18n: i18nStub(), fetch: fetchStub, confirm: () => true, auth: { currentUser: { getIdToken: () => Promise.resolve("tok") } }, safety: { check: () => ({ findings: [] }) } });
  s = OE._state(); s.source = "wardsynq"; s.ticketId = "T1"; s.sessionId = "S1"; s.patient = { name: "A", mrn: "MR1" }; s.assessVals = {};
  const d = OE._rx2Draft("Draft", [{ drug: "Tab One", dose: "1" }, { drug: "Tab Two", dose: "2" }], "MR1");
  d.lines.forEach((l) => { l.checked = true; }); s.rx2Draft = d;
  await OE._rx2SaveTicked();
  const saves = calls.filter((u) => u.includes("/api/queue/timeline"));
  assert.equal(saves.length, 0);
});

test("item3: a failed GHIS line stays ticked with its reason while the next line still saves", async () => {
  const calls = [];
  let n = 0;
  const fetchStub = (url) => { calls.push(String(url)); n++; if (String(url).includes("/prescribe")) return n === 1 ? jsonRes({ error: "emr_write_disabled" }, false, 501) : jsonRes({ ok: true }); return jsonRes({ ok: true, labs: [], radiology: [], medications: [] }); };
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, rx: CLINIC_RX, fetch: fetchStub, confirm: () => true, safety: { check: () => ({ findings: [] }) } });
  const s = OE._state(); s.source = "ghis"; s.patient = { name: "A", mrn: "MR1" }; s.assessVals = {};
  const d = OE._rx2Draft("Draft", [{ drug: "Tab One", dose: "1" }, { drug: "Tab Two", dose: "2" }], "MR1");
  d.lines.forEach((l) => { l.checked = true; }); s.rx2Draft = d;
  await OE._rx2SaveTicked();
  assert.equal(calls.filter((u) => u.includes("/prescribe")).length, 2);
  assert.ok(s.rx2Draft && s.rx2Draft.lines.length === 1 && s.rx2Draft.lines[0].text.includes("Tab One"));
  assert.equal(s.rx2Draft.lines[0].checked, true);
  assert.ok(String(s.rx2Draft.lines[0].saveError || "").length > 0);
  const html = OE._render({ tab: "meds", patient: s.patient, medications: [], rx2Draft: s.rx2Draft, assessVals: {} });
  assert.ok(html.includes(s.rx2Draft.lines[0].saveError));
});

test("item4: a crashed or missing check is a high finding, never no findings", () => {
  const lines = [{ drug: "Tab X", dose: "1", text: "Tab X 1", checked: false, edited: false }];
  const missing = load({ ls: { smd_opd_rx2: "1" } }).OE._rx2CheckLines(lines, { assessVals: {}, patient: {} });
  assert.ok(missing.some((f) => f.severity === "high" && f.message === "Interaction check could not run. Check by hand."));
  const boom = load({ ls: { smd_opd_rx2: "1" }, safety: { check: () => { throw new Error("boom"); } } }).OE._rx2CheckLines(lines, { assessVals: {}, patient: {} });
  assert.ok(boom.some((f) => f.severity === "high" && f.message === "Interaction check could not run. Check by hand."));
  const ok = load({ ls: { smd_opd_rx2: "1" }, safety: { check: () => ({ findings: [] }) } }).OE._rx2CheckLines(lines, { assessVals: {}, patient: {} });
  assert.ok(!ok.some((f) => /could not run/.test(f.message)));
});

test("item5: a draft needs both MRNs present and equal; no ID adds nothing and says so; opening another patient clears it", () => {
  const toasts = [];
  const { OE } = load({ ls: { smd_opd_rx2: "1", smd_opd_emr: "1" }, rx: CLINIC_RX, toast: (m) => toasts.push(String(m)) });
  const d = OE._rx2Draft("Draft", [{ drug: "Tab X", dose: "1" }], "MR1");
  assert.equal(OE._rx2DraftForPatient(d, ""), null);
  assert.equal(OE._rx2DraftForPatient(OE._rx2Draft("Draft", [{ drug: "Tab X" }], ""), "MR1"), null);
  assert.equal(OE._rx2DraftForPatient(OE._rx2Draft("Draft", [{ drug: "Tab X" }], ""), ""), null);
  const s = OE._state(); s.patient = { name: "No ID", mrn: "" }; s.rx2Draft = null; s.medications = [{ drugText: "Tab Old", ts: Date.now() - 864e5 }];
  OE._rx2LoadRepeat(); assert.equal(s.rx2Draft, null); assert.ok(toasts.includes("This patient has no ID yet"));
  toasts.length = 0; OE._rx2InsertFav(0); assert.equal(s.rx2Draft, null); assert.ok(toasts.includes("This patient has no ID yet"));
  const withFav = load({ ls: { smd_opd_rx2: "1", smd_opd_emr: "1" }, rx: CLINIC_RX, toast: (m) => toasts.push(String(m)) });
  withFav.OE._rx2SaveFav({ drug: "Tab Fav", dose: "1" });
  const s2 = withFav.OE._state(); s2.patient = { name: "No ID", mrn: "" };
  toasts.length = 0; withFav.OE._rx2InsertFav(0); assert.equal(s2.rx2Draft, null); assert.ok(toasts.includes("This patient has no ID yet"));
  toasts.length = 0; withFav.OE._rx2InsertTemplate(0); assert.equal(s2.rx2Draft, null); assert.ok(toasts.includes("This patient has no ID yet"));
  const s3 = OE._state(); s3.rx2Draft = d;
  OE.openProfile({ patientId: "MR2", name: "Other", source: "wardsynq" });
  assert.equal(OE._state().rx2Draft, null);
  assert.equal(OE._state().patient.mrn, "MR2");
});

test("item6: edited text survives a repaint and the safety check uses the edited text", () => {
  let seen = [];
  const safety = { check: (rows) => { seen = rows; return { findings: /Ibuprofen/.test(rows[0].drug || "") ? [{ severity: "high", drug: "Ibuprofen", message: "Edited drug flagged" }] : [] }; } };
  const { OE } = load({ ls: { smd_opd_rx2: "1" }, safety });
  const d = OE._rx2Draft("Draft", [{ drug: "Tab Paracetamol", dose: "650 mg", freq: "TDS", duration: "3 days" }], "MR1");
  d.lines[0].text = "Tab Ibuprofen 400 mg TDS 3 days"; d.lines[0].edited = true;
  const html = OE._render({ tab: "meds", patient: { name: "A", mrn: "MR1" }, medications: [], rx2Draft: d, assessVals: {} });
  assert.ok(html.includes("Tab Ibuprofen 400 mg TDS 3 days"));
  const findings = OE._rx2CheckLines(d.lines, { assessVals: {}, patient: {} });
  assert.equal(seen[0].drug, "Tab Ibuprofen 400 mg TDS 3 days");
  assert.ok(findings.some((f) => /Edited drug flagged/.test(f.message)));
});

test("HTML escaping of clinic and drug text in the sheet and draft", () => {
  const rx = Object.assign({}, CLINIC_RX, { getClinic: () => ({ name: "<script>alert(1)</script>", address: "", phone: "" }) });
  const html = load({ ls: { smd_opd_rx2: "1" }, rx }).OE._rxSheetHtml({ patient: ST.patient, author: "Dr <b>X</b>", medications: [], assessVals: { management_plan: "Rx: <img src=x> Drug 5 mg" } });
  assert.ok(!/<script>alert/.test(html));
  assert.match(html, /&lt;script&gt;/);
  assert.ok(!/<img src=x>/.test(html));
});
