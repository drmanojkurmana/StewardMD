/* test/drug-dose.test.mjs — the dose router answers from the drug database, never from a model.
 * Owner, 2026-09-18: "tell me dose of ondansetron … we already have the drug database it can
 * redirect … dose of parecetmal it should understand correct spelling". */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const D = require("../kb/ai/drug-dose.js");
const Fuzzy = require("../kb/ai/drug-fuzzy.js");

// A stand-in for the live MEDAPI: composition search, brand search, structured records.
const COMPS = ["Ondansetron", "Ondansetron (4mg)", "Paracetamol", "Paracetamol + Caffeine", "Amoxicillin", "Vancomycin"];
const STRUCT = {
  ondansetron: { found: true, data: { adult_dose: "8 mg IV/PO 30 minutes before chemotherapy, then 8 mg 8-hourly.", ped_dose: "0.15 mg/kg per dose, max 8 mg.", renal_adjust: "No adjustment; max 8 mg/day in severe hepatic impairment." } },
  paracetamol: { found: true, data: { gold: JSON.stringify({
    dosage: [{ c: "Fever / pain (adult)", r: "PO", d: "500 mg to 1 g", t: "every 4-6 h, max 4 g/day", n: "" },
             { c: "Children", r: "PO", d: "15 mg/kg per dose", t: "every 6 h", n: "Max 60 mg/kg/day" }],
    renal: "CrCl < 30 mL/min: extend the interval to 8 hours.", hepatic: "Avoid in severe hepatic impairment." }) } },
  pantoprazole: { found: true, data: { adult_dose: "40 mg PO once daily before breakfast." } }
};
const MEDAPI = {
  // Full-text PREFIX search, like the live /search: a misspelled whole word matches nothing.
  searchCompositions: async (q) => ({ results: COMPS.filter((c) => c.toLowerCase().replace(/[^a-z]/g, "").startsWith(String(q).toLowerCase().replace(/[^a-z]/g, ""))).map((c) => ({ composition: c })) }),
  searchBrands: async (q) => (/pantocid/i.test(q) ? { results: [{ brand: "Pantocid", composition: "Pantoprazole (40mg)" }] } : { results: [] }),
  structured: async (name) => STRUCT[name.toLowerCase().replace(/[^a-z]/g, "")] || { found: false }
};
const deps = { MEDAPI, DrugFuzzy: Fuzzy };

test("intent: the shapes clinicians type, and the section they asked for", () => {
  assert.deepEqual(D.intent("tell me dose of ondansetron"), { name: "ondansetron", section: "adult" });
  assert.deepEqual(D.intent("What is the paediatric dose of paracetamol?"), { name: "paracetamol", section: "ped" });
  assert.deepEqual(D.intent("vancomycin dosing in renal failure"), { name: "vancomycin", section: "renal" });
  assert.equal(D.intent("dose of paracetamol in pregnancy").section, "pregnancy");
  assert.deepEqual(D.intent("how much paracetamol can I give"), { name: "paracetamol", section: "adult" });
});

test("OWNER TRANSCRIPT 2026-09-19: the home.js follow-up rewrite, abbreviations, and leading request words", () => {
  // "Ondansetron dose" mid-conversation arrives rewritten; the frame's "renal-adjustment principles"
  // must not turn an adult-dose ask into the renal section.
  assert.deepEqual(D.intent("Adult dosing of Ondansetron for dose of Pcm — dose, route, titration and renal-adjustment principles. Verify locally."), { name: "Ondansetron", section: "adult" });
  assert.deepEqual(D.intent("Paediatric dosing of paracetamol for fever — dose, route, titration and renal-adjustment principles. Verify locally."), { name: "paracetamol", section: "ped" });
  assert.deepEqual(D.intent("Renal-adjusted dosing of vancomycin for sepsis — dose, route, titration and renal-adjustment principles. Verify locally."), { name: "vancomycin", section: "renal" });
  assert.deepEqual(D.intent("Dose of Pcm?"), { name: "paracetamol", section: "adult" });
  assert.deepEqual(D.intent("Tell me Ondansetron dose"), { name: "Ondansetron", section: "adult" });
  assert.deepEqual(D.intent("give me the dose of mtx"), { name: "methotrexate", section: "adult" });
});

test("NOT a database lookup: a clinical question that merely contains the word dose falls through", async () => {
  assert.equal(D.intent("treatment of hypertension"), null);
  assert.equal(D.intent("tell me doses"), null, "a bare follow-up carries no drug; continuity handles it");
  // "steroids" parses as a name but is a CLASS, not a molecule: no database row, so answer() is null
  // and the grounded model answers the real question.
  assert.equal(await D.answer("what is the dose of steroids in septic shock with vasopressors", deps), null);
});

test("answers from the database: plain structured record, with the renal line a dose question needs", async () => {
  const r = await D.answer("tell me dose of ondansetron", deps);
  assert.equal(r.drug, "Ondansetron");
  assert.match(r.text, /\*\*Ondansetron\*\* - Adult dose/);
  assert.match(r.text, /8 mg IV\/PO 30 minutes before chemotherapy/);
  assert.match(r.text, /\*\*Renal:\*\* No adjustment/);
  assert.match(r.text, /Verify against your local formulary/);
});

test("spelling: 'parecetmal' resolves to Paracetamol and the correction is STATED, never silent", async () => {
  const r = await D.answer("dose of parecetmal", deps);
  assert.equal(r.drug, "Paracetamol");
  assert.match(r.text, /You typed "parecetmal" - showing Paracetamol/);
  assert.match(r.text, /500 mg to 1 g/);
});

test("gold monograph: the paediatric ask returns the paediatric row, not the adult one", async () => {
  const r = await D.answer("paediatric dose of paracetamol", deps);
  assert.match(r.text, /15 mg\/kg per dose/);
  assert.doesNotMatch(r.text, /500 mg to 1 g/);
  assert.equal(r.section, "ped");
});

test("renal ask returns the adjustment text", async () => {
  const r = await D.answer("dose of paracetamol in renal failure", deps);
  assert.match(r.text, /CrCl < 30 mL\/min/);
});

test("a brand name lands on its molecule and says so", async () => {
  const r = await D.answer("dose of pantocid", deps);
  assert.equal(r.drug, "Pantoprazole");
  assert.match(r.text, /Pantocid is Pantoprazole/);
  assert.match(r.text, /40 mg PO once daily/);
});

test("FAILS OPEN: unknown molecule, or a record with no dose text, returns null so MaiK answers normally", async () => {
  assert.equal(await D.answer("dose of zzzqqxdrug", deps), null);
  assert.equal(await D.answer("dose of vancomycin", deps), null, "found:false record -> model answers");
  assert.equal(await D.answer("treatment of pneumonia", deps), null);
  assert.equal(await D.answer("dose of ondansetron", { MEDAPI: null }), null, "no database -> model answers");
});

test("TIRZEPATIDE & STRENGTH VARIANTS: intent resolves and on-device formulary matches parenthetical strengths", () => {
  const it = D.intent("dose of tirzepatide");
  assert.equal(it.name, "tirzepatide");
  assert.equal(it.section, "adult");
  assert.equal(D.base("Tirzepatide (5mg)"), "Tirzepatide");
  assert.equal(D.base("Tirzepatide (15mg/0.6ml)"), "Tirzepatide");

  const fs = require("node:fs");
  const vm = require("node:vm");
  const ctx = { window: {}, document: { addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add: ()=>{}, remove: ()=>{} }, querySelector: ()=>null, appendChild: ()=>{} }), body: { classList: { add: ()=>{}, remove: ()=>{} }, appendChild: ()=>{} }, head: { appendChild: ()=>{} } } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../drugs.js", import.meta.url), "utf8"), ctx);
  const M = ctx.window.MEDDRUGS;
  const d = M.findByName("Tirzepatide (5mg)");
  assert.ok(d, "Tirzepatide (5mg) resolves to the base Tirzepatide record");
  assert.equal(d.generic, "Tirzepatide");
  assert.equal(d.cls, "Dual GIP/GLP-1 receptor agonist");
  assert.match(d.dose, /2\.5 mg SC once weekly/);
});

test("VACCINE RESOLUTION: Rabies Vaccine and Tetanus Toxoid resolve and match on-device monographs", () => {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const ctx = { window: {}, document: { addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add: ()=>{}, remove: ()=>{} }, querySelector: ()=>null, appendChild: ()=>{} }), body: { classList: { add: ()=>{}, remove: ()=>{} }, appendChild: ()=>{} }, head: { appendChild: ()=>{} } } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL("../drugs.js", import.meta.url), "utf8"), ctx);
  const M = ctx.window.MEDDRUGS;

  const r = M.findByName("Rabies Vaccine");
  assert.ok(r, "Rabies Vaccine exists in formulary");
  assert.equal(r.generic, "Rabies Vaccine");
  assert.match(r.dose, /Days 0, 3, 7, 14, 28/);

  const tt = M.findByName("Tetanus Toxoid");
  assert.ok(tt, "Tetanus Toxoid exists in formulary");
  assert.equal(tt.generic, "Tetanus Toxoid");

  // Check gold monograph exists and is valid JSON
  const goldRabies = JSON.parse(fs.readFileSync(new URL("../worker/data/gold/Rabies Vaccine.json", import.meta.url), "utf8"));
  assert.equal(goldRabies.generic, "Rabies Vaccine (Human)");
  assert.ok(goldRabies.quick.length > 5);
  assert.ok(goldRabies.dosage.length >= 3);
});


test("phone run 2026-12-23: age groups never mix, and a named illness the label lacks steps aside", async () => {
  const gold = (rows) => ({ found: true, data: { gold: JSON.stringify({ dosage: rows }) } });
  const S = {
    ondansetron: gold([{ c: "Highly emetogenic chemotherapy", d: "Single 24 mg dose", r: "Adult", t: "30 minutes before chemotherapy" },
                       { c: "Radiotherapy", d: "8 mg three times daily", r: "Adult" }]),
    ceftriaxone: gold([{ c: "Most adult infections", d: "1-2 g once daily", r: "IV/IM" },
                       { c: "Pediatric meningitis", d: "Initial 100 mg/kg (max 4 g)", r: "IV/IM" }])
  };
  const d2 = { MEDAPI: { ...MEDAPI, searchCompositions: async (q) => ({ results: Object.keys(S).filter((k) => k.startsWith(String(q).toLowerCase())).map((k) => ({ composition: k[0].toUpperCase() + k.slice(1) })) }), structured: async (n) => S[n.toLowerCase()] || { found: false } }, DrugFuzzy: Fuzzy };
  assert.equal(await D.answer("Ondansetron dose child 18 kg", d2), null, "no child row: never show adult chemo doses under a Paediatric title");
  const adult = await D.answer("Ceftriaxone dose", d2);
  assert.match(adult.text, /1-2 g once daily/);
  assert.doesNotMatch(adult.text, /100 mg\/kg/, "adult card drops child-only rows");
  assert.equal(await D.answer("Ceftriaxone dose meningitis adult", d2), null, "adult card has no meningitis row: the grounded answer runs");
});

test("child dose: a label's 'Pediatric Use' paragraph is not a dose (iPhone 2026-12-23, ondansetron)", async () => {
  const gold = JSON.stringify({ dosage: [{ c: "Chemotherapy-induced nausea", d: "8 mg PO 30 min before chemo", r: "Adult" }] });
  const deps = (ped) => ({ MEDAPI: { searchCompositions: async () => ({ results: [{ composition: "Ondansetron" }] }),
    structured: async () => ({ found: true, data: { gold, ped_dose: ped } }) } });
  assert.equal(await D.answer("Ondansetron dose child 18 kg", deps("Pediatric Use The safety and effectiveness of ondansetron have been established in pediatric patients 4 years and older")), null);
  const r = await D.answer("Ondansetron dose child 18 kg", deps("0.15 mg/kg IV, max 4 mg"));
  assert.match(r.text, /0\.15 mg\/kg/);
});

test("plain 'colistin' means the IV drug, not the oral sulphate (iPhone 2026-12-23)", async () => {
  const names = ["Colistin Sulphate", "Colistimethate Sodium"];
  const deps = { MEDAPI: {
    searchCompositions: async (q) => ({ results: names.filter((n) => n.toLowerCase().startsWith(String(q).toLowerCase())).map((n) => ({ composition: n })) }),
    structured: async (n) => ({ found: true, data: { gold: JSON.stringify({ dosage: [{ c: n === "Colistin Sulphate" ? "Bowel sterilization" : "Systemic gram-negative infection", d: "dose", r: "Adult" }] }) } }) } };
  assert.match((await D.answer("Colistin dose", deps)).text, /Colistimethate/);
  assert.match((await D.answer("Colistin sulphate dose", deps)).text, /Colistin Sulphate/);
});
