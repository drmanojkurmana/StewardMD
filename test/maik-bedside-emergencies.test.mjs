// Emergencies typed as findings, the way a doctor types them. 20 of 45 reached no page (shorthand set, 2026-12-24); the look-alikes must not match.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
const require = createRequire(import.meta.url), at = (f) => new URL(".." + f, import.meta.url);
globalThis.window = globalThis;
globalThis.fetch = async (p) => ({ ok: existsSync(at(p)), json: async () => JSON.parse(readFileSync(at(p), "utf8")) });
const CARDS = window.SMD_MAIK_CARDS = require("../maik-cards.js"); window.SMD_MAIK_RAG = { TOPK: 3 };
// The app's own drug list: both guards below ask it, so a test without it proves nothing about the phone.
const doc = { addEventListener() {}, getElementById: () => null, readyState: "loading" };
window.MEDDRUGS = { _list: Function("return [" + readFileSync(at("/drugs.js"), "utf8").match(/\{ cat:"[^\n]*generic:"[^\n]*\}/g).join(",\n") + "]")() };
new Function("window", "document", readFileSync(at("/drug-lexicon.js"), "utf8"))(window, doc);
new Function("window", "module", readFileSync(at("/drug-link.js"), "utf8"))(window, undefined);
const src = readFileSync(at("/maik-local.js"), "utf8");
new Function("window", "document", src)(window, doc);
const L = window.SMD_MAIK_LOCAL, P = await L.loadProtocols(); await CARDS.answer("dengue", [], () => false);
const page = (q) => (L.chatProtocol({ question: q, asked: q, history: [] }, P) || {}).id || "";
const ask = async (q) => ((await L.answer({ question: q, asked: q, history: [] }, { pack: "maik-lite" }).catch(() => null)) || {}).text || "";

test("an emergency typed as findings finds its page", () => {
  for (const [id, q] of [["acute-aortic-syndrome","45m sudden tearing chest pain to back, bp diff in arms"],
    ["acute-ischaemic-stroke","65m slurred speech right weakness 1 hour"],
    ["postpartum-haemorrhage","35f heavy bleeding after delivery, uterus soft"],
    ["opioid-overdose","ate unknown tablets, drowsy, pinpoint pupils"],
    ["kerosene-and-hydrocarbon-ingestion","drank kerosene 3 yr old"],
    ["septic-arthritis","swollen painful knee fever cant move"],
    ["testicular-torsion","testis pain sudden 14 yr boy"],
    ["acute-appendicitis","right iliac fossa pain vomiting 20m"],
    ["acute-angle-closure-glaucoma","painful red eye halos vomiting"],
    ["malaria","fever chills every 48 hrs"],
    ["pulmonary-tuberculosis","cough 3 weeks night sweat weight loss"],
    ["anaemia-in-pregnancy","hb 5.2 pregnant 30 wks"],
    ["hanging-and-strangulation","hanging brought gasping"],
    ["acute-heart-failure","SpO2 82 pink frothy sputum bp 210/120"],
    ["acute-urinary-retention","unable to pass urine 70m distended bladder"],
    ["trauma-primary-survey","stab chest tracheal shift absent breath sounds"],
    ["sjs-ten","rash mucosa blister after carbamazepine"],
    ["self-harm-and-suicide-risk","suicidal patient wants to leave"],
    ["abdominal-trauma","25m rta, bp 80/50, distended abdomen"]]) assert.equal(page(q), id, q);
});
test("a look-alike does not", () => {
  for (const [q, id] of [["farmer drowsy, pinpoint pupils, salivation, sweating", "opioid-overdose"],
    ["pontine bleed, pinpoint pupils, unconscious", "opioid-overdose"],
    ["22f right iliac fossa pain vomiting", "acute-appendicitis"],
    ["fever chills, on dialysis catheter", "malaria"],
    ["slurred speech right weakness 1 hour, fully recovered", "acute-ischaemic-stroke"],
    ["slurred speech and left weakness, sugar 40", "acute-ischaemic-stroke"],
    ["6 yr boy slurred speech right weakness 2 hours", "acute-ischaemic-stroke"],
    ["swollen painful knee, known gout, fever, cant walk", "septic-arthritis"],
    ["testicular pain 3 weeks", "testicular-torsion"],
    ["pink frothy sputum after drowning", "acute-heart-failure"],
    ["IV bag hanging, found empty", "hanging-and-strangulation"],
    ["suicidal, consumed 20 tablets of paracetamol", "self-harm-and-suicide-risk"],
    ["chest pain, no tearing, bp same in both arms", "acute-aortic-syndrome"],
    ["hba1c 5.2 pregnant", "anaemia-in-pregnancy"],
    ["pregnant 30 wks hb 6 bleeding heavily", "anaemia-in-pregnancy"],
    ["cataract surgery halos in both eyes painless", "acute-angle-closure-glaucoma"],
    ["period heavy bleeding, uterus bulky", "postpartum-haemorrhage"]]) assert.notEqual(page(q), id, q);
});
test("two emergencies in one line: the words do not decide", () => {
  assert.equal(page("slurred speech right weakness 1 hour, tearing chest pain to back"), "");
});
test("these open on the page's own first steps, without the model", async () => {
  assert.match(await ask("ate unknown tablets, drowsy, pinpoint pupils"), /naloxone[\s\S]*\n- Stimulate, open the airway/);
  assert.match(await ask("stab chest tracheal shift absent breath sounds"), /Tension pneumothorax[^\n]*decompress before imaging/);
  assert.match(await ask("68M tearing chest pain, ECG looks ischaemic. Thrombolyse now?"), /^\*\*No\. Do not give it until aortic dissection is excluded/);
});

// Second set: 25 of 50 reached no page and four reached the wrong one (amlodipine overdose, cola urine, black perineum, a wheezy baby).
test("the second shorthand set finds its pages, and the four wrong pages are corrected", () => {
  for (const [id, q] of [
    ["fever-in-under-5s", "3 month baby fever 39 poor feeding"],
    ["intussusception", "8 month old crying episodes currant jelly stool"],
    ["infantile-pyloric-stenosis", "5 week baby projectile vomiting after feeds"],
    ["neonatal-resuscitation", "newborn not crying at birth"],
    ["meningitis-in-children", "child rash purpura fever drowsy"],
    ["nephrotic-syndrome-in-children", "6 yr old face swelling frothy urine"],
    ["post-streptococcal-glomerulonephritis", "10 yr boy cola urine puffy face after sore throat"],
    ["bronchiolitis-india", "baby 9 months cough wheeze spo2 88"],
    ["corrosive-ingestion", "drank bleach"],
    ["beta-blocker-and-calcium-blocker-overdose", "took 20 amlodipine tablets, hr 40 bp 70/40"],
    ["paraquat-poisoning", "paraquat ingestion"],
    ["methanol-poisoning", "methanol drinking blurred vision"],
    ["carbon-monoxide-poisoning", "carbon monoxide gas geyser found unconscious"],
    ["poisoning-general-approach", "sleeping tablets overdose gcs 6"],
    ["ectopic-pregnancy", "9 weeks pregnant severe one sided pain bleeding"],
    ["placenta-praevia-and-abruption", "36 weeks painless bleeding"],
    ["preterm-labour", "32 weeks leaking fluid pv"],
    ["necrotising-soft-tissue-infection", "perianal abscess fever diabetic black skin perineum"],
    ["acute-compartment-syndrome", "leg pain out of proportion after cast tight"],
    ["hip-fracture", "hip pain elderly fall leg short externally rotated"],
    ["sudden-loss-of-vision", "flashes floaters curtain vision"],
    ["sudden-loss-of-vision", "70f sudden painless loss of vision one eye"],
    ["epistaxis", "nose bleeding not stopping 65m on bp meds"],
    ["bppv-vertigo", "vertigo on turning in bed few seconds"],
    ["thyroid-storm", "thyroid swelling fever hr 160 agitated"],
    ["febrile-neutropenia", "wbc 200 fever neutropenia after chemo"],
    ["neonatal-sepsis", "5 day old baby not feeding, lethargic"]]) assert.equal(page(q), id, q);
});
test("their look-alikes stay where they were", () => {
  for (const [id, q] of [
    ["bronchiolitis-india", "6 yr old known asthma for 9 months, wheeze spo2 88"],
    ["bronchiolitis-india", "3 yr old cough wheeze spo2 88"],
    ["beta-blocker-and-calcium-blocker-overdose", "70m on atenolol 50 mg, hr 40 bp 90/60"],
    ["beta-blocker-and-calcium-blocker-overdose", "took his morning metoprolol, hr 42, dizzy"],
    ["post-streptococcal-glomerulonephritis", "sore throat fever 8 yr, no dark urine"],
    ["post-streptococcal-glomerulonephritis", "19m cola urine 2d after sore throat, creatinine rising fast"],
    ["post-streptococcal-glomerulonephritis", "9 yr boy cola urine 2 days after sore throat"],
    ["necrotising-soft-tissue-infection", "perianal abscess, pain and fever"],
    ["carbon-monoxide-poisoning", "paracetamol overdose activated charcoal dose, found drowsy"],
    ["placenta-praevia-and-abruption", "32 weeks pregnant gum bleeding, platelets 40000"],
    ["preterm-labour", "back pain 30 weeks after fracture"],
    ["sudden-loss-of-vision", "bp 220/130 sudden blurred vision headache"],
    ["epistaxis", "dengue platelets 12000 nose bleed"],
    ["bppv-vertigo", "vertigo, slurred speech, turning in bed for seconds"],
    ["febrile-neutropenia", "breast cancer on chemo, fever, wbc 9000"],
    ["thyroid-storm", "thyroid swelling no fever hr 80"],
    ["infantile-pyloric-stenosis", "3 week baby projectile green vomiting"],
    ["meningitis-in-children", "dengue child fever petechiae vomiting"],
    ["hip-fracture", "fell, wrist pain, short finger"],
    ["ectopic-pregnancy", "9 weeks pregnant, live fetus on scan, severe one sided pain"],
    ["fever-in-under-5s", "2 yr old fever fit lasted 3 min"],
    ["neonatal-sepsis", "5 day old bilirubin 18 not feeding"],
    ["corrosive-ingestion", "tranexamic acid tablets swallowed"],
    ["methanol-poisoning", "local alcohol hand rub for scrub"],
    ["acute-compartment-syndrome", "cellulitis leg, pain out of proportion, bullae, crepitus after tight bandage fracture"]]) assert.notEqual(page(q), id, q);
});
test("black skin at the perineum opens the necrotising infection page, not a lecture on abscesses", async () => {
  assert.match(await ask("perianal abscess fever diabetic black skin perineum"), /^\*\*From the StewardMD protocol: Necrotising soft tissue infection/);
});

// Hinglish and misspelt questions: 30 of 36 reached no page (2026-12-24). They are read again in plain English only when the typed words reach none.
const read = (q) => L.readable({ question: q, asked: q, history: [] }, P);
test("a Hinglish or misspelt question finds its page", () => {
  for (const [id, q] of [
    ["snakebite-envenomation", "saanp ne kata, aankh nahi khul rahi"],
    ["rabies-post-exposure-prophylaxis", "kutte ne kata khoon aa raha"],
    ["febrile-seizure-india", "baccha 2 saal ka bukhar jhatke aa rahe"],
    ["postpartum-haemorrhage", "delivery ke baad bahut bleeding ho rahi"],
    ["organophosphate-poisoning", "keetnashak pi liya, muh se jhaag, pasina"],
    ["scorpion-sting", "bichhu ne kata baccha pasina thanda"],
    ["paediatric-dehydration-diarrhoea-india", "dast ulti 1 saal ka baccha aankhe dhasi hui"],
    ["acute-heart-failure", "saans phool rahi, pair me sujan, let nahi pata"],
    ["acute-ischaemic-stroke", "achanak right side kamzori, bol nahi pa raha 1 ghanta"],
    ["acute-pharyngitis", "gala dard bukhar 3 din"],
    ["acute-appendicitis", "pet me right side neeche dard ulti 20m"],
    ["burns-initial-management", "jal gaya 30%, 60 kg fluid kitna"],
    ["acute-urinary-retention", "peshab nahi aa raha 70 saal pet phula"],
    ["epistaxis", "naak se khoon band nahi ho raha"],
    ["hypertensive-emergency", "bp 210/120 sir dard ulti dhundhla"],
    ["status-epilepticus", "siezure since 10 min adult"],
    ["anaphylaxis", "anaphylaxsis after ceftriaxone inj"],
    ["diabetic-ketoacidosis", "diabetc ketoacidosis k 3.0"],
    ["hyperkalaemia", "hyperkalmia ecg changes"],
    ["community-acquired-pneumonia", "pnemonia curb 3 which abx"],
    ["acute-ischaemic-stroke", "strok 2 hrs thrombolysis dose"],
    ["acute-asthma-adult", "asthama attack spo2 85"],
    ["pulmonary-embolism", "pulmnary embolism hypotension"],
    ["acute-bacterial-meningitis", "meningitys empirical treatment"],
    ["malaria", "malria falciparum severe"],
    ["pre-eclampsia-eclampsia", "pre eclamsia bp 170/110"],
    ["status-epilepticus", "status epileptcus second line"],
    ["sepsis-septic-shock", "sepis lactate 5"],
    ["hypoglycaemia", "hypoglycmia unconscious"]]) assert.equal((L.chatProtocol(read(q), P) || {}).id, id, q);
});
test("ordinary words are never rewritten, and nahi means no", () => {
  for (const q of ["lightning strike, unconscious", "pet scan shows node, sir please advise", "tell me a joke", "sepsis lactate 5", "stroke 2 hrs thrombolysis dose", "hypenatremia plan", "endometrium thickness 14 mm postmenopausal", "chronic bronchitic with fever"]) assert.equal(read(q).typed, undefined, q);
  assert.notEqual((L.chatProtocol(read("bukhar nahi hai, baccha 2 saal ka, jhatke aa rahe"), P) || {}).id, "febrile-seizure-india");
  assert.equal(page("Child with known Dravet syndrome, febrile seizure hua. Phenytoin de dun?"), "", "sodium channel blockers can worsen Dravet; the simple febrile seizure page does not say so");
  assert.notEqual((L.chatProtocol(read("dard nahi ja raha, pair me sujan"), P) || {}).id, "acute-heart-failure");
});
test("a Hinglish emergency opens the page's first steps", async () => {
  assert.match(await ask("saanp ne kata, aankh nahi khul rahi"), /antivenom \(ASV\)/);
});
test("a follow-up keeps the patient, a new subject does not", () => {
  const next = (a, b) => (L.chatProtocol(L.readable({ question: b, asked: b, history: [{ q: a, a: "" }] }, P), P) || {}).id || "";
  assert.equal(next("saanp ne kata, aankh nahi khul rahi", "ASV kitna?"), "snakebite-envenomation");
  assert.equal(next("strok 2 hrs right side weak", "bp 200/110 ab kya kare"), "acute-ischaemic-stroke");
  assert.equal(next("keetnashak pi liya, muh se jhaag, pasina", "atropine kitna de"), "organophosphate-poisoning");
  assert.equal(next("saanp ne kata, aankh nahi khul rahi", "what is the dose of paracetamol for fever in adults"), "");
});

test("everyday clinic questions find their page", () => {
  for (const [id, q] of [
    ["hypothyroidism", "50f tsh 12 what to do"],
    ["dyslipidaemia-management-india", "ldl 190 38m"],
    ["gastro-oesophageal-reflux-disease", "heartburn 2 months ppi how long"],
    ["osteoarthritis", "knee pain 60f xray narrowing"],
    ["scabies", "itching at night whole family"],
    ["sexually-transmitted-infections", "24m penile discharge burning"],
    ["heavy-menstrual-bleeding", "periods heavy 40f hb 8"],
    ["primary-dysmenorrhoea", "painful periods 19f"],
    ["renal-colic-and-kidney-stones", "kidney stone 5 mm ureter"],
    ["benign-prostatic-hyperplasia", "prostate 65m weak stream"],
    ["pulmonary-tuberculosis", "cough 3 weeks no fever"],
    ["chronic-cough", "dry cough 3 months nonsmoker"],
    ["allergic-rhinitis", "sneezing runny nose dust allergy"],
    ["acute-otitis-media", "ear pain child fever"],
    ["acute-conjunctivitis", "red eye sticky discharge"],
    ["vitamin-d-deficiency", "vitamin d 9"],
    ["vitamin-b12-and-folate-deficiency", "b12 120 tingling feet"],
    ["chronic-hepatitis-b", "hbsag positive incidentally"],
    ["generalised-anxiety-disorder", "anxiety worry all day"],
    ["depression-adult", "low mood 2 months not sleeping"],
    ["smoking-and-tobacco-cessation", "smoking want to quit"],
    ["alcohol-withdrawal", "alcohol tremor last drink yesterday"]]) assert.equal(page(q), id, q);
});
test("their look-alikes do not; thrush is not sent to the sexually transmitted infections page", () => {
  for (const [id, q] of [
    ["hypothyroidism", "tsh 6 pregnant 10 weeks"],
    ["hypothyroidism", "tsh 2.4 tired"],
    ["acute-gout", "uric acid 9 no symptoms treat?"],
    ["gastro-oesophageal-reflux-disease", "55m heartburn, sweating, left arm pain"],
    ["osteoarthritis", "knee pain 60f hot swollen fever narrowing"],
    ["sexually-transmitted-infections", "pregnant white discharge itching"],
    ["sexually-transmitted-infections", "ear foul discharge itching"],
    ["heavy-menstrual-bleeding", "heavy bleeding postmenopausal 60f"],
    ["primary-dysmenorrhoea", "painful periods 34f getting worse"],
    ["benign-prostatic-hyperplasia", "70m weak stream now not passing urine"],
    ["pulmonary-tuberculosis", "cough 3 weeks, cbnaat negative"],
    ["chronic-cough", "cough 4 months, sputum, fever"],
    ["acute-conjunctivitis", "red eye discharge blurred vision contact lens"],
    ["acute-conjunctivitis", "newborn day 3 red eyes discharge"],
    ["vitamin-d-deficiency", "vitamin d 60000 iu weekly for 8 weeks"],
    ["vitamin-b12-and-folate-deficiency", "b12 injection 1000 mcg dose"],
    ["chronic-hepatitis-b", "hbsag positive pregnant 30 weeks"],
    ["chronic-hepatitis-b", "hbsag positive, jaundice, inr 2.5"],
    ["generalised-anxiety-disorder", "anxious all day, tremor, hr 120, thyroid swelling"],
    ["depression-adult", "low mood 3 weeks after delivery"],
    ["depression-adult", "depressed 2 months wants to die"],
    ["smoking-and-tobacco-cessation", "smoker cough haemoptysis stopped smoking"],
    ["alcohol-withdrawal", "alcoholic, ascites, confused, flapping tremor since 2 days"],
    ["sexually-transmitted-infections", "white discharge itching 28f"],
    ["sexually-transmitted-infections", "white discharge, itching, vaginal thrush"]]) assert.notEqual(page(q), id, q);
});
// From scripts/maik-proto-cases.txt: each of these opened another illness's page.
test("wrong pages found with the project's own answer key stay corrected", () => {
  for (const [id, q] of [
    ["acute-liver-failure", "jaundice 1 week now confused, inr 4, no past liver disease"],
    ["acute-severe-ulcerative-colitis", "ulcerative colitis patient passing blood 10 times a day, fever, tachycardia, admit and which steroid"],
    ["aluminium-phosphide-poisoning", "sulphas tablet poisoning 1 hour ago, acidosis"],
    ["anaphylaxis", "bee sting then breathless and rash all over"],
    ["aortic-stenosis", "75m syncope on exertion, ejection systolic murmur to neck"],
    ["ards-lung-protective-ventilation", "severe pneumonia on ventilator, plateau 34, prone"],
    ["guillain-barre-syndrome", "weakness climbing from feet after diarrhoea, reflexes gone"],
    ["hepatic-encephalopathy", "liver patient confused after constipation"],
    ["myxoedema-coma", "puffy face, comatose, sodium 120, tsh 80"],
    ["paediatric-septic-shock", "3 yr fever, cold hands, cap refill 5 sec, drowsy, bolus"],
    ["pleural-infection-empyema", "pneumonia with effusion, pus on tap, ph 7.0, drain"],
    ["pulmonary-embolism", "pleuritic chest pain and haemoptysis, swollen calf"],
    ["renal-colic-and-kidney-stones", "loin to groin pain in waves, blood in urine, stone 6 mm"],
    ["thyroid-storm", "graves patient fever 40, hr 170, delirious"],
    ["thyroid-storm", "hyperthyroid after surgery, agitated, vomiting, af"],
    ["tumour-lysis-syndrome", "after chemo, uric acid 15, potassium 6.5, low calcium, less urine"],
    ["corrosive-ingestion", "swallowed toilet cleaner, mouth ulcers, drooling"],
    ["anca-vasculitis", "nose crusting, haemoptysis, creatinine rising, c anca positive"],
    ["beta-blocker-and-calcium-blocker-overdose", "high dose insulin euglycaemia therapy for ccb poisoning"],
    ["breast-abscess", "breast lump hot and fluctuant, feeding mother, pus"],
    ["disseminated-intravascular-coagulation", "septic patient oozing from lines, platelets 40, low fibrinogen"],
    ["epididymo-orchitis", "scrotal pain slowly over 3 days, fever, burning urine"],
    ["epididymo-orchitis", "left testis painful since 4 days with fever and dysuria"],
    ["hanging-and-strangulation", "strangled by husband, hoarse voice, neck pain"],
    ["henoch-schonlein-purpura-iga-vasculitis", "palpable purpura with blood in urine, platelets normal"],
    ["infectious-mononucleosis", "teen sore throat, big neck glands, spleen felt, rash after amoxicillin"],
    ["mesenteric-ischaemia", "old af patient sudden severe belly pain, soft abdomen, lactate high"],
    ["mesenteric-ischaemia", "75m af severe abdominal pain, belly soft, lactate 6"],
    ["mucormycosis", "diabetic with black crust in nose, facial swelling, eye bulging"],
    ["mucormycosis", "after covid, palate black, amphotericin"],
    ["multiple-myeloma", "68m backache, hb 8, creatinine 2.4, esr 120, punched out lesions"],
    ["myocarditis", "young man chest pain after viral fever, troponin high, normal coronaries"],
    ["myocarditis", "22m viral fever last week, now chest pain, troponin raised, angiogram normal"],
    ["neonatal-seizures", "day 2 baby fits after birth asphyxia, phenobarbitone load"],
    ["orbital-cellulitis", "sinusitis then eye pushed out, double vision"],
    ["refeeding-syndrome", "malnourished, ng feeds begun, now weak and low potassium"]]) assert.equal(page(q), id, q);
});
test("a normal sign or a drug side effect does not move the page", () => {
  assert.notEqual(page("bee sting, hives, wheeze absent"), "anaphylaxis");
  assert.equal(page("ldl 160 on statin, muscle pain, ck 3000. start again?"), "");
  assert.notEqual(page("farmer, painless black eschar on the forearm"), "mucormycosis");
});
test("the word hit is not HIT", () => {
  assert.equal(page("bike handle hit belly, bp falling, fast scan free fluid"), "abdominal-trauma");
  assert.notEqual(page("farmer, leaf hit eye, white spot on cornea"), "heparin-induced-thrombocytopenia");
  assert.equal(page("platelets fell on day 7 of heparin, HIT suspected"), "heparin-induced-thrombocytopenia");
});
test("a pasted abstract is not a bedside line", () => {
  assert.equal(page("Context: lower limbs are elevated for prolonged periods of time. " + "We studied perfusion in patients. ".repeat(14)), "");
});

// Two sets of 40 written before the code was run on them (2026-12-24). First run: 32 and 25 right, one wrong page; the old code 18 and 19.
const either = (a, b) => assert.equal(a.replace(/-(india|international)$/, ""), b.replace(/-(india|international)$/, ""));
test("eighty more questions, mixed: each finds its page", () => {
  for (const [id, q] of [
    ["acute-ischaemic-stroke", "72f woke up with left face droop and left arm weakness, 3 hrs"],
    ["acute-aortic-syndrome", "58m htn ripping interscapular pain, unequal pulses"],
    ["subarachnoid-haemorrhage", "thunderclap headache neck stiffness 40f"],
    ["postpartum-haemorrhage", "soaked 4 pads in 1 hr after normal delivery uterus boggy"],
    ["placenta-praevia-and-abruption", "34 weeks bleeding pv hard tender abdomen"],
    ["ectopic-pregnancy", "upt positive, 7 weeks, severe left iliac pain, dizzy"],
    ["neonatal-sepsis", "10 day old baby refusing feeds temp 38.5"],
    ["bronchiolitis-india", "5 month old baby cold then fast breathing wheeze"],
    ["croup", "2 yr barking cough at night stridor"],
    ["intussusception", "10 month old, on and off crying drawing legs up, blood in stool"],
    ["febrile-seizure-india", "18 month old with fever had fits for 2 min, playing now"],
    ["diabetic-ketoacidosis", "19f vomiting, sugar 480, ketones large, bicarb 8"],
    ["hyperosmolar-hyperglycaemic-state", "78m drowsy sugar 850 no ketones"],
    ["hypoglycaemia", "on glimepiride found sweating confused sugar 40"],
    ["adrenal-crisis", "on prednisolone 2 yrs stopped suddenly, vomiting, bp 70/40"],
    ["hyperkalaemia", "dialysis missed, k 7.2, broad qrs"],
    ["paracetamol-overdose", "swallowed 30 crocin tablets 6 hours ago"],
    ["organophosphate-poisoning", "drank insecticide, pinpoint pupils, frothing, hr 50"],
    ["opioid-overdose", "heroin user unresponsive rr 6 pinpoint pupils"],
    ["carbon-monoxide-poisoning", "couple found unconscious in bathroom with gas geyser on"],
    ["snakebite-envenomation", "saap ne kaata pair me, khoon nahi ruk raha"],
    ["scorpion-sting", "child stung by scorpion, sweating, cold hands"],
    ["heat-stroke", "labourer collapsed in sun, temp 41.5, confused"],
    ["testicular-torsion", "16 yr sudden severe scrotal pain 3 hours vomiting"],
    ["acute-appendicitis", "17m pain started umbilicus now right iliac fossa, fever, vomiting"],
    ["acute-urinary-retention", "68m cannot pass urine since morning, bladder palpable"],
    ["acute-angle-closure-glaucoma", "60f severe eye pain headache vomiting sees haloes"],
    ["sudden-loss-of-vision", "sudden painless blindness right eye 65m"],
    ["septic-arthritis", "55m diabetic right knee hot swollen fever unable to bend"],
    ["hip-fracture", "80f slipped in bathroom, leg shortened and externally rotated"],
    ["scabies", "whole family itching at night, burrows between fingers"],
    ["hypothyroidism", "weight gain tired tsh 18"],
    ["vitamin-d-deficiency", "body ache vit d 7"],
    ["renal-colic-and-kidney-stones", "ureteric calculus 6 mm severe pain"],
    ["alcohol-withdrawal", "chronic alcoholic stopped 2 days ago shaking sweating seeing insects"],
    ["acute-conjunctivitis", "both eyes red with yellow discharge lids stuck in morning"],
    ["chronic-hepatitis-b", "hbsag reactive on blood donation screening"],
    ["benign-prostatic-hyperplasia", "70m nocturia poor stream enlarged prostate"],
    ["malaria", "fever with rigors alternate days, spleen palpable"],
    ["sepsis-septic-shock", "feverish, bp 80/50 not improving after 2 l fluid, lactate 5"],
    ["stemi", "50m crushing chest pain 40 min st elevation v1-v4"],
    ["acute-heart-failure", "cant lie flat, both feet swollen, crackles at bases 66f"],
    ["pulmonary-embolism", "sudden breathless day 7 after hip surgery, spo2 84, clear chest"],
    ["spontaneous-pneumothorax", "tall thin 21m sudden chest pain and breathless, no breath sounds left"],
    ["acute-asthma-adult", "asthmatic cannot complete sentences, wheeze, spo2 90"],
    ["copd-exacerbation", "copd patient more sputum green and breathless"],
    ["anaphylaxis", "ate prawns, lips swollen, wheeze, bp 80/40"],
    ["status-epilepticus", "convulsing 15 min not stopping adult"],
    ["acute-bacterial-meningitis", "25m fever severe headache neck rigidity vomiting"],
    ["upper-gi-bleeding-nonvariceal", "black tarry stools on painkillers 60m"],
    ["acute-pancreatitis", "epigastric pain radiating to back, lipase 1200"],
    ["acute-cholecystitis-cholangitis", "right upper abdomen pain fever jaundice"],
    ["intestinal-obstruction", "abdomen distended not passing gas or stool vomiting"],
    ["acute-kidney-injury", "creatinine 1 to 3.4 in 2 days, urine less"],
    ["rhabdomyolysis", "cola urine after heavy gym, ck 40000"],
    ["thyroid-storm", "graves off tablets, temp 40, pulse 160, delirious"],
    ["hypercalcaemia", "calcium 14.2 confused constipated"],
    ["tetanus", "lock jaw and spasms after foot injury"],
    ["rabies-post-exposure-prophylaxis", "stray dog bit my patient on leg, bleeding"],
    ["dengue", "fever 4 days retro orbital pain platelets 60000 ns1 positive"],
    ["enteric-fever", "10 din se bukhar, pet dard, coated tongue"],
    ["infantile-pyloric-stenosis", "4 week old boy forceful vomiting after every feed, hungry"],
    ["neonatal-jaundice", "2 day old yellow, bilirubin 14"],
    ["paediatric-dehydration-diarrhoea-india", "bacche ko dast, aankhe dhasi, pesab kam"],
    ["childhood-pneumonia", "3 yr fever cough rr 55 chest indrawing"],
    ["nephrotic-syndrome-in-children", "4 yr boy puffy eyes, urine protein 4+"],
    ["measles", "child fever cough red eyes rash started from face"],
    ["pre-eclampsia-eclampsia", "37 weeks fits bp 180/110"],
    ["lactational-mastitis", "breastfeeding mother, painful red breast, fever"],
    ["orbital-cellulitis", "child eyelid swollen, eye bulging, painful eye movements, fever"],
    ["epistaxis", "naak se khoon aa raha 60 saal"],
    ["bppv-vertigo", "room spins for few seconds when rolling over in bed"],
    ["acute-gout", "big toe red swollen very painful since night"],
    ["low-back-pain-sciatica", "back pain shooting down left leg"],
    ["migraine-prevention", "migraine 8 days a month want to prevent"],
    ["iron-deficiency-anaemia", "tired pale hb 7 ferritin 5"],
    ["gestational-diabetes", "28 weeks ogtt 2 hr 168"],
    ["panic-disorder", "sudden episodes of fear, palpitations, thinks dying, ecg normal"],
    ["psoriasis", "silvery scaly plaques elbows and knees"],
    ["herpes-zoster", "painful blisters one side chest 65m"]]) either((L.chatProtocol(read(q), P) || {}).id || "(none) " + q, id);
});
test("a high CK alone is not muscle breakdown, an injured eye is not an infection", () => {
  assert.notEqual(page("cannot climb stairs or comb hair, ck 5000"), "rhabdomyolysis");
  assert.notEqual(page("2 days after trauma, proptosis and pain, bruise on the eye"), "orbital-cellulitis");
});

test("a suspected illness opens on its first step, not on treatment doses", async () => {
  const tb = await ask("cough 3 weeks no fever"); assert.match(tb, /^\*\*Cough beyond 2 weeks: test for tuberculosis first/); assert.doesNotMatch(tb, /HRZE|isoniazid/i);
  const hb = await ask("hbsag positive incidentally"); assert.match(hb, /work it up before treating/); assert.doesNotMatch(hb, /300 mg/);
  assert.match(await ask("low mood 2 months not sleeping"), /^\*\*Ask directly about suicidal thoughts first/);
});
test("a clinic problem does not open on the page's urgent lines", async () => {
  assert.doesNotMatch(await ask("prostate 65m weak stream"), /\n- Catheterise/);
  assert.match(await ask("vitamin d 9"), /300,000 IU orally over 6 to 10 weeks/);
});
