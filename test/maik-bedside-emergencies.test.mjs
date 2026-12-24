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
