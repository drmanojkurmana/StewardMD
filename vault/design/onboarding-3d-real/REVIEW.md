# Doctor sign-off checklist

## URGENT: live app, not this prototype

**[ ] Vancomycin loading dose, infusion time.** `onboard-demos.js`, `vancHours()` and the `t_dosecalc` screen. Code changed 2026-12-27 on the owner's word ("A", 10 mg a minute or less). Live only after merge and a phone update. Still needs a doctor's signature below.

- **Before:** 1 hour per gram, about 17 mg a minute. For 95 kg the screen said 2500 mg "Over at least 2.5 hours".
- **Now:** dose divided by 600 mg an hour (10 mg a minute), rounded up to the half hour, never under 1 hour. For 95 kg it says "Over at least 4.5 hours". For the 3 g maximum, 5 hours.
- **Check:** `test/onboard-demos.test.mjs` runs every weight on the slider, 40 to 140 kg. None is faster than 10 mg a minute.
- **On screen, source line:** now adds "Infusion time: FDA label, 10 mg/min or less, at least 60 minutes".
- **Sources:** [vancomycin injection label, DailyMed, section 2.1](https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=99e523d8-9bde-43cb-8434-497015e5dcbd): "over 60 minutes or greater"; "10 mg/min or less is associated with fewer infusion-related adverse reactions".
  [2020 consensus](https://pmc.ncbi.nlm.nih.gov/articles/PMC7358040) supports the dose; no infusion time was found in it. Both were read by machine from stored copies; please open them.
- The new intro shows no infusion time and must not until a doctor signs one here.

Correct time or rate: ____________________  Name: ____________________  Reg. no.: ____________  Date: __________

---

## How to use this list

Highest clinical risk first. Tick a line only if you would teach it to a junior. Write the correction beside it if not.

- **UNCHECKED** means nobody has compared it with a source. It is AI-drafted teaching.
- **Search** means a search extract of the source agreed. The full pages were blocked from the build machine, so nobody has read them in full.
- **App** means it matches the app's own files. **Sum** means the arithmetic was recalculated.

**Nothing below has been signed.** 36 of the 54 examples have new wording. Lines from the live onboarding are marked "live".

## 1. Doses and emergencies

- [ ] **Guides, anaphylaxis in an adult.** Order: remove the trigger, call for help, lie flat; adrenaline 0.5 mg IM, outer thigh; high flow oxygen, monitoring;
  no better at 5 minutes, adrenaline again and IV fluids. Search: [Resuscitation Council UK 2021](https://www.resus.org.uk/sites/default/files/2021-04/Anaphylaxis%20algorithm%202021.pdf).
  **UNCHECKED:** "remove the trigger" was not in the extract.
- [ ] **Dose calculator, piperacillin-tazobactam (new example, 28 Dec 2026).** The app's own night-call patient: woman of 68, 60 kg, creatinine 2.1, clearance 24 mL/min
  (Cockcroft-Gault): 2.25 g IV every 6 hours. App: patient from `onboard-case.js`, bands and doses from `RENAL_DOSING` in `app.js`. Sum. **UNCHECKED** against a guideline.
- [ ] **ICU and Ward, noradrenaline.** 4 mg in 50 mL, 60 kg: 0.28 mcg/kg/min is 12.6 mL/hour. Sum. **UNCHECKED:** the slider range, 0.02 to 0.5 mcg/kg/min.
- [ ] **Insulin, DKA (live).** 0.1 units/kg/hour, 50 units in 50 mL saline. Search: [JBDS, March 2023](https://abcd.care/sites/abcd.care/files/site_uploads/JBDS_Guidelines_Current/JBDS_02_Single_page_pathway_March_2023.pdf).
- [ ] **Bedside dosing, starting ward insulin.** 0.4 units/kg/day, half basal, the rest over three meals; less in kidney disease, the elderly, poor intake.
  App: 0.3 to 0.5 units/kg/day and the split formula (`insulin-engine.js`, lines 341 and 373). **UNCHECKED** against a guideline.
- [ ] **Electrolytes, sodium (live).** From 118: up to 8 within limit, 10 the upper limit in 24 hours; keep to 8 if alcohol, malnutrition, low potassium or liver disease.
  Search: [US panel 2013](https://www.amjmed.com/article/S0002-9343(13)00605-0/fulltext), [Society for Endocrinology 2022](https://www.endocrinology.org/media/xhrhxhxm/emergency-management-of-severe-and-moderately-severely-symptomatic-hyponatraemia-in-adult-patients-2022.pdf).
  **UNCHECKED:** the European 2014 guideline named on screen, and "recheck sodium every 4 to 6 hours".
- [ ] **Neonatal, sugar rate.** 100 mL/kg/day of 10% dextrose is 6.9 mg/kg/min. Sum. No target is shown, because no source was found.
- [ ] **Syndromes, urine infections.** Cystitis: nitrofurantoin 5 days, or fosfomycin one 3 g dose; avoid ciprofloxacin where local resistance is over 10%.
  Pyelonephritis if admitted: IV ceftriaxone or an aminoglycoside, 7 to 14 days; carbapenem if ESBL risk; relieve obstruction. Prostatitis: fluoroquinolone or co-trimoxazole, acute 2 to 4 weeks.
  App: `dxmgmt.js`, line 466. **UNCHECKED:** the app applies the 10% rule to empiric treatment in general, not to cystitis by name.
- [ ] **Antibiogram.** E. coli in urine: ceftriaxone 31%, piperacillin-tazobactam 68%, meropenem 84%, nitrofurantoin 85%; 40 to 53 sources, 2011 to 2025. App: recomputed, exact match.
  "Nitrofurantoin is for the bladder only, never for sepsis." App: `dxmgmt.js`, line 466.
- [ ] **Ask MaiK.** CrCl 25 with urosepsis: nitrofurantoin does not reach useful blood levels. App: `dxmgmt.js`, line 466.
- [ ] **Code Blue (live).** Adrenaline 1 mg every 3 to 5 minutes, rhythm check every 2 minutes. **UNCHECKED** in this review.
- [ ] **Anaesthetica (live, wording shortened).** Plateau 30 or less, driving pressure 15 or less, 8 mL/kg or less. **UNCHECKED** in this review.
- [ ] **Psychē, agitated patient.** Make space, one calm voice, talk first. Search: [NICE NG10](https://www.nice.org.uk/guidance/ng10/chapter/recommendations).
  **UNCHECKED:** "check glucose, oxygen and drugs" and "medicines only if talking fails".
- [ ] **Scan Meds (live).** Warfarin with metronidazole is major; avoid, or cut warfarin and check INR in 3 to 5 days. **UNCHECKED** in this review.

## 2. Diagnosis, triage and treatment choice

- [ ] **MAiTRI.** Pus and fever on day 3 after surgery: come in now and tell the doctor. **UNCHECKED**
- [ ] **EndoVision.** Forrest IIa: raised vessel, no bleeding, high risk, usually treated by scope. Search: [ESGE 2021](https://thieme-connect.de/products/ejournals/html/10.1055/a-1369-5274),
  [table of Forrest classes](https://pmc.ncbi.nlm.nih.gov/articles/PMC10027415/table/goad011-T4) (IIa is a non-bleeding visible vessel; IIc is a flat pigmented spot).
  **UNCHECKED:** the word "raised", and the painted picture, repainted 2026-12-26 (stomach, opening, ulcer with a pale fibrin base, a red rim, and one raised dark red vessel that throws a shadow, no blood). Would an endoscopist grade this picture IIa?
- [ ] **Neûron.** Right face with forehead spared, right arm, word-finding trouble: left cortex, middle cerebral territory. **UNCHECKED**
  The brain is a real reference anatomy (BodyParts3D, adult male), seen from the left. After the answer (since 2026-12-27) the whole left inferior frontal gyrus and the whole left precentral gyrus light up. **UNCHECKED:** is that the right patch for these signs?
- [ ] **Start Case.** Prompts and first tests for chest pain, breathlessness and fever, including ECG within 10 minutes. **UNCHECKED**
- [ ] **Dx Patient.** Which findings count for lupus (malar rash, low platelets, blood in urine), endocarditis (new murmur, blood in urine), rheumatic fever (new murmur, sore throat), reactive arthritis (none of these). **UNCHECKED**
- [ ] **Calculators, CURB-65 (live).** 3 of 5 is severe: admit, assess for ICU. **UNCHECKED** in this review.
- [ ] **ONCQIS, colon cancer.** I: surgery, follow-up. II: surgery, discuss chemotherapy if high risk, MMR. III: surgery, adjuvant chemotherapy, MMR. IV: systemic treatment first for most, RAS, BRAF, MMR. **UNCHECKED**
- [ ] **OncoTree.** Order: colonoscopy and biopsy; CT chest, abdomen and pelvis; CEA and MMR; tumour board. **UNCHECKED**
- [ ] **Cancer Staging, colon.** T1 or T2 N0 is I; T3 or T4 N0 is II; N1 or N2 is III; M1 is IV. Search, in part: [AJCC 8](https://www.facs.org/media/vf4n5vzd/colorectal-8th-ed.pdf).
  **UNCHECKED:** T3 N0 as stage II. AJCC version 9 has been announced: please decide which edition to teach.
- [ ] **Tokós, CTG (live, one word changed).** Late: lowest after the contraction peak; "repetitive" is FIGO's word. Search: [FIGO 2015](https://pubmed.ncbi.nlm.nih.gov/26433401/).
- [ ] **Tokós, 3D monitor.** Same drawn trace as the question. Left transducer (green) is the ultrasound, right one (amber) the tocometer; the paper has the heart rate on the left and contractions on the right,
  newest at the slot; contractions read 8 at rest and 70 at the peak. **UNCHECKED:** is the machine drawn the way it is used?
- [ ] **Otós.** Weber to the right, bone louder than air on the right: right conductive loss. **UNCHECKED**
- [ ] **Colleagues.** New murmur with fever for 6 days: endocarditis? **UNCHECKED**

- [ ] **Ostéon, limb in danger (new 2026-12-27).** Taken from the app's own duty card "Pain out of proportion" (`osteon/duty.json`); wording shortened. App. **UNCHECKED** by an orthopaedic surgeon.
- [ ] **Bedside tools, breathing rate (new 2026-12-27).** Five taps, rate worked out from the four gaps, as the app's own counter does; "For a real patient, count a full minute." App: `shift-core.js`, a full count is 60 seconds.
- [ ] **Rooms and machines that a specialist will look at closely (new 2026-12-27).** Linear accelerator (couch, gantry, head, imaging arms), PET CT, proton gantry, CT, cath lab arm, operating and orthopaedic theatres, anaesthesia machine, delivery bed with leg supports, incubator, ICU bed space, eye and ENT rooms. Own designs with no maker's name. **UNCHECKED** by each department.
- [ ] **Pictures inside them (new 2026-12-27).** Coronary films in the cath lab (left and right, from BodyParts3D arteries, some branches end early because the atlas ends there), chest film, knee, pelvis and hand films, ear drum, inner ear, stomach ulcer,
  fetal heart paper, ventilator and monitor shapes, oxygen cylinder black with a white shoulder, nitrous oxide cylinder blue. **UNCHECKED**
- [ ] **Plain words for each tool (new 2026-12-27).** `PLAIN` in `src/data.js`, for example "KardiQ X: Learn ECG and echo". Does any promise more than the tool does? **UNCHECKED**

## 3. Example AI output (drawn pictures, no model was run)

- [ ] **FundX AI.** Exudates and a haemorrhage fit moderate retinopathy; close to the macula, check for oedema. **UNCHECKED**
- [ ] **ThoreX AI.** Hazy shadow, possible consolidation, right lower zone. **UNCHECKED:** the film is painted by code, not a patient film. A radiologist should judge the anatomy
  (frontal view, right side on the reader's left, right dome higher, heart under half the chest width) and whether the patch reads as consolidation.
- [ ] **KardiQ X AI.** Irregular, no clear P waves: pattern fits atrial fibrillation. **UNCHECKED**
- [ ] **SknX AI.** All five ABCDE signs: asymmetry, border, colour, diameter over 6 mm, evolving. The mole is drawn 8 mm wide and marked so; "This one is 8 mm wide, so it is over 6 mm. A smaller mole, or fewer signs, can still be melanoma."
  Search: [American Academy of Dermatology](https://www.aad.org/public/diseases/skin-cancer/abcdes-melanoma) (usually over 6 mm, can be smaller),
  [American Family Physician 2008](https://www.aafp.org/pubs/afp/issues/2008/1115/p1205.html) (one sign alone can be malignant).
  **UNCHECKED:** the mole is drawn by code, not a patient photo. Do its uneven network (redrawn 2026-12-26 as brown mesh round pale holes), dots, frayed edge and dark area look believable to a dermatologist?

## 4. Teaching facts

- [ ] **AnatoMotion.** Brachialis does most of elbow flexion; triceps lengthens. The 3D arm is a simplified model. **UNCHECKED**
- [ ] **KardiQ X.** Rate is 300 divided by large boxes. Sum. **UNCHECKED:** over 100 fast, under 60 slow.
- [ ] **KardiQ X, 3D heart.** Reference anatomy (BodyParts3D, adult male), seen from the front, patient's left on the reader's right. Labels closed: aorta, right atrium, right ventricle, pulmonary trunk,
  left auricle, left ventricle. Labels open (one frontal cut): aortic, tricuspid, pulmonary and mitral valve, right and left ventricle. The atria draw in first, the ventricles about 0.1 seconds later;
  a faster heart shortens both. The leaflets stay still. **UNCHECKED:** do the twelve labels point to the right structures, and may the beat be taught this way?
- [ ] **SknX 3D block.** Horny layer, epidermis with ridges, dermis with collagen, deep and upper vessels, curved hair follicle with the bulb in the deep dermis, oil gland opening into the canal, small muscle below it, coiled sweat gland with a duct to a pore, fat.
  Top layers are drawn thicker than life so they can be read. **UNCHECKED**
- [ ] **ResearchMD.** Sample size for one proportion: 6% margin needs 267. Sum.
- [ ] **SURGx, Ophthalmós, PrepNucleus, CliniX, Drugs, Search ICD, Dictate, OPD Queue, FollowCare (live).** Wording reused from the live onboarding. **UNCHECKED** in this review.

- [ ] **Swarm stories (live wording, 49 tools).** Reused word for word from `onboard-tales.js` and `onboard-story.js`, each with one sourced figure (for example 47% of maternal deaths from haemorrhage; medical students read ECGs right 42% of the time;
  imipenem still works on 45% of Klebsiella, 2020). **UNCHECKED here:** are the figures and sources still right?

## 5. No clinical advice

- [ ] **RadioAnatome.** Labels come from the app's atlas; left and right follow the app. App.
- [ ] **Scheme Search.** SG017A Rs 25,000, SG039A Rs 38,900, SE020. App: exact match with `central_pmjay_hbp2022.sql`.
- [ ] **AgentConnect, CME Credits, Documents, Hospital, NMC eLOGBook (live), Review content, Specialty Kits, Ward Sync.** Example names and numbers only. Ward Sync lists eight made-up patients by bed and diagnosis.

Signed off by: ____________________  Reg. no.: ____________  Date: __________
