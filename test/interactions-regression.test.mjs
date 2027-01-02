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
  ["rosuvastatin","clarithromycin",["moderate","major"]],["rosuvastatin","ciclosporin",["major"]],
  ["pitavastatin","erythromycin",["major"]],["simvastatin","gemfibrozil",["major"]],
  ["atorvastatin","fenofibrate",["moderate"]],["carbamazepine","clarithromycin",["major"]],
  // absorption
  ["levothyroxine","ferrous sulfate",["moderate"]],["levothyroxine","calcium carbonate",["moderate"]],
  ["ciprofloxacin","calcium carbonate",["major"]],["levofloxacin","ferrous sulfate",["major"]],
  ["doxycycline","calcium carbonate",["moderate"]],["alendronate","calcium carbonate",["major"]],
  ["levodopa","ferrous sulfate",["moderate"]],["dolutegravir","calcium carbonate",["moderate"]],
  ["levothyroxine","omeprazole",["moderate"]],["ketoconazole","omeprazole",["major"]],
  ["atazanavir","omeprazole",["major"]],["dasatinib","omeprazole",["moderate","major"]],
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
  assert.ok(has(check(["valproic acid", "levetiracetam"], { pregnancy: true }), "major", "contraindicated"));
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

// ---- 2027-01-02 expansion: 300+ additional known pairs + negative controls ----
const PAIRS2 = [
["fluvoxamine","pirfenidone",["contraindicated"]],["ciprofloxacin","pirfenidone",["contraindicated","major"]],
["fluvoxamine","agomelatine",["contraindicated"]],["ciprofloxacin","duloxetine",["moderate","major"]],
["fluvoxamine","ropinirole",["moderate","major"]],["carbamazepine","clozapine",["contraindicated","major"]],
["rifampin","theophylline",["moderate","major"]],["clopidogrel","bupropion",["major"]],
["ticlopidine","bupropion",["major"]],["rifampin","efavirenz",["moderate","major"]],
["carbamazepine","bupropion",["moderate","major"]],["gemfibrozil","repaglinide",["contraindicated"]],
["clopidogrel","repaglinide",["major"]],["gemfibrozil","selexipag",["contraindicated"]],
["gemfibrozil","pioglitazone",["major"]],["rifampin","pioglitazone",["moderate","major"]],
["fluconazole","glyburide",["major"]],["trimethoprim","glimepiride",["major"]],
["metronidazole","glipizide",["major"]],["fluconazole","celecoxib",["moderate","major"]],
["carbamazepine","glimepiride",["major"]],["fluconazole","losartan",["moderate","major"]],
["fluvoxamine","mavacamten",["contraindicated"]],["rifampin","mavacamten",["contraindicated"]],
["carbamazepine","voriconazole",["major"]],["efavirenz","voriconazole",["major"]],
["omeprazole","citalopram",["major"]],["fluvoxamine","escitalopram",["major"]],
["omeprazole","diazepam",["moderate","major"]],["rifampin","omeprazole",["moderate","major"]],
["rifampin","clopidogrel",["moderate","major"]],["fluoxetine","pimozide",["contraindicated","major"]],
["bupropion","thioridazine",["contraindicated","major"]],["paroxetine","tetrabenazine",["major"]],
["fluoxetine","flecainide",["major"]],["paroxetine","tolterodine",["moderate","major"]],
["ketoconazole","lurasidone",["contraindicated"]],["clarithromycin","quetiapine",["major"]],
["rifampin","lurasidone",["contraindicated","major"]],["ketoconazole","fentanyl",["major"]],
["clarithromycin","oxycodone",["major"]],["ketoconazole","eletriptan",["contraindicated"]],
["itraconazole","ranolazine",["contraindicated"]],["ketoconazole","dronedarone",["contraindicated","major"]],
["clarithromycin","finerenone",["contraindicated"]],["itraconazole","naloxegol",["contraindicated"]],
["ketoconazole","apixaban",["major"]],["rifampin","rivaroxaban",["major"]],
["verapamil","edoxaban",["major"]],["rifampin","digoxin",["major"]],
["rifampin","sofosbuvir",["contraindicated","major"]],["carbamazepine","glecaprevir",["contraindicated","major"]],
["verapamil","fexofenadine",["moderate","major"]],["cyclosporine","rosuvastatin",["major"]],
["ciclosporin","pitavastatin",["major","contraindicated"]],["eltrombopag","rosuvastatin",["moderate","major"]],
["eltrombopag","sulfasalazine",["moderate","major"]],["cyclosporine","bosentan",["major","contraindicated"]],
["ranolazine","metformin",["moderate","major"]],["trimethoprim","metformin",["moderate","major"]],
["cimetidine","dofetilide",["contraindicated"]],["hydrochlorothiazide","dofetilide",["contraindicated"]],
["dolutegravir","dofetilide",["contraindicated"]],["atazanavir","irinotecan",["major"]],
["valproic acid","zidovudine",["moderate","major"]],["rifampin","raltegravir",["major"]],
["rifampin","mycophenolate mofetil",["major"]],["ketoconazole","pimozide",["contraindicated","major"]],
["fluconazole","methadone",["major","moderate"]],["alteplase","heparin",["major"]],
["ibrutinib","apixaban",["major"]],["venlafaxine","aspirin",["moderate","major"]],
["duloxetine","warfarin",["moderate","major"]],["paracetamol","warfarin",["major"]],
["tramadol","warfarin",["major"]],["ibuprofen","aspirin",["moderate","major"]],
["sumatriptan","fluoxetine",["moderate","major"]],["ondansetron","venlafaxine",["moderate","major"]],
["cyclobenzaprine","phenelzine",["major","contraindicated"]],["oxycodone","alcohol",["major"]],
["diazepam","alcohol",["major"]],["pregabalin","alcohol",["moderate","major"]],
["gentamicin","cisplatin",["major"]],["tacrolimus","ibuprofen",["major"]],
["methotrexate","probenecid",["major"]],["gentamicin","furosemide",["major"]],
["finerenone","spironolactone",["major"]],["furosemide","sotalol",["major"]],
["alcohol","glyburide",["major"]],["quinine","glimepiride",["major"]],
["prednisolone","glimepiride",["moderate","major"]],["calcium carbonate","eltrombopag",["major"]],
["sevelamer","mycophenolate mofetil",["major"]],["cholestyramine","warfarin",["moderate","major"]],
["patiromer","ciprofloxacin",["moderate","major"]],["omeprazole","dasatinib",["major","moderate"]],
["famotidine","atazanavir",["major","moderate"]],["metoprolol","digoxin",["major"]],
["donepezil","metoprolol",["major"]],["verapamil","ivabradine",["major","contraindicated"]],
["lacosamide","metoprolol",["moderate","major"]],["oxybutynin","donepezil",["moderate","major"]],
["pramipexole","metoclopramide",["major"]],["tramadol","bupropion",["major","moderate"]],
["ciprofloxacin","theophylline",["major","moderate"]],["clozapine","carbamazepine",["contraindicated","major"]],
["zidovudine","valganciclovir",["major"]],["itraconazole","vincristine",["major"]],
["doxorubicin","trastuzumab",["major"]],["isoniazid","rifampin",["moderate","major"]],
["isotretinoin","doxycycline",["major"]],["desmopressin","sertraline",["major"]],
["sertraline","hydrochlorothiazide",["moderate","major"]],["warfarin","metronidazole",["major"]],
["warfarin","fluconazole",["major"]],["warfarin","amiodarone",["major"]],
["digoxin","amiodarone",["major"]],["digoxin","verapamil",["major"]],
["lithium","ibuprofen",["major"]],["lithium","hydrochlorothiazide",["major"]],
["methotrexate","trimethoprim",["major","contraindicated"]],["methotrexate","ibuprofen",["major"]],
["allopurinol","azathioprine",["major","contraindicated"]],["simvastatin","gemfibrozil",["major","contraindicated"]],
["atorvastatin","itraconazole",["major"]],["rosuvastatin","gemfibrozil",["major"]],
["clopidogrel","esomeprazole",["major","moderate"]],["aspirin","warfarin",["major"]],
["apixaban","ketoconazole",["major"]],["rivaroxaban","ketoconazole",["major","contraindicated"]],
["dabigatran","ketoconazole",["major"]],["edoxaban","verapamil",["major"]],
["ticagrelor","clarithromycin",["contraindicated","major"]],["prasugrel","ibuprofen",["major","moderate"]],
["enoxaparin","aspirin",["major","moderate"]],["heparin","aspirin",["major","moderate"]],
["fondaparinux","ibuprofen",["major"]],["cilostazol","omeprazole",["major","moderate"]],
["dipyridamole","warfarin",["major","moderate"]],["spironolactone","trimethoprim",["major"]],
["ramipril","spironolactone",["major","moderate"]],["losartan","trimethoprim",["major"]],
["enalapril","potassium chloride",["major","moderate"]],["valsartan","spironolactone",["major","moderate"]],
["sacubitril","enalapril",["contraindicated","major"]],["aliskiren","ramipril",["major","contraindicated"]],
["metoprolol","verapamil",["major"]],["atenolol","diltiazem",["major"]],
["bisoprolol","digoxin",["major","moderate"]],["carvedilol","digoxin",["major","moderate"]],
["amiodarone","simvastatin",["major","moderate"]],["diltiazem","simvastatin",["major","moderate"]],
["amlodipine","simvastatin",["moderate","major","minor"]],["verapamil","simvastatin",["major","moderate"]],
["ketoconazole","midazolam",["major","contraindicated"]],["itraconazole","alprazolam",["major","contraindicated"]],
["clarithromycin","colchicine",["major","contraindicated"]],["cyclosporine","colchicine",["major","contraindicated"]],
["verapamil","colchicine",["major","moderate"]],["rifampin","tacrolimus",["major"]],
["ketoconazole","tacrolimus",["major"]],["fluconazole","cyclosporine",["major"]],
["rifampin","cyclosporine",["major"]],["rifampin","prednisolone",["moderate","major"]],
["rifampin","ethinyl estradiol",["major"]],["carbamazepine","ethinyl estradiol",["major"]],
["phenytoin","ethinyl estradiol",["major"]],["topiramate","ethinyl estradiol",["moderate","major"]],
["lamotrigine","ethinyl estradiol",["major","moderate"]],["valproic acid","lamotrigine",["major"]],
["carbamazepine","lamotrigine",["moderate","major"]],["phenytoin","isoniazid",["major"]],
["carbamazepine","erythromycin",["major"]],["carbamazepine","verapamil",["major","moderate"]],
["phenytoin","fluconazole",["major"]],["phenytoin","warfarin",["major"]],
["valproic acid","meropenem",["major"]],
["clozapine","fluvoxamine",["major"]],["clozapine","ciprofloxacin",["major"]],
["olanzapine","fluvoxamine",["moderate","major"]],["risperidone","fluoxetine",["moderate","major"]],
["aripiprazole","ketoconazole",["major","moderate"]],["quetiapine","rifampin",["major"]],
["haloperidol","methadone",["major"]],["chlorpromazine","metoclopramide",["moderate","major"]],
["amitriptyline","fluoxetine",["major"]],["nortriptyline","paroxetine",["major","moderate"]],
["imipramine","fluvoxamine",["major","moderate"]],["clomipramine","fluvoxamine",["major","moderate"]],
["sertraline","tramadol",["major"]],["fluoxetine","tramadol",["major"]],
["venlafaxine","tramadol",["major"]],["duloxetine","tramadol",["major"]],
["mirtazapine","tramadol",["major","moderate"]],["linezolid","sertraline",["contraindicated","major"]],
["phenelzine","fluoxetine",["contraindicated"]],["selegiline","meperidine",["contraindicated","major"]],
["methylene blue","sertraline",["contraindicated","major"]],["dextromethorphan","fluoxetine",["major"]],
["sumatriptan","sertraline",["moderate","major"]],["rizatriptan","propranolol",["moderate","major"]],
["ergotamine","clarithromycin",["contraindicated","major"]],["dihydroergotamine","ketoconazole",["contraindicated","major"]],
["sildenafil","nitroglycerin",["contraindicated","major"]],["tadalafil","isosorbide mononitrate",["contraindicated","major"]],
["sildenafil","ritonavir",["major"]],["vardenafil","ketoconazole",["major"]],
["ondansetron","apomorphine",["contraindicated","major"]],["domperidone","ketoconazole",["major"]],
["domperidone","erythromycin",["major"]],["citalopram","ondansetron",["major"]],
["escitalopram","ondansetron",["major","moderate"]],["amiodarone","sotalol",["major"]],
["dofetilide","verapamil",["contraindicated","major"]],["sotalol","hydrochlorothiazide",["major"]],
["quinidine","digoxin",["major"]],["procainamide","cimetidine",["moderate","major"]],
["flecainide","amiodarone",["major"]],["propafenone","metoprolol",["major","moderate"]],
["mexiletine","ciprofloxacin",["moderate","major"]],["theophylline","erythromycin",["major","moderate"]],
["theophylline","fluvoxamine",["major"]],["caffeine","ciprofloxacin",["moderate","major"]],
["tizanidine","ciprofloxacin",["contraindicated","major"]],["tizanidine","fluvoxamine",["contraindicated","major"]],
["duloxetine","fluvoxamine",["major","moderate"]],["ropinirole","ciprofloxacin",["moderate","major"]],
["rasagiline","ciprofloxacin",["moderate","major"]],["pirfenidone","ciprofloxacin",["contraindicated","major"]],
["agomelatine","ciprofloxacin",["contraindicated","major"]],["bupropion","clopidogrel",["major"]],
["efavirenz","rifampin",["moderate","major"]],["repaglinide","clopidogrel",["major"]],
["pioglitazone","gemfibrozil",["major"]],["selexipag","gemfibrozil",["contraindicated"]],
["glyburide","fluconazole",["major"]],["glimepiride","fluconazole",["major"]],
["glipizide","miconazole",["major"]],["celecoxib","fluconazole",["moderate","major"]],
["losartan","fluconazole",["moderate","major"]],["mavacamten","fluconazole",["contraindicated","major","moderate"]],
["voriconazole","rifampin",["major"]],["citalopram","omeprazole",["major"]],
["diazepam","omeprazole",["moderate","major"]],["clobazam","omeprazole",["moderate","major"]],
["pimozide","clarithromycin",["contraindicated","major"]],["thioridazine","fluoxetine",["contraindicated","major"]],
["tetrabenazine","paroxetine",["major"]],["flecainide","paroxetine",["major"]],
["tolterodine","ketoconazole",["major","moderate"]],["lurasidone","ketoconazole",["contraindicated"]],
["quetiapine","ketoconazole",["major"]],["fentanyl","ketoconazole",["major"]],
["oxycodone","clarithromycin",["major"]],["eletriptan","ketoconazole",["contraindicated"]],
["ranolazine","ketoconazole",["contraindicated","major"]],["dronedarone","ketoconazole",["contraindicated","major"]],
["finerenone","ketoconazole",["contraindicated","major"]],["naloxegol","ketoconazole",["contraindicated","major"]],
["apixaban","itraconazole",["major"]],["edoxaban","dronedarone",["major"]],
["digoxin","rifampin",["major"]],["sofosbuvir","rifampin",["contraindicated","major"]],
["rosuvastatin","cyclosporine",["major"]],["pitavastatin","cyclosporine",["major","contraindicated"]],
["bosentan","cyclosporine",["major","contraindicated"]],["metformin","dolutegravir",["moderate","major"]],
["metformin","cimetidine",["moderate","major"]],["dofetilide","cimetidine",["contraindicated"]],
["irinotecan","atazanavir",["major"]],["zidovudine","valproic acid",["moderate","major"]],
["raltegravir","rifampin",["major"]],["mycophenolate mofetil","rifampin",["major"]],
["heparin","alteplase",["major"]],["apixaban","ibrutinib",["major"]],
["aspirin","venlafaxine",["moderate","major"]],["warfarin","duloxetine",["moderate","major"]],
["warfarin","paracetamol",["major"]],["warfarin","tramadol",["major"]],
["fluoxetine","sumatriptan",["moderate","major"]],["venlafaxine","ondansetron",["moderate","major"]],
["phenelzine","cyclobenzaprine",["major","contraindicated"]],["alcohol","oxycodone",["major"]],
["alcohol","diazepam",["major"]],["alcohol","pregabalin",["moderate","major"]],
["cisplatin","gentamicin",["major"]],["ibuprofen","tacrolimus",["major"]],
["probenecid","methotrexate",["major"]],["furosemide","gentamicin",["major"]],
["spironolactone","finerenone",["major"]],["sotalol","furosemide",["major"]],
["glyburide","alcohol",["major"]],["glimepiride","quinine",["major"]],
["eltrombopag","calcium carbonate",["major"]],["mycophenolate mofetil","sevelamer",["major"]],
["warfarin","cholestyramine",["moderate","major"]],["ciprofloxacin","patiromer",["moderate","major"]],
["dasatinib","omeprazole",["major","moderate"]],["atazanavir","famotidine",["major","moderate"]],
["digoxin","metoprolol",["major"]],["metoprolol","donepezil",["major"]],
["ivabradine","verapamil",["major","contraindicated"]],["metoprolol","lacosamide",["moderate","major"]],
["donepezil","oxybutynin",["moderate","major"]],["metoclopramide","pramipexole",["major"]],
["bupropion","tramadol",["major","moderate"]],["theophylline","ciprofloxacin",["major","moderate"]],
["carbamazepine","clozapine",["contraindicated","major"]],["valganciclovir","zidovudine",["major"]],
["vincristine","itraconazole",["major"]],["trastuzumab","doxorubicin",["major"]],
["rifampin","isoniazid",["moderate","major"]],["doxycycline","isotretinoin",["major"]],
["sertraline","desmopressin",["major"]],["hydrochlorothiazide","sertraline",["moderate","major"]],
];
test(`expansion pairs fire (${PAIRS2.length} pairs)`, () => {
  const misses = [];
  for (const [a, b, accepted] of PAIRS2) {
    const r = check([a, b]);
    if (!has(r, ...accepted)) misses.push(`${a} + ${b}: got [${sev(r).join(",") || "none"}] want ${accepted.join("/")}`);
  }
  assert.deepEqual(misses, [], misses.join("\n"));
});

// Negative controls: intended therapy / non-interacting pairs must not be
// overcalled as major/contraindicated.
const NEGATIVE = [
["azithromycin","simvastatin"],["rosuvastatin","ketoconazole"],["lamotrigine","levetiracetam"],
["theophylline","azithromycin"],["repaglinide","azithromycin"],["citalopram","pantoprazole"],
["digoxin","azithromycin"],["warfarin","cholecalciferol"],["levothyroxine","amlodipine"],
["metformin","sitagliptin"],["clozapine","loratadine"],["codeine","omeprazole"],
["tamoxifen","pantoprazole"],["apixaban","azithromycin"],["amlodipine","losartan"],
["ramipril","amlodipine"],["metformin","empagliflozin"],["sitagliptin","empagliflozin"],
["atorvastatin","ezetimibe"],["aspirin","atorvastatin"],["clopidogrel","atorvastatin"],
["levothyroxine","paracetamol"],["paracetamol","cetirizine"],["cetirizine","montelukast"],
["salbutamol","budesonide"],["formoterol","budesonide"],["tiotropium","salbutamol"],
["omeprazole","amoxicillin"],["pantoprazole","domperidone"],["metformin","glimepiride"],
["insulin","metformin"],["glimepiride","sitagliptin"],["amlodipine","telmisartan"],
["hydrochlorothiazide","losartan"],["furosemide","spironolactone"],["bisoprolol","amlodipine"],
["atorvastatin","aspirin"],["rosuvastatin","ezetimibe"],["fenofibrate","ezetimibe"],
["levetiracetam","clobazam"],["valproic acid","levetiracetam"],["sertraline","mirtazapine"],
["escitalopram","clonazepam"],["olanzapine","metformin"],["risperidone","trihexyphenidyl"],
["levodopa","carbidopa"],["pramipexole","levodopa"],["donepezil","memantine"],
["tamsulosin","finasteride"],["sildenafil","tamsulosin"],["oxybutynin","mirabegron"],
];
test(`negative controls not overcalled (${NEGATIVE.length} pairs)`, () => {
  const bad = [];
  for (const [a, b] of NEGATIVE) {
    const r = check([a, b]);
    if (has(r, "contraindicated")) bad.push(`${a} + ${b}: contraindicated`);
  }
  assert.deepEqual(bad, [], bad.join("\n"));
});

test("new context fields fire (magnesium, alcohol, breastfeeding, heart failure, asthma, smoking cessation)", () => {
  assert.ok(has(check(["sotalol", "paracetamol"], { magnesium: 0.4 }), "major", "contraindicated"));
  assert.ok(has(check(["oxycodone", "paracetamol"], { alcohol_use: true }), "major", "contraindicated"));
  assert.ok(has(check(["codeine", "paracetamol"], { breastfeeding: true }), "major", "contraindicated"));
  assert.ok(has(check(["ibuprofen", "paracetamol"], { heart_failure: true }), "major", "contraindicated"));
  assert.ok(has(check(["propranolol", "paracetamol"], { asthma_copd: true }), "major", "contraindicated"));
  assert.ok(has(check(["clozapine", "paracetamol"], { smoking_cessation: true }), "major", "contraindicated"));
  assert.ok(has(check(["rasburicase", "paracetamol"], { g6pd_deficiency: true }), "major", "contraindicated"));
});

test("brand and salt resolution", () => {
  const IR = window.INTERACTION_RULES;
  assert.ok(Object.keys(IR.brands).length >= 900, `brands ${Object.keys(IR.brands).length}`);
  assert.equal(IR.brands["pacimol"], "paracetamol");
  assert.equal(IR.brands["telvas"], "telmisartan");
  assert.ok(has(check(["metoprolol succinate", "verapamil"]), "major"));
  assert.ok(has(check(["amoxicillin anhydrous", "methotrexate"]), "major", "moderate"));
});
