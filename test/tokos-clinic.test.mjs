// Tokós Clinic home (tokos-clinic.js, tokos/clinic.json): dating arithmetic, search, and the bedside data itself.
// Every clinical line must name the guideline it was checked against; every calculator, drill and explorer it links to
// must exist in the app. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const C = req("../tokos-clinic.js");
const RAW = readFileSync("tokos/clinic.json", "utf8");
const data = JSON.parse(RAW);
const list = JSON.parse(readFileSync("tokos/models.json", "utf8")).models;

const MEC = req("../tokos-models/tool-mec.js");
function known() {
  const k = { tools: [], drills: [], explorers: [], mec: MEC.inputs[0].options.map((o) => o.value) };
  for (const id of list) {
    if (id === "drill-core") continue;
    let m;
    try { m = req("../tokos-models/" + id + ".js"); } catch (e) { continue; }
    const kind = id.split("-")[0];
    if (kind === "tool") k.tools.push(m.id);
    else if (kind === "drill") k.drills.push(m.id || id.slice(6));
    else if (kind === "explorer") k.explorers.push(m.id);
  }
  // Links into the rest of StewardMD: calculator ids, protocol ids, O&G pathway presentations, O&G kit tools and drug names.
  const calcSrc = readFileSync("calculators.js", "utf8") + readFileSync("calculators-ext.js", "utf8");
  k.calc = [...calcSrc.matchAll(/\bid:\s*["']([a-z0-9_]+)["']/g)].map((m) => m[1]);
  k.proto = JSON.parse(readFileSync("kb/clinical-protocols/index.json", "utf8")).protocols.map((p) => p.id);
  globalThis.window = globalThis.window || {};
  req("../ws-obstetrics_gynaecology.js");
  k.path = globalThis.window.SMD_WS_ENGINES.obstetrics_gynaecology.syndromes.map((x) => x.id);
  k.kitTools = JSON.parse(readFileSync("kb/specialty-kits/kits.json", "utf8")).kits.find((x) => x.id === "obgyn").tools;
  k.drugs = Object.keys(JSON.parse(gunzipSync(readFileSync("data/offline-clinical.json.gz"))).struct);
  return k;
}

test("dating: GA and EDD (LMP + 280 days), month and leap-year edges, and bad input", () => {
  assert.deepEqual(C.dating("2026-03-12", "2026-12-17"), { weeks: 40, days: 0, edd: "2026-12-17", toGo: 0 });
  assert.deepEqual(C.dating("2026-12-17", "2026-12-17"), { weeks: 0, days: 0, edd: "2027-09-23", toGo: 280 });
  const r = C.dating("2026-10-01", "2026-12-17");
  assert.equal(r.weeks, 11); assert.equal(r.days, 0); assert.equal(r.edd, "2027-07-08");
  assert.equal(C.dating("2027-05-25", "2027-06-01").edd, "2028-02-29", "EDD can fall on 29 February 2028");
  assert.equal(C.dating("2027-05-26", "2027-06-01").edd, "2028-03-01");
  assert.equal(C.dating("2026-12-18", "2026-12-17").err, "future");
  assert.equal(C.dating("2025-12-01", "2026-12-17").err, "far");
  assert.equal(C.dating("2026-02-30", "2026-12-17").err, "bad");
  assert.equal(C.dating("", "2026-12-17").err, "bad");
});

test("fmtDate: day, month in letters, year", () => {
  assert.equal(C.fmtDate("2027-07-05"), "5 Jul 2027");
  assert.equal(C.fmtDate("2028-02-29"), "29 Feb 2028");
  assert.equal(C.fmtDate("bad"), "");
});

test("matches: every word must appear, case-blind; an empty query matches all", () => {
  assert.equal(C.matches("pph oxy", "Postpartum haemorrhage PPH oxytocin"), true);
  assert.equal(C.matches("PPH  ", "pph"), true);
  assert.equal(C.matches("pph asthma", "pph oxytocin"), false);
  assert.equal(C.matches("", "anything"), true);
});

test("clinic data is valid: every value has a reference, and every link points at something the app has", () => {
  const k = known();
  assert.ok(k.tools.length >= 10 && k.drills.length >= 10 && k.explorers.length >= 4, "the model list loaded");
  assert.deepEqual(C.validate(data, k), []);
});

test("the validator catches a value with no reference, an unknown reference, a bad link and a missing calculator", () => {
  const bad = JSON.parse(RAW);
  bad.emergencies[0].drugs[0].refs = [];
  bad.quick[0].refs = ["nope"];
  bad.refs[Object.keys(bad.refs)[0]].url = "http://example.org/x";
  bad.calcGroups[0].tools.push("no-such-tool");
  const p = C.validate(bad, known()).join("\n");
  assert.match(p, /drug .*: no reference/);
  assert.match(p, /unknown ref nope/);
  assert.match(p, /url must be https/);
  assert.match(p, /unknown tool no-such-tool/);
});

test("only plain steps that need no citation go without a reference", () => {
  const bare = [];
  for (const e of data.emergencies) {
    if (!e.recogniseRefs.length) bare.push(e.id + " recognise: " + e.recognise);
    for (const s of e.steps) if (!s.refs.length) bare.push(e.id + ": " + s.t);
  }
  // Each of these is a definition or a first action that carries no number to check. Add one here only on purpose.
  assert.deepEqual(bare, [
    "eclampsia: Call for help. Left lateral, protect the airway, oxygen.",
    "shoulder recognise: The head is born but the shoulders do not follow with gentle traction.",
    "cord recognise: Cord seen or felt at or below the presenting part after the membranes have ruptured.",
    "arrest: Call for help and start CPR by adult life support."
  ]);
  for (const e of data.emergencies) for (const d of e.drugs) assert.ok(d.refs.length, e.id + " " + d.name + " has a reference");
});

test("house style: no em dash, no 'source' wording, https references with a checked date", () => {
  assert.ok(!/\u2014/.test(RAW), "no em dash");
  assert.ok(!/\bsources?\b/i.test(RAW), "the word source does not appear");
  assert.match(data.checked, /^\d{4}-\d{2}-\d{2}$/);
  for (const [key, r] of Object.entries(data.refs)) assert.match(r.url, /^https:\/\//, key);
  const js = readFileSync("tokos-clinic.js", "utf8");
  assert.ok(!/\u2014/.test(js), "no em dash in the screen text");
  assert.ok(!/["']Sources?\b/.test(js), "the screen says Reference, not Source");
});

test("the values a ward depends on read as the guidelines give them", () => {
  const text = JSON.stringify(data);
  const pph = data.emergencies.find((e) => e.id === "pph");
  const drug = (e, n) => e.drugs.find((d) => d.name === n).dose;
  assert.match(drug(pph, "Tranexamic acid"), /^1 g IV .*within 3 hours/);
  assert.match(drug(pph, "Oxytocin"), /No more than 100 IU in 24 hours/);
  assert.match(drug(pph, "Carboprost"), /250 micrograms IM.*up to 8 doses \(2 mg\)/);
  assert.match(pph.drugs.find((d) => d.name === "Carboprost").caution, /asthma/);
  assert.match(pph.drugs.find((d) => d.name === "Methylergometrine").caution, /hypertension/);
  const ecl = data.emergencies.find((e) => e.id === "eclampsia");
  assert.ok(ecl.steps.some((s) => /respiratory rate above 16.*urine above 100 mL in the last 4 hours/.test(s.t)));
  assert.ok(ecl.steps.some((s) => /10 mL of 10% calcium gluconate/.test(s.t)));
  assert.match(drug(ecl, "Nifedipine"), /never sublingual.*Maximum 120 mg/);
  assert.match(text, /At least 8/);
  assert.match(text, /2-hour value 140 mg\/dL or more/);
});

test("visitAt: the visit whose window holds the gestation, otherwise the next one", () => {
  const v = data.antenatal.visits;
  assert.deepEqual(C.visitAt(0, v), { i: 0, now: true });
  assert.equal(v[C.visitAt(12 * 7 + 6, v).i].id, "v12");
  assert.equal(v[C.visitAt(13 * 7 + 6, v).i].id, "v12", "a woman not yet booked at 13+6 weeks still needs the first contact");
  assert.equal(v[C.visitAt(14 * 7, v).i].id, "v20");
  assert.equal(v[C.visitAt(28 * 7, v).i].id, "v30");
  assert.equal(v[C.visitAt(36 * 7, v).i].id, "v36");
  assert.equal(v[C.visitAt(41 * 7, v).i].id, "v41");
  assert.equal(C.visitAt(44 * 7 + 1, v), null, "past the last window");
  assert.equal(C.visitAt(-1, v), null);
  assert.deepEqual(C.visitAt(5, [{ from: 10, to: 20 }]), { i: 0, now: false }, "before the first window: the next visit, not due yet");
  assert.equal(C.visitAt(5, []), null);
});

test("antenatal schedule: windows run on without gaps, each visit names its guideline, and the key values read as the guidelines give them", () => {
  const v = data.antenatal.visits;
  assert.equal(v[0].from, 0);
  for (let i = 1; i < v.length; i++) assert.equal(v[i].from, v[i - 1].to + 1, v[i].id);
  const text = JSON.stringify(data.antenatal);
  assert.match(text, /anti-D 300 µg at 28 weeks/);
  assert.match(text, /Anomaly scan at 18\+0 to 20\+6 weeks/);
  assert.match(text, /140 mg\/dL or more is GDM/);
  assert.match(text, /aspirin from 11\+0 to 14\+6 weeks/);
  assert.match(text, /no more often than every 2 weeks/);
  assert.match(text, /Daily formal counting is not recommended/);
});

test("the validator catches a gap in the visit windows, a visit item with no reference and a dead link", () => {
  const bad = JSON.parse(RAW);
  bad.antenatal.visits[2].from += 1;
  bad.antenatal.visits[1].items[0].refs = [];
  bad.antenatal.visits[0].links.push({ kind: "drill", id: "no-such-drill" });
  bad.navigator[0].links.push({ kind: "ref", id: "nope" });
  bad.navigator[1].links.push({ kind: "mec", id: "no-such-row" });
  bad.quick.find((q) => q.id === "preterm").drill = "gone";
  const p = C.validate(bad, known()).join("\n");
  assert.match(p, /visit v26: its window must start the day after/);
  assert.match(p, /visit v20 item 1: no reference/);
  assert.match(p, /unknown drill no-such-drill/);
  assert.match(p, /unknown ref nope/);
  assert.match(p, /unknown mec no-such-row/);
  assert.match(p, /reference preterm: unknown drill gone/);
});

test("preterm, supplements, Td and cardiac arrest read as the guidelines give them", () => {
  const q = (id) => Object.fromEntries(data.quick.find((x) => x.id === id).rows);
  const pt = q("preterm");
  assert.match(pt["Dexamethasone (WHO)"], /^6 mg IM every 12 hours, 4 doses/);
  assert.match(pt["Betamethasone (WHO)"], /^12 mg IM every 24 hours, 2 doses/);
  assert.match(pt["Steroids, when (WHO)"], /^24 to 34 weeks/);
  assert.match(pt["Magnesium dose (NICE)"], /^4 g IV over 15 minutes, then 1 g an hour until birth or for 24 hours/);
  assert.match(pt["Magnesium for neuroprotection (NICE)"], /Offer at 24\+0 to 29\+6 weeks; consider at 30\+0 to 33\+6 weeks/);
  const su = q("supplements");
  assert.match(su["Iron"], /100 mg elemental iron a day for at least 180 days/);
  assert.equal(su["Folic acid"], "400 µg a day");
  assert.match(su["Calcium"], /^1\.5 g elemental calcium/);
  const td = q("td");
  assert.equal(td["Td-2"], "4 weeks after Td-1");
  assert.equal(td["Dose"], "0.5 mL IM, upper arm");
  const arrest = data.emergencies.find((e) => e.id === "arrest");
  assert.ok(arrest.steps.some((s) => /manual left uterine displacement/i.test(s.t)));
  assert.ok(arrest.steps.some((s) => /4 Ps: pre-eclampsia and eclampsia, puerperal sepsis, placental and uterine complications, peripartum cardiomyopathy/.test(s.t)));
  assert.equal(arrest.drill, "collapse");
});

test("contraception by condition: all six methods from the same chart the calculator uses", () => {
  const r = MEC.matrix("htn_severe");
  assert.equal(r.ok, true);
  assert.deepEqual(r.cells.map((c) => c.method + ":" + c.i), ["cu:1", "lng:2", "imp:2", "dmpa:3", "pop:2", "chc:4"]);
  assert.deepEqual(r.cells.map((c) => c.band), ["normal", "caution", "caution", "caution", "caution", "danger"]);
  const pp = MEC.matrix("pp_bf_lt21");
  assert.equal(pp.cells[0].i, null, "IUDs are not classified on this hormonal row");
  assert.equal(pp.cells[5].i, "4");
  for (const ex of MEC.examples) {
    const cell = MEC.matrix(ex.values.condition).cells.find((c) => c.method === ex.values.method);
    assert.equal(cell.band, ex.expect.band, ex.values.condition + " " + ex.values.method);
  }
  assert.equal(MEC.matrix("nope").ok, false);
});

test("links into the rest of StewardMD: every calculator, protocol, pathway, kit tool and drug exists", () => {
  const k = known();
  assert.ok(k.calc.length > 100 && k.proto.length > 50 && k.path.length >= 10 && k.drugs.length > 1000, "the id lists loaded");
  for (const id of ["shock_index", "epds", "ctg", "partograph", "robson", "bpp", "afi", "ga_crl", "orads"]) assert.ok(k.calc.includes(id), id);
  const kinds = new Set();
  for (const n of data.navigator) for (const l of n.links) kinds.add(l.kind);
  for (const kind of ["calc", "proto", "path", "kit", "neo", "drug"]) assert.ok(kinds.has(kind), "the problem list links a " + kind);
  assert.ok(data.drugChips.length >= 20 && data.apps.length >= 5 && data.appCalcs.length >= 3);
  const bad = JSON.parse(RAW);
  bad.navigator[0].links.push({ kind: "calc", id: "no_such_calc", title: "X" }, { kind: "proto", id: "no-such-protocol", title: "Y" },
    { kind: "path", id: "no_such_syndrome", title: "Z" }, { kind: "drug", id: "Nodrugamab", title: "D" }, { kind: "proto", id: "contraception" },
    { kind: "kit", id: "obgyn", tool: "no-tool", title: "K" });
  bad.drugChips.push("Unobtainium");
  bad.appCalcs[0].ids.push(["nope_calc", "Nope"]);
  const p = C.validate(bad, k).join("\n");
  for (const re of [/unknown calc no_such_calc/, /unknown proto no-such-protocol/, /unknown path no_such_syndrome/, /unknown drug Nodrugamab/,
    /a proto link needs a title/, /unknown kit tool no-tool/, /drug chips: unknown drug Unobtainium/, /unknown calc nope_calc/]) assert.match(p, re);
});

test("the newer reference cards read as the guidelines give them", () => {
  const q = (id) => Object.fromEntries(data.quick.find((x) => x.id === id).rows);
  const pid = q("pid");
  assert.match(pid["Outpatient"], /^Ceftriaxone 500 mg IM once, plus doxycycline 100 mg orally twice daily for 14 days, plus metronidazole 500 mg orally twice daily for 14 days$/);
  assert.match(pid["Inpatient"], /^Ceftriaxone 1 g IV every 24 hours/);
  const v = q("vaginitis");
  assert.match(v["Candida in pregnancy"], /Vaginal azole for 7 days only. Do not use oral fluconazole/);
  assert.match(v["Trichomonas (women)"], /^Metronidazole 500 mg orally twice daily for 7 days$/);
  const sti = q("sti");
  assert.match(sti["Chlamydia in pregnancy"], /^Azithromycin 1 g orally once/);
  assert.match(sti["Early syphilis (primary, secondary, early latent), pregnancy too"], /^Benzathine penicillin G 2.4 million units IM once$/);
  const gbs = q("gbs");
  assert.match(gbs["Screen"], /36\+0 to 37\+6 weeks/);
  assert.match(gbs["Penicillin G (first choice)"], /^5 million units IV, then 2.5 to 3.0 million units IV every 4 hours/);
  assert.match(gbs["High-risk allergy, resistant or unknown"], /20 mg\/kg IV every 8 hours, at most 2 g a dose/);
  const vte = q("vte");
  assert.equal(vte["Antenatal score 3"], "Consider prophylaxis from 28 weeks");
  assert.match(vte["Enoxaparin by booking weight"], /^Under 100 kg: 40 mg daily; 100 to 129 kg: 60 mg; 130 to 169 kg: 80 mg; 170 kg or more: 0\.6 mg\/kg a day/);
  const fc = q("figo-cervix");
  assert.match(fc["IB2"], /Over 2 cm and up to 4 cm/);
  assert.match(fc["IIIC1, IIIC2"], /Pelvic lymph nodes only; para-aortic lymph nodes/);
  assert.match(q("thyroid")["No local range"], /4\.0 mU\/L/);
  assert.match(q("postnatal")["Postnatal contacts"], /48 to 72 hours, between days 7 and 14, and in week 6/);
  assert.match(q("asb")["How long"], /^4 to 7 days/);
});

test("decision trees: every answer leads somewhere, every node is reachable, every outcome says what to do", () => {
  assert.ok(data.trees.length >= 6, "six or more trees");
  for (const t of data.trees) {
    const seen = new Set(), stack = [t.start];
    while (stack.length) { const k = stack.pop(); if (seen.has(k)) continue; seen.add(k); for (const o of t.nodes[k].opts || []) stack.push(o[1]); }
    assert.deepEqual([...seen].sort(), Object.keys(t.nodes).sort(), t.id + ": every node can be reached");
    const outs = Object.keys(t.nodes).filter((k) => k[0] === "@");
    assert.ok(outs.length >= 2, t.id + " has at least two outcomes");
    for (const k of outs) assert.ok(t.nodes[k].out && (t.nodes[k].generic || (t.nodes[k].refs || []).length), t.id + " " + k + " says what to do, with its reference");
  }
  const bad = JSON.parse(RAW);
  bad.trees[0].nodes[bad.trees[0].start].opts[0][1] = "nowhere";
  bad.trees[1].nodes["@orphan"] = { out: "x", refs: [] };
  bad.library.push({ kind: "proto", id: "no-such-protocol", title: "x" });
  bad.navigator[0].xlinks = [{ kind: "tree", id: "no-such-tree" }];
  const p = C.validate(bad, known()).join("\n");
  assert.match(p, /each answer is \[label, an existing node\]/);
  assert.match(p, /@orphan: cannot be reached from the start/);
  assert.match(p, /unknown proto no-such-protocol/);
  assert.match(p, /unknown tree no-such-tree/);
});

test("the fourth-round emergency and reference cards read as the guidelines give them", () => {
  const e = (id) => data.emergencies.find((x) => x.id === id);
  const q = (id) => Object.fromEntries(data.quick.find((x) => x.id === id).rows);
  for (const id of ["rupture", "afe", "sepsis", "abruption", "praevia", "fetal", "neonate"]) assert.ok(e(id) && e(id).x, id + " is a fourth-round emergency");
  assert.deepEqual(e("neonate").drugs.map((x) => x.dose.split(",")[0].split(":")[0]), ["0.01 to 0.03 mg/kg", "0.05 to 0.1 mg/kg"]);
  assert.match(e("fetal").drugs[0].dose, /^0\.25 mg subcutaneously/);
  assert.match(e("sepsis").steps.map((x) => x.t).join(" "), /within 1 hour/);
  const s = q("semen");
  assert.deepEqual([s["Volume"], s["Concentration"], s["Total number"], s["Progressive motility"], s["Vitality"], s["Normal forms"]],
    ["1.4 mL", "16 million per mL", "39 million per ejaculate", "30%", "54%", "4%"]);
  assert.match(q("mastitis")["Bacterial mastitis, first line"], /500 mg four times a day.*for 10 to 14 days/);
  assert.match(q("twins")["MCDA scans"], /every 2 weeks from 16 to 34 weeks/);
  assert.match(q("twins")["Birth, uncomplicated"], /^DCDA at 37 weeks; MCDA at 36 weeks/);
  assert.match(q("abortion")["Under 12 weeks"], /^Mifepristone 200 mg orally, then 1 to 2 days later misoprostol 800 micrograms/);
  assert.match(q("mtp")["Up to 20 weeks"], /one registered medical practitioner/);
  assert.match(q("mtp")["20 to 24 weeks"], /two registered medical practitioners/);
  assert.match(q("early")["hCG at 48 hours (pregnancy of unknown location)"], /Rise over 63%.*Fall over 50%/);
  assert.match(q("early")["Methotrexate for ectopic"], /under 35 mm.*hCG under 1500 IU\/L/);
  assert.match(q("pmb")["Endometrium 4 mm or less"], /over 99%/);
  assert.match(q("cancer-referral")["Persistent bloating, early fullness, pelvic pain or urinary urgency"], /CA125 35 IU\/mL or more/);
  assert.match(q("praevia-plan")["Suspected accreta"], /35\+0 to 36\+6 weeks/);
  assert.match(q("praevia-plan")["Corticosteroids"], /34\+0 and 36\+0 weeks/);
  assert.match(q("pcos")["Polycystic ovary on ultrasound"], /^20 or more follicles per ovary/);
  assert.match(q("figo-vulva")["IA"], /2 cm or less, stromal invasion 1 mm or less/);
});

test("every Learn link names a lesson that exists in Learn", () => {
  const ix = JSON.parse(readFileSync(new URL("../tokos/learn/index.json", import.meta.url), "utf8")).lessons;
  let n = 0;
  for (const arr of ["emergencies", "quick", "trees"]) for (const x of data[arr]) for (const l of x.learn || []) { n++; assert.ok(ix[l], arr + " " + x.id + " links an unknown lesson " + l); }
  assert.ok(n >= 60, "cards link their lessons: " + n);
  const bad = JSON.parse(RAW); bad.quick[0].learn = ["no-such-lesson"];
  assert.match(C.validate(bad, { ...known(), lessons: Object.keys(ix) }).join("\n"), /unknown lesson no-such-lesson/);
});

test("the aspirin checker asks the NICE NG133 factors and the rule its card gives", () => {
  const q = data.quick.find((x) => x.id === "aspirin"), c = q.check, rows = Object.fromEntries(q.rows);
  assert.deepEqual(c.groups.map((g) => g.need), [1, 2]);
  assert.equal(c.groups[0].items.length, 5); assert.equal(c.groups[1].items.length, 6);
  assert.match(rows["Give if"], /1 high-risk factor, or more than 1 moderate-risk factor/);
  assert.match(c.yes, /75 to 150 mg once a day from 12 weeks/);
  assert.deepEqual(c.refs, ["nice-ng133"]);
  const bad = JSON.parse(RAW); bad.quick.find((x) => x.id === "aspirin").check.groups[1].need = 1.5;
  assert.match(C.validate(bad, known()).join("\n"), /a whole need/);
});

test("fifth round: the twelve answers read as their primary guidelines give them", () => {
  const card = (id) => data.quick.find((x) => x.id === id);
  const q = (id) => Object.fromEntries(card(id).rows);
  const vte = q("vte");
  assert.equal(vte["BMI 50 or more"], "4, and offer LMWH through pregnancy and for 6 weeks after birth");
  assert.equal(vte["Surgery in pregnancy or the puerperium (not immediate perineal repair)"], "4");
  assert.equal(vte["Systemic infection needing IV antibiotics or admission"], "4");
  assert.equal(vte["Postnatal score 2 or more"], "Consider prophylaxis for at least 10 days");
  assert.deepEqual(card("vte").refs, ["rcog-37a-ps"]);
  const sev = q("sevhtn");
  assert.match(sev["Labetalol IV"], /^20 mg over 2 minutes; BP at 10 minutes\. Still severe: 40 mg, then 80 mg/);
  assert.match(sev["Hydralazine IV"], /^5 to 10 mg over 2 minutes; BP at 20 minutes\. Still severe: 10 mg/);
  assert.match(sev["Nifedipine immediate-release"], /never sublingual.*20 mg, then 20 mg again/);
  assert.match(sev["Treat when"], /160 systolic or 110 diastolic.*15 minutes.*30 to 60 minutes/);
  const note = Object.fromEntries(card("sevhtn").note.rows);
  assert.match(note["Labetalol"], /double every 20 to 30 minutes up to 80 mg.*300 mg/);
  assert.match(note["Nifedipine"], /30 to 45 minutes.*120 mg/);
  const ecl = data.emergencies.find((e) => e.id === "eclampsia");
  assert.match(ecl.drugs.find((x) => x.name === "Labetalol").dose, /^20 mg slow IV, then double every 20 to 30 minutes up to 80 mg a dose\. Maximum 300 mg/);
  assert.ok(!JSON.stringify(ecl).includes("fogsi-hdp-2019"), "eclampsia now cites FOGSI 2026");
  const oxy = q("oxytocin");
  assert.match(oxy["Increase"], /no more often than every 30 minutes/);
  assert.match(oxy["Maximum"], /^20 mU a minute/);
  assert.match(oxy["Standard dilution"], /1 mU a minute is 6 mL an hour/);
  assert.match(q("ivf-dating")["Day-5 embryo"], /261 days/);
  assert.match(q("ivf-dating")["Day-3 embryo"], /263 days/);
  const sf = q("sflt");
  assert.match(sf["20 to 33+6 weeks"], /33 or less.*85 or more/);
  assert.match(sf["34 weeks to birth"], /33 or less.*110 or more/);
  assert.match(sf["24 to 36+6 weeks, prediction"], /38 or less rules out pre-eclampsia for 1 week/);
  assert.match(q("labs")["Platelets, reference (x10^9/L)"], /174 to 391; 2: 155 to 409; 3: 146 to 429/);
  assert.match(q("bpp-act")["6"], /37 weeks or more.*repeat within 24 hours/);
  assert.match(q("ctg-nice")["Decelerations"], /any late deceleration/);
  assert.deepEqual(card("ctg-nice").refs, ["nice-ng229-2025"]);
  assert.deepEqual(card("ctg-acog").refs, ["acog-cpg10"]);
  assert.match(q("mht")["India (IMS)"], /most effective treatment/);
  assert.equal(card("mht").refs[0], "ims-2020");
  assert.ok(data.refs["who-mec-2025"] && card("ppcontra").refs.includes("who-mec-2025"));
  for (const id of ["sevhtn", "labs", "fullpiers", "sflt", "doppler", "bpp-act", "ivf-dating", "oxytocin", "ctg-nice", "ctg-acog"]) assert.equal(card(id).y, true, id + " is a fifth-round card");
  assert.equal(data.review.status, "ai_drafted", "content stays unreviewed until a named obstetrician signs off");
});

test("fifth round calculators: fullPIERS, sFlt-1/PlGF, IVF due date and oxytocin rate", () => {
  // fullPIERS, von Dadelszen 2011, worked by hand from the published equation.
  const lo = C.fullpiers({ ga: 35, cp: false, spo2: 97, plt: 200, cr: 60, ast: 30 });
  assert.ok(Math.abs(lo - 0.00973) < 0.0002, String(lo));
  const hi = C.fullpiers({ ga: 30, cp: true, spo2: 90, plt: 80, cr: 120, ast: 200 });
  assert.ok(Math.abs(hi - 0.6453) < 0.001, String(hi));
  assert.equal(C.fullpiers({ ga: 35, spo2: "", plt: 200, cr: 60, ast: 30 }), null);
  // sFlt-1/PlGF: Elecsys only, NICE cut-offs.
  assert.deepEqual(C.sflt({ assay: "other", weeks: 30, days: 0, ratio: 90 }), { err: "assay" });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 19, days: 6, ratio: 90 }), { err: "early" });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 22, days: 0, ratio: 33 }), { dx: "low", hi: 85, pr: null });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 30, days: 0, ratio: 85 }), { dx: "high", hi: 85, pr: "in" });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 33, days: 6, ratio: 38 }), { dx: "mid", hi: 85, pr: "out" });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 34, days: 0, ratio: 100 }), { dx: "mid", hi: 110, pr: "in" });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 37, days: 0, ratio: 110 }), { dx: "high", hi: 110, pr: null });
  assert.deepEqual(C.sflt({ assay: "elecsys", weeks: 30, days: 0, ratio: "" }), { err: "input" });
  // IVF: ACOG CO 700.
  assert.deepEqual(C.ivfDue("2026-05-01", 5, "2026-12-18"), { edd: "2027-01-17", weeks: 35, days: 5 });
  assert.deepEqual(C.ivfDue("2026-05-01", 3, "2026-05-01"), { edd: "2027-01-19", weeks: 2, days: 3 });
  assert.deepEqual(C.ivfDue("2026-05-02", 5, "2026-05-01"), { err: "future" });
  assert.deepEqual(C.ivfDue("2026-05-01", 4, "2026-05-01"), { err: "input" });
  // Oxytocin: 5 IU in 500 mL is 10 mU per mL, so 1 mU a minute is 6 mL an hour.
  assert.deepEqual(C.oxyRate(1, 5, 500), { mlh: 6, per: 10, high: false });
  assert.deepEqual(C.oxyRate(20, 5, 500), { mlh: 120, per: 10, high: false });
  assert.equal(C.oxyRate(21, 5, 500).high, true);
  assert.equal(C.oxyRate(0, 5, 500), null);
});
