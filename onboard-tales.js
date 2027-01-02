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
    "Orthopaedics": { tools: ["osteon", "surgx", "atlas", "dictate", "docs", "drugmenu"], demo: null,
      s: [["bone", "<em>11 PM.</em> Casualty.", "Fall from a bike. Closed fracture, shaft of femur."], ["clipboard", "Fixation tomorrow.", "Clot prophylaxis, consent, the implant checklist."], ["scalpel", "SURGx keeps the checklist and the OT note.", "RadioAnatome shows the anatomy on CT."]] },
    "Radiodiagnosis": { tools: ["atlas", "thorex", "kardiox", "askai", "guidelines"], demo: null,
      s: [["ribs", "The reporting room.", "A chest X-ray from casualty, marked urgent."], ["target", "A thin line at the right apex.", "Pneumothorax, or a skin fold?"], ["eye", "ThoreX AI gives a second read on the film.", "RadioAnatome maps anatomy on CT and MRI."]] },
    "Pathology": { tools: ["staging", "oncotree", "askai", "guidelines"], demo: null,
      s: [["flask", "A frozen section.", "The surgeon is waiting in OT."], ["target", "Margins, nodes, grade.", "The report decides the stage."], ["book", "Cancer Staging gives the TNM stage,", "MaiK answers with its references."]] },
    "Microbiology": { tools: ["antibiogram", "syndromes", "askai", "guidelines"], demo: "case",
      s: [["flask", "A year of culture reports.", "Thousands of isolates."], ["bug", "Which drugs still work here?", "The wards need the answer, not a spreadsheet."], ["check", "The Antibiogram shows your local resistance.", "Syndromes turns it into a first choice."]] },
    "Pharmacology": { tools: ["interactions", "drugmenu", "dosecalc", "askai"], demo: null,
      s: [["pill", "A patient on nine medicines.", "One new prescription."], ["target", "Which pair interacts?", "And how bad is it?"], ["phone", "Scan Meds reads the strip by photo", "and checks every pair."]] },
    "Physiology": { tools: ["kxlearn", "prep", "narke"], demo: null,
      s: [["crowd", "First year. 150 students.", "The cardiac cycle, again."], ["heart", "Pressure, volume, valves, sounds.", "On a blackboard, it stays abstract."], ["wave", "KardiQ X turns cardiac physiology into traces they read,", "PrepNucleus checks they kept it."]] },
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
    "Otorhinolaryngology (ENT)": { tools: ["otos", "surgx", "dictate", "docs", "drugmenu"], demo: null,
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
      s: [["target", "A thyroid scan.", "One hot nodule, the rest suppressed."], ["drop", "A toxic adenoma.", "Radioiodine next?"], ["book", "Guides hold the protocol.", "MaiK answers with its references."]] },
    "Radiation Oncology": { tools: ["oncohome", "staging", "oncotree", "guidelines"], demo: null,
      s: [["target", "A planning CT.", "Carcinoma cervix."], ["clipboard", "The stage decides the fields", "and the brachytherapy."], ["book", "Cancer Staging gives the stage.", "ONCQIS holds the treatment pathway."]] },
    "Transfusion Medicine": { tools: ["guidelines", "askai", "calculators"], demo: null,
      s: [["drop", "A massive bleed in OT.", "Six units in an hour."], ["target", "Red cells, plasma, platelets.", "Is the ratio right?"], ["book", "Guides hold the massive transfusion protocol.", "MaiK answers with its references."]] },
    "Sports Medicine": { tools: ["atlas", "guidelines", "askai"], demo: null,
      s: [["bone", "A footballer twisted his knee.", "Swollen within two hours."], ["target", "Blood in the joint.", "ACL?"], ["eye", "RadioAnatome shows the knee on MRI.", "Guides hold the rehab protocol."]] },
    "Palliative Medicine": { tools: ["dosecalc", "drugmenu", "guidelines", "followcare"], demo: null,
      s: [["drop", "Cancer pain, nine out of ten.", "On tramadol, still awake at night."], ["pill", "Time for morphine.", "How much, and what for breakthrough pain?"], ["book", "The dose calculator and Drugs,", "with the pain ladder in Guides."]] },
    "Cardiology": { tools: ["kxlearn", "kardiox", "codeblue", "drugmenu", "calculators"], demo: null,
      s: [["heart", "<em>2:40 AM.</em> Chest pain, bed 6.", "The ECG is on your phone."], ["wave", "ST elevation in II, III and aVF.", "No cath lab tonight. Thrombolyse?"], ["target", "KardiQ X teaches the echo and ECG reads.", "KardiQ X AI gives a second read on the ECG."]] },
    "Neurology": { tools: ["neuron", "guidelines", "calculators", "drugmenu", "askai"], demo: null,
      s: [["brain", "Right arm weak,", "since two hours ago."], ["target", "The window is four and a half hours.", "Thrombolyse, or not?"], ["book", "Guides hold the stroke protocol.", "MaiK answers with its references."]] },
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
      s: [["drop", "Platelets 12,000.", "Fever, day 5. Dengue season."], ["target", "Transfuse,", "or watch?"], ["book", "Guides hold the dengue protocol.", "MaiK answers with its references."]] },
    "Rheumatology": { tools: ["guidelines", "drugmenu", "calculators", "askai"], demo: null,
      s: [["bone", "Swollen knuckles.", "Morning stiffness for two hours."], ["target", "RA factor negative.", "Still rheumatoid arthritis?"], ["book", "Guides hold the methotrexate protocol.", "MaiK answers with its references."]] },
    "Clinical Immunology": { tools: ["guidelines", "askai", "antibiogram"], demo: null,
      s: [["lungs", "24 years old.", "A third pneumonia this year."], ["target", "Bad luck,", "or the immune system?"], ["book", "Guides and MaiK,", "with the references named."]] },
    "Infectious Diseases": { tools: ["antibiogram", "syndromes", "dosecalc", "guidelines"], demo: "case",
      s: [["bug", "Klebsiella in the blood.", "Carbapenem resistant."], ["target", "What is left,", "and at what dose?"], ["check", "The Antibiogram shows what still works here.", "The dose calculator adjusts it."]] },
    "Critical Care Medicine": { tools: ["icu", "narke", "antibiogram", "codeblue", "electrolytes", "dosing"], demo: "case",
      s: [["lungs", "ICU, bed 3.", "Septic shock. Noradrenaline rising."], ["bug", "The reference,", "and the right antibiotic, in the first hour."], ["wave", "ICU and Ward holds the drips.", "The Antibiogram holds your local data."]] },
    "Neonatology": { tools: ["neo", "dosecalc", "calculators", "electrolytes"], demo: "paeds",
      s: [["baby", "1.4 kg, day two.", "Jaundice rising."], ["target", "Phototherapy,", "or exchange?"], ["check", "Neonatal holds newborn and NICU care.", "The dose calculator doses by weight."]] },
    "Paediatric Cardiology": { tools: ["kxlearn", "neo", "dosecalc"], demo: null,
      s: [["baby", "Three months old.", "Feeds slowly, sweats, a murmur."], ["heart", "A VSD?", "Heart failure, at three months?"], ["wave", "KardiQ X teaches the echo views.", "The dose calculator doses by weight."]] },
    "Cardiothoracic & Vascular Surgery": { tools: ["surgx", "kxlearn", "kardiox", "dictate", "icu"], demo: null,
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
      s: [["bone", "Stroke, week two.", "Can she walk again?"], ["target", "The plan for each week,", "and the goals."], ["book", "Guides hold the rehab protocols.", "MaiK answers with its references."]] },
    "Other": { tools: ["askai", "guidelines", "drugmenu", "calculators"], demo: null,
      s: [["bubble", "Your specialty.", "Your questions."], ["target", "A dose, a protocol,", "a second opinion."], ["book", "MaiK answers with its references.", "Guides hold the protocols."]] }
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
    guidelines: ["Guides", [["book", "Which protocol is current?", "Which year?"], ["clipboard", "Treatment protocols to read,", "with the reference named."], ["check", "So you can say where the advice", "comes from."]]],
    askai: ["Ask MaiK", [["bubble", "A question at 2 AM.", "No senior to ask."], ["book", "MaiK checks each claim against the StewardMD library", "and removes or flags what it cannot support."], ["check", "A second opinion.", "You decide."]]],
    icu: ["ICU and Ward", [["lungs", "ICU, bed 3.", "Ventilator, drips, sedation."], ["wave", "The settings and the drip rates,", "worked out for this patient."], ["check", "Critical care tools,", "on one screen."]]],
    codeblue: ["Code Blue", [["heart", "Cardiac arrest.", "Compressions started."], ["wave", "Shocks, adrenaline, every 3 to 5 minutes.", "Who is keeping time?"], ["check", "Code Blue keeps the time and the log,", "so the team can work."]]],
    ward: ["Ward Sync", [["ward", "Twenty-two inpatients.", "Three of them new tonight."], ["clipboard", "One list for the team,", "updated as you go."], ["check", "The round starts", "where the night left off."]]],
    hospital: ["Hospital", [["ward", "OPD, ICU and ward.", "Three places, one hospital."], ["clipboard", "One view of them,", "on your phone."], ["check", "Know where every patient is.", ""]]],
    startcase: ["Start Case", [["clipboard", "A new patient.", "Where do you start?"], ["target", "History, examination, the first tests,", "step by step."], ["check", "An assessment you can hand over.", ""]]],
    reasoning: ["Dx Patient", [["brain", "Fever, rash and joint pain.", "Three weeks."], ["target", "What is likely,", "and what must not be missed?"], ["check", "A ranked list of diagnoses,", "with the reasons. You decide."]]],
    kardiox: ["KardiQ X AI", [["wave", "An ECG at 3 AM.", "Nobody to show it to."], ["target", "KardiQ X AI reads it with you.", "A second read, not the final word."], ["check", "You decide.", ""]]],
    kxlearn: ["KardiQ X", [["wave", "Axis, rate, rhythm,", "echo views and cases."], ["book", "Read real ECGs and echoes,", "then practise MCQs on each."], ["check", "Until you read them", "without the cheat sheet."]]],
    thorex: ["ThoreX AI", [["ribs", "A chest X-ray", "from casualty."], ["target", "ThoreX AI reads it with you.", "A second read on the film."], ["check", "You decide.", ""]]],
    retinalscan: ["FundX AI", [["eye", "A retina photo", "from the diabetic clinic."], ["target", "FundX AI reads it with you.", "A second read on the fundus."], ["check", "You decide.", ""]]],
    sknx: ["SknX AI", [["target", "A skin lesion", "photographed in the OPD."], ["eye", "SknX AI gives a second look.", ""], ["check", "You decide on the biopsy.", ""]]],
    ophthalmos: ["Ophthalmós", [["eye", "Fundus, OCT, slit lamp, fields.", "Every eye image."], ["book", "Learned on real images,", "with every sign named."], ["check", "Then grade the next one", "yourself."]]],
    tokos: ["Tokós", [["ctg", "CTG and O&G,", "learned by doing."], ["baby", "Baseline, variability,", "decelerations, the category."], ["check", "On real patterns,", "before the labour room asks you."]]],
    psyche: ["Psychē", [["target", "An agitated patient:", "what to do first."], ["pill", "Blood tests and depots,", "on the right day."], ["check", "Tests to do on the phone.", ""]]],
    acctools: ["Bedside tools", [["clipboard", "Counting drops with a watch?", "Tap once for each one."], ["wave", "Breaths, pulses, drips,", "and up to 8 ward timers."], ["check", "All in one place,", "at the bedside."]]],
    osteon: ["Ostéon", [["target", "A limb in danger:", "what to do first."], ["joint", "Tap the bone,", "see what is acceptable."], ["check", "Plaster off, wires out,", "on the right day."]]],
    neuron: ["Neûron", [["target", "Cut a pathway,", "watch the signs."], ["eye", "Examine the patient,", "mark the lesion."], ["check", "Neurology learned by doing.", ""]]],
    otos: ["Otós", [["target", "Hearing, balance,", "the ear and the larynx."], ["eye", "Test, steer the scope,", "read the eye movements."], ["check", "ENT learned by doing.", ""]]],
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

  /* PROBLEM FIRST (owner, 2026-12-04: "show mistakes first, problems in any story first, then solving it with the
     app", "for every story show some statistics"). Per specialty: the moment's shape, the mistake (a new second
     scene), then a cited number over the same signature shape cracked apart; the fix scene re-forms it whole.
     [moment shape, mistake shape, signature shape, mistake line 1, mistake line 2,
      number, decimals, unit, number line ({n} is the number), line 2, source]
     Every number is published and named; none is ours. No 0% claims about MaiK: it checks claims, it can still be wrong. */
  var PROB = {
    "Internal Medicine": ["thermo", "bug", "clock", "Culture first, antibiotic later.", "Two hours pass on the ward.", 7.6, 1, "%", "{n} lower survival", "for every hour the first antibiotic waits in septic shock.", "Kumar et al., Crit Care Med 2006"],
    "General Surgery": ["scalpel", "syringe", "clipboard", "The time-out, skipped on a long list.", "The antibiotic, given after the cut.", 1.5, 1, "%", "{n} of patients died before the checklist,", "0.8% after it. Complications fell from 11% to 7%.", "Haynes et al., NEJM 2009"],
    "Paediatrics": ["baby", "strip", "syringe", "Two syrups, two strengths.", "The wrong bottle doubles the dose.", 34, 0, "%", "{n} of near-miss drug errors in children", "were the wrong dose, at three times the adult rate.", "Kaushal et al., JAMA 2001"],
    "Obstetrics & Gynaecology": ["ctg", "baby", "drop", "The baby is out. Everyone relaxes.", "Then the bleeding starts.", 47, 0, "%", "{n} of maternal deaths in India", "are from haemorrhage.", "Million Death Study, India, 2001 to 2020"],
    "Anaesthesiology": ["monitor", "strip", "syringe", "Two syringes, the same size.", "One label, read in a hurry.", 133, 0, "", "One drug error in every {n} anaesthetics:", "the wrong syringe, the wrong dose, the wrong time.", "Webster et al., Anaesth Intensive Care 2001"],
    "Orthopaedics": ["bone", "clock", "shield", "A busy night. Fixation tomorrow.", "The clot prophylaxis waits.", 60, 0, "%", "Up to {n} of hip fractures", "get a DVT without prophylaxis.", "ACCP guideline, Chest 2008"],
    "Radiodiagnosis": ["ribs", "clock", "eye", "Film 140 of the day.", "The apex looks normal at a glance.", 5, 0, "%", "Up to {n} of reads carry an error", "on any working day.", "RadioGraphics 2018 review"],
    "Pathology": ["microscope", "clock", "target", "A rushed look under the scope.", "The margin, called clear.", 2.9, 1, "%", "{n} of frozen sections disagree", "with the final report (1.4% to 12.9% across studies).", "Review of frozen section accuracy, PMC3672438"],
    "Microbiology": ["petri", "bug", "petri", "Last year's antibiotic,", "against this year's bug.", 45, 0, "%", "Klebsiella that imipenem still treats: {n}", "down from 65% in 2016.", "ICMR AMRSN annual report 2020"],
    "Pharmacology": ["strip", "pill", "venn", "Nine strips, one new drug.", "Nobody checks every pair.", 52.7, 1, "%", "{n} of older inpatients", "have a possible drug interaction on admission.", "Inpatient audit, Puducherry, India"],
    "Physiology": ["heart", "crowd", "brain", "Taught in first year.", "Needed in the ICU, years later.", 30, 0, "%", "About {n} of basic science is left", "four years after it is learned.", "Custers, review of knowledge retention, 2010"],
    "Anatomy": ["spine", "book", "brain", "Learned in the dissection hall,", "met again on a CT, three years later.", 70, 0, "%", "{n} is still there after one year.", "By year four, about 30%.", "Custers, review of knowledge retention, 2010"],
    "Biochemistry": ["flask", "dna", "drop", "Sodium 118. Saline started.", "Nobody worked out the rate.", 44.9, 1, "%", "{n} of patients on hypertonic saline", "had sodium corrected too fast in 24 hours.", "Endocrine Connections 2022"],
    "Forensic Medicine": ["scales", "clock", "cert", "The certificate, filled at 3 AM.", "The cause of death, left vague.", 22.5, 1, "%", "Only {n} of deaths in India", "are medically certified with a cause.", "MCCD Report 2020, Registrar General of India"],
    "Community Medicine": ["crowd", "house", "lungs", "Cough for three weeks.", "Treated as a cold, twice.", 25, 0, "%", "India has {n} of the world's TB.", "Every missed cough keeps it spreading.", "WHO Global TB Report 2025"],
    "Dermatology, Venereology & Leprosy": ["eye", "book", "hand", "The textbook photos are on fair skin.", "The rash in front of you is not.", 19, 0, "%", "Only 4 to {n} of textbook photos", "show disease on darker skin.", "Adelekun et al., JAAD 2021; Ebede and Papier 2006"],
    "Psychiatry": ["strip", "bubble", "brain", "A tremor, called anxiety.", "The lithium level, never checked.", 84.5, 1, "%", "{n} of Indians with a mental illness", "get no treatment.", "National Mental Health Survey 2015-16"],
    "Otorhinolaryngology (ENT)": ["ear", "sound", "clipboard", "Four ops, four consents.", "Four notes, written from memory at night.", 2, 0, "", "Nearly {n} hours of notes and desk work", "for every hour with patients.", "Sinsky et al., Ann Intern Med 2016"],
    "Ophthalmology": ["eye", "drop", "eye", "Diabetic for ten years.", "First fundus exam, today.", 16.9, 1, "%", "{n} of Indians over 50 with diabetes", "already have retinopathy.", "National Diabetic Retinopathy Survey 2015-19"],
    "Respiratory Medicine": ["lungs", "ribs", "inhaler", "Two inhalers at home.", "Neither used right.", 31, 0, "%", "Only {n} of patients", "use their inhaler correctly.", "Sanchis et al., Chest 2016"],
    "Emergency Medicine": ["cross", "ward", "heart", "Compressions start.", "Shallower with every minute.", 37.4, 1, "%", "{n} of compressions were too shallow,", "even from trained hospital teams.", "Abella et al., JAMA 2005"],
    "Family Medicine": ["house", "bug", "strip", "Cough and cold.", "An antibiotic, just in case.", 412, 0, "", "{n} antibiotic prescriptions", "per 1,000 people a year. Colds lead the list.", "Private-sector audit, PLoS One 2019"],
    "Geriatric Medicine": ["hourglass", "strip", "pill", "A new drug for each new symptom.", "Nobody stops the old ones.", 6.5, 1, "%", "{n} of hospital admissions", "are caused by a drug reaction.", "Pirmohamed et al., BMJ 2004"],
    "Hospital Administration": ["hospital", "cert", "shield", "Forms on paper, in five formats.", "The audit finds the gaps.", 134, 0, " million", "{n} adverse events a year", "in hospitals of low and middle income countries.", "WHO, patient safety"],
    "Nuclear Medicine": ["atom", "syringe", "drop", "The tracer drawn up.", "The injection runs into the tissue.", 15, 0, "%", "About {n} of radiotracer injections", "leak outside the vein.", "Frontiers in Nuclear Medicine 2023"],
    "Radiation Oncology": ["target", "clipboard", "trefoil", "Staged in a hurry,", "planned on the wrong fields.", 28.5, 1, "%", "Only {n} of cancer patients in India", "get radiotherapy. About 58% need it.", "ICMR, BMC Cancer 2024"],
    "Transfusion Medicine": ["bag", "clock", "drop", "The red cells keep going up.", "Nobody counts the plasma.", 93, 0, "%", "Blood supply meets {n} of India's need:", "about a million units short a year.", "National blood demand study, 2022"],
    "Sports Medicine": ["bone", "clock", "joint", "Called a sprain.", "Back on the field in a week.", 14.4, 1, "%", "Only {n} of ACL tears", "are caught at the first visit.", "BMC Musculoskelet Disord 2022"],
    "Palliative Medicine": ["drop", "pill", "hand", "Morphine feared,", "so the pain stays.", 4, 0, "%", "Under {n} of Indians who need palliative care", "can get it.", "ecancer 2025"],
    "Cardiology": ["monitor", "clock", "heart", "Pain since 9 PM.", "He reached at 2:40 AM.", 300, 0, "", "A median {n} minutes", "from chest pain to hospital, in India.", "CREATE registry, Lancet 2008"],
    "Neurology": ["brain", "clock", "brain", "Woke up weak.", "Waited to see if it passes.", 1.9, 1, " million", "{n} neurons lost", "every minute a stroke goes untreated.", "Saver, Stroke 2006"],
    "Nephrology": ["kidney", "strip", "kidney", "Every drug at the usual dose.", "Her GFR is 18.", 13.2, 1, "%", "{n} of Indian adults", "have chronic kidney disease.", "Meta-analysis of Indian community studies, 2025"],
    "Gastroenterology": ["colon", "clock", "colon", "A long list, a fast scope.", "A flat polyp, hidden in a fold.", 26, 0, "%", "{n} of adenomas", "are missed at colonoscopy.", "Zhao et al., Gastroenterology 2019"],
    "Hepatology": ["liver", "drop", "liver", "Told to lose weight.", "No fibrosis score, no follow-up.", 38.6, 1, "%", "{n} of Indian adults", "have fatty liver disease.", "Shalimar et al., J Clin Exp Hepatol 2022"],
    "Endocrinology": ["drop", "clock", "syringe", "Insulin by sliding scale.", "The sugar swings all night.", 101, 0, " million", "{n} Indians", "live with diabetes.", "ICMR-INDIAB, Lancet Diabetes Endocrinol 2023"],
    "Medical Oncology": ["cell", "clipboard", "dna", "Chemo started before the workup.", "HER2, never tested.", 1461427, 0, "", "{n} new cancers", "in India in 2022.", "ICMR-NCRP, IJMR 2022"],
    "Clinical Haematology": ["cell", "pill", "cell", "Iron tablets, no workup.", "Back in six months, the same Hb.", 57, 0, "%", "{n} of Indian women", "are anaemic. 67% of young children.", "NFHS-5, 2019-21"],
    "Rheumatology": ["hand", "pill", "clock", "Called age.", "Painkillers for a year.", 10, 0, "", "A median {n} months", "from first symptom to diagnosis. The window is 3.", "Indian RA cohort, 2012 to 2021"],
    "Clinical Immunology": ["shield", "syringe", "syringe", "Hydrocortisone, an antihistamine.", "The adrenaline waits.", 45, 0, "%", "Only about {n} of anaphylaxis patients", "get adrenaline in the emergency department.", "Meta-analysis of emergency departments, 2023"],
    "Infectious Diseases": ["virus", "petri", "bug", "The usual carbapenem.", "This bug has seen it before.", 214461, 0, "", "{n} deaths in India", "from drug-resistant bacteria, in 2019.", "GRAM study, Lancet 2022"],
    "Critical Care Medicine": ["monitor", "ribs", "lungs", "Called pneumonia.", "Ventilated at the usual settings.", 40, 0, "%", "About {n} of ARDS", "goes unrecognised by the treating team.", "LUNG SAFE, JAMA 2016"],
    "Neonatology": ["foot", "syringe", "baby", "A dose written for 3 kg,", "given to a 1.4 kg baby.", 19, 0, "", "{n} of every 1,000 babies in India", "die in their first month.", "Sample Registration System 2021"],
    "Paediatric Cardiology": ["baby", "bubble", "heart", "Called a feeding problem.", "The murmur, never echoed.", 200000, 0, "", "Over {n} children", "are born with heart disease in India each year.", "Saxena, Indian Pediatrics 2018"],
    "Cardiothoracic & Vascular Surgery": ["heart", "monitor", "heart", "Called a heart attack.", "It was a dissection.", 33.8, 1, "%", "{n} of aortic dissections", "are first called something else.", "Systematic review, 2022"],
    "Neurosurgery": ["brain", "clock", "brain", "The scan waits.", "The pupil blows.", 168491, 0, "", "{n} people died on Indian roads", "in 2022.", "MoRTH, Road Accidents in India 2022"],
    "Urology": ["kidney", "clock", "drop", "A catheter left in,", "three days too long.", 75, 0, "%", "About {n} of hospital urine infections", "come from a catheter.", "CDC"],
    "Surgical Oncology": ["cell", "scalpel", "cell", "Operated first,", "staged after.", 9, 0, "", "One in {n} Indians", "will get cancer in their lifetime.", "ICMR-NCRP, IJMR 2022"],
    "Plastic & Reconstructive Surgery": ["flame", "hand", "flame", "Fluids from memory,", "the formula worked out on a glove.", 7, 0, " million", "About {n} burns a year in India,", "1.4 lakh of them fatal.", "Reproductive Health Matters 2016"],
    "Paediatric Surgery": ["baby", "bag", "bag", "Fluids at the usual rate,", "in the usual hypotonic bag.", 14, 0, "%", "{n} of children on hypotonic fluid", "fell below sodium 130 (1.7% on isotonic).", "Systematic review, Front Pediatr 2016"],
    "Surgical Gastroenterology": ["colon", "thermo", "scalpel", "A low fever on day four,", "called a chest infection.", 9, 0, "%", "About {n} of low rectal joins leak,", "and the leak shows days later, on the ward.", "Eur J Surg Oncol 2012 meta-analysis"],
    "Vascular Surgery": ["foot", "clock", "foot", "An ulcer, dressed for months.", "Nobody felt for the pulse.", 20, 0, "", "Every {n} seconds,", "a leg is lost to diabetes somewhere.", "IWGDF 2023"],
    "Endocrine Surgery": ["butterfly", "clock", "butterfly", "Discharged on day one.", "Calcium, not checked.", 24.9, 1, "%", "{n} of patients", "have low calcium after a total thyroidectomy.", "Meta-analysis, 22,940 patients, 2021"],
    "Trauma Surgery": ["cross", "clock", "cross", "The scan before the airway.", "The clock keeps running.", 168491, 0, "", "{n} deaths on Indian roads", "in 2022. About 460 a day.", "MoRTH, Road Accidents in India 2022"],
    "Dentistry / OMFS": ["tooth", "clock", "tooth", "A white patch, told to wait.", "Six months later, an ulcer.", 37, 0, "%", "About {n} of the world's mouth cancers", "are in India.", "GLOBOCAN 2022"],
    "Physical Medicine & Rehabilitation": ["wheelchair", "house", "wheelchair", "Discharged home,", "with no rehab plan.", 2.41, 2, " billion", "{n} people", "would benefit from rehabilitation.", "Cieza et al., Lancet 2020"],
    "Other": ["bubble", "book", "book", "A chatbot answer.", "A reference that does not exist.", 28.6, 1, "%", "{n} of references from GPT-4 were made up", "in one test. GPT-3.5: 39.6%. Bard: 91.4%.", "Chelli et al., JMIR 2024"]
  };
  /* Scene 1 and the fix rewritten to match the number where the old story told a different case. */
  var REWRITE = {
    "Anatomy": { s0: ["The dissection hall.", "Every nerve, named for the exam."] },
    "Orthopaedics": { s0: ["<em>11 PM.</em> Casualty.", "A fall at home. Fracture neck of femur, age 74."] },
    "Community Medicine": { s0: ["A PHC with 30,000 people.", "A cough in the queue, again."], fix: ["Guides hold the national programme protocols.", "Scheme Search finds what the family is covered for."] },
    "Otorhinolaryngology (ENT)": { s0: ["<em>Monday.</em> The OT list.", "Tympanoplasty, septoplasty, two tonsils."] },
    "Respiratory Medicine": { fix: ["ThoreX AI reads the film with you.", "Drugs shows each inhaler and its dose."] },
    "Gastroenterology": { s0: ["<em>The endoscopy list.</em>", "Ten scopes before lunch."], fix: ["Guides hold the protocols.", "Calculators hold the scores you are asked for."] },
    "Hepatology": { s0: ["An OPD ultrasound.", "Fatty liver, grade 2."], fix: ["Calculators hold MELD and the liver scores.", "Guides hold the workup."] },
    "Clinical Haematology": { s0: ["Hb 6.8.", "A tired 24 year old."], fix: ["Guides hold the anaemia workup.", "MaiK answers with its references."] },
    "Clinical Immunology": { s0: ["<em>Lunch hour.</em> Casualty.", "Prawns, then swollen lips, BP 80/50."], fix: ["Guides hold the anaphylaxis protocol:", "adrenaline into the thigh, first."] },
    "Critical Care Medicine": { s0: ["ICU, bed 3.", "Pneumonia, oxygen falling on the ventilator."], fix: ["Anaesthetica teaches lung-protective ventilation.", "ICU and Ward holds the drips."] },
    "Cardiothoracic & Vascular Surgery": { s0: ["Tearing chest pain,", "through to the back."] },
    "Surgical Gastroenterology": { s0: ["Anterior resection, day four.", "A low fever, a fast pulse."], fix: ["SURGx keeps the checklist and the notes.", "Speak the note; MaiK writes it."] },
    "Urology": { fix: ["SURGx for the procedure note.", "The Antibiogram for the urine bug."] },
    "Dentistry / OMFS": { s0: ["A white patch on the cheek.", "A tobacco chewer, 45."], fix: ["SURGx keeps the biopsy note.", "Documents drafts the referral."] },
    "Physical Medicine & Rehabilitation": { s0: ["Stroke, week two.", "Can she walk again?"] },
    "Other": { fix: ["On the phone, MaiK checks each claim against its library", "and removes what it cannot support. You decide."] }
  };
  /* Tool stories: the problem each tool exists for, with a number, after the first scene. [shape, n, dec, unit, line, line 2, source] */
  var FSTAT = {
    antibiogram: ["petri", 45, 0, "%", "Klebsiella that imipenem still treats: {n}", "down from 65% in 2016.", "ICMR AMRSN annual report 2020"],
    syndromes: ["clock", 7.6, 1, "%", "{n} lower survival", "for every hour the first antibiotic waits in septic shock.", "Kumar et al., Crit Care Med 2006"],
    dosecalc: ["syringe", 34, 0, "%", "{n} of near-miss drug errors in children", "were the wrong dose.", "Kaushal et al., JAMA 2001"],
    dosing: ["kidney", 13.2, 1, "%", "{n} of Indian adults have kidney disease,", "and every renal dose needs the GFR.", "Meta-analysis of Indian community studies, 2025"],
    insulin: ["syringe", 16.2, 1, "%", "Insulin: {n} of harmful medication errors,", "more than any other drug.", "MEDMARX, USP 2008"],
    electrolytes: ["drop", 44.9, 1, "%", "{n} of patients on hypertonic saline", "had sodium corrected too fast in 24 hours.", "Endocrine Connections 2022"],
    drugmenu: ["strip", 6.5, 1, "%", "{n} of hospital admissions", "are caused by a drug reaction.", "Pirmohamed et al., BMJ 2004"],
    interactions: ["venn", 52.7, 1, "%", "{n} of older inpatients", "have a possible drug interaction on admission.", "Inpatient audit, Puducherry, India"],
    askai: ["book", 28.6, 1, "%", "{n} of references from GPT-4 were made up", "in one test. GPT-3.5: 39.6%. Bard: 91.4%.", "Chelli et al., JMIR 2024"],
    guidelines: ["bubble", 82, 0, "%", "Chatbots repeated a planted false detail", "in 50% to {n} of cases.", "Omar et al., Communications Medicine 2025"],
    icu: ["lungs", 40, 0, "%", "About {n} of ARDS", "goes unrecognised by the treating team.", "LUNG SAFE, JAMA 2016"],
    codeblue: ["heart", 37.4, 1, "%", "{n} of compressions were too shallow,", "even from trained hospital teams.", "Abella et al., JAMA 2005"],
    hospital: ["shield", 134, 0, " million", "{n} adverse events a year", "in hospitals of low and middle income countries.", "WHO, patient safety"],
    ward: ["shield", 134, 0, " million", "{n} adverse events a year", "in hospitals of low and middle income countries.", "WHO, patient safety"],
    reasoning: ["heart", 33.8, 1, "%", "{n} of aortic dissections", "are first called something else.", "Systematic review, 2022"],
    kardiox: ["monitor", 69, 0, "%", "Practising doctors read ECGs right {n}", "of the time. A second read helps.", "Cook et al., JAMA Intern Med 2020"],
    kxlearn: ["monitor", 42, 0, "%", "Medical students read ECGs right {n}", "of the time. Training closes the gap.", "Cook et al., JAMA Intern Med 2020"],
    thorex: ["ribs", 90, 0, "%", "{n} of missed peripheral lung cancers", "were visible on the X-ray, looking back.", "Royal College of Radiologists audit"],
    retinalscan: ["eye", 16.9, 1, "%", "{n} of Indians over 50 with diabetes", "already have retinopathy.", "National Diabetic Retinopathy Survey 2015-19"],
    ophthalmos: ["eye", 16.9, 1, "%", "{n} of Indians over 50 with diabetes", "already have retinopathy.", "National Diabetic Retinopathy Survey 2015-19"],
    sknx: ["hand", 19, 0, "%", "Only 4 to {n} of textbook photos", "show disease on darker skin.", "Adelekun et al., JAAD 2021; Ebede and Papier 2006"],
    tokos: ["drop", 47, 0, "%", "{n} of maternal deaths in India", "are from haemorrhage.", "Million Death Study, India, 2001 to 2020"],
    narke: ["syringe", 133, 0, "", "One drug error in every {n} anaesthetics.", "Most are caught. Some are not.", "Webster et al., Anaesth Intensive Care 2001"],
    neo: ["baby", 19, 0, "", "{n} of every 1,000 babies in India", "die in their first month.", "Sample Registration System 2021"],
    atlas: ["eye", 5, 0, "%", "Up to {n} of imaging reads carry an error", "on any working day.", "RadioGraphics 2018 review"],
    prep: ["brain", 30, 0, "%", "About {n} of what you learn is left", "four years later, unless you revise it.", "Custers, review of knowledge retention, 2010"],
    surgx: ["clipboard", 1.5, 1, "%", "{n} of patients died before the checklist,", "0.8% after it.", "Haynes et al., NEJM 2009"],
    dictate: ["clock", 2, 0, "", "Nearly {n} hours of notes and desk work", "for every hour with patients.", "Sinsky et al., Ann Intern Med 2016"],
    docs: ["clock", 2, 0, "", "Nearly {n} hours of notes and desk work", "for every hour with patients.", "Sinsky et al., Ann Intern Med 2016"],
    queue: ["clock", 27, 0, "%", "Doctors spent {n} of the clinic day with patients,", "49% on screens and paperwork.", "Sinsky et al., Ann Intern Med 2016"],
    followcare: ["pill", 50, 0, "%", "About {n} of patients with a long-term illness", "take their medicines as prescribed. Fewer in India.", "WHO, Adherence to long-term therapies, 2003"],
    maitri: ["pill", 50, 0, "%", "About {n} of patients with a long-term illness", "take their medicines as prescribed.", "WHO, Adherence to long-term therapies, 2003"],
    research: ["book", 47, 0, "%", "{n} of the references ChatGPT wrote", "for medical papers did not exist.", "Bhattacharyya et al., Cureus 2023"],
    staging: ["dna", 1461427, 0, "", "{n} new cancers", "in India in 2022.", "ICMR-NCRP, IJMR 2022"],
    oncotree: ["cell", 9, 0, "", "One in {n} Indians", "will get cancer in their lifetime.", "ICMR-NCRP, IJMR 2022"],
    oncohome: ["trefoil", 28.5, 1, "%", "Only {n} of cancer patients in India", "get radiotherapy. About 58% need it.", "ICMR, BMC Cancer 2024"],
    icdsearch: ["cert", 22.5, 1, "%", "Only {n} of deaths in India", "are medically certified with a cause.", "MCCD Report 2020, Registrar General of India"],
    pglog: ["clock", 2, 0, "", "Nearly {n} hours of desk work", "for every hour with patients. Logs pile up too.", "Sinsky et al., Ann Intern Med 2016"]
  };

  function slug(name) { return String(name || "").toLowerCase().replace(/[^a-z]/g, ""); }
  var BY_SLUG = {}; for (var k in SPEC) if (SPEC.hasOwnProperty(k)) BY_SLUG[slug(k)] = k;

  var FX = ["rain", "swirl", null, null], HAP = ["land", "tap", "tap", "tap"];
  function scene(id, a, i) { var o = { id: id, shape: a[0], lines: a[2] ? [a[1], a[2]] : [a[1]], pal: "ink", hap: HAP[i] || "tap", hold: 1 }; if (FX[i]) o.fx = FX[i]; return o; }
  function goScene(lines, cta) { return { id: "go", lines: lines, shape: "logo-smd", pal: "ink", hap: "bloom", fx: "burst", cta: cta }; }

  // Indian digit grouping, as onboard-story.js shows it while counting.
  function fmtIN(n) { var t = String(Math.round(n)), last = t.slice(-3), rest = t.slice(0, -3); return (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + last; }
  /* The number scene: the signature shape cracked apart, the number counting up to land with a scatter. */
  function statScene(id, shape, n, dec, unit, l1, l2, src) {
    var shown = (dec ? n.toFixed(dec) : fmtIN(n)) + unit;
    return { id: id, shape: shape, broken: true, lines: [l1.replace("{n}", "<em>" + shown + "</em>"), l2], count: n, dec: dec, unit: unit, src: "Reference: " + src, pal: "ink", hap: "scatter", fx: "burst", hold: 1 };
  }
  /* The story for a specialty and role: the moment, the mistake, the number, the fix, the role scene, then go. */
  function specScenes(spec, role) {
    var S = SPEC[spec], P = PROB[spec]; if (!S) return null;
    var out, rw = REWRITE[spec] || {};
    if (P) {
      var m0 = rw.s0 || [S.s[0][1], S.s[0][2]], fx = rw.fix || [S.s[2][1], S.s[2][2]];
      out = [
        { id: "s0", shape: P[0], lines: m0[1] ? m0 : [m0[0]], pal: "ink", hap: "land", fx: "rain", hold: 1 },
        { id: "miss", shape: P[1], lines: [P[3], P[4]], pal: "ink", hap: "warn", hold: 1 },
        statScene("stat", P[2], P[5], P[6], P[7], P[8], P[9], P[10]),
        { id: "fix", shape: P[2], spark: true, lines: fx[1] ? fx : [fx[0]], pal: "ink", hap: "bloom", fx: "swirl", hold: 1 }
      ];
    } else out = S.s.map(function (a, i) { return scene("s" + i, a, i); });
    if (ROLE[role]) out.push(scene("role", ROLE[role], 3));
    var demo = role === "clinic" ? "clinic" : S.demo;
    out.push(demo ? goScene(["An example patient, not a real one.", "Try it. About a minute."], DEMO_CTA[demo]) : goScene(["Example patients, not real ones.", "Now, your toolkit."], "See your toolkit"));
    return out;
  }
  function demoFor(spec, role) { if (role === "clinic") return "clinic"; var S = SPEC[spec]; return S ? S.demo : null; }
  function featureScenes(act) {
    var f = FEATURE[act]; if (!f) return null;
    var out = f[1].map(function (a, i) { return scene("f" + i, a, i); }), st = FSTAT[act];
    // The problem the tool exists for goes second, right after the moment; the tool's answer re-forms the shape.
    if (st) { out.splice(1, 0, statScene("stat", st[0], st[1], st[2], st[3], st[4], st[5], st[6])); out[2].shape = st[0]; out[2].spark = true; out[2].hap = "bloom"; }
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

  var API = { SPEC: SPEC, ROLE: ROLE, FEATURE: FEATURE, PROB: PROB, REWRITE: REWRITE, FSTAT: FSTAT, slug: slug, specScenes: specScenes, featureScenes: featureScenes, trackFor: trackFor, scenesFor: scenesFor, demoFor: demoFor, toolsOf: toolsOf };
  if (NODE) { module.exports = API; return; }
  G.SMD_TALES = API;
})(typeof window !== "undefined" ? window : this);
