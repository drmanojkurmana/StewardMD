// test/interactions-regression.test.mjs — 2027-01-02 audit regression set.
// ~200 known major/contraindicated/moderate pairs (incl. every audit miss) must
// fire; intended therapy and low-risk pairs must not overcall. Run: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = {};
new Function(fs.readFileSync(join(ROOT, "interaction-rules.js"), "utf8"))();
new Function(fs.readFileSync(join(ROOT, "interactions.js"), "utf8"))();
const check = (meds, ctx) => window.INTERACTIONS.checkInteractions(
  meds.map((m) => (typeof m === "string" ? { generic: m } : m)), ctx);
const all = (r) => [...r.critical, ...r.major, ...r.moderate, ...r.minor, ...r.monitor];
const sev = (r) => all(r).map((f) => f.severity);
const has = (r, ...s) => sev(r).some((x) => s.includes(x));

// [drugA, drugB, accepted severities] — established interactions (FDA labels / ONC list)
const PAIRS = [
  // induction (audit misses)
  ["warfarin","rifampin",["major"]],["apixaban","rifampin",["major"]],["rivaroxaban","carbamazepine",["major"]],
  ["ethinyl estradiol","rifampin",["major"]],["ethinyl estradiol","carbamazepine",["major"]],
  ["ticagrelor","ketoconazole",["contraindicated"]],["ticagrelor","rifampin",["major"]],
  ["tacrolimus","rifampin",["major"]],["itraconazole","rifampin",["major"]],["dolutegravir","rifampin",["major"]],
  ["methadone","rifampin",["major"]],["dabigatran","rifampin",["major"]],["amlodipine","rifampin",["moderate"]],
  ["prednisolone","rifampin",["moderate"]],["levothyroxine","rifampin",["moderate"]],
  ["sirolimus","rifampin",["major"]],["voriconazole","rifampin",["major"]],["levonorgestrel","phenytoin",["major"]],
  // CYP3A4 inhibition
  ["simvastatin","clarithromycin",["contraindicated"]],["lovastatin","itraconazole",["contraindicated"]],
  ["atorvastatin","clarithromycin",["major"]],["midazolam","ketoconazole",["major","contraindicated"]],
  ["alprazolam","ketoconazole",["major","contraindicated"]],["midazolam","diltiazem",["moderate"]],
  ["tacrolimus","fluconazole",["major"]],["tacrolimus","ketoconazole",["major"]],
  ["sirolimus","ketoconazole",["major"]],["ivabradine","ketoconazole",["contraindicated"]],
  ["ergotamine","clarithromycin",["contraindicated"]],["venetoclax","posaconazole",["major"]],
  ["fluticasone","ritonavir",["major"]],["sildenafil","ritonavir",["major"]],
  ["amlodipine","clarithromycin",["major"]],["colchicine","clarithromycin",["major"]],
  ["simvastatin","amlodipine",["moderate","major","minor"]],["simvastatin","diltiazem",["major","moderate"]],
  ["rosuvastatin","clarithromycin",["moderate"]],["rosuvastatin","ciclosporin",["major"]],
  ["pitavastatin","erythromycin",["major"]],["simvastatin","gemfibrozil",["major"]],
  ["atorvastatin","fenofibrate",["moderate"]],["carbamazepine","clarithromycin",["major"]],
  // absorption
  ["levothyroxine","ferrous sulfate",["moderate"]],["levothyroxine","calcium carbonate",["moderate"]],
  ["ciprofloxacin","calcium carbonate",["major"]],["levofloxacin","ferrous sulfate",["major"]],
  ["doxycycline","calcium carbonate",["moderate"]],["alendronate","calcium carbonate",["major"]],
  ["levodopa","ferrous sulfate",["moderate"]],["dolutegravir","calcium carbonate",["moderate"]],
  ["levothyroxine","omeprazole",["moderate"]],["ketoconazole","omeprazole",["major"]],
  ["atazanavir","omeprazole",["major"]],["dasatinib","omeprazole",["moderate"]],
  ["ferrous sulfate","pantoprazole",["minor"]],["levothyroxine","cholestyramine",["moderate"]],
  ["ciprofloxacin","sucralfate",["moderate"]],
  // CYP2D6
  ["tamoxifen","fluoxetine",["major"]],["tamoxifen","paroxetine",["major"]],["codeine","fluoxetine",["major"]],
  ["codeine","bupropion",["major"]],["amitriptyline","fluoxetine",["major"]],["metoprolol","paroxetine",["major","moderate"]],
  ["atomoxetine","fluoxetine",["major","moderate"]],["risperidone","fluoxetine",["moderate","major"]],
  ["tramadol","ondansetron",["moderate","major"]],
  // antiepileptic / neuro
  ["valproic acid","meropenem",["major"]],["valproic acid","phenytoin",["major"]],
  ["phenytoin","isoniazid",["major"]],["carbamazepine","lamotrigine",["moderate"]],
  ["valproic acid","lamotrigine",["major"]],["ethinyl estradiol","lamotrigine",["major"]],
  ["topiramate","valproic acid",["moderate"]],["phenytoin","warfarin",["major"]],
  ["levodopa","haloperidol",["major"]],["metoclopramide","risperidone",["moderate"]],
  ["clozapine","ciprofloxacin",["major"]],["clozapine","fluvoxamine",["major"]],
  ["tizanidine","ciprofloxacin",["contraindicated"]],["tizanidine","fluvoxamine",["contraindicated"]],
  // serotonin / MAOI
  ["tramadol","sertraline",["major"]],["meperidine","selegiline",["contraindicated","major"]],
  ["dextromethorphan","fluoxetine",["major"]],["linezolid","sertraline",["contraindicated","major"]],
  ["phenelzine","sertraline",["contraindicated"]],["sumatriptan","sertraline",["moderate"]],
  ["methylene blue","sertraline",["contraindicated","major"]],
  // QT tiers
  ["amiodarone","sotalol",["major"]],["ondansetron","moxifloxacin",["major"]],
  ["domperidone","ketoconazole",["major"]],["citalopram","ondansetron",["major"]],
  ["sertraline","ondansetron",["moderate"]],["sertraline","fluoxetine",["minor","moderate","major"]],
  ["erythromycin","domperidone",["major"]],["haloperidol","methadone",["major"]],
  ["ondansetron","apomorphine",["contraindicated"]],
  // bleeding / anticoagulant
  ["warfarin","ibuprofen",["major"]],["warfarin","aspirin",["major"]],["enoxaparin","ketorolac",["major"]],
  ["apixaban","diclofenac",["major"]],["clopidogrel","omeprazole",["major"]],
  ["clopidogrel","pantoprazole",["moderate"]],["sertraline","warfarin",["moderate","major"]],
  ["prednisolone","warfarin",["moderate","major"]],["metronidazole","warfarin",["major"]],
  ["sulfamethoxazole","warfarin",["major"]],["capecitabine","warfarin",["major"]],
  ["fluconazole","warfarin",["major"]],["ciprofloxacin","warfarin",["major"]],
  ["nitroglycerin","sildenafil",["contraindicated"]],["riociguat","sildenafil",["contraindicated"]],
  // hyperkalaemia / RAAS
  ["enalapril","spironolactone",["major"]],["trimethoprim","enalapril",["major"]],
  ["trimethoprim","spironolactone",["major"]],["enalapril","sacubitril",["contraindicated"]],
  ["enalapril","losartan",["major"]],["aliskiren","enalapril",["major"]],
  ["losartan","potassium chloride",["major","moderate"]],["spironolactone","potassium chloride",["major"]],
  // renal / nephrotoxic
  ["vancomycin","gentamicin",["major"]],["vancomycin","piperacillin",["moderate"]],
  ["amphotericin b","gentamicin",["major"]],["ibuprofen","gentamicin",["major"]],
  ["methotrexate","ibuprofen",["major"]],["methotrexate","trimethoprim",["major"]],
  ["methotrexate","omeprazole",["major"]],["lithium","ibuprofen",["major"]],
  ["lithium","hydrochlorothiazide",["major"]],["lithium","enalapril",["major"]],
  // CNS
  ["gabapentin","morphine",["major"]],["pregabalin","oxycodone",["major"]],
  ["gabapentin","diazepam",["moderate","major"]],["zolpidem","morphine",["major"]],
  ["zolpidem","diazepam",["major","moderate"]],["morphine","diazepam",["major"]],
  ["baclofen","morphine",["moderate","major"]],
  // cardio / digoxin
  ["digoxin","amiodarone",["major"]],["digoxin","verapamil",["major"]],
  ["digoxin","clarithromycin",["major"]],["digoxin","furosemide",["moderate"]],
  ["digoxin","spironolactone",["moderate"]],["metoprolol","verapamil",["major"]],
  ["clonidine","metoprolol",["major"]],["tamsulosin","sildenafil",["moderate"]],
  // diabetes / misc
  ["metoprolol","insulin",["moderate"]],["levofloxacin","glimepiride",["moderate"]],
  ["dolutegravir","metformin",["moderate"]],["allopurinol","azathioprine",["major"]],
  ["febuxostat","mercaptopurine",["major"]],["azathioprine","warfarin",["moderate"]],
  ["allopurinol","enalapril",["moderate"]],["theophylline","ciprofloxacin",["major"]],
  ["theophylline","fluvoxamine",["major"]],["disulfiram","warfarin",["moderate","major"]],
  ["metronidazole","alcohol",["moderate"]],
  // salt forms must match base generic (engine salt stripping)
  ["metoprolol succinate","verapamil",["major"]],["diclofenac sodium","warfarin",["major"]],
  ["atorvastatin calcium","clarithromycin",["major"]],["sertraline hydrochloride","tramadol",["major"]],
  ["warfarin sodium","ibuprofen",["major"]],["amlodipine besylate","simvastatin",["moderate","major","minor"]],
  ["losartan potassium","spironolactone",["major"]],["pantoprazole sodium","clopidogrel",["moderate"]],
  ["levothyroxine sodium","ferrous sulfate",["moderate"]],["phenytoin sodium","isoniazid",["major"]],
  ["metformin hydrochloride","dolutegravir",["moderate"]],["clopidogrel bisulfate","omeprazole",["major"]],
  ["doxycycline hyclate","calcium carbonate",["moderate"]],["ondansetron hydrochloride","moxifloxacin",["major"]],
  ["tramadol hydrochloride","sertraline",["major"]],["gabapentin","morphine sulfate",["major"]],
  ["sacubitril + valsartan","enalapril",["contraindicated"]],
  ["warfarin","fluconazole",["major"]],["warfarin","erythromycin",["major"]],
  ["simvastatin","itraconazole",["contraindicated"]],["atorvastatin","itraconazole",["major"]],
  ["tacrolimus","erythromycin",["major"]],["ciclosporin","clarithromycin",["major"]],
  ["midazolam","erythromycin",["moderate","major"]],["alprazolam","fluconazole",["moderate","major"]],
  ["phenytoin","fluconazole",["major"]],["phenytoin","amiodarone",["major","moderate"]],
  ["carbamazepine","erythromycin",["major"]],["theophylline","erythromycin",["major","moderate"]],
  ["lithium","furosemide",["major"]],["digoxin","diltiazem",["major","moderate"]],
  ["metoprolol","diltiazem",["major"]],["atenolol","verapamil",["major"]],
  ["enalapril","potassium chloride",["major","moderate"]],["spironolactone","trimethoprim",["major"]],
  ["gabapentin","diazepam",["moderate"]],["pregabalin","zolpidem",["moderate","major"]],
  ["tramadol","fluoxetine",["major"]],["tapentadol","sertraline",["moderate","major"]],
  ["ondansetron","azithromycin",["major"]],["moxifloxacin","amiodarone",["major"]],
  ["ciprofloxacin","theophylline",["major"]],["levofloxacin","warfarin",["major"]],
  ["methotrexate","diclofenac",["major"]],["azathioprine","allopurinol",["major"]],
  ["clopidogrel","esomeprazole",["major","moderate"]],["aspirin","ibuprofen",["moderate","major"]],
  ["enoxaparin","aspirin",["major"]],["heparin","ketorolac",["major"]],
];

test(`regression pairs fire (${PAIRS.length} pairs)`, () => {
  const misses = [];
  for (const [a, b, accepted] of PAIRS) {
    const r = check([a, b]);
    if (!has(r, ...accepted)) misses.push(`${a} + ${b}: got [${sev(r).join(",") || "none"}] want ${accepted.join("/")}`);
  }
  assert.deepEqual(misses, [], misses.join("\n"));
});

test("context rules fire from measured values", () => {
  assert.ok(has(check(["enalapril", "amlodipine"], { pregnancy: "yes" }), "contraindicated"));
  assert.ok(has(check(["valproic acid", "levetiracetam"], { pregnancy: true }), "major"));
  assert.ok(has(check(["metformin", "amlodipine"], { egfr: 22 }), "major"));
  assert.ok(has(check(["gabapentin", "paracetamol"], { egfr: 40 }), "major"));
  assert.ok(has(check(["ibuprofen", "paracetamol"], { egfr: 45 }), "major"));
  assert.ok(has(check(["ondansetron", "paracetamol"], { qtcMs: 520 }), "major"));
  assert.ok(has(check(["ondansetron", "paracetamol"], { potassium: 3.1 }), "major"));
  assert.ok(has(check(["diazepam", "paracetamol"], { age: 82 }), "major"));
  assert.ok(has(check(["aspirin", "paracetamol"], { age: 9 }), "major"));
  assert.ok(has(check(["trimethoprim", "paracetamol"], { potassium: 5.8 }), "major"));
  // colchicine escalation only with renal/hepatic context
  assert.ok(has(check(["colchicine", "clarithromycin"]), "major"));
  assert.ok(!has(check(["colchicine", "clarithromycin"]), "contraindicated"));
  assert.ok(has(check(["colchicine", "clarithromycin"], { egfr: 40 }), "contraindicated"));
});

test("dose caps use entered dose", () => {
  const over = check([{ generic: "simvastatin", strength: 40, unit: "mg" }, "amlodipine"]);
  assert.ok(has(over, "major"));
  const within = check([{ generic: "simvastatin", strength: 10, unit: "mg" }, "amlodipine"]);
  assert.ok(!has(within, "major", "contraindicated"));
});

test("dedupe: tramadol + SSRI is not three major cards", () => {
  const r = check(["tramadol", "sertraline"]);
  assert.ok(r.major.length <= 2, `major cards: ${r.major.map((f) => f.ruleId).join(",")}`);
  const ids = all(r).map((f) => f.ruleId);
  assert.equal(new Set(ids).size, ids.length);
});

test("intended therapy is monitor, not major/moderate noise", () => {
  const dapt = check(["aspirin", "clopidogrel"]);
  assert.ok(!all(dapt).some((f) => f.ruleId === "dup-antiplatelet" && ["major", "moderate"].includes(f.severity)));
  const dm = check(["insulin", "glimepiride"]);
  assert.ok(!all(dm).some((f) => f.ruleId === "dup-hypoglycemic" && ["major", "moderate"].includes(f.severity)));
});

test("bleeding triad is major, not absolute contraindication", () => {
  const r = check(["apixaban", "aspirin", "ibuprofen"]);
  assert.ok(has(r, "major"));
  assert.ok(!all(r).some((f) => f.ruleId === "combo-bleeding-triad" && f.severity === "contraindicated"));
});

test("honesty: firing-rule count, minor tier, coverage lists", () => {
  const IR = window.INTERACTION_RULES;
  assert.ok(IR.rules.length >= 180, `firing rules ${IR.rules.length}`);
  assert.ok(IR.rules.every((r) => !(r.subjects || []).some((s) => s.kind === "class" && s.value.startsWith("epc:"))));
  assert.ok(IR.rules.some((r) => r.severity === "minor"));
  assert.equal(IR.coverage.firingRules, IR.rules.length);
  assert.equal(IR.coverage.classifiedGenerics + IR.coverage.uncoveredGenerics.length, IR.coverage.genericsListed);
  assert.ok(!IR.sources.some((s) => s.id === "crediblemeds-qtdrugs"));
  assert.ok(IR.rules.every((r) => r.sourceId && r.sourceUrl && r.clinicalGroup));
});

test("unknown drug is named unchecked, never silent", () => {
  const r = check(["warfarin", "notadrugxyz"]);
  assert.ok(r.coverage.unclassified.length + r.coverage.noRuleCoverage.length >= 1);
});
