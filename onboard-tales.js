/* StewardMD onboarding story library (onboard-tales.js). window.SMD_TALES. ES5, pure, node-exportable.
   Owner, 2026-12-04: "I want 171 story almost unique for each. One story per feature. Can reuse if it fits in."
   - SPEC: one story per specialty (56, the profile-setup.js list). Three scenes: the moment, the decision, the tools.
     Residents and consultants share the specialty story; the ROLE scene after it differs:
       resident    learn it on every case, log it, keep the thesis moving
       consultant  the patient after the ward: FollowCare and MAiTRI in your OPD
       clinic      the same problem in your clinic: the queue, the prescription, FollowCare
     So 56 x 3 roles = 168 different stories, plus student, intern and medical officer (onboard-story.js p_ tracks).
   - tools: the specialty's own ranked toolkit (onboard-persona.js uses it).
   - demo: the playable demo that fits this specialty, or null (the story then leads straight to the toolkit).
   - FEATURE: one story per Home tool (home.js act), played from the toolkit's Story buttons.
   Every patient is an example. AI tools are a second read: the doctor decides. No em-dash anywhere. */
(function (G) {
  "use strict";
  var NODE = typeof module !== "undefined" && module.exports && !(G && G.document);

  // [shape, line 1, line 2]
  var SPEC = {
    "Internal Medicine": { tools: ["antibiogram", "dosecalc", "syndromes", "kxlearn", "thorex", "calculators", "retinalscan"], demo: "case",
      s: [["wave", "<em>3:12 AM.</em> Ward 4, bed 14.", "Fever 39.2, BP 92/58, pulse 112."], ["bug", "Probably the urine.", "Which antibiotic, at what dose for her kidneys?"], ["pill", "Your hospital's antibiogram,", "and the dose for her creatinine clearance."]] },
    "General Surgery": { tools: ["surgx", "dictate", "antibiogram", "docs", "calculators"], demo: "surgeon",
      s: [["scalpel", "<em>10:40 AM.</em> OT 2.", "Laparoscopic appendicectomy."], ["clipboard", "The time-out. The prophylaxis.", "The OT note, before the next case."], ["mic", "SURGx keeps the checklist.", "Speak the note; MaiK writes it."]] },
    "Paediatrics": { tools: ["neo", "dosecalc", "calculators", "electrolytes", "drugmenu"], demo: "paeds",
      s: [["baby", "A 14 kg child with fever.", "Paracetamol, by weight."], ["pill", "One dose.", "Two syrups on the shelf."], ["check", "The dose calculator does the mg and the mL,", "with the daily limit beside it."]] },
    "Obstetrics & Gynaecology": { tools: ["tokos", "dosecalc", "docs", "calculators", "drugmenu"], demo: "obg",
      s: [["ctg", "<em>1:05 AM.</em> Labour room.", "The CTG has changed."], ["baby", "Is this baby coping?", "And after the birth, is she bleeding?"], ["book", "Tokós teaches CTG on real patterns,", "and the doses you check in the labour room."]] },
    "Anaesthesiology": { tools: ["narke", "icu", "codeblue", "dosecalc", "electrolytes"], demo: "anaes",
      s: [["baby", "<em>9:40 AM.</em> OT 3.", "Spinal for an emergency caesarean."], ["lungs", "<em>2:10 PM.</em> ICU, bed 3.", "ARDS. Set the ventilator."], ["wave", "Anaesthetica teaches the drugs and the ventilator,", "Code Blue runs the arrest."]] },
    "Orthopaedics": { tools: ["surgx", "atlas", "dictate", "docs", "drugmenu"], demo: null,
      s: [["bone", "<em>11 PM.</em> Casualty.", "Fall from a bike. Closed fracture, shaft of femur."], ["clipboard", "Fixation tomorrow.", "Clot prophylaxis, consent, the implant checklist."], ["scalpel", "SURGx keeps the checklist and the OT note.", "RadioAnatome shows the anatomy on CT."]] },
    "Radiodiagnosis": { tools: ["atlas", "thorex", "kardiox", "askai", "guidelines"], demo: null,
      s: [["ribs", "The reporting room.", "A chest X-ray from casualty, marked urgent."], ["target", "A thin line at the right apex.", "Pneumothorax, or a skin fold?"], ["eye", "ThoreX AI gives a second read on the film.", "RadioAnatome maps anatomy on CT and MRI."]] },
    "Pathology": { tools: ["staging", "oncotree", "askai", "guidelines"], demo: null,
      s: [["flask", "A frozen section.", "The surgeon is waiting in OT."], ["target", "Margins, nodes, grade.", "The report decides the stage."], ["book", "Cancer Staging gives the TNM stage,", "MaiK answers with its sources."]] },
    "Microbiology": { tools: ["antibiogram", "syndromes", "askai", "guidelines"], demo: "case",
      s: [["flask", "A year of culture reports.", "Thousands of isolates."], ["bug", "Which drugs still work here?", "The wards need the answer, not a spreadsheet."], ["check", "The Antibiogram shows your local resistance.", "Syndromes turns it into a first choice."]] },
    "Pharmacology": { tools: ["interactions", "drugmenu", "dosecalc", "askai"], demo: null,
      s: [["pill", "A patient on nine medicines.", "One new prescription."], ["target", "Which pair interacts?", "And how bad is it?"], ["phone", "Scan Meds reads the strip by photo", "and checks every pair."]] },
    "Physiology": { tools: ["kxlearn", "kardia", "prep", "narke"], demo: null,
      s: [["crowd", "First year. 150 students.", "The cardiac cycle, again."], ["heart", "Pressure, volume, valves, sounds.", "On a blackboard, it stays abstract."], ["wave", "Learn ECG and Kardia turn it into traces they read,", "PrepNucleus checks they kept it."]] },
    "Anatomy": { tools: ["atlas", "prep", "clinix"], demo: null,
      s: [["book", "The dissection hall.", "Then the CT scanner, three years later."], ["ribs", "The same structures,", "sliced the other way."], ["eye", "RadioAnatome maps anatomy on CT and MRI,", "the way your students will meet it."]] },
    "Biochemistry": { tools: ["electrolytes", "calculators", "askai"], demo: null,
      s: [["drop", "Sodium 118. Potassium 6.4.", "Glucose 480."], ["target", "Which number do you call about first?", "And what is the anion gap?"], ["flask", "Electrolytes shows each correction with the working.", "Calculators hold the anion gap."]] },
    "Forensic Medicine": { tools: ["docs", "dictate", "askai"], demo: null,
      s: [["clipboard", "<em>Midnight.</em> Casualty.", "A road accident. An MLC."], ["lock", "A wound certificate.", "Then a court date, two years later."], ["check", "Documents drafts the certificate.", "You check, you sign, you keep a copy."]] },
    "Community Medicine": { tools: ["govschemes", "guidelines", "askai", "calculators"], demo: null,
      s: [["crowd", "A PHC with 30,000 people.", "A family needs surgery in the city."], ["target", "Is it covered,", "and under which package?"], ["book", "Scheme Search finds the package codes and rates.", "Guides hold the programme protocols."]] },
    "Dermatology, Venereology & Leprosy": { tools: ["sknx", "drugmenu", "interactions", "docs"], demo: null,
      s: [["target", "OPD. Forty patients.", "A mole on the back has changed."], ["eye", "Watch it,", "or biopsy today?"], ["check", "SknX AI gives a second look at the lesion.", "You decide."]] },
    "Psychiatry": { tools: ["drugmenu", "interactions", "dosecalc", "askai"], demo: null,
      s: [["pill", "On lithium for six years.", "Now tremor, vomiting, confusion."], ["target", "Toxic? Which new drug raised the level?", "An NSAID, a diuretic, an ACE inhibitor?"], ["phone", "Scan Meds checks every pair on the strip.", "Drugs has every Indian brand."]] },
    "Otorhinolaryngology (ENT)": { tools: ["surgx", "dictate", "docs", "drugmenu"], demo: null,
      s: [["clipboard", "Monday OT list.", "Tympanoplasty, septoplasty, two tonsils."], ["scalpel", "Four consents. Four checklists.", "Four OT notes."], ["mic", "SURGx keeps the checklist.", "Speak each note; MaiK writes it."]] },
    "Ophthalmology": { tools: ["ophthalmos", "retinalscan", "drugmenu", "docs"], demo: "eye",
      s: [["eye", "A fundus photo from the OPD.", "What do you see?"], ["target", "Every lesion has a name.", "Together they make a grade."], ["check", "Ophthalmós teaches every eye image.", "FundX AI gives a second read."]] },
    "Respiratory Medicine": { tools: ["thorex", "narke", "drugmenu", "calculators"], demo: null,
      s: [["lungs", "62, a smoker,", "breathless on one flight of stairs."], ["ribs", "The chest X-ray is on your phone.", "COPD, or something more?"], ["eye", "ThoreX AI reads the film with you.", "Anaesthetica teaches the ventilator."]] },
    "Emergency Medicine": { tools: ["codeblue", "icu", "calculators", "dosecalc", "antibiogram"], demo: "case",
      s: [["ward", "Triage. Three arrive at once.", "One is not breathing."], ["heart", "Shock, adrenaline, every 3 to 5 minutes.", "Who is keeping time?"], ["wave", "Code Blue times the arrest,", "the shocks and the doses."]] },
    "Family Medicine": { tools: ["syndromes", "drugmenu", "followcare", "calculators", "dosecalc"], demo: "case",
      s: [["ward", "A village OPD.", "Fever, cough, sugar and BP, before lunch."], ["bug", "Which antibiotic, if any?", "And who comes back next week?"], ["pill", "Syndromes for the antibiotic, Drugs for the dose,", "FollowCare to bring them back."]] },
    "Geriatric Medicine": { tools: ["interactions", "dosecalc", "drugmenu", "calculators"], demo: "case",
      s: [["pill", "82, on eleven medicines.", "New confusion since last week."], ["target", "Which drug did it?", "And which dose is too high for her kidneys?"], ["phone", "Scan Meds checks the whole strip.", "The dose calculator adjusts for her kidneys."]] },
    "Hospital Administration": { tools: ["hospital", "docs", "queue", "govschemes"], demo: null,
      s: [["clipboard", "NABH audit in three weeks.", "Every ward, every form."], ["ward", "Consents, certificates,", "OPD, ICU and ward on one view?"], ["check", "Documents keeps the formats.", "Hospital puts OPD, ICU and ward together."]] },
    "Nuclear Medicine": { tools: ["guidelines", "askai", "calculators"], demo: null,
      s: [["target", "A thyroid scan.", "One hot nodule, the rest suppressed."], ["drop", "A toxic adenoma.", "Radioiodine next?"], ["book", "Guides hold the protocol.", "MaiK answers with its sources."]] },
    "Radiation Oncology": { tools: ["oncohome", "staging", "oncotree", "guidelines"], demo: null,
      s: [["target", "A planning CT.", "Carcinoma cervix."], ["clipboard", "The stage decides the fields", "and the brachytherapy."], ["book", "Cancer Staging gives the stage.", "ONCQIS holds the treatment pathway."]] },
    "Transfusion Medicine": { tools: ["guidelines", "askai", "calculators"], demo: null,
      s: [["drop", "A massive bleed in OT.", "Six units in an hour."], ["target", "Red cells, plasma, platelets.", "Is the ratio right?"], ["book", "Guides hold the massive transfusion protocol.", "MaiK answers with its sources."]] },
    "Sports Medicine": { tools: ["atlas", "guidelines", "askai"], demo: null,
      s: [["bone", "A footballer twisted his knee.", "Swollen within two hours."], ["target", "Blood in the joint.", "ACL?"], ["eye", "RadioAnatome shows the knee on MRI.", "Guides hold the rehab protocol."]] },
    "Palliative Medicine": { tools: ["dosecalc", "drugmenu", "guidelines", "followcare"], demo: null,
      s: [["drop", "Cancer pain, nine out of ten.", "On tramadol, still awake at night."], ["pill", "Time for morphine.", "How much, and what for breakthrough pain?"], ["book", "The dose calculator and Drugs,", "with the pain ladder in Guides."]] },
    "Cardiology": { tools: ["kardia", "kardiox", "kxlearn", "codeblue", "drugmenu", "calculators"], demo: null,
      s: [["heart", "<em>2:40 AM.</em> Chest pain, bed 6.", "The ECG is on your phone."], ["wave", "ST elevation in II, III and aVF.", "No cath lab tonight. Thrombolyse?"], ["target", "Kardia and Learn ECG teach the reads.", "KardiQ X AI gives a second read on the ECG."]] },
    "Neurology": { tools: ["guidelines", "calculators", "drugmenu", "askai"], demo: null,
      s: [["brain", "Right arm weak,", "since two hours ago."], ["target", "The window is four and a half hours.", "Thrombolyse, or not?"], ["book", "Guides hold the stroke protocol.", "MaiK answers with its sources."]] },
    "Nephrology": { tools: ["electrolytes", "dosecalc", "calculators", "drugmenu"], demo: null,
      s: [["kidney", "Potassium 6.8.", "Peaked T waves."], ["wave", "Dialysis is an hour away.", "What do you give now?"], ["drop", "Electrolytes gives the steps with the working.", "The dose calculator adjusts every drug for her GFR."]] },
    "Gastroenterology": { tools: ["guidelines", "syndromes", "calculators", "drugmenu"], demo: null,
      s: [["drop", "<em>2 AM.</em> Vomiting blood.", "Cirrhotic, BP 90/60."], ["target", "Terlipressin, an antibiotic, the scope.", "In what order?"], ["book", "Guides hold the variceal bleed protocol.", "Syndromes picks the antibiotic."]] },
    "Hepatology": { tools: ["calculators", "guidelines", "drugmenu", "askai"], demo: null,
      s: [["drop", "Jaundice, then confusion.", "INR 3.2."], ["target", "Acute liver failure?", "When to call the transplant centre?"], ["book", "Calculators hold MELD.", "Guides hold the referral criteria."]] },
    "Endocrinology": { tools: ["insulin", "electrolytes", "dosing", "calculators"], demo: null,
      s: [["drop", "DKA in casualty.", "Sugar 480, pH 7.1."], ["target", "The insulin drip.", "And the potassium, before it falls."], ["check", "Insulin sets the drip and the switch.", "Electrolytes keeps the potassium safe."]] },
    "Medical Oncology": { tools: ["oncohome", "oncotree", "staging", "drugmenu"], demo: null,
      s: [["target", "A new breast cancer.", "ER positive, HER2 positive."], ["clipboard", "Workup, stage,", "then which therapy first?"], ["book", "OncoTree walks the workup.", "ONCQIS and Cancer Staging give the pathway."]] },
    "Clinical Haematology": { tools: ["guidelines", "askai", "calculators", "drugmenu"], demo: null,
      s: [["drop", "Platelets 12,000.", "Fever, day 5. Dengue season."], ["target", "Transfuse,", "or watch?"], ["book", "Guides hold the dengue protocol.", "MaiK answers with its sources."]] },
    "Rheumatology": { tools: ["guidelines", "drugmenu", "calculators", "askai"], demo: null,
      s: [["bone", "Swollen knuckles.", "Morning stiffness for two hours."], ["target", "RA factor negative.", "Still rheumatoid arthritis?"], ["book", "Guides hold the methotrexate protocol.", "MaiK answers with its sources."]] },
    "Clinical Immunology": { tools: ["guidelines", "askai", "antibiogram"], demo: null,
      s: [["lungs", "24 years old.", "A third pneumonia this year."], ["target", "Bad luck,", "or the immune system?"], ["book", "Guides and MaiK,", "with the sources named."]] },
    "Infectious Diseases": { tools: ["antibiogram", "syndromes", "dosecalc", "guidelines"], demo: "case",
      s: [["bug", "Klebsiella in the blood.", "Carbapenem resistant."], ["target", "What is left,", "and at what dose?"], ["check", "The Antibiogram shows what still works here.", "The dose calculator adjusts it."]] },
    "Critical Care Medicine": { tools: ["icu", "narke", "antibiogram", "codeblue", "electrolytes", "dosing"], demo: "case",
      s: [["lungs", "ICU, bed 3.", "Septic shock. Noradrenaline rising."], ["bug", "The source,", "and the right antibiotic, in the first hour."], ["wave", "ICU and Ward holds the drips.", "The Antibiogram holds your local data."]] },
    "Neonatology": { tools: ["neo", "dosecalc", "calculators", "electrolytes"], demo: "paeds",
      s: [["baby", "1.4 kg, day two.", "Jaundice rising."], ["target", "Phototherapy,", "or exchange?"], ["check", "Neonatal holds newborn and NICU care.", "The dose calculator doses by weight."]] },
    "Paediatric Cardiology": { tools: ["kardia", "neo", "dosecalc", "kxlearn"], demo: null,
      s: [["baby", "Three months old.", "Feeds slowly, sweats, a murmur."], ["heart", "A VSD?", "Heart failure, at three months?"], ["wave", "Kardia teaches the echo views.", "The dose calculator doses by weight."]] },
    "Cardiothoracic & Vascular Surgery": { tools: ["surgx", "kardia", "kardiox", "dictate", "icu"], demo: null,
      s: [["heart", "CABG, three grafts.", "Day one: AF at 140."], ["wave", "Rate, rhythm, anticoagulation.", "On the night round."], ["scalpel", "SURGx keeps the notes.", "KardiQ X AI gives a second read on the ECG."]] },
    "Neurosurgery": { tools: ["surgx", "calculators", "atlas", "dictate"], demo: null,
      s: [["brain", "GCS 8 after a fall.", "One pupil dilated."], ["target", "Extradural haematoma on CT.", "OT now."], ["scalpel", "SURGx keeps the checklist and the OT note.", "Calculators hold the GCS."]] },
    "Urology": { tools: ["surgx", "antibiogram", "dosecalc", "dictate"], demo: null,
      s: [["kidney", "A 9 mm stone in the lower ureter.", "Fever, and the creatinine is rising."], ["target", "Obstructed and infected.", "Drain it first."], ["scalpel", "SURGx for the procedure note.", "The Antibiogram for the urine bug."]] },
    "Surgical Oncology": { tools: ["surgx", "staging", "oncotree", "oncohome"], demo: null,
      s: [["target", "Carcinoma rectum.", "Stage before the knife."], ["clipboard", "MRI, CEA, the tumour board,", "then the operation."], ["scalpel", "Cancer Staging and OncoTree for the workup.", "SURGx for the OT."]] },
    "Plastic & Reconstructive Surgery": { tools: ["calculators", "surgx", "dosecalc", "dictate"], demo: null,
      s: [["drop", "Burns. 30 percent.", "60 kg adult."], ["target", "Fluids in the first 24 hours?", "4 mL x 60 kg x 30 = 7,200 mL."], ["check", "Half in the first 8 hours.", "Calculators do the sum; SURGx keeps the notes."]] },
    "Paediatric Surgery": { tools: ["surgx", "electrolytes", "neo", "dosecalc"], demo: null,
      s: [["baby", "Three weeks old.", "Projectile vomiting after every feed."], ["target", "Pyloric stenosis.", "Low chloride, high bicarbonate."], ["drop", "Correct the fluids first, then the OT.", "Electrolytes and SURGx."]] },
    "Surgical Gastroenterology": { tools: ["surgx", "dictate", "staging", "antibiogram"], demo: "surgeon",
      s: [["scalpel", "Lap cholecystectomy list.", "One with a stone in the CBD."], ["clipboard", "ERCP first,", "or the OT?"], ["mic", "SURGx keeps the checklist.", "Speak the note; MaiK writes it."]] },
    "Vascular Surgery": { tools: ["surgx", "drugmenu", "dosecalc", "dictate"], demo: null,
      s: [["bone", "A cold, pale leg.", "Four hours. No pulse below the knee."], ["target", "Acute limb ischaemia.", "Heparin now, then theatre."], ["scalpel", "SURGx keeps the checklist and the OT note.", "Drugs has the heparin dose."]] },
    "Endocrine Surgery": { tools: ["surgx", "electrolytes", "dictate"], demo: null,
      s: [["drop", "Thyroidectomy, day one.", "Tingling around the lips."], ["target", "Low calcium?", "Check it now."], ["check", "Electrolytes guides the correction.", "SURGx keeps the notes."]] },
    "Trauma Surgery": { tools: ["codeblue", "surgx", "calculators", "icu"], demo: null,
      s: [["ward", "Polytrauma.", "The golden hour has started."], ["heart", "Airway, breathing, circulation.", "Who is keeping time?"], ["wave", "Code Blue keeps time.", "SURGx keeps the OT."]] },
    "Dentistry / OMFS": { tools: ["surgx", "docs", "drugmenu"], demo: null,
      s: [["bone", "A fractured mandible.", "After an assault."], ["clipboard", "An MLC,", "then the OT."], ["check", "Documents drafts the certificate.", "SURGx keeps the OT note."]] },
    "Physical Medicine & Rehabilitation": { tools: ["guidelines", "askai", "docs"], demo: null,
      s: [["bone", "Stroke, week two.", "Can she walk again?"], ["target", "The plan for each week,", "and the goals."], ["book", "Guides hold the rehab protocols.", "MaiK answers with its sources."]] },
    "Other": { tools: ["askai", "guidelines", "drugmenu", "calculators"], demo: null,
      s: [["bubble", "Your specialty.", "Your questions."], ["target", "A dose, a protocol,", "a second opinion."], ["book", "MaiK answers with its sources.", "Guides hold the protocols."]] }
  };

  // The scene after the specialty story: what the role adds.
  var ROLE = {
    resident: ["book", "Learn it on every case.", "Log it in your NMC eLogbook. Keep your thesis moving in ResearchMD."],
    consultant: ["clipboard", "Then your OPD, after discharge.", "FollowCare brings them back. MAiTRI helps them recover at home."],
    clinic: ["ward", "The same problem, in your clinic.", "The OPD queue, a clean prescription, FollowCare to bring them back."]
  };
  var DEMO_CTA = { case: "Take the case", surgeon: "Scrub in", eye: "Read the fundus", anaes: "Start", obg: "Read the CTG", paeds: "Get the dose right", clinic: "Open the OPD" };

  // One story per Home tool. Three scenes; the last line leads back to the toolkit.
  var FEATURE = {
    antibiogram: ["Antibiogram", [["bug", "E. coli in the urine.", "Which drugs still work in your hospital?"], ["target", "Local susceptibility,", "drug by drug, from real culture reports."], ["check", "Pick with your own data,", "not a textbook from somewhere else."]]],
    syndromes: ["Syndromes", [["bug", "Pneumonia, cellulitis, UTI.", "Which antibiotic to start?"], ["book", "Pick the syndrome and the setting.", "Get the first choice and the alternative."], ["check", "With the guideline named,", "and your local data beside it."]]],
    dosecalc: ["Dose calculator", [["pill", "One patient.", "Weight, age, kidneys."], ["kidney", "The dose for this patient,", "adjusted for the creatinine clearance."], ["check", "With the working shown,", "so you check it, not trust it."]]],
    dosing: ["Bedside dosing", [["drop", "Insulin and electrolytes,", "at the bedside."], ["target", "The number,", "and the next step."], ["check", "Worked out", "for the patient in front of you."]]],
    insulin: ["Insulin", [["drop", "Sugar 380 on the ward.", "On a drip since last night."], ["target", "The drip rate,", "then the switch to subcutaneous."], ["check", "Insulin works out both,", "with the working shown."]]],
    electrolytes: ["Electrolytes", [["drop", "Sodium 118.", "How fast can you correct it?"], ["target", "Too fast harms the brain.", "Too slow harms her too."], ["check", "Electrolytes gives the rate and the fluid,", "with the working shown."]]],
    drugmenu: ["Drugs", [["pill", "A brand name on an old prescription.", "What is in it?"], ["book", "Every medicine,", "the brands sold in India, the doses."], ["check", "One search,", "on your phone."]]],
    interactions: ["Scan Meds", [["phone", "A bag of strips", "from three different doctors."], ["pill", "Photograph them.", "Scan Meds reads each one."], ["check", "Every pair checked for interactions,", "before you add one more."]]],
    calculators: ["Calculators", [["target", "qSOFA, NEWS2, MELD,", "Wells, CHA2DS2-VASc."], ["clipboard", "The scores you are asked for", "on the round."], ["check", "Each with its inputs", "and what the number means."]]],
    guidelines: ["Guides", [["book", "Which protocol is current?", "Which year?"], ["clipboard", "Treatment protocols to read,", "with the source named."], ["check", "So you can say where the advice", "comes from."]]],
    askai: ["Ask MaiK", [["bubble", "A question at 2 AM.", "No senior to ask."], ["book", "Ask MaiK, the clinical assistant.", "It answers with its sources."], ["check", "A second opinion.", "You decide."]]],
    icu: ["ICU and Ward", [["lungs", "ICU, bed 3.", "Ventilator, drips, sedation."], ["wave", "The settings and the drip rates,", "worked out for this patient."], ["check", "Critical care tools,", "on one screen."]]],
    codeblue: ["Code Blue", [["heart", "Cardiac arrest.", "Compressions started."], ["wave", "Shocks, adrenaline, every 3 to 5 minutes.", "Who is keeping time?"], ["check", "Code Blue keeps the time and the log,", "so the team can work."]]],
    ward: ["Ward Sync", [["ward", "Twenty-two inpatients.", "Three of them new tonight."], ["clipboard", "One list for the team,", "updated as you go."], ["check", "The round starts", "where the night left off."]]],
    hospital: ["Hospital", [["ward", "OPD, ICU and ward.", "Three places, one hospital."], ["clipboard", "One view of them,", "on your phone."], ["check", "Know where every patient is.", ""]]],
    startcase: ["Start Case", [["clipboard", "A new patient.", "Where do you start?"], ["target", "History, examination, the first tests,", "step by step."], ["check", "An assessment you can hand over.", ""]]],
    reasoning: ["Dx Patient", [["brain", "Fever, rash and joint pain.", "Three weeks."], ["target", "What is likely,", "and what must not be missed?"], ["check", "A ranked list of diagnoses,", "with the reasons. You decide."]]],
    kardia: ["Kardia", [["heart", "Echo views and ECGs.", "Learned on real recordings."], ["wave", "Each one explained,", "step by step."], ["check", "Then you read the next one", "yourself."]]],
    kardiox: ["KardiQ X AI", [["wave", "An ECG at 3 AM.", "Nobody to show it to."], ["target", "KardiQ X AI reads it with you.", "A second read, not the final word."], ["check", "You decide.", ""]]],
    kxlearn: ["Learn ECG", [["wave", "Axis, rate, rhythm,", "intervals, ST segments."], ["book", "Read real ECGs,", "then a quiz on each."], ["check", "Until you read them", "without the cheat sheet."]]],
    thorex: ["ThoreX AI", [["ribs", "A chest X-ray", "from casualty."], ["target", "ThoreX AI reads it with you.", "A second read on the film."], ["check", "You decide.", ""]]],
    retinalscan: ["FundX AI", [["eye", "A retina photo", "from the diabetic clinic."], ["target", "FundX AI reads it with you.", "A second read on the fundus."], ["check", "You decide.", ""]]],
    sknx: ["SknX AI", [["target", "A skin lesion", "photographed in the OPD."], ["eye", "SknX AI gives a second look.", ""], ["check", "You decide on the biopsy.", ""]]],
    ophthalmos: ["Ophthalmós", [["eye", "Fundus, OCT, slit lamp, fields.", "Every eye image."], ["book", "Learned on real images,", "with every sign named."], ["check", "Then grade the next one", "yourself."]]],
    tokos: ["Tokós", [["ctg", "CTG and O&G,", "learned by doing."], ["baby", "Baseline, variability,", "decelerations, the category."], ["check", "On real patterns,", "before the labour room asks you."]]],
    narke: ["Anaesthetica", [["lungs", "Ventilation, drugs and blocks.", ""], ["wave", "Set a ventilator,", "watch the pressures change."], ["check", "Anaesthesia learned by doing.", ""]]],
    neo: ["Neonatal", [["baby", "Newborn and NICU care.", ""], ["drop", "Fluids, feeds, jaundice,", "doses by weight."], ["check", "For the smallest patients.", ""]]],
    atlas: ["RadioAnatome", [["ribs", "Anatomy on CT and MRI.", ""], ["eye", "Every structure,", "slice by slice."], ["check", "The anatomy you will see", "on the scanner."]]],
    clinix: ["CliniX", [["clipboard", "The JVP, the abdomen, the fundus.", "Exam skills."], ["target", "Step by step,", "the way they are marked."], ["check", "Ready for the practical,", "and the ward."]]],
    prep: ["PrepNucleus", [["book", "NEET-PG and exam questions.", ""], ["target", "It brings back the ones you miss", "until you stop missing them."], ["check", "Where the marks are.", ""]]],
    surgx: ["SURGx", [["scalpel", "Surgery notes and checklists.", ""], ["clipboard", "The time-out, the consent,", "the OT note, for every case."], ["check", "Done before the next case.", ""]]],
    dictate: ["Dictate", [["mic", "Speak the note", "the way you would tell a colleague."], ["clipboard", "MaiK writes it,", "in sections."], ["check", "You check and sign.", ""]]],
    docs: ["Documents", [["clipboard", "Fitness, medical leave,", "consent, referral."], ["lock", "Drafted for you,", "in the right format."], ["check", "You check and sign.", ""]]],
    followcare: ["FollowCare", [["calendar", "Discharged on Monday.", "Review in 14 days."], ["phone", "FollowCare reminds the patient", "before the review."], ["check", "So the plan does not stop", "at the door. It never changes the medicines."]]],
    maitri: ["MAiTRI", [["bubble", "Home after surgery.", "Questions at night."], ["phone", "MAiTRI helps your patients", "with their recovery."], ["check", "And tells them when", "to come back to you."]]],
    queue: ["OPD Queue", [["ward", "Forty in the waiting room.", ""], ["phone", "Tokens on the screen", "and on each patient's phone."], ["check", "Call the next one", "with one tap."]]],
    kxinbox: ["Colleagues", [["bubble", "A patient for another unit.", "A handover at shift change."], ["clipboard", "Refer and hand over,", "with the details attached."], ["check", "Nothing lost", "between teams."]]],
    pglog: ["NMC eLOGBook", [["book", "Every case you do", "is a logbook entry."], ["clipboard", "Log it in a minute,", "send it for signing."], ["check", "Ready when", "the university asks."]]],
    research: ["ResearchMD", [["flask", "A thesis topic.", "A deadline."], ["clipboard", "Protocol, data, analysis,", "the paper."], ["check", "Research to publication,", "step by step."]]],
    staging: ["Cancer Staging", [["target", "T, N and M.", "For 32 cancers."], ["clipboard", "Enter the findings,", "get the stage."], ["check", "The stage decides", "the treatment."]]],
    oncotree: ["OncoTree", [["target", "A new cancer.", "What is the workup?"], ["clipboard", "Step by step,", "in order."], ["check", "Nothing missed", "before the tumour board."]]],
    oncohome: ["ONCQIS", [["target", "Cancer staging", "and treatment."], ["book", "The pathway", "for each stage."], ["check", "In one place.", ""]]],
    speckit: ["Specialty Kits", [["clipboard", "The tools for your specialty,", "together."], ["target", "Your scores, your protocols,", "your doses."], ["check", "One tap away.", ""]]],
    govschemes: ["Scheme Search", [["crowd", "Is it covered?", ""], ["target", "Scheme package codes", "and rates."], ["check", "Found in one search.", ""]]],
    icdsearch: ["Search ICD", [["clipboard", "A diagnosis", "for the discharge summary."], ["target", "Find the ICD code.", ""], ["check", "In one search.", ""]]],
    agentconnect: ["AgentConnect", [["phone", "Your hospital EMR.", ""], ["clipboard", "Linked to StewardMD.", ""], ["check", "Less typing twice.", ""]]],
    review: ["Review content", [["clipboard", "AI-drafted content.", ""], ["check", "A doctor approves it", "before anyone sees it."], ["lock", "That is the rule.", ""]]]
  };

  function slug(name) { return String(name || "").toLowerCase().replace(/[^a-z]/g, ""); }
  var BY_SLUG = {}; for (var k in SPEC) if (SPEC.hasOwnProperty(k)) BY_SLUG[slug(k)] = k;

  var FX = ["rain", "swirl", null, null], HAP = ["land", "tap", "tap", "tap"];
  function scene(id, a, i) { var o = { id: id, shape: a[0], lines: a[2] ? [a[1], a[2]] : [a[1]], pal: "ink", hap: HAP[i] || "tap", hold: 1 }; if (FX[i]) o.fx = FX[i]; return o; }
  function goScene(lines, cta) { return { id: "go", lines: lines, shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: cta }; }

  /* The story for a specialty and role: the three specialty scenes, the role scene, then go. */
  function specScenes(spec, role) {
    var S = SPEC[spec]; if (!S) return null;
    var out = S.s.map(function (a, i) { return scene("s" + i, a, i); });
    if (ROLE[role]) out.push(scene("role", ROLE[role], 3));
    var demo = role === "clinic" ? "clinic" : S.demo;
    out.push(demo ? goScene(["An example patient, not a real one.", "Try it. About a minute."], DEMO_CTA[demo]) : goScene(["Example patients, not real ones.", "Now, your toolkit."], "See your toolkit"));
    return out;
  }
  function demoFor(spec, role) { if (role === "clinic") return "clinic"; var S = SPEC[spec]; return S ? S.demo : null; }
  function featureScenes(act) {
    var f = FEATURE[act]; if (!f) return null;
    var out = f[1].map(function (a, i) { return scene("f" + i, a, i); });
    out.push(goScene([f[0] + ".", "One tap from your Home screen."], "Back to your toolkit"));
    return out;
  }
  /* Track names: "s_<specslug>_<role>" and "f_<act>". */
  function trackFor(spec, role) { return SPEC[spec] ? "s_" + slug(spec) + "_" + role : null; }
  function scenesFor(track) {
    var m = /^s_([a-z]+)_(resident|consultant|clinic)$/.exec(track || "");
    if (m) return BY_SLUG[m[1]] ? specScenes(BY_SLUG[m[1]], m[2]) : null;
    m = /^f_([a-z]+)$/.exec(track || "");
    return m ? featureScenes(m[1]) : null;
  }
  function toolsOf(spec) { return SPEC[spec] ? SPEC[spec].tools.slice() : null; }

  var API = { SPEC: SPEC, ROLE: ROLE, FEATURE: FEATURE, slug: slug, specScenes: specScenes, featureScenes: featureScenes, trackFor: trackFor, scenesFor: scenesFor, demoFor: demoFor, toolsOf: toolsOf };
  if (NODE) { module.exports = API; return; }
  G.SMD_TALES = API;
})(typeof window !== "undefined" ? window : this);
