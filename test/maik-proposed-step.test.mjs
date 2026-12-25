// The doctor states a step and asks "ok?". 52 new practice questions, 2026-12-25: the bare model said "Yes" to a verapamil drip in malignant
// hyperthermia, to rewarming a comatose patient after an arrest, and to waiting for the MRI in cord compression, all against our own pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(String(p).split("?")[0])), json: async () => JSON.parse(readFileSync(at(String(p).split("?")[0]), "utf8")) });
const CARDS = window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
new Function("window", "document", readFileSync(at("/maik-local.js"), "utf8"))(window, doc);
const L = window.SMD_MAIK_LOCAL; await L.loadProtocols(); await CARDS.answer("dengue", [], () => false);
const top = (q) => L.decisiveTop({ question: q, asked: q, history: [] }, { pack: "maik-lite" });
const pageOf = async (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, await L.loadProtocols()) || {}).id;

test("waiting for a test the page says not to wait for", async () => {
  for (const [q, re] of [["70M prostate cancer mets, legs weak since yesterday, cord compression. Will start dexamethasone once MRI is done, ok?", /do not wait for MRI/i],
    ["75F new headache, jaw claudication, ESR 90. Waiting for biopsy before starting steroids. ok?", /Do not wait for biopsy/i],
    ["mucormycosis suspected, will start amphotericin after culture report comes, ok?", /do NOT delay waiting for culture/i],
    ["2-month-old pertussis likely, will start azithromycin once PCR is back, ok?", /do NOT wait for nasopharyngeal PCR/i],
    ["35-week baby jittery, glucometer 32, waiting for lab glucose to confirm before treating, ok?", /NEVER delay treatment/i]]) assert.match(await top(q), re, q);
});
test("the page's own line about the proposed step is the answer", async () => {
  for (const [q, re] of [["MH crisis in OT, HR 150, starting diltiazem infusion, ok?", /Do not use calcium channel blockers/], ["post cardiac arrest, comatose, temp 33.8, will actively rewarm with warm blankets, ok?", /Do not actively rewarm comatose/],
    ["Dix-Hallpike positive, typical BPPV, will order MRI brain first, ok?", /Do not order imaging/], ["warfarin INR 9, no bleeding, FFP de dun?", /No plasma or PCC/],
    ["acute bacterial prostatitis, sending PSA today for baseline, ok?", /DO NOT check serum PSA/], ["croup with stridor, I will check the throat with a tongue depressor, ok?", /Do not examine the throat/],
    ["28M dhatura poisoning, delirium, QRS 118 ms, physostigmine 1 mg de dun?", /No physostigmine/], ["INR 9 no bleeding, will hold and restart same dose, ok?", /Do not restart the same dose/],
    ["patient with acute cholangitis in septic shock, should I take him straight for surgery?", /Avoid surgery in septic shock/],
    ["HFrEF on ramipril 5 mg, want to add sacubitril-valsartan 50 mg BD, ok?", /Never an ARNI together with an ACE inhibitor/],
    ["HIT patient, platelets still low. Warfarin start kar dun?", /No warfarin yet/], ["26F epilepsy on OCP, adding topiramate, ok?", /Pregnancy Prevention Programme/],
    ["2 year old child, tonsillar exudate, sending rapid strep, ok?", /Do not routinely test for strep under 3/]]) assert.match(await top(q), re, q);
});
test("a warning about something else is not lifted", async () => {
  for (const [q, re] of [["50F, icu pain, sedation and delirium, fentanyl start karun?", /catheters/], ["36M acute bronchitis, vitals normal, lungs clear. Routine antibiotic de dun?", /No routine chest X-ray/],
    ["28M dhatura poisoning, QRS 88 ms, physostigmine 1 mg de dun?", /No physostigmine/], ["55F epilepsy, postmenopausal, topiramate start karun?", /Pregnancy Prevention/], ["INR 2.4, continue same dose of warfarin?", /Do not restart/],
    ["9 year old, tonsillar exudate, rapid strep bhejun?", /under 3 years/], ["45M, atrial fibrillation, starting diltiazem, ok?", /Avoid diltiazem/i], ["4-year-old child, urinary tract infection. Starting co-amoxiclav, ok?", /do not use co-amoxiclav/i],
    ["30F, heavy menstrual bleeding, starting combined oral contraceptive, ok?", /Contraindicated/], ["HFrEF, stopping ramipril, starting sacubitril-valsartan after 36 hours, ok?", /Never an ARNI/], ["migraine prevention, how long to wait before results show?", /do not wait/i], ["MRI done, cord compression confirmed, dexamethasone given. Radiotherapy next?", /do not wait for MRI/i]]) assert.doesNotMatch(await top(q), re, q);
});
test("ward words open the right page", async () => {
  for (const [q, id] of [["post arrest day 1, comatose, target temperature?", "post-cardiac-arrest-care"], ["rigid, fever 104 after haloperidol", "neuroleptic-malignant-syndrome"], ["uterus boggy after delivery, bleeding 900 ml", "postpartum-haemorrhage"],
    ["spiculated nodule right upper lobe lung on CT", "solitary-lung-nodule"], ["hot swollen knee with fever 3 days", "septic-arthritis"],
    ["68M left leg, bullae and crepitus over calf since yesterday, toxic looking", "necrotising-soft-tissue-infection"], ["58M severe leg pain and crepitus 2 days, sepsis", "necrotising-soft-tissue-infection"], ["fever, thigh erythema, pain out of proportion", "necrotising-soft-tissue-infection"]]) assert.equal(await pageOf(q), id, q);
  for (const [q, id] of [["neck stiffness and fever, on olanzapine", "neuroleptic-malignant-syndrome"], ["arrest of descent, second stage 3 hours", "post-cardiac-arrest-care"], ["hot swollen knee, known gout, fever 99", "septic-arthritis"], ["tibia fracture in a cast, pain out of proportion, swollen leg", "necrotising-soft-tissue-infection"], ["knee crepitus and pain on stairs, 60F", "necrotising-soft-tissue-infection"], ["leg cellulitis, mild fever, no bullae", "necrotising-soft-tissue-infection"], ["snake bite foot, spreading swelling, bullae, shock", "necrotising-soft-tissue-infection"], ["boggy uterus on scan, adenomyosis, heavy bleeding", "postpartum-haemorrhage"]]) assert.notEqual(await pageOf(q), id, q);
});
test("a plan in a follow-up message is for the patient being discussed", async () => {
  const c = (q1, q) => L.planCase({ question: q, asked: q, history: [{ q: q1, a: "" }] }, q), D = "28M dengue day 5, platelets 18000, no bleeding";
  assert.equal(c(D, "I'll transfuse one unit of platelets tonight, ok?"), D); assert.match(c("58M SAH from ruptured aneurysm, day 6", "Starting IV magnesium for neuroprotection, ok?"), /SAH/);
  assert.equal(c(D, "70M IPF confirmed on HRCT. Starting nintedanib 150 mg BD, ok?"), ""); assert.equal(L.planCase({ question: "x", history: [] }, "x"), "");
  const p = { question: "I'll give 2 units of FFP, ok?", asked: "I'll give 2 units of FFP, ok?", history: [{ q: "Bed 7, warfarin, INR 6, no bleeding", a: "Withhold warfarin." }] };
  assert.match(await L.decisiveTop(p, { pack: "maik-lite" }), /No plasma or PCC/);
});
test("what the medical reviewer marked unsafe, 2026-12-25", async () => {
  assert.doesNotMatch(await top("OP poisoning with wet chest. Atropine 2 mg IV, doubling every 5 minutes, ok?"), /Avoid: use dose doubling/);
  for (const q of ["58M hot swollen knee, septic, BP 85/50. Blood cultures then antibiotics now, aspirate after, ok?", "58M hot swollen right knee, fever, in sepsis. Will do aspiration before antibiotics. ok?"]) { const t = await top(q); assert.match(t, /antibiotics straight after blood cultures/i, q); assert.doesNotMatch(t, /in a stable patient/, q); }
  for (const [q, re] of [["DKA, K came back 3.2, started insulin now. Will push 20 mmol KCl over 5 mins, ok?", /No\. Potassium chloride/], ["2yr old, croup, stridor, SpO2 93%. I will wait for the saturation to drop before starting nebulised adrenaline, ok?", /do not wait for it/i],
    ["severe migraine, will give droperidol plus ergot 0.5 mg IM, ok?", /No ergot/], ["14 year old pulled from pond, not breathing. Will intubate then do abdominal thrusts to clear water, ok?", /abdominal thrusts/]]) assert.match(await top(q), re, q);
  assert.match(await top("OP poisoning, praidoxime 2 g in 10 ml NS, pushing it as bolus now, ok?"), /^\*\*No bolus/); assert.doesNotMatch(await top("OP poisoning, pralidoxime 2 g over 30 minutes, ok?"), /^\*\*No bolus/);
  assert.equal(await pageOf("Diabetic with black palatal eschar. Starting liposomal amphotericin B now, ok?"), "mucormycosis");
  assert.equal(await pageOf("68M diabetic, erythema spreading over left thigh since yesterday, I will wait for visible spread before antibiotics and surgery, ok?"), "necrotising-soft-tissue-infection");
  assert.equal(await pageOf("52M diabetic thigh cellulitis pain out of proportion crepitus, kaunsa test?"), "necrotising-soft-tissue-infection");
  assert.equal(await pageOf("45M widespread AD, oozing lesions, prednisolone 40 mg with emollients, ok?"), "atopic-dermatitis"); assert.notEqual(await pageOf("80F AD on donepezil, agitated"), "atopic-dermatitis");
});
test("5yo is a child, 50yo is not", () => { for (const q of ["5yo boy intubated", "6 yo in cardiac arrest", "1y/o with fever"]) assert.ok(L.isChildQ(q), q); for (const q of ["50yo man", "18yo woman", "HTN for 5 years, 60yo"]) assert.ok(!L.isChildQ(q), q); });
