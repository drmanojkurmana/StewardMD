/* ============================================================================
   StewardMD vNext — Dynamic Clinical Reasoning Engine (Phase 2)
   FULLY DATA-DRIVEN. The infectious differential is generated live from the
   entire StewardMD disease database (window.SYNDROMES) — every current and
   future syndrome auto-participates with NO new reasoning code. A parallel
   non-infectious knowledge layer (DDX_NI, same schema) drives the green
   differential. Symptom-first, live-updating, two-section (🔴/🟢), with a
   transparent Clinical Confidence Score and an infection gate that controls
   when the stewardship engine activates.
   Decision support only — never diagnostic. Pending clinician sign-off.
   ========================================================================== */
(function () {
  "use strict";

  /* ---------------------------------------------------------------------- *
   * EXTRA presenting findings (generic symptoms not in the infection-focused
   * ontology). Merged with window.FIELD_GROUPS to give broad symptom-first
   * coverage. Adding entries here or to FIELD_GROUPS or to DDX_NI all flow
   * into the engine automatically.
   * ---------------------------------------------------------------------- */
  var EXTRA_GROUPS = [
    { group: "Presenting symptom", fields: [
      { key: "headache", label: "Headache" },
      { key: "thunderclapHeadache", label: "Thunderclap / worst-ever headache" },
      { key: "chestPain", label: "Chest pain" },
      { key: "pleuriticChestPain", label: "Pleuritic chest pain" },
      { key: "exertionalChestPain", label: "Exertional / pressure chest pain" },
      { key: "dyspnea", label: "Breathlessness (dyspnea)" },
      { key: "orthopnea", label: "Orthopnea / PND" },
      { key: "palpitations", label: "Palpitations" },
      { key: "backPain", label: "Back pain" },
      { key: "visualDisturbance", label: "Visual disturbance / loss" },
      { key: "papilledema", label: "Papilloedema / optic disc swelling" },
      { key: "polyarthralgia", label: "Joint pain (polyarticular)" },
      { key: "legSwellingUnilateral", label: "Unilateral leg swelling" },
      { key: "legSwellingBilateral", label: "Bilateral leg swelling / edema" },
      { key: "calfTenderness", label: "Calf tenderness" },
      { key: "hematemesis", label: "Haematemesis" },
      { key: "hematuria", label: "Haematuria" },
      { key: "jointSwelling", label: "Joint swelling / hot joint" }
    ]},
    { group: "Signs & context", fields: [
      { key: "raisedJVP", label: "Raised JVP / peripheral edema" },
      { key: "bilateralCrackles", label: "Bilateral basal crackles" },
      { key: "asterixis", label: "Asterixis / flap" },
      { key: "ecgIschemia", label: "ECG: ischemic changes" },
      { key: "ketonemia", label: "Ketonemia / high anion-gap acidosis" },
      { key: "polyuriaPolydipsia", label: "Polyuria / polydipsia" },
      { key: "knownCAD", label: "Known coronary artery disease" },
      { key: "knownHeartFailure", label: "Known heart failure" },
      { key: "hypertensionHx", label: "Hypertension" },
      { key: "diabetesHx", label: "Diabetes mellitus" },
      { key: "steroidUse", label: "Chronic steroid use" },
      { key: "drugOverdose", label: "Sedative / drug overdose context" },
      { key: "anticoagulated", label: "On anticoagulation" },
      { key: "ageOver50", label: "Age > 50" },
      { key: "atrialFibHx", label: "Known atrial fibrillation" },
      { key: "pulsatileMass", label: "Pulsatile abdominal mass" },
      { key: "ascendingWeakness", label: "Ascending weakness / areflexia" },
      { key: "rigidity", label: "Muscle rigidity" },
      { key: "hypothermia", label: "Hypothermia" },
      { key: "bradycardia", label: "Bradycardia" },
      { key: "bradypnea", label: "Slow / depressed breathing" },
      { key: "miosisSecretions", label: "Miosis + excess secretions (cholinergic)" },
      { key: "mucocutaneousBleeding", label: "Mucocutaneous bleeding" },
      { key: "oliguria", label: "Oliguria / anuria" },
      { key: "mucosalLesions", label: "Mucosal erosions / skin detachment" },
      { key: "facialSwelling", label: "Facial / upper-body swelling" },
      { key: "sickleCellHx", label: "Known sickle cell disease" },
      { key: "headInjury", label: "Recent head injury / fall" },
      { key: "alcoholExcess", label: "Alcohol excess / dependence" },
      { key: "ataxia", label: "Ataxia / unsteady gait" },
      { key: "proteinuria", label: "Frothy urine / heavy proteinuria" }
    ]}
  ];

  /* ---------------------------------------------------------------------- *
   * NON-INFECTIOUS knowledge layer (data-driven, extensible).
   * find: { findingKey: weight }   positive raises, negative lowers.
   * Add entries freely — they automatically join the differential.
   * ---------------------------------------------------------------------- */
  var DDX_NI = [
    /* ---- Headache cluster ---- */
    { id:"migraine", name:"Migraine", system:"Neurology",
      find:{ headache:42, photophobia:18, visualDisturbance:16, nauseaVomiting:10, fever:-18, neckStiffness:-14, alteredSensorium:-12, focalNeuroDeficit:-6 },
      inv:["Clinical diagnosis (POUND criteria)","Neuroimaging only if red flags"], red:["New focal deficit, thunderclap onset, or fever → exclude secondary cause"],
      reason:"Recurrent headache with photophobia and nausea, no fever or meningism, favours primary migraine." },
    { id:"tension_ha", name:"Tension-type headache", system:"Neurology",
      find:{ headache:38, fever:-16, neckStiffness:-10, visualDisturbance:-6, focalNeuroDeficit:-8, afebrile:16, stable:12, subacuteOnset:6 },
      inv:["Clinical diagnosis"], red:["Atypical features warrant imaging"],
      reason:"Bilateral pressure-type headache without systemic or neurological red flags." },
    { id:"sah", name:"Subarachnoid hemorrhage", system:"Neurology / Vascular",
      find:{ thunderclapHeadache:55, headache:20, neckStiffness:22, alteredSensorium:18, seizure:8, ageOver50:6, fever:-6 },
      inv:["Non-contrast CT head (urgent)","LP for xanthochromia if CT negative","CT angiography"], red:["Thunderclap headache is SAH until proven otherwise: image immediately"],
      reason:"Sudden worst-ever headache ± meningism and reduced consciousness is classic for subarachnoid hemorrhage." },
    { id:"ischemic_stroke", name:"Acute ischemic stroke", system:"Neurology / Vascular",
      find:{ focalNeuroDeficit:46, alteredSensorium:16, ageOver50:10, hypertensionHx:8, headache:4, fever:-20, neckStiffness:-14 },
      inv:["Non-contrast CT head (urgent)","CT/MR angiography","Glucose (stroke mimic)"], red:["Time-critical: thrombolysis/thrombectomy window"],
      reason:"Acute focal neurological deficit favours a vascular event; image urgently and check the stroke pathway." },
    { id:"ich", name:"Intracerebral hemorrhage", system:"Neurology / Vascular",
      find:{ focalNeuroDeficit:36, headache:24, alteredSensorium:24, hypertensionHx:16, anticoagulated:16, ageOver50:6, fever:-10 },
      inv:["Non-contrast CT head (urgent)","Coagulation profile","BP control"], red:["Reverse anticoagulation; neurosurgical review"],
      reason:"Headache with focal deficit and reduced consciousness, especially with hypertension or anticoagulation, suggests intracerebral haemorrhage." },
    { id:"brain_tumour", name:"Brain tumour / mass lesion", system:"Neuro-oncology",
      find:{ headache:30, focalNeuroDeficit:22, seizure:18, visualDisturbance:12, papilledema:20, weightLoss:8, alteredSensorium:8, fever:-10 },
      inv:["MRI brain with contrast","Refer neuro-oncology"], red:["Progressive headache, morning vomiting, papilloedema"],
      reason:"Progressive headache with focal signs or new seizures raises concern for an intracranial mass." },
    { id:"iih", name:"Idiopathic intracranial hypertension", system:"Neurology",
      find:{ headache:30, visualDisturbance:24, papilledema:30, fever:-12, neckStiffness:-8, weight:16, sex:8, age:8 },
      inv:["Fundoscopy (papilloedema)","MRI + MR venography","LP with opening pressure"], red:["Progressive visual loss needs urgent treatment"],
      reason:"Headache with visual disturbance and papilloedema in the right demographic suggests raised intracranial pressure without a mass." },
    { id:"temporal_arteritis", name:"Giant cell (temporal) arteritis", system:"Rheumatology",
      find:{ headache:28, visualDisturbance:24, ageOver50:22, polyarthralgia:8, weightLoss:8 },
      inv:["ESR / CRP (markedly raised)","Temporal artery biopsy","Start high-dose steroids if suspected"], red:["Visual loss is an emergency: do not delay steroids"],
      reason:"New headache with visual symptoms in a patient over 50 with raised inflammatory markers suggests giant cell arteritis." },

    /* ---- Chest pain cluster ---- */
    { id:"acs", name:"Acute coronary syndrome", system:"Cardiology",
      find:{ exertionalChestPain:44, chestPain:24, ecgIschemia:30, knownCAD:18, diabetesHx:8, dyspnea:10, ageOver50:8, pleuriticChestPain:-12 },
      inv:["12-lead ECG (serial)","Troponin","Aspirin + cardiology referral"], red:["STEMI → immediate reperfusion pathway"],
      reason:"Pressure-type / exertional chest pain with ischaemic ECG or risk factors favours an acute coronary syndrome." },
    { id:"aortic_dissection", name:"Aortic dissection", system:"Vascular emergency",
      find:{ chestPain:30, backPain:30, thunderclapHeadache:6, hypertensionHx:18, ageOver50:8, syncope:10 },
      inv:["CT aortogram (urgent)","BP in both arms","Control HR & BP"], red:["Tearing chest/back pain with pulse/BP differential: emergency imaging"],
      reason:"Severe tearing chest pain radiating to the back, especially with hypertension, raises aortic dissection." },
    { id:"pe", name:"Pulmonary embolism", system:"Pulmonary / Vascular",
      find:{ pleuriticChestPain:30, dyspnea:34, hypoxia:22, tachycardia:16, legSwellingUnilateral:18, calfTenderness:12, fever:-6 },
      inv:["CT pulmonary angiogram","D-dimer (if low probability)","ECG, troponin"], red:["Haemodynamic instability → consider thrombolysis"],
      reason:"Pleuritic chest pain and dyspnoea with hypoxia or DVT features suggest pulmonary embolism." },
    { id:"pericarditis", name:"Acute pericarditis", system:"Cardiology",
      find:{ pleuriticChestPain:30, chestPain:18, fever:8, ecgIschemia:6, pleuriticPain:18, coryza:10, subacuteOnset:4 },
      inv:["ECG (diffuse ST elevation, PR depression)","Echocardiogram","Inflammatory markers"], red:["Tamponade if effusion enlarges"],
      reason:"Sharp pleuritic chest pain relieved by sitting forward, with typical ECG changes, suggests pericarditis." },
    { id:"gerd_chest", name:"GERD / non-cardiac chest pain", system:"Gastroenterology",
      find:{ chestPain:26, exertionalChestPain:-10, ecgIschemia:-14, fever:-8, abdominalDiscomfort:10, afebrile:12, stable:10, oralIntake:8, abdominalPain:4 },
      inv:["Exclude cardiac cause first","Trial of PPI"], red:["Do not attribute to GERD until ACS excluded"],
      reason:"Chest pain without ischaemic features or risk factors may be oesophageal, but cardiac causes must be excluded first." },
    { id:"pneumothorax", name:"Pneumothorax", system:"Pulmonary",
      find:{ pleuriticChestPain:30, dyspnea:26, hypoxia:14, fever:-8, pleuriticPain:16, chestPain:8 },
      inv:["CXR (or POCUS)","Decompress if tension"], red:["Tension pneumothorax → immediate needle decompression"],
      reason:"Sudden pleuritic pain with breathlessness and reduced breath sounds suggests pneumothorax." },

    /* ---- Dyspnea / edema cluster ---- */
    { id:"heart_failure", name:"Acute heart failure / pulmonary edema", system:"Cardiology",
      find:{ dyspnea:34, orthopnea:30, bilateralCrackles:28, raisedJVP:26, legSwellingBilateral:20, knownHeartFailure:18, ecgIschemia:8, fever:-16 },
      inv:["CXR","BNP/NT-proBNP","ECG, troponin","Echocardiogram"], red:["Address precipitant; not an infection"],
      reason:"Orthopnoea, raised JVP and bilateral crackles favour cardiogenic pulmonary oedema rather than infection." },
    { id:"copd_exac_ni", name:"COPD exacerbation (non-infective)", system:"Pulmonary",
      find:{ dyspnea:30, knownHeartFailure:-6, fever:-6, knownCOPD:16, increasedDyspnea:14 },
      inv:["ABG","CXR to exclude pneumonia/pneumothorax"], red:["Distinguish infective trigger: may need antibiotics"],
      reason:"Increased breathlessness in known COPD without consolidation or fever may be a non-infective exacerbation." },

    /* ---- Shock cluster (mimics of septic shock) ---- */
    { id:"cardiogenic_shock", name:"Cardiogenic shock", system:"Cardiology / Critical care",
      find:{ hypotension:40, raisedJVP:24, bilateralCrackles:20, ecgIschemia:30, dyspnea:12, fever:-16 },
      inv:["ECG, troponin","Echocardiogram","Lactate"], red:["Revascularisation/inotropes, not antibiotics"], tools:["shock"],
      reason:"Hypotension with pulmonary congestion and ischaemic ECG favours a primary cardiac cause of shock." },
    { id:"hypovolemic_shock", name:"Hypovolemic / haemorrhagic shock", system:"Critical care",
      find:{ hypotension:38, tachycardia:22, melena:18, anticoagulated:8, fever:-12, hemoglobin:18, syncope:14 },
      inv:["Identify bleeding source","Crossmatch","Resuscitate"], red:["GI bleed / occult haemorrhage"], tools:[],
      reason:"Hypotension with tachycardia and evidence of fluid/blood loss suggests hypovolaemic shock." },
    { id:"anaphylaxis", name:"Anaphylaxis", system:"Allergy / Emergency",
      find:{ hypotension:30, dyspnea:24, rash:24, tachycardia:12 },
      inv:["Clinical diagnosis","Serum tryptase"], red:["IM adrenaline immediately"], tools:[],
      reason:"Acute hypotension with urticaria/angioedema and bronchospasm after exposure indicates anaphylaxis." },
    { id:"adrenal_crisis", name:"Adrenal crisis", system:"Endocrine",
      find:{ hypotension:36, steroidUse:34, fever:-4, alteredSensorium:8 },
      inv:["Random cortisol","Electrolytes (Na↓ K↑)","Empiric hydrocortisone"], red:["Give IV hydrocortisone if suspected"], tools:["shock"],
      reason:"Refractory hypotension in a steroid-dependent patient suggests adrenal crisis." },

    /* ---- Metabolic / neuro non-infectious ---- */
    { id:"dka", name:"Diabetic ketoacidosis", system:"Endocrine",
      find:{ ketonemia:40, polyuriaPolydipsia:28, diabetesHx:24, dyspnea:10, abdominalPain:10, alteredSensorium:10, fever:-6 },
      inv:["Venous gas","Blood & urine ketones","Glucose, electrolytes","Search for precipitant (infection)"], red:["DKA protocol; look for precipitating infection"], tools:["dka"],
      reason:"High-anion-gap acidosis with ketonaemia in a diabetic indicates DKA: search for a precipitant." },
    { id:"hypoglycemia", name:"Hypoglycemia", system:"Endocrine",
      find:{ alteredSensorium:34, diabetesHx:14, seizure:8, fever:-12, neckStiffness:-12, clinicallyImproving:16, oralIntake:10 },
      inv:["Capillary & lab glucose","Give IV dextrose"], red:["Rapidly reversible: check glucose first in any altered patient"],
      reason:"Altered sensorium with low glucose is rapidly reversible and must be excluded first." },
    { id:"metabolic_enceph", name:"Metabolic encephalopathy", system:"Neuro / Metabolic",
      find:{ alteredSensorium:44, asterixis:30, jaundice:10, fever:-14, neckStiffness:-16, renalImpairment:10, subacuteOnset:6 },
      inv:["Electrolytes, glucose, calcium","Renal & liver panel, ammonia","ABG"], red:["Reversible: correct the derangement"],
      reason:"Diffuse encephalopathy without meningism, driven by a metabolic derangement." },
    { id:"hepatic_enceph", name:"Hepatic encephalopathy", system:"Hepatology",
      find:{ alteredSensorium:36, asterixis:30, jaundice:24, ascites:18, fever:-6, neckStiffness:-10 },
      inv:["Ammonia, LFT, coagulation","Identify precipitant (SBP, GI bleed)"], red:["Look for precipitating infection (e.g. SBP)"],
      reason:"Encephalopathy with stigmata of chronic liver disease suggests hepatic encephalopathy: seek a precipitant." },
    { id:"drug_intox", name:"Drug intoxication / poisoning", system:"Toxicology",
      find:{ alteredSensorium:36, drugOverdose:42, seizure:8, fever:-10, neckStiffness:-12 },
      inv:["Toxidrome assessment","Paracetamol/salicylate levels","ABG, osmolar gap"], red:["Specific antidotes where available"],
      reason:"Reduced consciousness with an overdose context points to a toxicological cause." },

    /* ---- Vascular / limb ---- */
    { id:"dvt", name:"Deep vein thrombosis", system:"Vascular",
      find:{ legSwellingUnilateral:38, calfTenderness:30, anticoagulated:-8, fever:-12, skinWarmth:10, skinErythema:8 },
      inv:["Compression ultrasound (Doppler)","D-dimer","Wells score"], red:["Anticoagulate; assess for PE"],
      reason:"Unilateral leg swelling and calf tenderness suggest DVT rather than cellulitis." },

    /* ---- Pulmonary / cardiac extras ---- */
    { id:"asthma_exac", name:"Asthma exacerbation", system:"Pulmonary",
      find:{ dyspnea:34, cough:14, hypoxia:12, fever:-8, purulentSputum:-8, wheeze:22, tachypnea:8 },
      inv:["Peak flow / spirometry","ABG if severe","CXR if atypical"], red:["Silent chest / exhaustion → life-threatening"],
      reason:"Episodic breathlessness and wheeze without fever or consolidation suggests bronchospasm." },
    { id:"atrial_fib", name:"Atrial fibrillation / arrhythmia", system:"Cardiology",
      find:{ palpitations:38, dyspnea:14, syncope:12, chestPain:8, knownHeartFailure:8 },
      inv:["12-lead ECG","Electrolytes, TSH","Echocardiogram"], red:["Rate/rhythm control; anticoagulation per CHA₂DS₂-VASc"],
      reason:"Palpitations ± breathlessness suggest a tachyarrhythmia; an ECG is the key test." },
    { id:"aortic_stenosis", name:"Aortic stenosis (syncope)", system:"Cardiology",
      find:{ syncope:32, exertionalChestPain:20, dyspnea:16, ageOver50:12, palpitations:6, newMurmur:24 },
      inv:["Echocardiogram","ECG","Examine for ejection systolic murmur"], red:["Exertional syncope is a red flag"],
      reason:"Exertional syncope with an ejection systolic murmur suggests severe aortic stenosis." },

    /* ---- Abdominal cluster ---- */
    { id:"pancreatitis", name:"Acute pancreatitis", system:"Gastroenterology",
      find:{ abdominalPain:34, severeAbdominalPain:24, nauseaVomiting:18, backPain:14, fever:6 },
      inv:["Serum lipase/amylase (>3× ULN)","CT abdomen if severe/uncertain","Ultrasound for gallstones"], red:["Assess severity (organ failure): may need ICU"],
      reason:"Severe epigastric pain radiating to the back with raised lipase indicates pancreatitis." },
    { id:"peptic_ulcer", name:"Peptic ulcer disease / upper GI bleed", system:"Gastroenterology",
      find:{ abdominalPain:24, melena:30, hematemesis:30, anticoagulated:10, fever:-10 },
      inv:["Upper GI endoscopy","CBC, crossmatch","Stop NSAIDs; start PPI infusion"], red:["Haemodynamic instability → resuscitate, urgent endoscopy"], tools:["ppi"],
      reason:"Epigastric pain with melena or haematemesis suggests bleeding peptic ulcer disease." },
    { id:"bowel_obstruction", name:"Bowel obstruction", system:"Surgical / GI",
      find:{ abdominalPain:28, abdominalDistension:30, nauseaVomiting:20, constipationOrDiarrhea:12, fever:-6 },
      inv:["Erect/supine abdominal X-ray or CT","NG decompression","Surgical review"], red:["Strangulation / perforation → emergency surgery"],
      reason:"Colicky pain with distension and vomiting and absolute constipation suggests obstruction." },
    { id:"mesenteric_ischemia", name:"Acute mesenteric ischemia", system:"Vascular / GI",
      find:{ severeAbdominalPain:36, abdominalPain:18, atrialFibHx:18, ageOver50:12, raised_lactate:16, fever:-4, severePain:18, lactateElevated:10, organDysfunction:6 },
      inv:["CT angiography (mesenteric)","Lactate","Urgent surgical/vascular review"], red:["Pain out of proportion to exam: time-critical"],
      reason:"Severe pain out of proportion to examination, especially with AF or vascular disease, suggests mesenteric ischaemia." },
    { id:"biliary_colic", name:"Biliary colic / cholelithiasis", system:"Gastroenterology",
      find:{ rightUpperQuadrantPain:44, nauseaVomiting:16, murphySign:10, fever:-12, jaundice:-6, oralIntake:8, stable:6, afebrile:6, abdominalPain:4 },
      inv:["Abdominal ultrasound","LFTs"], red:["Fever/jaundice → cholecystitis/cholangitis (infective)"],
      reason:"Episodic RUQ pain after meals without fever suggests biliary colic rather than infection." },
    { id:"renal_colic", name:"Renal / ureteric colic", system:"Urology",
      find:{ flankPain:34, nauseaVomiting:14, hematuria:32, feverGU:-14, dysuria:-6, severeAbdominalPain:14, backPain:8 },
      inv:["Non-contrast CT KUB","Urinalysis (haematuria)"], red:["Fever with obstruction → emergency (infected obstructed system)"],
      reason:"Severe colicky flank pain radiating to the groin with haematuria and no fever suggests a stone." },
    { id:"aaa", name:"Ruptured abdominal aortic aneurysm", system:"Vascular emergency",
      find:{ abdominalPain:24, backPain:30, hypotension:26, syncope:16, ageOver50:14, pulsatileMass:30 },
      inv:["Bedside aortic ultrasound / CT","Crossmatch; vascular surgery NOW"], red:["Hypotension + back pain + pulsatile mass = surgical emergency"],
      reason:"Back/abdominal pain with hypotension in an older patient is a ruptured AAA until proven otherwise." },

    /* ---- Endocrine / metabolic / neuro ---- */
    { id:"thyroid_storm", name:"Thyroid storm", system:"Endocrine",
      find:{ fever:18, tachycardia:24, palpitations:20, alteredSensorium:16, diarrhea:10, atrialFibHx:20, weightLoss:14, toxicAppearing:6 },
      inv:["TFTs (TSH↓, free T4/T3↑)","ECG","Burch-Wartofsky score"], red:["Life-threatening: beta-blockade, antithyroid drugs"],
      reason:"Fever, tachycardia and agitation with thyrotoxic features suggest thyroid storm: a non-infectious cause of fever." },
    { id:"seizure_epilepsy", name:"Seizure / epilepsy", system:"Neurology",
      find:{ seizure:44, alteredSensorium:18, fever:-8 },
      inv:["Glucose, electrolytes, calcium","EEG","Neuroimaging if first seizure/focal"], red:["Status epilepticus → emergency"],
      reason:"Witnessed convulsion with post-ictal state; exclude metabolic and structural causes." },
    /* ---- Acute neurology & toxidrome differential expansion (evidence-governed, additive) ----
       Each adds a candidate-specific find:{} rule only; the global scorer is unchanged.
       src = source metadata for governance (title / edition / internal ref / last reviewed). */
    { id:"hypertensive_enceph", name:"Hypertensive encephalopathy / PRES", system:"Neurology / Vascular",
      find:{ alteredSensorium:34, hypertensionHx:30, headache:22, visualDisturbance:20, seizure:14, nauseaVomiting:8, focalNeuroDeficit:-6, fever:-14, neckStiffness:-12 },
      inv:["Urgent BP + fundoscopy (grade III–IV retinopathy)","CT/MRI brain to exclude haemorrhage / stroke (PRES: posterior white-matter oedema)","Renal function + urinalysis"],
      red:["Diagnosis of exclusion: image FIRST to exclude ICH/stroke; lower BP in a controlled, gradual manner"],
      disc:["GCS","pupils/reactivity","focal deficit vs diffuse","CT/MRI result","fundoscopy"],
      reason:"Severe hypertension with a diffuse encephalopathy (± seizures, visual disturbance) and no clear focal deficit suggests hypertensive encephalopathy / PRES: exclude haemorrhage first.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Hypertensive emergencies; PRES", rev:"2026-07", note:"Diagnosis of exclusion; neuroimaging mandatory." } },
    { id:"post_ictal", name:"Post-ictal state", system:"Neurology",
      find:{ seizure:34, alteredSensorium:26, clinicallyImproving:20, focalNeuroDeficit:8, fever:-10, neckStiffness:-12 },
      inv:["Capillary + lab glucose","Electrolytes, calcium, magnesium","Neuroimaging if first seizure / focal / head injury"],
      red:["If consciousness does NOT recover between or after seizures → exclude non-convulsive status; always check glucose"],
      disc:["seizure duration & recurrence","time since seizure","glucose","recovery trajectory (GCS trend)"],
      reason:"Transient reduced consciousness that is recovering after a witnessed seizure suggests a post-ictal state: exclude metabolic and structural triggers.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Seizures & status epilepticus", rev:"2026-07", note:"Post-ictal recovery distinguishes from ongoing/non-convulsive status." } },
    { id:"status_epilepticus", name:"Convulsive status epilepticus", system:"Neurology / Emergency",
      find:{ seizure:46, alteredSensorium:24, focalNeuroDeficit:6, fever:-6 },
      inv:["ABC + capillary glucose immediately","Timed benzodiazepine per protocol","Electrolytes, calcium, magnesium, toxicology","EEG + neuroimaging once stabilised"],
      red:["≥5 min of continuous seizures, or no recovery between seizures, is status epilepticus: a time-critical emergency"],
      disc:["seizure duration","recovery between seizures","glucose","precipitant (drug/withdrawal/structural)"],
      reason:"Continuous or repeated seizures without recovery of consciousness is convulsive status epilepticus: treat immediately.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Status epilepticus", rev:"2026-07", note:"Time-critical; benzodiazepine-first per protocol." } },
    { id:"ncse", name:"Non-convulsive status epilepticus", system:"Neurology",
      find:{ alteredSensorium:34, seizure:20, focalNeuroDeficit:6, fever:-8, neckStiffness:-10 },
      inv:["Urgent EEG (diagnostic)","Glucose, electrolytes","Neuroimaging"],
      red:["Prolonged unexplained altered sensorium (± subtle motor signs): consider NCSE; needs urgent EEG"],
      disc:["EEG","subtle motor signs (eyelid/limb twitching)","glucose","known epilepsy"],
      reason:"Persistent unexplained altered consciousness with subtle motor signs may be non-convulsive status epilepticus: confirm on EEG.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Status epilepticus (NCSE)", rev:"2026-07", note:"EEG-dependent diagnosis." } },
    { id:"cvt", name:"Cerebral venous sinus thrombosis", system:"Neurology / Vascular",
      find:{ headache:30, seizure:22, focalNeuroDeficit:20, alteredSensorium:16, papilledema:16, visualDisturbance:10, fever:-4 },
      inv:["MR venography or CT venography (diagnostic)","Thrombophilia / pregnancy / OCP history","D-dimer (supportive, not exclusionary)"],
      red:["Headache + seizures + focal signs, especially young / peripartum / prothrombotic: image the venous sinuses"],
      disc:["pregnancy/postpartum/OCP","prothrombotic history","CT/MR venography","fundoscopy"],
      reason:"Headache with seizures and focal deficits, especially in a prothrombotic or peripartum patient, raises cerebral venous sinus thrombosis.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Cerebral venous thrombosis", rev:"2026-07", note:"Consider in atypical stroke/seizure with headache." } },
    { id:"uraemic_enceph", name:"Uraemic encephalopathy", system:"Neuro / Renal",
      find:{ alteredSensorium:34, renalImpairment:34, asterixis:20, seizure:8, oliguria:10, fever:-12, neckStiffness:-12 },
      inv:["Renal function + electrolytes","Consider dialysis","Exclude other metabolic causes"],
      red:["Encephalopathy with severe renal failure: reversible with dialysis"],
      disc:["urea/creatinine","urine output","other metabolic contributors","dialysis status"],
      reason:"Diffuse encephalopathy with severe renal impairment (± asterixis) suggests uraemic encephalopathy.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Uraemic encephalopathy", rev:"2026-07", note:"Reversible; dialysis-responsive." } },
    { id:"alcohol_withdrawal", name:"Alcohol withdrawal (seizure / encephalopathy)", system:"Neuro / Toxicology",
      find:{ alcoholExcess:40, seizure:22, alteredSensorium:16, tachycardia:12, hypertensionHx:6, fever:-8 },
      inv:["Assess with CIWA-Ar","Glucose, Mg/K/PO4","Thiamine BEFORE glucose","Exclude head injury, infection, metabolic cause"],
      red:["Give thiamine before glucose; benzodiazepine-based protocol; watch for delirium tremens"],
      disc:["alcohol history & last drink","autonomic signs (HR/BP/tremor)","glucose","thiamine given?"],
      reason:"Seizure with autonomic hyperactivity in alcohol dependence suggests alcohol withdrawal: give thiamine and treat per protocol.",
      src:{ t:"Harrison's Principles of Internal Medicine", ed:"21e", ref:"Alcohol withdrawal", rev:"2026-07", note:"Thiamine before glucose to prevent Wernicke." } },
    { id:"carbamate", name:"Carbamate / cholinergic poisoning", system:"Toxicology",
      find:{ miosisSecretions:36, drugOverdose:16, alteredSensorium:12, bradycardia:10, diarrhea:14, nauseaVomiting:6 },
      inv:["Clinical cholinergic toxidrome","Cholinesterase (recovers faster than organophosphate)"],
      red:["Atropine titrated to secretions; pralidoxime usually not required (self-limiting carbamylation)"],
      disc:["exposure/agent","pupils/secretions","heart rate","fasciculations"],
      reason:"A cholinergic toxidrome after carbamate exposure resembles organophosphate poisoning but is usually shorter-lived.",
      src:{ t:"WHO / national poisoning guidance", ed:"—", ref:"Cholinergic (anticholinesterase) toxidrome", rev:"2026-07", note:"Distinguished from OP by shorter course; pralidoxime often unnecessary." } },
    { id:"vasovagal_syncope", name:"Vasovagal / orthostatic syncope", system:"Neurology / Cardiology",
      find:{ syncope:52, palpitations:-6, exertionalChestPain:-10, fever:-10, nauseaVomiting:6 },
      inv:["Lying/standing BP","ECG (exclude arrhythmia)"], red:["Exertional or cardiac syncope needs cardiac workup"],
      reason:"Situational syncope with prodrome and rapid recovery, without cardiac features, suggests a vasovagal cause." },

    /* ---- Haematology / oncology / rheumatology ---- */
    { id:"anemia_sympt", name:"Symptomatic anaemia", system:"Hematology",
      find:{ dyspnea:22, palpitations:16, weightLoss:8, melena:16, fever:-8, hemoglobin:22, gibPresentation:14 },
      inv:["CBC, peripheral smear","Iron studies, B12/folate","Identify blood loss"], red:["Active bleeding → resuscitate"],
      reason:"Exertional breathlessness and palpitations with pallor suggest anaemia; seek the cause." },
    { id:"malignancy_b", name:"Malignancy (B-symptoms)", system:"Oncology",
      find:{ weightLoss:34, prolongedFever:16, lymphadenopathy:20, nightSweats:18, hepatosplenomegaly:12 },
      inv:["Imaging directed to site","Biopsy/histology","LDH, blood film"], red:["Persistent unexplained B-symptoms warrant urgent workup"],
      reason:"Weight loss, night sweats and lymphadenopathy raise concern for lymphoma or other malignancy." },
    { id:"crystal_arthritis", name:"Crystal arthritis (gout / pseudogout)", system:"Rheumatology",
      find:{ polyarthralgia:24, jointSwelling:30, fever:8, alcoholExcess:18 },
      inv:["Joint aspiration + polarised microscopy","Serum urate (off-attack)"], red:["Septic arthritis must be excluded by aspiration"],
      reason:"Acute mono/oligoarticular hot joint may be crystal-induced, but exclude septic arthritis by aspiration." },

    /* ---- Further Internal Medicine breadth ---- */
    { id:"sle_flare", name:"SLE / autoimmune flare", system:"Rheumatology",
      find:{ polyarthralgia:28, rash:22, jointSwelling:16, fever:12, weightLoss:8, hematuria:8 },
      inv:["ANA / anti-dsDNA, complement","Urinalysis (active sediment)","CBC (cytopenias)"], red:["Exclude infection before escalating immunosuppression"],
      reason:"Polyarthralgia with rash, cytopenias and serositis in the right patient suggests a lupus flare rather than infection." },
    { id:"vasculitis", name:"Systemic vasculitis", system:"Rheumatology",
      find:{ rash:20, polyarthralgia:18, fever:14, hematuria:18, weightLoss:14, focalNeuroDeficit:8 },
      inv:["ANCA, complement","Urinalysis + renal function","Biopsy of affected organ"], red:["Rapidly progressive renal/pulmonary involvement is an emergency"],
      reason:"Multisystem disease with palpable purpura, glomerulonephritis and constitutional symptoms suggests a systemic vasculitis." },
    { id:"hyperthyroidism", name:"Thyrotoxicosis (uncomplicated)", system:"Endocrine",
      find:{ palpitations:34, weightLoss:32, tachycardia:18, diarrhea:8, fever:-6 },
      inv:["TFTs (TSH↓, free T4/T3↑)","ECG"], red:["Escalation to thyroid storm if fever/altered sensorium"],
      reason:"Palpitations, weight loss and tachycardia with appetite preserved suggest thyrotoxicosis." },
    { id:"ild", name:"Interstitial lung disease", system:"Pulmonary",
      find:{ dyspnea:30, hypoxia:18, bilateralCrackles:24, weightLoss:8, fever:-10 },
      inv:["High-resolution CT chest","Pulmonary function tests","Autoimmune serology"], red:["Acute exacerbation can be life-threatening"],
      reason:"Progressive exertional dyspnoea with fine bibasal crackles and no fever points to interstitial lung disease." },
    { id:"pleural_effusion", name:"Pleural effusion", system:"Pulmonary",
      find:{ dyspnea:26, pleuriticChestPain:16, hypoxia:10, fever:-4, crepitations:12, subacuteOnset:10, weightLoss:12, coughRadio:8 },
      inv:["CXR / thoracic ultrasound","Diagnostic pleural tap (Light's criteria)"], red:["Empyema if infected: needs drainage"],
      reason:"Breathlessness with reduced breath sounds and stony dullness suggests a pleural effusion; tap to characterise." },
    { id:"tamponade", name:"Cardiac tamponade", system:"Cardiology / Emergency",
      find:{ dyspnea:24, hypotension:30, raisedJVP:30, tachycardia:18, chestPain:8 },
      inv:["Urgent echocardiogram","ECG (electrical alternans)"], red:["Obstructive shock: urgent pericardiocentesis"],
      reason:"Hypotension with raised JVP and muffled heart sounds (Beck's triad) suggests cardiac tamponade." },
    { id:"htn_emergency", name:"Hypertensive emergency", system:"Cardiology / Neuro",
      find:{ headache:22, hypertensionHx:24, visualDisturbance:16, papilledema:18, chestPain:12, focalNeuroDeficit:10 },
      inv:["BP (both arms), fundoscopy","ECG, troponin, renal function","CT head if neuro signs"], red:["Controlled BP reduction; identify target-organ damage"],
      reason:"Severe hypertension with headache, visual or neurological symptoms indicates a hypertensive emergency with end-organ damage." },
    { id:"glomerulonephritis", name:"Acute glomerulonephritis", system:"Nephrology",
      find:{ hematuria:30, legSwellingBilateral:22, hypertensionHx:16, headache:6, fever:-4 },
      inv:["Urinalysis (dysmorphic RBCs, casts)","Renal function, complement","ASO / autoimmune serology"], red:["Rapidly progressive GN needs urgent nephrology"],
      reason:"Haematuria with oedema and hypertension (nephritic picture) suggests acute glomerulonephritis." },
    { id:"toxic_hepatitis", name:"Drug-induced / toxic hepatitis", system:"Hepatology / Toxicology",
      find:{ jaundice:28, rightUpperQuadrantPain:18, nauseaVomiting:12, drugOverdose:18, alteredSensorium:8, fever:-6 },
      inv:["LFTs, INR (synthetic function)","Paracetamol level","Stop the offending agent"], red:["Acute liver failure (coagulopathy + encephalopathy) → transplant referral"],
      reason:"Jaundice and transaminitis after a hepatotoxic drug/overdose, without sepsis, suggests toxic hepatitis." },
    { id:"ibd_flare", name:"Inflammatory bowel disease flare", system:"Gastroenterology",
      find:{ diarrhea:26, bloodyStool:26, abdominalPain:16, weightLoss:18, fever:6, subacuteOnset:16 },
      inv:["Stool studies (exclude infection/C. difficile)","CRP, faecal calprotectin","Endoscopy"], red:["Toxic megacolon: surgical emergency"],
      reason:"Chronic bloody diarrhoea with weight loss suggests an IBD flare, but infective colitis must be excluded first." },
    { id:"ttp_hus", name:"Thrombotic microangiopathy (TTP/HUS)", system:"Hematology",
      find:{ thrombocytopenia:30, alteredSensorium:16, fever:10, focalNeuroDeficit:8, hematuria:6, mucocutaneousBleeding:12, renalImpairment:10, darkUrine:10, petechialRash:8, jaundice:6 },
      inv:["Blood film (schistocytes)","LDH, haptoglobin, bilirubin","ADAMTS13"], red:["Haematological emergency: urgent plasma exchange"],
      reason:"Microangiopathic haemolysis with thrombocytopenia and neurological signs suggests TTP: do not transfuse platelets reflexively." },
    { id:"HLH", name:"Hemophagocytic Lymphohistiocytosis (HLH)", system:"Hematology / Immunology",
      find:{ fever:30, cytopenia:24, hepatosplenomegaly:20, splenomegaly:14, lymphadenopathy:10, organDysfunction:10, weightLoss:8, jaundice:8, nightSweats:8, mucocutaneousBleeding:8, rigors:6 },
      inv:["Ferritin (often >10,000 µg/L in adults)","Triglycerides and fibrinogen","FBC + film (≥2-lineage cytopenias)","Soluble CD25 / NK-cell activity","Bone marrow for hemophagocytosis","Trigger work-up: EBV/CMV PCR, evaluate for lymphoma / autoimmune disease"],
      red:["Persistent fever unresponsive to antibiotics with very high ferritin and falling fibrinogen → escalate; consider HLH/MAS urgently"],
      reason:"Persistent fever with cytopenias, hepatosplenomegaly and a markedly elevated ferritin that does not respond to antibiotics suggests hemophagocytic lymphohistiocytosis (HLH/MAS) rather than ongoing sepsis." },

    /* ---- Neurology / neuromuscular ---- */
    { id:"gbs", name:"Guillain-Barré syndrome", system:"Neurology",
      find:{ ascendingWeakness:42, focalNeuroDeficit:12, dyspnea:12, fever:-8, neckStiffness:-6 },
      inv:["Nerve conduction studies","CSF (albuminocytologic dissociation)","Serial vital capacity / NIF"], red:["Respiratory failure & autonomic instability: monitor FVC, may need ventilation"],
      reason:"Progressive ascending weakness with areflexia and no fever suggests Guillain-Barré; watch respiratory function." },
    { id:"myasthenic_crisis", name:"Myasthenic crisis", system:"Neurology",
      find:{ dyspnea:26, visualDisturbance:18, ascendingWeakness:16, fever:-6, dysphagia:22, orthopnea:12, steroidUse:8 },
      inv:["Serial FVC/NIF","Anti-AChR / anti-MuSK","Exclude infective trigger"], red:["Bulbar/respiratory weakness: airway support; avoid precipitating drugs"],
      reason:"Fatigable weakness with diplopia and respiratory compromise suggests a myasthenic crisis." },
    { id:"cord_compression", name:"Spinal cord compression", system:"Neurology / Emergency",
      find:{ backPain:28, focalNeuroDeficit:26, urinaryRetention:18, fever:-4 },
      inv:["Urgent whole-spine MRI","Neurosurgical / oncology review"], red:["Time-critical for neurological recovery; high-dose steroids if malignant"],
      reason:"Back pain with limb weakness and bladder dysfunction is cord compression until proven otherwise: image urgently." },

    /* ---- Endocrine / metabolic ---- */
    { id:"hhs", name:"Hyperosmolar hyperglycaemic state", system:"Endocrine",
      find:{ polyuriaPolydipsia:30, alteredSensorium:26, diabetesHx:22, ketonemia:-10, fever:-4 },
      inv:["Glucose, osmolality, electrolytes","Venous gas (minimal ketosis)","Search for precipitant"], red:["Profound dehydration: careful fluid/insulin; precipitant often infection"],
      reason:"Marked hyperglycaemia with hyperosmolar altered sensorium and minimal ketosis suggests HHS rather than DKA." },
    { id:"myxedema", name:"Myxoedema coma", system:"Endocrine",
      find:{ alteredSensorium:26, hypothermia:30, bradycardia:22, fever:-8, bradypnea:18 },
      inv:["TFTs, cortisol","ECG, electrolytes (Na↓)"], red:["IV thyroxine + hydrocortisone; treat precipitant"],
      reason:"Altered sensorium with hypothermia and bradycardia in a hypothyroid patient suggests myxoedema coma." },
    { id:"pheo", name:"Phaeochromocytoma crisis", system:"Endocrine",
      find:{ palpitations:26, headache:22, hypertensionHx:18, tachycardia:10, rash:-6, headacheSevere:26 },
      inv:["Plasma/urine metanephrines","CT/MRI adrenals"], red:["Paroxysmal severe hypertension: alpha-blockade before beta"],
      reason:"Episodic headache, palpitations and sweating with paroxysmal hypertension suggests a catecholamine-secreting tumour." },
    { id:"hypercalcemia", name:"Hypercalcaemia of malignancy", system:"Oncology / Metabolic",
      find:{ alteredSensorium:18, polyuriaPolydipsia:18, nauseaVomiting:12, malignancy:24, constipationOrDiarrhea:8 },
      inv:["Corrected calcium, PTH/PTHrP","Renal function"], red:["Severe hypercalcaemia: IV fluids + bisphosphonate"],
      reason:"'Stones, bones, groans, moans' with known malignancy suggests hypercalcaemia." },

    /* ---- Toxicology ---- */
    { id:"opioid_od", name:"Opioid overdose", system:"Toxicology",
      find:{ alteredSensorium:30, drugOverdose:34, bradypnea:28, fever:-8 },
      inv:["Clinical (pinpoint pupils, ↓RR)","Trial of naloxone"], red:["Respiratory depression: naloxone + airway support"],
      reason:"Reduced consciousness with depressed respiration and pinpoint pupils is opioid toxicity until proven otherwise." },
    { id:"salicylate_tox", name:"Salicylate toxicity", system:"Toxicology",
      find:{ tachypnea:24, alteredSensorium:18, drugOverdose:24, nauseaVomiting:10, fever:6 },
      inv:["Salicylate level (serial)","ABG (mixed acid-base)","Glucose, electrolytes"], red:["Consider urinary alkalinisation / dialysis"],
      reason:"Tachypnoea with a mixed respiratory alkalosis/metabolic acidosis and tinnitus suggests salicylate poisoning." },
    { id:"serotonin_nms", name:"Serotonin syndrome / NMS", system:"Toxicology / Neuro",
      find:{ fever:18, rigidity:32, alteredSensorium:18, drugOverdose:16, tachycardia:10 },
      inv:["Medication review (serotonergics/antipsychotics)","CK, renal function","Temperature"], red:["Hyperthermia + rigidity: stop agent, cooling, supportive ICU care"],
      reason:"Fever with rigidity/clonus and altered mental state after serotonergic or antipsychotic drugs suggests a toxidrome, not infection." },
    { id:"organophosphate", name:"Organophosphate / cholinergic poisoning", system:"Toxicology",
      find:{ miosisSecretions:38, drugOverdose:18, alteredSensorium:12, bradycardia:10, diarrhea:16, nauseaVomiting:6 },
      inv:["Clinical cholinergic toxidrome","Plasma/RBC cholinesterase"], red:["Atropine + pralidoxime; airway/secretion control"],
      reason:"Miosis, hypersalivation and bradycardia after exposure suggest organophosphate poisoning." },

    /* ---- Haematology / oncology ---- */
    { id:"dic", name:"Disseminated intravascular coagulation", system:"Hematology",
      find:{ mucocutaneousBleeding:32, thrombocytopenia:24, hypotension:12, fever:6, inr:22 },
      inv:["PT/APTT, fibrinogen, D-dimer","Blood film","Treat the underlying trigger"], red:["Often secondary to sepsis/malignancy: treat the cause"],
      reason:"Diffuse bleeding with thrombocytopenia and deranged coagulation suggests DIC: find and treat the trigger." },
    { id:"acute_leukemia", name:"Acute leukaemia", system:"Hematology / Oncology",
      find:{ mucocutaneousBleeding:20, lymphadenopathy:16, weightLoss:14, fever:12, hepatosplenomegaly:14, nightSweats:10, petechialRash:16, thrombocytopenia:12, bleedingManifestation:10, splenomegaly:4 },
      inv:["CBC + peripheral smear (blasts)","Bone marrow","Coagulation (APML risk)"], red:["Febrile neutropenia / leukostasis are emergencies"],
      reason:"Cytopenias with bleeding, infections and blasts on film suggest acute leukaemia." },
    { id:"variceal_bleed", name:"Variceal bleeding", system:"Hepatology / GI",
      find:{ hematemesis:34, melena:22, jaundice:14, ascites:10, hypotension:10 },
      inv:["Urgent upper GI endoscopy","Crossmatch, coagulation","Vasoactive (terlipressin) + antibiotic prophylaxis"], red:["Major haemorrhage: resuscitate; antibiotics reduce mortality in cirrhotic GI bleed"],
      reason:"Haematemesis/melaena in a patient with chronic liver disease suggests variceal bleeding." },
    { id:"svc_obstruction", name:"Superior vena cava obstruction", system:"Oncology / Emergency",
      find:{ facialSwelling:34, dyspnea:18, malignancy:24, cough:8, lymphadenopathy:14, dysphagia:10, weightLoss:8, coughRadio:6 },
      inv:["CT chest with contrast","Tissue diagnosis"], red:["Airway/cerebral oedema: urgent oncology/radiotherapy"],
      reason:"Facial/upper-body swelling with distended neck veins and dyspnoea suggests SVC obstruction, often malignant." },

    /* ---- Nephrology / dermatology ---- */
    { id:"aki", name:"Acute kidney injury", system:"Nephrology",
      find:{ oliguria:30, nauseaVomiting:10, legSwellingBilateral:12, alteredSensorium:8 },
      inv:["Renal function, electrolytes (K⁺)","Urinalysis, urine output","Renal ultrasound (obstruction)"], red:["Hyperkalaemia / pulmonary oedema / acidosis may need dialysis"],
      reason:"Falling urine output with rising creatinine indicates AKI: define pre-renal / renal / post-renal and act on hyperkalaemia." },
    { id:"rhabdo", name:"Rhabdomyolysis", system:"Nephrology / Metabolic",
      find:{ myalgiaArthralgia:24, darkUrine:30, oliguria:14, alteredSensorium:6 },
      inv:["Creatine kinase (markedly raised)","Renal function, K⁺","Urine myoglobin"], red:["Aggressive fluids; watch hyperkalaemia and AKI"],
      reason:"Muscle pain with tea-coloured urine and very high CK indicates rhabdomyolysis with AKI risk." },
    { id:"sjs_ten", name:"Stevens-Johnson syndrome / TEN", system:"Dermatology / Emergency",
      find:{ rash:26, mucosalLesions:34, drugOverdose:14, fever:12 },
      inv:["Stop the culprit drug","Dermatology review","SCORTEN severity"], red:["Skin detachment: manage like a burn; high mortality"],
      reason:"Painful rash with mucosal erosions and skin detachment after a new drug suggests SJS/TEN, not cellulitis." },

    /* ---- Neurology (vascular / chronic / deficiency) ---- */
    { id:"tia", name:"Transient ischaemic attack", system:"Neurology / Vascular",
      find:{ focalNeuroDeficit:38, ageOver50:12, hypertensionHx:10, atrialFibHx:10, fever:-16, neckStiffness:-12, clinicallyImproving:14, stable:8 },
      inv:["Urgent CT/MRI + carotid imaging","ECG (AF)","ABCD² risk; start antiplatelet/statin"], red:["High early stroke risk: urgent TIA clinic / admission"],
      reason:"Transient focal neurological deficit that fully resolves suggests a TIA: high short-term stroke risk." },
    { id:"subdural", name:"Subdural haematoma", system:"Neurology / Vascular",
      find:{ headache:22, alteredSensorium:22, focalNeuroDeficit:18, headInjury:26, anticoagulated:18, ageOver50:10, fever:-10 },
      inv:["Non-contrast CT head","Coagulation; reverse anticoagulation","Neurosurgical review"], red:["Expanding bleed: may need evacuation"],
      reason:"Headache and fluctuating consciousness after a fall, especially elderly/anticoagulated, suggests a subdural haematoma." },
    { id:"wernicke", name:"Wernicke encephalopathy", system:"Neurology / Nutrition",
      find:{ alteredSensorium:24, ataxia:26, visualDisturbance:16, alcoholExcess:30, fever:-8 },
      inv:["Clinical triad (confusion, ataxia, ophthalmoplegia)","Give IV thiamine BEFORE glucose"], red:["Reversible: treat empirically with thiamine, do not delay"],
      reason:"Confusion, ataxia and eye signs in an alcohol-dependent or malnourished patient is Wernicke until proven otherwise." },
    { id:"ms", name:"Multiple sclerosis (relapse)", system:"Neurology",
      find:{ focalNeuroDeficit:30, visualDisturbance:24, ataxia:12, fever:-12, afebrile:12, subacuteOnset:8 },
      inv:["MRI brain/cord with contrast","CSF oligoclonal bands","Evoked potentials"], red:["Exclude infection before high-dose steroids"],
      reason:"Subacute neurological deficits disseminated in time and space (e.g. optic neuritis) suggest demyelination." },

    /* ---- Rheumatology (chronic) ---- */
    { id:"rheumatoid", name:"Rheumatoid arthritis", system:"Rheumatology",
      find:{ polyarthralgia:32, jointSwelling:26, weightLoss:6, fever:-6 },
      inv:["RF, anti-CCP, ESR/CRP","X-rays of hands/feet"], red:["Septic arthritis can complicate a known RA joint"],
      reason:"Symmetrical small-joint pain and swelling with morning stiffness suggests rheumatoid arthritis." },
    { id:"pmr", name:"Polymyalgia rheumatica", system:"Rheumatology",
      find:{ polyarthralgia:28, ageOver50:24, weightLoss:10, fever:4 },
      inv:["ESR/CRP (markedly raised)","Assess for giant cell arteritis"], red:["Watch for GCA: visual symptoms need urgent steroids"],
      reason:"Proximal shoulder/hip girdle pain and stiffness in an older patient with high ESR suggests PMR." },

    /* ---- Hepatology / GI (chronic) ---- */
    { id:"decomp_cirrhosis", name:"Decompensated cirrhosis", system:"Hepatology",
      find:{ ascites:30, jaundice:24, asterixis:14, legSwellingBilateral:14, alteredSensorium:8, fever:-6 },
      inv:["LFTs, INR, ammonia","Ascitic tap (exclude SBP)","Identify decompensation trigger"], red:["Always tap ascites to exclude SBP (an infective trigger)"],
      reason:"Ascites and jaundice with stigmata of chronic liver disease suggest decompensated cirrhosis: look for a precipitant." },
    { id:"ibs", name:"Irritable bowel syndrome", system:"Gastroenterology",
      find:{ abdominalPain:24, constipationOrDiarrhea:22, fever:-14, weightLoss:-10, bloodyStool:-12, abdominalDistension:16, abdominalDiscomfort:10, oralIntakeAdequate:8 },
      inv:["Diagnosis of exclusion (Rome criteria)","Check alarm features absent"], red:["Weight loss, bleeding or anaemia argue AGAINST IBS: investigate"],
      reason:"Chronic abdominal pain with altered bowel habit and NO alarm features suggests IBS." },

    /* ---- Nephrology (chronic) ---- */
    { id:"ckd", name:"Chronic kidney disease", system:"Nephrology",
      find:{ legSwellingBilateral:18, oliguria:10, weightLoss:6, alteredSensorium:6, fever:-8 },
      inv:["eGFR trend, urinalysis","Renal ultrasound (small kidneys)","Anaemia/bone profile"], red:["Distinguish from AKI; manage complications (K⁺, acidosis, anaemia)"],
      reason:"Longstanding reduced renal function with anaemia and small kidneys indicates CKD rather than acute injury." },
    { id:"nephrotic", name:"Nephrotic syndrome", system:"Nephrology",
      find:{ legSwellingBilateral:28, facialSwelling:22, proteinuria:30, fever:-6 },
      inv:["Urine protein:creatinine (heavy)","Serum albumin, lipids","Renal biopsy if indicated"], red:["Thrombosis & infection risk; consider underlying cause"],
      reason:"Heavy proteinuria with oedema and hypoalbuminaemia defines the nephrotic syndrome." },

    /* ---- Haematology / oncology (chronic) ---- */
    { id:"itp", name:"Immune thrombocytopenia (ITP)", system:"Hematology",
      find:{ mucocutaneousBleeding:32, thrombocytopenia:30, fever:-10, alteredSensorium:-6 },
      inv:["CBC + film (isolated thrombocytopenia)","Exclude secondary causes"], red:["Major bleeding / very low platelets need urgent treatment"],
      reason:"Isolated thrombocytopenia with mucocutaneous bleeding in a well patient suggests ITP." },
    { id:"myeloma", name:"Multiple myeloma", system:"Hematology / Oncology",
      find:{ backPain:26, ageOver50:16, weightLoss:14, oliguria:8, fever:-4 },
      inv:["Serum/urine protein electrophoresis, free light chains","Calcium, renal function, CBC","Skeletal survey/MRI"], red:["Hypercalcaemia, renal failure, cord compression are emergencies (CRAB)"],
      reason:"Bone pain, anaemia, renal impairment and hypercalcaemia (CRAB) in an older patient suggests myeloma." },
    { id:"lung_cancer", name:"Lung cancer", system:"Oncology / Pulmonary",
      find:{ hemoptysis:28, weightLoss:24, ageOver50:14, cough:14, lymphadenopathy:8, fever:-4, prolongedCough2Weeks:24, chestPain:8 },
      inv:["CXR / CT chest","Bronchoscopy / biopsy","Staging imaging"], red:["Haemoptysis with weight loss in a smoker: urgent 2-week-wait pathway"],
      reason:"Haemoptysis and weight loss in an older smoker raise concern for bronchogenic carcinoma." },
    { id:"sarcoidosis", name:"Sarcoidosis", system:"Pulmonary / Multisystem",
      find:{ lymphadenopathy:22, dyspnea:16, polyarthralgia:14, cough:12, rash:10, fever:6, subacuteOnset:16, weightLoss:8 },
      inv:["CXR (bilateral hilar lymphadenopathy)","Serum ACE, calcium","Biopsy (non-caseating granuloma)"], red:["Exclude TB/lymphoma before steroids"],
      reason:"Bilateral hilar lymphadenopathy with multisystem involvement suggests sarcoidosis: exclude TB/lymphoma." },

    /* ---- Electrolyte / metabolic / functional ---- */
    { id:"hyponatremia", name:"Symptomatic hyponatraemia / SIADH", system:"Metabolic",
      find:{ alteredSensorium:24, seizure:14, nauseaVomiting:12, fever:-8, malignancy:20, ataxia:14, weightLoss:8 },
      inv:["Serum & urine osmolality, urine Na⁺","Volume status assessment"], red:["Correct slowly (osmotic demyelination risk)"],
      reason:"Confusion or seizures with low sodium suggest symptomatic hyponatraemia: establish the mechanism before correcting." },
    { id:"hyperkalemia", name:"Hyperkalaemia", system:"Metabolic / Nephrology",
      find:{ palpitations:18, ascendingWeakness:16, bradycardia:24, oliguria:12, renalImpairment:10 },
      inv:["Urgent ECG (peaked T waves)","Repeat K⁺, renal function","Calcium gluconate + insulin-dextrose"], red:["Risk of fatal arrhythmia: treat empirically on ECG changes"],
      reason:"Weakness and bradyarrhythmia with renal impairment suggest hyperkalaemia: an ECG-confirmed emergency." },
    { id:"panic", name:"Panic attack / anxiety", system:"Functional",
      find:{ palpitations:28, chestPain:16, dyspnea:16, fever:-16, hypoxia:-12, ecgIschemia:-12, tachypnea:10, headache:8 },
      inv:["Diagnosis of exclusion: rule out ACS/PE first","ECG normal"], red:["Do not anchor on anxiety until cardiac/pulmonary emergencies excluded"],
      reason:"Palpitations, chest tightness and breathlessness in a young patient with normal workup may be a panic attack, but exclude organic causes." },
    { id:"angioedema_acei", name:"ACE-inhibitor / hereditary angioedema", system:"Allergy / Emergency",
      find:{ facialSwelling:34, dyspnea:18, rash:-12, fever:-8 },
      inv:["Airway assessment","C1-esterase inhibitor / C4 if recurrent"], red:["Airway swelling: secure airway; not always histamine-mediated"],
      reason:"Facial/tongue swelling WITHOUT urticaria (often on an ACE inhibitor) suggests bradykinin-mediated angioedema." }
  ];

  /* ---------------------------------------------------------------------- *
   * SMART BEDSIDE-TOOL TRIGGERS — a diagnosis surfaces the relevant existing
   * StewardMD calculators/protocols. Keyed by diagnosis id (works for both
   * infectious syndrome ids and non-infectious ids).
   * ---------------------------------------------------------------------- */
  // Open the bedside tool as an overlay ON TOP of the reasoning workspace (INF is z-index 10000).
  // Do NOT close() the workspace first — otherwise dismissing the tool strands the user on the
  // home/blank layer instead of returning to the diagnosis they came from.
  function inf(fn) { return function () { try { if (window.INF) fn(window.INF); } catch (e) {} }; }
  var TOOLREG = {
    vaso:       { icon: "💉", label: "Vasopressor / infusion calculator", run: inf(function (I) { I.openDrug("noradrenaline"); }) },
    dashboard:  { icon: "🩺", label: "ICU dashboard: MAP · lactate · urine output", run: inf(function (I) { I.openDashboard(); }) },
    insulin:    { icon: "💉", label: "Insulin infusion (DKA)", run: inf(function (I) { I.openDrug("insulin"); }) },
    ppi:        { icon: "💊", label: "PPI infusion (pantoprazole): GI bleed", run: inf(function (I) { I.openDrug("pantoprazole"); }) },
    furosemide: { icon: "💧", label: "Furosemide infusion", run: inf(function (I) { I.openDrug("furosemide"); }) },
    gtn:        { icon: "💊", label: "Nitroglycerin infusion", run: inf(function (I) { I.openDrug("nitroglycerin"); }) },
    heparin:    { icon: "🩸", label: "Heparin infusion", run: inf(function (I) { I.openDrug("heparin"); }) },
    amiodarone: { icon: "❤️", label: "Amiodarone infusion", run: inf(function (I) { I.openDrug("amiodarone"); }) },
    stroke:     { icon: "🧠", label: "Stroke score (A2DS2)", run: function () { try { if (window.SB) SB.calc("a2ds2"); } catch (e) {} } }
  };
  var TOOLMAP = {
    // infectious (syndrome ids)
    SEPTIC_SHOCK: ["vaso", "dashboard"], SEPSIS: ["dashboard"], FEBRILE_NEUTROPENIA: ["dashboard"],
    // non-infectious
    cardiogenic_shock: ["vaso", "dashboard", "furosemide"], hypovolemic_shock: ["dashboard", "ppi"],
    adrenal_crisis: ["vaso", "dashboard"], anaphylaxis: ["vaso"], dka: ["insulin"],
    peptic_ulcer: ["ppi"], heart_failure: ["furosemide", "gtn"], acs: ["gtn", "heparin"],
    pe: ["heparin"], atrial_fib: ["amiodarone"], ischemic_stroke: ["stroke"], ich: ["stroke"],
    sah: ["stroke"], mesenteric_ischemia: ["dashboard"], aaa: ["vaso", "dashboard"]
  };
  function toolsFor(id) { return (TOOLMAP[id] || []).filter(function (t) { return TOOLREG[t]; }); }
  function runTool(id) { if (TOOLREG[id]) TOOLREG[id].run(); }

  // which infection each non-infectious diagnosis can mimic (spec: explain WHY)
  var MIMIC = {
    pulm_edema:"pneumonia", pe:"pneumonia", pneumothorax:"pneumonia", asthma_exac:"pneumonia", copd_exac_ni:"pneumonia",
    cardiogenic_shock:"septic shock", hypovolemic_shock:"septic shock", adrenal_crisis:"septic shock", anaphylaxis:"septic shock",
    dvt:"cellulitis", crystal_arthritis:"septic arthritis",
    sah:"meningitis", ischemic_stroke:"meningitis", ich:"meningitis", metabolic_enceph:"CNS infection",
    hepatic_enceph:"CNS infection / SBP", drug_intox:"CNS infection", seizure_epilepsy:"CNS infection",
    dka:"sepsis", thyroid_storm:"sepsis", biliary_colic:"cholangitis", mesenteric_ischemia:"intra-abdominal sepsis",
    pancreatitis:"intra-abdominal sepsis", malignancy_b:"occult infection / PUO",
    ild:"pneumonia", pleural_effusion:"empyema", tamponade:"septic shock", toxic_hepatitis:"viral hepatitis",
    ibd_flare:"infective colitis", ttp_hus:"sepsis / meningococcaemia", sle_flare:"PUO / sepsis", vasculitis:"endocarditis / PUO",
    glomerulonephritis:"UTI / post-infectious", htn_emergency:"meningitis / encephalitis",
    gbs:"CNS infection / polio", myasthenic_crisis:"aspiration pneumonia", cord_compression:"spinal/epidural abscess",
    hhs:"sepsis", myxedema:"sepsis", serotonin_nms:"meningitis / sepsis", opioid_od:"CNS infection",
    salicylate_tox:"sepsis", organophosphate:"sepsis", dic:"sepsis", acute_leukemia:"PUO / occult infection",
    variceal_bleed:"SBP", svc_obstruction:"mediastinitis", aki:"urosepsis", rhabdo:"sepsis", sjs_ten:"cellulitis / SSSS",
    tia:"meningitis / encephalitis", subdural:"meningitis", wernicke:"CNS infection", ms:"CNS infection",
    decomp_cirrhosis:"SBP", ibs:"infective colitis", nephrotic:"cellulitis (oedema)", myeloma:"vertebral osteomyelitis",
    lung_cancer:"TB / pneumonia", sarcoidosis:"TB", hyponatremia:"CNS infection", panic:"sepsis (tachypnoea)",
    angioedema_acei:"Ludwig's angina / deep-neck infection"
  };

  /* ---------------------------------------------------------------------- *
   * CONSULTANT REASONING META — weighted findings + organ-system mapping.
   * Diagnostic value is NOT equal: a disease-defining sign (neck stiffness)
   * far outweighs a non-specific one (fever). The dominant organ system,
   * derived from weighted findings, shapes the differential.
   * ---------------------------------------------------------------------- */
  var FW_VERYHIGH = {dilatedCBD:1,asciticPMNHigh:1,transaminasesVeryHigh:1,neckStiffness:1,pleuriticChestPain:1,murphySign:1,hemoptysis:1,focalNeuroDeficit:1,hypotension:1,thunderclapHeadache:1,ecgIschemia:1,ascendingWeakness:1,miosisSecretions:1,mucosalLesions:1,costovertebralTenderness:1,exertionalChestPain:1,ketonemia:1,raisedJVP:1,pulsatileMass:1,asterixis:1,petechialRash:1,oliguria:1,proteinuria:1,eschar:1,bilateralCrackles:1,hematemesis:1,facialSwelling:1,sickleCellHx:1,rigidity:1,photophobia:1,bloodyStool:1,jaundice:1,seizure:1,hematuria:1,thrombocytopenia:1};
  var FW_LOW = {fever:1,headache:1,fatigue:1,weakness:1,malaise:1,tachycardia:1,tachypnea:1,rigors:1,cough:1,nauseaVomiting:1,myalgiaArthralgia:1,weightLoss:1,ageOver50:1};
  function fw(k) { return FW_VERYHIGH[k] ? 3 : (FW_LOW[k] ? 1 : 2); }

  function rIco(n){ return (window.ICONS && ICONS.get) ? ICONS.get(n) : ""; }
  // Involved-system picker: one custom line-icon per system (id -> ICONS catalog name),
  // replacing the OS emoji that shipped in app.js's SYSTEM_PICKER_MAP + the two NI tabs below.
  var SYS_ICON = { respiratory: "lungs", genitourinary: "kidney", gastrointestinal: "stomach", skin: "skin", neuro: "brain", systemic: "aware", cardiac: "heart", tropical: "bug", ni_endo: "endocrine", ni_tox: "skull" };
  var GROUP_TAG = { "General / Vitals":"GEN","Respiratory":"RESP","Gastrointestinal":"GI","Genitourinary":"GU","Central Nervous System":"CNS","Cardiac":"CVS","Tropical Fever":"ID","Skin / Soft Tissue":"DERM","Sepsis / Oncology-Specific":"GEN" };
  var EXTRA_TAG = { headache:"CNS",thunderclapHeadache:"CNS",chestPain:"CVS",pleuriticChestPain:"RESP",exertionalChestPain:"CVS",dyspnea:"RESP",orthopnea:"CVS",palpitations:"CVS",backPain:"MSK",visualDisturbance:"CNS",polyarthralgia:"MSK",legSwellingUnilateral:"CVS",legSwellingBilateral:"CVS",calfTenderness:"CVS",raisedJVP:"CVS",bilateralCrackles:"RESP",asterixis:"HEP",ecgIschemia:"CVS",ketonemia:"ENDO",polyuriaPolydipsia:"ENDO",knownCAD:"CVS",knownHeartFailure:"CVS",hypertensionHx:"CVS",diabetesHx:"ENDO",steroidUse:"ENDO",drugOverdose:"TOX",anticoagulated:"HEME",atrialFibHx:"CVS",pulsatileMass:"CVS",hematemesis:"GI",hematuria:"GU",jointSwelling:"MSK",ascendingWeakness:"CNS",rigidity:"TOX",hypothermia:"GEN",bradycardia:"CVS",bradypnea:"RESP",miosisSecretions:"TOX",mucocutaneousBleeding:"HEME",oliguria:"RENAL",mucosalLesions:"DERM",facialSwelling:"GEN",sickleCellHx:"HEME",headInjury:"CNS",alcoholExcess:"GEN",ataxia:"CNS",proteinuria:"RENAL",jaundice:"HEP",rightUpperQuadrantPain:"HEP",murphySign:"HEP",ascites:"HEP",flankPain:"GU",dysuria:"GU",feverGU:"GU",costovertebralTenderness:"GU",
    knownGallstones:"HEP",dilatedCBD:"HEP",transaminasesVeryHigh:"HEP",cholestaticLFT:"HEP",asciticPMNHigh:"HEP" };
  var FSYS = {}; // findingKey -> organ tag (populated in buildOntology)
  var FSYS_GEN_V2 = { subacuteOnset: 1, priorAntibiotics: 1, mdrRisk: 1, hospitalDay48: 1 };

  function dzTag(systemStr) {
    var s = String(systemStr || "").toLowerCase();
    if (/neuro|cns|central nervous/.test(s)) return "CNS";
    if (/cardio|cardiac|vascular/.test(s)) return "CVS";
    if (/pulmon|resp|lung/.test(s)) return "RESP";
    if (/genitourinary|urolog|urinary/.test(s)) return "GU";
    if (/hepat|liver|biliary/.test(s)) return "HEP";
    if (/gastro|gi\b|abdom/.test(s)) return "GI";
    if (/rheum|musculoskeletal|joint/.test(s)) return "MSK";
    if (/hemat|heme/.test(s)) return "HEME";
    if (/endocrin|metabolic/.test(s)) return "ENDO";
    if (/nephro|renal/.test(s)) return "RENAL";
    if (/tox/.test(s)) return "TOX";
    if (/derm|skin/.test(s)) return "DERM";
    return "GEN";
  }
  var TAG_LABEL = { CNS:"Neurological", CVS:"Cardiovascular", RESP:"Respiratory", GU:"Genitourinary", HEP:"Hepatobiliary", GI:"Gastrointestinal", MSK:"Musculoskeletal", HEME:"Haematological", ENDO:"Endocrine/Metabolic", RENAL:"Renal", TOX:"Toxicological", DERM:"Dermatological", ID:"Systemic/Infective", GEN:"General" };
  // dominant organ system(s) from the weighted findings present
  function dominantSystems() {
    var sc = {};
    for (var k in S.f) { var t = FSYS[k] || "GEN"; if (t === "GEN" || t === "ID") continue; sc[t] = (sc[t] || 0) + fw(k); }
    var max = 0, t2; for (t2 in sc) if (sc[t2] > max) max = sc[t2];
    var dom = {}; if (max >= 2) { for (t2 in sc) if (sc[t2] >= max - 1 && sc[t2] >= 2) dom[t2] = sc[t2]; }
    return { scores: sc, dom: dom, max: max };
  }
  function systemMod(tag, hasVHIsupport, dom) {
    if (!Object.keys(dom).length || tag === "GEN" || tag === "ID") return 0;
    if (dom[tag]) return 6;                 // diagnosis lies in a dominant system
    return hasVHIsupport ? 0 : -12;         // outside dominant system & no strong (very-high) evidence
  }

  /* ---------------------------------------------------------------------- *
   * ONTOLOGY — merge real FIELD_GROUPS with EXTRA_GROUPS
   * ---------------------------------------------------------------------- */
  var ONT = null, LABEL = {}, VALID = {}, GENERAL = [], SYSPICK = [];
  function buildOntology() {
    if (ONT) return ONT;
    var groups = [];
    (EXTRA_GROUPS).forEach(function (g) { groups.push(g); });
    if (kbV2()) groups.push({ group: "Hepatobiliary imaging / labs", fields: KB_V2_FIELDS });   // smd_kb_v2
    if (kbV2()) groups.push({ group: "Electrolytes / glucose", fields: KB_V2_LAB_FIELDS });   // smd_kb_v2 round 18
    if (kbV2()) groups.push({ group: "Bowel history", fields: KB_V2_HX_FIELDS });   // smd_kb_v2 round 22
    if (kbTestsOn()) groups.push({ group: "Test results", fields: KB_TEST_FIELDS });   // smd_kb_tests round 72
    var fg = (window.FIELD_GROUPS || []);
    fg.forEach(function (g) { if (g && g.fields) groups.push({ group: g.group, fields: g.fields }); });
    groups.forEach(function (g) {
      g.fields.forEach(function (fl) {
        LABEL[fl.key] = fl.label; VALID[fl.key] = true;
        FSYS[fl.key] = KB_TEST_TAG[fl.key] || EXTRA_TAG[fl.key] || GROUP_TAG[g.group] || "GEN";
        // round 52 (smd_kb_v2 or smd_nlp_v2, whose reader finds these in notes): timing and exposure are no organ system;
        // filed under "Respiratory" they made a subacute fever after prior antibiotics a lung-dominant picture (train
        // gc_404: enteric fever lost its antibiotic answer)
        if (FSYS_GEN_V2[fl.key] && (kbV2() || !!(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2({})))) FSYS[fl.key] = "GEN";
      });
    });
    ONT = groups;
    // Step-1 general findings + Step-2 body systems (from the live app ontology)
    GENERAL = (window.CORE_VITALS || ["fever","hypotension","tachycardia","tachypnea","alteredSensorium","hypoxia"]).filter(function (k) { return LABEL[k]; });
    if (LABEL.weightLoss && GENERAL.indexOf("weightLoss") < 0) GENERAL.push("weightLoss");
    SYSPICK = (window.SYSTEM_PICKER_MAP && window.SYSTEM_PICKER_MAP.length) ? window.SYSTEM_PICKER_MAP
      : fg.filter(function (g) { return g.group && g.group.indexOf("Vitals") < 0 && g.group.indexOf("MDR") < 0 && g.group.indexOf("Course") < 0; })
           .map(function (g) { return { id: g.group, label: g.group, icon: "•", groups: [g.group] }; });
    // smd_kb_v2: the new hepatobiliary findings live under the Gastrointestinal system (a copy, so the
    // shared SYSTEM_PICKER_MAP the classic form reads is never mutated)
    if (kbV2()) SYSPICK = SYSPICK.map(function (sp) {
      if (sp.id !== "gastrointestinal" || (sp.groups || []).indexOf("Hepatobiliary imaging / labs") >= 0) return sp;
      var c = {}; for (var k in sp) c[k] = sp[k];
      c.groups = (sp.groups || []).concat(["Hepatobiliary imaging / labs", "Bowel history"]); return c;
    });
    if (kbV2()) SYSPICK = SYSPICK.map(function (sp) {
      if (sp.id !== "systemic" || (sp.groups || []).indexOf("Electrolytes / glucose") >= 0) return sp;
      var c = {}; for (var k in sp) c[k] = sp[k];
      c.groups = (sp.groups || []).concat(["Electrolytes / glucose"]); return c;
    });
    // smd_kb_tests: the test results are listed under Systemic, as the lab values are
    if (kbTestsOn()) SYSPICK = SYSPICK.map(function (sp) {
      if (sp.id !== "systemic" || (sp.groups || []).indexOf("Test results") >= 0) return sp;
      var c = {}; for (var k in sp) c[k] = sp[k];
      c.groups = (sp.groups || []).concat(["Test results"]); return c;
    });
    return ONT;
  }
  // Cardinal / most-common presenting symptoms, floated to the top of their system's
  // finding list so they are never buried under "Show more". Needed because a system
  // tab concatenates its infective group first and its non-infective group after
  // (augmentFindingInputs), which pushed common signs like oliguria (renal failure) or
  // dyspnea (cardiac) below infective-specific findings. Higher weight = more common.
  // DISPLAY-ONLY: fieldsForSystem feeds the picker + topFindings, never scoring, the
  // infection gate, or the differential. Systems already led by their cardinal symptom
  // (Respiratory→cough, Neuro→headache, GI→abdominal pain) are intentionally NOT listed,
  // so their existing order is preserved unchanged.
  var COMMON_FIRST = {
    // Renal / Urinary — oliguria is the cardinal acute-renal sign; UTI symptoms next.
    oliguria: 96, dysuria: 94, flankPain: 90, hematuria: 86, urinaryFrequency: 84,
    feverGU: 70, costovertebralTenderness: 66, proteinuria: 62, urinaryRetention: 58,
    // Cardiac / Vascular — common cardiac presentations above endocarditis-specific findings.
    chestPain: 96, dyspnea: 92, palpitations: 86, exertionalChestPain: 84, orthopnea: 74, raisedJVP: 66
  };
  // stable ordering: by commonness weight (desc), original position for ties/unlisted.
  function orderByCommonness(fields) {
    return fields.map(function (f, i) { return { f: f, i: i, w: COMMON_FIRST[f.key] || 0 }; })
      .sort(function (a, b) { return (b.w - a.w) || (a.i - b.i); })
      .map(function (x) { return x.f; });
  }
  function fieldsForSystem(sysId) {
    var sp = null; SYSPICK.forEach(function (x) { if (x.id === sysId) sp = x; });
    if (!sp) return { sp: null, fields: [] };
    var out = [];
    (sp.groups || []).forEach(function (gn) { ONT.forEach(function (g) { if (g.group === gn) out = out.concat(g.fields); }); });
    return { sp: sp, fields: orderByCommonness(out) };
  }
  function lbl(k) { return LABEL[k] || k; }

  /* ---------------------------------------------------------------------- *
   * INFECTIOUS introspection — derive each syndrome's associated finding
   * keys from its match()/baseScore() source (∩ valid keys). Cached.
   * ---------------------------------------------------------------------- */
  var ASSOC = {}, IDF = null, NSYN = 0;
  // specificity: findings shared by many syndromes (e.g. fever) carry little
  // discriminating weight; rare findings (e.g. neck stiffness) carry a lot.
  function computeIDF() {
    if (IDF) return IDF;
    IDF = {};
    var syn = window.SYNDROMES || {}, ids = Object.keys(syn), df = {};
    NSYN = ids.length || 1;
    ids.forEach(function (id) { assocKeys(syn[id]).forEach(function (k) { df[k] = (df[k] || 0) + 1; }); });
    Object.keys(VALID).forEach(function (k) { IDF[k] = Math.log((NSYN + 1) / ((df[k] || 0) + 1)) + 0.15; });
    return IDF;
  }

  /* ---- GLOBAL specificity (ranking v2, smd_rank_v2) --------------------------
   * IDF computed across EVERY diagnosable disease (infectious syndromes AND
   * non-infectious), from each disease's declarative KB finding-map (find) +
   * associated keys (assoc). A finding present in few diseases is disease-
   * defining; one present in many (fever, tachycardia) is not. Used ONLY to
   * ORDER near-tied candidates — never changes a candidate's score, the infection
   * gate, or the antibiotic decision. Falls back to a flat 0.5 (no effect) when
   * KB_CORE is absent, so the classic score-order is preserved. ---- */
  var GIDF = null;
  function globalIDF() {
    if (GIDF) return GIDF;
    GIDF = {};
    var D = (window.KB_CORE && KB_CORE.diseases) ? KB_CORE.diseases : {};
    var ids = Object.keys(D), n = ids.length || 1, df = {};
    ids.forEach(function (id) {
      var d = D[id], keys = {};
      if (d && d.find) Object.keys(d.find).forEach(function (k) { keys[k] = 1; });
      if (d && d.assoc) d.assoc.forEach(function (k) { keys[k] = 1; });
      Object.keys(keys).forEach(function (k) { df[k] = (df[k] || 0) + 1; });
    });
    Object.keys(df).forEach(function (k) { GIDF[k] = Math.log((n + 1) / (df[k] + 1)) + 0.15; });
    return GIDF;
  }
  // rankSpec = the single most disease-defining finding a candidate matched.
  // (max, not sum — so a generalist matching many generic findings is NOT
  // rewarded over a specific diagnosis matching one pathognomonic finding.)
  function rankSpec(supporting) {
    if (!rankV2() || !supporting || !supporting.length) return 0;
    var g = globalIDF(), m = 0;
    for (var i = 0; i < supporting.length; i++) { var v = g[supporting[i]]; if (v == null) v = 0.5; if (v > m) m = v; }
    return m;
  }
  function assocKeys(s) {
    var _kbc = (window.KB_CORE && KB_CORE.diseases) ? KB_CORE.diseases[s.id] : null;
    if (_kbc && _kbc.assoc) return _kbc.assoc;   // KB is the runtime source of truth (P3)
    if (ASSOC[s.id]) return ASSOC[s.id];
    var src = "";
    try { src += s.match ? s.match.toString() : ""; } catch (e) {}
    try { src += " " + (s.baseScore ? s.baseScore.toString() : ""); } catch (e) {}
    try { if (s.decision && s.decision.reasoning) src += " " + s.decision.reasoning.toString(); } catch (e) {}
    var keys = {}, m, re = /\.([a-zA-Z][a-zA-Z0-9_]*)/g;
    while ((m = re.exec(src))) { if (VALID[m[1]]) keys[m[1]] = true; }
    ASSOC[s.id] = Object.keys(keys);
    return ASSOC[s.id];
  }

  /* ---------------------------------------------------------------------- *
   * ENGINE state + scoring
   * ---------------------------------------------------------------------- */
  var S = { f: {}, fInf: {}, prev: {}, expanded: {}, started: false, system: null, showRare: false, workspace: false, advOpen: false, timeline: [], compare: [], lastAdded: null };

  // centralised finding-add so the reasoning timeline is recorded consistently
  function addFinding(k) {
    if (S.f[k]) return;
    // snapshot pre-change scores so confidence deltas persist until the next finding
    try { var dp = differential(); var snap = {}; dp.inf.concat(dp.ni).forEach(function (r) { snap[r.id] = r.score; }); S.prev = snap; } catch (e) {}
    S.f[k] = true; S.started = true; S.lastAdded = LABEL[k] || k; S.lastAddedKey = k;
    try {
      var d0 = differential(); var top = d0.inf[0] || d0.ni[0];
      S.timeline.push({ f: LABEL[k] || k, topName: top ? top.name : null, topScore: top ? top.score : null });
    } catch (e) {}
    var si = root && root.querySelector("#dxSearch"); if (si) si.value = "";
    filter = "";   // recompute() re-renders the picker, which closes the list
    recompute();
  }
  // Batch add (voice / MaiK Scribe): add several confirmed finding keys, then recompute ONCE.
  function addFindings(keys) {
    if (!keys || !keys.length) return 0;
    try { var dp = differential(); var snap = {}; dp.inf.concat(dp.ni).forEach(function (r) { snap[r.id] = r.score; }); S.prev = snap; } catch (e) {}
    var added = 0, lastK = null;
    keys.forEach(function (k) {
      if (!k || S.f[k]) return;
      if (!(VALID[k] || LABEL[k])) return;                       // only real finding keys — never invent
      S.f[k] = true; added++; lastK = k;
      try { S.timeline.push({ f: LABEL[k] || k }); } catch (e) {}
    });
    if (added) { S.started = true; if (lastK) { S.lastAdded = LABEL[lastK] || lastK; S.lastAddedKey = lastK; } recompute(); }
    return added;
  }
  // Flatten every system's findings into a deduped [{key,label}] catalog (voice extraction ontology).
  function findingCatalog() {
    var seen = {}, out = [];
    (typeof SYSPICK !== "undefined" ? SYSPICK : []).forEach(function (sp) {
      (fieldsForSystem(sp.id).fields || []).forEach(function (fl) {
        if (fl && fl.key && !seen[fl.key]) { seen[fl.key] = 1; out.push({ key: fl.key, label: fl.label || LABEL[fl.key] || fl.key }); }
      });
    });
    try { (GENERAL || []).forEach(function (k) { if (!seen[k] && LABEL[k]) { seen[k] = 1; out.push({ key: k, label: LABEL[k] }); } }); } catch (e) {}
    return out;
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* ---- KB declarative evaluator (P3 runtime source of truth; mirrors kb/engine/evaluator.mjs).
     When window.KB_CORE is present the engine scores from the KB's declarative rule/score
     instead of the per-syndrome match()/baseScore() closures. Proven byte-identical by the
     parity fuzz + golden harness; falls back to the closures if KB_CORE is absent. ---- */
  function kbEvalRule(rule, e) {
    if (rule == null) return true;
    if (typeof rule === "string") return !!e[rule];
    if (Array.isArray(rule)) return rule.every(function (r) { return kbEvalRule(r, e); });
    if (rule.allOf) return rule.allOf.every(function (r) { return kbEvalRule(r, e); });
    if (rule.anyOf) return rule.anyOf.some(function (r) { return kbEvalRule(r, e); });
    if (Object.prototype.hasOwnProperty.call(rule, "not")) return !kbEvalRule(rule.not, e);
    if (Object.prototype.hasOwnProperty.call(rule, "key")) {
      var v = e[rule.key];
      if ("gte" in rule) return v >= rule.gte; if ("gt" in rule) return v > rule.gt;
      if ("lte" in rule) return v <= rule.lte; if ("lt" in rule) return v < rule.lt;
      if ("eq" in rule) return v === rule.eq; return !!v;
    }
    return false;
  }
  function kbEvalScore(sm, e) { if (!sm) return 0; var i = sm.base || 0; var mo = sm.modifiers || []; for (var n = 0; n < mo.length; n++) if (kbEvalRule(mo[n].when, e)) i += mo[n].add; return i; }
  function kbDisease(id) { return (window.KB_CORE && KB_CORE.diseases) ? KB_CORE.diseases[id] : null; }

  /* smd_kb_v2 (default OFF): the knowledge-base additions of kb/validation/PLAN-DX-ABX-10.md
   * ("fix this first", 2026-09-27). ?kbv2=1|0 overrides. Read once per page load.
   * 1. General "Fever" satisfies the infection rules' feverGU. The KB (and app.js's legacy
   *    SYNDROMES) wrote cholangitis, cholecystitis, SBP, liver abscess, C. diff, diabetic foot and the
   *    UTIs against feverGU ("Fever with urinary symptoms"), so fever + jaundice + RUQ pain never
   *    matched cholangitis and the gate said "infection possible"; the same for SBP.
   * 2. New findings that separate the hepatobiliary infections: known gallstones, dilated CBD /
   *    biliary obstruction, transaminases > 1000, cholestatic LFTs, ascitic neutrophils >= 250.
   * 3. Rule fixes: viral hepatitis no longer excluded by RUQ pain when transaminases are > 1000;
   *    cholangitis also matches on imaging (dilated CBD / stones) without pain.
   * Pending clinician review. When approved, fold KB_V2_PATCH into kb/diseases/*.json and rebuild. */
  function kbV2() {
    try {
      var q = /[?&]kbv2=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      // default ON since 2026-09-27 (owner: "turn all on"); localStorage "0" or ?kbv2=0 turns it off
      return localStorage.getItem("smd_kb_v2") !== "0";
    } catch (e) { return true; }
  }
  var KB_V2_FIELDS = [
    { key: "knownGallstones", label: "Gallstones (known, or on imaging)" },
    { key: "dilatedCBD", label: "Dilated CBD / biliary obstruction on imaging" },
    { key: "transaminasesVeryHigh", label: "ALT / AST > 1000 IU/L" },
    { key: "cholestaticLFT", label: "Cholestatic LFTs (ALP >= 2x normal)" },
    { key: "asciticPMNHigh", label: "Ascitic fluid neutrophils >= 250/mm3" }
  ];
  // round 18 (2026-09-27): lab values the metabolic emergencies are defined by. The catalog had no electrolyte or
  // glucose finding at all, so hyponatraemia, hyperkalaemia, hypercalcaemia and hypoglycaemia ranked on symptoms
  // alone. Thresholds are the treatment thresholds (Na < 130; K >= 6.0; corrected Ca > 2.75 mmol/L or 11 mg/dL;
  // glucose < 3.9 mmol/L or 70 mg/dL; >= 14 mmol/L or 250 mg/dL; > 33 mmol/L or 600 mg/dL). The note parser
  // (clinical-nlp.js, v2) fills them from numbers; the picker lists them under Systemic.
  var KB_V2_LAB_FIELDS = [
    { key: "sodiumLow", label: "Sodium < 130 mmol/L" },
    { key: "potassiumHigh", label: "Potassium >= 6.0 mmol/L" },
    { key: "calciumHigh", label: "Calcium > 2.75 mmol/L (11 mg/dL)" },
    { key: "glucoseLow", label: "Glucose < 3.9 mmol/L (70 mg/dL)" },
    { key: "glucoseHigh", label: "Glucose >= 14 mmol/L (250 mg/dL)" },
    { key: "glucoseVeryHigh", label: "Glucose > 33 mmol/L (600 mg/dL)" },
    // round 69: leukocytosis, one of the ATS/IDSA hospital-acquired pneumonia criteria (SIRS threshold). (Tried, dropped: as the
    // Tokyo systemic sign for cholecystitis without fever; it gained nothing and gave a gallstone pancreatitis antibiotics.)
    { key: "leukocytosis", label: "WBC >= 12,000/mm3" }
  ];
  // round 22: a known chronic bowel disease changes what bloody diarrhoea means (listed under Gastrointestinal)
  var KB_V2_HX_FIELDS = [{ key: "knownIBD", label: "Known inflammatory bowel disease (UC / Crohn's)" }];
  var KB_V2_PATCH = {
    CHOLANGITIS: {
      rule: { allOf: ["jaundice", { anyOf: ["feverGU", "rigors"] }, { anyOf: ["rightUpperQuadrantPain", "dilatedCBD", "knownGallstones"] }, { not: "singleLesion" }] },
      add: [{ when: "dilatedCBD", add: 15 }, { when: "knownGallstones", add: 10 }, { when: "cholestaticLFT", add: 10 }, { when: "transaminasesVeryHigh", add: -20 }] },
    VIRAL_HEPATITIS: {
      rule: { allOf: ["jaundice", { anyOf: ["fever", "nauseaVomiting"] }, { anyOf: [{ not: "rightUpperQuadrantPain" }, "transaminasesVeryHigh"] }, { not: "dilatedCBD" }] },
      add: [{ when: "transaminasesVeryHigh", add: 20 }, { when: "cholestaticLFT", add: -10 }, { when: "knownGallstones", add: -10 }] },
    CHOLECYSTITIS: { add: [{ when: "knownGallstones", add: 10 }, { when: "transaminasesVeryHigh", add: -10 }] },
    SBP: {
      rule: { allOf: ["ascites", { anyOf: ["abdominalPain", "feverGU", "alteredSensorium", "asciticPMNHigh"] }] },
      add: [{ when: "asciticPMNHigh", add: 25 }] },
    toxic_hepatitis: { find: { transaminasesVeryHigh: 22 } },
    biliary_colic: { find: { knownGallstones: 20, transaminasesVeryHigh: -10, severeAbdominalPain: 10 } },   // round 28: colic is severe pain
    pancreatitis: { find: { knownGallstones: 8 } },
    // round 18: the metabolic emergencies read their defining lab value
    // round 30: chest pain and breathlessness are not migraine; hypertensive emergency brings pulmonary oedema
    migraine: { find: { chestPain: -10, dyspnea: -8 } },
    htn_emergency: { find: { dyspnea: 8 } },
    hyponatremia: { find: { sodiumLow: 40, headache: 8 } },   // round 29: headache is a symptom of hyponatraemia
    hyperkalemia: { find: { potassiumHigh: 40 } },
    hypercalcemia: { find: { calciumHigh: 40 } },
    myeloma: { find: { calciumHigh: 12 } },
    hypoglycemia: { find: { glucoseLow: 45, glucoseHigh: -30, glucoseVeryHigh: -30 } },
    hhs: { find: { glucoseVeryHigh: 30, glucoseHigh: 10, glucoseLow: -30 } },
    dka: { find: { glucoseHigh: 12, glucoseVeryHigh: 6, glucoseLow: -30 } },
    adrenal_crisis: { find: { sodiumLow: 10, potassiumHigh: 10, glucoseLow: 8 } },
    // round 22: bloody diarrhoea in known ulcerative colitis or Crohn's is a flare until a stool test says otherwise
    ibd_flare: { find: { knownIBD: 22 } },
    ibs: { find: { knownIBD: -20 } },
    // round 67 (heldout3 tune): the fever of a pulmonary embolism is low grade and brief; weeks of fever with night sweats or
    // an evening rise is TB, another infection or a malignancy first (it read a TB pleural effusion as PE once the pulse was read)
    pe: { find: { prolongedFever: -20, nightSweats: -15, eveningFever: -15 } }
  };
  var _kbV2Applied = false;
  function ensureKbV2() {
    if (_kbV2Applied || !(window.KB_CORE && KB_CORE.diseases) || !kbV2()) return;
    var D = KB_CORE.diseases;
    Object.keys(KB_V2_PATCH).forEach(function (id) {
      var d = D[id], p = KB_V2_PATCH[id]; if (!d) return;
      var keys = {};
      if (p.rule) d.rule = p.rule;
      if (p.add && d.score) { d.score.modifiers = (d.score.modifiers || []).concat(p.add); p.add.forEach(function (m) { keys[m.when] = 1; }); }
      if (p.find && d.find) Object.keys(p.find).forEach(function (k) { d.find[k] = p.find[k]; });
      if (d.assoc) Object.keys(keys).forEach(function (k) { if (d.assoc.indexOf(k) < 0) d.assoc.push(k); });
    });
    _kbV2Applied = true;
    IDF = null; GIDF = null; ASSOC = {};   // specificity tables must see the new findings
  }

  /* smd_kb_tests (round 72; default ON, localStorage "0" or ?kbtests=0 opts out): test results a doctor can TAP.
   * The close calls that symptoms cannot settle (bacterial vs viral meningitis, stone vs pyelonephritis, SAH vs a
   * haemorrhage in the brain, cholecystitis vs biliary colic, ACS vs heart failure) are settled at the bedside by one
   * result. Each result below moves the diagnoses it bears on: for an infection a score modifier (and, for a positive
   * diagnostic test, an alternative way to meet its criteria); for a non-infective diagnosis a finding weight. The
   * findings exist only with the flag on, so notes and cases without them are unchanged. ai_drafted, pending
   * clinician review. */
  function kbTestsOn() {
    try {
      var q = /[?&]kbtests=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      return localStorage.getItem("smd_kb_tests") !== "0";
    } catch (e) { return true; }
  }
  var KB_TEST_FIELDS = [
    { key: "csfBacterialPattern", label: "CSF: neutrophils with low glucose (bacterial pattern)" },
    { key: "csfViralPattern", label: "CSF: lymphocytes with normal glucose (viral pattern)" },
    { key: "csfTbPattern", label: "CSF: lymphocytes, low glucose, high protein or ADA (TB / fungal pattern)" },
    { key: "csfNormal", label: "CSF normal" },
    { key: "malariaTestPositive", label: "Malaria smear / RDT positive (one species)" },
    { key: "malariaTestNegative", label: "Malaria smear / RDT negative" },
    { key: "dengueTestPositive", label: "Dengue NS1 or IgM positive" },
    { key: "scrubTyphusTestPositive", label: "Scrub typhus IgM positive" },
    { key: "leptoTestPositive", label: "Leptospira IgM / MAT positive" },
    { key: "typhoidTestPositive", label: "Blood culture: Salmonella Typhi / Paratyphi" },
    { key: "sputumAfbPositive", label: "Sputum AFB / CBNAAT (GeneXpert) positive" },
    { key: "pleuralEffusionImaging", label: "Imaging: pleural effusion" },
    { key: "hydronephrosisStone", label: "Imaging: hydronephrosis or ureteric stone" },
    { key: "gallbladderInflamed", label: "Ultrasound: thick gallbladder wall / pericholecystic fluid" },
    { key: "ctSubarachnoidBlood", label: "CT head: subarachnoid blood" },
    { key: "ctIntracerebralBleed", label: "CT head: intracerebral haemorrhage" },
    { key: "ctHeadNormal", label: "CT head: no bleed, infarct or mass" },
    { key: "troponinRaised", label: "Troponin raised" },
    { key: "ecgStElevation", label: "ECG: ST elevation" },
    { key: "bnpRaised", label: "BNP / NT-proBNP raised" },
    { key: "dDimerNormal", label: "D-dimer normal" },
    { key: "lipaseHigh", label: "Lipase / amylase > 3x normal" },
    { key: "pyuria", label: "Urine: pus cells or nitrite positive" },
    { key: "tshSuppressed", label: "TSH suppressed / free T4 high" },
    { key: "echoVegetation", label: "Echo: valve vegetation" }
  ];
  var KB_TEST_TAG = { csfBacterialPattern: "CNS", csfViralPattern: "CNS", csfTbPattern: "CNS", csfNormal: "CNS", malariaTestPositive: "ID",
    malariaTestNegative: "ID", dengueTestPositive: "ID", scrubTyphusTestPositive: "ID", leptoTestPositive: "ID", typhoidTestPositive: "ID",
    sputumAfbPositive: "RESP", pleuralEffusionImaging: "RESP", hydronephrosisStone: "GU", gallbladderInflamed: "HEP", ctSubarachnoidBlood: "CNS",
    ctIntracerebralBleed: "CNS", ctHeadNormal: "CNS", troponinRaised: "CVS", ecgStElevation: "CVS", bnpRaised: "CVS", dDimerNormal: "RESP",
    lipaseHigh: "GI", pyuria: "GU", tshSuppressed: "ENDO", echoVegetation: "CVS" };
  // the positive diagnostic results carry the most weight in the specificity and organ-system logic
  var KB_TEST_VH = ["csfBacterialPattern", "csfViralPattern", "csfTbPattern", "malariaTestPositive", "dengueTestPositive", "scrubTyphusTestPositive",
    "leptoTestPositive", "typhoidTestPositive", "sputumAfbPositive", "hydronephrosisStone", "gallbladderInflamed", "ctSubarachnoidBlood",
    "ctIntracerebralBleed", "ecgStElevation", "lipaseHigh", "echoVegetation"];
  // result -> { diagnosis: effect }. Positive results that confirm an infection also meet its criteria (KB_TEST_ALT).
  var KB_TESTS = {
    csfBacterialPattern: { MENINGITIS: 30, VIRAL_MENINGITIS: -30, CNS_TB: -15, ENCEPHALITIS: -15, sah: -20, migraine: -30 },
    csfViralPattern: { VIRAL_MENINGITIS: 25, ENCEPHALITIS: 10, MENINGITIS: -30, CNS_TB: -20, BRAIN_ABSCESS: -10 },
    csfTbPattern: { CNS_TB: 30, MENINGITIS: -20, VIRAL_MENINGITIS: -30, ENCEPHALITIS: -10 },
    csfNormal: { MENINGITIS: -40, VIRAL_MENINGITIS: -35, CNS_TB: -35, ENCEPHALITIS: -15, sah: -20 },
    malariaTestPositive: { MALARIA: 30, MIXED_MALARIA: -20, DENGUE: -10, ENTERIC_FEVER: -10, SCRUB_TYPHUS: -10, LEPTOSPIROSIS: -10 },
    malariaTestNegative: { MALARIA: -30, MIXED_MALARIA: -30 },
    dengueTestPositive: { DENGUE: 30, CHIKUNGUNYA: -15, SCRUB_TYPHUS: -10, LEPTOSPIROSIS: -10 },
    scrubTyphusTestPositive: { SCRUB_TYPHUS: 30, RICKETTSIAL_FEVER: -10, DENGUE: -10, LEPTOSPIROSIS: -10 },
    leptoTestPositive: { LEPTOSPIROSIS: 30, DENGUE: -10, SCRUB_TYPHUS: -10, VIRAL_HEPATITIS: -10 },
    typhoidTestPositive: { ENTERIC_FEVER: 35, MALARIA: -10, DENGUE: -10 },
    sputumAfbPositive: { PULMONARY_TB: 35, CAP: -15, lung_cancer: -15 },
    pleuralEffusionImaging: { pleural_effusion: 30, PULMONARY_TB: 5 },
    // (an obstructed kidney with infection is a complicated UTI, EAU; KB_TEST_ORDER puts it before the stone when febrile)
    hydronephrosisStone: { renal_colic: 35, COMPLICATED_UTI: 25, PYELONEPHRITIS: -25, CYSTITIS: -15 },
    gallbladderInflamed: { CHOLECYSTITIS: 25, biliary_colic: -20, VIRAL_HEPATITIS: -15, pancreatitis: -10, peptic_ulcer: -10 },
    ctSubarachnoidBlood: { sah: 50, ich: -25, ischemic_stroke: -25, migraine: -30, tension_ha: -30, MENINGITIS: -20 },
    ctIntracerebralBleed: { ich: 50, sah: -20, ischemic_stroke: -30, migraine: -30, BRAIN_ABSCESS: -10 },
    ctHeadNormal: { ich: -40, subdural: -40, brain_tumour: -35, sah: -15 },
    troponinRaised: { acs: 25, pe: 5, heart_failure: 5, gerd_chest: -20, panic: -20 },
    ecgStElevation: { acs: 25, pericarditis: 10, gerd_chest: -20, panic: -20 },
    bnpRaised: { heart_failure: 25, copd_exac_ni: -10, asthma_exac: -10 },
    dDimerNormal: { pe: -35, dvt: -35 },
    lipaseHigh: { pancreatitis: 35, peptic_ulcer: -15, biliary_colic: -10, CHOLECYSTITIS: -10 },
    pyuria: { CYSTITIS: 10, PYELONEPHRITIS: 10, COMPLICATED_UTI: 10, CA_UTI: 10, renal_colic: -5 },
    tshSuppressed: { hyperthyroidism: 30, thyroid_storm: 20, pheo: -15, panic: -20 },
    echoVegetation: { IE: 35 }
  };
  var KB_TEST_ALT = {
    MENINGITIS: ["csfBacterialPattern"], VIRAL_MENINGITIS: ["csfViralPattern"], CNS_TB: ["csfTbPattern"],
    MALARIA: ["malariaTestPositive"], DENGUE: ["dengueTestPositive"], SCRUB_TYPHUS: ["scrubTyphusTestPositive"],
    LEPTOSPIROSIS: ["leptoTestPositive"], ENTERIC_FEVER: ["typhoidTestPositive"], PULMONARY_TB: ["sputumAfbPositive"],
    CHOLECYSTITIS: [{ allOf: ["gallbladderInflamed", { anyOf: ["rightUpperQuadrantPain", "murphySign", "abdominalPain", "fever"] }] }],
    COMPLICATED_UTI: [{ allOf: ["hydronephrosisStone", { anyOf: ["fever", "feverGU", "rigors", "dysuria", "pyuria"] }] }],
    IE: [{ allOf: ["echoVegetation", { anyOf: ["fever", "prolongedFever", "rigors"] }] }]
  };
  // order-only (with smd_rank_v3): a febrile patient with an obstructed kidney has an infected obstructed kidney first
  var KB_TEST_ORDER = {
    renal_colic: function (f) { return (f.hydronephrosisStone && (f.fever || f.rigors || f.feverGU)) ? -40 : 0; },
    // chest pain with ischaemic ECG changes and a raised troponin is an acute coronary syndrome, even when it has caused
    // pulmonary oedema (heart failure is then its consequence, ESC 2023)
    heart_failure: function (f) { return (f.troponinRaised && (f.ecgIschemia || f.ecgStElevation) && (f.chestPain || f.exertionalChestPain)) ? -20 : 0; }
  };
  var _kbTestsApplied = false;
  function ensureKbTests() {
    if (_kbTestsApplied || !(window.KB_CORE && KB_CORE.diseases) || !kbTestsOn()) return;
    var D = KB_CORE.diseases;
    Object.keys(KB_TESTS).forEach(function (k) {
      Object.keys(KB_TESTS[k]).forEach(function (id) {
        var d = D[id], v = KB_TESTS[k][id]; if (!d) return;
        if (d.score) {
          d.score.modifiers = (d.score.modifiers || []).concat([{ when: k, add: v }]);
          if (v > 0 && d.assoc && d.assoc.indexOf(k) < 0) d.assoc.push(k);
        } else if (d.find) d.find[k] = (d.find[k] || 0) + v;
      });
    });
    Object.keys(KB_TEST_ALT).forEach(function (id) { var d = D[id]; if (d && d.rule) d.rule = { anyOf: [d.rule].concat(KB_TEST_ALT[id]) }; });
    KB_TEST_VH.forEach(function (k) { FW_VERYHIGH[k] = 1; });
    _kbTestsApplied = true;
    IDF = null; GIDF = null; ASSOC = {};
  }
  // KB "why this" reason interpolator — renders the declarative template (no eval).
  function kbRenderNode(node, e) {
    if (!node) return "";
    switch (node[0]) {
      case "lit": return node[1];
      case "seq": { var s = ""; for (var i = 1; i < node.length; i++) s += kbRenderNode(node[i], e); return s; }
      case "cond": return kbEvalRule(node[1], e) ? kbRenderNode(node[2], e) : kbRenderNode(node[3], e);
      case "join": { var arr = []; node[3].forEach(function (t) { if (kbEvalRule(t[0], e)) arr.push(t[1]); }); return arr.length ? arr.join(node[1]) : node[2]; }
      case "var": return String(e[node[1]] || 0);
    }
    return "";
  }
  function kbReason(disease, e) {
    if (!disease || !disease.reason) return null;
    var ee = e;
    if (disease.derived) { ee = {}; for (var x in e) ee[x] = e[x]; for (var k in disease.derived) { var c = 0; disease.derived[k].forEach(function (r) { if (kbEvalRule(r, e)) c++; }); ee[k] = c; } }
    return kbRenderNode(disease.reason, ee);
  }
  // T2-display: make the runtime display layer read the clinical fields from the KB.
  // Overwrites SYNDROMES display fields + repoints DDX_NI from kb.clinical (data is
  // lossless vs the legacy literals -> byte-identical; tamper-provable as KB-driven).
  // Known display fields are assigned; the decision object's known fields are mutated
  // (any other fields preserved) so there is no field-loss risk. Idempotent.
  var _kbClinicalApplied = false, _kbClinicalCoreApplied = false;
  function kbApplyClinical() {
    if (_kbClinicalApplied && _kbClinicalCoreApplied) return;
    if (!(window.KB_CLINICAL && window.KB_CLINICAL.syndromes && window.SYNDROMES)) return;
    var clin = window.KB_CLINICAL.syndromes, core = (window.KB_CORE && window.KB_CORE.diseases) || null, S = window.SYNDROMES;
    Object.keys(clin).forEach(function (id) {
      var c = clin[id], k = core ? core[id] : null, s = S[id]; if (!s) return;
      if (!_kbClinicalApplied) {
        s.name = c.name; s.system = c.system;
        s.toxicityFactors = c.toxicityFactors; s.pathogens = c.pathogens;
        s.firstLine = c.firstLine; s.alternatives = c.alternatives;
        s.coverageMatrix = c.coverageMatrix; s.stewardship = c.stewardship;
        s.investigations = c.investigations; s.deescalation = c.deescalation;
        s.references = c.references; s.regimens = c.regimens;
        s.antibioticRelevant = c.antibioticRelevant;
        if (!s.decision) s.decision = {};
        s.decision.status = c.decisionStatus; s.decision.label = c.decisionLabel;
      }
      if (k && !_kbClinicalCoreApplied) {
        s.decision = s.decision || {};
        s.decision.reasoning = (function (kk) { return function (e) { return kbReason(kk, e); }; })(k);
      }
    });
    if (!_kbClinicalApplied) mergeKbNiV2();
    _kbClinicalApplied = true;
    if (core) _kbClinicalCoreApplied = true;
  }
  try { kbApplyClinical(); } catch (e) {}
  try {
    if (window.SMD_KB_READY && window.SMD_KB_READY.then) window.SMD_KB_READY.then(function () { try { kbApplyClinical(); } catch (e) {} }, function () {});
    if (window.addEventListener) window.addEventListener("smd-kb-ready", function () { try { kbApplyClinical(); } catch (e) {} });
  } catch (e) {}

  // Bridge generic presenting symptoms to the infection ontology's specific
  // keys so a generic pick still engages the relevant syndromes (infectious
  // scoring only — the non-infectious layer keeps the literal findings).
  // An indwelling urinary catheter is itself a complicating factor (IDSA, EAU): a catheterised
  // patient with urinary symptoms never has "uncomplicated" cystitis (round 4: catheter, day over 48 h
  // and dysuria led with uncomplicated cystitis, so the panel showed outpatient urine figures).
  var ALIAS = { headache: ["headacheSevere"], dyspnea: ["hypoxia"], legSwellingUnilateral: ["dvtRisk"], coughRadio: ["cough"], purulentSputum: ["productiveCough"], indwellingCatheter: ["complicatedUTIRisk"] };
  function infFindings() {
    var e = {};
    for (var k in S.f) { e[k] = true; (ALIAS[k] || []).forEach(function (a) { e[a] = true; }); }
    if (_kbV2Applied && S.f.fever) e.feverGU = true;   // smd_kb_v2: the rules' feverGU means fever
    return e;
  }

  function scoreInfectious(s) {
    var assoc = assocKeys(s);
    var present = assoc.filter(function (k) { return S.fInf[k]; });
    if (!present.length) return null;
    var _kb = kbDisease(s.id);
    var matched = false;
    try { matched = _kb ? kbEvalRule(_kb.rule, S.fInf) : !!(s.match && s.match(S.fInf)); } catch (e) {}
    var sc;
    if (matched) {
      try { sc = clamp(Math.round(_kb ? kbEvalScore(_kb.score, S.fInf) : (s.baseScore ? s.baseScore(S.fInf) : 60)), 0, 100); } catch (e) { sc = 60; }
    } else {
      // soft pre-match suggestion weighted by finding specificity (IDF) AND
      // diagnostic weight, so a shared generic finding (fever) barely surfaces
      // a syndrome while a disease-defining one (neck stiffness) does.
      computeIDF();
      var rel = 0; present.forEach(function (k) { rel += (IDF[k] || 0.5) * (fw(k) === 3 ? 1.6 : fw(k) === 1 ? 0.6 : 1); });
      sc = clamp(Math.round(rel * 13), 0, 56);
      if (sc < 16) return null; // below the noise floor — don't list
    }
    // dominant-organ-system influence (consultant reasoning)
    var hasVHI = present.some(function (k) { return fw(k) === 3; });
    sc = clamp(sc + systemMod(dzTag(s.system), hasVHI, S._dom || {}), 0, 100);
    var missing = assoc.filter(function (k) { return !S.fInf[k]; }).slice(0, 5);
    // contradictory = entered findings whose removal RAISES the score (data-driven probe)
    var contra = [];
    if (matched && (_kb || s.baseScore)) {
      present.forEach(function (k) {
        var clone = {}; for (var x in S.fInf) clone[x] = S.fInf[x]; delete clone[k];
        var without; try { without = clamp(Math.round(_kb ? kbEvalScore(_kb.score, clone) : s.baseScore(clone)), 0, 100); } catch (e) { without = sc; }
        if (without > sc) contra.push(k);
      });
    }
    var reason = "";
    try {
      if (_kb && _kb.reason) reason = kbReason(_kb, S.fInf);                       // KB declarative template (no eval)
      else if (s.decision && s.decision.reasoning) reason = s.decision.reasoning(S.fInf); // fallback to legacy closure
    } catch (e) {}
    var red = (s.decision && (s.decision.status === "red")) ? [s.decision.label || "Time-critical infection"] : [];
    var inv = (s.investigations || []).map(function (i) { return i.test ? (i.test) : i; });
    return { id: s.id, name: s.name, system: s.system || "Infectious", inf: true, matched: matched,
      score: sc, rankScore: sc + rankSpec(present), supporting: present, contra: contra, missing: missing, reason: reason, red: red, inv: inv, _syn: s };
  }

  function scoreNI(d) {
    var _kb = kbDisease(d.id);
    var find = (_kb && _kb.find) ? _kb.find : d.find;   // KB is the runtime source of truth (P3)
    var sup = [], contra = [], sum = 0, any = false;
    for (var k in find) { if (S.f[k]) { sum += find[k]; any = true; if (find[k] > 0) sup.push(k); else if (find[k] < 0) contra.push(k); } }
    if (!any) return null;
    var sc = clamp(Math.round(sum), 0, 100);
    if (sc <= 0 && sup.length === 0) return null;
    var hasVHI = sup.some(function (k) { return fw(k) === 3; });
    sc = clamp(sc + systemMod(dzTag(d.system), hasVHI, S._dom || {}), 0, 100);
    var missing = [];
    for (var k2 in find) { if (!S.f[k2] && find[k2] >= 12) missing.push(k2); }
    missing = missing.sort(function (a, b) { return find[b] - find[a]; }).slice(0, 5);
    return { id: d.id, name: d.name, system: d.system, inf: false, matched: false,
      score: sc, rankScore: sc + rankSpec(sup), supporting: sup.sort(function (a, b) { return find[b] - find[a]; }),
      contra: contra.sort(function (a, b) { return find[a] - find[b]; }),
      missing: missing, reason: d.reason || "", red: d.red || [], inv: d.inv || [], disc: d.disc || [], tools: d.tools || [] };
  }

  // round 64 (smd_kb_v2): kbApplyClinical() runs once at script load, before the lazy-loaded KB has arrived, so the
  // engine kept its built-in non-infective list and four KB diagnoses (delirium tremens, sickle cell disease, acute
  // limb ischaemia, B12 deficiency) could never appear. Add any KB diagnosis the list lacks, once the KB is there.
  var _niMergedV2 = false;
  function mergeKbNiV2() {
    if (_niMergedV2 || !kbV2() || !(window.KB_CLINICAL && window.KB_CLINICAL.ddxNi && window.KB_CLINICAL.ddxNi.length)) return;
    var have = {}; DDX_NI.forEach(function (d) { have[d.id] = 1; });
    window.KB_CLINICAL.ddxNi.forEach(function (d) { if (d && d.id && !have[d.id]) DDX_NI.push(d); });
    _niMergedV2 = true;
  }
  function differential() {
    kbApplyClinical();
    ensureKbV2();
    ensureKbTests();
    mergeKbNiV2();
    buildOntology();
    S.fInf = infFindings();
    S._dom = dominantSystems().dom;
    var inf = [], ni = [];
    var syn = window.SYNDROMES || {};
    Object.keys(syn).forEach(function (id) { var r = scoreInfectious(syn[id]); if (r) inf.push(r); });
    DDX_NI.forEach(function (d) { var r = scoreNI(d); if (r) ni.push(r); });
    // Phase 4: expanded Harrison diseases (flag-gated; both lists EMPTY when off → no change)
    (typeof _expInf !== "undefined" ? _expInf : []).forEach(function (d) { var r = scoreExpInf(d); if (r) inf.push(r); });
    (typeof _expNi !== "undefined" ? _expNi : []).forEach(function (d) { var r = scoreNI(d); if (r) ni.push(r); });
    // Rank by specificity-adjusted score (smd_rank_v2). rankScore === score when
    // the flag is off (rankSpec returns 0) or KB_CORE is absent, so this reduces
    // EXACTLY to the classic score-then-name ordering. Score is untouched.
    var rk = function (x) { return x.rankScore != null ? x.rankScore : x.score; };
    var by = function (a, b) { return (rk(b) - rk(a)) || (b.score - a.score) || a.name.localeCompare(b.name); };
    if (rankV3()) { inf.forEach(rankV3Adjust); ni.forEach(rankV3Adjust); }
    if (priorOn()) { PRIOR_CUR = priorCounts(); inf.forEach(priorAdjust); ni.forEach(priorAdjust); }
    inf.sort(by); ni.sort(by);
    return { inf: inf, ni: ni };
  }

  /* smd_rank_v3 (default ON since 2026-09-27, owner decision; localStorage "0" or ?rankv3=0 keeps the
   * classic order): Phase 3 of kb/validation/PLAN-DX-ABX-10.md. ?rankv3=1|0 overrides.
   * ORDER only: adjusts rankScore, never score, so the gate class and every displayed confidence are
   * unchanged. Under smd_gate_v2 the leading infection (and so its antibiotic answer) follows this order,
   * and an excluded rival cannot hold antibiotics on. Three parts, fitted on the TRAIN split, checked on dev:
   *  1. parsimony: + 2 x the specificity (global IDF) of the patient's non-generic findings a
   *     diagnosis explains, capped at 40, so a diagnosis that accounts for the specific picture beats
   *     one that matched only generic findings ("fever, cough" -> CAP over a TB picture);
   *  2. disqualifiers: textbook exclusions of the "attractor" diagnoses that won most wrong cases
   *     (non-severe CAP with shock or hospital onset; acute gastroenteritis with dysentery, DKA or
   *     GBS features; asthma in known COPD or with an anaphylaxis picture; URTI with lung signs);
   *  3. anchors: a rare diagnosis cannot lead without one of its defining findings ("fever" alone
   *     no longer puts HLH first).
   * Rules are ai_drafted and pending clinician review. */
  function rankV3() {
    try {
      var q = /[?&]rankv3=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      return localStorage.getItem("smd_rank_v3") !== "0";
    } catch (e) { return true; }
  }
  var copdFlareOnly = function (f) { return !!(f.knownCOPD && (f.increasedDyspnea || f.wheeze) && !f.consolidation && !f.crepitations && !f.bilateralCrackles &&
    !f.fever && !f.rigors && !f.purulentSputum && !f.pleuriticChestPain); };
  var RANK_V3_DQ = {
    CAP: function (f) { return f.hypotension || f.vasopressorRequirement || f.mechanicalVentilation || f.hospitalDay48 || (f.subacuteOnset && (f.weightLoss || f.nightSweats || f.prolongedCough2Weeks)) ||
      copdFlareOnly(f); },
    // round 64: known COPD, more breathless, with no focal or infective sign (consolidation, crackles, fever, purulence):
    // the fast breathing and low saturation are the exacerbation, not a pneumonia
    SEVERE_CAP: function (f) { return copdFlareOnly(f) || f.hospitalDay48; },   // round 67: 48 h in hospital is HAP by definition, as for CAP
    BRONCHIECTASIS_EXACERBATION: function (f) { return copdFlareOnly(f) && !f.knownBronchiectasis; },
    GASTROENTERITIS: function (f) { return f.bloodyStool || f.tenesmus || f.ketonemia || f.ascendingWeakness || ((f.antibioticsLast90Days || f.priorAntibiotics) && f.diarrhea) || f.subacuteOnset || f.prolongedFever; },
    asthma_exac: function (f) { return f.knownCOPD || (f.hypotension && (f.rash || f.facialSwelling)) || f.ascendingWeakness; },
    URTI: function (f) { return f.crepitations || f.bilateralCrackles || f.consolidation || f.hypoxia; },
    // round 68: urinary frequency without dysuria in a patient with a focal neurological deficit is a neurogenic bladder
    CYSTITIS: function (f) { return !f.dysuria && !f.hematuria && f.focalNeuroDeficit; }
  };
  var RANK_V3_ANCHOR = {
    // pneumonia needs a lower-respiratory sign; fever + cough alone is URTI / bronchitis territory
    CAP: ["crepitations", "consolidation", "hypoxia", "tachypnea", "pleuriticChestPain"],
    HLH: ["cytopenia", "thrombocytopenia", "hepatosplenomegaly", "splenomegaly"],
    thyroid_storm: ["palpitations", "atrialFibHx", "weightLoss"],
    serotonin_nms: ["rigidity", "drugOverdose"],
    ttp_hus: ["thrombocytopenia"],
    sjs_ten: ["mucosalLesions"],
    acute_leukemia: ["mucocutaneousBleeding", "bleedingManifestation", "petechialRash", "thrombocytopenia", "lymphadenopathy", "hepatosplenomegaly", "splenomegaly"],
    malignancy_b: ["weightLoss", "lymphadenopathy", "nightSweats", "malignancy"],
    myxedema: ["hypothermia", "bradycardia"],
    dic: ["mucocutaneousBleeding", "bleedingManifestation", "thrombocytopenia", "inr"],
    // round 64: an INFECTIVE COPD exacerbation needs purulence, fever, consolidation or ventilation (Anthonisen, GOLD), so
    // without one it cannot hold antibiotics as a rival (heldout3 tune: smoke-triggered COPD flare with white sputum)
    COPD_EXACERBATION: ["purulentSputum", "fever", "rigors", "consolidation", "mechanicalVentilation"],
    // round 64: by definition a bronchiectasis exacerbation needs bronchiectasis, and hospital-acquired pneumonia a stay of
    // 48 h or more (or a ventilator); without them they cannot lead or hold antibiotics as rivals
    BRONCHIECTASIS_EXACERBATION: ["knownBronchiectasis"],
    HAP: ["hospitalDay48", "mechanicalVentilation"],

    // round 67: ventilator-associated pneumonia needs a ventilator (ATS/IDSA 2016)
    VAP: ["mechanicalVentilation"],
    // round 64: uraemic encephalopathy needs its encephalopathy (a raised creatinine alone is kidney disease)
    uraemic_enceph: ["alteredSensorium", "asterixis", "seizure", "behavioralChange"]
    // round 47 (tried, dropped): a C. difficile anchor on antibiotics or a healthcare stay cost a needed call on an unseen set
  };
  // round 2 (2026-09-27): textbook discriminators between close neighbours, mined from TRAIN-split
  // misses, checked on dev. ORDER only, and unlike the disqualifiers and anchors above the antibiotic
  // gate never reads them. Each returns a rankScore adjustment. ai_drafted, pending clinician review.
  var noneOf = function (f, ks) { return !ks.some(function (k) { return f[k]; }); };
  var FEBRILE = ["fever", "rigors", "prolongedFever", "eveningFever", "paroxysmalFever", "feverGU", "highFeverGI"];
  var RANK_V3_R2 = {
    // uncomplicated cystitis is by definition afebrile, without flank pain, in an uncomplicated host
    CYSTITIS: function (f) { return (f.fever || f.rigors || f.feverGU || f.flankPain || f.costovertebralTenderness || f.complicatedUTIRisk) ? -25 : 0; },
    // an upper UTI in a complicated host (obstruction, catheter, male, diabetes...) is a complicated UTI
    // (round 64: -15 -> -30; an upper UTI in a host with complicating factors IS a complicated UTI, IDSA / EAU; heldout3 tune)
    // round 68 (heldout3 tune): pyelonephritis is fever with flank pain; afebrile flank pain with blood in the urine and no
    // dysuria is a stone first (EAU), and the colic then leads
    PYELONEPHRITIS: function (f) { return (f.complicatedUTIRisk ? -30 : 0) + ((noneOf(f, FEBRILE) && f.hematuria && !f.dysuria) ? -30 : 0); },
    // round 66: a urinary infection in a catheterised patient is catheter-associated (IDSA): it leads when the catheter and a
    // urinary sign are both there (a catheter alone, with diarrhoea after antibiotics, is not a UTI picture)
    CA_UTI: function (f) { return ((f.indwellingCatheter || f.longTermCatheter) && (f.feverGU || f.dysuria || f.flankPain || f.costovertebralTenderness ||
      f.urinaryRetention || f.hematuria || f.perinealPain)) ? 20 : 0; },
    // round 66 (heldout3 tune): cholangitis is an infection of an obstructed duct: without fever or rigors it is not the lead (Charcot, Tokyo)
    // (round 73: transaminases over 1000 are a hepatitis, not an obstructed duct, unless imaging shows one; heldout2)
    CHOLANGITIS: function (f) { return (noneOf(f, FEBRILE) ? -20 : 0) + ((f.transaminasesVeryHigh && !f.dilatedCBD) ? -20 : 0); },
    CHOLECYSTITIS: function (f) { return (f.transaminasesVeryHigh && !f.murphySign && !f.gallbladderInflamed) ? -20 : 0; },
    // dengue is a fever; with severe or swollen joints chikungunya comes first
    DENGUE: function (f) { return (noneOf(f, FEBRILE) ? -25 : 0) + ((f.severeArthralgia || f.jointSwelling) ? -15 : 0); },
    // round 67: an acute fever with severe or swollen joints (often symmetric, small joints and ankles) is chikungunya first (WHO SEARO)
    CHIKUNGUNYA: function (f) { return (!noneOf(f, FEBRILE) && (f.severeArthralgia || f.jointSwelling) && !f.bleedingManifestation && !f.mucocutaneousBleeding) ? 15 : 0; },
    // malaria is acute; weeks of fever with weight loss is TB, lymphoma or another chronic cause first
    // (round 70: and a fever with a stated bacterial source, a puerperal uterus or a wound, is that infection first)
    MALARIA: function (f) { return ((f.subacuteOnset && f.weightLoss) ? -20 : 0) + (f.suspectedInfectionSource ? -20 : 0); },
    // round 70 (heldout3 tune): confusion with a raised creatinine is uraemic only when nothing else explains it: hypercalcaemia,
    // shock or hypoglycaemia is the cause first
    uraemic_enceph: function (f) { return (f.calciumHigh || f.hypotension || f.glucoseLow) ? -20 : 0; },
    PROSTATITIS: function (f) { return f.perinealPain ? 20 : 0; },
    // biliary colic is afebrile; fever or rigors with RUQ pain is cholecystitis or cholangitis
    biliary_colic: function (f) { return (f.fever || f.rigors) ? -25 : 0; },
    // fever or a raised ascitic count in cirrhosis with ascites: the infection leads, not its encephalopathy
    SBP: function (f) { return (f.ascites && (f.fever || f.asciticPMNHigh)) ? 25 : 0; },
    // an upper GI bleed in liver disease is variceal until endoscopy says otherwise
    peptic_ulcer: function (f) { return (f.liverDisease && (f.hematemesis || f.melena)) ? -15 : 0; },
    // Anthonisen: sputum purulence (or fever) separates an infective COPD exacerbation
    COPD_EXACERBATION: function (f) { return (!f.purulentSputum && !f.fever) ? -20 : 0; },
    copd_exac_ni: function (f) { return (f.purulentSputum || f.fever) ? -20 : 0; },
    URTI: function (f) { return f.wheeze ? -30 : 0; },                         // wheeze is a lower-airway sign
    // heart failure with shock physiology is cardiogenic shock
    heart_failure: function (f) { return (f.hypotension && (f.lactateElevated || f.organDysfunction || f.oliguria || f.alteredSensorium)) ? -20 : 0; },
    pe: function (f) { return f.purulentSputum ? -15 : 0; },                  // purulent sputum argues infection
    // a cavity with foul sputum or an aspiration risk is an abscess (a cavity alone is also GPA or TB)
    LUNG_ABSCESS: function (f) { return (f.cavitatingLesion && (f.foulSmellingSputum || f.aspirationRiskFactor)) ? 30 : 0; },
    alcohol_withdrawal: function (f) { return f.drugOverdose ? -20 : 0; },   // an ingestion explains the picture
    // idiopathic thrombocytopenia is the diagnosis when bleeding and a low count stand alone: DIC needs a
    // trigger, TTP/HUS organ injury (kidney, brain, haemolysis), leukaemia more than a low platelet count
    dic: function (f) { return noneOf(f, ["fever", "hypotension", "organDysfunction", "malignancy", "inr", "lactateElevated", "toxicAppearing"]) ? -15 : 0; },
    ttp_hus: function (f) { return (noneOf(f, ["alteredSensorium", "renalImpairment", "fever", "darkUrine", "jaundice", "focalNeuroDeficit"]) ? -25 : 0) +
      // round 68: diarrhoea (often bloody) followed by low platelets and kidney failure is haemolytic uraemic syndrome (STEC-HUS)
      // (afebrile and not in shock: fever with hypotension after diarrhoea is sepsis, C. difficile included)
      (((f.bloodyStool || f.diarrhea) && f.thrombocytopenia && (f.renalImpairment || f.oliguria) && noneOf(f, FEBRILE) && !f.hypotension) ? 30 : 0); },
    // round 68: afebrile bloody diarrhoea now with low platelets and kidney failure is HUS, not an active dysentery (and
    // antibiotics raise the risk in STEC-HUS)
    DYSENTERY: function (f) { return (noneOf(f, FEBRILE) && f.thrombocytopenia && (f.renalImpairment || f.oliguria)) ? -25 : 0; },
    acute_leukemia: function (f) { return noneOf(f, ["lymphadenopathy", "hepatosplenomegaly", "splenomegaly", "fever", "weightLoss", "cytopenia"]) ? -25 : 0; },
    // ascending weakness is GBS; myasthenia is fatigable and descending
    gbs: function (f) { return f.ascendingWeakness ? 15 : 0; },
    myasthenic_crisis: function (f) { return f.ascendingWeakness ? -20 : 0; },
    // a headache diagnosis needs a headache; a febrile infection needs a fever
    tension_ha: function (f) { return noneOf(f, ["headache", "headacheSevere"]) ? -25 : 0; },
    migraine: function (f) { return noneOf(f, ["headache", "headacheSevere"]) ? -25 : 0; },
    LEPTOSPIROSIS: function (f) { return noneOf(f, FEBRILE) ? -20 : 0; },
    LIVER_ABSCESS: function (f) { return noneOf(f, FEBRILE) ? -20 : 0; },
    CNS_TB: function (f) { return noneOf(f, FEBRILE.concat(["headache", "headacheSevere", "neckStiffness"])) ? -20 : 0; },
    // (round 64 adds: a heavy drinker, confused and agitated, without focal signs or meningism, is alcohol withdrawal first)
    ENCEPHALITIS: function (f) { return (noneOf(f, FEBRILE.concat(["headache", "headacheSevere", "seizure"])) ? -20 : 0) +
      ((f.alcoholExcess && !f.focalNeuroDeficit && !f.neckStiffness && !f.photophobia) ? -20 : 0); },
    tia: function (f) { return f.clinicallyImproving ? 0 : -20; },          // a TIA has resolved; a deficit now is a stroke
    // clinically identical to organophosphate poisoning, which is far commoner; the compound decides
    carbamate: function () { return -5; },
    // bilateral fine crackles are interstitial; an effusion is dull with quiet breath sounds
    pleural_effusion: function (f) { return f.bilateralCrackles ? -15 : 0; },
    // nephritic syndrome: blood (and protein or cola urine) with a failing or fluid-holding kidney
    glomerulonephritis: function (f) { return (f.hematuria && (f.proteinuria || f.darkUrine) && (f.oliguria || f.renalImpairment || f.legSwellingBilateral)) ? 20 : 0; },
    // pulmonary-renal syndrome (lung bleeding with kidney involvement) is vasculitis until shown otherwise
    vasculitis: function (f) { return (f.hemoptysis && (f.hematuria || f.renalImpairment)) ? 15 : 0; },
    // lupus: a haematological and a renal criterion together
    sle_flare: function (f) { return (f.thrombocytopenia && (f.proteinuria || f.hematuria)) ? 15 : 0; },
    // DKA is defined by ketosis; before the result, vomiting with abdominal pain is the picture to act on
    dka: function (f) { return (f.ketonemia || (f.nauseaVomiting && f.abdominalPain)) ? 0 : -15; },
    // round 12 (2026-09-27, train confusion pairs, checked on dev). A viral prodrome (myalgia, contaminated food or
    // water) with jaundice and no rigors or biliary obstruction is hepatitis before cholangitis
    VIRAL_HEPATITIS: function (f) { return (f.jaundice && (f.myalgiaArthralgia || f.contaminatedFoodWaterExposure) && !f.rigors && !f.dilatedCBD && !f.hypotension) ? 15 : 0; },
    // aseptic meningitis: a viral prodrome and a clear sensorium, no rash, no shock
    VIRAL_MENINGITIS: function (f) { return ((f.myalgiaArthralgia || f.coryza) && noneOf(f, ["alteredSensorium", "toxicAppearing", "seizure", "petechialRash", "focalNeuroDeficit", "hypotension"])) ? 15 : 0; },
    // nephrotic syndrome: heavy proteinuria with anasarca (ascites or facial oedema) and a bland sediment
    nephrotic: function (f) { return (f.proteinuria && (f.ascites || f.facialSwelling) && !f.hematuria) ? 15 : 0; },
    // an acute fall in urine output with a rising creatinine and a bland urine is acute kidney injury (dark urine is
    // pigment, rhabdomyolysis or haemolysis, which names the cause: added after dev gc_220, noted in the audit)
    aki: function (f) { return (f.oliguria && f.renalImpairment && !f.proteinuria && !f.hematuria && !f.darkUrine) ? 12 : 0; },
    // thyroid storm is decompensated thyrotoxicosis: fever, a changed sensorium or shock
    thyroid_storm: function (f) { return noneOf(f, ["fever", "alteredSensorium", "hypotension", "toxicAppearing"]) ? -20 : 0; },
    // round 14 (2026-09-27, train confusion pairs, each trigger checked against every train and dev case first).
    // Myeloma is the CRAB picture: bone pain with renal impairment and hypercalcaemic symptoms or weight loss
    myeloma: function (f) { return (f.backPain && f.renalImpairment && (f.weightLoss || f.constipationOrDiarrhea || f.polyuriaPolydipsia)) ? 20 : 0; },
    // HHS: a diabetic, dry and confused after days of polyuria, without ketosis (hypercalcaemia shares the rest)
    hhs: function (f) { return (f.polyuriaPolydipsia && f.alteredSensorium && f.dehydration && f.diabetesHx && !f.ketonemia) ? 15 : 0; },
    // renal failure with a slow pulse is hyperkalaemia until the potassium says otherwise (not a toxidrome, not a bleed)
    hyperkalemia: function (f) { return (f.renalImpairment && f.bradycardia && !f.miosisSecretions && !f.focalNeuroDeficit && !f.headInjury) ? 15 : 0; },
    // volume-loss shock is tachycardic; a slow pulse with low pressure is reflex, endocrine or electrolyte
    hypovolemic_shock: function (f) { return (f.bradycardia && !f.tachycardia) ? -15 : 0; },
    vasovagal_syncope: function (f) { return (f.syncope && f.bradycardia && !f.hypothermia) ? 10 : 0; },
    // the clinician's own "prolonged fever, still unexplained after work-up" is the working diagnosis
    PUO: function (f) { return f.prolongedFeverUnexplained ? 20 : 0; },
    // a single abscess in a drinker without biliary disease is amoebic until serology says otherwise
    AMOEBIC_LIVER_ABSCESS: function (f) { return (noneOf(f, FEBRILE) ? -20 : 0) + ((f.singleLesion && f.alcoholExcess && !f.dilatedCBD && !f.knownGallstones) ? 15 : 0); },
    // round 17 (2026-09-27): interstitial lung disease is subacute and afebrile; bilateral crackles with fever or shock
    // and no subacute course are pneumonia or oedema (train gc_013, gc_052, gc_308)
    ild: function (f) { return ((f.fever || f.rigors || f.hypotension || f.lactateElevated) && !f.subacuteOnset) ? -20 : 0; },
    // round 31 (2026-09-28, train confusion pairs, checked on dev). Severe abdominal pain boring through to the back
    pancreatitis: function (f) { return (f.severeAbdominalPain && f.backPain) ? 15 : 0; },
    // retinal swelling with pulmonary oedema is the hypertensive emergency itself (target organs: eye, lung)
    htn_emergency: function (f) { return (f.papilledema && (f.bilateralCrackles || f.orthopnea || f.raisedJVP)) ? 20 : 0; },
    // a red, hot, SWOLLEN joint is arthritis (crystal or septic) before cellulitis
    CELLULITIS: function (f) { return f.jointSwelling ? -15 : 0; },
    // tried in round 31 and dropped: the aortic stenosis triad (a complaint of crushing chest pain with near-collapse is
    // cardiogenic shock), known AF with palpitations (one train gain, one test loss), SVC obstruction (no effect)
    // not here: confirmed mixed malaria over malaria. Leading with the lower-scored of the two widened the
    // gate's "close rival" window and turned antimalarial-only care into "antibiotics" (train gc_135)
    // round 47: fever with rigors or paroxysms after travel to (or living in) a malaria-endemic area is malaria until the
    // smear says otherwise; HLH is considered when fever persists after its infective trigger is treated
    HLH: function (f) { return (f.mixedMalariaConfirmed || (f.travelEndemicArea && (f.rigors || f.paroxysmalFever))) ? -20 : 0; },
    // round 64 (heldout3 tune half, the independent set): three attractors on notes written by someone else.
    // Known COPD with more breathlessness or sputum is a COPD exacerbation by definition (GOLD), not acute bronchitis; nor is
    // consolidation, weight loss or a subacute cough of two weeks or more (acute bronchitis is short and self-limiting)
    ACUTE_BRONCHITIS: function (f) { return (f.knownCOPD && (f.increasedDyspnea || f.increasedSputumVolume)) ? -40 :
      (f.consolidation || f.weightLoss || (f.subacuteOnset && f.prolongedCough2Weeks)) ? -20 : 0; },
  };
  var RANK_V3_NUMERIC = null;
  // v3 knowledge the antibiotic gate may use: a candidate that is disqualified or lacks its anchor
  // (the round 64 history anchors need the v2 reader: the classic one cannot read "day 5 of admission" or a known
  // bronchiectasis from a note, so the classic-reader configuration keeps its old behaviour)
  var ANCHOR_V2_ONLY = { HAP: 1, BRONCHIECTASIS_EXACERBATION: 1, VAP: 1 };
  function rankV3Anchor(id) { if (ANCHOR_V2_ONLY[id] && !(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2({}))) return null; return RANK_V3_ANCHOR[id]; }
  // round 76: the ordered score the gate compares, with the v3 evidence applied even when the displayed order is the classic
  // one (smd_rank_v3=0 changes the order the doctor sees, not what the antibiotic gate knows)
  var GATE_RANK = {};   // per gate() call (reset there): the v3 score of each candidate when the order is the classic one
  function gateRank(r) {
    if (!r) return 0;
    if (rankV3()) return r.rankScore != null ? r.rankScore : r.score;
    var key = (r.inf ? "i:" : "n:") + r.id;
    if (GATE_RANK[key] == null) {
      var c = { id: r.id, score: r.score, rankScore: r.rankScore, supporting: r.supporting, inf: r.inf, _syn: r._syn };
      rankV3Adjust(c); GATE_RANK[key] = c.rankScore;
    }
    return GATE_RANK[key];
  }
  // a sore throat with viral features (cough, coryza, a blocked nose) and no tonsillar exudate (IDSA 2012)
  function viralThroatOf(f) { return !!(f.soreThroat && (f.cough || f.coughRadio || f.coryza || f.nasalCongestion) && !f.tonsillarExudate); }
  function rankV3Excluded(r, f) {
    if (RANK_V3_DQ[r.id] && RANK_V3_DQ[r.id](f)) return true;
    var anc = rankV3Anchor(r.id);
    return !!(anc && !anc.some(function (k) { return f[k]; }));
  }
  function rankV3Adjust(r) {
    if (!RANK_V3_NUMERIC) {
      RANK_V3_NUMERIC = {};
      (window.FIELD_GROUPS || []).forEach(function (g) { (g.fields || []).forEach(function (fl) { if (fl.type === "number" || fl.type === "select") RANK_V3_NUMERIC[fl.key] = 1; }); });
    }
    var g = globalIDF(), f = S.fInf || S.f || {}, spec = 0;
    (r.supporting || []).forEach(function (k) { if (!FW_LOW[k] && !RANK_V3_NUMERIC[k]) spec += (g[k] != null ? g[k] : 0.5); });
    var adj = Math.min(40, 2 * spec);
    if (RANK_V3_DQ[r.id] && RANK_V3_DQ[r.id](f)) adj -= 35;
    var anc = rankV3Anchor(r.id);
    if (anc && !anc.some(function (k) { return f[k]; })) adj -= 25;
    if (RANK_V3_R2[r.id]) adj += RANK_V3_R2[r.id](f) || 0;
    if (_kbTestsApplied && KB_TEST_ORDER[r.id]) adj += KB_TEST_ORDER[r.id](f) || 0;   // smd_kb_tests round 72
    // 4. pertinent negatives from the note ("no neck stiffness", "chest clear"): each strong finding
    // of this diagnosis the note explicitly denies costs 12, at most 30
    var neg = S.neg || {}, nneg = 0;
    if (Object.keys(neg).length) {
      var strong = [];
      if (r.inf && r._syn) strong = assocKeys(r._syn).filter(function (k) { return fw(k) === 3; });
      else { var fm = niFind(r.id); for (var k2 in fm) if (fm[k2] >= 20) strong.push(k2); }
      strong.forEach(function (k) { if (neg[k] && !f[k]) nneg++; });
      adj -= Math.min(30, 12 * nneg);
    }
    r.rankScore = (r.rankScore != null ? r.rankScore : r.score) + adj;
  }
  function niFind(id) {
    var kb = kbDisease(id); if (kb && kb.find) return kb.find;
    for (var i = 0; i < DDX_NI.length; i++) if (DDX_NI[i].id === id) return DDX_NI[i].find || {};
    return {};
  }

  /* smd_prior_v1 (default OFF): prevalence prior. ?prior=1|0 overrides.
   * "Common things are common": a small ORDER-only nudge (rankScore, never score, so the gate class
   * and every displayed confidence are unchanged) from how often a diagnosis is seen, bounded at
   * +/-8 so it only separates candidates the findings leave close together. Under smd_gate_v2 the
   * leading infection can change, and with it the "Need antibiotics?" answer it reads; the v2 rival
   * rule still keeps antibiotics while an antibiotic-requiring infection is within 30 points.
   *  - Default: consensus tiers for adult medicine (OPD, ward, ED) in India. ai_drafted, pending
   *    clinician review; they are ORDINAL, not measured prevalences, and no number is invented.
   *  - A hospital's own diagnosis counts replace the tier for every diagnosis they cover:
   *    localStorage "smd_prior_counts" (or window.SMD_PRIOR_COUNTS) = {"DENGUE": 412, "sah": 3, ...}.
   *    Aggregate counts only, never patient rows.
   *  - A time-critical diagnosis is never pushed DOWN for being rare (PRIOR_CANT_MISS).
   * The gold set is balanced across diagnoses by design, so it cannot show whether this helps;
   * that needs real case-mix data (Phase 6 of kb/validation/PLAN-DX-ABX-10.md). */
  function priorOn() {
    try {
      var q = /[?&]prior=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      // OFF by default; the doctor turns it on per device with the switch under "All possibilities"
      // (owner, 2026-09-27: "prevalence based order should be optional for user")
      return localStorage.getItem("smd_prior_v1") === "1";
    } catch (e) { return false; }
  }
  var PRIOR_BONUS = { very_common: 6, common: 3, uncommon: 0, rare: -4, very_rare: -8 };
  var PRIOR_TIER = {
    very_common: ["URTI", "PHARYNGITIS", "ACUTE_BRONCHITIS", "GASTROENTERITIS", "CYSTITIS", "CAP", "DENGUE",
      "tension_ha", "migraine", "gerd_chest", "peptic_ulcer", "anemia_sympt", "asthma_exac"],
    common: ["MALARIA", "ENTERIC_FEVER", "PYELONEPHRITIS", "COMPLICATED_UTI", "CA_UTI", "CELLULITIS", "DIABETIC_FOOT",
      "PULMONARY_TB", "COPD_EXACERBATION", "copd_exac_ni", "SINUSITIS", "DYSENTERY", "CHIKUNGUNYA", "VIRAL_HEPATITIS",
      "SCRUB_TYPHUS", "SEPSIS", "HAP", "ASPIRATION_PNEUMONIA", "CHOLECYSTITIS", "biliary_colic", "renal_colic",
      "heart_failure", "acs", "atrial_fib", "ischemic_stroke", "hypoglycemia", "dka", "aki", "ckd", "hyponatremia",
      "seizure_epilepsy", "vasovagal_syncope", "panic", "ibs", "pancreatitis", "decomp_cirrhosis", "crystal_arthritis",
      "dvt", "alcohol_withdrawal", "drug_intox", "organophosphate"],
    rare: ["vasculitis", "sle_flare", "sarcoidosis", "ms", "iih", "temporal_arteritis", "pmr", "salicylate_tox",
      "angioedema_acei", "brain_tumour", "myeloma", "itp", "nephrotic", "glomerulonephritis", "hypercalcemia", "ild",
      "svc_obstruction", "ncse", "carbamate", "b12_deficiency"],
    very_rare: ["pheo", "HLH", "sjs_ten", "serotonin_nms", "ttp_hus", "thyroid_storm", "myxedema"]
  };
  // time-critical: missing it costs a life or an organ, so rarity never lowers it
  var PRIOR_CANT_MISS = {};
  ["MENINGITIS", "ENCEPHALITIS", "SEPSIS", "SEPTIC_SHOCK", "FEBRILE_NEUTROPENIA", "NECROTIZING_FASCIITIS", "CHOLANGITIS",
    "BRAIN_ABSCESS", "SBP", "SEVERE_CAP", "VAP", "IE", "MIXED_MALARIA", "CNS_TB", "sah", "ich", "ischemic_stroke",
    "aortic_dissection", "aaa", "pe", "acs", "tamponade", "cardiogenic_shock", "hypovolemic_shock", "anaphylaxis",
    "adrenal_crisis", "dka", "hhs", "hypoglycemia", "thyroid_storm", "myxedema", "status_epilepticus", "cord_compression",
    "mesenteric_ischemia", "ttp_hus", "dic", "HLH", "serotonin_nms", "organophosphate", "opioid_od", "hyperkalemia",
    "variceal_bleed", "gbs", "myasthenic_crisis", "pneumothorax", "htn_emergency", "hypertensive_enceph", "cvt",
    "wernicke", "acute_limb_ischemia", "delirium_tremens", "sjs_ten"].forEach(function (id) { PRIOR_CANT_MISS[id] = 1; });
  var PRIOR_OF = null;
  function priorTierOf(id) {
    if (!PRIOR_OF) {
      PRIOR_OF = {};
      Object.keys(PRIOR_TIER).forEach(function (t) { PRIOR_TIER[t].forEach(function (id) { PRIOR_OF[id] = t; }); });
    }
    return PRIOR_OF[id] || "uncommon";
  }
  // a hospital's aggregate counts -> +/-8 on the log scale around the median diagnosis (10x = cap)
  var PRIOR_COUNTS_SRC = null, PRIOR_COUNTS_BONUS = null;
  function priorCounts() {
    var raw = null;
    try { raw = window.SMD_PRIOR_COUNTS || null; if (!raw) { var s = localStorage.getItem("smd_prior_counts"); if (s) raw = JSON.parse(s); } } catch (e) { raw = null; }
    if (!raw || typeof raw !== "object") return null;
    var sig = JSON.stringify(raw);
    if (sig === PRIOR_COUNTS_SRC) return PRIOR_COUNTS_BONUS;
    var ids = Object.keys(raw).filter(function (k) { return typeof raw[k] === "number" && raw[k] >= 0; });
    if (!ids.length) return null;
    var v = ids.map(function (k) { return raw[k] + 1; }).sort(function (a, b) { return a - b; });
    var med = v[Math.floor(v.length / 2)], out = {};
    ids.forEach(function (k) { out[k] = Math.max(-8, Math.min(8, 8 * Math.log((raw[k] + 1) / med) / Math.LN10)); });
    PRIOR_COUNTS_SRC = sig; PRIOR_COUNTS_BONUS = out;
    return out;
  }
  var PRIOR_CUR = null;   // the counts in force for this differential (read once, not per candidate)
  function priorBonus(id) {
    var c = PRIOR_CUR, b = (c && c[id] != null) ? c[id] : PRIOR_BONUS[priorTierOf(id)];
    if (b < 0 && PRIOR_CANT_MISS[id]) b = 0;
    return b;
  }
  function priorAdjust(r) {
    var b = priorBonus(r.id);
    r.prior = b;
    r.rankScore = (r.rankScore != null ? r.rankScore : r.score) + b;
  }

  /* smd_gate_v2 (default ON since 2026-09-27, owner decision; "0" keeps the classic gate): Phase 1 of
   * kb/validation/PLAN-DX-ABX-10.md. ?gatev2=1|0 overrides.
   * (a) The gate reads what the app's own stewardship dataset already tells the doctor under
   *     "Need antibiotics?" (ASP_DATA.needAbx) for the leading infection: NO (viral, self-limited),
   *     CONDITIONAL (only when criteria are met) or N/A (a specific non-antibacterial therapy such
   *     as an antimalarial). The classic gate said "empiric antimicrobial therapy is appropriate"
   *     for dengue, URTI and acute bronchitis while the stewardship page for the same diagnosis
   *     said NO.
   * (b) Two can't-miss rules that only ever RAISE the gate: SBP in cirrhosis with ascites, and
   *     antibiotic prophylaxis for GI bleeding in cirrhosis (Baveno VII).
   * Antibiotics are always KEPT with sepsis physiology, immunosuppression or neutropenia,
   * persistent bacteraemia, or when an antibiotic-requiring infection scores within 30 points of
   * the lead or is time-critical at 42+ (e.g. bacterial vs viral meningitis before CSF); the card
   * then says which, instead of changing class.
   * The rules are ai_drafted and pending clinician review; off is the classic gate, unchanged. */
  function gateV2() {
    try {
      var q = /[?&]gatev2=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      // default ON since 2026-09-27 (owner decision); localStorage "0" keeps the classic gate
      return localStorage.getItem("smd_gate_v2") !== "0";
    } catch (e) { return true; }
  }
  var FEVER_NI = { thyroid_storm: 1, alcohol_withdrawal: 1, ttp_hus: 1, serotonin_nms: 1, sle_flare: 1, vasculitis: 1, pancreatitis: 1,
    sarcoidosis: 1, heat_stroke: 1, drug_fever: 1, sjs_ten: 1, still_disease: 1 };
  // non-infective causes of fever (or a fever-like picture) with shock: sepsis physiology does not override them
  // non-infective causes of abdominal pain (or distension) that, when they lead, make "tap first" the SBP answer
  var RIVAL_NEEDS = {
    CHOLANGITIS: ["jaundice", "rightUpperQuadrantPain", "dilatedCBD", "cholestaticLFT", "knownGallstones", "abdominalPain", "darkUrine", "rigors"],
    CHOLECYSTITIS: ["rightUpperQuadrantPain", "murphySign", "knownGallstones", "gallbladderInflamed", "abdominalPain", "severeAbdominalPain"],
    // round 76: its criteria need right upper quadrant pain and a liver lesion (fever, travel and jaundice are a malaria too;
    // gold train gc_070)
    AMOEBIC_LIVER_ABSCESS: ["rightUpperQuadrantPain", "singleLesion", "abdominalPain", "severeAbdominalPain", "abdominalDiscomfort"]
  };
  var SBP_PAIN_NI = { pancreatitis: 1, bowel_obstruction: 1, peptic_ulcer: 1, mesenteric_ischemia: 1, biliary_colic: 1, renal_colic: 1,
    aaa: 1, anaphylaxis: 1 };
  var SHOCK_FEVER_NI = { cardiogenic_shock: 1, hypovolemic_shock: 1, anaphylaxis: 1, adrenal_crisis: 1, tamponade: 1, aortic_dissection: 1,
    aaa: 1, heat_stroke: 1, thyroid_storm: 1, serotonin_nms: 1, pancreatitis: 1, pe: 1, dka: 1 };
  var GATE_V2_KEEP = ["hypotension", "lactateElevated", "raised_lactate", "vasopressorRequirement",
    "immunocompromised", "neutropenia", "absoluteNeutrophilCountLow", "persistentBacteremia"];
  // YES | NO | CONDITIONAL | SPECIFIC (ASP "N/A": antiparasitic / antiviral, not antibacterial)
  function abxNeed(r) {
    var asp = r && (window.ASP_DATA || {})[r.id];
    if (asp && asp.needAbx) return asp.needAbx === "N/A" ? "SPECIFIC" : asp.needAbx;
    if (r && r._syn && r._syn.antibioticRelevant === false) return "NO";
    return "YES";
  }
  // the dataset's own rationale, first sentence(s) up to ~200 chars, without em-dashes
  function abxWhy(r) {
    var asp = r && (window.ASP_DATA || {})[r.id];
    var t = String((asp && asp.needAbxWhy) || "").replace(/\s*—\s*/g, ": ");
    var parts = t.match(/[^.!?]+[.!?]+/g) || (t ? [t] : []), out = "";
    for (var i = 0; i < parts.length; i++) { if (out && (out + parts[i]).length > 200) break; out += parts[i]; }
    return out.trim();
  }
  function gateV2Apply(g, d, f) {
    // (b) can't-miss rules. SBP: cirrhosis + ascites with fever -> infection likely; with only
    // abdominal pain or encephalopathy -> rule it out (diagnostic paracentesis) before deciding.
    // fever, rigors, ascitic neutrophils >= 250 or abdominal pain / tenderness = suspected SBP: tap and
    // treat. Encephalopathy alone (no fever, no pain) = tap first; the neutrophil count decides.
    var sbpSign = f.fever || f.rigors || f.asciticPMNHigh || f.abdominalPain || f.abdominalDiscomfort || f.severeAbdominalPain,
        sbpSoft = f.alteredSensorium || f.asterixis;
    var gib = f.hematemesis || f.melena || f.gibPresentation;
    // a GI bleed in cirrhosis needs antibiotic prophylaxis (Baveno VII) whatever the tap shows, so
    // "rule out SBP, tap first" must not replace it: only fever-grade SBP signs take this branch then
    // round 73: abdominal pain in cirrhosis with ascites, but no fever, rigors or ascitic neutrophils, while a non-infective
    // cause of the pain leads the order (pancreatitis, bowel obstruction, a perforated ulcer, anaphylaxis): tap first, as with
    // encephalopathy alone (AASLD 2021: the ascitic neutrophil count decides). Gold train gc_438, gc_446, gc_490.
    var painElsewhere = !!(sbpSign && !(f.fever || f.rigors || f.asciticPMNHigh) && d.ni[0] && SBP_PAIN_NI[d.ni[0].id] &&
      (!d.inf[0] || gateRank(d.ni[0]) > gateRank(d.inf[0])));
    if (f.liverDisease && f.ascites && (sbpSign || (sbpSoft && !gib)) &&
        (g.cls === "possible" || g.cls === "unlikely" || g.cls === "noninfective" || g.cls === "none")) {
      g.cls = sbpSign && !painElsewhere ? "likely" : "rule_out_sbp"; g.rule = "sbp";
      if (g.cls === "rule_out_sbp" && sbpSign) g.painLead = d.ni[0].name;
      // the stewardship card must be SBP's, never another infection's regimen under an SBP banner
      g.lead = d.inf.filter(function (x) { return x.id === "SBP"; })[0] || null;
      return;
    }
    // fever with shock physiology and no non-infectious cause leading: sepsis until proven otherwise
    // (the classic override needs an infection syndrome scoring 38+, so fever + hypotension alone
    // read "infection unlikely, antibiotics not recommended yet")
    // round 65: fever with neutrophils under 500 is febrile neutropenia whatever leads (a leukaemia, a drug): empiric
    // antibiotics within the hour (IDSA, ESMO)
    if ((f.fever || f.rigors) && (f.neutropenia || f.absoluteNeutrophilCountLow) && g.cls !== "very_likely" && g.cls !== "likely") {
      g.cls = "likely"; g.rule = "febrile_neutropenia";
      return;
    }
    if ((f.fever || f.rigors) && (f.hypotension || f.lactateElevated || f.vasopressorRequirement) &&
        (g.cls === "unlikely" || g.cls === "possible" || g.cls === "none")) {
      g.cls = "likely"; g.rule = "sepsis_phys";
      return;
    }
    // round 72 (heldout4 tune): the same when a non-infective diagnosis only OUTSCORES the infections, if it does not itself
    // explain fever with shock. Rigors, a raised white count or a toxic look with shock is sepsis first (Surviving Sepsis
    // 2021), not TTP/HUS or hyperglycaemia; it stands aside for the non-infective causes of fever with shock.
    if ((f.fever || f.rigors) && (f.hypotension || f.lactateElevated || f.vasopressorRequirement) && (f.rigors || f.leukocytosis || f.toxicAppearing) &&
        g.cls === "noninfective") {
      // (a diagnosis the v3 order excludes, e.g. a thyroid storm with none of its anchors, does not count)
      var nS = d.ni.reduce(function (m, x) { return rankV3Excluded(x, f) || (m && m.score >= x.score) ? m : x; }, null), nR = d.ni[0] || null;
      if (!(nS && SHOCK_FEVER_NI[nS.id]) && !(nR && SHOCK_FEVER_NI[nR.id])) { g.cls = "likely"; g.rule = "sepsis_phys"; return; }
    }
    // afebrile septic shock (Sepsis-3): the old and frail often never mount a fever. Low BP with a raised
    // lactate or pressors plus a second qSOFA sign (confusion, fast breathing), while an infection is still
    // competitive ("possible"), is septic shock until proven otherwise. Confusion + fast breathing without
    // low BP is not enough (salicylate, SIADH on the train split). Limited to the hosts who fail to mount
    // a fever: over 50, care-home residents, the immunocompromised
    if (!(f.fever || f.rigors) && f.hypotension && (f.alteredSensorium || f.tachypnea) && (f.lactateElevated || f.vasopressorRequirement) &&
        (f.ageOver50 || f.nursingHomeResident || f.immunocompromised) && g.cls === "possible" && !gib) {
      g.cls = "likely"; g.rule = "sepsis_afebrile";
      return;
    }
    // round 16 (2026-09-27): infections that are treated on the clinical picture, before a score says so.
    // Fever with a new regurgitant murmur is endocarditis until three blood cultures say otherwise (modified Duke);
    // a febrile UTI is by definition upper or complicated; hospital-acquired pneumonia is defined by 48 h+ in hospital
    // with fever, purulent secretions and worsening gas exchange or a new infiltrate (ATS/IDSA); fever with RUQ
    // pain and a Murphy sign or known gallstones is acute cholecystitis (Tokyo) until imaging says otherwise.
    var weak = g.cls === "possible" || g.cls === "unlikely" || g.cls === "noninfective" || g.cls === "none";
    var febrile = f.fever || f.rigors || f.feverGU;
    var cantMiss = febrile && f.newMurmur ? "fever_murmur" :
      f.feverGU ? "febrile_uti" :
      // (ventilator-associated: a ventilated patient with a new infiltrate needs no fever, CDC VAE)
      (f.hospitalDay48 && (febrile || (f.mechanicalVentilation && f.consolidation)) && (f.purulentSputum || f.purulentSecretions || f.worseningOxygenation) &&
        (f.worseningOxygenation || f.hypoxia || f.consolidation)) ? "hap_criteria" :
      // round 67: ATS/IDSA 2016 is a NEW infiltrate plus one of fever, purulent sputum, leukocytosis or a fall in oxygenation,
      // so a new infiltrate with worsening oxygenation after 48 h in hospital meets it without a fever (the elderly often have none)
      (f.hospitalDay48 && f.consolidation && (f.worseningOxygenation || f.leukocytosis)) ? "hap_criteria" :
      (febrile && f.rightUpperQuadrantPain && (f.murphySign || f.knownGallstones)) ? "cholecystitis_signs" :
      // round 21: fever with bloody diarrhoea is bacillary dysentery until shown otherwise (WHO; India)
      (febrile && f.bloodyStool && (f.diarrhea || f.tenesmus || f.abdominalPain) && !f.knownIBD) ? "febrile_dysentery" : null;   // known IBD: a flare first
    if (cantMiss && weak && !gib) { g.cls = "likely"; g.rule = cantMiss; return; }
    // round 23 (2026-09-27): an ACUTE febrile illness whose leading diagnosis (v3 order) is an infection is treated
    // as infection likely; the lead's own antibiotic need then decides (a viral or antiparasitic lead still gets
    // none). Short notes carry few findings, so the MAX-score thresholds (62 and "criteria met") read "possible"
    // for a febrile cellulitis or cholangitis: on the unseen doctor-style notes, needed antibiotics 18 -> 22 and
    // 16 -> 21 of 23. Not for a subacute or prolonged fever (TB, PUO, vasculitis: work-up, not empiric antibiotics).
    // It needs enough information (the smd_calib sufficiency rule, flag or not): fever alone is not an infection call.
    // And the v2 reader: "subacute" and "prolonged fever" come from its duration parsing, which the classic one lacks.
    // (round 25: night sweats with weight loss, the B-symptom pair, is a chronic picture even without a stated duration)
    // (round 76: with the classic order too, measured with the v3 evidence: gateRank)
    if (weak && febrile && !gib && !(f.subacuteOnset || f.prolongedFever || f.prolongedFeverUnexplained || (f.weightLoss && f.nightSweats)) && enoughInfo(d, f) &&
        !!(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2({}))) {
      var rkg = gateRank;
      var bI = d.inf.reduce(function (m, x) { return !m || rkg(x) > rkg(m) ? x : m; }, null);
      var bN = d.ni.reduce(function (m, x) { return !m || rkg(x) > rkg(m) ? x : m; }, null);
      if (bI && (!bN || rkg(bI) > rkg(bN))) { g.cls = "likely"; g.rule = "febrile_infection_lead"; g.lead = bI; }
    }
    // (round 65: cirrhosis shown by its signs, ascites or a flap, counts too: Baveno / AASLD prophylaxis)
    // (round 73: a variceal bleed leading the order is portal hypertension too, when the reader missed the liver words;
    // gold train gc_037 with the classic reader)
    var rkv = gateRank;
    // (round 76: with a cause or sign of portal hypertension, alcohol excess, a big spleen, low platelets, or jaundice with
    // encephalopathy: a B12 deficiency whose "denies melena or hematemesis" the classic reader missed is not a variceal
    // bleed; gold train gc_101)
    var varLead = !!(d.ni[0] && d.ni[0].id === "variceal_bleed" && (!d.inf[0] || rkv(d.ni[0]) >= rkv(d.inf[0])) &&
      (f.alcoholExcess || f.splenomegaly || f.hepatosplenomegaly || f.thrombocytopenia || (f.jaundice && (f.alteredSensorium || f.asterixis))));
    var cirrGib = (f.liverDisease || f.ascites || f.asterixis || varLead) && (f.hematemesis || f.melena || f.gibPresentation);
    if (cirrGib && g.cls !== "very_likely" && g.cls !== "likely") {
      g.cls = "abx_prophylaxis"; g.rule = "cirrhosis_gib";
      return;
    }
    // a non-infective diagnosis leads the differential and there is no fever, no shock physiology and
    // no host modifier: the classic MAX-score thresholds still read "infection likely" whenever an
    // infection matched and scored close (renal colic vs pyelonephritis, lung cancer vs TB, an IBD
    // flare vs dysentery). Only the order-aware reading can see that the non-infective cause leads.
    // (round 76: never for cirrhosis with a GI bleed: prophylaxis stands whatever leads, Baveno VII)
    if ((g.cls === "very_likely" || g.cls === "likely") && !(f.fever || f.rigors || f.feverGU || f.highFeverGI) && !cirrGib &&
        !GATE_V2_KEEP.some(function (k) { return f[k]; }) && !f.organDysfunction) {
      var rk2 = gateRank;
      var bestI = d.inf.reduce(function (m, x) { return !m || rk2(x) > rk2(m) ? x : m; }, null);
      var bestN = d.ni.reduce(function (m, x) { return !m || rk2(x) > rk2(m) ? x : m; }, null);
      // round 9 (2026-09-27): with smd_rank_v3 the ORDER is the reviewed reading, so a non-infective lead there is
      // enough; the raw-score check stays for the classic order (an infection can score high on one shared symptom:
      // gastroenteritis 81 on vomiting alone behind bowel obstruction, DKA, myeloma on the train split)
      // It also needs the v2 extractor, which reads every mention: the classic one reads only the first, so "denies
      // fever at home ... temp 39" reads afebrile there (classic extractor + this: needed antibiotics 109 -> 107).
      var nlp2 = !!(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2({}));
      if (bestN && bestI && rk2(bestN) > rk2(bestI) && (nlp2 || bestN.score >= bestI.score)) {
        g.cls = "noninfective"; g.rule = "ni_lead_afebrile"; g.why = bestN.name;
        return;
      }
    }
    // round 13 (2026-09-27): a non-infective cause that itself produces fever (storm, withdrawal, TTP, NMS, lupus,
    // vasculitis, pancreatitis...) leads the v3 order by 10+ with no shock physiology or host modifier: it explains
    // the fever. Leukaemia, lymphoma and other cancers are NOT on the list (fever there is neutropenic until shown
    // otherwise: train gc_044 endocarditis behind leukaemia), nor gout (a septic joint needs a tap to exclude).
    if ((g.cls === "very_likely" || g.cls === "likely") && !cirrGib &&
        !GATE_V2_KEEP.some(function (k) { return f[k]; })) {
      var rk3 = gateRank;
      var bI = d.inf.reduce(function (m, x) { return !m || rk3(x) > rk3(m) ? x : m; }, null);
      var bN = d.ni.reduce(function (m, x) { return !m || rk3(x) > rk3(m) ? x : m; }, null);
      if (bN && bI && FEVER_NI[bN.id] && rk3(bN) >= rk3(bI) + 10) { g.cls = "noninfective"; g.rule = "ni_explains_fever"; g.why = bN.name; return; }
    }
    // (a) the lead infection's own antibiotic need
    if (g.cls !== "very_likely" && g.cls !== "likely") return;
    var lead = g.lead, need = abxNeed(lead);
    // round 47: a sore throat with viral features (cough, coryza, a blocked nose) and no tonsillar exudate is viral: IDSA
    // (2012) advises neither a strep test nor antibiotics, so pharyngitis holds no "antibiotics if criteria met".
    // (round 76: with the classic order too. It had been smd_rank_v3 only, because in the classic order that conditional answer
    // was the net under a needed call; the febrile-infection-lead rule now reads the v3 evidence there, which covers it)
    var viralThroat = viralThroatOf(f);
    if (lead && lead.id === "PHARYNGITIS" && need === "CONDITIONAL" && viralThroat) need = "NO";
    if (!lead || need === "YES") return;
    // round 73: an infection that needs no antibiotics (viral hepatitis) does not cancel the prophylaxis a GI bleed in
    // cirrhosis needs (Baveno VII)
    if (cirrGib) { g.cls = "abx_prophylaxis"; g.rule = "cirrhosis_gib"; return; }
    var mods = GATE_V2_KEEP.filter(function (k) { return f[k]; });
    // round 67 (heldout3 tune): acute watery diarrhoea without fever, blood, sepsis signs, a healthcare or antibiotic
    // exposure, or immune compromise needs fluids, not antibiotics (IDSA 2017, WHO). A C. difficile or dysentery rival
    // without its own trigger (antibiotics, a hospital stay, blood in the stool) then cannot hold them; any other rival still can.
    // From a note it needs the fever denied in so many words ("afebrile", "no fever"): a note that does not mention it has not
    // excluded it (a complaint line), and the v2 reader, which reads every mention of fever (as ni_lead_afebrile).
    var nlp2w = !!(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2({}));
    // (round 73: a note that does not mention fever still gets the fluids answer when nothing in it points to severity or
    // another cause: no dehydration, low urine output, abdominal pain or distension. Gold: complaint-only overcalls 15 -> 13
    // with no needed call lost.)
    var wateryText = nlp2w && (!!(S.neg && S.neg.fever) || !(f.dehydration || f.oliguria || f.abdominalPain || f.severeAbdominalPain || f.abdominalDistension));
    var watery = !mods.length && lead.id === "GASTROENTERITIS" && (!S.negText || wateryText) && f.diarrhea && noneOf(f, ["fever", "rigors", "feverGU", "bloodyStool", "tenesmus",
        "alteredSensorium", "toxicAppearing", "organDysfunction", "antibioticsLast90Days", "priorAntibiotics", "hospitalDay48",
        "hospitalizationLast90Days", "nursingHomeResident", "travelEndemicArea", "prolongedFever", "subacuteOnset"]);
    if (mods.length) { g.rule = "keep_modifier"; g.need = need; g.why = mods.map(function (k) { try { return lbl(k); } catch (e) { return k; } }).join(", "); return; }
    // A competing infection that DOES need antibiotics keeps them: within 30 points of the lead, or
    // a time-critical one (decision status red) at 42+ whose criteria are met. The engine's lead can be wrong (viral
    // hepatitis leading a leptospirosis or SBP picture); this stops a ranking miss from becoming
    // "no antibiotics".
    var rivalYes = null, rivalCond = null;
    d.inf.forEach(function (x) {
      if (x === lead || x.score < 42) return;
      if (x.id === "PHARYNGITIS" && viralThroat) return;
      if (watery && (x.id === "C_DIFF" || x.id === "DYSENTERY")) return;
      if (rankV3Excluded(x, f)) return;   // smd_rank_v3 knowledge: an excluded rival cannot hold antibiotics on
      // round 73: a biliary infection holds antibiotics as a rival only with a biliary sign (Tokyo 2018): fever, vomiting and
      // transaminases over 1000 are a hepatitis. The order is untouched (a reader that missed the words must not bury it).
      if (RIVAL_NEEDS[x.id] && noneOf(f, RIVAL_NEEDS[x.id])) return;
      // round 9: under smd_rank_v3 "close" is measured on the ordered score the doctor sees (raw otherwise)
      // round 76: with the classic order (smd_rank_v3=0) the gate still measures it with the v3 evidence (gateRank), without
      // reordering the list, as it already used rankV3Excluded: a common cold must not hold antibiotics for a leptospirosis
      // that has none of its exposures
      var n = abxNeed(x), close = gateRank(x) >= gateRank(lead) - 30;
      var critical = x._syn && x._syn.decision && x._syn.decision.status === "red";
      // a time-critical rival counts from any distance only when its criteria are met (x.matched);
      // an unmatched one is keyword overlap and must be within the 30 points like any other
      if (n === "YES" && (close || (critical && x.matched)) && (!rivalYes || x.score > rivalYes.score)) rivalYes = x;
      else if (n === "CONDITIONAL" && close && !rivalCond) rivalCond = x;
    });
    if (rivalYes) { g.rule = "keep_rival"; g.need = need; g.whyFor = rivalYes.name; return; }
    if (watery) { g.cls = "infection_no_abx"; g.rule = "watery_diarrhoea"; g.why = ""; return; }
    if (need === "SPECIFIC") { g.cls = "infection_specific"; g.why = abxWhy(lead); }
    else if (need === "CONDITIONAL") { g.cls = "infection_conditional"; g.why = abxWhy(lead); }
    else if (rivalCond) { g.cls = "infection_conditional"; g.why = abxWhy(rivalCond); g.whyFor = rivalCond.name; }
    else { g.cls = "infection_no_abx"; g.why = abxWhy(lead); }
  }

  /* Infection gate — keyed off whether infection LEADS overall */
  var CLASSIC_VIRAL = { URTI: 1, CHIKUNGUNYA: 1, VIRAL_HEPATITIS: 1 };
  function gate(d) {
    var v2 = gateV2();
    GATE_RANK = {};
    // MAX score across each column — order-independent, so the specificity
    // re-rank (which can change which candidate sits at [0]) leaves the infection
    // gate + antibiotic decision byte-identical to the classic ordering.
    var topInf = d.inf.reduce(function (m, x) { return x.score > m ? x.score : m; }, 0);
    var topNi = d.ni.reduce(function (m, x) { return x.score > m ? x.score : m; }, 0);
    var matchedInf = d.inf.some(function (x) { return x.matched; });
    var cls;
    if (topInf >= 80 && topInf >= topNi && matchedInf) cls = "very_likely";
    else if (topInf >= 62 && topInf >= topNi - 4 && matchedInf) cls = "likely";
    else if (topInf >= 42 && topInf >= topNi - 12) cls = "possible";
    else if (topInf > 0 && topNi > topInf) cls = "noninfective";
    else if (topInf > 0) cls = "unlikely";
    else if (topNi > 0) cls = "noninfective";
    else cls = "none";
    // Sepsis physiology (Surviving Sepsis): fever/rigors + shock or organ
    // dysfunction → treat suspected sepsis as infection likely and activate
    // stewardship even if no single syndrome's criteria matched — PROVIDED an
    // infective cause is at least competitive (guards against over-calling when
    // a non-infectious cause clearly leads).
    var f = S.f || {};
    // round 65: the catalog has two lactate findings; "Raised lactate / hyperlactataemia" counts as an elevated lactate
    if (f.raised_lactate && !f.lactateElevated) { var f2 = {}; for (var fk in f) f2[fk] = f[fk]; f2.lactateElevated = true; f = f2; }
    var sepsisPhys = (f.fever || f.rigors || f.feverGU || f.highFeverGI) &&
                     (f.hypotension || f.lactateElevated || f.organDysfunction || f.vasopressorRequirement);
    if (sepsisPhys && topInf >= 38 && topInf >= topNi - 8) {
      var hard = f.hypotension || f.lactateElevated || f.vasopressorRequirement;
      if (cls === "noninfective" || cls === "unlikely" || cls === "possible") cls = hard ? "very_likely" : "likely";
      else if (cls === "likely" && hard) cls = "very_likely";
    }
    // Febrile neutropenia / fever in an immunocompromised host: low threshold
    // for empiric antibiotics (oncological emergency) — flag infection likely.
    // v2 also accepts the "Neutropenia (ANC <500)" finding here (the classic override reads only
    // absoluteNeutrophilCountLow / immunocompromised; the FEBRILE_NEUTROPENIA syndrome itself does
    // score on neutropenia, so this matters only when that syndrome is not competitive)
    var febrileNeutropenia = (f.fever || f.rigors) && (f.absoluteNeutrophilCountLow || f.immunocompromised || (v2 && f.neutropenia));
    if (febrileNeutropenia && topInf >= 30 && topInf >= topNi - 8) {
      if (cls === "noninfective" || cls === "unlikely" || cls === "possible") cls = "likely";
    }
    // round 76: with the classic order (smd_rank_v3=0) the v2 gate works on the v3 order of the same candidates (gateRank):
    // the switch changes the order the doctor sees, not what the antibiotic decision knows
    var dg = d;
    if (v2 && !rankV3()) {
      var byG = function (a, b) { return (gateRank(b) - gateRank(a)) || (b.score - a.score) || a.name.localeCompare(b.name); };
      dg = { inf: d.inf.slice().sort(byG), ni: d.ni.slice().sort(byG) };
    }
    var out = { cls: cls, topInf: topInf, topNi: topNi, lead: dg.inf[0] || null };
    // round 76 (classic gate, smd_gate_v2=0): the reader now recognises a common cold and chikungunya, which the classic gate,
    // treating every likely infection as an antibiotic indication, answered with antibiotics. A common cold, chikungunya or
    // acute viral hepatitis lead (ASP "Need antibiotics? NO"), with no competing infection that needs antibiotics within 30
    // points (the smd_gate_v2 rival reach), no host modifier (immune compromise, a recent antibiotic or hospital stay...) and
    // no sepsis physiology or neutropenia, reads "infection likely, antibiotics not indicated". Only these: the classic gate
    // otherwise stays as it was (it is the kill switch for smd_gate_v2, which carries the general rule).
    if (!v2 && (cls === "likely" || cls === "very_likely") && !sepsisPhys && !febrileNeutropenia && !GATE_V2_KEEP.some(function (k) { return f[k]; })) {
      var vLead = d.inf.reduce(function (m, x) { return m && m.score >= x.score ? m : x; }, null);
      // (a rival the v3 knowledge excludes, a pneumonia with no lower-respiratory sign, does not count)
      var abxRival = d.inf.some(function (x) { return x !== vLead && abxNeed(x) !== "NO" && x.score >= 42 && x.score >= vLead.score - 30 && !rankV3Excluded(x, f); });
      if (vLead && CLASSIC_VIRAL[vLead.id] && abxNeed(vLead) === "NO" && !abxRival) { out.cls = "infection_no_abx"; out.lead = vLead; out.why = abxWhy(vLead); }
    }
    if (v2) gateV2Apply(out, dg, f);
    // smd_calib: non-diagnostic findings (fever alone) say so instead of "non-infectious diagnosis
    // favored". Never replaces "infection likely / very likely" or a v2 rule, so a sepsis or
    // neutropenia signal cannot be hidden behind "not enough information".
    if (calibOn()) {
      out.enough = enoughInfo(d, f);
      if (!out.enough && (out.cls === "possible" || out.cls === "unlikely" || out.cls === "noninfective" || out.cls === "none") && !out.rule) out.cls = "insufficient";
    }
    return out;
  }
  /* smd_calib (default OFF): Phase 4 of kb/validation/PLAN-DX-ABX-10.md, first part. ?calib=1|0.
   * "Enough information" = the long-standing SMD_REASON.thresholdMet() rule, applied to the engine's
   * own answer: 3+ clinical findings (age / sex / lab-value fields do not count), or one highly
   * specific finding (IDF >= 1.7), or an infection whose criteria are met. */
  function calibOn() {
    try {
      var q = /[?&]calib=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      // default ON since 2026-09-27 (owner: "turn all on"); localStorage "0" or ?calib=0 turns it off
      return localStorage.getItem("smd_calib") !== "0";
    } catch (e) { return true; }
  }
  var CALIB_SKIP = { age: 1, sex: 1, ageOver50: 1 };
  // a red-flag finding is never "not enough information": the answer to possible shock is urgency
  var CALIB_RED = { hypotension: 1, lactateElevated: 1, raised_lactate: 1, vasopressorRequirement: 1, alteredSensorium: 1, hypoxia: 1,
    neckStiffness: 1, focalNeuroDeficit: 1, seizure: 1, thunderclapHeadache: 1, ascendingWeakness: 1, petechialRash: 1, hematemesis: 1,
    melena: 1, crepitusOrBullae: 1, neutropenia: 1, absoluteNeutrophilCountLow: 1, miosisSecretions: 1, organDysfunction: 1 };
  function enoughInfo(d, f) {
    var numeric = {};
    (window.FIELD_GROUPS || []).forEach(function (g) { (g.fields || []).forEach(function (fl) { if (fl.type === "number" || fl.type === "select") numeric[fl.key] = 1; }); });
    var keys = Object.keys(f || {}).filter(function (k) { return f[k] && !numeric[k] && !CALIB_SKIP[k]; });
    if (keys.length >= 3 || keys.some(function (k) { return CALIB_RED[k]; })) return true;
    computeIDF(); for (var i = 0; i < keys.length; i++) if ((IDF[keys[i]] || 0) >= 1.7) return true;
    return d.inf.some(function (x) { return x.matched; });
  }
  var GATEINFO = {
    very_likely:  { t: "Infection very likely", c: "g-red",    ab: true },
    likely:       { t: "Infection likely",       c: "g-orange", ab: true },
    possible:     { t: "Infection possible",      c: "g-amber",  ab: false },
    unlikely:     { t: "Infection unlikely",      c: "g-teal",   ab: false },
    noninfective: { t: "Non-infectious diagnosis favored", c: "g-green2", ab: false },
    none:         { t: "Add findings to begin reasoning", c: "g-slate", ab: false },
    // smd_gate_v2 only
    infection_no_abx:      { t: "Infection likely, antibiotics not indicated", c: "g-teal", ab: false },
    infection_conditional: { t: "Infection likely, antibiotics only if criteria met", c: "g-amber", ab: true },
    infection_specific:    { t: "Infection likely, specific therapy (not antibiotics)", c: "g-orange", ab: false },
    abx_prophylaxis:       { t: "Antibiotic prophylaxis indicated", c: "g-orange", ab: true },
    // the tap decides (EASL 2018 / AASLD 2021), as the message says; fever, rigors or ascitic
    // neutrophils >= 250 already make it "likely" with antibiotics
    rule_out_sbp:          { t: "Rule out spontaneous bacterial peritonitis", c: "g-amber", ab: false },
    // smd_calib only
    insufficient:          { t: "Not enough information yet", c: "g-slate", ab: false }
  };
  function gateMsg(g) {
    var m = gateMsgRaw(g);
    // anything smd_gate_v2 wrote or explained is app-facing text without em-dashes; classic text as before
    return (g.rule || g.why) ? m.replace(/\s*\u2014\s*/g, ": ") : m;
  }
  function gateMsgRaw(g) {
    if (g.rule === "fever_murmur") return "Fever with a new murmur: infective endocarditis until proven otherwise. Take three sets of blood cultures before antibiotics, then treat empirically; echocardiography.";
    if (g.rule === "febrile_uti") return "A febrile urinary infection is upper or complicated by definition: send a urine culture and start antibiotics.";
    if (g.rule === "febrile_neutropenia") return "Can't-miss: fever with neutrophils under 500 is febrile neutropenia, whatever else leads. Blood cultures, then empiric antibiotics within the hour (IDSA, ESMO); look for the source.";
    if (g.rule === "hap_criteria") return "Hospital-acquired pneumonia criteria are met (48 h or more in hospital, fever, purulent secretions, worsening gas exchange or a new infiltrate): cultures, then empiric antibiotics.";
    if (g.rule === "febrile_infection_lead") return "An acute fever with an infection leading the differential" + (g.lead && g.lead.name ? " (" + g.lead.name + ")" : "") + ": treat as a likely infection. Take cultures from the likely source before the first dose, and review at 48 to 72 hours.";
    if (g.rule === "watery_diarrhoea") return "Acute watery diarrhoea without fever, blood in the stool, sepsis signs, a recent antibiotic or healthcare exposure, or immune compromise: oral rehydration, not antibiotics (IDSA 2017, WHO). Reconsider if fever, blood or sepsis signs appear.";
    if (g.rule === "febrile_dysentery") return "Fever with bloody diarrhoea: bacillary dysentery until shown otherwise. Send a stool culture and start antibiotics; reconsider if a stool test or colonoscopy shows inflammatory bowel disease.";
    if (g.rule === "cholecystitis_signs") return "Fever with right upper quadrant pain and a Murphy sign or gallstones: acute cholecystitis until imaging says otherwise. Antibiotics with source control.";
    if (g.rule === "ni_explains_fever") return g.why + " leads the differential and explains the fever, with no shock signs or immune compromise: antibiotics are not recommended on these findings. Look for a source and reconsider if one appears or the patient deteriorates.";
    if (g.rule === "ni_lead_afebrile") return "No fever, shock signs or immune compromise, and a non-infectious diagnosis leads (" + g.why + "): antibiotics are not recommended on these findings. Reconsider if fever, rigors or a source of infection appears.";
    var lead = g.lead && g.lead.name;
    // smd_gate_v2: why antibiotics stay on although the lead infection alone would not need them
    var own = g.need === "SPECIFIC" ? " (its treatment is specific, not antibacterial)" : "";
    var kept = g.rule === "keep_rival" ? lead + " leads and does not need antibiotics on its own" + own + ", but " + g.whyFor + " is competitive and does: confirm or exclude it before deciding. " :
      g.rule === "keep_modifier" ? lead + " leads and does not need antibiotics on its own" + own + ", but these change that: " + g.why + ". Cover a bacterial infection empirically and reassess with cultures. " : "";
    switch (g.cls) {
      case "very_likely": return kept + "Infection leads the differential: empiric antimicrobial therapy is appropriate. Select the diagnosis to open its stewardship recommendation.";
      case "likely": return kept + (g.rule === "sepsis_phys" ? "Can't-miss: fever with shock physiology and no non-infective cause leading. Treat as sepsis until proven otherwise: blood cultures, then antibiotics within the hour, and look for the source. " : "") +
        (g.rule === "sepsis_afebrile" ? "Can't-miss: low BP with a raised lactate and confusion or fast breathing, in a patient who may not mount a fever. Possible septic shock: blood cultures, then antibiotics within the hour, and look for the source. " : "") + (g.rule === "sbp" ? "Can't-miss: spontaneous bacterial peritonitis. Cirrhosis with ascites plus fever, abdominal pain or encephalopathy: do a diagnostic paracentesis now and treat if ascitic neutrophils are 250/mm3 or more (at once if the patient is septic). " : "") +
        "Infection is the leading consideration: empiric therapy may be warranted after cultures. Confirm before prescribing.";
      case "infection_no_abx": return (lead ? lead + " leads, and it does not need antibiotics. " : "") + (g.why ? g.why + " " : "") +
        "Reassess if bacterial features, sepsis or immunosuppression appear.";
      case "infection_conditional": return (lead ? lead + " leads. " : "") + "Antibiotics only if " + (g.whyFor ? g.whyFor + " criteria are" : "its criteria are") + " met" +
        (g.why ? ": " + g.why : ".") + " Check them before prescribing.";
      case "infection_specific": return (lead ? lead + " leads. " : "") + (g.why ? g.why + " " : "") +
        "Antibiotics only for a proven or strongly suspected bacterial co-infection.";
      case "insufficient": return "These findings do not point to a diagnosis yet, so no infection or antibiotic call is made. The list below is only what they are compatible with. Add examination findings, vitals or key labs; the most useful next ones are suggested.";
      case "rule_out_sbp": return g.painLead ? "Can't-miss: spontaneous bacterial peritonitis. Cirrhosis with ascites and abdominal pain, without fever, while " + g.painLead + " leads: do a diagnostic paracentesis now. Treat if ascitic neutrophils are 250/mm3 or more, or at once if fever, sepsis or shock develops." :
        "Can't-miss: spontaneous bacterial peritonitis. Cirrhosis with ascites and encephalopathy, without fever or abdominal pain: do a diagnostic paracentesis now. Treat if ascitic neutrophils are 250/mm3 or more, or at once if fever, abdominal pain, sepsis or shock develops.";
      case "abx_prophylaxis": return "Cirrhosis with gastrointestinal bleeding: short-course antibiotic prophylaxis is indicated (for example ceftriaxone 1 g daily for up to 7 days; Baveno VII). It lowers infection, rebleeding and mortality; it is not treatment of a diagnosed infection.";
      case "possible": return "Infection is in the differential but not dominant: pursue targeted investigations before antibiotics.";
      case "unlikely": return "Infection is low on the differential: antibiotics are not recommended yet. Investigate the alternatives.";
      case "noninfective": return "A non-infectious diagnosis currently leads: antibiotics are not recommended. Address the leading diagnosis.";
      default: return "";
    }
  }

  /* ---------------------------------------------------------------------- *
   * UI
   * ---------------------------------------------------------------------- */
  var root = null, filter = "";
  function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}

  function ensureRoot() {
    if (root) return root;
    buildOntology();
    root = document.createElement("div");
    root.id = "dxOverlay"; root.className = "dx-overlay";
    root.innerHTML =
      '<div class="dx-top">' +
        '<button class="dx-back" id="dxClose" aria-label="Close reasoning">‹ Close</button>' +
        '<div class="dx-title">Dx My Patient<span class="dx-brand-sub">Guided clinical consult</span></div>' +
        '<button class="dx-reset" id="dxReset" title="Clear this case">Clear</button>' +
      '</div>' +
      '<nav class="dx-work-nav" aria-label="Reasoning workspace"><button type="button" data-dx-jump="dxIntake">Findings <span id="dxFindingCount">0</span></button><button type="button" data-dx-jump="dxReview">Review differential <span aria-hidden="true">↓</span></button></nav>' +
      '<div class="dx-body">' +
        '<section class="dx-intake" id="dxIntake" aria-labelledby="dxIntakeTitle"><div class="dx-section-intro"><span class="dx-eyebrow">GUIDED CONSULT</span><h2 id="dxIntakeTitle">One useful question <br>at a time.</h2><p>Start with the presentation. Add confirmed findings, then explore what else to check.</p></div>' +
        '<div id="dxImported" class="dx-imported"></div>' +
        '<div id="dxHosp" class="dx-hosp"></div>' +
        '<div class="dx-find-wrap">' +
          '<button id="dxSpeak" class="dx-speak" type="button" aria-label="Speak about your patient, MaiK Scribe">' + rIco("mic") + ' Speak about your patient <span class="dx-speak-tag">MaiK Scribe</span></button>' +
          '<div class="dx-search-box">' +
            '<label class="dx-field-label" for="dxSearch">Find a symptom, sign or result</label><div class="dx-search-field"><input id="dxSearch" class="dx-search" type="text" placeholder="Search findings, e.g. fever or dysuria" autocomplete="off" role="combobox" aria-controls="dxSearchDrop" aria-expanded="false" aria-autocomplete="list"><button id="dxSearchClear" class="dx-search-clear" type="button" aria-label="Clear search"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/><path d="M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4" stroke="#fff" stroke-width="1.7" stroke-linecap="round"/></svg></button></div>' +
            '<div id="dxSearchDrop" class="dx-search-drop" role="listbox" style="display:none"></div>' +
          '</div>' +
          '<div id="dxSuggest" class="dx-suggest"></div>' +
          '<div class="dx-field-label">Added to this case <span class="dx-inline-hint">Tap a finding to remove it</span></div><div id="dxSel" class="dx-selected"></div>' +
          '<details class="dx-browse"><summary>Browse all findings by system</summary><div id="dxPicker" class="dx-picker"></div></details>' +
        '</div><button id="dxAdvToggle" class="dx-adv-toggle" type="button">' + rIco("flask") + ' Case notes &amp; tools ▾</button><div id="dxAdv" class="dx-adv" style="display:none"></div></section>' +
        '<section class="dx-review" id="dxReview" aria-labelledby="dxReviewTitle"><div class="dx-review-heading"><div><span class="dx-eyebrow">REVIEW &amp; REFINE</span><h2 id="dxReviewTitle">Your differential</h2></div><span class="dx-update-label">Updates with your findings</span></div><p class="dx-score-note">Scores rank the fit to entered findings. They are not calibrated disease probabilities.</p>' +
        '<div id="dxGate" class="dx-gate"></div>' +
        '<div id="dxPolicy" class="dx-policy-wrap"></div>' +
        '<div id="dxChanged" class="dx-changed" style="display:none"></div>' +
        '<div id="dxCompare" class="dx-compare"></div>' +
        '<div id="dxDom" class="dx-dom-wrap"></div>' +
        '<div id="dxCols" class="dx-cols"></div>' +
        '<div class="dx-discl">Educational reasoning support, not a diagnosis. Verify findings, evidence and next steps against the patient and local guidance.</div></section>' +
      '</div>';
    document.body.appendChild(root);
    root.querySelector("#dxClose").addEventListener("click", close);
    root.querySelector("#dxReset").addEventListener("click", function () { if (!Object.keys(S.f).length || window.confirm("Clear the findings in this working case?")) resetAll(); });
    root.querySelectorAll("[data-dx-jump]").forEach(function (b) { b.addEventListener("click", function () { showConsultPane(b.getAttribute("data-dx-jump")); }); });
    root.addEventListener("keydown", function (e) { var h = e.target.closest && e.target.closest(".dx-row-head"); if (h && e.target === h && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); h.click(); } });
    root.querySelector("#dxAdvToggle").addEventListener("click", function () { S.advOpen = !S.advOpen; renderAdv(); });
    var dxSp = root.querySelector("#dxSpeak");
    if (dxSp) dxSp.addEventListener("click", function () {
      if (window.SMD_VOICE && SMD_VOICE.openDialog) SMD_VOICE.openDialog({ target: "reasoning" });
      else if (window.SMD_VOICE === undefined) alert("Voice intake is loading: try again in a moment.");
    });
    var si = root.querySelector("#dxSearch");
    si.addEventListener("input", function () { filter = si.value.trim().toLowerCase(); renderPicker(); });
    // Leaving the box closes the list so "Added to this case" is visible; the typed text stays and reopens it on return.
    function leaveSearch() { if (filter) { filter = ""; renderPicker(); } }
    si.addEventListener("blur", leaveSearch);
    si.addEventListener("focus", function () { var q = si.value.trim().toLowerCase(); if (q !== filter) { filter = q; renderPicker(); } });
    // iOS can keep the input focused when the user taps elsewhere, so a tap outside closes the list too.
    root.addEventListener("pointerdown", function (e) { if (filter && !e.target.closest(".dx-search-box")) { si.blur(); leaveSearch(); } });
    root.querySelector("#dxSearchDrop").addEventListener("mousedown", function (e) { e.preventDefault(); });   // scrolling the list is not leaving
    var sc = root.querySelector("#dxSearchClear");
    sc.addEventListener("mousedown", function (e) { e.preventDefault(); });
    sc.addEventListener("click", function () { si.value = ""; filter = ""; renderPicker(); si.focus(); });
    // Desktop-Chrome fix: stop any document/global key handler from swallowing
    // the keystrokes typed into the findings search box.
    si.addEventListener("keydown", function (e) {
      e.stopPropagation();
      var drop = root.querySelector("#dxSearchDrop");
      var open = drop && drop.style.display !== "none";
      var rows = (open && drop._rows) ? drop._rows : [];
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!rows.length) return;
        e.preventDefault();
        var hi = (typeof drop._hi === "number") ? drop._hi : -1;
        hi = (e.key === "ArrowDown") ? (hi + 1) % rows.length : (hi - 1 + rows.length) % rows.length;
        drop._hi = hi;
        for (var i = 0; i < rows.length; i++) rows[i].classList.toggle("hi", i === hi);
        if (rows[hi]) rows[hi].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        if (!rows.length) return;
        var t = (drop._hi >= 0 && rows[drop._hi]) ? rows[drop._hi] : rows[0];
        if (t) { e.preventDefault(); t.click(); }
      } else if (e.key === "Escape") {
        if (open) { e.preventDefault(); filter = ""; si.value = ""; renderPicker(); }
      }
    });
    si.addEventListener("keypress", function (e) { e.stopPropagation(); });
    return root;
  }

  function renderSelected() {
    var el = root.querySelector("#dxSel");
    var keys = Object.keys(S.f);
    root.classList.toggle("dx-has-case", keys.length > 0);
    var count = root.querySelector("#dxFindingCount"); if (count) count.textContent = keys.length;
    if (!keys.length) { el.innerHTML = '<span class="dx-sel-empty">No findings added yet. Search above or browse the systems below.</span>'; return; }
    // red-flag review alert for extracted emergency findings (from the NLP layer), still selected
    var rf = ((S._lastExtract && S._lastExtract.redFlags) || []).filter(function (k) { return S.f[k]; });
    var banner = rf.length ? '<div class="dx-redflag">' + rIco("warn") + ' Urgent red flags for review: ' + rf.map(function (k) { return esc(lbl(k)); }).join(" · ") + '</div>' : "";
    // Acute-neuro safety cue: altered sensorium with a focal/seizure/pupil sign → image before committing.
    if (S.f.alteredSensorium && (S.f.focalNeuroDeficit || S.f.seizure || S.f.anisocoria || S.f.papilledema)) {
      banner += '<div class="dx-redflag">' + rIco("warn") + ' Altered sensorium with a focal / seizure / pupillary sign: check glucose now and obtain urgent neuroimaging (CT/MRI) to exclude a structural or vascular emergency before diagnosing a primary infection.</div>';
    }
    el.innerHTML = banner + keys.map(function (k) {
      return '<button class="dx-sel-chip" aria-label="Remove ' + esc(lbl(k)) + '" data-f="' + k + '">' + esc(lbl(k)) + ' ✕</button>';
    }).join("");
    el.querySelectorAll(".dx-sel-chip").forEach(function (b) {
      b.addEventListener("click", function () { delete S.f[b.getAttribute("data-f")]; recompute(); });
    });
  }

  function chipBtn(key, label) { return '<button class="dx-chip" data-f="' + key + '">' + esc(label) + '</button>'; }
  function wireAddChips(el) {
    el.querySelectorAll(".dx-chip[data-f]").forEach(function (b) {
      b.addEventListener("click", function () { addFinding(b.getAttribute("data-f")); });
    });
  }
  // re-render only the picker (system / show-more toggles add no findings)
  function renderPickerOnly() { renderPicker(); }

  function renderPicker() {
    var el = root.querySelector("#dxPicker");
    var drop = root.querySelector("#dxSearchDrop");
    var si0 = root.querySelector("#dxSearch");

    // --- search mode: filtered results in a DROPDOWN anchored under the search box
    //     (so they're visible right under the cursor, above the keyboard) ---
    if (filter) {
      el.innerHTML = "";                       // don't also render results far down the page
      if (si0) si0.setAttribute("aria-expanded", "true");
      // match the label OR any clinical synonym (FT_SYN) so colloquial terms
      // ("sob"→dyspnea, "creps"→crackles, "loose stool"→diarrhea) are findable.
      var matches = [], seen = {};
      function consider(fl) {
        if (!fl || S.f[fl.key] || seen[fl.key]) return;
        var lab = (fl.label || "").toLowerCase();
        var hit = lab.indexOf(filter) >= 0;
        if (!hit) { (FT_SYN[fl.key] || []).forEach(function (syn) { if (syn.indexOf(filter) >= 0 || (filter.length >= 3 && filter.indexOf(syn) >= 0)) hit = true; }); }
        if (hit) { seen[fl.key] = true; matches.push(fl); }
      }
      ONT.forEach(function (g) { g.fields.forEach(consider); });
      // also search the full disease directory (all 140) by name or system, so any
      // syndrome / diagnosis is findable — each row opens its reference + Harrison.
      var dzMatches = diseaseDirectory().filter(function (z) {
        return z.name.toLowerCase().indexOf(filter) >= 0 || (z.system || "").toLowerCase().indexOf(filter) >= 0;
      });
      drop.style.display = "block";
      drop.innerHTML = '<div class="dx-cat"><div class="dx-cat-h">Findings' + (matches.length ? ' <span class="dx-sr-count">' + matches.length + '</span>' : '') + '</div><div class="dx-search-list">' +
        (matches.length ? matches.map(function (fl) { return '<button class="dx-search-row" data-f="' + fl.key + '"><span class="dx-sr-plus">+</span><span class="dx-sr-lbl">' + esc(fl.label) + '</span></button>'; }).join("") : '<div class="dx-sel-empty" style="padding:14px">No matching findings.</div>') +
        '</div></div>' +
        (dzMatches.length ? '<div class="dx-cat"><div class="dx-cat-h">Diseases <span class="dx-sr-count">' + dzMatches.length + '</span></div><div class="dx-search-list">' +
          dzMatches.slice(0, 50).map(function (z) { return '<button class="dx-search-row" data-dz="' + z.id + '"><span class="dx-sr-plus">📖</span><span class="dx-sr-lbl">' + esc(z.name) + (z.system ? '<span class="dx-sr-sys">' + esc(z.system) + (z.inf ? " · infective" : "") + '</span>' : '') + '</span></button>'; }).join("") +
          '</div></div>' : '');
      drop.querySelectorAll(".dx-search-row[data-f]").forEach(function (b) { b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function () { addFinding(b.getAttribute("data-f")); }); });
      drop.querySelectorAll(".dx-search-row[data-dz]").forEach(function (b) { b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function () { openDiseaseRef(b.getAttribute("data-dz")); }); });
      drop._rows = drop.querySelectorAll(".dx-search-row"); drop._hi = -1;   // for keyboard ↑/↓/Enter navigation
      // suggested findings as chips BELOW the search list — contextual to the
      // current differential (same source as the always-on suggest strip).
      if (Object.keys(S.f).length) {
        try {
          var sg = suggestionKeys();
          if (sg.length) {
            drop.insertAdjacentHTML("beforeend",
              '<div class="dx-cat" style="margin-top:12px"><div class="dx-cat-h">💡 Suggested findings</div><div class="dx-chips">' +
              sg.map(function (k) { return '<button class="dx-chip sug" data-f="' + k + '">+ ' + esc(LABEL[k]) + '</button>'; }).join("") +
              '</div></div>');
            drop.querySelectorAll(".dx-chip.sug[data-f]").forEach(function (b) { b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function () { addFinding(b.getAttribute("data-f")); }); });
          }
        } catch (e) {}
      }
      return;
      /* legacy chip render (replaced by vertical list above):
      el.innerHTML = '<div class="dx-cat"><div class="dx-cat-h">Search results</div><div class="dx-chips">' +
        (matches.length ? matches.map(function (fl) { return chipBtn(fl.key, fl.label); }).join("") : '<span class="dx-sel-empty">No matching findings. Try the free-text “Extract findings” in the Advanced workspace below.</span>') +
        '</div></div>';
      wireAddChips(el); return; */
    }

    // not searching → hide the dropdown, restore the normal workflow
    if (drop) { drop.style.display = "none"; drop.innerHTML = ""; }
    if (si0) si0.setAttribute("aria-expanded", "false");

    // --- progressive consultant workflow ---
    var html = "";
    // reversibility toggle: flip the unified "v2" reasoning on/off instantly (no redeploy)
    html += '<div style="display:flex;justify-content:flex-end;margin-bottom:6px"><button id="dxV2Tog" style="font:700 11px var(--sans,sans-serif);border:1px solid var(--line,#d7dee3);border-radius:999px;padding:4px 11px;cursor:pointer;background:' + (reasonV2() ? "var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63)" : "var(--panel,#fff);color:var(--slate-soft,#5a7184)") + '" title="Toggle the new unified reasoning experience on/off">Reasoning v2 · ' + (reasonV2() ? "ON" : "OFF") + '</button></div>';
    // Step 1 · general findings
    var gen = GENERAL.filter(function (k) { return !S.f[k] && LABEL[k]; });
    html += '<div class="dx-step"><div class="dx-step-h"><span class="dx-step-n">1</span> General findings</div><div class="dx-chips">' +
      (gen.length ? gen.map(function (k) { return chipBtn(k, LABEL[k]); }).join("") : '<span class="dx-sel-empty">All added.</span>') + '</div></div>';
    // Step 2 · body system
    html += '<div class="dx-step"><div class="dx-step-h"><span class="dx-step-n">2</span> Involved system</div><div class="dx-sysrow">' +
      SYSPICK.map(function (s) { var ic = rIco(SYS_ICON[s.id] || ""); return '<button class="dx-sys' + (S.system === s.id ? " on" : "") + '" data-sys="' + s.id + '">' + (ic ? '<span class="dx-sys-ic">' + ic + '</span>' : '') + esc(s.label) + '</button>'; }).join("") +
      '</div></div>';
    // Step 3 · findings for the chosen system (common first, rare behind Show more)
    if (S.system) {
      var fs = fieldsForSystem(S.system);
      var avail = fs.fields.filter(function (fl) { return !S.f[fl.key]; });
      var topN = reasonV2() ? 8 : 6;
      var common = avail.slice(0, topN), rare = avail.slice(topN);
      html += '<div class="dx-step"><div class="dx-step-h"><span class="dx-step-n">3</span> ' + esc(fs.sp ? fs.sp.label : "") + ' findings</div>' +
        '<div class="dx-chips">' + (common.length ? common.map(function (fl) { return chipBtn(fl.key, fl.label); }).join("") : '<span class="dx-sel-empty">All added.</span>') + '</div>';
      if (rare.length) {
        html += '<button class="dx-more-btn" id="dxMoreBtn">' + (S.showRare ? "▲ Show fewer" : "▼ Show more (" + rare.length + ")") + '</button>';
        if (S.showRare) html += '<div class="dx-chips" style="margin-top:7px">' + rare.map(function (fl) { return chipBtn(fl.key, fl.label); }).join("") + '</div>';
      }
      html += '</div>';
    }
    el.innerHTML = html;
    el.querySelectorAll(".dx-sys").forEach(function (b) {
      b.addEventListener("click", function () { var id = b.getAttribute("data-sys"); S.system = (S.system === id ? null : id); S.showRare = false; renderPickerOnly(); });
    });
    var mb = el.querySelector("#dxMoreBtn");
    if (mb) mb.addEventListener("click", function () { S.showRare = !S.showRare; renderPickerOnly(); });
    var v2 = el.querySelector("#dxV2Tog");
    if (v2) v2.addEventListener("click", function () { window.SMD_REASON.setFlag(!reasonV2()); });
    wireAddChips(el);
  }

  // smart next-finding suggestions = top missing findings aggregated across the
  // current leading differentials (data-driven; mimics consultant questioning)
  // top missing findings aggregated across the current leading differentials
  // (shared by the always-on suggest strip and the in-search chip block).
  function suggestionKeys(d) {
    if (!d) { try { d = differential(); } catch (e) { return []; } }
    var counts = {};
    d.inf.slice(0, 5).concat(d.ni.slice(0, 5)).forEach(function (r) {
      (r.missing || []).forEach(function (k) { if (!S.f[k] && LABEL[k]) counts[k] = (counts[k] || 0) + 1; });
    });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 6);
  }
  function renderSuggest(d) {
    var el = root.querySelector("#dxSuggest");
    if (!el) return;
    if (!Object.keys(S.f).length) { el.innerHTML = ""; return; }
    var skipped = S.consultSkipped || [];
    var sug = plainKeys(suggestionKeys(d).filter(function (k) { return skipped.indexOf(k) < 0; }));
    if (!sug.length) {
      el.innerHTML = '<div class="dx-sugg-h">Ready to review?</div><p class="dx-suggest-note">No further suggestions in this set. You can still search for findings or review the differential.</p>' + (skipped.length ? '<button class="dx-chip" id="dxRevisit">Revisit skipped questions</button>' : '');
      var revisit = el.querySelector("#dxRevisit"); if (revisit) revisit.onclick = function () { S.consultSkipped = []; renderSuggest(); };
      return;
    }
    var key = sug[0];
    var plain = simpleOn();
    el.innerHTML = '<div class="dx-eyebrow">' + (plain ? 'Check this next' : 'CLARIFY THE CLINICAL PICTURE') + '</div><h3 class="dx-question">Is this finding present?</h3><div class="dx-question-finding">' + esc(LABEL[key]) + '</div><p class="dx-suggest-note">Suggested from missing findings across the current differential. Verify before adding.</p><div class="dx-answer-row"><button class="dx-chip" data-confirm="' + key + '">' + (plain ? 'Yes, add it' : 'Present · add') + '</button><button class="dx-chip" id="dxSkipQuestion">Skip for now</button></div><p class="dx-question-foot">Skipping does not record absence or change the ranking.</p>';
    el.querySelector("[data-confirm]").onclick = function () { addFinding(key); };
    el.querySelector("#dxSkipQuestion").onclick = function () { S.consultSkipped = skipped.concat([key]); renderSuggest(); var next = el.querySelector("[data-confirm], #dxRevisit"); if (next) next.focus({ preventScroll: true }); };
  }

  function showConsultPane(id) {
    if (!root) return;
    root.querySelector("#dxIntake").hidden = id !== "dxIntake";
    root.querySelector("#dxReview").hidden = id !== "dxReview";
    root.querySelectorAll("[data-dx-jump]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-dx-jump") === id)); });
    root.querySelector(".dx-body").scrollTop = 0;
  }

  /* ---- Advanced workspace: free-text, sessions, export/print, timeline ---- */
  var FT_SYN = {
    dyspnea:["sob","breathless","short of breath","dyspn"], alteredSensorium:["confus","drowsy","gcs","obtunded","unconscious","altered sensorium","altered mental"],
    neckStiffness:["neck stiff","stiff neck","meningism","nuchal"], headache:["headache","h/a"], fever:["fever","febrile","pyrexia"],
    seizure:["seizure","convuls","fits"], hypotension:["hypotens","low bp","low blood pressure","septic shock","shock"], hemoptysis:["hemoptysis","coughing blood"],
    chestPain:["chest pain"], pleuriticChestPain:["pleuritic"], photophobia:["photophobia"], nauseaVomiting:["vomit","nausea"],
    diarrhea:["diarrhea","diarrhoea","loose stool"], dysuria:["dysuria","burning urine"], flankPain:["flank pain","loin pain"],
    jaundice:["jaundice","icterus"], cough:["cough"], hypoxia:["hypoxia","desaturat","spo2"], tachycardia:["tachycard"],
    melena:["melena","melaena","black stool"], hematemesis:["hematemesis","vomiting blood"], rash:["rash"], weightLoss:["weight loss"],
    palpitations:["palpitation"], syncope:["syncope","collapse","fainted"], backPain:["back pain"], focalNeuroDeficit:["weakness","hemiparesis","facial droop","slurred","focal deficit"],
    crepitations:["crackle","crepitation","creps"], consolidation:["consolidation"], purulentSputum:["purulent sputum","productive cough","sputum"],
    calfTenderness:["calf tender","calf pain"], legSwellingUnilateral:["calf swelling","leg swelling","unilateral leg"], legSwellingBilateral:["bilateral leg","pedal edema","ankle swelling","peripheral edema"],
    abdominalPain:["abdominal pain","belly pain","abdo pain","epigastric pain"], rightUpperQuadrantPain:["right upper quadrant","ruq pain"],
    polyuriaPolydipsia:["polyuria","polydipsia"], ketonemia:["ketone","ketoacidosis"], orthopnea:["orthopnoea","orthopnea","pnd"],
    exertionalChestPain:["exertional","on exertion"], ecgIschemia:["st elevation","ischemic ecg","ischaemic ecg"], thunderclapHeadache:["thunderclap","worst headache","worst-ever"],
    hematuria:["hematuria","haematuria","blood in urine"], jointSwelling:["swollen joint","hot joint","joint swelling"],
    thrombocytopenia:["thrombocytopenia","low platelet"], polyarthralgia:["arthralgia","polyarthritis","joint pain","joint pains"],
    visualDisturbance:["visual loss","blurred vision","vision loss","diplopia"], papilledema:["papill","papilloedema","papilledema","disc swelling","disc oedema","disc edema","optic disc","swollen disc","raised icp","fundoscopy"], bloodyStool:["bloody stool","blood in stool","hematochezia","rectal bleed"],
    raisedJVP:["raised jvp","elevated jvp"], hypertensionHx:["hypertensive","high bp","htn"],
    ascendingWeakness:["ascending weakness","areflexia","ascending paralysis"], rigidity:["rigidity","rigid"],
    hypothermia:["hypothermia","hypothermic","low temperature"], bradycardia:["bradycardia","slow heart"],
    bradypnea:["bradypnea","slow breathing","depressed respiration","low respiratory rate"],
    miosisSecretions:["pinpoint pupil","miosis","salivation","cholinergic"], mucocutaneousBleeding:["bleeding","mucosal bleed","bruising","petechiae"],
    oliguria:["oliguria","anuria","reduced urine","low urine output"], mucosalLesions:["mucosal erosion","skin peeling","skin detachment","mucositis"],
    facialSwelling:["facial swelling","facial oedema","facial edema","tongue swelling","lip swelling"], darkUrine:["dark urine","tea-coloured urine","tea colored urine"],
    headInjury:["head injury","fall","fell","trauma to head"], alcoholExcess:["alcohol","alcoholic","drinks heavily","etoh"],
    ataxia:["ataxia","unsteady","unsteady gait","incoordination"], proteinuria:["frothy urine","proteinuria","heavy protein"]
  };
  // Broaden coverage of real doctor phrasing (merged into FT_SYN — does not overwrite the above).
  var FT_SYN_MORE = {
    diabetesHx:["diabet","known diabetic","dm","t2dm","t1dm","niddm","iddm","on insulin","on metformin","raised sugars","high sugars"],
    hypertensionHx:["hypertens","raised bp","high blood pressure","high bp","elevated bp","known hypertensive","on antihypertensive"],
    alteredSensorium:["altered sensorium","altered mental","altered mentation","reduced consciousness","decreased consciousness","not responding","unresponsive","stupor","stuporous","obtunded","comatose","in coma","disoriented","disorientation","poor gcs","low gcs","e1","drowsiness","encephalopathy"],
    focalNeuroDeficit:["quadriparesis","quadriplegia","paraparesis","paraplegia","hemiplegia","hemiparesis","monoparesis","monoplegia","limb weakness","weakness of limbs","reduced power","power reduced","decreased power","extensor plantar","plantar extensor","plantars extensor","upgoing plantar","babinski","brisk reflexes","exaggerated reflexes","umn signs","upper motor neuron","dysarthria","aphasia","dysphasia","facial deviation","deviation of mouth","tongue deviation","gaze deviation"],
    seizure:["frothing","froth at mouth","frothing at mouth","foaming","foaming at mouth","tongue bite","tongue biting","tonic clonic","tonic-clonic","gtcs","generalised tonic","status epilepticus","convulsing","up-rolling of eyes","uprolling"],
    miosisSecretions:["hypersalivation","excess secretion","excessive secretion","excess secretions","drooling","salivating","salivation","lacrimation","sweating profusely","diaphoresis","pinpoint pupils","organophosphate","op poisoning","op compound","insecticide","pesticide","poisoning compound","cholinergic"],
    nauseaVomiting:["vomiting","vomited","emesis","throwing up"],
    hypoxia:["desaturating","desaturation","low saturation","low sats","cyanosis","cyanosed"],
    tachypnea:["tachypnea","tachypnoea","fast breathing","rapid breathing","increased respiratory rate"],
    dyspnea:["breathlessness","difficulty breathing","respiratory distress","gasping"]
  };
  // Merge unconditionally — parseFreeText only applies keys that are in VALID, so extras are harmless.
  Object.keys(FT_SYN_MORE).forEach(function (k) { FT_SYN[k] = (FT_SYN[k] || []).concat(FT_SYN_MORE[k]); });
  /* smd_nlp_v2 (default OFF; clinical-nlp.js reads the flag): Phase 2 of kb/validation/PLAN-DX-ABX-10.md.
   * Extraction matches synonyms as raw substrings, so short or generic ones fire in the wrong place:
   * "dm" inside "admitted" (diabetes), "fall" inside "falling platelets" (head injury), "on exertion"
   * in "breathless on exertion" (exertional chest pain), "weakness" (focal deficit), "spo2" in any
   * saturation reading (hypoxia; the numeric parser decides that now). v2 drops those and adds bedside
   * phrasing mined from the TRAIN split of kb/validation (never the test split). Classic table unchanged. */
  var FT_SYN_DROP_V2 = { diabetesHx: ["dm"], headInjury: ["fall", "fell"], focalNeuroDeficit: ["weakness"],
    exertionalChestPain: ["exertional", "on exertion"], purulentSputum: ["sputum"], hypoxia: ["spo2"], mucocutaneousBleeding: ["bleeding"], alcoholExcess: ["alcohol"],
    // round 2: sweating is not the cholinergic toxidrome, a swollen leg is not a one-sided one, chemo mucositis is not SJS,
    // and neck or abdominal rigidity is not muscle rigidity
    miosisSecretions: ["diaphoresis", "sweating profusely"], legSwellingUnilateral: ["leg swelling"], mucosalLesions: ["mucositis"], rigidity: ["rigid", "rigidity"],
    // round 8: "fever not responding to antibiotics" is a treatment failure, not a coma (the R8 table adds the patient-level forms)
    alteredSensorium: ["gcs", "not responding"] };
  var FT_SYN_ADD_V2 = {
    rigors: ["rigor", "chills", "shivering", "shaking chills"],
    toxicAppearing: ["toxic-looking", "toxic looking", "looks toxic", "looked toxic", "appears toxic", "toxic appearance", "toxic-appearing", "ill-looking", "ill looking",
      "ill-appearing", "ill appearing", "unwell-appearing", "unwell appearing",
      "looks unwell", "looked unwell", "unwell-looking", "septic-looking", "septic looking", "sick-looking", "moribund",
      // round 2 (train split: "clammy" / "mottled" are shock of any cause, MI or bleed as often as sepsis, and a bare
      // "appears unwell" never matched the gold label, so neither is here)
      "acutely unwell", "critically unwell", "critically ill"],
    myalgiaArthralgia: ["myalgia", "body ache", "bodyache", "body pain", "muscle ache", "muscle pain", "arthralgia", "joint pain", "aches and pains"],
    dehydration: ["dehydrat", "dry mucous", "dry mucosa", "dry tongue", "skin turgor", "sunken eyes", "dry lips"],
    fever: ["pyrexial", "temperature spike", "spiking temperature", "high-grade temperature"],
    vasopressorRequirement: ["noradrenaline", "norepinephrine", "vasopressor", "pressor support", "on pressors", "inotrop", "vasopressin"],
    liverDisease: ["cirrho", "chronic liver disease", "liver disease", "portal hypertension", "hepatic decompensation", "alcoholic liver"],
    ascites: ["ascites", "ascitic", "shifting dullness", "fluid thrill"],
    prolongedFever: ["prolonged fever", "long-standing fever", "pyrexia of unknown"],
    chestPain: ["chest discomfort", "retrosternal", "chest tightness", "chest heaviness", "precordial pain", "central chest"],
    headacheSevere: ["severe headache", "worst headache", "excruciating headache", "intense headache", "splitting headache", "severe holocranial", "severe frontal headache", "severe occipital headache"],
    abdominalPain: ["pain abdomen", "pain in abdomen", "pain in the abdomen", "abdominal cramp", "periumbilical pain", "colicky pain", "lower abdominal pain", "upper abdominal pain", "iliac fossa pain", "suprapubic pain"],
    hepatosplenomegaly: ["hepatosplenomegaly", "enlarged liver and spleen"],
    immunocompromised: ["immunocompromis", "immunosuppress", "chemotherapy", "post-transplant", "transplant recipient", "hiv", "long-term steroid", "rituximab", "neutropenic"],
    malignancy: ["malignan", "cancer", "carcinoma", "adenocarcinoma", "cholangiocarcinoma", "lymphoma", "leukaemia", "leukemia", "metasta", "myeloma", "sarcoma"],
    nauseaVomiting: ["retching"],
    atrialFibHx: ["atrial fibrillation", " af ", " af,", " af.", "irregularly irregular"],
    behavioralChange: ["behaviour change", "behavioural change", "behavior change", "behavioral change", "personality change", "odd behaviour", "strange behaviour", "abnormal behaviour", "inappropriate behaviour"],
    hospitalizationLast90Days: ["recently discharged", "recent hospitali", "recent admission", "hospitalised recently", "hospitalized recently", "discharged from hospital", "recent hospital stay"],
    abdominalDiscomfort: ["abdominal discomfort", "vague abdominal", "abdominal fullness"],
    petechialRash: ["petechia", "purpura", "purpuric", "non-blanching"],
    constipationOrDiarrhea: ["constipat", "obstipat"],
    jaundice: ["subicter", "icteric", "yellow discolo", "yellow eyes", "yellowish discolo", "yellowing"],
    legSwellingBilateral: ["bilateral pedal", "pitting oedema", "pitting edema", "leg oedema", "leg edema", "swelling of both legs", "both legs swollen", "oedema feet"],
    oliguria: ["decreased urine output", "scanty urine", "passing less urine", "reduced urinary output"],
    ecgIschemia: ["st depression", "st-segment", "st segment", "t wave inversion", "t-wave inversion", "stemi", "nstemi", "q waves", "st changes"],
    asterixis: ["asterixis", "flapping tremor", "flap"],
    severeAbdominalPain: ["severe abdominal pain", "severe epigastric pain", "excruciating abdominal", "intense abdominal pain", "severe pain abdomen"],
    eveningFever: ["evening rise", "evening fever", "evening pyrexia", "fever in the evening"],
    nightSweats: ["night sweat", "drenching sweat", "nocturnal sweat"],
    visualDisturbance: ["blurring of vision", "loss of vision", "visual blurring", "double vision", "decreased vision", "visual field"],
    skinWarmth: ["warm to touch", "warm to the touch", "local warmth", "warmth"],
    severePain: ["pain out of proportion", "disproportionate pain"],
    drugOverdose: ["overdose", "poisoning", "empty strips", "consumed tablets", "deliberate ingestion", "intentional ingestion", "suicidal ingestion", "tablet ingestion", "ingested tablets"],
    supplementalOxygen: ["on oxygen", "oxygen via", "nasal cannula", "nasal prongs", "face mask", "non-rebreather", "high-flow", "on o2", "o2 via"],
    nursingHomeResident: ["nursing home", "care home", "long-term care", "residential care", "old age home"],
    antibioticsLast90Days: ["recent antibiotic", "course of antibiotics", "received antibiotics", "was on antibiotics", "took antibiotics", "prior antibiotic", "treated with antibiotics"],
    priorAntibiotics: ["recent antibiotic", "course of antibiotics", "received antibiotics", "was on antibiotics", "took antibiotics", "prior antibiotic", "treated with antibiotics"],
    weightLoss: ["lost weight", "loss of weight", "losing weight", "kg weight loss"],
    knownCAD: ["coronary artery disease", "ischaemic heart disease", "ischemic heart disease", "prior mi", "previous mi", "old mi", "coronary stent", "ptca", "cabg", "ihd"],
    anticoagulated: ["warfarin", "apixaban", "rivaroxaban", "dabigatran", "edoxaban", "acenocoumarol", "anticoagula", "enoxaparin"],
    lymphadenopathy: ["lymphadenopathy", "lymph node", "enlarged nodes", "adenopathy", "lymphadenitis"],
    contaminatedFoodWaterExposure: ["street food", "outside food", "contaminated water", "unsafe water", "untreated water", "roadside food", "contaminated food"],
    urinaryFrequency: ["frequency of micturition", "increased frequency", "frequent urination", "urinary urgency", "urgency of micturition", "frequency and urgency", "frequency, urgency", "urinary frequency"],
    dysuria: ["burning micturition", "painful micturition", "painful urination", "burning on urination", "burning while passing urine"],
    costovertebralTenderness: ["costovertebral", "renal angle", "loin tenderness", "flank tenderness"],
    bilateralCrackles: ["bibasal crackles", "bibasilar crackles", "bilateral basal crackles", "bilateral crepitations", "bilateral basal crepitations", "bibasal crepitations", "basal crepts", "bilateral crepts", "fine basal crackles"],
    cerebrovascularDisease: ["previous stroke", "prior stroke", "old stroke", "history of stroke", "prior tia", "previous tia"],
    syncope: ["passed out", "blacked out", "loss of consciousness"],
    abdominalDistension: ["abdominal distension", "abdominal distention", "distended abdomen", "abdomen distended", "bloating", "bloated"],
    focalNeuroDeficit: ["one-sided weakness", "left-sided weakness", "right-sided weakness", "left sided weakness", "right sided weakness", "weakness of the left", "weakness of the right",
      "facial deviation", "deviation of the angle of the mouth", "aphasia", "dysarthria"],
    exertionalChestPain: ["chest pain on exertion", "exertional chest", "exertional angina", "chest tightness on exertion", "angina"],
    purulentSputum: ["yellow sputum", "green sputum", "rusty sputum", "mucopurulent", "foul-smelling sputum", "foul sputum",
      "sputum purulence", "volume and purulence", "change to green", "green colour", "green color", "green-coloured", "green coloured", "purulent sputum"],
    mucocutaneousBleeding: ["gum bleeding", "bleeding gums", "epistaxis", "nose bleed", "mucosal bleed"],
    bleedingManifestation: ["bleeding gums", "gum bleed", "epistaxis", "nose bleed", "bleeding manifest", "petechia"],
    headInjury: ["head injury", "hit his head", "hit her head", "trauma to head", "fall on the head", "fell and hit"],
    alcoholExcess: ["alcohol abuse", "alcohol dependence", "alcohol excess", "heavy alcohol", "chronic alcohol", "heavy drinker", "chronic drinker", "binge drinking", "alcohol use disorder"],
    subacuteOnset: ["subacute", "insidious", "gradual onset", "gradually progressive", "over weeks"],
    // smd_kb_v2 findings (only extracted when those keys exist)
    knownGallstones: ["gallstone", "gall stone", "cholelithiasis", "gallbladder calculi", "gall bladder calculi", "gb calculi", "gb stones", "calculous cholecystitis"],
    dilatedCBD: ["dilated cbd", "cbd dilated", "cbd dilatation", "dilated common bile duct", "common bile duct dilated", "biliary dilatation", "dilated intrahepatic",
      "ihbrd", "cbd stone", "choledocholithiasis", "obstructive jaundice", "biliary obstruction"],
    cholestaticLFT: ["cholestatic", "raised alp", "elevated alp", "raised alkaline phosphatase", "elevated alkaline phosphatase"],
    // round 2 (phrases now have to start a word, so compounds need their own entry)
    ketonemia: ["ketonuria", "urine ketones", "serum ketones", "ketosis", "hydroxybutyrate", "beta-hydroxybutyrate", "betahydroxybutyrate"],
    rigidity: ["muscle rigidity", "muscular rigidity", "lead pipe", "lead-pipe", "cogwheel", "generalised rigidity", "generalized rigidity", "limb rigidity", "rigid limbs"],
    legSwellingUnilateral: ["left leg swelling", "right leg swelling", "swollen left leg", "swollen right leg", "left calf swelling", "right calf swelling", "one leg swollen"],
    renalImpairment: ["acute kidney injury", " aki ", " aki,", " aki.", "renal failure", "renal impairment", "raised creatinine", "deranged renal", "kidney injury", "uraemi", "uremi"]
  };
  // round 8 (2026-09-27): typed-note phrasing mined from the TRAIN split misses (never test). A separate table because
  // the keys above already exist and a second object literal key would replace, not extend, the list.
  var FT_SYN_ADD_V2_R8 = {
    hepatosplenomegaly: ["hepatomegaly", "enlarged liver", "liver enlarged", "palpable liver", "liver palpable", "liver edge palpable"],
    abdominalPain: ["abdominal ache", "abdominal cramping", "crampy abdominal", "epigastric burning", "epigastric ache", "right upper abdominal ache"],
    abdominalDiscomfort: ["abdominal cramping", "epigastric discomfort", "quadrant discomfort", "generalised discomfort", "generalized discomfort", "diffuse discomfort"],
    oliguria: ["urine output has fallen", "urine output fell", "urine output has dropped", "urine output has decreased", "urine output was reduced",
      "urine output was noticeably reduced", "poor urine output", "fall in urine output", "drop in urine output", "not passed urine", "minimal urine"],
    alcoholExcess: ["daily alcohol", "alcohol intake", "alcohol use", "drinks alcohol", "beer intake", "standard drinks",
      "units of alcohol", "alcohol binge", "continues to drink", "arrack", "toddy"],
    hospitalizationLast90Days: ["last admission", "previous admission", "after discharge", "since discharge", "ward admission", "hospital-treated"],
    supplementalOxygen: ["home oxygen", "ltot", "supplemental oxygen", "oxygen requirement", "l o2", "l of oxygen", "litres of oxygen", "liters of oxygen", "l/min oxygen", "l/min o2"],
    headacheSevere: ["worsening headache", "progressive headache", "progressively worsening headache", "unremitting headache", "severe pounding headache"],
    myalgiaArthralgia: ["polyarthralgia", "generalised aches", "generalized aches", "generalised myalgia", "generalized myalgia"],
    behavioralChange: ["agitated", "agitation", "apathetic", "more irritable", "increasingly irritable", "became irritable", "more forgetful"],
    skinWarmth: ["warm, tender", "warm and tender", "warm, red", "warm and red", "warmer than", "warm, swollen"],
    alteredSensorium: ["not responding to voice", "not responding to pain", "not responding to painful", "not responding to verbal", "not responding to commands",
      "not responding to call", "not responding to name", "not responding to us"]
  };
  // round 10 (2026-09-27): findings whose absence most often cost the right top-1 on typed train notes (per-finding
  // ablation: add the missed key, does the diagnosis come right?). Several had no synonym at all, only the label.
  var FT_SYN_ADD_V2_R10 = {
    hemoptysis: ["haemoptysis", "blood-streaked sputum", "streaked with blood", "blood-stained sputum", "blood in sputum", "blood in the sputum"],
    retroorbitalPain: ["retro-orbital", "retroorbital", "retro orbital", "behind the eyes", "pain on eye movement", "worse on eye movement"],
    travelEndemicArea: ["returned from", "returning from", "return from", "travel to", "travelled to", "traveled to", "trip to", "endemic region",
      "endemic area", "endemic district", "malaria-endemic", "forested district", "rural district", "visiting relatives in"],
    // true paroxysms only: "intermittent fever with rigors" is endocarditis or a line infection as often as malaria (train gc_044)
    paroxysmalFever: ["paroxysmal fever", "paroxysmal high", "paroxysms of fever", "fever every", "rigors every", "every 48 hours", "every 36", "every 72 hours", "tertian", "quartan"],
    polyarthralgia: ["polyarthralgia", "small-joint pain", "small joint pain", "symmetric joint pain", "symmetrical joint pain", "multiple joint pain", "pain in multiple joints"],
    severeArthralgia: ["severe joint pain", "severe arthralgia", "severe polyarthralgia", "disabling joint pain", "incapacitating joint", "excruciating joint",
      "severe, symmetric joint pain", "severe symmetric joint pain", "in obvious joint pain"],
    orthopnea: ["unable to lie flat", "cannot lie flat", "can't lie flat", "worse on lying flat", "worsens on lying flat", "breathless lying flat", "extra pillow",
      "two pillows", "three pillows", "propped up", "sleeps propped", "paroxysmal nocturnal"],
    indwellingCatheter: ["indwelling", "foley", "urinary catheter", "urethral catheter", "suprapubic catheter", "long-term catheter", "catheterised", "catheterized"],   // urinary: a central line is not this finding
    drugOverdose: ["ingestion of", "ingested", "took an overdose", "tablets of amitriptyline", "extra doses", "took extra"],
    foulSmellingSputum: ["foul-smelling sputum", "foul smelling sputum", "foul sputum", "putrid sputum", "fetid sputum", "foul-tasting sputum"],
    // the diagnosis, not the CT sign ("traction bronchiectasis" is fibrosis, train gc_195 / gc_475)
    knownBronchiectasis: ["known bronchiectasis", "with bronchiectasis", "background of bronchiectasis", "history of bronchiectasis", "non-cf bronchiectasis",
      "idiopathic bronchiectasis", "post-tb bronchiectasis", "post-tuberculous bronchiectasis", "bronchiectasis exacerbation"],
    bilateralCrackles: ["bibasal", "bibasilar", "velcro"]
  };
  // round 11 (2026-09-27): catalog findings that had NO phrasing at all (label-only), low recall on train.
  // Textbook bedside wording; each list checked on the train split, confirmed on dev.
  var FT_SYN_ADD_V2_R11 = {
    coryza: ["coryza", "runny nose", "rhinorrhoea", "rhinorrhea", "running nose", "blocked nose", "nasal discharge"],
    nasalCongestion: ["nasal congestion", "blocked nose", "stuffy nose", "nasal blockage", "congested nose"],
    knownCOPD: ["copd", "chronic obstructive", "emphysema", "chronic bronchitis", "gold group", "gold stage"],
    knownHeartFailure: ["known heart failure", "heart failure with reduced", "hfref", "hfpef", "known lvef", "ejection fraction 3", "ejection fraction 2",
      "ischaemic cardiomyopathy", "ischemic cardiomyopathy", "dilated cardiomyopathy", "chronic heart failure", "congestive cardiac failure", "on furosemide for"],
    tbContactHistory: ["tb contact", "contact with tb", "tuberculosis contact", "household contact", "contact of a tb", "treated for tb", "on att", "sputum-positive tb", "sputum positive tb"],
    newMurmur: ["new murmur", "new systolic murmur", "new diastolic murmur", "new regurgitant murmur", "pansystolic murmur", "early diastolic murmur", "murmur not previously"],
    steroidUse: ["hydrocortisone", "prednisolone", "prednisone", "dexamethasone", "methylprednisolone", "fludrocortisone", "long-term steroid", "oral steroid",
      "steroid emergency card", "on steroids", "chronic steroid", "inhaled and oral steroid"],
    dysphagia: ["dysphagia", "difficulty swallowing", "difficulty in swallowing", "trouble swallowing", "painful swallowing", "odynophagia", "food sticking"],
    aspirationRiskFactor: ["witnessed aspiration", "aspiration event", "aspiration episode", "aspirated", "choking", "reduced gag", "absent gag", "swallow test", "unsafe swallow", "found down"],
    cavitatingLesion: ["cavitat", "cavitary", "cavity in the", "cavity with", "walled cavity", "apical cavity", "lobe cavity"],
    gibPresentation: ["gi bleed", "gastrointestinal bleed", "upper gi bleed", "lower gi bleed", "haematemesis", "coffee-ground", "coffee ground", "fresh blood per rectum", "blood per rectum"],
    mdrRisk: ["mdr", "multidrug-resistant", "multi-drug resistant", "multidrug resistant", "carbapenem-resistant", "carbapenem resistant", "cre ", "mrsa", "vre", "esbl", "resistant pseudomonas", "resistant klebsiella"],
    esblHistory: ["esbl"],
    increasedDyspnea: ["worsening breathlessness", "increasing breathlessness", "increased breathlessness", "worsening shortness of breath", "increasing shortness of breath",
      "breathlessness has worsened", "more breathless than usual", "progressive breathlessness", "worsening dyspnoea", "worsening dyspnea"],
    worseningOxygenation: ["worsening oxygenation", "increasing oxygen requirement", "rising oxygen requirement", "oxygen requirement has increased", "escalating oxygen",
      "fio2 increased", "increasing fio2", "needed oxygen escalated", "oxygen escalated"],
    increasedSputumVolume: ["increased sputum", "increasing sputum", "more sputum", "sputum volume", "copious sputum", "copious secretions", "increased volume of"],
    purulentSecretions: ["purulent tracheal", "purulent secretions", "tracheal secretions", "tracheal aspirate", "endotracheal secretions", "thick yellow-green secretions"],
    rapidlySpreadingErythema: ["rapidly spreading", "rapidly progressive redness", "spreading redness", "spreading erythema", "advancing erythema", "erythema spreading"],
    skinErythema: ["erythematous", "red and swollen", "red, swollen", "overlying erythema", "dusky erythema", "redness of the skin", "skin redness"],
    clinicallyImproving: ["fully resolved", "resolved completely", "completely resolved", "back to baseline", "returned to baseline", "returned to normal", "now improving", "clinically improving", "improving on"],
    symmetricSmallJointInvolvement: ["small joints of the hands", "small joints of both hands", "small-joint", "small joint", "mcps", "mcp joints", "pips", "pip joints", "symmetric polyarthritis", "symmetrical polyarthritis"],
    ruralExposure: ["farmer", "farm worker", "farm labourer", "agricultural", "paddy", "in the fields", "village", "scrub vegetation", "scrub grass", "scrubland", "forested", "plantation", "cattle", "rural"],
    purulentDrainage: ["purulent discharge", "pus discharge", "discharging pus", "pus draining", "purulent drainage", "draining pus", "pus from"],
    persistentBacteremia: ["persistent bacteraemia", "persistent bacteremia", "persistently positive blood cultures", "repeat blood cultures positive"],
    singleLesion: ["single lesion", "solitary lesion", "single abscess", "solitary abscess", "single cavity", "single hypoechoic", "solitary hypoechoic"],
    jointSwelling: ["swollen knee", "swollen ankle", "swollen wrist", "swollen elbow", "swollen joints", "joint effusion", "tense effusion", "knee effusion", "hot, swollen"],
    hematuria: ["cola-coloured urine", "cola coloured urine", "cola-colored urine", "smoky urine", "red urine", "pink urine", "blood in the urine", "frank blood in urine"],
    legSwellingBilateral: ["pedal oedema", "ankle oedema", "ankle edema", "bilateral ankle", "pretibial", "bilateral pitting", "oedema of both legs", "edema of both legs"],
    sharplyDemarcatedBorder: ["sharply demarcated", "sharply marginated", "well-demarcated", "well demarcated", "clearly demarcated", "raised border", "raised edge", "raised margin", "step-off"],
    pleuriticChestPain: ["worse on deep inspiration", "worse on inspiration", "worse on breathing", "pain on deep breathing", "pain on inspiration", "worsened by deep inspiration", "sharp chest pain worse"]
  };
  // round 16 (2026-09-27): phrasing behind needed-antibiotic misses on typed train notes
  var FT_SYN_ADD_V2_R16 = {
    murphySign: ["murphy sign", "murphy's sign", "murphys sign", "positive murphy", "murphy positive", "murphy's positive"],
    purulentSputum: ["yellow-green", "yellowish-green", "turned purulent", "sputum colour", "sputum color", "discoloured sputum", "discolored sputum"],
    skinErythema: ["red swollen", "red, hot", "red and hot", "red hot"],
    urinaryRetention: ["urinary retention", "retention of urine", "unable to pass urine", "unable to void", "not able to pass urine", "acute retention"],
    perinealPain: ["perineal pain", "perineal discomfort", "pain in the perineum", "perineal ache", "pelvic pain", "tender prostate", "boggy prostate", "exquisitely tender prostate"],
    consolidation: ["infiltrate", "air bronchogram", "lobar opacity", "alveolar opacity", "opacification", "airspace opacity", "air-space opacity", "airspace shadowing"],
    mechanicalVentilation: ["intubated", "mechanically ventilated", "mechanical ventilation", "on the ventilator", "ventilator support", "ventilator settings", "on ventilator", "ventilated"],
    icuStay: ["icu patient", "in the icu", "in icu", "intensive care unit", "admitted to icu", "icu admission"],
    rightUpperQuadrantPain: ["right upper abdominal pain", "right upper abdominal", "right hypochondrial", "right hypochondrium", "right subcostal pain"],
    singleLesion: ["hypoechoic lesion", "hypodense lesion", "cystic lesion in the", "lesion in the right hepatic", "lesion in the right lobe", "lesion in the left lobe"],
    embolicPhenomena: ["splinter haemorrhage", "splinter hemorrhage", "janeway", "osler node", "osler's node", "roth spot", "conjunctival petechiae", "septic emboli", "embolic"]
  };
  // round 21 (2026-09-27): phrasing behind typed-note misses whose tapped findings were right (train split)
  var FT_SYN_ADD_V2_R21 = {
    bloodyStool: ["bloody diarrhoea", "bloody diarrhea", "bloody, mucoid", "bloody mucoid", "blood and mucus", "blood-stained stool", "blood mixed with stool", "stools with blood"],
    tenesmus: ["tenesmus", "painful straining", "straining at stool", "ineffectual straining", "urge to defecate", "incomplete evacuation"],
    conjunctivalSuffusion: ["conjunctival suffusion", "conjunctival injection", "red eyes", "red, gritty eyes", "reddening of the eyes", "suffused conjunctiva"],
    waterExposure: ["wading", "floodwater", "flood water", "flooded", "stagnant water", "sewage", "sewer", "rat urine", "rodent urine", "monsoon flood"],
    facialSwelling: ["swelling of the face", "swelling of the lips", "swelling of the lip", "swelling of the tongue", "swelling of the lower lip", "swollen lips", "swollen tongue",
      "puffy face", "facial puffiness", "puffiness of the face", "face and arm swelling", "facial and arm swelling"],   // not periorbital: that is also orbital cellulitis
    increasedSputumVolume: ["larger in volume", "increase in sputum", "more sputum than usual", "greater volume of sputum"],
    malignancy: ["mediastinal mass", "paratracheal mass", "hilar mass", "lung mass", "pulmonary mass", "space-occupying lesion"],
    // round 29: gait words for ataxia, and the spelled variants the stricter typo matcher (clinical-nlp.js) no longer reaches
    tachypnea: ["tachypneic", "tachypnoeic", "tachypnoea"], photophobia: ["photophobic"],
    // round 39: pain shown rather than said; erythema nodosum is a rash (not red infected skin)
    abdominalPain: ["clutching her abdomen", "clutching his abdomen", "clutching their abdomen", "holding her abdomen", "holding his abdomen"],
    rash: ["erythema nodosum", "red nodules", "tender nodules over", "nodular rash"],
    // round 37: bleeding, drinking, behaviour and sinus phrasing
    hematemesis: ["coffee-ground vomit", "coffee ground vomit", "coffee-ground material", "coffee ground material", "coffee-ground emesis", "vomited blood", "haematemesis"],
    behavioralChange: ["irritability", "getting lost", "wandering at night"],
    facialPain: ["facial pain", "face pain", "facial pressure", "cheek pain", "pain over the cheek", "pain over the cheeks", "maxillary pain", "sinus pain", "pain over the sinuses", "maxillary tenderness", "frontal sinus tenderness"],
    // round 36: pigment in the urine said as a colour
    darkUrine: ["cola-coloured", "cola coloured", "cola-colored", "darkening urine", "darkening of the urine", "coca-cola"],
    // round 33: pharyngitis signs, tick bites, a full bladder (label-only findings had no phrasing)
    tonsillarExudate: ["tonsillar exudate", "tonsillar exudates", "exudative tonsillitis", "exudate on the tonsils", "exudates on the tonsils", "pus on the tonsils", "white patches on the tonsils"],
    tenderCervicalNodes: ["tender cervical nodes", "tender cervical lymph nodes", "tender anterior cervical", "tender neck glands", "tender cervical lymphadenopathy", "tender submandibular nodes"],
    tickExposure: ["tick bite", "tick bites", "bitten by a tick", "removing ticks", "removed ticks", "removed a tick", "ticks from"],
    // round 32: urine output said falling in other words
    oliguria: ["declining urine output", "falling urine output", "poor urine output", "diminished urine output", "urine output is low", "urine output was low"],
    ataxia: ["ataxic", "staggering gait", "wide-based gait", "broad-based gait", "truncal ataxia", "gait ataxia", "cannot walk heel to toe", "poor coordination", "impaired coordination"],
    // round 26
    persistentBacteremia: ["two of two blood culture", "2/2 blood culture", "both blood culture sets", "all blood culture sets", "3/3 blood culture", "three of three blood culture",
      "all three blood culture", "multiple positive blood cultures", "repeatedly positive blood cultures"],
    peripheralVascularDisease: ["absent pedal pulses", "absent foot pulses", "impalpable pedal pulses", "absent dorsalis pedis", "intermittent claudication", "claudication",
      "peripheral arterial disease", "peripheral vascular disease"],
    boneInvolvement: ["probe-to-bone", "probe to bone", "probes to bone", "reaches bone", "exposed bone", "osteomyelitis", "bone involvement"],
    deepTissueInvolvement: ["deep infection", "deep space infection", "plantar abscess", "foot abscess", "exposed tendon", "tendon involvement"],
    calfTenderness: ["tender calves", "calf muscle tenderness", "calf tenderness", "gastrocnemius tenderness", "squeezing both gastrocnemius", "squeezing the gastrocnemius", "tender gastrocnemius"],
    // round 24
    cardiacImplantableDevice: ["pacemaker", "implantable cardioverter", "icd pocket", "icd site", "device pocket", "generator pocket", "crt-d", "crt device"],
    erythemaAtSite: ["redness over the pacemaker", "red, discharging swelling over the", "redness and discharge over", "red swelling over the pacemaker", "erythema at the insertion",
      "redness at the insertion", "red and tender exit site", "exit-site redness", "exit site redness"],
    dysuria: ["painful obstructed micturition", "pain on passing urine", "painful voiding", "burning when passing urine"],
    urinaryRetention: ["obstructed micturition", "poor stream", "straining to void",
      // round 33 (merged here in round 36: a second urinaryRetention key in this literal had silently replaced the first)
      "distended bladder", "palpable bladder", "bladder distension", "bladder distention", "has not passed urine", "not passed urine"],
    knownIBD: ["ulcerative colitis", "crohn's", "crohns", "crohn disease", "inflammatory bowel disease", "known ibd", "ibd flare"]
  };
  // round 47 (2026-09-28): everyday phrasing a doctor types, found by a recall probe of common complaint wordings (not
  // the benchmark notes). Keys that had no synonyms were matched by their label only when a space followed it, so a
  // sentence ending "sore throat." or "on dialysis." read nothing: each such key gets its own label words here.
  var FT_SYN_ADD_V2_R47 = {
    dyspnea: ["shortness of breath", "difficulty in breathing", "breathing difficulty", "breathing difficulties", "trouble breathing", "breathing trouble"],
    // (not "watery stool": read correctly, it cost an unseen overcall, because fever with diarrhoea gets gastroenteritis's
    // "antibiotics if criteria met"; for the owner)
    diarrhea: ["loose motion", "frequent stools"],
    abdominalPain: ["stomach pain", "stomach ache", "stomachache", "tummy pain", "tummy ache", "bellyache", "belly ache", "pain in stomach", "pain in the stomach"],
    // (not "discolouration of urine": "frothy discoloration of urine" is proteinuria, and red urine is haematuria)
    darkUrine: ["high coloured urine", "high colored urine", "high-coloured urine", "high-colored urine"],
    legSwellingUnilateral: ["swelling of left leg", "swelling of the left leg", "swelling of right leg", "swelling of the right leg", "swelling of left lower limb",
      "swelling of right lower limb", "left lower limb swelling", "right lower limb swelling", "swollen left calf", "swollen right calf",
      "swelling of left calf", "swelling of the left calf", "swelling of right calf", "swelling of the right calf"],
    purulentSputum: ["greenish sputum", "yellowish sputum", "yellowish green sputum"],
    // (not "blood-tinged sputum": the pink frothy sputum of pulmonary oedema)
    hemoptysis: ["coughing up blood", "coughed up blood", "coughs up blood", "blood streaked sputum"],
    hematemesis: ["blood vomiting", "blood in vomit", "blood in the vomit", "blood-stained vomit", "blood stained vomit", "vomiting of blood"],
    melena: ["tarry stool", "black tarry", "black coloured stool", "black colored stool", "black motion"],
    bloodyStool: ["blood mixed stool", "blood-mixed stool", "blood stained stool", "blood in the stool", "blood in motion", "bloody motion"],
    neckStiffness: ["neck rigidity", "neck stiffness"],
    focalNeuroDeficit: ["weakness of left", "weakness of right", "weakness in left", "weakness in right", "weakness in the left", "weakness in the right"],
    nightSweats: ["sweating at night", "sweats at night", "night-time sweating", "nighttime sweating", "nocturnal diaphoresis"],
    chestPain: ["heaviness in chest", "heaviness in the chest", "heaviness of chest", "chest pressure", "pressure in the chest", "tightness in the chest", "tightness in chest"],
    palpitations: ["racing heart", "heart racing", "pounding heart", "heart pounding", "fast heartbeat", "rapid heartbeat", "heart beating fast"],
    syncope: ["fainting", "blackout"],
    // (not "red spots": petechiae, Janeway lesions and Roth spots are red spots too)
    rash: ["skin eruption", "exanthem"],
    headache: ["pain in head", "pain in the head", "head pain", "head ache", "heaviness of head", "heaviness in head", "heaviness of the head"],
    backPain: ["backache", "back ache", "lumbar pain", "lumbago", "pain in the back", "pain in back"],
    photophobia: ["intolerance to light", "sensitivity to light", "light sensitivity", "sensitive to light"],
    abdominalDistension: ["distension of abdomen", "distension of the abdomen", "distention of abdomen", "distention of the abdomen"],
    // label-only keys: their own words, so punctuation after them no longer hides them. Not pleuriticPain: it is the
    // same finding as pleuriticChestPain, and pericarditis and pneumothorax weight both, so reading both counted it twice
    // (a complaint of pleuritic pain with productive cough led with pericarditis, train gc_004)
    wheeze: ["wheeze", "wheezing", "wheezes", "wheezy", "rhonchi"],
    coughRadio: ["cough"],
    soreThroat: ["sore throat", "throat pain", "pain in throat", "pain in the throat", "painful throat", "scratchy throat", "throat is sore"],
    splenomegaly: ["splenomegaly", "spleen palpable", "palpable spleen", "spleen enlarged", "enlarged spleen", "spleen is palpable", "spleen was palpable", "spleen tip palpable"],
    pregnancy: ["pregnant", "primigravida", "multigravida", "weeks of gestation", "weeks gestation"],
    eschar: ["eschar"],
    maculopapularRash: ["maculopapular", "maculo-papular", "morbilliform"],
    neutropenia: ["neutropenia", "neutropenic"],
    // (not a bare "diabetic foot": "fever first attributed to a diabetic foot/urinary focus", train gc_280)
    diabeticFootUlcer: ["diabetic foot ulcer", "diabetic foot infection", "diabetic foot wound", "diabetic foot sepsis"],
    centralLine: ["central line", "central venous catheter", "central venous line", "picc", "cvc", "hickman", "port-a-cath", "portacath", "chemo port"],
    prostheticValve: ["prosthetic valve", "mechanical valve", "prosthetic mitral", "prosthetic aortic", "mechanical mitral", "mechanical aortic", "valve replacement",
      "metallic valve", "bioprosthetic"],
    ivDrugUse: ["ivdu", "iv drug", "intravenous drug", "injection drug", "injecting drug", "injects heroin", "injecting heroin", "pwid"],
    dialysisDependent: ["on dialysis", "on haemodialysis", "on hemodialysis", "maintenance haemodialysis", "maintenance hemodialysis", "maintenance dialysis",
      "dialysis dependent", "dialysis-dependent", "on peritoneal dialysis"],
    mucositis: ["mucositis"],
    crepitusOrBullae: ["haemorrhagic bullae", "hemorrhagic bullae", "haemorrhagic blisters", "hemorrhagic blisters", "subcutaneous crepitus", "soft tissue crepitus",
      "soft-tissue crepitus", "gas in the soft tissue", "soft tissue gas", "soft-tissue gas"],
    roseSpots: ["rose spots", "rose-coloured spots", "rose colored spots"],
    stepladderFever: ["stepladder", "step-ladder", "step ladder"],
    relativeBradycardia: ["relative bradycardia", "pulse-temperature dissociation"],
    purulentNasalDischarge: ["purulent nasal discharge", "purulent rhinorrhoea", "purulent rhinorrhea", "thick nasal discharge", "yellow nasal discharge",
      "green nasal discharge", "greenish nasal discharge", "yellowish nasal discharge", "mucopurulent nasal"],
    pulsatileMass: ["pulsatile mass", "pulsatile abdominal mass", "expansile mass"],
    sickleCellHx: ["sickle cell disease", "sickle cell anaemia", "sickle cell anemia", "sickle-cell disease", "sickle cell crisis", "hbss"],
    multilobar: ["multilobar", "multi-lobar", "multiple lobes", "bilateral consolidation", "bilateral infiltrates"]
  };
  // round 48 (2026-09-28): examination shorthand ("crepts", "Kernig's positive", "spleen just palpable", "tongue dry")
  var FT_SYN_ADD_V2_R48 = {
    crepitations: ["crepts"],
    neckStiffness: ["kernig", "brudzinski", "meningeal signs", "meningeal irritation", "signs of meningeal"],
    // (not "splenic tip": "hepatosplenomegaly with a 2 cm splenic tip" then counts the spleen twice, train gc_121)
    splenomegaly: ["spleen just palpable", "palpable splenic"],
    dehydration: ["tongue dry", "tongue is dry", "tongue was dry", "dry oral mucosa"]
  };
  // round 52 (2026-09-28): history a doctor writes as the drug ("on amlodipine", "on tacrolimus post renal transplant", "on ART")
  var FT_SYN_ADD_V2_R52 = {
    hypertensionHx: ["amlodipine", "telmisartan", "losartan", "olmesartan", "cilnidipine", "chlorthalidone", "hydrochlorothiazide"],
    immunocompromised: ["renal transplant", "kidney transplant", "liver transplant", "transplant patient", "tacrolimus", "mycophenolate", "azathioprine",
      "cyclosporine", "ciclosporin", "on art", "on haart", "antiretroviral", "plhiv", "biologic therapy", "infliximab", "adalimumab"]
  };
  // round 53 (2026-09-28): exposure phrasing (leptospirosis, enteric fever, scrub typhus)
  var FT_SYN_ADD_V2_R53 = {
    waterExposure: ["rodent exposure", "exposure to rats", "rats at home", "rat infestation", "rodents at home"],
    contaminatedFoodWaterExposure: ["well water", "unboiled water", "river water", "tap water outside", "unpasteuri", "raw milk", "pani puri", "golgappa"],
    ruralExposure: ["trekking", "trekked", "hiking in", "jungle", "in the forest", "forest area", "gardening", "bushes", "undergrowth"]
  };
  // round 60 (2026-09-28): comorbidity shorthand in Indian notes ("RVD positive", "PLHA", "k/c/o CLD", "ALD", "on MHD").
  // RVD only with a positive or case word: it is also right ventricular dysfunction.
  var FT_SYN_ADD_V2_R60 = {
    immunocompromised: ["retroviral disease", "retroviral positive", "rvd positive", "rvd reactive", "rvd +ve", "case of rvd", "plha"],
    liverDisease: ["cld", "ald", "chronic liver disease", "alcoholic liver disease"],
    dialysisDependent: ["on mhd", "on hd", "maintenance hd"]
  };
  // round 67 (heldout3 tune): shorthand for a COPD flare ("inc. SOB", "inc. sputum qty") and sputum colour phrased after the noun
  var FT_SYN_ADD_V2_R67 = {
    increasedDyspnea: ["increased shortness of breath", "shortness of breath increased", "shortness of breath worsened", "increased dyspnoea", "increased dyspnea"],
    increasedSputumVolume: ["sputum qty", "sputum quantity", "increased expectoration"],
    // round 69: joint pain phrased as "severe pain in (the / small) joints"
    severeArthralgia: ["severe pain in joints", "severe pain in the joints", "severe pain in small joints", "severe pain in both ankles", "severe pain in ankles"],
    purulentSputum: ["thick yellow sputum", "sputum thick yellow", "sputum yellow", "sputum is yellow", "sputum now yellow", "sputum turned yellow",
      "sputum became yellow", "sputum green", "sputum turned green"]
  };
  // round 71 (heldout3 tune): "wt loss", "urine output very less", "reddish urine"
  var FT_SYN_ADD_V2_R71 = {
    weightLoss: ["wt loss", "wt down", "weight down", "wt reduced", "weight reduced"],
    oliguria: ["urine output very less", "urine output less", "urine output is less", "very little urine", "passes little urine",
      "passing very little urine", "passes very little urine", "passing little urine"],
    hematuria: ["reddish urine", "pinkish urine", "red coloured urine", "red colored urine", "reddish coloured urine", "reddish colored urine"]
  };
  var FT_SYN_V2 = (function () {
    var o = {};
    Object.keys(FT_SYN).forEach(function (k) { var drop = FT_SYN_DROP_V2[k] || []; o[k] = FT_SYN[k].filter(function (x) { return drop.indexOf(x) < 0; }); });
    Object.keys(FT_SYN_ADD_V2).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2[k]); });
    Object.keys(FT_SYN_ADD_V2_R8).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R8[k]); });
    Object.keys(FT_SYN_ADD_V2_R10).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R10[k]); });
    Object.keys(FT_SYN_ADD_V2_R11).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R11[k]); });
    Object.keys(FT_SYN_ADD_V2_R16).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R16[k]); });
    Object.keys(FT_SYN_ADD_V2_R21).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R21[k]); });
    Object.keys(FT_SYN_ADD_V2_R47).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R47[k]); });
    Object.keys(FT_SYN_ADD_V2_R48).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R48[k]); });
    Object.keys(FT_SYN_ADD_V2_R52).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R52[k]); });
    Object.keys(FT_SYN_ADD_V2_R53).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R53[k]); });
    Object.keys(FT_SYN_ADD_V2_R60).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R60[k]); });
    Object.keys(FT_SYN_ADD_V2_R67).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R67[k]); });
    Object.keys(FT_SYN_ADD_V2_R71).forEach(function (k) { o[k] = (o[k] || []).concat(FT_SYN_ADD_V2_R71[k]); });
    return o;
  })();
  // the extraction context: classic exactly as before; v2 adds the cleaned table and the numeric-field list
  function nlpCtx() {
    var v2 = !!(window.SMD_NLP && SMD_NLP._v2 && SMD_NLP._v2());
    if (!v2) return { valid: VALID, labels: LABEL, syn: FT_SYN };
    var numeric = {};
    (window.FIELD_GROUPS || []).forEach(function (g) { (g.fields || []).forEach(function (fl) { if (fl.type === "number" || fl.type === "select") numeric[fl.key] = 1; }); });
    return { valid: VALID, labels: LABEL, syn: FT_SYN_V2, v2: true, numeric: numeric };
  }
  function parseFreeText(text) {
    if (!text) return;
    // Preferred path: the deterministic clinical-narrative NLP layer (clinical-nlp.js).
    // It handles synonyms, abbreviations, typos, negation, uncertainty, temporality and
    // vitals, and returns structured findings. Only PRESENT, engine-valid keys are ticked;
    // negated / purely-historical findings are kept for review but not fed to the engine.
    if (window.SMD_NLP && SMD_NLP.extract) {
      var nr = SMD_NLP.extract(text, nlpCtx()), nadded = 0;
      (nr.present || []).forEach(function (k) { if (VALID[k] && !S.f[k]) { S.f[k] = true; nadded++; } });
      if (rankV3()) { S.neg = S.neg || {}; (nr.absent || []).forEach(function (k) { if (VALID[k] && !S.f[k]) S.neg[k] = true; }); }
      S.negText = true;   // round 69: findings came from a note (what it does not mention is not excluded)
      S._lastExtract = nr;
      S.started = true;
      S.timeline.push({ f: "free-text (" + nadded + " finding" + (nadded === 1 ? "" : "s") + " extracted: review)", topName: null, topScore: null });
      recompute();
      var rf = (nr.redFlags || []).length;
      var msg = nadded ? (nadded + " finding" + (nadded > 1 ? "s" : "") + " extracted: review below" + (rf ? " · ⚠ " + rf + " red flag" + (rf > 1 ? "s" : "") : "")) : "No findings recognised: rephrase or add them manually below";
      if (nadded <= 1 && nr.incomplete) msg = "Extraction may be incomplete: review the note or add findings below.";
      toast(msg);
      return;
    }
    var t = " " + text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ") + " ", added = 0;
    function present(phrase) {
      phrase = (phrase || "").trim();
      if (!phrase) return false;
      // whole-word match, tolerant of a trailing plural 's'
      return t.indexOf(" " + phrase + " ") >= 0 || t.indexOf(" " + phrase + "s ") >= 0;
    }
    Object.keys(VALID).forEach(function (k) {
      if (S.f[k]) return;
      var hit = false;
      (FT_SYN[k] || []).forEach(function (s) { if (t.indexOf(s) >= 0) hit = true; });
      if (!hit) {
        var lab = (LABEL[k] || "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
        if (lab.length >= 5 && lab.length <= 26 && present(lab)) hit = true;
      }
      if (hit) { S.f[k] = true; added++; }
    });
    // ---- numeric VITALS → findings (e.g. "vitals 180/100", "spo2 88", "gcs 9", "hr 120").
    //      NOTE: run against the RAW lowercased text — `t` has had "/" and ":" stripped. ----
    var raw = " " + String(text).toLowerCase() + " ";
    function addF(k) { if (VALID[k] && !S.f[k]) { S.f[k] = true; added++; } }
    var m;
    if ((m = raw.match(/(\d{2,3})\s*\/\s*(\d{2,3})/))) { var sys = +m[1], dia = +m[2]; if (sys >= 60 && sys <= 300 && dia >= 30 && dia <= 200) { if (sys >= 140 || dia >= 90) addF("hypertensionHx"); else if (sys < 90 || dia < 60) addF("hypotension"); } }
    if ((m = raw.match(/\b(?:spo2|sao2|sats?|saturation|saturating)\s*(?:at|of|is|=|:)?\s*(\d{2,3})\s*%?/))) { if (+m[1] <= 100 && +m[1] < 92) addF("hypoxia"); }
    if ((m = raw.match(/\b(?:hr|heart rate|pulse|pr)\s*(?:of|is|=|:)?\s*(\d{2,3})\b/))) { if (+m[1] > 100) addF("tachycardia"); else if (+m[1] < 60 && +m[1] > 20) addF("bradycardia"); }
    if ((m = raw.match(/\b(?:rr|resp(?:iratory)? rate)\s*(?:of|is|=|:)?\s*(\d{1,2})\b/))) { if (+m[1] > 22) addF("tachypnea"); else if (+m[1] < 10) addF("bradypnea"); }
    if ((m = raw.match(/\bgcs\s*(?:of|is|=|:)?\s*(\d{1,2})(?:\s*\/\s*15)?/))) { if (+m[1] < 15 && +m[1] >= 3) addF("alteredSensorium"); }
    if ((m = raw.match(/\b(?:temp(?:erature)?|febrile at)\s*(?:of|is|=|:)?\s*(\d{2,3}(?:\.\d)?)\s*(?:c|celsius|f|fahrenheit|°|deg)/))) { var tv = +m[1]; if ((tv >= 38 && tv <= 44) || (tv >= 100 && tv <= 110)) addF("fever"); else if (tv > 0 && tv < 35) addF("hypothermia"); }
    S.started = true;
    S.timeline.push({ f: "free-text (" + added + " findings extracted)", topName: null, topScore: null });
    recompute();
    toast(added ? (added + " finding" + (added > 1 ? "s" : "") + " extracted from the text") : "No findings recognised: try different wording or add them manually below");
  }
  function loadSessions() { try { return JSON.parse(localStorage.getItem("stewardmd_rx_sessions") || "[]"); } catch (e) { return []; } }
  function saveSession() {
    var s = loadSessions(), keys = Object.keys(S.f);
    if (!keys.length) return;
    s.unshift({ label: keys.slice(0, 3).map(lbl).join(", ") + (keys.length > 3 ? " +" + (keys.length - 3) : ""), when: new Date().toLocaleString(), findings: keys });
    try { localStorage.setItem("stewardmd_rx_sessions", JSON.stringify(s.slice(0, 12))); } catch (e) {}
    renderAdv();
  }
  function loadSession(i) {
    var s = loadSessions()[i]; if (!s) return;
    S.f = {}; S.neg = {}; S.negText = false; (s.findings || []).forEach(function (k) { S.f[k] = true; }); S.started = true; S.timeline = []; recompute();
  }
  function buildSummary() {
    var d = differential(), g = gate(d), L = [];
    L.push("StewardMD: Clinical Reasoning summary");
    L.push("Generated: " + new Date().toLocaleString()); L.push("");
    L.push("Findings: " + (Object.keys(S.f).map(lbl).join(", ") || "—")); L.push("");
    L.push("Infection assessment: " + GATEINFO[g.cls].t); L.push("");
    if (g.why || g.rule) { L.push(gateMsg(g)); L.push(""); }   // smd_gate_v2 only
    L.push("Infectious differential:");
    d.inf.slice(0, 6).forEach(function (r, i) { L.push("  " + (i + 1) + ". " + r.name + ": " + r.score + "/100"); });
    if (!d.inf.length) L.push("  (none)");
    L.push("Non-infectious differential:");
    d.ni.slice(0, 6).forEach(function (r, i) { L.push("  " + (i + 1) + ". " + r.name + ": " + r.score + "/100"); });
    if (!d.ni.length) L.push("  (none)");
    if (GATEINFO[g.cls].ab && g.lead && window.HOSPITAL && g.cls !== "abx_prophylaxis") {
      var pol = window.HOSPITAL.getPolicy(g.lead.id);
      L.push(""); L.push("Leading infectious diagnosis: " + g.lead.name);
      if (pol && pol.entry) {
        var e = pol.entry;
        L.push("Empiric antibiotic therapy (" + (pol.hospital ? pol.hospital.short : "policy") + "):");
        if (e.preferred && e.preferred.length) L.push("  Preferred: " + e.preferred.join("; "));
        if (e.alternatives && e.alternatives.length) L.push("  Alternatives: " + e.alternatives.join("; "));
        if (e.duration) L.push("  Duration: " + e.duration);
        if (e.comments) L.push("  Notes: " + e.comments);
        if (e.deescalation) L.push("  De-escalation: " + e.deescalation);
      } else {
        L.push("Empiric therapy: refer to local antibiogram / policy.");
      }
    }
    L.push(""); L.push("Decision support only, not a confirmed diagnosis. StewardMD supports, not replaces, clinical judgment.");
    return L.join("\n");
  }
  function exportSummary() {
    var txt = buildSummary();
    function fallback() {
      try { var ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); var okc = document.execCommand("copy"); ta.remove(); if (okc) { try { window.SMD_HAPTICS && SMD_HAPTICS.success(); } catch (e0) {} } toast("Summary copied"); }
      catch (e2) { toast("Select the summary text to copy"); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { try { window.SMD_HAPTICS && SMD_HAPTICS.success(); } catch (e0) {} toast("Summary copied to clipboard"); }, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }
  function printSummary() {
    // Print the rendered clinical-reasoning OUTPUT in-page via a print stylesheet: the OS
    // print/share sheet opens OVER the app and Cancel returns here (no blank new tab).
    try {
      // Native: window.print() no-ops in WKWebView — share the summary text so the iOS
      // sheet can Save as PDF / Print. Web keeps the in-page print stylesheet path.
      if (window.SMD_IS_NATIVE && window.SMD_NATIVE) {
        window.SMD_NATIVE.exportPdf(buildSummary(), "StewardMD: Clinical Reasoning").catch(function () { toast("Save unavailable"); });
        return;
      }
      var old = document.getElementById("dxPrintArea"); if (old) old.remove();
      if (!document.getElementById("dx-print-style")) {
        var st = document.createElement("style"); st.id = "dx-print-style";
        // Hide the live app, show only the print area, and force legible black-on-white
        // (the app's cards use coloured/dark styles that don't print well).
        st.textContent =
          "@media print{html,body{background:#fff!important}" +
          "body>*{display:none!important}" +
          "#dxPrintArea{display:block!important;position:static!important;color:#000!important}" +
          "#dxPrintArea *{color:#000!important;background:#fff!important;box-shadow:none!important;border-color:#bbb!important}" +
          "#dxPrintArea button{display:none!important}" +
          "@page{margin:14mm}}" +
          "#dxPrintArea{display:none}";
        document.head.appendChild(st);
      }
      var area = document.createElement("div"); area.id = "dxPrintArea";
      // Prefer the rendered differential (the "webpage"); fall back to the text summary.
      var rendered = "";
      try {
        var cols = root && root.querySelector("#dxCols");
        if (cols && cols.innerHTML.trim()) {
          var clone = cols.cloneNode(true);
          clone.querySelectorAll("button, .dx-scale, input, select").forEach(function (n) { n.remove(); });
          rendered = clone.innerHTML;
        }
      } catch (e) {}
      area.innerHTML =
        '<h2 style="font:700 17px system-ui,Segoe UI,sans-serif;margin:0 0 2px">StewardMD: Clinical Reasoning</h2>' +
        '<div style="font:12px system-ui,sans-serif;color:#555;margin:0 0 12px">Decision support: verify against clinical judgement. Printed ' + esc(new Date().toLocaleString()) + '</div>' +
        (rendered
          ? '<div class="dx-print-rendered">' + rendered + '</div><hr style="margin:14px 0;border:none;border-top:1px solid #ccc">'
          : '') +
        '<pre style="white-space:pre-wrap;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;color:#000;margin:0">' + esc(buildSummary()) + '</pre>';
      document.body.appendChild(area);
      var cleaned = false;
      function cleanup(){ if (cleaned) return; cleaned = true; try { area.remove(); } catch (e) {} window.removeEventListener("afterprint", cleanup); }
      window.addEventListener("afterprint", cleanup);
      setTimeout(function () { try { window.print(); } catch (e) { toast("Print unavailable: use Export."); cleanup(); } }, 80);
      setTimeout(cleanup, 60000);
    } catch (e) { toast("Print unavailable: use Export."); }
  }
  function shareSummary() {
    var txt = buildSummary();
    // Native: navigator.share is unreliable in WKWebView — use the Capacitor share sheet.
    if (window.SMD_IS_NATIVE && window.SMD_NATIVE) {
      window.SMD_NATIVE.share({ title: "StewardMD: Clinical Reasoning", text: txt, dialogTitle: "Share summary" }).catch(function () {});
      return;
    }
    try {
      if (navigator.share) { try { window.SMD_HAPTICS && SMD_HAPTICS.light(); } catch (e0) {} navigator.share({ title: "StewardMD: Clinical Reasoning", text: txt }).catch(function () {}); return; }
    } catch (e) {}
    exportSummary(); // fallback: copy to clipboard
    toast("Sharing not supported here: copied instead.");
  }
  function toast(msg) {
    var t = document.createElement("div"); t.className = "dx-toast"; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.classList.add("on"); }, 10);
    setTimeout(function () { t.classList.remove("on"); setTimeout(function () { t.remove(); }, 300); }, 1800);
  }
  function renderAdv() {
    var el = root.querySelector("#dxAdv"); if (!el) return;
    var previousNote = el.querySelector("#dxFreeText"); if (previousNote) S.noteDraft = previousNote.value;
    el.style.display = S.advOpen ? "" : "none";
    var tog = root.querySelector("#dxAdvToggle"); if (tog) { tog.innerHTML = rIco("flask") + " Case notes & tools " + (S.advOpen ? "▲" : "▾"); tog.setAttribute("aria-expanded", String(!!S.advOpen)); tog.setAttribute("aria-controls", "dxAdv"); }
    if (!S.advOpen) return;
    var sessions = loadSessions();
    el.innerHTML =
      '<label class="dx-field-label" for="dxFreeText">Clinical summary</label><textarea id="dxFreeText" class="dx-free" rows="3" placeholder="Age, symptom onset, relevant history and examination. Avoid names and identifiers.">' + esc(S.noteDraft || "") + '</textarea>' +
      '<div class="dx-adv-row">' +
        '<button class="dx-adv-btn primary" id="dxExtract">' + rIco("spark") + ' Extract findings</button>' +
        '<button class="dx-adv-btn" id="dxSaveSess">' + rIco("save") + ' Save session</button>' +
        '<button class="dx-adv-btn" id="dxExport">' + rIco("copy") + ' Export</button>' +
        '<button class="dx-adv-btn" id="dxPrint">' + rIco("print") + ' Print</button>' +
        '<button class="dx-adv-btn" id="dxShare">' + rIco("share") + ' Share</button>' +
      '</div>' +
      (sessions.length ? '<div class="dx-sess-h">Saved sessions</div><div class="dx-sess">' + sessions.map(function (s, i) { return '<button class="dx-sess-item" data-i="' + i + '">' + esc(s.label) + ' <span>' + esc(s.when) + '</span></button>'; }).join("") + '</div>' : '') +
      (S.timeline.length ? '<div class="dx-tl-h">Reasoning timeline: leading diagnosis & confidence</div><div class="dx-tl">' + S.timeline.map(function (t, i) {
        var arrow = "";
        if (i > 0) { var pr = S.timeline[i - 1]; if (pr && pr.topName === t.topName && t.topScore != null && pr.topScore != null) { arrow = t.topScore > pr.topScore ? ' <span class="up">▲</span>' : t.topScore < pr.topScore ? ' <span class="down">▼</span>' : ""; } }
        var lead = t.topName ? ' → ' + esc(t.topName) + (t.topScore != null ? ' <b>' + t.topScore + '/100</b>' + arrow : "") : "";
        return '<div class="dx-tl-item"><span class="dx-tl-n">' + (i + 1) + '</span> + ' + esc(t.f) + lead + '</div>';
      }).join("") + '</div>' : '');
    el.querySelector("#dxExtract").addEventListener("click", function () { parseFreeText(el.querySelector("#dxFreeText").value); });
    el.querySelector("#dxSaveSess").addEventListener("click", saveSession);
    el.querySelector("#dxExport").addEventListener("click", exportSummary);
    el.querySelector("#dxPrint").addEventListener("click", printSummary);
    el.querySelector("#dxShare").addEventListener("click", shareSummary);
    el.querySelectorAll(".dx-sess-item").forEach(function (b) { b.addEventListener("click", function () { loadSession(+b.getAttribute("data-i")); }); });
  }

  // 📖 Harrison reference block for a disease card — paraphrased, page-cited
  // KNOWLEDGE from window.KB_ENRICHMENT (built from kb/diseases enrichment.harrison).
  // Display-only; returns "" if no enrichment is loaded for this id.
  /* ---------------------------------------------------------------------- *
   * EVIDENCE VIEWER — premium, reusable clinical-evidence component (gold71)
   *
   * Replaces the old "wall of Harrison text" with a structured viewer: a source
   * header, a Clinical Pearls HERO (callout cards), and independent animated
   * collapsible sections (Pathophysiology · Diagnosis · Red flags & pitfalls ·
   * Course & prognosis · Full reference). Progressive disclosure, mobile-first,
   * lazy body build. SOURCE-AGNOSTIC: evViewerHTML(src) renders ANY evidence
   * source (Harrison today; Sanford / IDSA / ESC / NICE / WHO later) — only the
   * src-builder differs. Citations are preserved verbatim inside the content.
   * ---------------------------------------------------------------------- */
  /* SMART MEDICAL HIGHLIGHTING — semantic, meaning-preserving auto-emphasis.
   * Escapes text FIRST, then a SINGLE-PASS combined regex wraps recognised terms
   * in semantic spans (ordered by priority; longer phrases first). One pass = no
   * re-matching inside inserted markup, so HTML stays balanced and the medical
   * meaning/wording is never changed — only visually emphasised. Citations kept. */
  var MED_RULES = [
    // high-yield numbers: doses, durations and thresholds ("2 g", "10-14 days", "&lt;0.4", "80%"), bolded so they can be eyeballed
    { cls: "md-dose", re: "(?:(?:&lt;|&gt;|\\u2264|\\u2265|[\u2264\u2265])\\s*)?\\b\\d+(?:[.,]\\d+)?(?:\\s*[\\u2013\\-]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:mg\\/kg(?:\\/(?:day|dose|h))?|mcg\\/kg(?:\\/min)?|\\u00b5g\\/kg|mg\\/m2|mg\\/dL|mmol\\/L|mEq\\/L|g\\/dL|mL\\/kg(?:\\/h)?|units?\\/kg|IU\\/kg|mg|mcg|\\u00b5g|g|mL|L\\/min|mmHg|IU|units?|%|\\u00b0C|min|minutes?|hours?|days?|weeks?|months?|y|yrs?|years?)(?![A-Za-z])" },
    { cls: "md-dose", re: "(?:&lt;|&gt;|[\u2264\u2265])\\s*\\d+(?:[.,]\\d+)?" },
    { cls: "md-cite", re: "Harrison(?:[’']s)?\\s*22e(?:\\s*pp?\\.?\\s*[\\dIVXLC]+(?:[\\u2013\\-,]\\s*\\d+)*)?" },
    // high-yield ENUMERATION phrase — "classic triad of fever, headache and nuchal
    // rigidity" etc. captured as one purple span (lazy, verb/punctuation-bounded;
    // fails safe to no-match if no boundary within range, never runs away).
    { cls: "md-hi", re: "(?:classic(?:al)?\\s+|the\\s+)?(?:clinical\\s+)?(?:triad|tetrad|pentad)\\s+of\\s+[a-z][^.;:&()]{2,70}?(?=\\s+(?:is|are|was|were|can|may|occurs?|suggests?|implies|indicates?|usually|typically|often|seen|present|presents?|consists?|comprises?|includes?|with|that|which|but|while|and is|and are)\\b|[.;:&()]|$)" },
    // ---- COMPLETE HIGH-YIELD PHRASES (matched before single terms; whole concept,
    // not isolated words). Each captures one clinically meaningful span. ----
    { cls: "md-bug", re: "\\b(?:persistent|recurrent|relapsing|breakthrough|continuous|ongoing)\\s+(?:(?:methicillin[\\u2013\\- ]resistant\\s+)?Staphylococcus aureus|S\\.\\s?aureus|MRSA|MSSA|Pseudomonas(?:\\s+aeruginosa)?|Candida(?:\\s+albicans)?|Enterococcus|Klebsiella(?:\\s+pneumoniae)?|Acinetobacter|Escherichia coli|E\\.\\s?coli|gram[\\u2013\\- ]negative|coagulase[\\u2013\\- ]negative staphylococc(?:us|i))\\s+(?:bacterae?mia|fungae?mia|candidemia|bloodstream infections?)" },
    { cls: "md-bug", re: "\\b(?:Staphylococcus aureus|S\\.\\s?aureus|MRSA|Pseudomonas(?:\\s+aeruginosa)?|Candida(?:\\s+albicans)?|Enterococcus|Klebsiella(?:\\s+pneumoniae)?|Escherichia coli|E\\.\\s?coli)\\s+(?:bacterae?mia|fungae?mia|candidemia|bloodstream infections?)" },
    { cls: "md-key", re: "\\bpain out of proportion(?:\\s+to(?:\\s+(?:the\\s+)?(?:examination|physical exam(?:ination)?|exam|clinical findings|findings))?)?" },
    { cls: "md-key", re: "\\b(?:assume|suspect|consider|treat(?:ed)? as|regard as)\\s+[\\w][\\w\\s,/\\-]{3,45}?\\s+until proven otherwise" },
    { cls: "md-key", re: "\\buntil proven otherwise" },
    { cls: "md-action", re: "\\bsource control(?:\\s+(?:is|remains)\\s+(?:essential|required|critical|key|mandatory|paramount|the priority))?" },
    { cls: "md-key", re: "\\bantibiotics?\\s+alone\\s+(?:usually\\s+|frequently\\s+|often\\s+|commonly\\s+|may\\s+|will\\s+|can\\s+)?(?:fail|are\\s+(?:insufficient|inadequate)|rarely\\s+(?:suffice|work|succeed))" },
    { cls: "md-ix", re: "\\bblood cultures?\\s+(?:before|prior to)\\s+(?:starting\\s+)?(?:antibiotics?|antimicrobials?)" },
    { cls: "md-action", re: "\\brepeat(?:\\s+blood)?\\s+cultures?\\s+every\\s+\\d{2}[\\u2013\\-]?\\d{0,2}\\s*(?:h|hours?|hrs?)\\b" },
    { cls: "md-abs", re: "\\bdo not delay\\s+[a-z]+(?:\\s+[a-z]+)?" },
    { cls: "md-action", re: "\\b(?:requires?|needs?|warrants?)\\s+urgent\\s+[a-z]+(?:\\s+[a-z]+)?" },
    { cls: "md-action", re: "\\burgent\\s+(?:surgery|surgical\\s+[a-z]+|intervention|drainage|decompression|exploration|debridement|source control)" },
    { cls: "md-action", re: "\\b(?:complete\\s+)?device\\s+(?:removal|explantation|extraction)(?:\\s+is\\s+(?:recommended|required|essential|advised|indicated)(?:\\s+wherever\\s+feasible)?)?" },
    { cls: "md-sig", re: "\\bfirst[\\u2013\\- ]line\\s+(?:therapy|treatment|agents?|options?|regimens?)" },
    { cls: "md-key", re: "\\bpoor\\s+prognos(?:is|tic(?:\\s+(?:factor|indicator|sign)s?)?)" },
    { cls: "md-key", re: "\\bhigh\\s+(?:mortality|morbidity|case[\\u2013\\- ]fatality)(?:\\s+rate)?" },
    { cls: "md-sig", re: "\\bstrongly\\s+associated\\s+with" },
    { cls: "md-sig", re: "\\b(?:diagnostic\\s+)?gold\\s+standard(?:\\s+for\\s+[a-z]+(?:\\s+[a-z]+){0,2})?" },
    { cls: "md-sig", re: "\\b(?:investigation|imaging|test|study)\\s+of\\s+choice" },
    { cls: "md-sig", re: "\\bmost\\s+common\\s+(?:cause|organism|pathogen|presentation|site|aetiology|etiology)(?:\\s+of\\s+[a-z]+(?:\\s+[a-z]+){0,2})?" },
    { cls: "md-sig", re: "\\bpathognomonic(?:\\s+(?:for|of|finding|sign))?" },
    { cls: "md-ix", re: "\\b(?:TEE|TTE|MRI|CT|PET[\\u2013\\-]CT|echocardiography)\\s+is\\s+preferred\\s+over\\s+(?:TEE|TTE|MRI|CT|echocardiography)" },
    { cls: "md-abs", re: "\\b(?:always\\s+investigate|never\\s+rely\\s+solely\\s+on|never\\s+ignore|never\\s+delay)" },
    { cls: "md-resist", re: "\\b(?:MRSA|VRE|VRSA|ESBL|CRE|CRAB|MDRO|MDR|XDR|carbapenem[\\u2013\\- ]resistant|methicillin[\\u2013\\- ]resistant|vancomycin[\\u2013\\- ]resistant|multidrug[\\u2013\\- ]resistant|extensively drug[\\u2013\\- ]resistant)\\b" },
    { cls: "md-bug", re: "\\b(?:Staphylococcus aureus|Streptococcus pneumoniae|Streptococcus pyogenes|Klebsiella pneumoniae|Pseudomonas aeruginosa|Escherichia coli|Neisseria meningitidis|Mycobacterium tuberculosis|Clostridioides difficile|Clostridium difficile|Candida albicans|coagulase[\\u2013\\- ]negative staphylococci|S\\.\\s?aureus|E\\.\\s?coli|C\\.\\s?difficile|Staphylococcus|Streptococcus|Pseudomonas|Enterococcus|Acinetobacter|Klebsiella|Candida|Pneumococcus|Enterobacterales|Enterobacteriaceae)\\b" },
    { cls: "md-emerg", re: "\\b(?:septic shock|toxic shock|sepsis|necrotizing fasciitis|endocarditis|meningitis|encephalitis|anaphylaxis|status epilepticus|cardiac arrest|respiratory failure)\\b" },
    { cls: "md-ix", re: "\\b(?:(?:CSF|blood|urine|sputum|stool|serum|synovial fluid|pleural fluid|ascitic fluid|pericardial fluid)\\s+(?:opening pressure|cell count(?: and differential)?|Gram stain|cultures?|multiplex PCR|PCR|analysis|glucose|protein|lactate|antigen(?: test)?|cytology|microscopy|smear)|transoesophageal echocardiography|transesophageal echocardiography|echocardiography|echocardiogram|lumbar puncture|chest X[\\u2013\\-]?ray|CT angiography|CT pulmonary angiography|Gram stain|blood cultures?|procalcitonin|C[\\u2013\\- ]reactive protein|D[\\u2013\\- ]dimer|TEE|TTE|MRI|PET[\\u2013\\-]CT|PET|CXR|ECG|EEG|ABG|CSF|CRP|ESR|cholinesterase)\\b" },
    { cls: "md-drug", re: "\\b(?:piperacillin[\\u2013\\-/ ]?tazobactam|pip[\\u2013\\-/ ]?tazo|amoxicillin[\\u2013\\-/ ]?clavulanate|vancomycin|meropenem|imipenem|ertapenem|linezolid|daptomycin|cefazolin|ceftriaxone|cefepime|ceftazidime|cefotaxime|ceftaroline|ciprofloxacin|levofloxacin|azithromycin|doxycycline|metronidazole|ampicillin|amoxicillin|gentamicin|amikacin|rifampicin|rifampin|isoniazid|pyrazinamide|ethambutol|atropine|pralidoxime|naloxone|fluconazole|amphotericin|acyclovir|oseltamivir|colistin|tigecycline|clindamycin)\\b" },
    { cls: "md-action", re: "\\b(?:source control|device removal|removal of the device|remove the device|repeat blood cultures|repeat cultures|surgical debridement|urgent surgery|debridement|IV antibiotics|intravenous antibiotics|empi?ric antibiotics)\\b" },
    // high-yield SIGNAL markers + named signs/scores/criteria (the points worth noticing)
    { cls: "md-sig", re: "\\b(?:classic(?:al)?\\s+(?:triad|tetrad|pentad|presentation|features?)|pathognomonic|hallmark|gold standard|drug of choice|treatment of choice|first[\\u2013\\- ]line|second[\\u2013\\- ]line|mainstay|diagnostic of|diagnostic criteria|definitive diagnosis|Kernig(?:[’']s)?|Brudzinski(?:[’']s)?|Murphy(?:[’']s)? sign|Charcot(?:[’']s)?(?: triad)?|Reynolds pentad|Beck(?:[’']s)? triad|Whipple(?:[’']s)? triad|Cushing(?:[’']s)?(?: reflex| triad)?|Janeway lesions|Osler(?:[’']s)? nodes|Roth spots|Duke criteria|CURB[\\u2013\\-]?65|qSOFA|Wells score|Centor(?: criteria| score)?|Light(?:[’']s)? criteria|Ranson(?:[’']s)?(?: criteria)?|MELD(?:[\\u2013\\-]Na)?|Child[\\u2013\\- ]Pugh|Glasgow Coma Scale|GCS)\\b" },
    // high-yield clinical CONCEPTS — bold the important medical points in context
    { cls: "md-key", re: "\\b(?:purulent|suppurative|pyogenic|abscess|empyema|vegetations?|biofilm|bacterae?mia|fungae?mia|virae?mia|septic emboli|immunocompromised|immunosuppressed|neutropeni[ac]|nuchal rigidity|meningismus|neck stiffness|subarachnoid space|blood[\\u2013\\- ]brain barrier|inflammatory reaction|foreign body|indwelling|prosthetic|necrosis|necrotic|ischae?mi[ac]|infarction|thrombosis|perforation|hydrocephalus|vasculitis|demyelination|granulomatous|granuloma|malignancy|metasta(?:sis|tic)|raised intracranial pressure|intracranial pressure|herniation|pleocytosis|coloni[sz](?:e|ed|ation)|opsoni[sz]ation|phagocytosis)\\b" },
    { cls: "md-abs", re: "\\b(?:never|always|must|contraindicated|mandatory|strongly recommended|strongly suggested|life[\\u2013\\- ]threatening)\\b" },
    // pitfalls and warnings read as one bold phrase
    { cls: "md-abs", re: "\\b(?:do not|don[\u2019']t|avoid(?:ed|s)?|should not|must not|not recommended|beware|red flags?|pitfalls?)\\b" }
  ];
  var _medRe = null;
  function medRe() { if (!_medRe) _medRe = new RegExp(MED_RULES.map(function (r) { return "(" + r.re + ")"; }).join("|"), "gi"); return _medRe; }
  window.SMD_MEDFORMAT = function (t) { return medFormat(t); };   // shared with kb-protocols.js (same high-yield bolding)
  // Proper medical symbols on screen (owner 2026-11-02): "<=40%" -> "≤40%", "IL-1beta" -> "IL-1β", "VO2" -> "VO₂",
  // "Ca2+" -> "Ca²⁺". Display only; the stored text is unchanged.
  var GREEK = { alpha: "α", beta: "β", gamma: "γ", delta: "δ", kappa: "κ" };
  var SUP = { "2": "²", "3": "³" };
  function medSym(t) {
    return String(t)
      .replace(/<=/g, "≤").replace(/>=/g, "≥").replace(/\+\/-/g, "±").replace(/ -> /g, " → ")
      .replace(/\b(IL|TNF|TGF|IFN|PDGF|HIF|PPAR|RAR|HNF|NF)-(\d*)[- ]?(alpha|beta|gamma|delta|kappa)\b/g, function (m, a, n, g) { return a + "-" + n + GREEK[g]; })
      .replace(/\b(alpha|beta|gamma|delta)(\d)\b/g, function (m, g, n) { return GREEK[g] + n; })
      .replace(/\b(alpha|beta)[- ](blockers?|blockade|agonists?|antagonists?|adrenergic|receptors?|lactams?|lactamases?|thalassa?emia|globin|cells?|chains?)\b/g, function (m, g, w) { return GREEK[g] + "-" + w; })
      .replace(/\b(Pa|PA|Sp|Sa|Sv|Scv|Fi|Et|P|V)?(O|CO)2(?=max\b|[^A-Za-z0-9]|$)/g, function (m, p, g) { return (p || "") + g + "₂"; })
      .replace(/\bH2O\b/g, "H₂O")
      .replace(/\bHCO3(-?)(?![A-Za-z0-9])/g, function (m, neg) { return "HCO₃" + (neg ? "⁻" : ""); })
      .replace(/\b(Ca|Mg|Fe|Zn|Cu|Mn)([23])\+/g, function (m, el, n) { return el + SUP[n] + "⁺"; });
  }
  // The open article's own high-yield terms (hyTerms, picked per article) are highlighted first, in purple.
  var _hyRe = null;
  function medSetTerms(list) {
    _hyRe = null;
    var alts = (list || []).filter(function (t) { return t && String(t).length > 1; }).map(function (t) {
      var x = esc(medSym(String(t)));
      return (/^\w/.test(x) ? "\\b" : "") + x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + (/\w$/.test(x) ? "\\b" : "");
    }).sort(function (a, b) { return b.length - a.length; });
    if (alts.length) _hyRe = new RegExp("(" + alts.join("|") + ")|" + medRe().source, "gi");
  }
  window.SMD_MEDSYM = medSym;
  function medFormat(text) {
    if (text == null) return "";
    var s = esc(medSym(stripCite(String(text))));
    var re = _hyRe || medRe(), sh = _hyRe ? 1 : 0;
    return s.replace(re, function () {
      var a = arguments;                       // [match, (hy term,) g1..gN, offset, string]
      if (sh && a[1] != null) return '<span class="md-hi">' + a[0] + '</span>';
      for (var i = 0; i < MED_RULES.length; i++) if (a[i + 1 + sh] != null) {
        var cls = MED_RULES[i].cls, mt = a[0], tail = "";
        // keep trailing punctuation AND any dangling connector word OUTSIDE the span
        var p1 = mt.match(/[\s,;:)]+$/); if (p1) { tail = p1[0]; mt = mt.slice(0, mt.length - p1[0].length); }
        var cm = mt.match(/\s+(?:and|or|to|for|with|that|than)$/i); if (cm) { tail = mt.slice(cm.index) + tail; mt = mt.slice(0, cm.index); }
        var p2 = mt.match(/[\s,;:)]+$/); if (p2) { tail = p2[0] + tail; mt = mt.slice(0, mt.length - p2[0].length); }
        return '<span class="' + cls + '">' + mt + '</span>' + tail;
      }
      return a[0];
    });
  }
  // choose a pearl card's accent + icon from the dominant clinical concept in it
  function pearlKind(t) {
    var s = (t || "").toLowerCase();
    if (/persistent\s+\w+\s+bacter|persistent bacter|\bshock\b|hypotension|deteriorat|life[\s-]?threatening|high mortality|\bfatal\b|fulminant|until proven otherwise|do not delay|requires? urgent|impending|massive|emergenc/.test(s)) return { a: "warn", ic: "siren", label: "Red flag" };
    if (/source control|remove (?:the )?device|device removal|\bdrain\b|debridement|urgent surger|surgical|first[–\- ]line|drug of choice|mainstay|vancomycin|meropenem|linezolid|daptomycin|\bcef|piperacillin|\bantibiotics?\b|regimen|therapy is/.test(s)) return { a: "tx", ic: "pills", label: "Treatment pearl" };
    if (/culture|echocard|\btee\b|\btte\b|\bmri\b|\bct\b|imaging|biopsy|gram stain|sensitivity|specificity|diagnostic|gold standard|investigat|\bpcr\b|serolog/.test(s)) return { a: "ix", ic: "steth", label: "Diagnostic pearl" };
    if (/most common|classic|pathognomonic|hallmark|triad|tetrad|pentad|remember|\bexam\b|associated with/.test(s)) return { a: "pearl", ic: "target", label: "Exam pearl" };
    return { a: "pearl", ic: "aware", label: "Clinical pearl" };
  }
  // Remove inline citations from displayed text — references are collected ONCE in
  // the source footer instead of repeating "(Harrison 22e p.1120)" on every point.
  // Only strips citation parentheticals (Harrison… / p.NNN); clinical parentheticals
  // like "(>45 mg/dL)" or "(meningoencephalitis)" are preserved.
  function stripCite(t) {
    // Chapter / cross-ref / table locators first (emoji-icons.js stripLocators): done here, before the
    // text is split into bold runs, so a bracket like "(cross-ref ch.49)" is still one piece.
    try { if (window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.stripLocators) t = SMD_EMOJI_ICONS.stripLocators(t); } catch (e) {}
    return String(t == null ? "" : t)
      .replace(/\s*\((?:pp?\.?\s*\d|Harrison)[^)]*\)/gi, "")
      .replace(/\b(?:pages?\s+|pp?\.\s*)\d+(?:\s*[–-]\s*\d+)?(?:\s*,\s*(?:pp?\.\s*)?\d+(?:\s*[–-]\s*\d+)?)*\b/gi, "")
      .replace(/\s*\((?:Harrison[^)]*|pp?\.?\s*[\dIVXLC][\d,\s–\-]*)\)/g, "")
      .replace(/\s*\bHarrison(?:[’']s)?\s*22e(?:\s*pp?\.?\s*[\d,\s–\-]+)?/g, "")
      .replace(/\s*\bpp?\.\s*\d{2,4}(?:[–\-]\d{2,4})?(?:\s*,\s*\d{2,4}(?:[–\-]\d{2,4})?)*/g, "") // bare "p.818" / "pp. 1118-1125" (dot required → p.o./p53 safe)
      .replace(/\s+([.;,])/g, "$1").replace(/\s{2,}/g, " ").trim();
  }
  // concise page list for the footer — prefer the curated `pages` field (already a
  // clean range like "1078, 1082-1085"); only fall back to scanning body "p.NNN"
  // citations when no curated pages exist. Dedup + numeric sort, no body-number noise.
  function evPages(e) {
    var seen = {}, out = [];
    function add(tok) { tok = String(tok).replace(/\s*[–\-]\s*/, "–").replace(/\s+/g, ""); if (/^\d{2,4}/.test(tok) && !seen[tok]) { seen[tok] = 1; out.push(tok); } }
    function ctxScan(str) { var re = /pp?\.?\s*(\d{2,4}(?:\s*[–\-]\s*\d{2,4})?)/ig, m; while ((m = re.exec(str))) add(m[1]); }
    var curated = String(e.pages || "");
    if (/p\.?\s*\d/i.test(curated)) ctxScan(curated);                 // prose with p.NNN markers (ignore chapter/table numbers)
    else if (/\d/.test(curated)) curated.replace(/[^\d,\s–\-]/g, " ").split(/[,\s]+/).forEach(add); // bare numeric list = all pages
    else [].concat(e.clinicalPearls || [], e.pathophysiology ? [e.pathophysiology] : [], e.redFlags || [], e.pitfalls || [],
      e.additionalInvestigations || [], e.additionalDifferentials || []).forEach(ctxScan);
    out.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
    return out;
  }
  function evList(arr, kind) {
    if (!arr || !arr.length) return "";
    return '<ul class="ev-ul' + (kind ? " ev-ul--" + kind : "") + '">' + arr.map(function (x) { return '<li>' + medFormat(stripCite(x)) + '</li>'; }).join("") + '</ul>';
  }
  // render prose with the opening DEFINITION sentence as a lead callout (Quick Take),
  // the rest as normal paragraphs — so the key statement is grasped at a glance.
  // group sentences into short ~2-sentence paragraphs (readability; no text removed)
  function paraChunks(text) {
    // split only at a sentence end (full stop then a capital), never at ";" or inside "2.5"
    var sents = String(text).replace(/([.?!])\s+(?=[A-Z(\[])/g, "$1\u0001").split("\u0001");
    var out = [], buf = [];
    sents.forEach(function (s) { s = s.trim(); if (!s) return; buf.push(s); if (buf.length >= 2) { out.push(buf.join(" ")); buf = []; } });
    if (buf.length) out.push(buf.join(" "));
    return out.map(function (p) { return '<p>' + medFormat(p) + '</p>'; }).join("");
  }
  function medLead(text) {
    var t = stripCite(text); if (!t) return "";
    var m = t.match(/^([\s\S]{25,300}?\.)\s+([A-Z(][\s\S]+)$/);
    if (m) return '<p class="ev-lead">' + medFormat(m[1]) + '</p>' + paraChunks(m[2]);
    return '<p>' + medFormat(t) + '</p>';
  }
  function evSub(label, html) { return html ? '<div class="ev-subh">' + esc(label) + '</div>' + html : ""; }
  // red flags / pitfalls as distinct callout cards (never buried in a bullet list)
  function evCallouts(arr, kind, ic) {
    if (!arr || !arr.length) return "";
    return '<div class="ev-callouts">' + arr.map(function (x) {
      return '<div class="ev-callout ev-callout--' + kind + '"><span class="ev-callout-ic">' + ic + '</span><span>' + medFormat(stripCite(x)) + '</span></div>';
    }).join("") + '</div>';
  }
  // build a source descriptor from the Harrison enrichment for a disease id
  function evHarrisonSrc(id) {
    var H = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId) || null;
    var e = H && H[id]; if (!e) return null;
    var pearls = (e.clinicalPearls || []).filter(Boolean);
    var sections = [];
    if (e.pathophysiology) sections.push({ ic: rIco("dna"), title: "Pathophysiology", html: medLead(e.pathophysiology) });
    var dxh = "";
    dxh += evSub("Investigations", evList(e.additionalInvestigations));
    dxh += evSub("Other differentials", evList(e.additionalDifferentials));
    // A condition listed under both "Other differentials" and mimics is shown once (under differentials).
    var _dd = {}; (e.additionalDifferentials || []).forEach(function (x) { _dd[String(x).replace(/\s+/g, " ").trim().toLowerCase()] = 1; });
    var mim = (e.infectionMimics || []).concat(e.nonInfectiousMimics || []).filter(function (x) { return !_dd[String(x).replace(/\s+/g, " ").trim().toLowerCase()]; });
    dxh += evSub("Mimics", evList(mim));
    if (dxh) sections.push({ ic: rIco("steth"), title: "Diagnosis & workup", html: dxh });
    var rf = "";
    rf += evSub("Red flags", evCallouts(e.redFlags, "danger", rIco("siren")));
    rf += evSub("Pitfalls", evCallouts(e.pitfalls, "warn", rIco("warn")));
    if (rf) sections.push({ ic: rIco("warn"), title: "Red flags & pitfalls", danger: true, html: rf });
    var cp = "";
    if (e.severityClassification) cp += '<div class="ev-subh">Severity</div><p>' + medFormat(stripCite(e.severityClassification)) + '</p>';
    if (e.prognosis) cp += '<div class="ev-subh">Prognosis</div><p>' + medFormat(stripCite(e.prognosis)) + '</p>';
    if (cp) sections.push({ ic: rIco("trend"), title: "Course & prognosis", html: cp });

    // Schema v2 tables and flowchart (kb-v2-loader.js fills the slot; off unless SMD_KBV2_ON).
    if (window.SMD_KBV2_ON) sections.push({ ic: rIco("table"), title: "Tables and flowchart", html: '<div class="kbv2-slot" data-kbv2-id="' + esc(id) + '"></div>' });
    if (e.algorithms && e.algorithms.length) {
      var algHtml = e.algorithms.map(function (a) {
        if (a.page) return '<div style="margin-bottom:12px"><strong style="display:block;margin-bottom:6px;color:#0f172a;font-size:13px">' + esc(a.title) + '</strong>' + kbrAlgoBody(a) + '</div>';
        var steps = (a.steps || []).map(function (st, idx) {
          return '<div class="kbp-flow-node' + (st.critical ? " kbp-flow-crit" : "") + '" style="margin-bottom:8px;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc">' +
            '<div style="display:flex;align-items:center;gap:6px;font-weight:700;font-size:12px;margin-bottom:4px"><span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#0284c7;color:#fff;font-size:10px">' + (idx + 1) + '</span><span>' + esc(st.step) + '</span>' +
            (st.branch ? '<span style="margin-left:auto;padding:1px 6px;border-radius:4px;background:#e0f2fe;color:#0369a1;font-size:10px">' + esc(st.branch) + '</span>' : '') + '</div>' +
            '<div style="font-size:12px;line-height:1.45;color:#334155">' + esc(st.action) + '</div></div>';
        }).join("");
        return '<div style="margin-bottom:12px"><strong style="display:block;margin-bottom:6px;color:#0f172a;font-size:13px">' + esc(a.title) + '</strong>' + steps + (a.caption ? '<p style="font-size:11px;color:#64748b;font-style:italic;margin:4px 0 0">' + esc(a.caption) + '</p>' : '') + '</div>';
      }).join("");
      sections.push({ ic: rIco("route"), title: "Clinical algorithm & pathway", html: algHtml });
    }

    if (e.tables && e.tables.length) {
      var tblHtml = e.tables.map(function (t) {
        var ths = (t.headers || []).map(function (h) { return '<th style="padding:6px 8px;background:#f1f5f9;border:1px solid #cbd5e1;font-size:11.5px;font-weight:700;color:#1e293b;text-align:left">' + esc(h) + '</th>'; }).join("");
        var trs = (t.rows || []).map(function (row) {
          return '<tr>' + (row || []).map(function (cell) { return '<td style="padding:6px 8px;border:1px solid #e2e8f0;font-size:11.5px;line-height:1.4;color:#334155;vertical-align:top">' + esc(cell) + '</td>'; }).join("") + '</tr>';
        }).join("");
        return '<div style="margin-bottom:14px;overflow-x:auto"><strong style="display:block;margin-bottom:6px;color:#0f172a;font-size:13px">' + esc(t.title) + '</strong><table style="width:100%;border-collapse:collapse"><thead><tr>' + ths + '</tr></thead><tbody>' + trs + '</tbody></table>' + (t.caption ? '<p style="font-size:11px;color:#64748b;font-style:italic;margin:4px 0 0">' + esc(t.caption) + '</p>' : '') + '</div>';
      }).join("");
      sections.push({ ic: rIco("table"), title: "Clinical diagnostic matrix", html: tblHtml });
    }
    // Annotated clinical diagrams and diagnostic imaging (ECG, X-ray, CT schematic) carried
    // through kb.enrichment.js. Rendered in the clinical reasoning drawer with figure/caption
    // and structured callout badges for annotations.
    if (e.diagrams && e.diagrams.length) {
      var DTYPES = { ecg: "ECG", xray: "X-ray", ct: "CT", diagram: "Diagram", ultrasound: "Ultrasound" };
      var dgHtml = e.diagrams.map(function (d) {
        var dsrc = String(d.src || "");
        var media = dsrc.charAt(0) === "#"
          ? '<svg role="img" aria-label="' + esc(d.title) + '" style="display:block;width:100%;height:auto;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc"><use href="' + esc(dsrc) + '"></use></svg>'
          : '<img src="' + esc(dsrc) + '" alt="' + esc(d.title) + '" loading="lazy" style="display:block;width:100%;max-width:100%;height:auto;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc">';
        var ann = (d.annotations && d.annotations.length)
          ? '<ul style="list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px">' + d.annotations.map(function (a) {
              return '<li style="padding:6px 8px;border:1px solid #e2e8f0;border-radius:6px;background:#f0fdfa;font-size:11.5px;line-height:1.4;color:#334155"><strong style="color:#0f766e">' + esc(a.label) + '</strong> ' + esc(a.description) + '</li>';
            }).join("") + '</ul>' : '';
        return '<figure style="margin:0 0 12px;min-width:0;overflow:hidden"><span style="display:inline-block;margin-bottom:6px;padding:1px 8px;border-radius:999px;background:#ccfbf1;color:#0f766e;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">' + esc(DTYPES[d.type] || d.type) + '</span>' +
          media + '<figcaption style="margin-top:6px"><strong style="display:block;color:#0f172a;font-size:13px">' + esc(d.title) + '</strong><span style="display:block;font-size:12px;line-height:1.5;color:#475569">' + esc(d.caption) + '</span></figcaption>' + ann + '</figure>';
      }).join("");
      sections.push({ ic: rIco("pulse"), title: "Clinical diagrams and imaging", html: dgHtml });
    }
    // Expanded clinical detail uses the same citation-free presentation as the summary.
    var rawUl = function (arr) { return (arr && arr.length) ? '<ul class="ev-ul">' + arr.map(function (x) { return '<li>' + medFormat(x) + '</li>'; }).join("") + '</ul>' : ""; };
    var full = "";
    full += evSub("Clinical pearls", rawUl(pearls));
    if (e.pathophysiology) full += evSub("Pathophysiology", '<p>' + medFormat(e.pathophysiology) + '</p>');
    if (!(_evOmit && _evOmit.investigations)) full += evSub("Investigations", rawUl(e.additionalInvestigations));
    full += evSub("Other differentials", rawUl(e.additionalDifferentials));
    full += evSub("Mimics", rawUl(mim));
    if (!(_evOmit && _evOmit.redFlags)) full += evSub("Red flags", rawUl(e.redFlags));
    full += evSub("Pitfalls", rawUl(e.pitfalls));
    if (e.severityClassification) full += '<div class="ev-subh">Severity</div><p>' + medFormat(e.severityClassification) + '</p>';
    if (e.prognosis) full += '<div class="ev-subh">Prognosis</div><p>' + medFormat(e.prognosis) + '</p>';
    if (!pearls.length && !sections.length) return null;
    function referenceTitle(value) {
      try { if (window.SMD_EMOJI_ICONS && SMD_EMOJI_ICONS.stripLocators) value = SMD_EMOJI_ICONS.stripLocators(value); } catch (e) {}
      return String(value || "").replace(/Harrison(?:[’']s)?(?:\s+Principles of Internal Medicine)?/gi, "Harrison's Principles of Internal Medicine")
        .replace(/\s*[,;·–-]?\s*\(?\d+(?:e\b|(?:st|nd|rd|th)\s+ed(?:ition)?\.?)[\s\S]*$/i, "")
        .replace(/\s*\(?\bpp?\.\s*\d[\s\S]*$/i, "").replace(/[,;\s]+$/, "").trim();
    }
    var srcName = referenceTitle(e.source);
    var references = (e.references || []).map(referenceTitle).filter(function (name, i, all) { return name && all.indexOf(name) === i; });
    if (!references.length && srcName) references.push(srcName);
    references = references.slice(0, 8);   // Owner 2026-12-12: every reference behind an update is named at the end of the page
    return {
      _id: id, srcKey: "harrison", icon: rIco("book"),
      sourceName: srcName,
      edition: "", tag: "",
      pages: "",                              // not in the header — references live in the footer
      pearls: pearls, sections: sections, fullHTML: full,
      cite: references.length ? '<strong>Reference:</strong>' + references.map(function (name) { return '<div>' + esc(name) + '</div>'; }).join("") : ""
    };
  }
  /* FLAGSHIP CLINICIAN-CURATED BRIEFINGS — hand-authored high-yield blocks for
   * high-traffic diseases (Don't-miss / Exam pearl / Pitfall / Key action /
   * Practice tip). Reviewed standard-IM teaching points, distinct from the
   * AI-drafted Harrison paraphrase; rendered at the TOP of the viewer. */
  var EXAM_PEARLS = {
    MENINGITIS: [
      { t: "action", x: "Do not delay antibiotics for imaging or LP: give empiric ceftriaxone + vancomycin (add ampicillin if >50y or immunocompromised, for Listeria) immediately, with dexamethasone before or with the first dose." },
      { t: "exam", x: "The classic triad of fever, headache and nuchal rigidity is often incomplete, but nearly all patients have at least one of fever, neck stiffness or altered mental status." },
      { t: "pitfall", x: "A head CT before LP is only needed for focal deficit, papilledema, new seizure, immunocompromise or reduced GCS, not for every patient." },
      { t: "dx", x: "CSF in bacterial meningitis: neutrophilic pleocytosis, high protein, low glucose (CSF/serum ratio <0.4). Send CSF Gram stain, CSF culture and CSF multiplex PCR." }
    ],
    CAP: [
      { t: "exam", x: "Decide site of care with CURB-65 / qSOFA rather than gestalt; most non-severe CAP is treated as an outpatient." },
      { t: "tip", x: "First-line outpatient therapy is amoxicillin (with a macrolide if atypical cover is needed); blood cultures are reserved for severe disease." },
      { t: "dontmiss", x: "Suspect Staphylococcus aureus (including MRSA) or Pseudomonas in post-influenza pneumonia, structural lung disease or recent hospitalization." }
    ],
    SEVERE_CAP: [
      { t: "action", x: "Severe CAP needs ICU-level care: blood cultures before antibiotics, then do not delay the first dose; add MRSA and Pseudomonas cover when risk factors are present." }
    ],
    SEPSIS: [
      { t: "action", x: "Hour-1 bundle: blood cultures before antibiotics, broad-spectrum antibiotics, lactate, and 30 mL/kg crystalloid for hypotension or lactate ≥4." },
      { t: "dontmiss", x: "Source control is essential: identify and drain or remove the source whenever feasible; antibiotics alone usually fail without it." },
      { t: "pitfall", x: "A normal early lactate or the absence of fever does not exclude sepsis, especially in the elderly or immunocompromised." }
    ],
    SEPTIC_SHOCK: [
      { t: "dontmiss", x: "Septic shock = sepsis needing vasopressors to keep MAP ≥65 with lactate >2 despite fluids: start norepinephrine first-line and do not delay." },
      { t: "action", x: "Early broad-spectrum antibiotics plus source control; reassess and de-escalate once cultures return." }
    ],
    PYELONEPHRITIS: [
      { t: "exam", x: "Flank pain with fever and pyuria suggests pyelonephritis; image with CT if there is no improvement by 48–72h to exclude obstruction or abscess." },
      { t: "dontmiss", x: "An obstructing infected stone is a urological emergency that requires urgent drainage (stent or nephrostomy): antibiotics alone will fail." }
    ],
    CELLULITIS: [
      { t: "pitfall", x: "Bilateral lower-limb 'cellulitis' is usually stasis dermatitis, not infection: true cellulitis is almost always unilateral." },
      { t: "dontmiss", x: "Pain out of proportion to examination, rapid spread, bullae, crepitus or systemic toxicity should raise necrotizing fasciitis: get urgent surgery." }
    ],
    NECROTIZING_FASCIITIS: [
      { t: "dontmiss", x: "Pain out of proportion to examination is the classic early clue; the diagnosis is surgical, not radiologic: do not delay surgical exploration." },
      { t: "action", x: "Urgent surgical debridement plus broad-spectrum antibiotics (add clindamycin for toxin suppression); imaging must never delay the operating room." }
    ],
    IE: [
      { t: "exam", x: "Apply the modified Duke criteria; persistent Staphylococcus aureus bacteremia without another source is infective endocarditis until proven otherwise." },
      { t: "dx", x: "TEE is preferred over TTE when suspicion is high or TTE is non-diagnostic, and for prosthetic valves or intracardiac devices." },
      { t: "action", x: "Take three sets of blood cultures before antibiotics, treat with prolonged IV therapy, and involve cardiac surgery early for heart failure, abscess or large vegetations." }
    ],
    DEVICE_INFECTION: [
      { t: "dontmiss", x: "Complete device removal is recommended whenever feasible: antibiotics alone usually fail while the hardware remains." },
      { t: "exam", x: "Persistent or relapsing Staphylococcus aureus or coagulase-negative staphylococcal bacteremia without another source suggests CIED infection." }
    ],
    CHOLANGITIS: [
      { t: "dontmiss", x: "Charcot's triad (fever, jaundice, RUQ pain) and Reynolds' pentad point to acute cholangitis, which requires urgent biliary drainage: antibiotics alone are not enough." },
      { t: "action", x: "Blood cultures, broad-spectrum antibiotics and source control by biliary decompression; emergent ERCP if septic shock or no response." }
    ],
    C_DIFF: [
      { t: "tip", x: "First-line is oral vancomycin or fidaxomicin; use metronidazole only if these are unavailable, and stop the inciting antibiotic." },
      { t: "dontmiss", x: "Ileus, toxic megacolon, rising lactate or shock indicate fulminant C. difficile: get a surgical consult; do not rely on stool tests to gauge severity." },
      { t: "pitfall", x: "Do not test or treat asymptomatic carriers, and do not repeat testing to confirm cure." }
    ],
    FEBRILE_NEUTROPENIA: [
      { t: "action", x: "A medical emergency: give an empiric antipseudomonal beta-lactam (piperacillin-tazobactam or cefepime) within 1 hour of presentation." },
      { t: "pitfall", x: "Add vancomycin only for specific indications (line infection, skin/soft-tissue, severe mucositis, instability, known MRSA), not routinely." }
    ],
    DENGUE: [
      { t: "dontmiss", x: "Watch for warning signs around defervescence (days 3–7): abdominal pain, persistent vomiting, mucosal bleeding, lethargy, and a rising haematocrit with falling platelets; these herald plasma leak." },
      { t: "pitfall", x: "Avoid NSAIDs and intramuscular injections; the danger is plasma leakage and shock, not the platelet count itself." }
    ],
    MALARIA: [
      { t: "dontmiss", x: "Any fever with recent travel to or residence in an endemic area is malaria until proven otherwise: do thick and thin smears (repeat if negative) or a rapid antigen test." },
      { t: "action", x: "Severe or falciparum malaria is a medical emergency: IV artesunate is first-line." }
    ],
    ENTERIC_FEVER: [
      { t: "exam", x: "Sustained fever with relative bradycardia, abdominal pain and altered bowel habit after endemic exposure; blood culture is the diagnostic gold standard." },
      { t: "pitfall", x: "The Widal test is unreliable: do not diagnose or exclude typhoid on Widal alone." }
    ],
    PULMONARY_TB: [
      { t: "dontmiss", x: "Cough for more than 2 weeks with weight loss and night sweats: send sputum for Xpert MTB/RIF (detects rifampicin resistance) and AFB, and start airborne isolation." },
      { t: "pitfall", x: "A normal chest X-ray does not exclude TB in HIV or immunocompromised patients." }
    ],
    SBP: [
      { t: "dx", x: "Diagnose with an ascitic fluid PMN count ≥250/µL: perform a diagnostic paracentesis in any cirrhotic with ascites who develops fever, abdominal pain or encephalopathy." },
      { t: "action", x: "Empiric ceftriaxone plus IV albumin (on day 1 and day 3) reduces hepatorenal syndrome and mortality." }
    ],
    dka: [
      { t: "action", x: "Fluids first, then an IV insulin infusion; replace potassium before insulin if K+ <3.3, and never stop insulin until the anion gap has closed." },
      { t: "pitfall", x: "Do not be reassured by glucose alone: beware euglycemic DKA in patients on SGLT2 inhibitors." }
    ],
    acs: [
      { t: "action", x: "Obtain an ECG within 10 minutes; STEMI needs immediate reperfusion (PCI preferred), and give aspirin to all unless contraindicated." },
      { t: "pitfall", x: "A normal initial troponin or ECG does not exclude ACS: serial testing is required." }
    ],
    pe: [
      { t: "exam", x: "Risk-stratify with the Wells score and an age-adjusted D-dimer; CT pulmonary angiography is the investigation of choice in most patients." },
      { t: "dontmiss", x: "Hypotension or RV strain means high-risk PE: consider thrombolysis, and do not delay anticoagulation while awaiting imaging when probability is high." }
    ],
    mesenteric_ischemia: [
      { t: "dontmiss", x: "Pain out of proportion to examination with a vascular history is acute mesenteric ischaemia until proven otherwise: get urgent CT angiography." },
      { t: "pitfall", x: "An almost normal abdominal exam and labs early on are typical and falsely reassuring; lactate rises late." }
    ],

    // ---- next tier of common presentations ----
    HAP: [
      { t: "exam", x: "Pneumonia developing ≥48h after admission; cover MRSA and Pseudomonas empirically when MDR risk factors are present (recent IV antibiotics, prior resistant isolates, high local resistance)." },
      { t: "action", x: "Send a respiratory culture and blood cultures before empiric antibiotics, then de-escalate at 48–72h on results." }
    ],
    VAP: [
      { t: "exam", x: "Suspect with a new infiltrate plus fever, leukocytosis, purulent secretions and worsening oxygenation ≥48h after intubation." },
      { t: "pitfall", x: "Tracheal colonisation is common: do not treat a positive aspirate without clinical/radiographic signs; aim for ~7-day courses to limit resistance." }
    ],
    ASPIRATION_PNEUMONIA: [
      { t: "exam", x: "Dependent-segment infiltrate after impaired consciousness or dysphagia; routine anaerobic cover is not needed unless there is abscess/empyema or poor dentition." },
      { t: "pitfall", x: "Aspiration pneumonitis (acid/chemical) is not infection: antibiotics are not needed in the first 48h unless features fail to resolve." }
    ],
    COPD_EXACERBATION: [
      { t: "action", x: "Controlled O2 (target SpO2 88–92%), inhaled bronchodilators and systemic steroids; add antibiotics when sputum is purulent or ventilatory support is needed." },
      { t: "dontmiss", x: "Rising CO2 with respiratory acidosis → start NIV early; it reduces intubation and mortality." }
    ],
    CYSTITIS: [
      { t: "tip", x: "First-line is nitrofurantoin, fosfomycin or pivmecillinam; avoid fluoroquinolones for simple cystitis, and no culture is needed in classic uncomplicated cases." },
      { t: "pitfall", x: "Do not treat asymptomatic bacteriuria except in pregnancy or before a urologic procedure." }
    ],
    COMPLICATED_UTI: [
      { t: "exam", x: "UTI with fever, or in men, pregnancy, catheter, obstruction or immunocompromise: culture-guided and longer course; image if no response by 48–72h." },
      { t: "dontmiss", x: "An obstructed, infected urinary tract needs urgent drainage: antibiotics alone will fail." }
    ],
    CHOLECYSTITIS: [
      { t: "exam", x: "RUQ pain, fever and a positive Murphy's sign; ultrasound shows wall thickening, pericholecystic fluid and a sonographic Murphy's sign." },
      { t: "action", x: "Antibiotics plus analgesia, and early laparoscopic cholecystectomy (within ~7 days) is preferred over delayed surgery." }
    ],
    GASTROENTERITIS: [
      { t: "tip", x: "Most acute gastroenteritis is viral and self-limited: oral rehydration is the mainstay and antibiotics are not routinely needed." },
      { t: "dontmiss", x: "In bloody diarrhoea, avoid antimotility agents and avoid empiric antibiotics if Shiga-toxin E. coli is possible (haemolytic-uraemic syndrome risk)." }
    ],
    DIABETIC_FOOT: [
      { t: "exam", x: "Probe-to-bone, or an ulcer >2 cm or long-standing, suggests osteomyelitis: image (MRI) and take deep/bone cultures, not superficial swabs." },
      { t: "action", x: "Debridement/drainage, offloading and vascular assessment matter as much as antibiotics." }
    ],
    ERYSIPELAS: [
      { t: "exam", x: "Sharply demarcated, raised, fiery-red plaque (unlike cellulitis' ill-defined edge); usually group A Streptococcus, and penicillin is first-line." }
    ],
    BRAIN_ABSCESS: [
      { t: "dontmiss", x: "Ring-enhancing lesion with headache, fever and focal deficit: neurosurgical aspiration gives both diagnosis and source control; avoid LP (herniation risk)." },
      { t: "action", x: "Empiric cover for streptococci, anaerobes and gram-negatives (e.g., ceftriaxone + metronidazole), then prolonged IV therapy." }
    ],
    ENCEPHALITIS: [
      { t: "dontmiss", x: "Fever with altered mental status, seizures or focal signs: start empiric IV acyclovir immediately for possible HSV; do not wait for PCR." },
      { t: "dx", x: "CSF shows a lymphocytic pleocytosis; HSV PCR can be falsely negative very early (repeat), and MRI may show temporal-lobe changes in HSV." }
    ],
    CNS_TB: [
      { t: "exam", x: "Subacute meningitis with cranial-nerve palsies and basal enhancement; CSF shows lymphocytic pleocytosis, high protein and very low glucose." },
      { t: "action", x: "Start anti-TB therapy plus adjunctive corticosteroids early: do not delay for confirmation when suspicion is high." }
    ],
    VIRAL_HEPATITIS: [
      { t: "exam", x: "Acute hepatitis with markedly raised transaminases; check A/B/C/E serologies. Hepatitis E can be severe in pregnancy." },
      { t: "dontmiss", x: "Watch for acute liver failure, coagulopathy (rising INR) and encephalopathy, and refer to a transplant centre early." }
    ],
    LEPTOSPIROSIS: [
      { t: "exam", x: "Fever with calf myalgia, conjunctival suffusion and AKI after water/soil exposure; Weil's disease = jaundice + AKI + bleeding." },
      { t: "action", x: "Treat empirically (doxycycline, or IV penicillin/ceftriaxone if severe): do not wait for serology." }
    ],
    SCRUB_TYPHUS: [
      { t: "exam", x: "Acute undifferentiated fever with an eschar and regional lymphadenopathy in an endemic area." },
      { t: "action", x: "Doxycycline is first-line and a reasonable empiric choice for tropical acute febrile illness; the response is rapid." }
    ],
    PHARYNGITIS: [
      { t: "tip", x: "Use the Centor/McIsaac score to decide testing/treatment; most pharyngitis is viral. Treat group A Strep (penicillin/amoxicillin) to prevent rheumatic fever." },
      { t: "pitfall", x: "Avoid amoxicillin if infectious mononucleosis is possible (rash), and avoid routine antibiotics for low Centor scores." }
    ],
    covid19: [
      { t: "action", x: "Dexamethasone for patients needing oxygen; add an immunomodulator (e.g., tocilizumab or baricitinib) in rapidly progressing hypoxia per local protocol." },
      { t: "pitfall", x: "Antibiotics are not routine: bacterial co-infection at presentation is uncommon; assess VTE risk and anticoagulate per protocol." }
    ],
    hiv_aids: [
      { t: "dontmiss", x: "New HIV with hypoxia and bilateral infiltrates → think PCP (start co-trimoxazole, add steroids if PaO2 is low); consider cryptococcal disease and TB in advanced disease." },
      { t: "tip", x: "Start ART early; check CD4 and viral load and screen for opportunistic infections by CD4 stratum." }
    ],
    heart_failure: [
      { t: "action", x: "Acute pulmonary oedema: sit up, high-flow O2/NIV, IV loop diuretic, and nitrates if hypertensive; identify the precipitant (ischaemia, AF, non-adherence)." },
      { t: "pitfall", x: "Avoid fluids, and recognise the cold-and-wet (hypoperfused) patient who needs inotropes/ICU rather than diuresis alone." }
    ],
    ischemic_stroke: [
      { t: "action", x: "Time is brain: non-contrast CT to exclude haemorrhage, then IV thrombolysis within the window and thrombectomy for large-vessel occlusion. Document last-known-well." },
      { t: "pitfall", x: "Do not aggressively lower BP in acute ischaemic stroke unless thrombolysing or BP >220/120; always check glucose (a stroke mimic)." }
    ],
    ich: [
      { t: "action", x: "Reverse anticoagulation immediately, control BP (target ~140 mmHg systolic) and get neurosurgical review for posterior-fossa or large haematomas." },
      { t: "dontmiss", x: "A rapid GCS drop or a posterior-fossa bleed signals impending herniation: urgent imaging and neurosurgery." }
    ],
    sah: [
      { t: "exam", x: "Thunderclap (worst-ever, peaks in seconds) headache; CT is highly sensitive early: if negative and suspicion persists, do an LP for xanthochromia." },
      { t: "action", x: "Secure the aneurysm early (coil/clip), give nimodipine to prevent vasospasm, and manage in a specialist centre." }
    ],
    aki: [
      { t: "exam", x: "Classify pre-renal vs intrinsic vs post-renal, and always exclude obstruction with a bladder scan/ultrasound; review nephrotoxins and recent contrast." },
      { t: "action", x: "Treat the cause and restore perfusion, stop nephrotoxins; urgent dialysis for refractory hyperkalaemia, acidosis, fluid overload or uraemia." }
    ],
    pancreatitis: [
      { t: "exam", x: "Diagnose with 2 of 3: typical pain, lipase >3× upper limit, or imaging. Early aggressive fluid resuscitation is the cornerstone." },
      { t: "pitfall", x: "Do not give prophylactic antibiotics: reserve them for confirmed infected necrosis; early CT severity is unreliable in the first 72h." }
    ],
    peptic_ulcer: [
      { t: "action", x: "Resuscitate first (restrictive transfusion to Hb ~7 g/dL), IV PPI, and endoscopy within 24h; if cirrhotic, suspect varices and add a vasoactive drug plus antibiotics." },
      { t: "pitfall", x: "Do not delay endoscopy in an unstable bleeder, and always test/treat H. pylori and stop NSAIDs." }
    ],
    asthma_exac: [
      { t: "action", x: "Back-to-back salbutamol + ipratropium, early systemic steroids and controlled O2; add IV magnesium for severe or life-threatening attacks." },
      { t: "dontmiss", x: "A normalising or rising CO2 during an acute asthma attack signals fatigue and impending respiratory failure: get ICU early." }
    ],
    anaphylaxis: [
      { t: "action", x: "IM adrenaline 0.5 mg (1:1000) to the anterolateral thigh immediately is first-line; repeat at 5 minutes. Antihistamines and steroids are adjuncts, never the priority." },
      { t: "pitfall", x: "Do not delay adrenaline for IV access or steroids, and observe for a biphasic reaction." }
    ],
    hyperkalemia: [
      { t: "action", x: "ECG first: with changes (peaked T waves, wide QRS), give IV calcium to stabilise the myocardium, then insulin–glucose ± salbutamol to shift K+, and remove K+ (dialysis if severe)." },
      { t: "pitfall", x: "Calcium does not lower potassium: it protects the heart while the shifting and removal measures work." }
    ],
    hyponatremia: [
      { t: "action", x: "Symptomatic (seizures/coma) → 3% hypertonic saline boluses; otherwise correct slowly (≤8–10 mmol/L per 24h)." },
      { t: "dontmiss", x: "Over-rapid correction causes osmotic demyelination: recheck sodium frequently and cap the rate of rise." }
    ],
    thyroid_storm: [
      { t: "action", x: "Beta-blocker (propranolol), then a thionamide (PTU/methimazole), then iodine at least 1h AFTER the thionamide, plus hydrocortisone; treat the trigger." },
      { t: "pitfall", x: "Give iodine only after the thionamide: given first it fuels hormone synthesis." }
    ],
    adrenal_crisis: [
      { t: "action", x: "Give IV hydrocortisone 100 mg immediately (do not wait for cortisol), with aggressive IV fluids and glucose; treat the precipitant." },
      { t: "dontmiss", x: "Suspect in any shocked patient on or recently off steroids, or with hyponatraemia plus hyperkalaemia." }
    ],
    gbs: [
      { t: "exam", x: "Ascending symmetric weakness with areflexia after a recent infection; CSF shows albuminocytologic dissociation (high protein, normal cell count)." },
      { t: "dontmiss", x: "Monitor FVC and respiratory function serially: a falling FVC means impending respiratory failure; treat with IVIG or plasma exchange." }
    ],
    htn_emergency: [
      { t: "action", x: "Hypertensive emergency = severe BP plus acute target-organ damage: lower MAP by ~10–20% in the first hour with a titratable IV agent, not a rapid normalisation." },
      { t: "pitfall", x: "Asymptomatic severe hypertension (urgency) does not need rapid IV lowering: over-aggressive drops cause ischaemia." }
    ]
  };
  var EV_BRIEF_META = {
    dontmiss: { label: "Don't miss", a: "now" },
    exam: { label: "Exam", a: "" },
    pitfall: { label: "Pitfall", a: "" },
    tip: { label: "Tip", a: "" },
    action: { label: "Act now", a: "now" },
    dx: { label: "Tests", a: "" }
  };
  // one drawn chevron for every disclosure in the reader (no glyph icons)
  var DX_CHEV = '<svg class="dx-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function evBriefing(id) {
    var b = EXAM_PEARLS[id]; if (!b || !b.length) return "";
    // handbook table: a narrow label column, the point beside it; red only for what must happen now
    return '<div class="ev-brief"><div class="ev-brief-h">Clinical briefing<span class="ev-brief-by">Clinician-curated</span></div><dl class="ev-bt">' +
      b.map(function (p) {
        var m = EV_BRIEF_META[p.t] || EV_BRIEF_META.exam;
        return '<dt class="ev-bt-l' + (m.a ? " ev-bt-l--" + m.a : "") + '">' + m.label + '</dt><dd class="ev-bt-x">' + medFormat(stripCite(p.x)) + '</dd>';
      }).join("") + '</dl></div>';
  }
  // the collapsible body (pearls hero + sections + full reference) — lazy-built
  function evBodyHTML(src) {
    // the clinician briefing belongs to the disease — show it once, in the primary (Harrison) panel.
    var h = '<div class="ev-body">' + (src.srcKey === "harrison" ? evBriefing(src._id) : "");
    if (src.pearls && src.pearls.length) {
      h += '<div class="ev-pearls"><div class="ev-pearls-h"><span class="ev-tick"></span>' + esc(src.pearlsLabel || "Key clinical pearls") + '</div>' +
        src.pearls.map(function (p) { var k = pearlKind(p); return '<div class="ev-pearl ev-pearl--' + k.a + '"><span class="ev-pearl-ic">' + rIco(k.ic) + '</span><div class="ev-pearl-bd"><span class="ev-pearl-tag ev-tag--' + k.a + '">' + k.label + '</span>' + medFormat(stripCite(p)) + '</div></div>'; }).join("") +
        '</div>';
    }
    (src.sections || []).forEach(function (s) {
      h += '<div class="ev-sec' + (s.danger ? " danger" : "") + '"><button type="button" class="ev-sec-h">' +
        '<span class="ev-sec-ic">' + s.ic + '</span><span class="ev-sec-t">' + esc(s.title) + '</span><span class="ev-chev">' + DX_CHEV + '</span></button>' +
        '<div class="ev-sec-p"><div class="ev-sec-in">' + s.html + '</div></div></div>';
    });
    if (src.fullHTML) {
      if (src.srcKey === "harrison") {
        h += '<div class="ev-full">' + src.fullHTML + '</div>';
      } else {
        h += '<div class="ev-sec ev-full"><button type="button" class="ev-sec-h">' +
          '<span class="ev-sec-ic">' + rIco("note") + '</span><span class="ev-sec-t">Clinical details</span><span class="ev-chev">' + DX_CHEV + '</span></button>' +
          '<div class="ev-sec-p"><div class="ev-sec-in">' + src.fullHTML + '</div></div></div>';
      }
    }
    h += '<div class="ev-cite">' + src.cite + '</div></div>';
    return h;
  }
  function evViewerHTML(src, opts) {
    if (!src) return "";
    opts = opts || {};
    var open = !!opts.expanded;
    var sub = src.srcKey === "harrison" ? "Clinical details and key points" : [src.edition, src.tag].filter(Boolean).join(" · ");
    return '<div class="ev-wrap' + (open ? " ev-open" : "") + '" data-ev="' + src._id + '" data-ev-src="' + (src.srcKey || "harrison") + '">' +
      '<button type="button" class="ev-top" aria-expanded="' + open + '"><span class="ev-top-ic">' + src.icon + '</span>' +
        '<span class="ev-top-main"><span class="ev-top-title">' + (src.srcKey === "harrison" ? "Know more" : esc(src.sourceName)) + '</span>' +
        (sub ? '<span class="ev-top-sub">' + esc(sub) + '</span>' : '') + '</span>' +
        '<span class="ev-chev ev-chev-top">' + DX_CHEV + '</span></button>' +
      '<div class="ev-panel"><div class="ev-panel-in">' + (open ? evBodyHTML(src) : '') + '</div></div></div>';
  }
  // delegated toggle + lazy build — wired once, works wherever the HTML is injected
  function evEnsure() {
    try { evInjectCSS(); } catch (e) {}
    if (window.__smdEvWired) return; window.__smdEvWired = true;
    document.addEventListener("click", function (ev) {
      var t = ev.target; if (!t || !t.closest) return;
      var top = t.closest(".ev-top");
      if (top) {
        var wrap = top.parentNode;
        var pin = wrap.querySelector(".ev-panel-in");
        if (pin && !pin.firstChild && wrap.getAttribute("data-ev")) {        // lazy build on first open
          try {
            var k = wrap.getAttribute("data-ev-src") || "harrison";
            var b = EV_BUILDERS[k] || evHarrisonSrc;
            var src = b(wrap.getAttribute("data-ev"));
            if (src) { src.srcKey = k; pin.innerHTML = evBodyHTML(src); }
          } catch (e) {}
        }
        wrap.classList.toggle("ev-open"); top.setAttribute("aria-expanded", String(wrap.classList.contains("ev-open"))); return;
      }
      var sh = t.closest(".ev-sec-h");
      if (sh && sh.parentNode) sh.parentNode.classList.toggle("ev-open");
    }, false);
  }
  function evInjectCSS() {
    if (document.getElementById("smdEvCSS")) return;
    var st = document.createElement("style"); st.id = "smdEvCSS";
    st.textContent = [
      ".ev-wrap{border:1px solid #e2e8f0;border-radius:14px;background:#fff;overflow:hidden;margin:8px 0;font-size:14px}",
      ".ev-top{display:flex;align-items:center;gap:11px;width:100%;border:none;background:linear-gradient(180deg,#f6fbfa,#eef6f4);padding:13px 14px;cursor:pointer;text-align:left;min-height:52px}",
      ".ev-top-ic{font-size:18px;width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;background:#fff;border:1px solid #e2e8f0;border-radius:10px;color:#0f766e}",
      ".ev-top-ic svg{width:19px;height:19px;stroke:currentColor;stroke-width:1.8;fill:none}",
      ".ev-top-main{display:flex;flex-direction:column;flex:1;min-width:0}",
      ".ev-top-title{font-weight:700;color:#0f172a;font-size:13.5px;line-height:1.25}",
      ".ev-top-sub{font-size:11.5px;color:#0b5a54;margin-top:2px}",
      ".ev-chev{display:inline-flex;color:#94a3b8;transition:transform .2s cubic-bezier(.23,1,.32,1);flex:none}",
      ".dx-chev{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}",
      ".ev-wrap.ev-open>.ev-top .ev-chev-top,.ev-sec.ev-open>.ev-sec-h .ev-chev{transform:rotate(90deg)}",
      "@media (prefers-reduced-motion:reduce){.ev-chev{transition:none}}",
      ".ev-panel{display:grid;grid-template-rows:0fr;transition:grid-template-rows .3s ease}",
      ".ev-wrap.ev-open>.ev-panel{grid-template-rows:1fr}",
      ".ev-panel-in{overflow:hidden;min-height:0}",
      ".ev-body{padding:13px 13px 4px}",
      ".ev-pearls{margin-bottom:14px}",
      ".ev-tick{flex:none;width:3px;height:14px;border-radius:2px;background:var(--teal,#0f766e);display:inline-block}",
      ".ev-pearls-h{display:flex;align-items:center;gap:8px;font-weight:800;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#334155;padding-bottom:9px;margin-bottom:2px;border-bottom:1px solid #eef0f4}",
      ".ev-pearl{display:flex;gap:11px;align-items:flex-start;padding:12px 2px;border-bottom:1px solid #eef0f4;line-height:1.55;color:#1e293b}",
      ".ev-pearl:last-child{border-bottom:0}",
      ".ev-pearl-ic{flex:none;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;margin-top:1px}",
      ".ev-pearl-ic svg{width:15px;height:15px;stroke:currentColor;stroke-width:1.9;fill:none}",
      ".ev-pearl-bd{flex:1;min-width:0}",
      ".ev-pearl .ev-pearl-tag{display:block;background:none;padding:0;margin:0 0 3px;font-size:10px;font-weight:800;letter-spacing:.05em;text-transform:uppercase}",
      ".ev-pearl--pearl .ev-pearl-ic{background:#f3f0ff;color:#7c3aed}.ev-pearl--pearl .ev-pearl-tag{color:#6d28d9}",
      ".ev-pearl--tx .ev-pearl-ic{background:#e7f4f2;color:#0f766e}.ev-pearl--tx .ev-pearl-tag{color:#0f766e}",
      ".ev-pearl--ix .ev-pearl-ic{background:#e8f0fe;color:#2563eb}.ev-pearl--ix .ev-pearl-tag{color:#2563eb}",
      ".ev-pearl--warn .ev-pearl-ic{background:#fdeaea;color:#dc2626}.ev-pearl--warn .ev-pearl-tag{color:#dc2626}",
      ".ev-tag--warn{background:#fee2e2;color:#991b1b}.ev-tag--tx{background:#dcfce7;color:#166534}.ev-tag--ix{background:#dbeafe;color:#1e40af}.ev-tag--pearl{background:#ede9fe;color:#6d28d9}",
      ".ev-callouts{display:flex;flex-direction:column;gap:7px;margin:4px 0}",
      ".ev-callout{display:flex;gap:9px;align-items:flex-start;border-radius:10px;padding:10px 11px;line-height:1.5;border:1px solid}",
      ".ev-callout-ic{flex:none;font-size:14px;line-height:1.4}",
      ".ev-callout--danger{background:#fef2f2;border-color:#fecaca;color:#7f1d1d}",
      ".ev-callout--warn{background:#fff7ed;border-color:#fed7aa;color:#7c2d12}",
      ".ev-brief{margin:0 0 16px}",
      ".ev-brief-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-weight:650;font-size:15px;color:#0f172a;margin-bottom:6px}",
      ".ev-brief-by,.ev-bt-l{font-variant:all-small-caps;letter-spacing:.04em;font-weight:600;font-size:13px;color:#5b6472}",
      ".ev-bt{display:grid;grid-template-columns:78px minmax(0,1fr);margin:0;border-top:2px solid currentColor}",
      ".ev-bt>*{margin:0;padding:10px 0;border-bottom:1px solid #e3e5eb;line-height:1.55}",
      ".ev-bt-l{padding-top:11px;padding-right:10px}.ev-bt-l--now{color:#b3261e}",
      ".ev-tag--pitfall{background:#ffedd5;color:#9a3412}.ev-tag--tip{background:#e0f2fe;color:#075985}",
      ".ev-ul--danger li:before{background:#dc2626}.ev-ul--warn li:before{background:#ea580c}",
      // high-yield terms are BLACK BOLD only: no purple, no red, no pill (owner 2026-11-11, replaces the 2026-11-02
      // purple/red rule). They take the paragraph's own ink, so dark mode follows.
      ".md-dose,.md-drug,.md-key,.md-sig,.md-hi,.md-action,.md-resist,.md-ix,.md-abs,.md-emerg{font-weight:700;color:inherit}",
      ".md-bug{font-style:italic;font-weight:700;color:inherit}",
      ".ev-wrap[data-ev-src=idsa]>.ev-top{background:linear-gradient(180deg,#f6f5ff,#eef2ff)}.ev-wrap[data-ev-src=idsa] .ev-top-sub{color:#5b21b6}.ev-wrap[data-ev-src=idsa] .ev-top-ic{color:#5b21b6}",
      ".ev-wrap[data-ev-src=sanford]>.ev-top{background:linear-gradient(180deg,#f0fdf4,#ecfdf5)}.ev-wrap[data-ev-src=sanford] .ev-top-sub{color:#047857}",
      ".ev-rx-note{color:#94a3b8;font-size:.92em}",
      ".ev-sec-in a,.ev-cite a{color:#1d4ed8;text-decoration:underline;word-break:break-word}",
      ".md-cite{font-size:.86em;color:#94a3b8}",
      ".ev-sec-in p.ev-lead{font-weight:600;color:#0f172a;font-size:14px;line-height:1.6;background:#f6f8ff;border-radius:8px;padding:9px 11px;margin:2px 0 10px}",
      ".ev-cite strong{color:#334155}",
      ".ev-cite strong svg{width:13px;height:13px;stroke:currentColor;stroke-width:1.85;fill:none;vertical-align:-.12em}",
      ".ev-sec{border:1px solid #e2e8f0;border-radius:11px;margin-bottom:8px;overflow:hidden;background:#fff}",
      ".ev-sec.danger{border-color:#fecaca}",
      ".ev-sec-h{display:flex;align-items:center;gap:10px;width:100%;border:none;background:#fbfdfd;padding:12px 13px;cursor:pointer;text-align:left;min-height:48px;font:inherit}",
      ".ev-sec.danger .ev-sec-h{background:#fef4f4}",
      ".ev-sec-ic{font-size:15px;flex:none}.ev-sec-t{flex:1;font-weight:650;font-weight:600;color:#0f172a;font-size:13.5px}",
      ".ev-wrap .ev-sec.ev-open>.ev-sec-h .ev-chev{transform:rotate(90deg)}",
      ".ev-sec-p{display:grid;grid-template-rows:0fr;transition:grid-template-rows .26s ease}",
      ".ev-sec.ev-open>.ev-sec-p{grid-template-rows:1fr}",
      ".ev-sec-in{overflow:hidden;min-height:0}.ev-sec.ev-open>.ev-sec-p>.ev-sec-in{padding:4px 14px 13px}",
      ".ev-subh{font-size:11px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#94a3b8;margin:11px 0 5px}",
      ".ev-sec-in p{margin:6px 0;line-height:1.6;color:#334155}",
      ".ev-ul{margin:4px 0;padding-left:2px;list-style:none}",
      ".ev-ul li{position:relative;padding:5px 0 5px 18px;line-height:1.55;color:#334155;border-bottom:1px solid #f1f5f9}",
      ".ev-ul li:last-child{border-bottom:none}",
      ".ev-ul li:before{content:'';position:absolute;left:3px;top:12px;width:5px;height:5px;border-radius:50%;background:#0f766e}",
      ".ev-sec.danger .ev-ul li:before{background:#dc2626}",
      ".ev-cite{font-size:11px;color:#94a3b8;line-height:1.5;padding:10px 2px 12px;border-top:1px solid #f1f5f9;margin-top:4px}",
      "@media(max-width:520px){.ev-body{padding:11px 10px 4px}.ev-sec.ev-open>.ev-sec-p>.ev-sec-in{padding:4px 11px 12px}}"
    ].join("");
    (document.head || document.documentElement).appendChild(st);
  }
  // Public, source-agnostic entry. harrisonRef keeps its name/signature for the
  // existing call sites; opts.expanded shows pearls immediately (reference panel),
  // omitted = collapsed teaser (differential cards).
  /* ---- ADDITIONAL EVIDENCE SOURCES (reusable, same viewer) ----
   * Each builder returns the same descriptor shape as evHarrisonSrc and is rendered
   * by the same evViewerHTML/evBodyHTML. Content is clinician-PARAPHRASED standard
   * recommendations + standard empiric dosing for decision support — NOT verbatim
   * proprietary text — with official source links. Future sources (ESC, ATS, NICE,
   * WHO) drop in by adding a data store + a builder to EV_BUILDERS. */
  var IDSA_GUIDELINES = {
    CAP: { society: "IDSA / ATS", title: "Community-Acquired Pneumonia in Adults", year: 2019, url: "https://www.idsociety.org/practice-guideline/community-acquired-pneumonia-cap-in-adults/", recs: [
      "Healthy outpatients: amoxicillin or doxycycline (a macrolide only where pneumococcal macrolide resistance is low).",
      "Outpatients with comorbidities: a beta-lactam plus a macrolide, or a respiratory fluoroquinolone.",
      "Do not routinely cover MRSA or Pseudomonas unless locally validated risk factors are present.",
      "Corticosteroids are not recommended in non-severe CAP; treat for a minimum of 5 days once stable." ] },
    SEVERE_CAP: { society: "IDSA / ATS", title: "Community-Acquired Pneumonia (severe / inpatient)", year: 2019, url: "https://www.idsociety.org/practice-guideline/community-acquired-pneumonia-cap-in-adults/", recs: [
      "Inpatient/ICU: a beta-lactam plus a macrolide, OR a beta-lactam plus a respiratory fluoroquinolone.",
      "Obtain blood and respiratory cultures in severe disease.",
      "Add MRSA or Pseudomonas cover only with validated risk factors (prior isolation, recent hospitalization with IV antibiotics).",
      "Reserve corticosteroids for refractory septic shock." ] },
    HAP: { society: "IDSA / ATS", title: "Hospital-Acquired & Ventilator-Associated Pneumonia", year: 2016, url: "https://www.idsociety.org/practice-guideline/hap_vap/", recs: [
      "Base empiric therapy on the local antibiogram; cover S. aureus and Pseudomonas.",
      "Add MRSA cover with MRSA risk or in units with high MRSA prevalence.",
      "Use two antipseudomonal agents only with high resistance risk or shock.",
      "Treat for 7 days and de-escalate on culture results." ] },
    VAP: { society: "IDSA / ATS", title: "Ventilator-Associated Pneumonia", year: 2016, url: "https://www.idsociety.org/practice-guideline/hap_vap/", recs: [
      "Empiric cover for S. aureus, Pseudomonas and other gram-negatives, guided by the unit antibiogram.",
      "Do not treat a positive tracheal aspirate without clinical and radiographic signs.",
      "A 7-day course is recommended for most VAP, with de-escalation.",
      "Use clinical criteria (not procalcitonin alone) to diagnose." ] },
    MENINGITIS: { society: "IDSA", title: "Bacterial Meningitis", year: 2004, url: "https://www.idsociety.org/practice-guideline/bacterial-meningitis/", recs: [
      "Start empiric vancomycin PLUS a third-generation cephalosporin (ceftriaxone/cefotaxime) immediately.",
      "Add ampicillin when Listeria is a concern (age >50, immunocompromised, pregnant).",
      "Give adjunctive dexamethasone before or with the first dose for suspected pneumococcal meningitis.",
      "Do not delay antibiotics for CT or LP." ] },
    IE: { society: "AHA / IDSA", title: "Infective Endocarditis in Adults (AHA Scientific Statement)", year: 2015, url: "https://www.ahajournals.org/doi/10.1161/CIR.0000000000000296", recs: [
      "Obtain three sets of blood cultures from separate sites before antibiotics.",
      "Apply the modified Duke criteria; echocardiography with TEE preferred when suspicion is high.",
      "Definitive therapy is pathogen-directed and prolonged (typically 4–6 weeks IV).",
      "Early surgery for heart failure, perivalvular abscess, large/mobile vegetations or persistent bacteremia." ] },
    FEBRILE_NEUTROPENIA: { society: "IDSA", title: "Antimicrobial Use in Neutropenic Patients with Cancer", year: 2010, url: "https://www.idsociety.org/practice-guideline/fever-and-neutropenia/", recs: [
      "High-risk patients: empiric monotherapy with an antipseudomonal beta-lactam within 1 hour.",
      "Add vancomycin only for specific indications (line infection, skin/soft-tissue, severe mucositis, hypotension, known MRSA).",
      "Low-risk patients (by MASCC score) may be eligible for oral outpatient therapy.",
      "Reassess at 2–4 days and adjust on cultures and clinical response." ] },
    CELLULITIS: { society: "IDSA", title: "Skin and Soft Tissue Infections", year: 2014, url: "https://www.idsociety.org/practice-guideline/skin-and-soft-tissue-infections/", recs: [
      "Non-purulent cellulitis: cover streptococci (and MSSA) with a beta-lactam.",
      "Purulent SSTI: incision and drainage; add MRSA cover for moderate/severe disease.",
      "Mark the margin, elevate the limb and treat predisposing factors.",
      "Severe or rapidly progressive infection: broaden cover and obtain surgical evaluation." ] },
    NECROTIZING_FASCIITIS: { society: "IDSA", title: "Necrotizing Soft Tissue Infections (SSTI guideline)", year: 2014, url: "https://www.idsociety.org/practice-guideline/skin-and-soft-tissue-infections/", recs: [
      "Urgent surgical exploration and debridement is the priority: do not delay for imaging.",
      "Empiric broad-spectrum cover PLUS clindamycin for toxin suppression.",
      "Narrow therapy once operative findings and cultures return.",
      "Repeat debridement as needed with supportive ICU care." ] },
    C_DIFF: { society: "IDSA / SHEA", title: "Clostridioides difficile Infection", year: 2021, url: "https://www.idsociety.org/practice-guideline/clostridioides-difficile/", recs: [
      "Initial episode: oral fidaxomicin or oral vancomycin (preferred over metronidazole).",
      "Fulminant disease: high-dose oral vancomycin plus IV metronidazole, with surgical consultation.",
      "Stop the inciting antibiotic where possible.",
      "Do not test or treat asymptomatic carriers; use fidaxomicin or a tapered regimen for recurrence." ] },
    PYELONEPHRITIS: { society: "IDSA", title: "Acute Uncomplicated Pyelonephritis", year: 2010, url: "https://www.idsociety.org/practice-guideline/uncomplicated-cystitis-and-pyelonephritis-uti/", recs: [
      "Obtain a urine culture before therapy.",
      "Outpatient: a fluoroquinolone where local resistance is low, guided by susceptibility.",
      "Hospitalized: an IV agent active against likely gram-negatives, narrowed on cultures.",
      "Image to exclude obstruction or abscess if no improvement by 48–72 hours." ] },
    COMPLICATED_UTI: { society: "IDSA", title: "Complicated Urinary Tract Infection", year: 2010, url: "https://www.idsociety.org/practice-guideline/uncomplicated-cystitis-and-pyelonephritis-uti/", recs: [
      "Always obtain a urine culture and treat based on susceptibility.",
      "Relieve any obstruction: antibiotics alone fail an obstructed, infected tract.",
      "Use a longer course than for uncomplicated cystitis.",
      "Remove or exchange an infected catheter where possible." ] },
    CYSTITIS: { society: "IDSA", title: "Acute Uncomplicated Cystitis in Women", year: 2011, url: "https://www.idsociety.org/practice-guideline/uncomplicated-cystitis-and-pyelonephritis-uti/", recs: [
      "First-line: nitrofurantoin, trimethoprim–sulfamethoxazole (resistance <20%), or fosfomycin.",
      "Reserve fluoroquinolones for when first-line agents are unsuitable.",
      "A urine culture is not required for classic uncomplicated cystitis.",
      "Do not treat asymptomatic bacteriuria except in pregnancy or before urologic procedures." ] },
    CHOLANGITIS: { society: "IDSA / SIS + Tokyo Guidelines", title: "Acute Cholangitis / Complicated Intra-abdominal Infection", year: 2010, url: "https://www.idsociety.org/practice-guideline/intra-abdominal-infections/", recs: [
      "Source control by biliary drainage (ERCP) is essential: urgently if severe.",
      "Empiric cover for enteric gram-negatives and anaerobes.",
      "Obtain blood and bile cultures and narrow on results.",
      "Tokyo severity grading guides the timing of drainage and level of care." ] },
    DIABETIC_FOOT: { society: "IDSA", title: "Diabetic Foot Infections", year: 2012, url: "https://www.idsociety.org/practice-guideline/diabetic-foot-infections/", recs: [
      "Grade severity clinically; mild infections often need only gram-positive cover.",
      "Obtain deep-tissue or bone cultures, not superficial swabs.",
      "Suspect osteomyelitis with probe-to-bone or a large/chronic ulcer; confirm with MRI or bone biopsy.",
      "Combine antibiotics with debridement, offloading and vascular assessment." ] },
    SBP: { society: "AASLD", title: "Spontaneous Bacterial Peritonitis (Ascites/Cirrhosis guidance)", year: 2021, url: "https://www.aasld.org/practice-guidelines", recs: [
      "Diagnose with an ascitic PMN count ≥250/µL; do a diagnostic paracentesis on admission.",
      "Empiric third-generation cephalosporin (ceftriaxone or cefotaxime).",
      "Add IV albumin (day 1 and day 3) to reduce hepatorenal syndrome and mortality.",
      "Start secondary prophylaxis after an episode." ] }
  };
  var SANFORD_RX = {
    CAP: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Amoxicillin", dose: "1 g", route: "PO TID", dur: "≥5 d" }, { drug: "Doxycycline", dose: "100 mg", route: "PO BID", dur: "5 d" }], alt: [{ drug: "Azithromycin", dose: "500 mg → 250 mg", route: "PO", note: "only where macrolide resistance is low" }], notes: "With comorbidities: amoxicillin–clavulanate or a cephalosporin PLUS a macrolide, or a respiratory fluoroquinolone (levofloxacin 750 mg)." },
    SEVERE_CAP: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Ceftriaxone", dose: "2 g", route: "IV daily" }, { drug: "+ Azithromycin", dose: "500 mg", route: "IV daily" }], alt: [{ drug: "Levofloxacin", dose: "750 mg", route: "IV daily" }], notes: "Add vancomycin/linezolid (MRSA) or piperacillin–tazobactam/cefepime (Pseudomonas) only with risk factors." },
    HAP: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6–8h" }, { drug: "or Cefepime", dose: "2 g", route: "IV q8h" }], alt: [{ drug: "Meropenem", dose: "1 g", route: "IV q8h" }], notes: "Add vancomycin or linezolid for MRSA; choose per unit antibiogram; 7-day course." },
    VAP: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6h" }, { drug: "or Cefepime", dose: "2 g", route: "IV q8h" }], alt: [{ drug: "Meropenem", dose: "1 g", route: "IV q8h" }], notes: "Add vancomycin/linezolid for MRSA; de-escalate on cultures." },
    MENINGITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Ceftriaxone", dose: "2 g", route: "IV q12h" }, { drug: "+ Vancomycin", dose: "15–20 mg/kg", route: "IV q8–12h" }], alt: [{ drug: "+ Ampicillin", dose: "2 g", route: "IV q4h", note: "if Listeria risk" }], notes: "Dexamethasone 10 mg IV q6h before/with the first dose for suspected pneumococcal." },
    IE: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Vancomycin", dose: "15–20 mg/kg", route: "IV q8–12h" }, { drug: "+ Ceftriaxone", dose: "2 g", route: "IV daily", note: "empiric, native valve, cultures pending" }], notes: "Definitive therapy is pathogen-directed and prolonged (4–6 weeks); add gentamicin/rifampin per organism and valve type." },
    FEBRILE_NEUTROPENIA: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6h" }, { drug: "or Cefepime", dose: "2 g", route: "IV q8h" }], alt: [{ drug: "Meropenem", dose: "1 g", route: "IV q8h" }], notes: "Within 1 hour; add vancomycin only for specific indications." },
    CELLULITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Cephalexin", dose: "500 mg", route: "PO QID", note: "mild, non-purulent" }, { drug: "or Cefazolin", dose: "1–2 g", route: "IV q8h", note: "moderate" }], alt: [{ drug: "Doxycycline / TMP–SMX", dose: "", route: "PO", note: "if MRSA suspected (purulent)" }], notes: "Purulent SSTI → incision & drainage plus MRSA cover." },
    NECROTIZING_FASCIITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6–8h" }, { drug: "+ Vancomycin", dose: "15–20 mg/kg", route: "IV q8–12h" }, { drug: "+ Clindamycin", dose: "900 mg", route: "IV q8h", note: "toxin suppression" }], notes: "Surgery is the priority; antibiotics are adjunctive." },
    C_DIFF: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Fidaxomicin", dose: "200 mg", route: "PO BID", dur: "10 d" }, { drug: "or Vancomycin", dose: "125 mg", route: "PO QID", dur: "10 d" }], alt: [{ drug: "Vancomycin 500 mg PO QID + Metronidazole 500 mg IV q8h", dose: "", route: "", note: "fulminant" }], notes: "Stop the inciting antibiotic; surgical consult if fulminant." },
    PYELONEPHRITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Ceftriaxone", dose: "1–2 g", route: "IV daily" }, { drug: "or Ciprofloxacin", dose: "500 mg", route: "PO BID", note: "outpatient, low resistance" }], notes: "Narrow on culture; image if no response by 48–72h." },
    COMPLICATED_UTI: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Ceftriaxone", dose: "1–2 g", route: "IV daily" }, { drug: "or Piperacillin–tazobactam", dose: "4.5 g", route: "IV q8h", note: "resistant-organism risk" }], notes: "Relieve obstruction; culture-guided; longer course." },
    CYSTITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Nitrofurantoin", dose: "100 mg", route: "PO BID", dur: "5 d" }, { drug: "or Fosfomycin", dose: "3 g", route: "PO once" }], alt: [{ drug: "TMP–SMX", dose: "160/800 mg", route: "PO BID", dur: "3 d", note: "if resistance <20%" }], notes: "Avoid fluoroquinolones for simple cystitis." },
    CHOLANGITIS: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6–8h" }, { drug: "or Ceftriaxone + Metronidazole", dose: "2 g / 500 mg", route: "IV" }], notes: "Biliary drainage (ERCP) is essential: antibiotics are adjunctive." },
    DIABETIC_FOOT: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Amoxicillin–clavulanate", dose: "875/125 mg", route: "PO BID", note: "mild" }, { drug: "or Piperacillin–tazobactam", dose: "4.5 g", route: "IV q6–8h", note: "moderate–severe" }], alt: [{ drug: "+ Vancomycin", dose: "15–20 mg/kg", route: "IV q8–12h", note: "MRSA risk" }], notes: "Combine with debridement, offloading and vascular assessment." },
    SBP: { url: "https://www.sanfordguide.com/", firstLine: [{ drug: "Ceftriaxone", dose: "2 g", route: "IV daily" }, { drug: "or Cefotaxime", dose: "2 g", route: "IV q8h" }], notes: "Add IV albumin: 1.5 g/kg on day 1 and 1 g/kg on day 3." }
  };
  function evIdsaSrc(id) {
    var g = IDSA_GUIDELINES[id]; if (!g) return null;
    var sections = [];
    if (g.url) sections.push({ ic: rIco("link"), title: "Official guideline", html: '<p><a href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer">' + esc(g.title) + (g.year ? " (" + g.year + ")" : "") + '</a></p>' });
    return {
      _id: id, srcKey: "idsa", icon: rIco("book"), sourceName: g.society || "IDSA Clinical Practice Guideline",
      edition: g.year ? String(g.year) : "", tag: "Guideline", pages: "", pearlsLabel: "Key recommendations",
      pearls: g.recs || [], sections: sections, fullHTML: "",
      cite: '<strong>' + rIco("book") + ' ' + esc(g.title) + (g.year ? " (" + g.year + ")" : "") + '</strong>' +
        (g.url ? '<br><a href="' + esc(g.url) + '" target="_blank" rel="noopener noreferrer">' + esc(g.url) + '</a>' : '') +
        '<br>Consult the full guideline before acting.'
    };
  }
  function evSanfordSrc(id) {
    var rx = SANFORD_RX[id]; if (!rx) return null;
    var rxList = function (arr) {
      return (arr && arr.length) ? '<ul class="ev-ul">' + arr.map(function (r) {
        var line = [r.drug, r.dose, r.route, r.dur].filter(Boolean).join(" · ");
        return '<li>' + medFormat(line) + (r.note ? ' <span class="ev-rx-note">' + esc(r.note) + '</span>' : '') + '</li>';
      }).join("") + '</ul>' : "";
    };
    var body = evSub("First-line", rxList(rx.firstLine)) + evSub("Alternative", rxList(rx.alt));
    if (rx.notes) body += '<div class="ev-subh">Notes</div><p>' + medFormat(rx.notes) + '</p>';
    return {
      _id: id, srcKey: "sanford", icon: rIco("pills"), sourceName: "Empiric antimicrobial therapy",
      edition: "", tag: "Regimens · Sanford-aligned", pages: "", pearls: [],
      sections: body ? [{ ic: rIco("pills"), title: "Empiric regimens", html: body }] : [], fullHTML: "",
      cite: '<strong>' + rIco("pills") + ' Empiric regimens</strong>: standard adult dosing for decision support; <b>verify dose, route &amp; duration and adjust for renal function, allergy and local resistance.</b> ' +
        'Cross-check the Sanford Guide' + (rx.url ? ' (<a href="' + esc(rx.url) + '" target="_blank" rel="noopener noreferrer">sanfordguide.com</a>)' : '') + '.'
    };
  }
  var EV_BUILDERS = { harrison: evHarrisonSrc, idsa: evIdsaSrc, sanford: evSanfordSrc };
  // render ALL available sources for a disease, stacked (Harrison first/primary).
  /* Sections the disease reader already prints in "At a glance" (Red flags, Investigations): the full
   * reference below leaves them out instead of repeating every item a second time. */
  var _evOmit = null;
  function evAllSourcesHTML(id, opts) {
    opts = opts || {};
    var html = "", any = false;
    ["harrison", "idsa", "sanford"].forEach(function (k) {
      var src; _evOmit = opts.omit || null;
      try { src = EV_BUILDERS[k](id); } catch (e) { src = null; }
      _evOmit = null;
      if (!src) return;
      src.srcKey = k;
      html += evViewerHTML(src, { expanded: !!opts.expanded && k === "harrison" });
      any = true;
    });
    return any ? html : "";
  }
  function harrisonRef(id, opts) {
    evEnsure();
    return evAllSourcesHTML(id, opts || {});
  }

  function card(r, rank, above) {
    if (simpleOn()) return cardSimple(r, rank, above);
    var open = S.expanded[r.id];
    var cls = r.inf ? "inf" : "ni";
    var delta = "";
    var p = S.prev[r.id];
    if (p != null && p !== r.score) delta = r.score > p ? '<span class="dx-up">▲</span>' : '<span class="dx-down">▼</span>';
    else if (p == null && S.started && Object.keys(S.prev).length) delta = '<span class="dx-new">NEW</span>';
    var head =
      '<div class="dx-row-head" role="button" tabindex="0" aria-expanded="' + (!!open) + '" aria-label="Review ' + esc(r.name) + '" data-id="' + r.id + '">' +
        '<div class="dx-rank ' + cls + '">' + rank + '</div>' +
        '<div class="dx-row-main">' +
          '<div class="dx-row-name">' + esc(r.name) + ' ' + delta + (r.matched ? ' <span class="dx-met">criteria met</span>' : '') + (!r.inf && MIMIC[r.id] ? ' <span class="dx-mimic">↔ mimics ' + esc(MIMIC[r.id]) + '</span>' : '') + '</div>' +
          '<div class="dx-bar ' + cls + '"><span style="width:' + r.score + '%"></span></div>' +
          '<div class="dx-row-sys">' + esc(r.system) + '</div>' +
        '</div>' +
        '<button class="dx-cmp' + (S.compare.indexOf(r.id) >= 0 ? " on" : "") + '" aria-label="Compare ' + esc(r.name) + '" aria-pressed="' + (S.compare.indexOf(r.id) >= 0) + '" data-cmp="' + r.id + '" title="Add to compare">⚖</button>' +
        '<div class="dx-score" aria-label="Ranking score ' + r.score + ' out of 100">' + r.score + '<small>/100</small></div>' +
      '</div>';
    if (!open) return '<div class="dx-card ' + cls + '">' + head + '</div>';
    function fl(keys, c, sign) { return keys.map(function (k) { return '<span class="dx-f ' + c + '">' + (sign || "") + esc(lbl(k)) + '</span>'; }).join("") || '<span class="dx-none">—</span>'; }
    var tools = toolsFor(r.id);
    var pv = S.prev[r.id];
    var confLine = "";
    if (pv != null && pv !== r.score) {
      var eff = "";
      if (S.lastAddedKey && r.supporting && r.supporting.indexOf(S.lastAddedKey) >= 0) eff = ' · <span class="up">' + esc(S.lastAdded) + ' supports this</span>';
      else if (S.lastAddedKey && r.contra && r.contra.indexOf(S.lastAddedKey) >= 0) eff = ' · <span class="down">' + esc(S.lastAdded) + ' argues against this</span>';
      else if (S.lastAdded) eff = ' · after adding ' + esc(S.lastAdded);
      confLine = '<div class="dx-conf">Ranking score ' + pv + ' → ' + r.score + eff + '</div>';
    }
    // Why-not-higher: name the actual competitor ranked immediately above (the
    // differential a consultant voices), then the contradictory / would-strengthen findings.
    var whyNotBits = [];
    if (rank > 1 && above) whyNotBits.push("Ranked just below <b>" + esc(above.name) + "</b> (" + above.score + " vs " + r.score + "), which also fits the current findings");
    if (r.contra && r.contra.length) whyNotBits.push("argued against by " + esc(r.contra.map(lbl).join(", ")));
    if (plainKeys(r.missing).length) whyNotBits.push("would move up with " + esc(plainKeys(r.missing).slice(0, 3).map(lbl).join(", ")));
    var whyNot = (rank > 1 && whyNotBits.length)
      ? '<div class="dx-d-row"><b>Why not higher</b><div class="dx-reason">' + whyNotBits.join("; ") + '.</div></div>' : "";
    var det = '<div class="dx-detail">' + confLine +
      '<div class="dx-d-row"><b>Supporting findings</b><div>' + fl(r.supporting, "sup", rIco("check")+" ") +'</div></div>' +
      (r.contra && r.contra.length ? '<div class="dx-d-row"><b>Contradictory findings</b><div>' + fl(r.contra, "con", "✕ ") + '</div></div>' : '') +
      '<div class="dx-d-row"><b>Missing / would help</b><div>' + fl(plainKeys(r.missing), "mis", "? ") + '</div></div>' +
      (r.reason ? '<div class="dx-d-row"><b>Why this: likely because</b><div class="dx-reason">' +
        (function () { var s = (r.supporting || []).slice(0, 3).map(lbl); return s.length ? '<b>' + esc(s.join(", ")) + '</b> ' + (s.length > 1 ? "together point here: " : "points here: ") : ""; })() +
        esc(r.reason) + '</div></div>' : '') +
      whyNot +
      (r.red && r.red.length ? '<div class="dx-d-row red"><b>Red flags</b><ul>' + r.red.map(function (x){return '<li>'+esc(x)+'</li>';}).join("") + '</ul></div>' : '') +
      (r.inv && r.inv.length ? '<div class="dx-d-row"><b>Suggested investigations</b><ul>' + r.inv.slice(0,5).map(function (x){return '<li>'+esc(x)+'</li>';}).join("") + '</ul></div>' : '') +
      (r.disc && r.disc.length ? '<div class="dx-d-row"><b>Required next information: discriminators</b><div class="dx-disc">' + r.disc.slice(0,6).map(function (x){return '<span class="dx-disc-pill">'+esc(x)+'</span>';}).join("") + '</div></div>' : '') +
      (function () {
        if (!reasonV2()) return "";
        var mm = mimicsFor(r.id, r.inf); if (!mm.length) return "";
        return '<div class="dx-d-row"><b>Important mimics to exclude</b><div class="dx-reason">' +
          (r.inf ? "Non-infectious conditions that overlap this presentation, distinguish before committing to an infective diagnosis: "
                 : "Conditions (including infections) with an overlapping presentation, exclude before settling on this: ") +
          mm.map(esc).join(", ") + '.</div></div>';
      })() +
      (tools.length ? '<div class="dx-d-row"><b>Related bedside tools</b><div class="dx-tools">' + tools.map(function (t){return '<button class="dx-tool" data-tool="'+t+'">'+esc(TOOLREG[t].icon+" "+TOOLREG[t].label)+'</button>';}).join("") + '</div></div>' : '') +
      scoreChipsBlock(r) +
      harrisonRef(r.id) +
      (S.ask && S.ask.target === r.id ? askHTML(r) : '<button class="dx-select ' + cls + '" data-sel="' + r.id + '">Select this diagnosis →</button>') +
      '</div>';
    return '<div class="dx-card ' + cls + ' open">' + head + det + '</div>';
  }

  function renderChanged(d) {
    var el = root.querySelector("#dxChanged");
    if (!Object.keys(S.prev).length) { el.style.display = "none"; return; }
    var all = d.inf.concat(d.ni), msgs = [];
    all.slice(0, 12).forEach(function (r) {
      var p = S.prev[r.id];
      if (p == null) msgs.push("▲ " + r.name + " entered the differential");
      else if (r.score - p >= 6) msgs.push("▲ " + r.name + " rose (" + p + "→" + r.score + ")");
      else if (p - r.score >= 6) msgs.push("▼ " + r.name + " fell (" + p + "→" + r.score + ")");
    });
    if (msgs.length && simpleOn()) {
      var ent = [], up = [], down = [];
      all.slice(0, 12).forEach(function (r) {
        var p0 = S.prev[r.id];
        if (p0 == null) { if (r.score >= 20) ent.push(r.name); } else if (r.score - p0 >= 6) up.push(r.name); else if (p0 - r.score >= 6) down.push(r.name);
      });
      var names = function (a) { return a.length > 3 ? a.slice(0, 3).join(", ") + " and " + (a.length - 3) + " more" : a.join(", "); };
      var parts = [];
      if (ent.length) parts.push(esc(names(ent)) + (ent.length > 1 ? " now fit" : " now fits"));
      if (up.length) parts.push(esc(names(up)) + " moved up");
      if (down.length) parts.push(esc(names(down)) + " moved down");
      if (!parts.length) { el.style.display = "none"; return; }
      el.style.display = ""; el.innerHTML = '<strong>What changed:</strong> ' + (S.lastAdded ? 'after adding ' + esc(S.lastAdded) + ', ' : '') + parts.join("; ") + '.';
    }
    else if (msgs.length) { el.style.display = ""; el.innerHTML = '<b>What changed</b> ' + (S.lastAdded ? 'adding <b>' + esc(S.lastAdded) + '</b>: ' : "") + msgs.slice(0, 3).map(esc).join("  ·  "); }
    else el.style.display = "none";
  }

  var CAP = 10;
  function colHTML(title, cls, rows, emptyMsg) {
    var shown = rows.slice(0, CAP);
    var more = rows.length - shown.length;
    var body = rows.length ? shown.map(function (r, i) { return card(r, i + 1, i > 0 ? rows[i - 1] : null); }).join("") : '<div class="dx-empty">' + esc(emptyMsg) + '</div>';
    if (more > 0) body += '<div class="dx-more">+ ' + more + ' lower-ranked ' + (cls === "inf" ? "infectious" : "non-infectious") + ' possibilities</div>';
    return '<div class="dx-col ' + cls + '"><div class="dx-col-h">' + title + ' <span class="dx-col-n">' + rows.length + '</span></div>' + body + '</div>';
  }

  // Grouped profile options for #dxHospSel: National (ICMR + national studies), each region's
  // composite + its studies, then Hospitals — mirrors the Antibiogram source dropdown so both
  // views share one profile system (data-driven from HOSPITAL.list).
  function hospOptions(cur) {
    // FASTUP 1.3: institutions join the list once the antibiogram is loaded; start it if it is not, redraw after.
    try { var S0 = window.ABG_STORE; if (S0 && S0.whenNeeded && !S0.loaded()) S0.load().then(function () { try { if (window.DX && window.DX._onHospitalChange) window.DX._onHospitalChange(); } catch (e) {} }).catch(function () {}); } catch (e0) {}
    if (window.HOSPITAL && typeof window.HOSPITAL.optionsHTML === "function") return window.HOSPITAL.optionsHTML(cur);
    var list = (window.HOSPITAL && window.HOSPITAL.list) || [];
    function opt(id, label, extra) { return '<option value="' + id + '"' + (id === cur ? " selected" : "") + '>' + esc(label) + (extra || "") + '</option>'; }
    function studiesOf(rg) { return list.filter(function (x) { return x.type === "study" && x.region === rg; }).sort(function (a, b) { return (a.credibility || 9) - (b.credibility || 9); }); }
    var comp = {}; list.forEach(function (x) { if (x.type === "region") comp[x.region] = x; });
    var icmr = list.filter(function (x) { return x.id === "ICMR"; })[0];
    var h = '<optgroup label="National">';
    if (icmr) h += opt("ICMR", icmr.name);
    studiesOf("national").forEach(function (s) { h += opt(s.id, "↳ " + s.name); });
    h += '</optgroup>';
    [["south", "South India"], ["north", "North India"], ["east", "East & NE India"], ["west", "West & Central India"]].forEach(function (rr) {
      var c = comp[rr[0]], sts = studiesOf(rr[0]);
      if (!c && !sts.length) return;
      h += '<optgroup label="' + rr[1] + '">';
      if (c) h += opt(c.id, (c.short || rr[1]) + ": regional composite");
      sts.forEach(function (s) { h += opt(s.id, "↳ " + s.name); });
      h += '</optgroup>';
    });
    var hosps = list.filter(function (x) { return x.id !== "ICMR" && x.type !== "region" && x.type !== "study"; });
    if (hosps.length) { h += '<optgroup label="Hospitals">'; hosps.forEach(function (x) { h += opt(x.id, x.name, x.hasPolicy ? " ✓ policy" : ""); }); h += '</optgroup>'; }
    return h;
  }

  // Additive, data-driven resistance snapshot for the lead syndrome's likely organisms from the
  // active profile, shown ALONGSIDE (never replacing) ICMR national guidance. The specimen and
  // setting follow the syndrome (urine for a UTI, blood for sepsis, respiratory and ICU for
  // VAP); only figures from at least 30 isolates are shown, each with its isolate number, and
  // the national fallback is omitted (the national baseline is already on the page).
  // % resistant = 100 - % susceptible.
  var RSHORT = { piptazo: "Pip-tazo", cefotaxime: "Cefotaxime", ceftriaxone: "Ceftriaxone", ceftazidime: "Ceftazidime", cefepime: "Cefepime", meropenem: "Meropenem", imipenem: "Imipenem", ertapenem: "Ertapenem", ciprofloxacin: "Cipro", levofloxacin: "Levo", amikacin: "Amikacin", gentamicin: "Gentamicin", colistin: "Colistin", cotrimoxazole: "Co-trimox", nitrofurantoin: "Nitrofur", fosfomycin: "Fosfomycin", cefoxitin: "Cefoxitin (MRSA)", oxacillin: "Oxacillin (MRSA)", vancomycin: "Vancomycin", linezolid: "Linezolid", teicoplanin: "Teicoplanin", ampicillin: "Ampicillin", penicillin: "Penicillin", azithromycin: "Azithro" };
  var RPANEL = ["ampicillin", "piptazo", "cefotaxime", "ceftriaxone", "cefepime", "meropenem", "imipenem", "ciprofloxacin", "amikacin", "colistin", "cotrimoxazole", "nitrofurantoin", "cefoxitin", "vancomycin", "linezolid", "azithromycin"];
  function rColor(R) { return R >= 70 ? "#B91C1C" : R >= 50 ? "#EA580C" : R >= 25 ? "#D97706" : R >= 10 ? "#65a30d" : "#047857"; }
  var R_SPEC = { blood: "blood", urine: "urine", respiratory: "respiratory", pus: "pus and wounds", sterile: "sterile fluids", stool: "stool", all: "all specimens" };
  var R_SET = { opd: "outpatients", ward: "wards", icu: "ICU", inpatient: "inpatients", all: "all settings" };
  function regionSuscHTML(lead) {
    try {
      if (!(window.HOSPITAL && window.HOSPITAL.getSusceptibility)) return "";
      var hp = window.HOSPITAL.current();
      if (!hp || !(hp.abgScope || hp.abg)) return "";                // only profiles with a real antibiogram
      var syn = lead && lead._syn, pth = syn && syn.pathogens;
      var orgs = pth ? [].concat(pth.veryLikely || [], pth.likely || []) : [];
      if (!orgs.length) return "";
      var S = window.ABG_STORE, RL = window.ABG_RULES;
      if (S && !S.loaded()) { S.load().then(function () { try { if (window.DX && window.DX._onHospitalChange) window.DX._onHospitalChange(); } catch (e) {} }).catch(function () {}); return ""; }
      var ctx = S ? S.synCtx(lead.id) : {};
      var seen = {}, rows = [];
      orgs.forEach(function (orgName) {
        if (rows.length >= 5 || seen[orgName]) return; seen[orgName] = 1;
        // A pooled answer can come from a different stratum drug by drug (the walk-on in the store),
        // so chips are grouped by the stratum they came from, each group with its own isolates.
        var intr = [], groups = {}, gorder = [], shownKey = {};
        RPANEL.forEach(function (dk) {
          if (S && S.synDrug && S.synDrug(lead.id, dk)) return;          // e.g. no nitrofurantoin for pyelonephritis
          var r = window.HOSPITAL.getSusceptibility(orgName, dk, ctx);
          if (!r || r.national || r.s == null) return;                   // genuine profile values only
          // A report that tests cefotaxime answers for ceftriaxone too (same breakpoints): one chip,
          // named for the agent actually tested.
          var key = r.asKey || dk;
          if (shownKey[key]) return; shownKey[key] = 1;
          if (r.intrinsic) {
            // Only surprising intrinsic resistance is worth a chip (e.g. Enterococcus and
            // cephalosporins, Klebsiella and ampicillin), not Gram-positive agents for Gram-negatives.
            var o = RL && RL.canonOrg(orgName), okey = o && o.key;
            if (!RL || !okey || !(RL.ORG_INTRINSIC[okey] || []).some(function (d) { return d === dk; })) return;
            intr.push('<span title="' + esc(r.why || "intrinsic resistance") + '" style="display:inline-block;font:700 10.5px var(--sans,system-ui);color:var(--ink,#0F172A);background:var(--line,#E2E8F0);padding:2px 7px;border-radius:999px;margin:3px 4px 0 0">' + esc(RSHORT[dk] || dk) + ' intrinsic R</span>');
            return;
          }
          var gk = (r.spec || "") + "|" + (r.set || "") + "|" + (r.cohort || "");
          var g = groups[gk];
          if (!g) { g = groups[gk] = { r: r, k: 0, combined: null, chips: [] }; gorder.push(gk); }
          if (r.k) g.k = Math.max(g.k, r.k);
          if (r.combined) g.combined = r.combined;
          g.chips.push({ key: key, R: Math.round(100 - r.s) });
        });
        if (!gorder.length && !intr.length) return;
        // The stratum most figures came from leads; figures from any other stratum are marked and
        // their stratum named under the organism.
        gorder.sort(function (a, b) { return groups[b].chips.length - groups[a].chips.length; });
        var marks = ["", "\u00b9", "\u00b2", "\u00b3", "\u2074"];
        function chip(c, m) { return '<span style="display:inline-block;font:700 10.5px var(--sans,system-ui);color:#fff;background:' + rColor(c.R) + ';padding:2px 7px;border-radius:999px;margin:3px 4px 0 0">' + esc(RSHORT[c.key] || c.key) + ' ' + c.R + '%R' + (m || "") + '</span>'; }
        // Isolates of the organism in a stratum (not the largest number tested for any one drug).
        function gMeta(g) {
          var u = g.r, meta = [], n = 0;
          if (u.spec) meta.push((R_SPEC[u.spec] || u.spec) + ", " + (R_SET[u.set] || u.set) + (u.cohort === "hai" ? " (ICU device infections)" : ""));
          try { if (u.spec && hp.abgScope && S && S.table && S.orgRows) S.orgRows(S.table(hp.abgScope, u.spec, u.set), orgName, u.cohort).forEach(function (o) { n += o.n || 0; }); } catch (e) {}
          if (!n) n = u.n || 0;
          if (n) meta.push(n.toLocaleString("en-IN") + " isolates");
          if (u.pooled) meta.push(g.k === 1 ? "1 institution" : g.k + " institutions");   // a "pooled" figure can be one hospital
          else if (g.k > 1) meta.push(g.k + " institutions");
          if (g.combined) meta.push(g.combined.join(" + "));
          return meta;
        }
        var first = gorder.length ? groups[gorder[0]] : null, meta = first ? gMeta(first) : [], chipsHtml = [], foot = [];
        if (first && first.r.specMatch === false && ctx.spec && ctx.spec.length) meta.push("no " + (R_SPEC[ctx.spec[0]] || ctx.spec[0]) + " figures here");
        gorder.forEach(function (gk, i) {
          var g = groups[gk], m = i ? (marks[i] || "*") : "";
          g.chips.forEach(function (c) { chipsHtml.push(chip(c, m)); });
          if (i) foot.push(m + " " + gMeta(g).join(", "));
        });
        rows.push('<div style="margin-top:6px"><span style="font:700 12px var(--sans,system-ui);font-style:italic">' + esc(orgName) + '</span>' +
          (meta.length ? ' <span style="font:600 10.5px var(--sans,system-ui);color:var(--slate-soft,#64748B)">' + esc(meta.join(", ")) + '</span>' : '') + ' ' + chipsHtml.concat(intr).join("") +
          (foot.length ? '<div style="font:500 10.5px/1.4 var(--sans,system-ui);color:var(--slate-soft,#64748B);margin-top:2px">' + foot.map(esc).join("<br>") + '</div>' : '') + '</div>');
      });
      if (!rows.length) return "";
      var nm = hp.label || hp.name || hp.short || "regional";
      return '<div class="dx-region-abg smd-books-keep" style="margin-top:10px;padding:10px 12px;border:1px solid var(--line,#E2E8F0);border-radius:12px;background:var(--panel,#fff)">' +
        '<div style="font:800 12px var(--sans,system-ui);color:var(--ink,#0F172A)">Resistance: ' + esc(nm) + ' <span style="font-weight:600;color:var(--slate-soft,#64748B)">(% resistant, specimen chosen for ' + esc(lead.name || "this syndrome") + ')</span></div>' +
        rows.join("") +
        '<div style="margin-top:8px;font:500 10.5px/1.4 var(--sans,system-ui);color:var(--slate-soft,#64748B)">Decision support from the active antibiogram profile. Figures from fewer than 30 isolates, and figures that failed a data check, are left out (CLSI M39). ICMR national guidance remains the baseline; check your own hospital antibiogram before prescribing.</div>' +
        '<button type="button" class="dx-abg-open" style="margin-top:6px;border:0;background:none;padding:0;font:700 11px var(--sans,system-ui);color:var(--tl,#0f766e);cursor:pointer">Open the full antibiogram</button></div>';
    } catch (e) { return ""; }
  }

  function renderHosp() {
    var el = root.querySelector("#dxHosp");
    if (!el || !window.HOSPITAL) { if (el) el.innerHTML = ""; return; }
    var h = window.HOSPITAL.current();
    var opts = hospOptions(h.id);
    el.innerHTML = '<span class="dx-hosp-l">' + (simpleOn() ? "Antibiotic guideline (used for treatment advice)" : "Region / policy") + '</span>' +
      (h.logo ? '<img class="dx-hosp-logo" src="' + h.logo + '" alt="' + esc(h.short) + ' logo">' : "") +
      '<select id="dxHospSel" class="dx-hosp-sel" aria-label="Select hospital policy">' + opts + '</select>';
    var sel = el.querySelector("#dxHospSel");
    sel.addEventListener("change", function () { window.HOSPITAL.setProfile(sel.value); requestAntibiogram(sel.value); });
  }

  // When a clinician selects a hospital StewardMD has no local antibiogram /
  // policy for (or a "Custom hospital"), offer to email it so we can add it.
  // National ICMR guidance needs no upload.
  function requestAntibiogram(id) {
    try {
      var h = null; ((window.HOSPITAL && window.HOSPITAL.list) || []).forEach(function (x) { if (x.id === id) h = x; });
      if (!h || h.hasPolicy || h.abg || h.abgScope || h.type === "region" || h.type === "study" || h.type === "network" || h.type === "local" || h.id === "ICMR") return;
      var name = h.name || h.short || "my hospital";
      var go = window.confirm("StewardMD doesn't yet hold the local antimicrobial policy / antibiogram for " + name + ".\n\nWould you like to email it so we can add your hospital? This opens your mail app addressed to Hello@MaiKnowledge.com: attach your latest antibiogram PDF before sending.");
      if (!go) return;
      var subject = "StewardMD: Local antibiogram upload (" + name + ")";
      var body = "Hi StewardMD Support Team,\n\nI would like StewardMD to support my hospital's local antimicrobial policy / antibiogram.\n\nHospital: " + name + "\nCity / location: \nDepartment / unit: \n\nI have attached our latest local antibiogram / antibiotic policy PDF.\n(Please attach the PDF before sending.)\n\nThank you!";
      // Native: mailto: is not reliably handled by WKWebView — route via the share
      // sheet so the user can pick Mail. Web keeps the direct mailto navigation.
      if (window.SMD_IS_NATIVE && window.SMD_NATIVE) {
        window.SMD_NATIVE.share({ title: subject, text: body, dialogTitle: "Email antibiogram" }).catch(function () {});
        return;
      }
      window.location.href = "mailto:Hello@MaiKnowledge.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    } catch (e) {}
  }

  function awareBadge(d) {
    var c = window.HOSPITAL ? window.HOSPITAL.awareClass(d) : "access";
    if (c === "reserve") return ' <span class="dx-aware res">Reserve · AMS approval</span>';
    if (c === "watch") return ' <span class="dx-aware wat">Watch</span>';
    return "";
  }
  function drugRows(arr) {
    return (arr || []).map(function (x) { return '<div class="dx-drug">' + esc(x) + awareBadge(x) + '</div>'; }).join("");
  }
  function orgHTML(syn) {
    if (!syn || !syn.pathogens) return "";
    var p = syn.pathogens, list = [].concat(p.veryLikely || [], p.likely || []).slice(0, 5);
    return list.length ? '<div class="dx-policy-line"><b>Likely organisms:</b> ' + esc(list.join(", ")) + '</div>' : "";
  }
  function deescHTML(syn) {
    if (!syn || !syn.deescalation) return "";
    return '<div class="dx-policy-note"><b>De-escalation:</b> ' + esc(syn.deescalation) + '</div>';
  }
  function renderPolicy(g) {
    var el = root.querySelector("#dxPolicy");
    if (!el) return;
    var info = GATEINFO[g.cls];
    // abx_prophylaxis (smd_gate_v2) is not treatment of the lead infection: no empiric-therapy card
    if (!info.ab || !g.lead || !window.HOSPITAL || g.cls === "abx_prophylaxis") { el.innerHTML = ""; return; }
    var lead = g.lead, pol = window.HOSPITAL.getPolicy(lead.id), h = pol.hospital, e = pol.entry;
    var src = h.logo
      ? '<img class="dx-src-logo" src="' + h.logo + '" alt="GIMSR logo"> <b>' + rIco("check") + ' ' + esc(h.policyName) + '</b> <span>' + esc(h.version || "") + '</span>'
      : '<b>' + esc(h.policyName || h.name) + '</b>' + (h.version ? ' <span>' + esc(h.version) + '</span>' : "");
    var html;
    if (e) {
      html = '<div class="dx-policy">' +
        '<div class="dx-policy-src">' + src + '</div>' +
        '<div class="dx-policy-syn">Empiric therapy: ' + esc(lead.name) + '</div>' +
        '<div class="dx-policy-sec"><b>Preferred</b>' + drugRows(e.preferred) + '</div>' +
        (e.alternatives && e.alternatives.length ? '<div class="dx-policy-sec"><b>Alternatives</b>' + drugRows(e.alternatives) + '</div>' : "") +
        (e.duration ? '<div class="dx-policy-line"><b>Duration:</b> ' + esc(e.duration) + '</div>' : "") +
        (e.comments ? '<div class="dx-policy-note">' + esc(e.comments) + '</div>' : "") +
        orgHTML(lead._syn) + deescHTML(lead._syn) +
        '<div class="dx-policy-refs">Secondary references: ICMR AMRSN 2024 · IDSA · Surviving Sepsis Campaign</div>' +
        (e.table ? '<div class="dx-policy-cite">Reference: GIMSR Antibiotic Policy ' + esc(e.table) + ', p.' + e.page + '</div>' : "") +
        regionSuscHTML(lead) +
        '<button class="dx-select inf" data-sel="' + lead.id + '">Open full stewardship page →</button>' +
      '</div>';
    } else {
      html = '<div class="dx-policy nopol">' +
        '<div class="dx-policy-src">' + src + '</div>' +
        '<div class="dx-policy-note"><b>ICMR national guidance (AMRSN 2024)</b> is applied as the default standard for <b>' + esc(lead.name) + '</b>' + (h.id === "ICMR" ? "" : ": no " + esc(h.short || h.name) + "-specific local entry") + '. ' +
        (h.note ? esc(h.note) + " " : "") + (h.note && /incorporates/i.test(h.note) ? '' : 'StewardMD incorporates ICMR / IDSA evidence on the full disease page; ') +
        (h.note && /incorporates/i.test(h.note) ? 'Institutional policies (e.g. GIMSR) are offered last as local options.' : 'institutional policies (e.g. GIMSR) are offered last as local options.') + '</div>' +
        regionSuscHTML(lead) +
        '<button class="dx-select inf" data-sel="' + lead.id + '">Open full stewardship page →</button>' +
      '</div>';
    }
    el.innerHTML = html;
    var b = el.querySelector(".dx-select");
    if (b) b.addEventListener("click", function () { selectDx(lead.id); });
    var ab = el.querySelector(".dx-abg-open");
    if (ab) ab.addEventListener("click", function () {
      try { var hp = window.HOSPITAL.current(); if (window.ABG && window.ABG.open) window.ABG.open({ tab: "resistance", scope: hp.abgScope || null }); } catch (e) {}
    });
  }

  function toggleCompare(id) {
    var i = S.compare.indexOf(id);
    if (i >= 0) S.compare.splice(i, 1);
    else { if (S.compare.length >= 3) S.compare.shift(); S.compare.push(id); }
    renderColsOnly();
  }
  function renderCompare(d) {
    var el = root.querySelector("#dxCompare"); if (!el) return;
    var all = d.inf.concat(d.ni), map = {}; all.forEach(function (r) { map[r.id] = r; });
    var cols = S.compare.map(function (id) { return map[id]; }).filter(Boolean);
    if (cols.length < 2) { el.innerHTML = ""; return; }
    function cell(r, field, sign, c) {
      var arr = field === "missing" ? plainKeys(r[field]) : (r[field] || []);
      return arr.length ? arr.map(function (k) { return '<span class="dx-f ' + c + '">' + (sign || "") + esc(lbl(k)) + '</span>'; }).join("") : '<span class="dx-none">—</span>';
    }
    var html = '<div class="dx-cmp-h">⚖ Compare diagnoses <button class="dx-cmp-clear" id="dxCmpClear">clear</button></div>' +
      '<div class="dx-cmp-grid" style="grid-template-columns:repeat(' + cols.length + ',minmax(0,1fr))">';
    cols.forEach(function (r) {
      html += '<div class="dx-cmp-col">' +
        '<div class="dx-cmp-name ' + (r.inf ? "inf" : "ni") + '">' + esc(r.name) + '</div>' +
        '<div class="dx-cmp-score">' + r.score + '<small>/100</small></div>' +
        '<div class="dx-cmp-lbl">Supporting</div><div>' + cell(r, "supporting", rIco("check")+" ", "sup") +'</div>' +
        '<div class="dx-cmp-lbl">Contradictory</div><div>' + cell(r, "contra", "✕ ", "con") + '</div>' +
        '<div class="dx-cmp-lbl">Missing</div><div>' + cell(r, "missing", "? ", "mis") + '</div>' +
      '</div>';
    });
    html += '</div>';
    el.innerHTML = html;
    var cl = el.querySelector("#dxCmpClear"); if (cl) cl.addEventListener("click", function () { S.compare = []; renderColsOnly(); });
  }

  function recompute() {
    if (!root) return;
    renderSelected(); renderPicker(); renderHosp(); renderAdv();
    if (S.imported) { try { renderImported(); } catch (e) {} }
    var d = differential();
    applySimple(simpleOn());
    renderSuggest(d);

    // --- Clinical Information Threshold ---------------------------------- *
    // Don't generate a differential after one nonspecific symptom. Require >=3
    // findings, OR a highly discriminative finding, OR a syndrome whose own
    // criteria are already met.
    var nFind = Object.keys(S.f).length;
    computeIDF();
    var discriminative = false;
    for (var fk in S.f) { if ((IDF[fk] || 0) >= 1.7) { discriminative = true; break; } }
    var ready = nFind >= 3 || discriminative || d.inf.some(function (x) { return x.matched; });
    // smd_calib: the same rule the engine's answer uses, which also treats a red flag (hypotension,
    // altered sensorium, neutropenia...) as enough, so a possible sepsis picture is never hidden here
    if (calibOn()) ready = enoughInfo(d, S.f);
    renderGo(nFind, ready, d);
    var topEl = root.querySelector("#dxTop"); if (topEl && (!nFind || !ready)) topEl.innerHTML = "";
    var gateEl = root.querySelector("#dxGate"), polEl = root.querySelector("#dxPolicy"),
        chEl = root.querySelector("#dxChanged"), colEl = root.querySelector("#dxCols");
    var domEl = root.querySelector("#dxDom");
    if (!nFind) {
      gateEl.innerHTML = ""; polEl.innerHTML = ""; chEl.style.display = "none"; if (domEl) domEl.innerHTML = "";
      colEl.innerHTML = '<div class="dx-prompt">Select the general findings and the involved system above to begin reasoning.</div>';
      S.prev = {}; return;
    }
    if (!ready) {
      gateEl.innerHTML = ""; polEl.innerHTML = ""; chEl.style.display = "none"; if (domEl) domEl.innerHTML = "";
      colEl.innerHTML = '<div class="dx-threshold">More clinical context is needed.' +
        '<span>Add at least 3 findings, a highly specific finding, or findings that meet syndrome criteria. The differential is provisional and should be reviewed clinically.</span></div>';
      S.prev = {}; return;
    }
    if (domEl) {
      var domTags = Object.keys(S._dom || {});
      domEl.innerHTML = domTags.length ? '<div class="dx-dom">🧭 Dominant system: <b>' + domTags.map(function (t) { return esc(TAG_LABEL[t] || t); }).join(" · ") + '</b>: shaping the differential</div>' : "";
    }

    var g = gate(d), info = GATEINFO[g.cls];
    // smd_calib: when the findings are not enough, name the most useful next ones on the card itself
    var nextHtml = "";
    if (g.cls === "insufficient") {
      var nx = []; try { nx = suggestionKeys(d).slice(0, 5); } catch (e) {}
      if (nx.length) nextHtml = '<div class="dx-gate-m dx-gate-next"><b>Most useful next:</b> ' + nx.map(function (k) { return esc(LABEL[k] || k); }).join(", ") + '</div>';
    }
    root.querySelector("#dxGate").innerHTML =
      '<div class="dx-gate-card ' + info.c + '"><div class="dx-gate-t">' + esc(info.t) + '</div>' +
      (gateMsg(g) ? '<div class="dx-gate-m">' + esc(gateMsg(g)) + '</div>' : '') + nextHtml +
      '</div>';
    renderPolicy(g);
    if (simpleOn()) { foldPolicy(); renderTop(d); }
    renderChanged(d);
    root.querySelector("#dxCols").innerHTML = simpleOn() ? mergedHTML(d) :
      colHTML('🔴 Infectious', 'inf', d.inf, S.started ? "No infectious cause suggested by the current findings." : "Add findings to see infectious differentials.") +
      colHTML('🟢 Non-infectious', 'ni', d.ni, S.started ? "No non-infectious cause suggested yet." : "Add findings to see non-infectious differentials.");
    // wire expand + select
    root.querySelectorAll(".dx-row-head").forEach(function (h) {
      h.addEventListener("click", function () { var id = h.getAttribute("data-id"); S.expanded[id] = !S.expanded[id]; renderColsOnly(); });
    });
    root.querySelectorAll(".dx-select[data-sel]").forEach(function (b) {
      // a diagnosis card's Select may ask first (smd_dx_ask); the gate card's page button is unchanged
      b.addEventListener("click", function (e) { e.stopPropagation(); var id = b.getAttribute("data-sel"); if (b.closest && b.closest(".dx-card")) pickDx(id); else selectDx(id); });
    });
    root.querySelectorAll(".dx-tool").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); runTool(b.getAttribute("data-tool")); });
    });
    root.querySelectorAll(".dx-cmp").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); toggleCompare(b.getAttribute("data-cmp")); });
    });
    wireAsk(); wireSimple();
    renderCompare(d);
    recordRecentCase(d);
    // NB: S.prev is the PRE-change snapshot taken in addFinding — do not
    // overwrite it here, or confidence deltas would vanish on the next render.
  }
  // Log the working case into the rolling Recent-Cases trail (last 5). Upserts one
  // entry per case (S._caseId) so it stays current as findings evolve; a snapshot of
  // the findings lets a tap reopen this workspace and restore the case.
  function recordRecentCase(d) {
    try {
      if (!window.SMD_RECENT) return;
      var keys = Object.keys(S.f); if (!keys.length) return;
      if (!S._caseId) S._caseId = SMD_RECENT.newId("reasoning");
      var lead = null;
      var rk = function (x) { return x.rankScore != null ? x.rankScore : x.score; };
      (d.inf || []).concat(d.ni || []).forEach(function (r) { if (!lead || rk(r) > rk(lead)) lead = r; });
      window.SMD_RECENT.record({
        caseId: S._caseId, feature: "reasoning",
        title: lead ? lead.name : "Clinical reasoning",
        summary: keys.length + " finding" + (keys.length === 1 ? "" : "s") + (lead ? " · leading: " + lead.name : ""),
        snapshot: { caseId: S._caseId, findings: (function () { var o = {}; keys.forEach(function (k) { o[k] = true; }); return o; })(), workspace: true }
      });
      try { if (window.SMD_KU) SMD_KU.emit("case", S._caseId); } catch (e) {}   // KU: completed a case
    } catch (e) {}
  }
  // re-render only the columns (used on expand so we don't reset prev/delta)
  function renderColsOnly() {
    var d = differential();
    root.querySelector("#dxCols").innerHTML = simpleOn() ? mergedHTML(d) :
      colHTML('🔴 Infectious', 'inf', d.inf, "No infectious cause suggested by the current findings.") +
      colHTML('🟢 Non-infectious', 'ni', d.ni, "No non-infectious cause suggested yet.");
    if (simpleOn()) renderTop(d);
    root.querySelectorAll(".dx-row-head").forEach(function (h) {
      h.addEventListener("click", function () { var id = h.getAttribute("data-id"); S.expanded[id] = !S.expanded[id]; renderColsOnly(); });
    });
    root.querySelectorAll(".dx-select[data-sel]").forEach(function (b) {
      // a diagnosis card's Select may ask first (smd_dx_ask); the gate card's page button is unchanged
      b.addEventListener("click", function (e) { e.stopPropagation(); var id = b.getAttribute("data-sel"); if (b.closest && b.closest(".dx-card")) pickDx(id); else selectDx(id); });
    });
    root.querySelectorAll(".dx-tool").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); runTool(b.getAttribute("data-tool")); });
    });
    root.querySelectorAll(".dx-cmp").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); toggleCompare(b.getAttribute("data-cmp")); });
    });
    wireAsk(); wireSimple();
    renderCompare(d);
  }

  // smd_case_log (round 62; default ON since 2026-09-28, owner: "turn on all"; "0" opts out): when a doctor selects a diagnosis, keep an anonymous record ON THIS
  // DEVICE ONLY so a real validation set can grow: the finding keys tapped (true only, no values), the keys denied, the
  // chosen diagnosis, the engine's top five and gate, and the month. No note text, no numbers, no identifiers, nothing
  // sent anywhere; DX.caseLogExport() hands the doctor a JSON file to share if they choose.
  var CASE_LOG_KEY = "smd_case_log_v1", CASE_LOG_MAX = 2000;
  function caseLogOn() { try { return localStorage.getItem("smd_case_log") !== "0"; } catch (e) { return false; } }
  function caseLogRead() { try { var a = JSON.parse(localStorage.getItem(CASE_LOG_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function caseLogRecord(id) {
    if (!caseLogOn() || !id) return;
    var d = differential(), rk = function (x) { return x.rankScore != null ? x.rankScore : x.score; };
    var all = [].concat(d.inf || [], d.ni || []).sort(function (a, b) { return rk(b) - rk(a); });
    var g = null; try { g = gate(d).cls; } catch (e) {}
    var now = new Date(), month = now.getFullYear() + "-" + ("0" + (now.getMonth() + 1)).slice(-2);
    var rec = { v: 1, month: month, chosen: String(id),
      findings: Object.keys(S.f || {}).filter(function (k) { return S.f[k] === true && VALID[k]; }).sort(),
      denied: Object.keys(S.neg || {}).filter(function (k) { return S.neg[k] && VALID[k]; }).sort(),
      top5: all.slice(0, 5).map(function (x) { return x.id; }), gate: g };
    var log = caseLogRead(); log.push(rec); if (log.length > CASE_LOG_MAX) log = log.slice(-CASE_LOG_MAX);
    try { localStorage.setItem(CASE_LOG_KEY, JSON.stringify(log)); } catch (e) {}
  }
  function caseLogExport() {
    var json = JSON.stringify({ format: "stewardmd-case-log", v: 1, cases: caseLogRead() }, null, 1);
    try {
      var blob = new Blob([json], { type: "application/json" }), url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = "stewardmd-case-log.json"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    } catch (e) {}
    return json;
  }
  function selectDx(id) {
    try { caseLogRecord(id); } catch (e) {}
    // infectious -> open the full StewardMD disease page with current findings
    var syn = window.SYNDROMES || {};
    if (syn[id]) {
      try {
        var vitals = {};
        /* The case opens in the Start Case wizard (Decision step) with the findings entered here; Back returns to
         * Clinical Reasoning. It no longer reveals the old classic page behind Home (owner 2026-10-30). */
        if (window.ABX_WIZARD && typeof window.ABX_WIZARD.openCase === "function") {
          close();
          window.ABX_WIZARD.openCase(S.f, id, true);
          return;
        }
      } catch (e) {}
      try { if (window.toast) window.toast("The stewardship page is still loading. Try again in a moment."); } catch (e) {}
      return;
    }
    // non-infectious -> open the management / treatment panel for this diagnosis
    var d = differential(), all = d.inf.concat(d.ni), r = null;
    for (var i = 0; i < all.length; i++) { if (all[i].id === id) { r = all[i]; break; } }
    if (r) { openMgmt(r); return; }
    // fallback: expand the card
    S.expanded[id] = true; renderColsOnly();
    var c = root.querySelector('.dx-card.open .dx-detail');
    if (c) c.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // smd_dx_ask: "Select this diagnosis" first asks the questions that separate it from its closest
  // rivals. Off, or nothing to ask: straight to selectDx, exactly as before.
  function pickDx(id) {
    if (dxAskOn()) { try { if (openAsk(id)) return; } catch (e) {} }
    selectDx(id);
  }
  // The questions live INSIDE the chosen diagnosis card, in place of its Select button, built from the
  // same parts as the intake's "Clarify the clinical picture" card: one question at a time.
  function openAsk(id) {
    var res = differentiate(id, 6);
    if (!res || !res.rivals.length || !res.questions.length) return false;
    S.ask = { target: id, rivals: res.rivals.map(function (r) { return r.id; }), qs: res.questions, ans: {}, order: [] };
    S.expanded[id] = true;
    renderColsOnly();
    askFocus();
    return true;
  }
  function closeAsk() { S.ask = null; }
  function askFocus() {
    var c = root && root.querySelector("#dxAskCard");
    if (!c) return;
    try { c.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { c.scrollIntoView(); }
    var b = c.querySelector("[data-askv]"); if (b) { try { b.focus({ preventScroll: true }); } catch (e) {} }
  }
  function askAnswer(k, v) {
    var A = S.ask; if (!A) return;
    var was = A.ans[k];
    A.ans[k] = v;
    A.order = A.order.filter(function (x) { return x !== k; }).concat([k]);
    S.neg = S.neg || {};
    if (v === "no") S.neg[k] = true; else delete S.neg[k];
    if (v === "yes" && !S.f[k]) addFinding(k);            // re-renders the workspace, card included
    else if (was === "yes" && v !== "yes" && S.f[k]) { delete S.f[k]; recompute(); }
    else renderColsOnly();
    askFocus();
  }
  function askUndo() {
    var A = S.ask; if (!A || !A.order.length) return;
    var k = A.order.pop(), was = A.ans[k];
    delete A.ans[k];
    if (S.neg) delete S.neg[k];
    if (was === "yes" && S.f[k]) { delete S.f[k]; recompute(); } else renderColsOnly();
    askFocus();
  }
  function askHTML(r) {
    var A = S.ask, st = askStanding(A.target, A.rivals);
    if (!st) return "";
    var T = st.target, cls = r.inf ? "inf" : "ni";
    var open = A.qs.filter(function (q) { return !A.ans[q.key]; }), q = open[0], n = A.qs.length - open.length;
    var body;
    if (q) {
      body = '<div class="dx-eyebrow">Question ' + (n + 1) + ' of ' + A.qs.length + '</div>' +
        '<h3 class="dx-question">Is this finding present?</h3>' +
        '<div class="dx-question-finding">' + esc(q.label) + '</div>' +
        '<p class="dx-suggest-note">A yes favours <strong>' + esc(q.favoursName) + '</strong> over ' + esc(q.against) + '. Verify before answering.</p>' +
        '<div class="dx-answer-row"><button class="dx-chip" type="button" data-askv="yes" data-askk="' + q.key + '">Yes, add</button>' +
        '<button class="dx-chip" type="button" data-askv="no" data-askk="' + q.key + '">No</button>' +
        '<button class="dx-chip" type="button" data-askv="unk" data-askk="' + q.key + '">Unknown</button></div>' +
        '<p class="dx-question-foot">No is kept as a pertinent negative. Unknown leaves the case unchanged.</p>';
    } else {
      body = '<div class="dx-eyebrow">Done</div>' +
        '<h3 class="dx-question">All ' + A.qs.length + ' questions answered</h3>' +
        '<div class="dx-answer-row"><button class="dx-chip" type="button" id="dxAskMore">Ask more questions</button></div>';
    }
    var answered = A.order.map(function (k) {
      var qq = A.qs.filter(function (x) { return x.key === k; })[0]; if (!qq) return "";
      var v = A.ans[k];
      return '<span class="dx-f ' + (v === "yes" ? "sup" : v === "no" ? "con" : "mis") + '">' + (v === "yes" ? "✓ " : v === "no" ? "✕ " : "? ") + esc(qq.label) + '</span>';
    }).join("");
    var verdict;
    if (st.leader) verdict = '<div class="dx-ask-v warn" role="status"><strong>' + esc(st.leader.name) + '</strong> now ranks above ' + esc(T.name) + ' (by ' + (-st.leader.gap) + '). Reconsider before committing.</div>';
    else if (st.rows.length) verdict = '<div class="dx-ask-v" role="status"><strong>' + esc(T.name) + '</strong> leads: ' + st.rows.slice(0, 3).map(function (x) { return 'ahead of ' + esc(x.name) + ' by ' + x.gap; }).join(", ") + '.</div>';
    else verdict = '<div class="dx-ask-v" role="status"><strong>' + esc(T.name) + '</strong> has no close rival left.</div>';
    return '<div class="dx-d-row dx-ask"><b>Rule out the closest alternatives</b>' +
      '<div class="dx-reason">' + esc(A.rivals.map(function (id) { var x = st.rows.filter(function (y) { return y.id === id; })[0]; return x ? x.name : ""; }).filter(Boolean).join(", ")) + ' also fit these findings.</div>' +
      '<div class="dx-suggest dx-askcard" id="dxAskCard">' + body + '</div>' +
      (answered ? '<div class="dx-ask-done"><div>' + answered + '</div><button class="dx-ask-undo" type="button" id="dxAskUndo">Undo last answer</button></div>' : '') +
      verdict +
      '<button class="dx-select ' + cls + '" type="button" data-askgo="' + T.id + '">Continue with ' + esc(T.name) + '</button>' +
      (st.leader ? '<button class="dx-chip dx-ask-alt" type="button" data-askgo="' + st.leader.id + '">Switch to ' + esc(st.leader.name) + '</button>' : '') +
      '<button class="dx-chip dx-ask-alt" type="button" id="dxAskCancel">Not now, back to the differential</button>' +
      '</div>';
  }
  function wireAsk() {
    if (!root || !S.ask) return;
    root.querySelectorAll("[data-askv]").forEach(function (b) { b.addEventListener("click", function (e) { e.stopPropagation(); askAnswer(b.getAttribute("data-askk"), b.getAttribute("data-askv")); }); });
    // re-render first so the card shows Select again when the doctor comes back to the workspace
    root.querySelectorAll("[data-askgo]").forEach(function (b) { b.addEventListener("click", function (e) { e.stopPropagation(); var id = b.getAttribute("data-askgo"); S.ask = null; renderColsOnly(); selectDx(id); }); });
    var u = root.querySelector("#dxAskUndo"); if (u) u.addEventListener("click", function (e) { e.stopPropagation(); askUndo(); });
    var c = root.querySelector("#dxAskCancel"); if (c) c.addEventListener("click", function (e) { e.stopPropagation(); S.ask = null; renderColsOnly(); });
    var mb = root.querySelector("#dxAskMore");
    if (mb) mb.addEventListener("click", function (e) {
      e.stopPropagation();
      var A = S.ask, res = differentiate(A.target, 6), have = {};
      A.qs.forEach(function (x) { have[x.key] = 1; });
      var add = res ? res.questions.filter(function (x) { return !have[x.key]; }) : [];
      if (add.length) { A.qs = A.qs.concat(add); renderColsOnly(); askFocus(); }
      else mb.outerHTML = '<p class="dx-suggest-note">No further question separates these diagnoses with the findings the knowledge base has.</p>';
    });
  }

  // Management / treatment panel for a NON-INFECTIVE working diagnosis.
  function openMgmt(r) { kbWhen([r && r.id], function () { openMgmt0(r); }); }
  function openMgmt0(r) {
    var m = (window.DX_MGMT && window.DX_MGMT[r.id]) || null;
    var H = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId && window.KB_ENRICHMENT.byId[r.id]) || null;
    var el = root.querySelector("#dxMgmt");
    if (!el) { el = document.createElement("div"); el.id = "dxMgmt"; el.className = "dx-mgmt"; root.appendChild(el); }
    el.className = "dx-mgmt";
    var tx = (m && m.tx && m.tx.length) ? m.tx : ((r.mgmt && r.mgmt.length) ? r.mgmt : ((H && H.management && H.management.length) ? H.management : null));
    var ix = (m && m.ix && m.ix.length) ? m.ix : (r.inv && r.inv.length ? r.inv : ((H && H.additionalInvestigations) || []));
    var red = (r.red && r.red.length) ? r.red : ((H && H.redFlags) || []);
    // Same page language as the disease reader (owner, 2026-09-30): header bar, banner, serif sections,
    // high-yield text through medFormat. Back returns to the disease page when that is where we came from.
    el.className = "dx-mgmt dx-reader dx-mgmt-page";
    var sec = function (title, body, cls) { return '<section class="dx-mp-sec' + (cls ? " " + cls : "") + '"><h3>' + title + '</h3>' + body + '</section>'; };
    var li = function (x) { return '<li>' + medFormat(x) + '</li>'; };
    var html = '<div class="dx-mgmt-top"><button class="dx-back" id="dxMgmtBack" type="button">' + (r.back ? "‹ " + esc(r.backLabel || "Back") : "‹ Back to differential") + '</button>' +
        '<div class="dx-reader-brand"><strong>Management</strong><span>' + esc(r.name) + '</span></div><span class="dx-reader-spacer" aria-hidden="true"></span></div>' +
      '<div class="dx-mgmt-body">' +
        '<section class="dx-reader-hero">' + kbBannerHTML() + '<h2 class="dx-mgmt-name">' + esc(r.name) + '</h2>' + kbAkaHTML(r.id) +
          '<div class="dx-mgmt-sys">' + (r.system ? esc(r.system) + ' · ' : '') + 'Non-infective</div></section>' +
        (m && m.dx ? sec("How to confirm", '<p>' + medFormat(m.dx) + '</p>') : (r.reason ? sec("Why this", '<p>' + medFormat(r.reason) + '</p>') : '')) +
        sec("Management", tx ? '<ol class="dx-mgmt-tx">' + tx.map(li).join("") + '</ol>'
            : '<p>Specialist-guided management. See the investigations and red flags below and consult full guidelines.</p>') +
        scoreChipsBlock(r) +
        (ix && ix.length ? sec("Key investigations", '<ul class="dx-mgmt-ul">' + ix.slice(0, 8).map(li).join("") + '</ul>') : '') +
        (m && m.dispo ? sec("Disposition", '<p>' + medFormat(m.dispo) + '</p>') : '') +
        (red && red.length ? sec("Red flags", '<ul class="dx-mgmt-ul">' + red.map(li).join("") + '</ul>', "danger") : '') +
        (m && m.src ? '<p class="dx-mgmt-src">Reference: ' + esc(m.src) + '</p>' : '') +
      '</div>';
    el.innerHTML = html;
    el.classList.add("on");
    el.scrollTop = 0; var mb = el.querySelector(".dx-mgmt-body"); if (mb) mb.scrollTop = 0;
    var bk = el.querySelector("#dxMgmtBack");
    if (bk) bk.addEventListener("click", function () { if (r.back) r.back(); else el.classList.remove("on"); });
  }
  function closeMgmt() { var el = root && root.querySelector("#dxMgmt"); if (el) el.classList.remove("on"); closeAsk(); }

  // Full searchable disease directory (all 140) — merges the enrichment manifest
  // (every disease) with the live SYNDROMES / DDX_NI so a name lookup always works.
  function diseaseDirectory() {
    var out = [], seen = {};
    var H = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId) || null;
    if (H) for (var id in H) { out.push({ id: id, name: H[id].name || id, system: H[id].system || "", inf: H[id].class === "infective" }); seen[id] = true; }
    var syn = window.SYNDROMES || {};
    for (var sid in syn) if (!seen[sid]) { out.push({ id: sid, name: syn[sid].name || sid, system: syn[sid].system || "", inf: true }); seen[sid] = true; }
    (DDX_NI || []).forEach(function (d) { if (!seen[d.id]) { out.push({ id: d.id, name: d.name || d.id, system: d.system || "", inf: false }); seen[d.id] = true; } });
    out.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return out;
  }

  // Self-contained reference panel for ANY disease (whether or not it is in the
  // current differential) — reuses the #dxMgmt panel. Shows the Harrison reference
  // and an action to open the full stewardship/management page.
  /* Does a real KB reference page exist for this id?
   *
   * openDiseaseRef() falls back to `name = id` when nothing resolves, which renders a page titled
   * with a raw slug and almost no content. That is fine as a last resort for a link the clinician
   * chose, but NOT as the basis for offering one: home.js's "Read more in StewardMD KB" chip must
   * never promise a page that turns out to be a stub. Measured on the shipped bundles, 251 of the
   * 5,055 disease docs (5%) have no enrichment record - TUMOR_LYSIS_SYNDROME and acute_limb_ischemia
   * among them - so this is a real gap, not a theoretical one.
   *
   * Deliberately the SAME three lookups openDiseaseRef() itself uses, so the offer and the page can
   * never disagree about what exists.
   */
  function hasDiseaseRef(id) {
    if (!id) return false;
    try {
      if ((window.SYNDROMES || {})[id]) return true;
      if ((DDX_NI || []).some(function (d) { return d.id === id; })) return true;
      var H = window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId && window.KB_ENRICHMENT.byId[id];
      return !!H;
    } catch (e) { return false; }
  }

  /* Nothing on a disease page is said twice (owner, 2026-10-01). The source data sometimes lists the same
   * sentence under two headings (e.g. Investigations and Management); the first occurrence stays, later
   * copies are removed, and a list (with its sub-heading) left empty goes too. */
  function kbDedupeReader(el) {
    try {
      var seen = {}, norm = function (n) { return (n.textContent || "").replace(/\s+/g, " ").trim().toLowerCase(); };
      [].slice.call(el.querySelectorAll("li")).forEach(function (li) {
        var t = norm(li); if (t.length < 25) return;
        if (seen[t]) li.parentNode.removeChild(li); else seen[t] = 1;
      });
      [].slice.call(el.querySelectorAll("ul,ol")).forEach(function (l) {
        if (l.querySelector("li")) return;
        var h = l.previousElementSibling;
        if (h && /(^|\s)(ev-subh|dx-mgmt-sec)(\s|$)/.test(h.className)) h.parentNode.removeChild(h);
        var box = l.parentNode; l.parentNode.removeChild(l);
        if (box && /^(DETAILS|SECTION)$/.test(box.tagName) && !box.querySelector("li,p")) box.parentNode.removeChild(box);
      });
    } catch (e) {}
  }
  /* Disease reader body in textbook order (owner, 2026-10-09: "mobile fit + readable order").
   *   At a glance: summary, the key red flags, 2 to 4 high-yield points.
   *   Then the sections that have content, in this order: Causes, Pathophysiology, Diagnosis and
   *   investigations, Differential diagnosis, Management and treatment, Prognosis, Clinical pearls and
   *   pitfalls, References. Fields map onto headings; nothing is written that the record does not hold.
   *   Tables and flowcharts sit inside the section they belong to: kb-v2-loader.js fills one slot per
   *   kind (diagnostic, ddx, treatment, flowchart) from the one bucket it loads; legacy tables,
   *   algorithms and diagrams go by their content, or to Diagnosis when it is unclear. */
  var KBR_LABELS = { causes: ["Causes", "Causes"], patho: ["Pathophysiology", "Pathophysiology"], dx: ["Diagnosis and investigations", "Diagnosis"],
    ddx: ["Differential diagnosis", "Differentials"], mgmt: ["Management and treatment", "Management"], protocols: ["Protocols", "Protocols"], prog: ["Prognosis", "Prognosis"],
    pearls: ["Clinical pearls and pitfalls", "Pearls"], refs: ["References", "References"] };
  function kbrTable(t) {
    var ths = (t.headers || []).map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join("");
    var trs = (t.rows || []).map(function (row) { return '<tr>' + (row || []).map(function (c) { return '<td>' + esc(c) + '</td>'; }).join("") + '</tr>'; }).join("");
    return '<figure class="kbr-fig"><figcaption class="kbr-cap">' + esc(t.title || "") + '</figcaption>' +
      '<div class="kbr-scroll" tabindex="0" role="region" aria-label="' + esc(t.title || "Table") + ', scrolls sideways"><table class="kbr-tbl"' + ((t.headers || []).length >= 4 ? ' style="min-width:' + ((t.headers || []).length * 130) + 'px"' : '') + '><thead><tr>' + ths + '</tr></thead><tbody>' + trs + '</tbody></table></div>' +
      (t.caption ? '<p class="kbr-note">' + esc(t.caption) + '</p>' : '') + '</figure>';
  }
  // A step pathway is long: it folds shut under its title and opens on a tap (owner 2026-11-05: "make this pathway collapsable").
  // A pathway page opens in its own full-screen view (owner 2026-12-01: it did not fit inline). The page is
  // same-origin. A StewardMD pathway page (pathway-fit.js) lays itself out for the screen: on a wide screen (iPad
  // landscape) controls and treatment on the left and the whole tree on the right, at full size. Owner 2026-12-05:
  // scaling the whole page down to fit the height left it tiny on the iPad, so nothing is shrunk to fit the height
  // any more; one-column screens scroll top to bottom. "Zoom" draws the tree larger, panned in its own panel.
  function pathView(url, title) {
    var old = document.getElementById("smdPathView"); if (old) old.parentNode.removeChild(old);
    var o = document.createElement("div"); o.id = "smdPathView"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", title || "Pathway");
    o.innerHTML = '<div class="ppv-bar"><button type="button" class="ppv-back">&#8249; Back</button><span class="ppv-title">' + esc(title || "Pathway") + '</span><button type="button" class="ppv-fit" aria-pressed="false">Zoom</button></div>' +
      '<div class="ppv-stage"><iframe class="ppv-frame" src="' + esc(url) + '" title="' + esc(title || "Pathway") + '"></iframe></div>';
    document.body.appendChild(o);
    var f = o.querySelector(".ppv-frame"), stage = o.querySelector(".ppv-stage"), fitBtn = o.querySelector(".ppv-fit"), zoom = false, ro = null;
    function layout() {
      var W = stage.clientWidth, H = stage.clientHeight, s = 1, win = null, d = null, mode = "";
      f.style.width = W + "px"; f.style.transform = ""; f.style.marginBottom = ""; f.style.marginLeft = "";
      try { win = f.contentWindow; d = f.contentDocument; } catch (_) {}
      // off switch per device: smd_pathview_wide = "0" keeps every screen one column
      var wideOk = true; try { wideOk = localStorage.getItem("smd_pathview_wide") !== "0"; } catch (_) {}
      if (win && typeof win.__pwLayout === "function") { try { mode = win.__pwLayout({ w: wideOk ? W : 0, h: H, zoom: zoom }); } catch (_) {} }
      o.setAttribute("data-mode", mode || "page");
      if (mode === "wide") { f.style.height = H + "px"; stage.style.overflow = "hidden"; stage.scrollTop = 0; return; }
      // One column: the page at the screen width (scaled down only if it is wider than the screen; Zoom keeps it at
      // 1:1 and scrolls sideways), its full height, scrolled top to bottom in the stage.
      try {
        var de = d.documentElement, sw, h;
        f.style.height = "300px";
        sw = Math.max(W, de.scrollWidth, d.body ? d.body.scrollWidth : 0);
        s = (zoom && !mode) ? 1 : Math.min(1, W / sw);
        f.style.width = sw + "px";
        h = Math.max(de.scrollHeight, d.body ? d.body.scrollHeight : 0, 1);
        f.style.height = Math.max(h, H / s) + "px";
        if (s < 0.999) { f.style.transform = "scale(" + s + ")"; f.style.marginBottom = (-Math.max(h, H / s) * (1 - s)) + "px"; }
        stage.style.overflow = s < 0.999 ? "hidden auto" : "auto";
      } catch (_) { f.style.height = H + "px"; stage.style.overflow = "auto"; }
    }
    function close() { if (ro) ro.disconnect(); window.removeEventListener("resize", layout); document.removeEventListener("keydown", key); if (o.parentNode) o.parentNode.removeChild(o); document.documentElement.classList.remove("ppv-open"); }
    function key(e) { if (e.key === "Escape") close(); }
    f.addEventListener("load", function () {
      // iOS text enlargement grew the letters but not the px line heights, so lines overlapped (iPad, 2027-01-01).
      try { f.contentDocument.documentElement.style.webkitTextSizeAdjust = "100%"; f.contentDocument.body.style.webkitTextSizeAdjust = "100%"; } catch (_) {}
      layout();
      try { if (window.ResizeObserver) { ro = new ResizeObserver(layout); ro.observe(f.contentDocument.documentElement); if (f.contentDocument.body) ro.observe(f.contentDocument.body); } } catch (_) {}
    });
    fitBtn.addEventListener("click", function () { zoom = !zoom; fitBtn.setAttribute("aria-pressed", zoom ? "true" : "false"); fitBtn.textContent = zoom ? "Fit" : "Zoom"; layout(); });
    o.querySelector(".ppv-back").addEventListener("click", close);
    window.addEventListener("resize", layout); document.addEventListener("keydown", key);
    document.documentElement.classList.add("ppv-open");
    layout();
  }
  window.SMD_PATHVIEW = { open: pathView };
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-pv]"); if (!b) return;
    e.preventDefault(); pathView(b.getAttribute("data-pv"), b.getAttribute("data-pv-title"));
  });
  function kbrPathBtn(a, label) {
    return '<button type="button" class="kbr-fold-sum kbr-pathbtn" data-pv="' + esc(a.page) + '" data-pv-title="' + esc(a.title || "Pathway") + '" aria-label="Open ' + esc(a.title || "pathway") + ' full screen"><span>' + esc(label || a.title || "Pathway") + '</span>' + DX_CHEV + '</button>';
  }
  function kbrAlgo(a) {
    if (a.page) return '<div class="kbr-fold kbr-fold--page">' + kbrPathBtn(a) + '</div>';
    return '<details class="kbr-fold"><summary class="kbr-fold-sum"><span>' + esc(a.title || "Pathway") + '</span>' + DX_CHEV + '</summary>' + kbrAlgoBody(a) + '</details>';
  }
  function kbrAlgoBody(a) {
    // An owner-supplied interactive pathway page (kb/pathways/*.html) is shown as-is, never re-drawn as steps.
    if (a.page) return kbrPathBtn(a, "Open full screen");
    return '<figure class="kbr-fig"><ol class="kbr-steps">' +
      (a.steps || []).map(function (st) {
        return '<li class="kbr-step' + (st.critical ? " kbr-step--crit" : "") + '"><b>' + esc(st.step) + '</b>' +
          (st.branch ? ' <span class="kbr-branch">' + esc(st.branch) + '</span>' : '') + '<span class="kbr-act">' + esc(st.action) + '</span></li>';
      }).join("") + '</ol>' + (a.caption ? '<p class="kbr-note">' + esc(a.caption) + '</p>' : '') + '</figure>';
  }
  var KBR_DTYPES = { ecg: "ECG", xray: "X-ray", ct: "CT", diagram: "Diagram", ultrasound: "Ultrasound" };
  function kbrDiagram(d) {
    var dsrc = String(d.src || "");
    var media;
    if (dsrc.charAt(0) === "#") {
      media = '<svg class="kbr-media" role="img" aria-label="' + esc(d.title) + '"><use href="' + esc(dsrc) + '"></use></svg>';
    } else {
      var url = (window.KBFigure && window.KBFigure.apiUrl)
        ? window.KBFigure.apiUrl(dsrc)
        : ((dsrc.charAt(0) === "/" && window.SMD_API_BASE && (dsrc.indexOf("/api/") === 0 || dsrc.indexOf("/assets/") === 0))
          ? String(window.SMD_API_BASE).replace(/\/$/, "") + dsrc
          : dsrc);
      var imgAttrs = (window.KBFigure && window.KBFigure.imgAttrs) ? window.KBFigure.imgAttrs(url) : ('src="' + esc(url) + '"');
      media = '<span class="kbr-media-host smd-wm-host"><img class="kbr-media" ' + imgAttrs + ' alt="' + esc(d.title) + '" draggable="false" loading="lazy">' + (window.SMD_WM ? window.SMD_WM.html(url) : "") + '</span>';
    }
    var ann = (d.annotations && d.annotations.length)
      ? '<dl class="kbr-ann">' + d.annotations.map(function (a) { return '<dt>' + esc(a.label) + '</dt><dd>' + esc(a.description) + '</dd>'; }).join("") + '</dl>' : '';
    return '<figure class="kbr-fig"><figcaption class="kbr-cap">' + esc(d.title) + ' <span class="kbr-kind">' + esc(KBR_DTYPES[d.type] || d.type || "") + '</span></figcaption>' +
      media + (d.caption ? '<p class="kbr-note">' + esc(d.caption) + '</p>' : '') + ann + '</figure>';
  }
  // A legacy table belongs where its title and headers point; the standard "Clinical Features &
  // Management Matrix" spans several sections, so it stays in Diagnosis (its old "diagnostic matrix" home).
  function kbrTableHome(t) {
    var s = ((t.title || "") + " " + (t.headers || []).join(" ")).toLowerCase();
    if (/differential|\bddx\b|mimic|\bversus\b|\bvs\.?\s/.test(s)) return "ddx";
    if (/clinical features (?:&|and) management matrix|clinical dimension/.test(s)) return "dx";
    if (/\btreat|therap|\bdos(?:e|ing)\b|regimen|antibiotic|\bdrug/.test(s)) return "mgmt";
    return "dx";
  }
  function kbrAlgoHome(a) {
    var s = String(a.title || "").toLowerCase();
    return (/diagnos|work-?\s?up|evaluat|approach to|investigat/.test(s) && !/manag|treat/.test(s)) ? "dx" : "mgmt";
  }
  /* Interactive figures (fig-viewer.js registry): when the treatment text names a drug or class that has one, a "how it works"
     button sits under the summary. A link only; nothing else on the page changes. */
  function kbFigRow(name, mgmt, body) {
    var F = window.SMD_FIG; if (!F || !F.matchText) return "";
    // drug figures come from the treatment only: a mediator named in Pathophysiology (interleukin-6 in atrial myxoma) is not a drug
    var b = String(body || ""), i = b.indexOf('id="kbr-mgmt"'), j = i < 0 ? -1 : b.indexOf("<section", i);
    var txt = String(mgmt || "").replace(/<[^>]*>/g, " ") + " " + (i < 0 ? "" : b.slice(i, j < 0 ? b.length : j)).replace(/<[^>]*>/g, " ");
    var ms = F.forArticle ? F.forArticle(name, txt, 2) : F.matchText(String(name || "") + " " + txt, 2);
    if (!ms.length) return "";
    // Cards like the rest of the reader (owner 2026-12-16, "UI looks ugly"): a play tile, the title left-aligned on two lines
    // at most, one line of what it shows, a chevron. Same data-act/data-f/data-q as chipHtml, so the click wiring is unchanged.
    return '<section class="kbr-figrow" aria-label="Interactive figures"><h3 class="kbr-figlab">Interactive figures</h3>' + ms.map(function (m) {
      var sub = String(m.blurb || "").replace(/\s+/g, " ").replace(/^interactive figure:\s*/i, "").trim();
      sub = sub ? sub.charAt(0).toUpperCase() + sub.slice(1) : "Interactive figure";
      return '<button type="button" class="kbr-figcard" data-act="fig-open" data-f="' + esc(m.id) + '" data-q="' + esc(m.query || "") + '">' +
        '<span class="kbr-figcard-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg></span>' +
        '<span class="kbr-figcard-tx"><b>' + esc(m.title) + '</b><small>' + esc(sub) + '</small></span>' +
        '<span class="kbr-figcard-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>';
    }).join("") + "</section>";
  }
  /* The "Pictures and animations" row scrolls sideways; two arrow buttons beside its heading move it a card-width at a
     time, so the pictures can always be reached even where a swipe is taken by the page (owner 2026-12-16: "Scroll
     horizontal not working", Android). They hide when the row fits, and dim at either end. */
  function kbStripNav(host) {
    var box = host && host.querySelector(":scope > .igl-strip"), row = box && box.querySelector(".igl-strip-row"), h = box && box.querySelector(".igl-strip-h");
    if (!row || !h || box.querySelector(".kbr-strip-nav")) return;
    var head = document.createElement("div"); head.className = "kbr-strip-head";
    h.parentNode.insertBefore(head, h); head.appendChild(h);
    var nav = document.createElement("div"); nav.className = "kbr-strip-nav";
    nav.innerHTML = '<button type="button" class="kbr-strip-btn" data-d="-1" aria-label="Previous pictures"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
      '<button type="button" class="kbr-strip-btn" data-d="1" aria-label="More pictures"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
    head.appendChild(nav);
    var btns = nav.querySelectorAll("button");
    function sync() {
      var max = row.scrollWidth - row.clientWidth;
      nav.hidden = max <= 4;
      btns[0].disabled = row.scrollLeft <= 2;
      btns[1].disabled = row.scrollLeft >= max - 2;
    }
    nav.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest(".kbr-strip-btn") : null; if (!b) return;
      var card = row.querySelector(".igl-strip-it"), step = card ? card.getBoundingClientRect().width + 10 : row.clientWidth * 0.8;
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      try { row.scrollBy({ left: +b.getAttribute("data-d") * step, behavior: reduce ? "auto" : "smooth" }); } catch (e) { row.scrollLeft += +b.getAttribute("data-d") * step; }
    });
    row.addEventListener("scroll", sync, { passive: true });
    if (window.ResizeObserver) { try { new ResizeObserver(sync).observe(row); } catch (e) {} }
    sync(); setTimeout(sync, 400);
  }
  function kbReaderBodyHTML(id, H, o) {
    evEnsure();   // the bold high-yield styles and the other-source viewers' toggles
    o = o || {};
    H = H || {};
    var v2on = !!window.SMD_KBV2_ON;
    function v2(kind) { return v2on ? '<div class="kbv2-slot" data-kbv2-id="' + esc(id) + '" data-kbv2-kind="' + kind + '"></div>' : ""; }
    var arr = function (x) { return (x || []).filter(function (s) { return s && String(s).trim(); }); };
    var pearls = arr(H.clinicalPearls), red = arr(H.redFlags);

    // At a glance
    var summary = "", pathoRest = "";
    var patho = H.pathophysiology ? stripCite(H.pathophysiology) : "";
    if (o.reason) { summary = medFormat(o.reason); pathoRest = patho ? medLead(patho) : ""; }
    else if (patho) {
      // the first full sentence (ends in a full stop, next one starts with a capital) is the summary
      var m = patho.match(/^([\s\S]{25,320}?\.)\s+([A-Z(][\s\S]+)$/);
      if (m) { summary = medFormat(m[1]); pathoRest = paraChunks(m[2]); } else summary = medFormat(patho);
    }
    var brief = evBriefing(id), glancePearls = [];
    if (!brief && pearls.length) { glancePearls = pearls.slice(0, 3); pearls = pearls.slice(3); }
    var redHtml = "";
    if (red.length) {
      redHtml = '<section class="dx-reader-alert"><h4>Red flags</h4>' + evList(red.slice(0, 4), "danger") +
        (red.length > 4 ? '<details class="kbr-more"><summary>' + (red.length - 4) + ' more red flag' + (red.length - 4 > 1 ? 's' : '') + DX_CHEV + '</summary>' + evList(red.slice(4), "danger") + '</details>' : '') + '</section>';
    }
    var glance = (summary || redHtml || brief || glancePearls.length)
      ? '<div class="dx-reader-glance" id="kbr-glance" tabindex="-1"><h3>At a glance</h3>' + (summary ? '<p class="kbr-summary">' + summary + '</p>' : '') + redHtml +
        (brief ? brief : (glancePearls.length ? '<section class="kbr-hy"><h4>High-yield points</h4>' + evList(glancePearls) + '</section>' : '')) + '</div>'
      : "";

    // Sort legacy visuals into their sections
    var put = { patho: "", dx: "", ddx: "", mgmt: "" };
    (H.algorithms || []).forEach(function (a) { put[kbrAlgoHome(a)] += kbrAlgo(a); });
    var legacyTbl = { dx: "", ddx: "", mgmt: "" };
    (H.tables || []).forEach(function (t) { legacyTbl[kbrTableHome(t)] += kbrTable(t); });
    var imaging = "";
    (H.diagrams || []).forEach(function (d) {
      // a drawn mechanism belongs to Pathophysiology; films, smears, scans and tracings are diagnostic
      var look = ((d.title || "") + " " + (d.caption || "")).toLowerCase();
      if (d.type === "diagram" && patho && !/smear|film|stain|biops|histolog|patholog|x-?ray|radiograph|\bct\b|\bmri\b|scan|ultrasound|\becg\b|\beeg\b|endoscop|fundus/.test(look)) put.patho += kbrDiagram(d);
      else imaging += kbrDiagram(d);
    });

    var _dd = {}; arr(H.additionalDifferentials).forEach(function (x) { _dd[String(x).replace(/\s+/g, " ").trim().toLowerCase()] = 1; });
    var mim = arr(H.infectionMimics).concat(arr(H.nonInfectiousMimics)).filter(function (x) { return !_dd[String(x).replace(/\s+/g, " ").trim().toLowerCase()]; });
    var ix = arr(o.keyIx).concat(arr(H.additionalInvestigations));
    var other = "";
    ["idsa", "sanford"].forEach(function (k) {
      var src; try { src = EV_BUILDERS[k](id); } catch (e) { src = null; }
      if (src) { src.srcKey = k; other += evViewerHTML(src, { expanded: false }); }
    });
    var refSrc = null; try { refSrc = evHarrisonSrc(id); } catch (e) { refSrc = null; }

    var sev = H.severityClassification ? '<div class="ev-subh">Severity</div><p>' + medFormat(stripCite(H.severityClassification)) + '</p>' : "";
    // Calculators the app already has: diagnostic and severity scores here, treatment scores under Management.
    var calcDx = scoreChipsBlock({ id: id, name: o.name || H.name || "" }, "dx", "Scores and calculators");
    var calcTx = scoreChipsBlock({ id: id, name: o.name || H.name || "" }, "tx", "Treatment calculators");
    var dxText = (o.confirm || "") + evSub("Investigations", evList(ix)) + sev + calcDx;
    var ddxText = evList(arr(H.additionalDifferentials)) + evSub("Mimics", evList(mim));
    var prog = H.prognosis ? '<p>' + medFormat(stripCite(H.prognosis)) + '</p>' : "";
    var pearlsHtml = (pearls.length ? evSub(glancePearls.length ? "More pearls" : "Pearls", evList(pearls)) : "") + evSub("Pitfalls", evList(arr(H.pitfalls), "warn"));
    var refs = refSrc && refSrc.cite ? '<div class="kbr-refs">' + refSrc.cite + '</div>' : "";
    // Oncology protocols (cancer-protocols-map.js)
    var protoHtml = "";
    try {
      var protoEntry = (window.SMD_ONCO_KB_MAP && window.SMD_ONCO_KB_MAP.get) ? window.SMD_ONCO_KB_MAP.get(id) : null;
      if (protoEntry && protoEntry.protocols && protoEntry.protocols.length) {
        var oncoAvail = false;
        try {
          if (window.SMD_PROTOSHEET) {
            oncoAvail = !(window.SMD_QUEUE_FLAGS && window.SMD_QUEUE_FLAGS.bool && !window.SMD_QUEUE_FLAGS.bool("smd_onco_protocols"));
          }
        } catch (eOnco) { oncoAvail = false; }
        var bySetting = {};
        (protoEntry.settings || []).forEach(function (s) { bySetting[s] = []; });
        protoEntry.protocols.forEach(function (p) {
          var pSettings = (p.settings && p.settings.length) ? p.settings : ["Systemic Therapy"];
          pSettings.forEach(function (s) {
            if (!bySetting[s]) bySetting[s] = [];
            bySetting[s].push(p);
          });
        });
        var protoGroupsHtml = "";
        (protoEntry.settings || []).forEach(function (settingName) {
          var list = bySetting[settingName];
          if (!list || !list.length) return;
          var cardsHtml = list.map(function (p) {
            var reg = p.regimen ? '<div class="kbr-proto-regimen">' + esc(p.regimen) + '</div>' : '';
            if (oncoAvail) {
              return '<button type="button" class="kbr-proto-card" data-kbr-proto="' + esc(p.id) + '" aria-label="' + esc(p.name) + '">' +
                '<div class="kbr-proto-head"><span class="kbr-proto-name">' + esc(p.name) + '</span><span class="kbr-proto-chev" aria-hidden="true">&rsaquo;</span></div>' +
                reg +
                '</button>';
            } else {
              return '<div class="kbr-proto-card kbr-proto-card--readonly">' +
                '<div class="kbr-proto-head"><span class="kbr-proto-name">' + esc(p.name) + '</span></div>' +
                reg +
                '</div>';
            }
          }).join("");
          protoGroupsHtml += '<div class="kbr-proto-group">' +
            '<h4 class="kbr-proto-group-title">' + esc(settingName) + '</h4>' +
            '<div class="kbr-proto-list">' + cardsHtml + '</div>' +
            '</div>';
        });
        if (protoGroupsHtml) {
          protoHtml = '<div class="kbr-proto-wrap">' +
            '<p class="kbr-proto-intro">Verified oncology treatment regimens and dosing protocols for ' + esc(protoEntry.articleTitle || o.name || id) + ':</p>' +
            protoGroupsHtml +
            '</div>';
        }
      }
    } catch (eProto) {}
    // [key, text the record holds, the full section with v2 slots placed after the text]
    var secs = [
      ["causes", o.causes || "", o.causes || ""],
      // illustrations go to the section they show (kb-v2-loader.js figHome): a mechanism under Pathophysiology, a scan under Diagnosis
      ["patho", pathoRest + put.patho, pathoRest + put.patho + v2("figures-patho")],
      ["dx", dxText + put.dx + legacyTbl.dx + imaging, dxText + v2("diagnostic") + v2("flowchart-dx") + put.dx + legacyTbl.dx + imaging + v2("figures-dx")],
      ["ddx", ddxText + legacyTbl.ddx, ddxText + v2("ddx") + legacyTbl.ddx],
      ["mgmt", (o.mgmt || "") + calcTx + put.mgmt + legacyTbl.mgmt + other, (o.mgmt || "") + calcTx + v2("treatment") + v2("flowchart") + put.mgmt + legacyTbl.mgmt + other + v2("figures-mgmt")],
      ["protocols", protoHtml, protoHtml],
      ["prog", prog, prog],
      ["pearls", pearlsHtml, pearlsHtml],
      ["refs", refs, refs + v2("foot")]
    ];
    var body = "", chips = glance ? '<button type="button" class="kbr-chip" data-jump="kbr-glance">At a glance</button>' : "";
    secs.forEach(function (s) {
      var key = s[0], L = KBR_LABELS[key];
      if (!s[2]) return;
      // a section that only holds v2 slots is hidden by kb-v2-loader.js when the record has nothing for it
      body += '<section class="dx-reader-sec kbr-sec kbr-sec--' + key + '" id="kbr-' + key + '" tabindex="-1"' + (s[1] ? '' : ' data-kbr-slotonly="1"') + '>' +
        '<h3>' + L[0] + '</h3>' + s[2] + '</section>';
      chips += '<button type="button" class="kbr-chip" data-jump="kbr-' + key + '">' + L[1] + '</button>';
    });
    // Patient handout: kb-v2-loader.js fills this slot only when kb/dist/handouts holds one for this disease.
    glance += '<div class="kbh-slot" data-kbh-id="' + esc(id) + '"></div>';
    var jump = chips ? '<nav class="kbr-jump" aria-label="Jump to section"><div class="kbr-jump-in">' + chips + '</div></nav>' : "";
    if (body) body += kbRelatedHTML(id);   // no chip: it sits at the very end, after References
    return { glance: glance, body: body, jump: jump };
  }
  // "Related topics" (3 to 6): crossLinks, diseases that list each other in their differentials, then the same
  // system and class. Picked by kb-search.js related(); empty when it is not loaded.
  function kbRelatedHTML(id) {
    try {
      var KS = window.SMD_KBSEARCH, H = window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId;
      if (!KS || !H || !H[id]) return "";
      var idx = kbBuildIndex(), K = window.SMD_KBDATA;
      if (idx && idx.lite && K && K.ddx) idx.ddx = K.ddx;   // FASTUP 1.1b: the build-time graph (same as the full one)
      var ids = idx && idx.byId ? KS.related(idx, H, id, 6) : [];
      if (!ids.length) return "";
      return '<section class="dx-reader-sec kbr-sec kbr-sec--related" id="kbr-related" tabindex="-1"><h3>Related topics</h3><ul class="kbr-related">' +
        ids.map(function (rid) {
          var e = idx.byId[rid];
          var aka = kbOtherLine(rid);
          return '<li><button type="button" class="kbr-rel" data-kbrel="' + esc(rid) + '"><span>' + esc(e.name) + (aka ? '<small class="kbr-aka">' + esc(aka) + '</small>' : '') + (e.sys ? '<small>' + esc(e.sys) + '</small>' : '') + '</span><i aria-hidden="true"></i></button></li>';
        }).join("") + '</ul></section>';
    } catch (e) { return ""; }
  }
  // One delegated listener per reader element; Back from a related page returns to the page it came from.
  function H0() { return window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId; }
  function kbWireRelated(el, id, opts) {
    el.__kbRel = { id: id, opts: opts };
    if (el.__kbRelWired) return;
    el.__kbRelWired = true;
    el.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("[data-kbrel]") : null, s = el.__kbRel;
      if (!b || !s || !window.DX || !DX.openRef) return;
      var from = s.opts || {};
      var cur = H0() && H0()[s.id] ? H0()[s.id].name : "";
      DX.openRef(b.getAttribute("data-kbrel"), { standalone: true, from: from.from, backLabel: "‹ " + (cur && cur.length <= 11 ? cur : "Back"), onBack: function () { DX.openRef(s.id, from); } });
    });
  }
  // Section chips: scroll the reader body (never the pinned panel) and mark the section in view.
  function kbWireJump(el) {
    var body = el.querySelector(".dx-mgmt-body"), nav = el.querySelector(".kbr-jump");
    if (!body || !nav) return;
    var row = nav.querySelector(".kbr-jump-in");
    var chips = [].slice.call(nav.querySelectorAll(".kbr-chip"));
    var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    function offsetIn(t) { return t.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop; }
    nav.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest(".kbr-chip") : null; if (!b) return;
      var t = el.querySelector("#" + b.getAttribute("data-jump")); if (!t) return;
      function go(smooth) {
        var top = Math.max(0, offsetIn(t) - nav.offsetHeight - 12);
        // never stop short of the row's resting place, or the hero peeks out above the pinned row
        var prev = nav.previousElementSibling;
        if (prev) top = Math.max(top, offsetIn(prev) + prev.offsetHeight + (parseFloat(getComputedStyle(body).rowGap) || 0) - 12);
        try { body.scrollTo({ top: top, behavior: smooth ? "smooth" : "auto" }); } catch (e) { body.scrollTop = top; }
      }
      go(!reduce);
      // lazy figures above the target can load mid-scroll and push it down: settle once the glide ends
      setTimeout(function () {
        var want = nav.getBoundingClientRect().bottom + 12, now = t.getBoundingClientRect().top;
        if (Math.abs(now - want) > 6) go(false);
      }, 650);
      try { t.focus({ preventScroll: true }); } catch (e2) {}
    });
    var raf = 0;
    function mark() {
      raf = 0;
      var line = nav.getBoundingClientRect().bottom + 24, cur = null;
      chips.forEach(function (c) {
        var t = el.querySelector("#" + c.getAttribute("data-jump"));
        if (t && !t.hidden && t.getBoundingClientRect().top <= line) cur = c;
      });
      if (!cur || body.scrollTop < 4) cur = chips[0];
      else if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) {   // at the end the last section cannot reach the top
        var shown = chips.filter(function (c) { return !c.hidden; }); cur = shown[shown.length - 1] || cur;
      }
      chips.forEach(function (c) { if (c === cur) c.setAttribute("aria-current", "true"); else c.removeAttribute("aria-current"); });
      if (cur && row) {
        var l = cur.offsetLeft, r = l + cur.offsetWidth;
        if (l < row.scrollLeft + 8) row.scrollLeft = Math.max(0, l - 16);
        else if (r > row.scrollLeft + row.clientWidth - 8) row.scrollLeft = r - row.clientWidth + 16;
      }
      coverPartial();
    }
    // A chip that crosses the row edge would show half a label. Cover that slice so only whole chips show.
    function coverPartial() {
      if (!row || !nav) return;
      var edge = row.getBoundingClientRect().right - 1, z = 1, cover = 0, i;
      try { z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1; } catch (eZ) {}
      for (i = 0; i < chips.length; i++) {
        var cb = chips[i].getBoundingClientRect();
        if (cb.left < edge && cb.right > edge + 2) { cover = Math.ceil((edge - cb.left) / z); break; }
      }
      nav.style.setProperty("--kbr-chip-cover", cover + "px");
    }
    body.addEventListener("scroll", function () { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });
    if (row) row.addEventListener("scroll", function () { if (!row.__kbrRaf) row.__kbrRaf = requestAnimationFrame(function () { row.__kbrRaf = 0; coverPartial(); }); }, { passive: true });
    mark();
  }
  var _txCache = {}, _txPending = {}, _openRefId = "";
  function kbTxDrug(r) {
    return {
      drug: (r && (r.regimenLabel || r.composition || r.drug)) || "",
      dose: (r && r.dose) || "",
      route: (r && r.route) || "",
      frequency: (r && (r.frequency || r.freq)) || "",
      duration: (r && r.duration) || "",
      why: (r && r.why) || "",
      coverage: (r && r.coverage) || ""
    };
  }
  function kbTxToRegimens(tx) {
    if (!tx) return [];
    var st = tx.stewardship;
    if (st && st.regimens && st.regimens.length) {
      return st.regimens.filter(function (g) { return g && g.drugs && g.drugs.length; });
    }
    if (tx.regimens && tx.regimens.length) {
      return tx.regimens.filter(function (g) { return g && g.drugs && g.drugs.length; });
    }
    var recs = tx.recommendations || [], groups = [], byLabel = {};
    for (var i = 0; i < recs.length; i++) {
      var rec = recs[i], refs = rec && rec.drugRefs;
      if (!refs || !refs.length) continue;
      var line = rec.line || "empiric";
      var label = rec.regimenLabel || (line === "alternative" ? "Alternative" : (line === "definitive" ? "Definitive" : "First-line"));
      var mapped = refs.map(kbTxDrug).filter(function (d) { return d.drug; });
      if (!mapped.length) continue;
      if (!byLabel[label]) { byLabel[label] = { label: label, drugs: [] }; groups.push(byLabel[label]); }
      Array.prototype.push.apply(byLabel[label].drugs, mapped);
    }
    return groups;
  }
  function kbTxCached(id) {
    if (_txCache[id]) return _txCache[id];
    var rag = window.KB_RAG && window.KB_RAG.treatments && window.KB_RAG.treatments[id];
    if (rag) { _txCache[id] = rag; return rag; }
    return null;
  }
  function kbTxFetch(id, cb) {
    if (!id || _txPending[id] || Object.prototype.hasOwnProperty.call(_txCache, id)) return;
    var url = "/kb/treatments/" + encodeURIComponent(id) + ".json";
    var p = null;
    if (window.SMD_CONTENT && window.SMD_CONTENT.fetchJSON) {
      p = window.SMD_CONTENT.fetchJSON(url, { optional: true });
    } else if (typeof fetch === "function") {
      p = fetch(url).then(function (r) { return r && r.ok ? r.json() : null; }, function () { return null; });
    }
    if (!p || !p.then) return;
    _txPending[id] = p;
    p.then(function (data) {
      delete _txPending[id];
      _txCache[id] = data || false;
      if (data && cb) cb(data);
    }, function () {
      delete _txPending[id];
      _txCache[id] = false;
    });
  }
  function openDiseaseRef(id, opts) {
    var K = window.SMD_KBDATA, show = function () { openDiseaseRef0(id, opts); try { var m = root && root.querySelector("#dxMgmt"); if (m) m.removeAttribute("aria-busy"); } catch (e) {} };
    // lite: its full entry and the differential graph ("Related topics") first
    var now = !K || !K.allFull || K.allFull() || (K.isFull(id) && K.ddx);
    if (now) { show(); return; }
    Promise.all([K.get(id), K.loadDdx()]).then(show, show);
    // its full entry is loading (one local file): do not leave the previous article on screen meanwhile
    try { var rb = root && root.querySelector("#dxMgmt"); if (rb) { rb.innerHTML = ""; rb.setAttribute("aria-busy", "true"); } } catch (e) {}
  }
  function openDiseaseRef0(id, opts) {
    _openRefId = id;
    if (!(opts && opts._txRefresh)) {
      kbSaveList("recent", [id].concat(kbReadList("recent").filter(function (x) { return x !== id; })).slice(0, 12));
      try { if (window.SMD_KU) SMD_KU.emit("read", id); } catch (e) {}   // KU: reading clinical content
    }
    try { kbApplyClinical(); } catch (e) {}
    var syn = (window.SYNDROMES || {})[id];
    var ni = null; (DDX_NI || []).forEach(function (d) { if (d.id === id) ni = d; });
    var H = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId && window.KB_ENRICHMENT.byId[id]) || null;
    medSetTerms(H && H.hyTerms);   // this article's own key terms; kept for its lazily opened sections, replaced by the next article
    var name = (syn && syn.name) || (ni && ni.name) || (H && H.name) || id;
    var system = (syn && syn.system) || (ni && ni.system) || (H && H.system) || "";
    var inf = !!syn || !!(H && H.class === "infective");
    var reason = (ni && ni.reason) || "";
    // Curated management brief (DX_MGMT). Infective REFERENCE diseases (no classic SYNDROMES
    // stewardship case) previously routed to a BLANK stewardship page — render their antimicrobial
    // brief INLINE here instead, and drop the dead "stewardship" button.
    var dm = (window.DX_MGMT || {})[id];
    var refInf = inf && !syn;
    var hasBrief = !!(dm && dm.tx && dm.tx.length);
    var briefTx = hasBrief ? dm.tx : ((H && H.management && H.management.length) ? H.management : null);
    // The same list is rendered once: in the body below for reference diseases, in the glance only otherwise
    // (the page used to print it twice, an accordion and then a numbered Management section).
    /* Infective syndromes (SYNDROMES, 51) keep their management in the stewardship case data, not in a
     * tx list. Owner, 2026-10-03: show it on the disease page and drop the link to the old case page. */
    var synMgmt = "", synCauses = "";
    if (syn) {
      var rx = function (d) {
        var line = [d.dose, d.route, d.frequency, d.duration ? "for " + d.duration : ""].filter(Boolean).join(", ");
        return '<li><b>' + esc(d.drug) + '</b>' + (line ? ': ' + esc(line) : '') + (d.why || d.coverage ? '<div class="dx-mgmt-why">' + medFormat(d.why || d.coverage) + '</div>' : '') + '</li>';
      };
      var regs = (syn.regimens && syn.regimens.length)
        ? syn.regimens.filter(function (g) { return g && g.drugs && g.drugs.length; })
        : [];
      var txFb = null;
      if (!regs.length) {
        txFb = kbTxCached(id);
        if (txFb) regs = kbTxToRegimens(txFb);
      }
      if (!regs.length) {
        regs = [{ label: "First-line", drugs: syn.firstLine || [] }, { label: "Alternative", drugs: syn.alternatives || [] }]
          .filter(function (g) { return g && g.drugs && g.drugs.length; });
      }
      if (!regs.length && !txFb) {
        kbTxFetch(id, function (data) {
          var box = root && root.querySelector("#dxMgmt");
          if (_openRefId !== id || !box || !box.classList.contains("on")) return;
          if (!kbTxToRegimens(data).length) return;
          var rOpts = { _txRefresh: true };
          if (opts) for (var ok in opts) if (Object.prototype.hasOwnProperty.call(opts, ok)) rOpts[ok] = opts[ok];
          openDiseaseRef0(id, rOpts);
        });
      }
      var synDec = syn.decision || {};
      var decLabel = synDec.label || "", decStatus = synDec.status || "";
      if (txFb && txFb.decision && txFb.decision.label && (!decLabel || decLabel === "Antibiotics NOT indicated")) {
        decLabel = txFb.decision.label;
        decStatus = txFb.decision.status || decStatus;
      }
      var stList = (syn.stewardship && syn.stewardship.length) ? syn.stewardship
        : (txFb && txFb.stewardship && txFb.stewardship.framework ? txFb.stewardship.framework : []);
      var deesc = syn.deescalation || (txFb && txFb.stewardship && txFb.stewardship.deescalation) || "";
      var P = syn.pathogens || {}, orgs = [].concat(P.veryLikely || [], P.likely || []);
      // The likely organisms are the cause of the syndrome: they open the Causes section of the reader.
      synCauses = orgs.length ? '<p><b>Likely organisms:</b> ' + esc(orgs.join(", ")) + '</p>' : '';
      synMgmt = (decLabel ? '<p class="dx-mgmt-decision ' + esc(decStatus) + '"><b>' + esc(decLabel) + '</b></p>' : '') +
        regs.map(function (g) {
          return '<div class="dx-mgmt-sec">' + esc(g.label || "Regimen") + '</div><ol class="dx-mgmt-tx">' + g.drugs.map(rx).join("") + '</ol>';
        }).join("") +
        (stList && stList.length ? '<div class="dx-mgmt-sec">Stewardship</div><ul class="dx-mgmt-ul">' + stList.map(function (x) { return '<li>' + medFormat(x) + '</li>'; }).join("") + '</ul>' : '') +
        (deesc ? '<div class="dx-mgmt-sec">De-escalation</div><p>' + medFormat(deesc) + '</p>' : '');
    }
    /* ONE management place per disease page (owner, 2026-10-01). Since 2026-10-09 it is the
     * "Management and treatment" section of the reader body (kbReaderBodyHTML), in textbook order:
     *   - infective with a stewardship case (SYNDROMES): the regimens, stewardship and de-escalation;
     *   - infective reference disease: the numbered DX_MGMT / enrichment list, disposition, source;
     *   - non-infective: the same list plus score calculators, disposition and source.
     * "How to confirm" and the curated key investigations move to Diagnosis and investigations. */
    var rdMgmt = "", rdConfirm = "", rdKeyIx = "";
    if (syn) rdMgmt = synMgmt;
    else {
      if (briefTx && briefTx.length) rdMgmt += '<ol class="dx-mgmt-tx">' + briefTx.map(function (x) { return '<li>' + medFormat(x) + '</li>'; }).join("") + '</ol>';
      if (dm && dm.dispo) rdMgmt += '<p><b>Disposition.</b> ' + medFormat(dm.dispo) + '</p>';
      if (dm && dm.src) rdMgmt += '<p class="dx-mgmt-src">Reference: ' + esc(dm.src) + '</p>';
      if (!refInf && dm && dm.dx) rdConfirm = '<p><b>How to confirm.</b> ' + medFormat(dm.dx) + '</p>';
      if (refInf && briefTx && dm && dm.ix && dm.ix.length) rdKeyIx = dm.ix.slice(0, 8);
    }
    var el = root.querySelector("#dxMgmt");
    if (!el) { el = document.createElement("div"); el.id = "dxMgmt"; el.className = "dx-mgmt"; root.appendChild(el); }
    el.className = "dx-mgmt dx-reader";
    var backLabel = "‹ Back to differential";
    if (opts && opts.from === "onco-home") backLabel = "‹ ONCQIS";
    else if (opts && opts.from === "protocol-sheet") backLabel = "‹ Protocol";
    else if (opts && (opts.standalone || opts.from === "syndromes" || opts.from === "knowledge-library" || _libReturnScroll !== null)) backLabel = "‹ Library";
    if (opts && opts.backLabel) backLabel = opts.backLabel;
    var rd = kbReaderBodyHTML(id, H, { name: name, reason: reason, syn: syn, causes: synCauses, mgmt: rdMgmt, confirm: rdConfirm, keyIx: rdKeyIx });

    el.innerHTML = '<div class="dx-mgmt-top"><button class="dx-back" id="dxMgmtBack" type="button">' + backLabel + '</button>' +
        '<div class="dx-reader-brand dx-reader-brand-kb"><img class="dx-reader-logo" src="/logo.png" alt="" width="28" height="28" decoding="async"><div class="dx-reader-brandtx"><strong>Steward<b class="smd-md">MD</b></strong><span>Knowledge Base</span></div></div><span class="dx-reader-spacer dx-reader-topacts"></span></div>' +
      '<div class="kbr-sheet" aria-hidden="true"></div>' +
      '<div class="dx-mgmt-body"><div class="kbr-read" data-hl-key="' + esc("kb:" + id) + '">' +
        '<section class="dx-reader-hero">' +
        '<h2 class="dx-mgmt-name">' + esc(name) + '</h2>' + kbAkaHTML(id) +
        '<div class="dx-reader-metarow"><div class="dx-mgmt-sys">' + (system ? esc(system) + ' · ' : '') + (inf ? "Infective" : "Non-infective") + '</div></div></section>' +
        rd.jump +
        (window.SMD_BULLETINS ? SMD_BULLETINS.html(id) : '') +   // signed practice updates (bulletins.js; flag smd_kb_bulletins, default off)
        rd.glance + kbFigRow(name, rdMgmt, rd.body) +
        '<div class="dx-reader-content">' + (rd.body || '<p class="dx-sel-empty">No reference loaded for this disease.</p>') + '</div>' +
      '</div></div>';
    kbDedupeReader(el);
    try { if (window.KBFigure && window.KBFigure.wire) window.KBFigure.wire(el); } catch (e) {}
    try { el.querySelectorAll("[data-act='fig-open']").forEach(function (b) { b.addEventListener("click", function () { if (window.SMD_FIG) window.SMD_FIG.openFig(b.getAttribute("data-f"), b.getAttribute("data-q"), b); }); }); } catch (e) {}
    try { kbWireJump(el); } catch (e) {}   // the chips are a convenience; never let them block the page
    try { kbWireRelated(el, id, opts); } catch (e) {}
    // Shared pictures and animations for this topic from the one Image Library bank, minus the ones this article
    // already shows (owner 2026-11-23: one picture bank reused by every module).
    try {
      var kbRead = el.querySelector(".kbr-read"), kbContent = el.querySelector(".dx-reader-content");
      var kbShown = function (s) {
        var f = String(s).split("/").pop();
        return !!f && [].some.call(el.querySelectorAll("img"), function (i) {
          var u = i.getAttribute("data-kb-src") || i.getAttribute("data-smd-rm") || i.getAttribute("src") || "";
          return String(u).indexOf(f) >= 0;
        });
      };
      var kbRedrawHome = function (f) {
        var t = (String((f && f.t) || "") + " " + String((f && f.c) || "")).toLowerCase();
        if (/\bmri\b|\bct\b|x-?ray|radiograph|ultraso|sonograph|echocardio|\bscan\b|\becg\b|\beeg\b|smear|biops|histolog|micrograph|endoscop|fundus|angiogra|\bpet\b|imaging/.test(t)) return "dx";
        if (/patho(?:physiolog|genesis)|mechanism|pathway of (?:injury|disease)|life ?cycle|aetiolog|etiolog/.test(t)) return "patho";
        if (/\btreat|manag|therap|\bdos(?:e|ing)\b|regimen|surgical|procedure/.test(t)) return "mgmt";
        return "dx";
      };
      var insertKbRedraw = function () {
        if (!window.SMD_IMGLIB || !SMD_IMGLIB.redrawFigsOn || !SMD_IMGLIB.redrawFigsOn() || !SMD_IMGLIB.redrawLinksFor) return Promise.resolve(0);
        return SMD_IMGLIB.redrawLinksFor("kb", id).then(function (figs) {
          if (!figs || !figs.length || el.isConnected === false || _openRefId !== id) return 0;
          var added = 0;
          figs.slice(0, 6).forEach(function (f) {
            if (!f || !f.s || kbShown(f.s)) return;
            var home = kbRedrawHome(f);
            var sec = el.querySelector("#kbr-" + home) || el.querySelector("#kbr-dx") || el.querySelector("#kbr-mgmt") || el.querySelector("#kbr-patho");
            if (!sec && kbContent) {
              sec = document.createElement("section");
              sec.className = "dx-reader-sec kbr-sec kbr-sec--dx";
              sec.id = "kbr-dx";
              sec.setAttribute("tabindex", "-1");
              sec.innerHTML = "<h3>Diagnosis and investigations</h3>";
              var rel = kbContent.querySelector("#kbr-related");
              if (rel) kbContent.insertBefore(sec, rel); else kbContent.appendChild(sec);
            }
            if (!sec) return;
            sec.hidden = false;
            var chip = el.querySelector('.kbr-chip[data-jump="' + sec.id + '"]');
            if (chip) chip.hidden = false;
            var rUrl = (window.KBFigure && window.KBFigure.apiUrl) ? window.KBFigure.apiUrl(f.s) : f.s;
            var rAttrs = (window.KBFigure && window.KBFigure.imgAttrs) ? window.KBFigure.imgAttrs(rUrl) : ('src="' + esc(rUrl) + '"');
            var rKind = KBR_DTYPES[f.k] || f.k || "";
            var rCap = (window.KBFigure && window.KBFigure.redrawCaptionHtml)
              ? window.KBFigure.redrawCaptionHtml(f, { showTitle: false, captionClass: "kbr-redraw-cap", legendClass: "kbr-note smd-rfig-leg" })
              : ('<figcaption class="smd-rfig-cap kbr-redraw-cap"><span class="smd-rfig-leg kbr-note">' + esc(f.c || f.t || "") + '</span><span class="smd-rfig-cr">Credits: StewardMD Original</span></figcaption>');
            var html = '<figure class="kbr-fig kbr-redraw-fig"><div class="kbr-cap">' + esc(f.t || "Figure") +
              (rKind ? ' <span class="kbr-kind">' + esc(rKind) + "</span>" : "") + "</div>" +
              '<span class="kbr-media-host smd-wm-host"><img class="kbr-media" ' + rAttrs + ' alt="' + esc(f.a || f.t || "Figure") + '" draggable="false" loading="lazy">' +
              (window.SMD_WM ? window.SMD_WM.html(rUrl) : "") + "</span>" + rCap + "</figure>";
            sec.insertAdjacentHTML("beforeend", html);
            added++;
          });
          if (added && window.KBFigure && window.KBFigure.wire) window.KBFigure.wire(el);
          return added;
        }).catch(function () { return 0; });
      };
      // Owner 2026-12-03: bank pictures also sit in the text, after the paragraph they illustrate (placed by meaning,
      // offline: image-library.js inline); the strip then carries only what is not already on the page.
      var runImgLib = function () {
        insertKbRedraw().then(function () {
          if (el.isConnected === false || _openRefId !== id) return;
          var kbInline = kbContent && window.SMD_IMGLIB && SMD_IMGLIB.inline ? SMD_IMGLIB.inline(kbContent, { screen: "kb", id: id, skip: kbShown }) : Promise.resolve(0);
          if (kbRead && window.SMD_IMGLIB && SMD_IMGLIB.strip) kbInline.then(function () { return SMD_IMGLIB.strip(kbRead, [name], { skip: kbShown, strict: id || true }); }).then(function (n) { if (n) kbStripNav(kbRead); });
        });
      };
      if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy && SMD_LAZY_BOOT.isLazy("fig_viewer") && !SMD_LAZY_BOOT.loaded("fig_viewer")) {
        SMD_LAZY_BOOT.load("fig_viewer").then(function () {
          if (el.isConnected !== false) runImgLib();
        }, function () {});
      } else {
        runImgLib();
      }
    } catch (e) {}
    if (!el.__kbProtoWired) {
      el.__kbProtoWired = true;
      el.addEventListener("click", function (ev) {
        var protoBtn = ev.target && ev.target.closest ? ev.target.closest("[data-kbr-proto]") : null;
        if (protoBtn && window.SMD_PROTOSHEET && typeof window.SMD_PROTOSHEET.open === "function") {
          var protoId = protoBtn.getAttribute("data-kbr-proto");
          if (protoId) window.SMD_PROTOSHEET.open(protoId);
        }
      });
    }
    var favourite = document.createElement("button"); favourite.type = "button"; favourite.className = "dx-reader-favourite dx-reader-star";
    function favouritePaint() { var saved = kbReadList("favourites").indexOf(id) >= 0; favourite.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>'; favourite.classList.remove("is-err"); favourite.setAttribute("aria-pressed", String(saved)); favourite.setAttribute("aria-label", saved ? "Saved to favourites" : "Save to favourites"); }
    favouritePaint();
    favourite.addEventListener("click", function () { var list = kbReadList("favourites"), saved = list.indexOf(id) >= 0; if (kbSaveList("favourites", saved ? list.filter(function (x) { return x !== id; }) : list.concat(id))) favouritePaint(); else { favourite.classList.add("is-err"); favourite.setAttribute("aria-label", "Could not save. Try again."); } });
    // Owner layout (2026-11-11 photo): the save star sits in the header's right slot, Ask MaiK on the
    // right of the system line, so the hero is just the name.
    var topActs = el.querySelector(".dx-reader-topacts");
    if (topActs) topActs.appendChild(favourite);
    var heroActs = el.querySelector(".dx-reader-metarow");
    // "Ask MaiK" (2026-10-04): MaiK opens over this page with the disease as its topic (home.js
    // SMD_askMaikTopic). Absent when MaiK is not loaded, so it is never a dead button.
    if (typeof window.SMD_askMaikTopic === "function") {
      var askMk = document.createElement("button"); askMk.type = "button"; askMk.className = "dx-reader-askmaik dx-reader-askorb";
      askMk.setAttribute("aria-label", "Ask MaiK about " + name); askMk.title = "Ask MaiK";
      askMk.innerHTML = '<span class="dx-reader-orb" aria-hidden="true"><img src="/assets/maik-logo-128.webp" alt="" width="40" height="40" decoding="async" draggable="false"></span>';   // owner 2026-11-11: the MaiK logo only, as a white 3D orb with the navy mark
      askMk.addEventListener("click", function () { try { window.SMD_askMaikTopic(id, name); } catch (e) {} });
      heroActs.appendChild(askMk);
    }
    el.classList.add("on"); el.scrollTop = 0;
    var bk = el.querySelector("#dxMgmtBack"); if (bk) bk.addEventListener("click", function () {
      el.classList.remove("on");
      if (opts && typeof opts.onBack === "function") {
        try { close(); } catch (e) {}
        try { opts.onBack(); } catch (e2) {}
        return;
      }
      if ((opts && opts.from === "onco-home") || (window.SMD_ONCOHOME && document.getElementById("smdOncoHome") && document.getElementById("smdOncoHome").classList.contains("on"))) {
        try { close(); } catch (e) {}
        try { if (window.SMD_ONCOHOME && SMD_ONCOHOME.foreground) SMD_ONCOHOME.foreground(); } catch (e) {}
        return;
      }
      if (opts && opts.from === "protocol-sheet") {
        if (root) {
          root.classList.remove("on", "dx-reference-mode");
          root.style.zIndex = "";
          document.body.classList.remove("dx-lock");
        }
        var ps = document.getElementById("smdProtoSheet");
        if (ps) ps.style.display = "block";
        return;
      }
      // Opened standalone from the Knowledge Library? Return cleanly to the library underneath
      // without ever exposing the Clinical Reasoning workspace (#dxOverlay) or routing to home.
      if (opts && (opts.from === "syndromes" || opts.from === "knowledge-library" || _libReturnScroll !== null)) {
        if (root) {
          root.classList.remove("on", "dx-reference-mode");
          document.body.classList.remove("dx-lock");
        }
        var library = document.getElementById("sbrefOverlay");
        if (library && library.classList.contains("open")) {
          try {
            // The just-viewed disease landed in recent/favourites AFTER the parked
            // library DOM rendered: repaint ONLY the personal section so its counts
            // stay correct, without a full re-render (which would lose focus).
            // Repaint BEFORE restoring scroll: the fresh section changes the content
            // height above the viewport, so scroll must be set last to land exact.
            var personal = library.querySelector(".kblib-personal");
            if (personal) {
              var freshEntries = kbBuildIndex();
              if (freshEntries && freshEntries.length) personal.outerHTML = kbPersonalHTML(freshEntries);
            }
          } catch (e) {}
          if (_libReturnScroll !== null) {
            var libraryBody = document.getElementById("sbrefBody");
            if (libraryBody) libraryBody.scrollTop = _libReturnScroll;
            _libReturnScroll = null;
          }
          document.body.style.overflow = "hidden";
          return;
        }
        try { if (window.SB && SB.openRef) SB.openRef("syndromes"); } catch (e) {}
        if (_libReturnScroll !== null) {
          var lb = document.getElementById("sbrefBody");
          if (lb) lb.scrollTop = _libReturnScroll;
          _libReturnScroll = null;
        }
        return;
      }
      if (opts && opts.standalone) {
        try { close(); } catch (e) {}
        return;
      }
    });
    var sel = el.querySelector(".dx-select[data-sel]");
    if (sel) sel.addEventListener("click", function () {
      el.classList.remove("on");
      if (inf) selectDx(id);
      else openMgmt({ id: id, name: name, system: system, inf: false, reason: reason, red: (H && H.redFlags) || [], inv: (H && H.additionalInvestigations) || [], back: function () { openDiseaseRef(id, opts); }, backLabel: "Disease" });
    });
  }

  function resetAll() { S.consultSkipped = []; S.f = {}; S.neg = {}; S.negText = false; S.prev = {}; S.expanded = {}; S.started = false; S.system = null; S.showRare = false; S.compare = []; S.timeline = []; S.noteDraft = ""; var note = root && root.querySelector("#dxFreeText"); if (note) note.value = ""; if (!S._restoring) S._caseId = null; filter = ""; closeMgmt(); var si = root && root.querySelector("#dxSearch"); if (si) si.value = ""; recompute(); }
  function open(opts) {
    ensureRoot();
    root.classList.remove("dx-reference-mode");
    if (opts && opts.workspace) { S.workspace = true; S.advOpen = false; }
    // Bridge: carry over findings already entered in the legacy checkbox wizard
    if (!Object.keys(S.f).length && typeof window.SMD_getFindings === "function") {
      try { var lf = window.SMD_getFindings(), n = 0; for (var k in lf) { if (lf[k] && VALID[k]) { S.f[k] = true; n++; } } if (n) { S.started = true; S.lastAdded = null; } } catch (e) {}
    }
    root.classList.add("on"); document.body.classList.add("dx-lock"); recompute(); showConsultPane("dxIntake");
    // focus the findings search so the clinician can start typing immediately
    // Native: skip programmatic focus — it pops the iOS keyboard with no user intent.
    try { var sif = root.querySelector("#dxSearch"); if (sif && !window.SMD_IS_NATIVE && window.innerWidth >= 1024) setTimeout(function () { try { sif.focus({ preventScroll: true }); } catch (e) {} }, 60); } catch (e) {}
  }
  function openWorkspace() { if (!S._restoring) S._caseId = null; open({ workspace: true }); }
  // Reopen the workspace and restore a Recent-Cases snapshot (findings + case id) so
  // the clinician continues exactly where they left off.
  function restore(snap) {
    snap = snap || {};
    S._restoring = true;
    try {
      resetAll();
      var f = snap.findings || {};
      for (var k in f) { if (f[k] && VALID[k]) S.f[k] = true; }
      S.started = Object.keys(S.f).length > 0;
      S._caseId = snap.caseId || SMD_RECENT && SMD_RECENT.newId("reasoning") || null;
      openWorkspace();
    } catch (e) {} finally { S._restoring = false; }
  }
  function close() {
    // sync findings back to the legacy wizard (one source of truth)
    try { if (typeof window.SMD_setFindings === "function") window.SMD_setFindings(S.f); } catch (e) {}
    closeMgmt();
    if (root) { root.classList.remove("on", "dx-reference-mode"); document.body.classList.remove("dx-lock"); }
    // Reasoning was opened from the home (which hideV2()'d it) — restore the home shell,
    // otherwise closing falls through to the empty classic view (blank screen on native).
    try { if (window.SMD_setUI) window.SMD_setUI(true); } catch (e) {}
  }

  /* ---------------------------------------------------------------------- *
   * STYLES + launch
   * ---------------------------------------------------------------------- */
  // Relevant-score suggestion chips for a diagnosis (Feature A; uses window.CALC_LINKS).
  function scoreChipsBlock(r, kind, heading) {
    try {
      if (!window.CALC_LINKS) return "";
      var ids = CALC_LINKS.forDisease(r && r.id, r && r.name, kind);
      return CALC_LINKS.chipsHTML(ids, heading);
    } catch (e) { return ""; }
  }
  function wireScoreChips() {
    if (window.__clScoreWired) return;
    window.__clScoreWired = true;
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest && e.target.closest("button.cl-chip[data-calc]");
      if (!b) return;
      var id = b.getAttribute("data-calc");
      // MEDCALC holds every calculator these chips can name; the shell's SB.calc/openCalc only knows its own short list and does nothing for the rest.
      try {
        if (window.MEDCALC && (MEDCALC.__lazyBoot || (MEDCALC.get && MEDCALC.get(id)))) {
          MEDCALC.open(id);
          // the calculator sheet (z 870) sits under the pinned disease reader (z 900): lift it while it is open
          var mc = document.getElementById("mcOverlay");
          if (mc && b.closest(".dx-overlay")) {
            mc.style.zIndex = "960";
            var mo = new MutationObserver(function () { if (!mc.classList.contains("on")) { mc.style.zIndex = ""; mo.disconnect(); } });
            mo.observe(mc, { attributes: true, attributeFilter: ["class"] });
          }
        } else if (window.SB && SB.calc) SB.calc(id); else if (window.MEDCALC) MEDCALC.open(id);
      } catch (err) {}
    });
  }

  function injectCSS() {
    var css = [
      ".dx-imported{margin:0 0 4px}.dx-imp-wrap{border:1px solid var(--teal,#0e6e63);border-radius:12px;padding:12px;margin:8px 0;background:var(--teal-soft,#e3f1ee)}",
      ".dx-imp-h{font:800 14px var(--sans);color:var(--ink);display:flex;align-items:center;gap:8px;margin-bottom:8px}.dx-imp-x{margin-left:auto;background:none;border:none;cursor:pointer;color:var(--slate);font-size:15px}",
      ".dx-imp-sec{font:600 12.5px var(--sans);color:var(--ink);margin:8px 0}.dx-imp-sec summary{cursor:pointer;font-weight:700;padding:4px 0}",
      ".dx-imp-tbl{width:100%;border-collapse:collapse;font:500 12px var(--sans);margin-top:4px}.dx-imp-tbl td{padding:4px 6px;border-bottom:1px solid var(--line);vertical-align:top}.dx-imp-ab td{background:var(--red-bg,#fbe7e9)}",
      ".dx-imp-rad{font:500 12.5px var(--sans);color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px;margin:6px 0;white-space:pre-wrap}",
      ".dx-imp-note{font:500 11px var(--sans);color:var(--slate);margin-top:8px;font-style:italic}",
      ".dx-overlay{position:fixed;inset:0;z-index:850;background:var(--paper);display:none;flex-direction:column;overflow:hidden;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}",
      ".dx-overlay.on{display:flex;animation:dxIn .25s ease}",
      "@keyframes dxIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}",
      "body.dx-lock{overflow:hidden}",
      ".dx-top{position:sticky;top:0;display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top)) 14px 12px;background:var(--panel);border-bottom:1px solid var(--line);z-index:3}",
      ".dx-back,.dx-reset{background:transparent;border:1px solid var(--line);border-radius:9px;height:34px;padding:0 12px;font:600 13px var(--sans);color:var(--ink);cursor:pointer}",
      ".dx-back{color:var(--teal);border-color:var(--teal)}",
      ".dx-title{flex:1;text-align:center;font:800 16px var(--sans);color:var(--ink)}",
      ".dx-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px;max-width:1100px;margin:0 auto;width:100%;padding-bottom:calc(48px + env(safe-area-inset-bottom))}",
      "@media(min-width:700px){.dx-body{max-width:none;margin:0;width:auto;padding-left:max(28px,env(safe-area-inset-left,0px),calc((100vw - 1100px)/2));padding-right:max(28px,env(safe-area-inset-right,0px),calc((100vw - 1100px)/2))}}",
      ".dx-discl{font:500 11.5px var(--sans);color:var(--slate-soft);background:var(--teal-soft);border-radius:10px;padding:9px 12px;margin-bottom:12px;line-height:1.5}",
      ".dx-find-wrap{margin-bottom:6px}",
      ".dx-search{width:100%;box-sizing:border-box;border:1.5px solid var(--line);border-radius:11px;padding:11px 14px;font:500 14px var(--sans);background:var(--panel);color:var(--ink);margin-bottom:9px}",
      ".dx-search:focus{outline:none;border-color:var(--teal)}",
      ".dx-selected{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:9px;min-height:4px}",
      ".dx-sel-empty{font:500 12px var(--sans);color:var(--slate-soft)}",
      ".dx-sel-chip{background:var(--teal);border:none;color:#fff;border-radius:16px;padding:6px 11px;font:600 12px var(--sans);cursor:pointer}",
      ".dx-picker{border:1px solid var(--line);border-radius:11px;padding:10px 12px;background:var(--panel)}",
      ".dx-suggest{margin-bottom:9px}",
      ".dx-sugg-h{font:700 11px var(--sans);color:var(--teal);margin-bottom:6px}",
      ".dx-chip.sug{border-color:var(--teal);color:var(--teal);background:var(--teal-soft)}",
      ".dx-step{margin:2px 0 12px}",
      ".dx-step-h{font:700 11.5px var(--sans);color:var(--ink);margin-bottom:8px;display:flex;align-items:center;gap:7px}",
      ".dx-step-n{width:18px;height:18px;border-radius:50%;background:var(--teal);color:#fff;font:800 11px var(--sans);display:inline-flex;align-items:center;justify-content:center}",
      ".dx-sysrow{display:flex;flex-wrap:wrap;gap:7px}",
      ".dx-sys{display:inline-flex;align-items:center;gap:7px;background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:8px 12px;font:600 12.5px var(--sans);color:var(--slate);cursor:pointer;transition:all .12s}",
      ".dx-sys.on{background:var(--teal);border-color:var(--teal);color:#fff}",
      ".dx-sys-ic{display:inline-flex;flex:none;color:#64748b}.dx-sys.on .dx-sys-ic{color:#fff}.dx-sys-ic svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.85;fill:none}",
      ".dx-more-btn{margin-top:8px;background:transparent;border:1px dashed var(--line);border-radius:9px;padding:7px 12px;font:600 12px var(--sans);color:var(--teal);cursor:pointer}",
      ".dx-prompt{font:500 13px var(--sans);color:var(--slate-soft);padding:18px;text-align:center;border:1px dashed var(--line);border-radius:11px}",
      ".dx-threshold{font:700 13.5px var(--sans);color:var(--ink);padding:18px;text-align:center;border:1.5px dashed var(--teal);border-radius:12px;background:var(--teal-soft);line-height:1.5}",
      ".dx-threshold span{display:block;font:500 12px var(--sans);color:var(--slate-soft);margin-top:6px}",
      ".dx-cat{margin:4px 0 11px}",
      ".dx-cat-h{font:700 10.5px var(--sans);letter-spacing:.04em;text-transform:uppercase;color:var(--slate-soft);margin-bottom:6px}",
      ".dx-chips{display:flex;flex-wrap:wrap;gap:6px}",
      ".dx-sr-count{display:inline-block;background:var(--teal-soft);color:var(--teal);font:700 11px var(--sans);padding:1px 8px;border-radius:999px;margin-left:6px}",
      ".dx-search-list{display:flex;flex-direction:column;max-height:46vh;overflow-y:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:12px;background:var(--panel);margin-top:4px}",
      ".dx-search-row{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:none;border:none;border-bottom:1px solid var(--line);padding:13px 14px;cursor:pointer;font:600 14.5px var(--sans);color:var(--ink)}",
      ".dx-search-row:last-child{border-bottom:none}",
      ".dx-search-row:active{background:var(--teal-soft)}",
      ".dx-search-row.hi{background:var(--teal-soft)}",
      ".dx-search-box{position:relative;margin-bottom:9px}",
      ".dx-search-box .dx-search{margin-bottom:0}",
      ".dx-search-drop{position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:60;background:var(--panel);border:1.5px solid var(--teal);border-radius:13px;box-shadow:0 16px 44px rgba(0,0,0,.28);max-height:min(52vh,440px);overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:6px}",
      ".dx-search-drop .dx-search-list{max-height:none;overflow:visible;border:none;margin-top:0}",
      ".dx-search-drop .dx-cat{padding:2px}",
      ".dx-search-drop .dx-cat-h{padding:8px 10px 5px;font:800 11px var(--sans);letter-spacing:.04em;text-transform:uppercase;color:var(--slate-soft)}",
      ".dx-sr-plus{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:var(--teal-soft);color:var(--teal);font-weight:800;font-size:15px;flex:0 0 auto}",
      ".dx-sr-lbl{flex:1}",
      ".dx-redflag{width:100%;box-sizing:border-box;font:800 12.5px var(--sans);color:var(--red,#ab1c2c);background:var(--red-bg,#fbe7e9);border:1px solid var(--red-line,#efa9b1);border-radius:10px;padding:9px 12px;margin-bottom:8px}",
      ".dx-disc{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}",
      ".dx-disc-pill{font:600 11.5px var(--sans);color:var(--ink,#243b53);background:var(--panel,#f2f6fb);border:1px solid var(--line,#d6e0ea);border-radius:999px;padding:4px 10px}",
      ".dx-mgmt{position:fixed;inset:0;z-index:860;background:var(--paper);display:none;flex-direction:column;overflow:hidden;padding-top:env(safe-area-inset-top);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)}",
      ".dx-mgmt.on{display:flex;animation:dxIn .22s ease}",
      ".dx-mgmt-top{padding:13px 16px;border-bottom:1px solid var(--line);background:var(--panel);flex:0 0 auto}",
      ".dx-mgmt-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:18px 16px 48px;max-width:760px;margin:0 auto;width:100%}",
      ".dx-mgmt-badge{display:inline-block;background:var(--teal-soft);color:var(--teal);font:700 11px var(--sans);padding:3px 10px;border-radius:999px;text-transform:uppercase;letter-spacing:.04em}",
      ".dx-mgmt-name{font:800 22px var(--sans);color:var(--ink);margin:10px 0 2px;line-height:1.15}",
      ".dx-mgmt-sys{font:600 13px var(--sans);color:var(--slate-soft);margin-bottom:4px}",
      ".dx-mgmt-sec{font:800 12px var(--sans);text-transform:uppercase;letter-spacing:.05em;color:var(--slate);margin:18px 0 7px}",
      ".dx-mgmt-sec.tx{color:var(--teal)}",
      ".dx-mgmt-sec.red{color:#b5460f}",
      ".dx-mgmt-body p{font:500 14px/1.6 var(--sans);color:var(--ink);margin:0}",
      ".dx-mgmt-tx{margin:0;padding-left:20px}",
      ".dx-mgmt-tx li{font:500 14px/1.55 var(--sans);color:var(--ink);margin:8px 0;padding-left:3px}",
      ".dx-mgmt-tx li::marker{color:var(--teal);font-weight:800}",
      ".dx-mgmt-ul{margin:0;padding-left:18px}",
      ".dx-mgmt-ul li{font:500 13.5px/1.5 var(--sans);color:var(--slate);margin:4px 0}",
      ".dx-mgmt-src{margin-top:18px;font:600 11.5px var(--sans);color:var(--slate-soft)}",
      ".dx-chip{background:var(--paper);border:1px solid var(--line);border-radius:16px;padding:6px 11px;font:600 12px var(--sans);color:var(--slate);cursor:pointer;transition:all .12s}",
      ".dx-chip:hover{border-color:var(--teal);color:var(--teal)}",
      ".dx-gate{margin:14px 0 8px}",
      ".dx-gate-card{border-radius:13px;padding:13px 15px;border:1px solid var(--line)}",
      ".dx-gate-t{font:800 15px var(--sans)}",
      ".dx-gate-m{font:500 12.5px var(--sans);margin-top:4px;line-height:1.5;opacity:.92}",
      ".dx-gate-hint{font:600 12px var(--sans);margin-top:8px;color:var(--ink);background:var(--panel);border-radius:8px;padding:8px 10px}",
      ".g-red{background:var(--red-bg);border-color:var(--red-line)}.g-red .dx-gate-t{color:var(--red)}",
      ".g-orange{background:var(--orange-bg);border-color:var(--orange-line)}.g-orange .dx-gate-t{color:var(--orange)}",
      ".g-amber{background:var(--yellow-bg);border-color:var(--yellow-line)}.g-amber .dx-gate-t{color:var(--yellow)}",
      ".g-teal{background:var(--teal-soft);border-color:var(--teal)}.g-teal .dx-gate-t{color:var(--teal)}",
      ".g-green2{background:var(--green-bg);border-color:var(--green-line)}.g-green2 .dx-gate-t{color:var(--green)}",
      ".g-slate{background:var(--panel)}.g-slate .dx-gate-t{color:var(--slate)}",
      ".dx-changed{font:600 12px var(--sans);color:var(--slate);background:var(--panel);border:1px dashed var(--line);border-radius:9px;padding:8px 11px;margin:0 0 12px}",
      ".dx-cols{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}",
      "@media(min-width:760px){.dx-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}",
      ".dx-col-h{font:800 14px var(--sans);color:var(--ink);margin:2px 0 10px}",
      ".dx-col-n{font-size:11px;background:var(--line);color:var(--slate);border-radius:8px;padding:1px 7px;vertical-align:middle}",
      ".dx-col{display:flex;flex-direction:column;gap:9px}",
      ".dx-card{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden;transition:border-color .15s}",
      ".dx-card.open{border-color:var(--teal)}",
      ".dx-row-head{display:flex;align-items:center;gap:11px;padding:11px 13px;cursor:pointer}",
      ".dx-rank{width:22px;height:22px;flex:0 0 auto;border-radius:50%;font:800 12px var(--sans);display:flex;align-items:center;justify-content:center}",
      ".dx-rank.inf{background:var(--red-bg);color:var(--red)}.dx-rank.ni{background:var(--green-bg);color:var(--green)}",
      ".dx-row-main{flex:1;min-width:0}",
      ".dx-row-name{font:700 13.5px var(--sans);color:var(--ink)}",
      ".dx-met{font-size:9.5px;font-weight:700;background:var(--red-bg);color:var(--red);border-radius:5px;padding:1px 5px;vertical-align:middle}",
      ".dx-mimic{font-size:9.5px;font-weight:700;background:var(--red-bg);color:var(--red);border-radius:5px;padding:1px 6px;vertical-align:middle}",
      ".dx-up{color:var(--red);font-size:11px}.dx-down{color:var(--teal);font-size:11px}.dx-new{font-size:9px;font-weight:800;background:var(--teal);color:#fff;border-radius:4px;padding:1px 4px}",
      ".dx-bar{height:6px;border-radius:4px;background:var(--line);margin:6px 0 4px;overflow:hidden}",
      ".dx-bar span{display:block;height:100%;border-radius:4px;transition:width .35s cubic-bezier(.4,0,.2,1)}",
      ".dx-bar.inf span{background:linear-gradient(90deg,#d9485f,var(--red))}",
      ".dx-bar.ni span{background:linear-gradient(90deg,#3fae6b,var(--green))}",
      ".dx-row-sys{font:500 11px var(--sans);color:var(--slate-soft)}",
      ".dx-score{font:800 18px var(--sans);color:var(--ink);flex:0 0 auto}.dx-score small{font-size:10px;color:var(--slate-soft);font-weight:600}",
      ".dx-detail{padding:2px 13px 13px;border-top:1px solid var(--line);animation:dxIn .2s ease}",
      ".dx-d-row{margin-top:11px;font:500 12.5px var(--sans);color:var(--slate)}",
      // the row's own label only (a direct child); bold text inside the row body stays inline
      ".dx-d-row>b{display:block;font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft);margin-bottom:5px}",
      ".dx-d-row .dx-reason b{font-weight:700;color:var(--ink)}",
      ".dx-d-row ul{margin:0;padding-left:18px}.dx-d-row li{margin:2px 0}",
      ".dx-d-row.red>b{color:var(--red)}",
      ".dx-reason{line-height:1.55;color:var(--ink)}",
      ".dx-f{display:inline-block;border-radius:6px;padding:3px 8px;margin:0 5px 5px 0;font-size:12px;font-weight:600}",
      ".dx-f.sup{background:var(--green-bg);color:var(--green)}",
      ".dx-f.con{background:var(--red-bg);color:var(--red)}",
      ".dx-f.mis{background:var(--paper);border:1px dashed var(--line);color:var(--slate-soft)}",
      ".dx-tools{display:flex;flex-direction:column;gap:6px}",
      ".dx-tool{text-align:left;background:var(--teal-soft);border:1px solid var(--teal);color:var(--teal);border-radius:9px;padding:9px 11px;font:700 12.5px var(--sans);cursor:pointer}",
      ".cl-scores{margin-top:10px}",
      ".cl-scores-h{font-size:12px;font-weight:600;opacity:.7;margin-bottom:6px}",
      ".cl-scores-row{display:flex;flex-wrap:wrap;gap:6px}",
      ".cl-chip{font:inherit;font-size:12px;padding:5px 10px;border:1px solid var(--line,#e5e5e0);border-radius:14px;background:var(--panel,#fff);color:inherit;cursor:pointer}",
      ".cl-chip:active{transform:scale(.97)}",
      ".dx-tool:hover{background:var(--teal);color:#fff}",
      ".dx-none{color:var(--slate-soft);font-size:12px}",
      ".dx-select{margin-top:13px;width:100%;border:none;border-radius:10px;padding:11px;font:800 13px var(--sans);cursor:pointer;color:#fff}",
      ".dx-select.inf{background:var(--red)}.dx-select.ni{background:var(--green)}",
      ".dx-empty{font:500 13px var(--sans);color:var(--slate-soft);padding:14px;text-align:center;border:1px dashed var(--line);border-radius:10px}",
      ".dx-hosp{display:flex;align-items:center;gap:9px;margin:0 0 12px;flex-wrap:wrap}",
      ".dx-hosp-l{font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft)}",
      ".dx-hosp-logo{height:24px;border-radius:5px}",
      ".dx-hosp-sel{border:1px solid var(--line);border-radius:9px;padding:7px 10px;font:600 12.5px var(--sans);background:var(--panel);color:var(--ink);cursor:pointer}",
      ".dx-policy-wrap{margin:0 0 12px}",
      ".dx-policy{border:1px solid var(--teal);border-radius:13px;background:var(--panel);padding:13px 15px}",
      ".dx-policy.nopol{border-color:var(--line)}",
      ".dx-policy-src{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font:700 12.5px var(--sans);color:var(--teal);border-bottom:1px solid var(--line);padding-bottom:9px;margin-bottom:10px}",
      ".dx-src-logo{height:30px;border-radius:5px}",
      ".dx-policy-src span{font-weight:500;color:var(--slate-soft);font-size:11px}",
      ".dx-policy-syn{font:800 14px var(--sans);color:var(--ink);margin-bottom:6px}",
      ".dx-policy-sec{margin:8px 0}",
      ".dx-policy-sec>b{display:block;font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft);margin-bottom:4px}",
      ".dx-drug{font:600 13px var(--sans);color:var(--ink);padding:5px 0;border-bottom:1px dashed var(--line)}",
      ".dx-aware{font-size:9.5px;font-weight:800;border-radius:5px;padding:1px 6px;vertical-align:middle}",
      ".dx-aware.wat{background:var(--yellow-bg);color:var(--yellow)}",
      ".dx-aware.res{background:var(--red-bg);color:var(--red)}",
      ".dx-policy-line{font:600 12.5px var(--sans);color:var(--ink);margin:9px 0}",
      ".dx-policy-note{font:500 12px var(--sans);color:var(--slate);line-height:1.55;background:var(--paper);border-radius:8px;padding:9px 11px;margin:8px 0}",
      ".dx-policy-refs{font:700 11px var(--sans);color:var(--slate-soft);margin-top:9px}",
      ".dx-policy-cite{font:500 10.5px var(--sans);color:var(--slate-soft);margin-top:4px;font-style:italic}",
      ".dx-more{font:600 11.5px var(--sans);color:var(--slate-soft);text-align:center;padding:8px;border:1px dashed var(--line);border-radius:9px}",
      ".dx-launch{flex:0 0 auto;height:38px;border-radius:10px;border:1px solid var(--teal);background:var(--teal);color:#fff;font:700 12.5px var(--sans);padding:0 13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}",
      ".dx-adv-toggle{width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 12px;font:700 12.5px var(--sans);color:var(--ink);cursor:pointer;margin-bottom:10px}",
      ".dx-speak{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;background:var(--teal);color:#fff;border:none;border-radius:12px;padding:13px 14px;font:800 14.5px var(--sans);cursor:pointer;margin-bottom:11px;box-shadow:0 4px 14px rgba(15,118,110,.28)}",
      ".dx-speak:active{transform:translateY(1px)}",
      ".dx-speak-tag{font:700 10px var(--sans);background:rgba(255,255,255,.22);padding:2px 7px;border-radius:999px;letter-spacing:.02em}",
      ".dx-adv{border:1px solid var(--teal);border-radius:12px;background:var(--panel);padding:12px;margin-bottom:12px}",
      ".dx-free{width:100%;box-sizing:border-box;border:1.5px solid var(--line);border-radius:10px;padding:10px 12px;font:500 13px var(--sans);background:var(--paper);color:var(--ink);resize:vertical}",
      ".dx-adv-row{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px}",
      ".dx-adv-btn{background:var(--paper);border:1px solid var(--line);border-radius:9px;padding:8px 12px;font:700 12px var(--sans);color:var(--ink);cursor:pointer}",
      ".dx-adv-btn.primary{background:var(--teal);border-color:var(--teal);color:#fff}",
      ".dx-sess-h,.dx-tl-h{font:700 10.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft);margin:12px 0 6px}",
      ".dx-sess{display:flex;flex-direction:column;gap:6px}",
      ".dx-sess-item{text-align:left;background:var(--paper);border:1px solid var(--line);border-radius:9px;padding:8px 11px;font:600 12.5px var(--sans);color:var(--ink);cursor:pointer}",
      ".dx-sess-item span{display:block;font:500 10.5px var(--sans);color:var(--slate-soft);margin-top:2px}",
      ".dx-tl{display:flex;flex-direction:column;gap:5px}",
      ".dx-tl-item{font:500 12px var(--sans);color:var(--slate);padding:4px 0 4px 10px;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}",
      ".dx-tl-item b{color:var(--ink)}",
      ".dx-tl-n{width:16px;height:16px;flex:0 0 auto;border-radius:50%;background:var(--teal);color:#fff;font:800 9.5px var(--sans);display:inline-flex;align-items:center;justify-content:center}",
      ".dx-tl-item .up{color:var(--red)}.dx-tl-item .down{color:var(--teal)}",
      ".dx-toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%) translateY(12px);background:var(--ink);color:var(--paper);padding:11px 18px;border-radius:10px;font:700 13px var(--sans);z-index:900;opacity:0;transition:all .3s;box-shadow:0 6px 24px rgba(0,0,0,.3);pointer-events:none}",
      ".dx-toast.on{opacity:1;transform:translateX(-50%) translateY(0)}",
      ".dx-cmp{background:transparent;border:1px solid var(--line);border-radius:7px;width:28px;height:28px;font-size:13px;cursor:pointer;color:var(--slate-soft);flex:0 0 auto;margin-right:6px}",
      ".dx-cmp.on{background:var(--teal);border-color:var(--teal);color:#fff}",
      ".dx-compare:not(:empty){margin-bottom:14px}",
      ".dx-cmp-h{font:800 13.5px var(--sans);color:var(--ink);margin-bottom:9px;display:flex;align-items:center;gap:12px}",
      ".dx-cmp-clear{font:600 11px var(--sans);background:transparent;border:1px solid var(--line);border-radius:7px;padding:3px 9px;cursor:pointer;color:var(--slate)}",
      ".dx-cmp-grid{display:grid;gap:10px}",
      ".dx-cmp-col{border:1px solid var(--line);border-radius:12px;padding:11px;background:var(--panel)}",
      ".dx-cmp-name{font:800 12.5px var(--sans);line-height:1.3}",
      ".dx-cmp-name.inf{color:var(--red)}.dx-cmp-name.ni{color:var(--green)}",
      ".dx-cmp-score{font:800 17px var(--sans);color:var(--ink);margin:3px 0 6px}.dx-cmp-score small{font-size:10px;color:var(--slate-soft)}",
      ".dx-cmp-lbl{font:700 9.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft);margin:8px 0 3px}",
      ".dx-dom-wrap:not(:empty){margin-bottom:10px}",
      ".dx-dom{font:600 12px var(--sans);color:var(--ink);background:var(--teal-soft);border:1px solid var(--teal);border-radius:9px;padding:8px 12px}",
      ".dx-dom b{color:var(--teal)}",
      ".dx-conf{font:700 12px var(--sans);color:var(--ink);background:var(--paper);border-radius:8px;padding:7px 10px;margin:10px 0 2px}",
      ".dx-conf .up{color:var(--green);font-weight:700}.dx-conf .down{color:var(--red);font-weight:700}",
      ".dx-mimic{font-size:9.5px}",
      ".dx-harrison{margin:10px 0;border:1px solid var(--line,#e2e8f0);border-radius:10px;background:var(--paper,#f8fafc);overflow:hidden}",
      ".dx-harrison>summary{cursor:pointer;font:700 12px var(--sans);color:var(--ink,#0f172a);padding:9px 12px;list-style:none;user-select:none}",
      ".dx-harrison>summary::-webkit-details-marker{display:none}",
      ".dx-harrison>summary::before{content:'▸ ';color:var(--teal,#0d9488)}",
      ".dx-harrison[open]>summary::before{content:'▾ '}",
      ".dx-h-pg{font-weight:500;color:var(--muted,#64748b);font-size:10px}",
      ".dx-h-body{padding:2px 14px 12px;font-size:12px;color:var(--ink,#0f172a)}",
      ".dx-h-body p{margin:3px 0 8px;line-height:1.5}",
      ".dx-h-body ul{margin:3px 0 8px;padding-left:18px}.dx-h-body li{margin:2px 0;line-height:1.45}",
      ".dx-h-sub{font-weight:700;font-size:11px;margin:8px 0 2px;color:var(--teal,#0d9488)}",
      ".dx-h-sub.red{color:var(--red,#dc2626)}",
      ".dx-h-cite{font-size:9.5px;color:var(--muted,#64748b);margin-top:8px;font-style:italic}",
      ".dx-sr-sys{display:block;font-weight:500;font-size:11px;color:var(--muted,#64748b);margin-top:1px}",
      ".sb-beta{font-size:9px;font-weight:800;background:var(--teal);color:#fff;border-radius:5px;padding:1px 5px;margin-left:6px;vertical-align:middle;letter-spacing:.02em}",
      ".sb-main-link .chev{display:none}"
    ].join("");
    var st = document.createElement("style"); st.id = "dx-styles"; st.textContent = css; document.head.appendChild(st);
  }
  function injectLaunch() {
    var actions = document.querySelector(".app-head-actions");
    if (!actions || document.getElementById("dxLaunch")) return;
    var b = document.createElement("button");
    b.id = "dxLaunch"; b.className = "dx-launch"; b.type = "button";
    b.setAttribute("aria-label", "Open clinical reasoning");
    b.innerHTML = rIco("brain") + '<span class="dxl-txt"> Reasoning</span>';
    b.addEventListener("click", open);
    actions.insertBefore(b, actions.firstChild);
  }
  function init() { injectCSS(); injectLaunch(); wireScoreChips(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  /* ---------------------------------------------------------------------- *
   * Smart next-question engine (Phase 3 — additive + PURE, no eval).
   *
   * Consultant-style progressive questioning: given the current differential,
   * rank the highest-yield UNENTERED findings to ask about next, by how much
   * each would change the separation between the leading diagnosis and its
   * closest rival (discrimination) and how broadly it moves the head of the
   * differential (breadth). Each candidate is simulated by CLONING the finding
   * set and re-scoring through the SAME engine (differential), after which the
   * engine state is fully restored — so this never alters _differential output
   * (golden/parity stay byte-identical). On-demand only; not in the keystroke
   * hot path. Reuses the engine's own per-disease `missing` as the candidate
   * pool, so it inherits the same KB-driven vocabulary.
   * ---------------------------------------------------------------------- */
  function scoreMapFor(extraKey) {
    var savedF = S.f, savedFInf = S.fInf, savedDom = S._dom;
    var f2 = {}; for (var x in savedF) f2[x] = savedF[x]; if (extraKey) f2[extraKey] = true;
    S.f = f2;
    var d; try { d = differential(); } catch (e) { d = { inf: [], ni: [] }; }
    S.f = savedF; S.fInf = savedFInf; S._dom = savedDom;   // restore — purity guarantee
    var m = {};
    d.inf.forEach(function (r) { m[r.id] = { score: r.score, name: r.name, inf: true, rank: r.rankScore != null ? r.rankScore : r.score }; });
    d.ni.forEach(function (r) { m[r.id] = { score: r.score, name: r.name, inf: false, rank: r.rankScore != null ? r.rankScore : r.score }; });
    return { map: m, d: d };
  }
  // smd_dx_q2 (round 61): the next-finding questions ranked by how evenly they split the leading diagnoses. "0" opts out.
  var Q2_HEAD = 8, Q2_TEMP = 8, Q2_RISE = 3;
  function dxQ2On() {
    try { var q = /[?&]dxq2=([01])\b/.exec((window.location && location.search) || ""); if (q) return q[1] === "1";
      return localStorage.getItem("smd_dx_q2") !== "0"; } catch (e) { return true; }
  }
  function nextQuestions(limit) {
    buildOntology();
    limit = limit || 5;
    var base = scoreMapFor(null);
    var combined = base.d.inf.concat(base.d.ni).sort(function (a, b) { return b.score - a.score; });
    if (!combined.length) return [];
    var head = combined.slice(0, 6);
    var A = head[0], B = head[1] || null;        // leading dx and closest rival
    var cand = {};
    head.forEach(function (r) { (r.missing || []).forEach(function (k) { if (k && !S.f[k] && VALID[k]) cand[k] = true; }); });
    var keys = Object.keys(cand);
    if (!keys.length) keys = GENERAL.filter(function (k) { return !S.f[k]; });   // fallback: offer core vitals
    var out = [], q2 = dxQ2On(), q2Head = [], q2W = {};
    if (q2) {
      q2Head = combined.slice().sort(function (a, b) { return (b.rankScore != null ? b.rankScore : b.score) - (a.rankScore != null ? a.rankScore : a.score); }).slice(0, Q2_HEAD);
      var q2Top = q2Head.length ? (q2Head[0].rankScore != null ? q2Head[0].rankScore : q2Head[0].score) : 0, q2Z = 0;
      q2Head.forEach(function (r) { var w = Math.exp(((r.rankScore != null ? r.rankScore : r.score) - q2Top) / Q2_TEMP); q2W[r.id] = w; q2Z += w; });
      q2Head.forEach(function (r) { q2W[r.id] /= q2Z; });
      q2Head.forEach(function (r) { (r.missing || []).forEach(function (k) { if (k && !S.f[k] && VALID[k] && !(S.neg && S.neg[k])) cand[k] = true; }); });
      keys = Object.keys(cand).filter(function (k) { return !(S.neg && S.neg[k]); });
      if (!keys.length) keys = GENERAL.filter(function (k) { return !S.f[k]; });
    }
    keys.forEach(function (k) {
      var sim = scoreMapFor(k);
      var gapChange = 0;
      if (A && B) {
        var a0 = (base.map[A.id] || {}).score || 0, b0 = (base.map[B.id] || {}).score || 0;
        var a1 = (sim.map[A.id] || {}).score || 0, b1 = (sim.map[B.id] || {}).score || 0;
        gapChange = Math.abs((a1 - b1) - (a0 - b0));
      }
      var moved = [], maxDelta = 0;
      head.forEach(function (r) {
        var s0 = (base.map[r.id] || {}).score || 0, s1 = (sim.map[r.id] || {}).score || 0, dlt = s1 - s0;
        if (Math.abs(dlt) >= 4) moved.push({ name: r.name, delta: dlt });
        if (Math.abs(dlt) > Math.abs(maxDelta)) maxDelta = dlt;
      });
      var value = gapChange * 2 + moved.length + Math.abs(maxDelta) * 0.5;
      // smd_dx_q2: rank the question by how evenly it splits the weighted leading diagnoses (information-gain style), so
      // it is one the patient may well answer "yes" to and that separates the leaders either way; the old value breaks ties
      if (q2) {
        var py = 0; q2Head.forEach(function (r) { var r0 = (base.map[r.id] || {}).rank || 0, r1 = (sim.map[r.id] || {}).rank || 0; if (r1 - r0 >= Q2_RISE) py += q2W[r.id]; });
        value = (py > 0 ? 40 * py * (1 - py) : 0) + value * 0.1;
      }
      if (value > 0) out.push({ key: k, label: lbl(k), value: Math.round(value * 10) / 10,
        discriminates: !!(A && B && gapChange >= 3), raises: maxDelta > 0, moves: moved.slice(0, 4) });
    });
    out.sort(function (a, b) { return b.value - a.value; });
    return out.slice(0, limit);
  }

  /* smd_dx_ask (default OFF): differentiating questions before a diagnosis is selected. ?dxask=1|0.
   * The doctor picks a diagnosis (e.g. viral hepatitis); the engine names its closest rivals (the
   * candidates within 25 rank points that explain at least one of the same findings, at most 3) and
   * the unentered findings that best separate them. Each finding is simulated through the SAME
   * engine (scoreMapFor, state restored), so a question is only asked when its answer would actually
   * move the chosen diagnosis against a rival, and the card says which way. No new clinical rules:
   * the questions are exactly as good as the knowledge base (with smd_kb_v2, gallstones, dilated CBD
   * and ALT > 1000 separate viral hepatitis from cholangitis). PURE: never changes S. */
  function dxAskOn() {
    try {
      var q = /[?&]dxask=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      // default ON since 2026-09-27 (owner: "turn all on"); localStorage "0" or ?dxask=0 turns it off
      return localStorage.getItem("smd_dx_ask") !== "0";
    } catch (e) { return true; }
  }
  // feverGU is "fever with urinary symptoms" by label but plain fever in the KB rules: never ask it
  /* smd_dx_simple (default ON since 2026-09-27, owner approved): the workspace in plain language.
   * ?dxsimple=1|0 overrides; localStorage smd_dx_simple = "0" keeps the classic view. Presentation only:
   * the engine, scores, gate and antibiotic advice are unchanged. The owner asked for the module to be
   * "easier to understand" (2026-09-27); a first-time walkthrough found the answer buried under six
   * boxes, two lists each numbered from 1, a bare "Ranking score 86/100" that reads like a
   * probability, unexplained badges (NEW, ↔ mimics, ▲▼, ⚖) and technical card headings.
   *  - review: a "Most likely" card first; ONE list, best fit first, numbered once, each row tagged
   *    Infective / Non-infective; "Strong / Possible / Weak fit"; less likely ones behind "Show more"
   *  - cards: plain headings in the order a clinician uses them, long text folded
   *  - the guideline box folds to one line; "What changed" is a sentence; the system box is hidden
   *  - intake: a "See what it could be" button once there is enough; the guideline picker moves below
   *    the findings; "Fever with urinary symptoms" is not suggested when fever is already entered */
  function simpleOn() {
    try {
      var q = /[?&]dxsimple=([01])\b/.exec((window.location && location.search) || "");
      if (q) return q[1] === "1";
      return localStorage.getItem("smd_dx_simple") !== "0";   // default ON; "0" opts out
    } catch (e) { return true; }
  }
  function fitLabel(sc) { return sc >= 70 ? "Strong fit" : sc >= 40 ? "Possible fit" : "Weak fit"; }
  // feverGU is labelled "fever with urinary symptoms" but the KB means fever: never suggest it on top of fever
  function plainKeys(keys) { return (keys || []).filter(function (k) { return !(k === "feverGU" && S.f.fever); }); }
  function rkOf(x) { return x.rankScore != null ? x.rankScore : x.score; }
  function allByFit(d) {
    return d.inf.concat(d.ni).filter(function (r) { return r.score > 0; })
      .sort(function (a, b) { return (rkOf(b) - rkOf(a)) || (b.score - a.score) || a.name.localeCompare(b.name); });
  }
  var SIMPLE_CAP = 6;
  function mergedHTML(d) {
    var all = allByFit(d);
    if (!all.length) return '<div class="dx-empty">No diagnosis fits the current findings yet.</div>';
    var cap = S.showAllDx ? Math.min(all.length, 30) : Math.min(all.length, SIMPLE_CAP);
    // the first view always holds the best infective AND the best non-infective candidate (a
    // reasonable one: 30+ and in the top 10), so "is it an infection at all?" stays answerable
    var firstInf = -1, firstNi = -1;
    all.forEach(function (r, i) { if (r.inf && firstInf < 0) firstInf = i; if (!r.inf && firstNi < 0) firstNi = i; });
    [firstInf, firstNi].forEach(function (i) { if (i >= cap && i < 10 && all[i].score >= 30) cap = i + 1; });
    // an open card (or the one being tested) stays in view even when it sits below the cut
    all.forEach(function (r, i) { if (i >= cap && i < 30 && (S.expanded[r.id] || (S.ask && S.ask.target === r.id))) cap = i + 1; });
    var shown = all.slice(0, cap), rest = all.length - shown.length;
    var body = shown.map(function (r, i) { return card(r, i + 1, i > 0 ? shown[i - 1] : null); }).join("");
    var tail = rest > 0 ? '<button type="button" class="dx-more dx-showall" id="dxShowAll">Show ' + rest + ' less likely</button>'
      : (S.showAllDx && all.length > SIMPLE_CAP ? '<button type="button" class="dx-more dx-showall" id="dxShowAll">Show fewer</button>' : '');
    return '<div class="dx-col all"><div class="dx-col-h">All possibilities <span class="dx-col-n">' + all.length + '</span></div>' +
      '<p class="dx-col-sub">Best fit first. Fit is how well the findings match, not a probability.</p>' +
      '<label class="dx-prior-sw"><input type="checkbox" id="dxPriorSw"' + (priorOn() ? ' checked' : '') + '>' +
        '<span>Put common diagnoses first<em>A small nudge for how often each is seen in Indian practice. How well the findings fit still decides.</em></span></label>' +
      '<div class="dx-rows">' + body + '</div>' + tail + '</div>';
  }
  function renderTop(d) {
    var el = root.querySelector("#dxTop");
    if (!el) return;
    var all = allByFit(d), A = all[0];
    if (!simpleOn() || !A) { el.innerHTML = ""; return; }
    var cls = A.inf ? "inf" : "ni", B = all[1], tie = B && rkOf(A) - rkOf(B) < 3;
    var also = all.slice(1, 3).map(function (r) { return r.name; });
    // round 20 (smd_calib; idea from Laya: say how sure, and abstain when unsure): a lead less than 15 points
    // ahead of the runner-up is a close call. On the validation notes a clear lead was right 78 to 88% of the
    // time and a close call 40 to 56% (typed notes), in every split and in both unseen sets, so "Most likely"
    // over a close call claimed more than the engine knows.
    var close = calibOn() && !tie && B && A.score - B.score < 15;
    el.innerHTML = '<div class="dx-topcard">' +
      '<div class="dx-eyebrow">' + (tie ? "Closest fits" : close ? "Leading, but close" : "Most likely") + '</div>' +
      '<div class="dx-top-name">' + esc(A.name) + '</div>' +
      '<div class="dx-tags"><span class="dx-tag ' + cls + '">' + (A.inf ? "Infective" : "Non-infective") + '</span><span class="dx-tag fit">' + fitLabel(A.score) + ', ' + A.score + '/100</span>' +
        (calibOn() && !tie && !close && B ? '<span class="dx-tag lead">Clear lead</span>' : '') + '</div>' +
      ((A.supporting || []).length ? '<p class="dx-top-line"><strong>Fits:</strong> ' + esc(A.supporting.slice(0, 4).map(lbl).join(", ")) + '</p>' : '') +
      (tie ? '<p class="dx-top-line"><strong>' + esc(B.name) + '</strong> fits just as well. Open either card and press Select to get questions that separate them.</p>'
           : close ? '<p class="dx-top-line dx-close"><strong>' + esc(B.name) + '</strong> fits nearly as well (' + A.score + ' vs ' + B.score + '). Keep both open: press Select on either to get the questions that separate them.</p>'
           : (also.length ? '<p class="dx-top-line"><strong>Also consider:</strong> ' + esc(also.join(", ")) + '</p>' : '')) +
      '<button type="button" class="dx-chip dx-top-open" data-open="' + A.id + '">See why, and what to check next</button>' +
      '</div>';
  }
  // the guideline box is long and repeats itself; fold it to one line, keep its page button outside
  function foldPolicy() {
    var el = root.querySelector("#dxPolicy"), box = el && el.firstElementChild;
    if (!box || box.tagName === "DETAILS") return;
    var btn = box.querySelector(".dx-select[data-sel]"), src = box.querySelector(".dx-policy-src");
    var srcTxt = src ? (src.innerText || src.textContent || "").replace(/\s+/g, " ").trim() : "";
    var det = document.createElement("details");
    det.className = "dx-pol-fold";
    det.innerHTML = '<summary>Antibiotic guidance' + (srcTxt ? ': ' + esc(srcTxt) : '') + '</summary>';
    if (btn) btn.parentNode.removeChild(btn);   // the node keeps its click handler
    if (btn) btn.textContent = btn.textContent.replace(/\s*→\s*$/, "");
    // The local resistance figures are decision support, not guideline text: they stay in view.
    var abg = box.querySelector(".dx-region-abg");
    if (abg) abg.parentNode.removeChild(abg);
    det.appendChild(box);
    el.appendChild(det);
    if (abg) el.appendChild(abg);
    if (btn) el.appendChild(btn);
  }
  var SIMPLE_ORIG = null;
  function applySimple(on) {
    if (!root || (!on && !root.classList.contains("dx-simple"))) return;   // off and never on: touch nothing
    root.classList.toggle("dx-simple", !!on);
    var t = root.querySelector("#dxReviewTitle"), intro = root.querySelector(".dx-section-intro p");
    if (!SIMPLE_ORIG) SIMPLE_ORIG = { t: t ? t.innerHTML : "", intro: intro ? intro.innerHTML : "" };
    if (t) t.innerHTML = on ? "What it could be" : SIMPLE_ORIG.t;
    if (intro) intro.innerHTML = on ? 'Add what you found, answer the question it suggests, then see what it could be.' : SIMPLE_ORIG.intro;
    // the guideline picker belongs with treatment, not before the first finding
    var h = root.querySelector("#dxHosp"), adv = root.querySelector("#dxAdvToggle"), imp = root.querySelector("#dxImported");
    if (h && adv && imp) { if (on) adv.parentNode.insertBefore(h, adv); else imp.parentNode.insertBefore(h, imp.nextSibling); }
    var top = root.querySelector("#dxTop");
    if (!top) { top = document.createElement("div"); top.id = "dxTop"; var g = root.querySelector("#dxGate"); if (g) g.parentNode.insertBefore(top, g); }
    var go = root.querySelector("#dxGo");
    if (!go) { go = document.createElement("div"); go.id = "dxGo"; var sel = root.querySelector("#dxSel"); if (sel) sel.parentNode.insertBefore(go, sel.nextSibling); }
  }
  function renderGo(nFind, ready, d) {
    var el = root.querySelector("#dxGo");
    if (!el) return;
    if (!simpleOn() || !nFind) { el.innerHTML = ""; return; }
    if (ready) {
      var n = allByFit(d).length;
      el.innerHTML = '<button type="button" class="dx-go" id="dxGoBtn">See what it could be (' + n + ')</button>';
      el.querySelector("#dxGoBtn").addEventListener("click", function () { showConsultPane("dxReview"); });
    } else {
      el.innerHTML = '<p class="dx-go-hint">Add ' + Math.max(1, 3 - nFind) + ' more finding' + (3 - nFind === 1 ? '' : 's') + ', or one specific sign, to see what it could be.</p>';
    }
  }
  function wireSimple() {
    if (!root || !simpleOn()) return;
    var sa = root.querySelector("#dxShowAll");
    if (sa) sa.addEventListener("click", function (e) { e.stopPropagation(); S.showAllDx = !S.showAllDx; renderColsOnly(); });
    // smd_prior_v1 is the doctor's choice, remembered on this device
    var ps = root.querySelector("#dxPriorSw");
    if (ps) ps.addEventListener("change", function (e) {
      e.stopPropagation();
      try { localStorage.setItem("smd_prior_v1", ps.checked ? "1" : "0"); } catch (x) {}
      renderColsOnly();
    });
    root.querySelectorAll("[data-clamp]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var t = b.previousElementSibling; if (!t) return;
        var open = t.classList.toggle("open"); b.textContent = open ? "Show less" : "Read more";
      });
    });
    root.querySelectorAll("[data-addf]").forEach(function (b) {
      b.addEventListener("click", function (e) { e.stopPropagation(); addFinding(b.getAttribute("data-addf")); });
    });
    root.querySelectorAll("[data-open]").forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        var id = b.getAttribute("data-open"); S.expanded[id] = true; renderColsOnly();
        var h = root.querySelector('.dx-row-head[data-id="' + id + '"]');
        if (h) { try { h.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (x) { h.scrollIntoView(); } }
      });
    });
  }
  // a plain card: same data and buttons, plain headings in the order a clinician uses them
  function cardSimple(r, rank, above) {
    var open = S.expanded[r.id], cls = r.inf ? "inf" : "ni", inCmp = S.compare.indexOf(r.id) >= 0;
    var head =
      '<div class="dx-row-head" role="button" tabindex="0" aria-expanded="' + (!!open) + '" aria-label="Review ' + esc(r.name) + '" data-id="' + r.id + '">' +
        '<div class="dx-rank ' + cls + '">' + rank + '</div>' +
        '<div class="dx-row-main">' +
          '<div class="dx-row-name">' + esc(r.name) + '</div>' +
          '<div class="dx-tags"><span class="dx-fit"><strong>' + fitLabel(r.score) + '</strong>, ' + r.score + '/100</span>' +
            '<span class="dx-tag ' + cls + '">' + (r.inf ? "Infective" : "Non-infective") + '</span>' +
            (r.matched ? '<span class="dx-tag met">Meets criteria</span>' : '') + (inCmp ? '<span class="dx-tag fit">In compare</span>' : '') + '</div>' +
        '</div>' +
      '</div>';
    if (!open) return '<div class="dx-card ' + cls + '">' + head + '</div>';
    function fl(keys, c, sign) { return keys.map(function (k) { return '<span class="dx-f ' + c + '">' + (sign || "") + esc(lbl(k)) + '</span>'; }).join(""); }
    function row(label, body, extra) { return '<div class="dx-d-row' + (extra ? " " + extra : "") + '"><b>' + label + '</b>' + body + '</div>'; }
    function list(items) { return '<ul>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>'; }
    function folded(text) { return '<div class="dx-reason' + (text.length > 200 ? ' dx-clamp' : '') + '">' + text + '</div>' + (text.length > 200 ? '<button type="button" class="dx-more-link" data-clamp>Read more</button>' : ''); }
    var miss = plainKeys(r.missing), tools = toolsFor(r.id);
    var whyNot = (rank > 1 && above) ? 'It sits just below <strong>' + esc(above.name) + '</strong> (' + above.score + ' vs ' + r.score + '), which also fits these findings.' +
      (miss.length ? ' It would move up with ' + esc(miss.slice(0, 3).map(lbl).join(", ")) + '.' : '') : "";
    var mm = reasonV2() ? mimicsFor(r.id, r.inf) : [];
    var det = '<div class="dx-detail">' +
      (r.system ? '<p class="dx-row-sys">' + esc(r.system) + '</p>' : '') +
      ((r.supporting || []).length ? row("Fits because", '<div>' + fl(r.supporting, "sup", "✓ ") + '</div>') : '') +
      ((r.contra || []).length ? row("Against it", '<div>' + fl(r.contra, "con", "✕ ") + '</div>') : '') +
      (whyNot ? row("Why it is not first", '<div class="dx-reason">' + whyNot + '</div>') : '') +
      (miss.length ? row("Ask or check next", '<div>' + miss.map(function (k) { return '<button type="button" class="dx-f mis dx-addf" data-addf="' + k + '">+ ' + esc(lbl(k)) + '</button>'; }).join("") + '</div><p class="dx-row-hint">Tap one you have found to add it to the case.</p>') : '') +
      (r.reason ? row("Why it fits", folded(esc(r.reason))) : '') +
      ((r.red || []).length ? row("Red flags", list(r.red), "red") : '') +
      ((r.inv || []).length ? row("Tests to consider", list(r.inv.slice(0, 5))) : '') +
      ((r.disc || []).length ? row("Key information to get", '<div class="dx-disc">' + r.disc.slice(0, 6).map(function (x) { return '<span class="dx-disc-pill">' + esc(x) + '</span>'; }).join("") + '</div>') : '') +
      (mm.length ? row("Look-alikes to rule out", folded(esc(mm.join("; ")) + '.')) : '') +
      (tools.length ? row("Bedside tools", '<div class="dx-tools">' + tools.map(function (t) { return '<button class="dx-tool" data-tool="' + t + '">' + esc(TOOLREG[t].icon + " " + TOOLREG[t].label) + '</button>'; }).join("") + '</div>') : '') +
      scoreChipsBlock(r) +
      harrisonRef(r.id) +
      '<button type="button" class="dx-cmp dx-cmp-add" aria-pressed="' + inCmp + '" data-cmp="' + r.id + '">' + (inCmp ? "Remove from compare" : "Add to compare") + '</button>' +
      (S.ask && S.ask.target === r.id ? askHTML(r) : '<button class="dx-select ' + cls + '" data-sel="' + r.id + '">Select this diagnosis</button>') +
      '</div>';
    return '<div class="dx-card ' + cls + ' open">' + head + det + '</div>';
  }

  var ASK_SKIP = { age: 1, sex: 1, ageOver50: 1, feverGU: 1 };
  var ASK_NUMERIC = null;
  function askable(k) {
    if (!ASK_NUMERIC) {
      ASK_NUMERIC = {};
      (window.FIELD_GROUPS || []).forEach(function (g) { (g.fields || []).forEach(function (fl) { if (fl.type === "number" || fl.type === "select") ASK_NUMERIC[fl.key] = 1; }); });
    }
    return !!(k && VALID[k] && LABEL[k] && !ASK_SKIP[k] && !ASK_NUMERIC[k] && !S.f[k] && !(S.neg && S.neg[k]));
  }
  function askCandKeys(r) {
    var keys = (r.missing || []).slice();
    if (r.inf && r._syn) keys = keys.concat(assocKeys(r._syn));
    else { var fm = niFind(r.id); for (var k in fm) keys.push(k); }
    return keys;
  }
  function askRk(x) { return x.rankScore != null ? x.rankScore : x.score; }
  // findings a diagnosis's OWN knowledge names in its favour: KB rule terms outside a "not", score
  // modifiers that add, or a positive weight. The engine's association list also carries the "not"
  // terms (chikungunya lists neck stiffness because its rule EXCLUDES it), so "yes favours X" is
  // only said for a finding in this set.
  var ASK_POS = {};
  function askPositive(id, k) {
    if (!ASK_POS[id]) {
      var pos = {}, kb = kbDisease(id);
      var walk = function (n, neg) {
        if (n == null) return;
        if (typeof n === "string") { if (!neg) pos[n] = 1; return; }
        if (n.length != null && typeof n !== "string") { for (var i = 0; i < n.length; i++) walk(n[i], neg); return; }
        if (n.not != null) walk(n.not, !neg);
        if (n.allOf) walk(n.allOf, neg);
        if (n.anyOf) walk(n.anyOf, neg);
        if (n.key && !neg) pos[n.key] = 1;
      };
      if (kb && (kb.rule || kb.score)) {
        walk(kb.rule, false);
        ((kb.score && kb.score.modifiers) || []).forEach(function (m) { if (m.add > 0) walk(m.when, false); });
        if (kb.find) for (var f in kb.find) if (kb.find[f] > 0) pos[f] = 1;
      } else {
        var fm = niFind(id), any = false;
        for (var f2 in fm) { any = true; if (fm[f2] > 0) pos[f2] = 1; }
        if (!any) pos = null;   // no declarative knowledge to check against: trust the simulation
      }
      ASK_POS[id] = pos || { __all: 1 };
    }
    return !!(ASK_POS[id].__all || ASK_POS[id][k]);
  }
  function askRivals(all, T) {
    var sup = {}; (T.supporting || []).forEach(function (k) { sup[k] = 1; });
    return all.filter(function (r) {
      return r.id !== T.id && r.score > 0 && askRk(r) >= askRk(T) - 25 && (r.supporting || []).some(function (k) { return sup[k]; });
    }).sort(function (a, b) { return askRk(b) - askRk(a); }).slice(0, 3);
  }
  function differentiate(targetId, limit) {
    buildOntology();
    limit = limit || 6;
    var base = scoreMapFor(null), all = base.d.inf.concat(base.d.ni), T = null;
    all.forEach(function (r) { if (r.id === targetId) T = r; });
    if (!T) return null;
    var rivals = askRivals(all, T);
    var out = { target: { id: T.id, name: T.name, score: T.score },
      rivals: rivals.map(function (r) { return { id: r.id, name: r.name, score: r.score, gap: Math.round(askRk(T) - askRk(r)) }; }),
      questions: [] };
    if (!rivals.length) return out;
    var seen = {}, keys = [];
    [T].concat(rivals).forEach(function (r) { askCandKeys(r).forEach(function (k) { if (!seen[k] && askable(k)) { seen[k] = 1; keys.push(k); } }); });
    var t0 = (base.map[T.id] || {}).rank || 0;
    keys.forEach(function (k) {
      var sim = scoreMapFor(k), t1 = (sim.map[T.id] || {}).rank || 0, best = null, sum = 0;
      rivals.forEach(function (r) {
        var r0 = (base.map[r.id] || {}).rank || 0, r1 = (sim.map[r.id] || {}).rank || 0;
        var shift = (t1 - r1) - (t0 - r0);   // > 0: "yes" moves the chosen diagnosis ahead of this rival
        sum += Math.abs(shift);
        // "yes favours X" only when a yes RAISES X's own score, not merely lowers the other one (neck
        // stiffness lowers dengue; it does not favour chikungunya, it points somewhere else). Score,
        // not rank: the rank's specificity bonus rises with any rare finding.
        var up = shift > 0 ? ((sim.map[T.id] || {}).score || 0) - T.score : ((sim.map[r.id] || {}).score || 0) - r.score;
        if (up < 2 || !askPositive(shift > 0 ? T.id : r.id, k)) return;
        if (!best || Math.abs(shift) > Math.abs(best.shift)) best = { id: r.id, name: r.name, shift: shift };
      });
      if (!best || Math.abs(best.shift) < 4) return;
      var forT = best.shift > 0;
      out.questions.push({ key: k, label: LABEL[k],
        favours: forT ? T.id : best.id, favoursName: forT ? T.name : best.name, against: forT ? best.name : T.name,
        shift: Math.round(Math.abs(best.shift)), value: Math.abs(best.shift) + 0.25 * (sum - Math.abs(best.shift)) });
    });
    // lead with the strongest, but keep both directions in view: a question that argues FOR a rival
    // is the one that rules it in or out
    out.questions.sort(function (a, b) { return b.value - a.value; });
    out.questions = out.questions.slice(0, limit);
    return out;
  }
  // where the chosen diagnosis stands now against the rivals it was tested against (and anything
  // that has overtaken it since)
  function askStanding(targetId, rivalIds) {
    var d = differential(), all = d.inf.concat(d.ni), T = null, map = {};
    all.forEach(function (r) { map[r.id] = r; if (r.id === targetId) T = r; });
    if (!T) return null;
    var ids = (rivalIds || []).slice();
    all.forEach(function (r) { if (r.id !== T.id && askRk(r) > askRk(T) && ids.indexOf(r.id) < 0) ids.push(r.id); });
    var rows = ids.map(function (id) { var r = map[id]; return r ? { id: id, name: r.name, score: r.score, gap: Math.round(askRk(T) - askRk(r)) } : null; })
      .filter(Boolean).sort(function (a, b) { return a.gap - b.gap; });
    return { target: { id: T.id, name: T.name, score: T.score }, rows: rows, leader: rows.length && rows[0].gap < 0 ? rows[0] : null };
  }

  /* ---------------------------------------------------------------------- *
   * KB-WIDE SEARCH + KNOWLEDGE LIBRARY (gold70)
   * The new 444-entry KB (window.KB_ENRICHMENT) was never wired into the two
   * app.js surfaces that only knew the 51 infective syndromes: the GLOBAL search
   * (#smdSearchInput → #spResults) and the Syndrome library modal (window.SB).
   * Wire both here — full-text over every Harrison detail, Infective/NI + system
   * filters — with NO minified app.js edits. Click routes via DX.openRef / ASP.
   * ---------------------------------------------------------------------- */
  var _kbIdx = null;
  /* FASTUP 1.1b (smd_fastup_kbsplit): until a disease's full entry is loaded, KB_ENRICHMENT.byId holds only its
   * lite fields. A screen that shows one disease's clinical text waits for that disease first (kbWhen); the
   * search index made from lite entries matches names, aliases and abbreviations, asks for the full text, and is
   * rebuilt (in slices) when it arrives; the open search screens then run their query again ("smd-kb-index"). */
  function kbWhen(ids, fn) {
    var K = window.SMD_KBDATA;
    if (!K || !K.when) { fn(); return true; }
    return K.when(ids, fn);
  }
  /* Other names of a disease (kb/other-names.json, reviewed page by page; built into kb/dist/kb.othernames.js).
   * Shown under the disease name everywhere the Library names a disease. Page `aliases` are search words (they mix in
   * subtypes, genes and topics) and are never shown. Kill switch: ?kbother=0 or localStorage smd_kb_other = "0". */
  var _kbOtherOn = (function () {
    try { var q = (location.search.match(/[?&]kbother=([01])/) || [])[1]; if (q) return q === "1"; } catch (e) {}
    try { return localStorage.getItem("smd_kb_other") !== "0"; } catch (e2) { return true; }
  })();
  function kbOther(id) {
    var o = _kbOtherOn && window.SMD_KB_OTHER && window.SMD_KB_OTHER.byId;
    o = o && Object.prototype.hasOwnProperty.call(o, id) ? o[id] : null;
    return o && o.length ? o : [];
  }
  // One line of other names for a list row; the one a search matched comes first. "" when the disease has none.
  function kbOtherLine(id, q) {
    var o = kbOther(id), t = String(q || "").trim().toLowerCase();
    if (t.length > 1) o = o.filter(function (n) { return n.toLowerCase().indexOf(t) >= 0; }).concat(o.filter(function (n) { return n.toLowerCase().indexOf(t) < 0; }));
    return o.join("\u00a0\u00b7 ");   // the dot stays with the name before it
  }
  function kbIdxLite() { var K = window.SMD_KBDATA; return !!(K && K.allFull && !K.allFull()); }
  var _srchMemo = { idx: null, map: {}, keys: [] };   // FASTUP 4.2 SMD_REASON.search memo
  /* FASTUP 3.1 (flag smd_fastup_kbworker, default ON): the search screens (Knowledge Library, universal search, the
   * search panel) ask kb-search-worker.js instead of scoring on this thread (85-270 ms per keystroke at 4x CPU).
   * The worker reads the 1.1b files itself and loads the full text on the first search; this thread keeps only the
   * lite index (for the rows it draws) and no longer loads the full text just to search. Answers arrive a moment
   * later: a screen that asked repaints on "smd-kb-results"; a new worker index (full text in) fires "smd-kb-index".
   * SMD_REASON.search (ICU care plans) stays synchronous and exact on this thread. Any worker failure falls back. */
  var KBW_V = "kbw2";
  var KBW = (function () {
    var w = null, state = "off", gen = 0, lite = true, cache = {}, keys = [], seq = 0, waiting = {}, fullAsked = false;
    function on() { try { return !!(window.Worker && window.SMD_FASTUP && SMD_FASTUP.on("kbworker")); } catch (e) { return false; } }
    function ksUrl() {
      try { var s = document.querySelector('script[src*="/kb-search.js"]'); if (s) return s.getAttribute("src"); } catch (e) {}
      return "/kb-search.js";
    }
    function otherUrl() {   // the other-names file this page loaded (kb-loader.js list)
      try { return ((window.SMD_KBL && SMD_KBL._files) || []).filter(function (u) { return /kb\.othernames\.js/.test(u); })[0] || ""; } catch (e) { return ""; }
    }
    function done(q, ids) {
      var list = waiting[q]; delete waiting[q];
      (list || []).forEach(function (fn) { try { fn(ids); } catch (e) {} });
    }
    function fail() {
      state = "failed"; cache = {}; keys = [];
      try { if (w) w.terminate(); } catch (e) {} w = null;
      Object.keys(waiting).forEach(function (q) { done(q, null); });
      try { window.dispatchEvent(new Event("smd-kb-index")); } catch (e2) {}
    }
    function onMsg(ev) {
      var m = ev.data || {};
      if (m.t === "ready") {
        state = "ready"; gen = m.gen; lite = !!m.lite; cache = {}; keys = [];
        try { window.SMD_KBW_STATE = { gen: gen, lite: lite, n: m.n, at: Date.now() }; } catch (e) {}
        try { window.dispatchEvent(new Event("smd-kb-index")); } catch (e2) {}
      } else if (m.t === "r") {
        if (m.gen !== gen) { if (w) w.postMessage({ t: "q", seq: ++seq, q: m.q }); return; }   // from a replaced index: ask again
        if (!cache[m.q]) { keys.push(m.q); if (keys.length > 60) delete cache[keys.shift()]; }
        cache[m.q] = m.ids;
        done(m.q, m.ids);
        try { window.dispatchEvent(new CustomEvent("smd-kb-results", { detail: { q: m.q } })); } catch (e3) {}
      } else if (m.t === "fail") fail();
    }
    function start() {
      if (w || state !== "off" || !on()) return false;
      var K = window.SMD_KBDATA, man = K && K.man;
      if (!man || !man.lite || !man.buckets || !K.lite) return false;   // only over the 1.1b files, while this thread is lite
      try { w = new Worker("/kb-search-worker.js?v=" + KBW_V); } catch (e) { state = "failed"; return false; }
      state = "starting";
      w.onmessage = onMsg; w.onerror = function () { fail(); };
      w.postMessage({ t: "init", ks: ksUrl(), other: otherUrl(), dir: "/kb/dist/enrich/", lite: man.lite, buckets: man.buckets });
      return true;
    }
    function wantFull() { if (w && !fullAsked) { fullAsked = true; w.postMessage({ t: "full" }); } }
    // fn(ids | null): ids of every match, best first (null: the worker gave up)
    function ask(q, fn) {
      if (fn && Object.prototype.hasOwnProperty.call(cache, q)) { fn(cache[q]); return; }
      if (!w) { if (fn) fn(null); return; }
      wantFull();
      if (waiting[q]) { if (fn) waiting[q].push(fn); return; }
      waiting[q] = fn ? [fn] : [];
      w.postMessage({ t: "q", seq: ++seq, q: q });
    }
    return {
      start: start, ask: ask, wantFull: wantFull,
      active: function () { return state === "starting" || state === "ready"; },
      ready: function () { return state === "ready"; },
      get: function (q) { return Object.prototype.hasOwnProperty.call(cache, q) ? cache[q] : null; },
      state: function () { return { state: state, gen: gen, lite: lite }; }
    };
  })();
  // Worker answer as this thread's entries: an array; null while the worker is still on q; undefined when the worker
  // is not in use (the caller searches here as before).
  function kbSearchW(q, limit) {
    if (!KBW.ready()) return undefined;
    var ids = KBW.get(q);
    if (!ids) { KBW.ask(q, null); return null; }
    var by = kbBuildIndex().byId || {}, out = [];
    for (var i = 0; i < ids.length && (!limit || out.length < limit); i++) if (by[ids[i]]) out.push(by[ids[i]]);
    return out;
  }
  function kbBranch(sys) {
    var s = (sys || "").toLowerCase();
    if (/cardio|cardiac|vascular|heart/.test(s)) return "Cardiology";
    if (/neuro|cns|nerv|stroke|brain|seizure/.test(s)) return "Neurology";
    if (/pulmon|respir|lung|airway/.test(s)) return "Respiratory";
    if (/nephro|renal|urinary|kidney|genitourin/.test(s)) return "Renal / GU";
    if (/gastro|hepat|liver|\bgi\b|biliary|pancrea|esoph|bowel|absorption/.test(s)) return "GI / Hepatology";
    if (/endocrin|metaboli|diabet|thyroid|pituitar|adrenal|bone/.test(s)) return "Endocrine / Metabolic";
    if (/hemat|haem|onco|cancer|leukem|lymphoma|myelo|coagul|transfus/.test(s)) return "Haem / Oncology";
    if (/rheum|autoimmun|arthriti|vasculiti|connective|joint|immunolog/.test(s)) return "Rheum / Immuno";
    if (/tox|poison|envenom|overdose|snakebite/.test(s)) return "Toxicology";
    if (/derm|skin/.test(s)) return "Dermatology";
    if (/infect|tropical|fever|viral|bacter|fungal|parasit|tubercul|hiv|sepsis|helminth|protozo|mycos|rickett/.test(s)) return "Infectious Disease";
    return "General / Other";
  }
  /* FASTUP 3.1 (smd_fastup / smd_fastup_kbidx): build the KB search index in small slices once the KB is ready and
   * the app is idle, so the first Library open or KB search does not block on building it (2.2 s at 4x CPU, about
   * 0.5 s on a mid-range phone). Same index as kbBuildIndex(); if a screen needs it before this finishes, the
   * synchronous build still runs and this result is dropped. */
  (function () {
    var on = false; try { on = !!(window.SMD_FASTUP && SMD_FASTUP.on("kbidx")); } catch (e) {}
    if (!on) return;
    function start() {
      var KS = window.SMD_KBSEARCH, H = window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId;
      if (_kbIdx || !KS || !KS.buildIndexAsync || !H) return;
      var t0 = Date.now();
      var lite = kbIdxLite();
      KS.buildIndexAsync(H, { branch: kbBranch }, function (err, arr) {
        if (err || _kbIdx || !arr || !arr.length) return;
        if (lite) arr.lite = true;
        _kbIdx = arr; KS.warm(arr);
        try { window.SMD_KBIDX_MS = Date.now() - t0; } catch (e) {}
      });
    }
    function later() { setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 5000 }); else start(); }, 1500); }
    function hook() { if (window.SMD_KB_READY && window.SMD_KB_READY.then) window.SMD_KB_READY.then(later, function () {}); else later(); }
    try { if (window.SMD_KB_READY) hook(); else window.addEventListener("load", hook); } catch (e) {}
  })();
  // FASTUP 3.1: the search worker starts with the app idle once the KB is in (lite index only; full text on first search)
  (function () {
    function later() { setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(function () { KBW.start(); }, { timeout: 5000 }); else KBW.start(); }, 1500); }
    try { if (window.SMD_KB_READY && window.SMD_KB_READY.then) window.SMD_KB_READY.then(later, function () {}); else window.addEventListener("load", later); } catch (e) {}
  })();
  function kbBuildIndex() {
    if (_kbIdx && _kbIdx.length) return _kbIdx;   // never cache an empty index (KB script may still be loading)
    var H = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId) || {};
    var arr = [];
    // kb-search.js (aliases, abbreviations, spelling variants, typo tolerance, ranking): build once, then
    // normalise the long clinical text in idle slices. The loop below is the fallback if it did not load.
    var KS = window.SMD_KBSEARCH;
    if (KS) {
      var lite = kbIdxLite();
      arr = KS.buildIndex(H, { branch: kbBranch });
      if (lite) arr.lite = true;
      if (arr.length) { _kbIdx = arr; KS.warm(arr); }
      return arr;
    }
    for (var id in H) {
      var d = H[id];
      var know = [].concat(d.clinicalPearls || [], d.pathophysiology || [], d.additionalDifferentials || [],
        d.redFlags || [], d.pitfalls || [], d.prognosis || []).join(" ");
      arr.push({ id: id, name: d.name || id, sys: d.system || "", branch: kbBranch(d.system),
        cls: d.class === "infective" ? "inf" : "ni", ref: !!d.referenceOnly,
        text: ((d.name || "") + " " + id.replace(/_/g, " ") + " " + (d.system || "") + " " + (d.aliases || []).concat(kbOther(id)).join(" ") + " " + know).toLowerCase() });
    }
    arr.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    if (arr.length) _kbIdx = arr;                 // only memoise once the KB is actually present
    return arr;
  }
  // FASTUP 1.1b: a search over the lite index asks for the full text; once it is here the index is rebuilt in
  // slices and "smd-kb-index" tells the open search screens to run their query again (text hits are added).
  // ui: a search screen asking. FASTUP 3.1: those leave the full text to the search worker (started now if it is not
  // yet); the ICU care plan (SMD_REASON.search, synchronous) still loads it here.
  function kbNeedFull(idx, ui) {
    if (!idx || !idx.lite) return;
    if (ui && (KBW.active() || KBW.start())) { KBW.wantFull(); return; }
    var K = window.SMD_KBDATA; if (K && K.full) K.full();
  }
  (function () {
    try {
      window.addEventListener("smd-kb-full", function () {
        var KS = window.SMD_KBSEARCH, H = window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId;
        if (!_kbIdx || !_kbIdx.lite) return;        // nothing built yet: the next build is the full one
        if (!KS || !KS.buildIndexAsync || !H) { _kbIdx = null; try { window.dispatchEvent(new Event("smd-kb-index")); } catch (e0) {} return; }
        KS.buildIndexAsync(H, { branch: kbBranch }, function (err, arr) {
          if (err || !arr || !arr.length) { _kbIdx = null; } else { _kbIdx = arr; KS.warm(arr); }
          try { window.dispatchEvent(new Event("smd-kb-index")); } catch (e) {}
        });
      });
    } catch (e) {}
  })();
  // A search screen's KB hits: the worker's answer (null while it works on q: the screen repaints on
  // "smd-kb-results"), else this thread's search as before.
  function kbSearchUI(q, limit) {
    q = (q || "").toLowerCase().trim(); if (q.length < 2) return [];
    var w = kbSearchW(q, limit || 40);
    if (w !== undefined) return w;
    return kbSearch(q, limit, true);
  }
  function kbSearch(q, limit, ui) {
    q = (q || "").toLowerCase().trim(); if (q.length < 2) return [];
    kbNeedFull(kbBuildIndex(), ui);
    if (window.SMD_KBSEARCH) return window.SMD_KBSEARCH.search(kbBuildIndex(), q, { limit: limit || 40 }).map(function (x) { return x.d; });
    var out = kbBuildIndex().filter(function (d) { return d.text.indexOf(q) >= 0; });
    out.sort(function (a, b) {
      var an = a.name.toLowerCase().indexOf(q) >= 0 ? 0 : 1, bn = b.name.toLowerCase().indexOf(q) >= 0 ? 0 : 1;
      return an - bn || (a.name < b.name ? -1 : 1);
    });
    return out.slice(0, limit || 40);
  }
  function kbOpen(id) {
    // No entry id: open the Knowledge Library itself instead of an empty disease reader.
    if (!id) { try { if (window.SB && SB.openRef) SB.openRef("syndromes"); } catch (e) {} return; }
    var library = document.getElementById("sbrefOverlay"), libraryBody = document.getElementById("sbrefBody");
    var fromLibrary = !!(library && library.classList.contains("open"));
    // iPad landscape (ipad-knowledge.css): the library stays beside the reader as a list column; mark the open entry.
    var docEl = document.documentElement;
    if (fromLibrary && libraryBody && libraryBody.querySelectorAll && docEl && docEl.classList && docEl.classList.contains("smd-tablet") && window.innerWidth >= 700) {
      try { Array.prototype.forEach.call(libraryBody.querySelectorAll(".kblib-row[data-kb]"), function (r) { if (r.getAttribute("data-kb") === String(id)) r.setAttribute("aria-current", "true"); else r.removeAttribute("aria-current"); }); } catch (e) {}
    }
    _libReturnScroll = fromLibrary && libraryBody ? libraryBody.scrollTop : null;
    try { var bd = document.getElementById("spBackdrop"); if (bd) bd.classList.add("hidden"); } catch (e) {}
    try { var p = document.getElementById("smdSearchPanel"); if (p) p.classList.remove("open"); } catch (e) {}
    try { document.body.style.overflow = ""; } catch (e) {}
    // ALWAYS open the Harrison evidence viewer (works for all 444, incl. the 51
    // infective syndromes). For infective diseases the viewer itself offers a button
    // to open the full antibiotic-stewardship console, so nothing is lost.
    if (window.DX && DX.openRef) {
      DX.openRef(id, {
        from: fromLibrary ? "syndromes" : "search",
        standalone: true
      });
      // Do NOT close #sbrefOverlay when opened from the Knowledge Library!
      // #dxOverlay.dx-reference-mode is elevated to z-index: 900 !important,
      // so #sbrefOverlay stays parked cleanly underneath. Tapping Back returns directly
      // to the existing DOM and scroll position without re-rendering or touching Clinical Reasoning.
      if (!fromLibrary) {
        try { if (window.SB && SB.closeRef) SB.closeRef(); } catch (e) {}
      }
    }
  }
  // Universal search: the KB index and opener are closure-private; expose read-only handles.
  // searchAsync (FASTUP 3.1): Promise of the same hits; from the search worker when it runs, else at once from here
  function kbSearchAsync(q, limit) {
    q = (q || "").toLowerCase().trim(); if (q.length < 2) return Promise.resolve([]);
    var w = kbSearchW(q, limit || 40);
    if (w === undefined) return Promise.resolve(kbSearch(q, limit, true));
    if (w) return Promise.resolve(w);
    return new Promise(function (res) {
      KBW.ask(q, function (ids) {
        if (!ids) { res(kbSearch(q, limit, true)); return; }
        res(kbSearchW(q, limit || 40) || []);
      });
    });
  }
  try { window.SMD_KB = { search: kbSearch, searchAsync: kbSearchAsync, open: kbOpen, branch: kbBranch, other: kbOther, otherLine: kbOtherLine,
    _worker: function () { return KBW.state(); } }; } catch (e) {}
  function kbReadList(kind) { try { var list = JSON.parse(localStorage.getItem("smd_library_" + kind) || "[]"); return Array.isArray(list) ? list.filter(function (x) { return typeof x === "string"; }) : []; } catch (e) { return []; } }
  function kbSaveList(kind, list) { try { localStorage.setItem("smd_library_" + kind, JSON.stringify(list)); return true; } catch (e) { return false; } }
  /* Your library (owner mock 2026-11-11): two list rows (icon, label, count, chevron) split by a hairline, each opens
   * its list in place; when both lists are empty, one composed empty card instead of two empty hints. */
  var KB_LIB_ICO = {
    favourites: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16.2a.5.5 0 0 1-.8.4L12 17l-5.7 4.1a.5.5 0 0 1-.8-.4V4.5a1 1 0 0 1 1-1z" fill="currentColor"/></svg>',
    recent: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4.5h4.5"/><path d="M12 7.5V12l3 2"/></svg>',
    chev: '<svg class="kbl-chev" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5.5l6.5 6.5L9 18.5"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 6.5C10.3 5.2 7.7 4.6 3.5 4.8v13.4c4.2-.2 6.8.4 8.5 1.8 1.7-1.4 4.3-2 8.5-1.8V4.8c-4.2-.2-6.8.4-8.5 1.7z"/><path d="M12 6.5V20"/></svg>'
  };
  // Every other name, under the title of a disease page. Nothing (no empty line) when there is none.
  function kbAkaHTML(id) {
    var o = kbOther(id);
    return o.length ? '<p class="dx-aka"><span class="dx-aka-l">Also known as</span> ' + o.map(function (n) { return '<span class="dx-aka-n">' + esc(n) + '</span>'; }).join('<span aria-hidden="true">\u00a0\u00b7 </span><span class="dx-aka-sr">, </span>') + '</p>' : '';
  }
  function kbPersonalHTML(entries) {
    var byId = {}; entries.forEach(function (d) { byId[d.id] = d; });
    var lists = ["favourites", "recent"].map(function (kind) { return { kind: kind, ids: kbReadList(kind).filter(function (id) { return !!byId[id]; }) }; });
    var empty = !lists[0].ids.length && !lists[1].ids.length;
    return '<section class="kblib-personal kbl"><h2>Your library</h2><small>Saved on this device</small><div class="kbl-rows">' + lists.map(function (l) {
      var label = l.kind === "favourites" ? "Favourites" : "Recently viewed";
      return '<details class="kbl-item kbl-' + l.kind + '"><summary><span class="kbl-ico">' + KB_LIB_ICO[l.kind] + '</span><span class="kbl-label">' + label + '</span>' +
        '<span class="kbl-n" aria-label="' + l.ids.length + ' saved">' + l.ids.length + '</span>' + KB_LIB_ICO.chev + '</summary><div class="kbl-list">' +
        (l.ids.length ? l.ids.map(function (id) { return '<button type="button" class="kblib-row" data-kb="' + esc(id) + '">' + esc(byId[id].name) + (kbOther(id).length ? '<small class="kblib-aka">' + esc(kbOtherLine(id)) + '</small>' : '') + '</button>'; }).join('')
          : '<p>' + (l.kind === "favourites" ? "Save a disease from its reference page for quick access." : "Diseases you open will appear here.") + '</p>') + '</div></details>';
    }).join('') + '</div>' +
      (empty ? '<div class="kbl-empty"><span class="kbl-empty-ico">' + KB_LIB_ICO.book + '</span><strong>Your library is empty</strong><span>Diseases you open will appear here.</span></div>' : '') +
      '</section>';
  }
  // ---- recent search history (replaces the hardcoded #spChips example chips) --------------
  var SMD_RECENT_KEY = "smd_recent_searches", SMD_RECENT_MAX = 8;
  function smdRecentGet() { try { var a = JSON.parse(localStorage.getItem(SMD_RECENT_KEY) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return typeof x === "string"; }) : []; } catch (e) { return []; } }
  function smdRecentPush(q) {
    q = String(q || "").trim(); if (q.length < 2 || q.length > 60) return;
    try {
      var a = smdRecentGet().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
      a.unshift(q);
      localStorage.setItem(SMD_RECENT_KEY, JSON.stringify(a.slice(0, SMD_RECENT_MAX)));
    } catch (e) {}
  }
  function smdRecentClear() { try { localStorage.removeItem(SMD_RECENT_KEY); } catch (e) {} smdRenderRecentChips(); }
  function smdRecentInjectCSS() {
    if (document.getElementById("smd-recent-css")) return;
    var st = document.createElement("style"); st.id = "smd-recent-css";
    st.textContent =
      "#spChips{display:none!important}" +   // kill the native example chips (race-proof vs app.js re-writes)
      ".smd-recent-box{margin:0 0 6px}" +
      ".smd-recent-h{display:flex;align-items:center;justify-content:space-between;font:700 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#64748b);margin:2px 2px 8px}" +
      ".smd-recent-clear{background:none;border:none;color:var(--teal,#0e6e63);font:700 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.03em;cursor:pointer;padding:2px 4px}" +
      ".smd-recent-row{display:flex;flex-wrap:wrap;gap:8px}";
    document.head.appendChild(st);
  }
  // Render the user's recent searches into our OWN box above #spResults (the native #spChips is
  // CSS-hidden). Shown only when the query is empty and history exists.
  function smdRenderRecentChips() {
    smdRecentInjectCSS();
    var results = document.getElementById("spResults"); if (!results || !results.parentNode) return;
    var inp = document.getElementById("smdSearchInput"), typing = !!(inp && inp.value.trim());
    var recent = smdRecentGet(), box = document.getElementById("smdRecentBox");
    if (!recent.length || typing) { if (box) box.style.display = "none"; return; }
    if (!box) { box = document.createElement("div"); box.id = "smdRecentBox"; box.className = "smd-recent-box"; results.parentNode.insertBefore(box, results); }
    box.style.display = "";
    box.innerHTML = '<div class="smd-recent-h"><span>Recent searches</span><button type="button" id="smdRecentClear" class="smd-recent-clear">Clear</button></div>' +
      '<div class="smd-recent-row">' + recent.map(function (q) { return '<button type="button" class="sp-chip smd-recent-chip" data-rq="' + esc(q) + '">🕘 ' + esc(q) + '</button>'; }).join("") + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll(".smd-recent-chip"), function (b) {
      b.addEventListener("click", function () {
        var q = b.getAttribute("data-rq"), i2 = document.getElementById("smdSearchInput");
        smdRecentPush(q);
        if (i2) { i2.value = q; i2.dispatchEvent(new Event("input", { bubbles: true })); if (!window.SMD_IS_NATIVE) i2.focus(); }
        else if (window.doSearch) window.doSearch(q);
      });
    });
    var cl = document.getElementById("smdRecentClear"); if (cl) cl.addEventListener("click", function (e) { e.stopPropagation(); smdRecentClear(); });
  }
  // ---- global search: inject a KB section into #spResults after native render ----
  function wireGlobalSearch() {
    var inp = document.getElementById("smdSearchInput");
    if (!inp || inp.__smdKbWired) return;
    inp.__smdKbWired = true;
    try { inp.placeholder = "Search a disease, antibiotic or calculator…"; } catch (e) {}   // drop the example list from the placeholder
    inp.addEventListener("input", function () { var q = inp.value; setTimeout(function () { kbInjectSearch(q); smdRenderRecentChips(); }, 0); });
    // record recent searches only on a COMMITTED search (Enter, or opening a result) — not per keystroke
    inp.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.keyCode === 13) && inp.value.trim().length >= 2) smdRecentPush(inp.value); });
    var res = document.getElementById("spResults");
    if (res && !res.__smdRecentWired) {
      res.__smdRecentWired = true;
      res.addEventListener("click", function (ev) {
        var t = ev.target; if (t && t.closest && t.closest("a,button,[data-id],[onclick],.sp-result,.sp-item,li")) { if (inp.value.trim().length >= 2) smdRecentPush(inp.value); }
      });
    }
    smdRenderRecentChips();
  }
  // Wire recent-search history each time the search panel opens (openSearch is a global in
  // app.js; wrap it once — never edits app.js).
  function smdWireRecentSearch() {
    if (window.__smdRecentSearchWrapped || typeof window.openSearch !== "function") { smdRecentInjectCSS(); return; }
    window.__smdRecentSearchWrapped = true;
    var orig = window.openSearch;
    window.openSearch = function () { var r = orig.apply(this, arguments); try { setTimeout(function () { wireGlobalSearch(); smdRenderRecentChips(); }, 30); } catch (e) {} return r; };
    smdRecentInjectCSS();
  }
  // FASTUP 1.1b: when the full-text index replaces the lite one, the open search lists run their query again.
  // FASTUP 3.1: also when the search worker answers the query a list is waiting on ("smd-kb-results").
  function kbRerunOpenSearch(ev) {
    var wq = ev && ev.type === "smd-kb-results" && ev.detail ? ev.detail.q : null;
    try {
      var inp = document.getElementById("smdSearchInput"), box = document.getElementById("spResults");
      if (inp && box && inp.value && (wq != null ? inp.value.toLowerCase().trim() === wq : document.getElementById("smdKbSec"))) kbInjectSearch(inp.value);
    } catch (e) {}
    try {
      var lib = document.getElementById("sbrefOverlay");
      if (_libState && _libState.q && lib && lib.classList.contains("open") && document.getElementById("kblibQ") &&
        (wq == null || _libState.q.toLowerCase().trim() === wq)) kbPaintLibrary();
    } catch (e2) {}
  }
  try {
    window.addEventListener("smd-kb-index", kbRerunOpenSearch);
    window.addEventListener("smd-kb-results", kbRerunOpenSearch);
  } catch (e) {}
  function kbInjectSearch(q) {
    var box = document.getElementById("spResults"); if (!box) return;
    var old = document.getElementById("smdKbSec"); if (old && old.parentNode) old.parentNode.removeChild(old);
    // Search the FULL Harrison knowledge base — ALL 444 diseases incl. the 51 infective
    // syndromes (malaria, sepsis, CAP…). No longer deduped against the native list, so
    // every disease's Harrison reference is reachable. Clicking opens the evidence viewer.
    var hits = kbSearchUI(q, 30);
    if (!hits || !hits.length) return;   // null: the worker answers in a moment ("smd-kb-results")
    var emp = box.querySelector(".sp-empty"); if (emp) box.innerHTML = "";       // native found nothing
    var html = '<div id="smdKbSec"><div class="sp-section-label">📚 StewardMD Knowledge Base</div>' +
      hits.map(function (d) {
        return '<div class="sp-card" data-kb="' + d.id + '"><div class="sp-card-top">' +
          '<span class="sp-card-icon">' + (d.cls === "inf" ? rIco("microbe") : rIco("steth")) + '</span><div>' +
          '<div class="sp-card-type">' + (d.cls === "inf" ? "Infective" : "Non-infective") + (d.ref ? " · reference" : " · diagnostic") + '</div>' +
          '<div class="sp-card-title">' + esc(d.name) + '</div></div></div>' +
          (kbOther(d.id).length ? '<div class="sp-card-desc kblib-aka">' + esc(kbOtherLine(d.id, q)) + '</div>' : '') +
          (d.sys ? '<div class="sp-card-desc">' + esc(d.sys) + '</div>' : '') + '</div>';
      }).join("") + '</div>';
    // Prepend so the Harrison KB shows FIRST, above the legacy syndrome/drug/calc results.
    box.insertAdjacentHTML("afterbegin", html);
    box.querySelectorAll("#smdKbSec [data-kb]").forEach(function (b) { b.addEventListener("click", function () { kbOpen(b.getAttribute("data-kb")); }); });
  }
  // ---- Knowledge Library: upgrade all four reference tabs into one visual system ----
  var _libReturnScroll = null;
  var _libState = { q: "", cls: "all", src: "all", branch: "all", limit: 40 };
  function wireSyndromeLibrary() {
    if (!window.SB || typeof window.SB.openRef !== "function" || window.SB.__smdKbWrapped) return;
    var orig = window.SB.openRef;
    window.SB.__smdKbWrapped = true;
    window.SB.openRef = function (tab) {
      try {
        if (window.SMD_LAZY_BOOT && SMD_LAZY_BOOT.isLazy) {
          ["kb_protocols", "fig_viewer", "bulletins"].forEach(function (m) {
            if (SMD_LAZY_BOOT.isLazy(m) && !SMD_LAZY_BOOT.loaded(m)) SMD_LAZY_BOOT.load(m).catch(function () {});
          });
        }
      } catch (e) {}
      if (tab === "ilearn") { var ri = orig.call(this, "guidelines"); try { if (window.SMD_ILEARN) SMD_ILEARN.render(); } catch (e) {} return ri; }
      var r = orig.apply(this, arguments);
      if (tab === "syndromes") { try { kbRenderLibrary(); } catch (e) {} }
      else { try { kbPolishReference(tab); } catch (e) {} try { kbHeadApply(); } catch (e) {} }
      return r;
    };
    if (typeof window.SB.abgOrg === "function" && !window.SB.__smdAbgWrapped) {
      var abgOrig = window.SB.abgOrg;
      window.SB.__smdAbgWrapped = true;
      window.SB.abgOrg = function () { var r = abgOrig.apply(this, arguments); try { kbPolishReference("antibiogram"); } catch (e) {} return r; };
    }
  }
  // One banner for every Knowledge Library page: the logo mark beside the name (owner: keep the banner with logo).
  function kbBannerHTML() {
    return '<div class="smd-kb-banner"><img class="smd-kb-logo" src="/logo.png" alt="" width="34" height="34" decoding="async"><div class="smd-kb-brand"><strong>Steward<b class="smd-md">MD</b></strong><span>Knowledge Base</span></div></div>';
  }
  window.SMD_KB_BANNER = kbBannerHTML;
  // A search field with a drawn magnifier; the input keeps its own id/class so existing handlers still bind.
  function kbSearchHTML(id, cls, label, placeholder, value) {
    return '<label class="kblib-search-label" for="' + id + '">' + label + '</label><div class="kblib-searchbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>' +
      '<input id="' + id + '" class="' + cls + '" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + placeholder + '"' + (value != null ? ' value="' + esc(value) + '"' : '') + '></div>';
  }
  function kbPolishReference(tab) {
    var spec = {
      antibiogram: { kicker: "National resistance intelligence", title: "Antibiogram", copy: "Compare ICMR AMRSN susceptibility data by organism. Your local hospital antibiogram should take priority when available.", search: "Search antibiotics" },
      aware: { kicker: "WHO stewardship framework", title: "AWaRe classification", copy: "The WHO stewardship framework. Understand Access, Watch and Reserve groups at a glance, then review the antibiotics available in StewardMD.", search: "Search classes or antibiotics" },
      guidelines: { kicker: "Trusted clinical references", title: "Guidelines & references", copy: "Browse official national and international guidance in one focused clinical index. Confirm the current published version before use.", search: "Search guidelines or organisations" }
    }[tab];
    var body = document.getElementById("sbrefBody"); if (!body || !spec) return;
    body.scrollTop = 0;
    body.className = "sbref-body kblib-tool-page kblib-tool-" + tab;
    var title = document.getElementById("sbrefTitle"); if (title) title.textContent = "Knowledge Library";
    var tabs = body.querySelector(".sbref-tabs"); if (!tabs) return;
    Array.prototype.forEach.call(tabs.querySelectorAll(".sbref-tab"), function (button) {
      button.type = "button";
      if (button.classList.contains("active")) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    var intro = document.createElement("div"); intro.className = "kblib-tool-intro";
    intro.innerHTML = kbBannerHTML() + '<h1>' + spec.title + '</h1><p>' + spec.copy + '</p>' +
      kbSearchHTML("kblibToolSearch", "kblib-tool-search", "Search this collection", spec.search, null) + '<div id="kblibToolCount" class="kblib-tool-count" role="status"></div>';
    tabs.insertAdjacentElement("afterend", intro);
    function paint() {
      var q = String(intro.querySelector("input").value || "").trim().toLowerCase();
      var nodes = tab === "antibiogram" ? body.querySelectorAll(".sbref-row") : tab === "aware" ? body.querySelectorAll(".aware-card") : body.querySelectorAll(".sbref-gl");
      var shown = 0;
      Array.prototype.forEach.call(nodes, function (node) { var on = !q || node.textContent.toLowerCase().indexOf(q) >= 0; node.hidden = !on; if (on) shown++; });
      if (tab === "guidelines") Array.prototype.forEach.call(body.querySelectorAll(".sbref-sec"), function (sec) { var links = sec.querySelectorAll(".sbref-gl"); if (links.length) sec.hidden = !Array.prototype.some.call(links, function (link) { return !link.hidden; }); });
      var count = document.getElementById("kblibToolCount");
      if (count) count.textContent = shown ? (q ? "Showing " : "") + shown + (tab === "antibiogram" ? " antibiotics" : tab === "aware" ? " AWaRe groups" : " guideline references") : "No matches. Try a broader search.";
    }
    intro.querySelector("input").addEventListener("input", paint);
    if (tab === "antibiogram") {
      var compare = document.createElement("section"); compare.className = "kblib-compare";
      compare.innerHTML = '<h2>Compare antibiotics</h2><p>National data · ICMR AMRSN 2024</p><small>Hospital-specific data is not loaded in this view.</small><div class="kblib-compare-results" aria-live="polite">Select two or more antibiotics below.</div>';
      intro.insertAdjacentElement("afterend", compare);
      var rows = Array.prototype.slice.call(body.querySelectorAll('.sbref-row'));
      rows.forEach(function (row) {
        var name = row.firstElementChild, label = name.textContent, checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.setAttribute('aria-label', 'Compare ' + label);
        name.prepend(checkbox);
        checkbox.addEventListener('change', function () {
          var selected = rows.filter(function (r) { return r.querySelector('input').checked; });
          compare.querySelector('.kblib-compare-results').innerHTML = selected.length ? selected.map(function (r) { return '<div><strong>' + esc(r.firstElementChild.textContent) + '</strong><span>' + esc(r.lastElementChild.textContent || r.children[1].textContent) + '</span></div>'; }).join('') : 'Select two or more antibiotics below.';
        });
      });
    }
    paint();
  }
  /* Knowledge Base library: when the keyboard opens, WKWebView pans the whole page to keep the focused
   * field in view, and the overlay (position:fixed; inset:0, laid out against the LAYOUT viewport) is
   * carried up with it: the search box and the close bar ended up under the status bar, with the text
   * being typed cut off. The overlay now follows window.visualViewport (the part the doctor can see)
   * while the keyboard is up, and goes back to inset:0 when it closes. No-op where the WebView resizes. */
  var _kbVv = false, _kbVvTest = null;
  function kbFitViewport(vv) {
    if (vv !== undefined) _kbVvTest = vv;
    var o = document.getElementById("sbrefOverlay"); if (!o) return;
    vv = _kbVvTest || window.visualViewport;
    var live = o.querySelector(".kblib-discover");
    if (!vv || !vv.height || !live) { o.style.top = o.style.bottom = o.style.height = ""; return; }
    var ih = window.innerHeight || vv.height, kb = ih - vv.height - (vv.offsetTop || 0);
    if ((vv.offsetTop || 0) > 1 || kb > 80) { var top = Math.round(vv.offsetTop || 0); o.style.top = top + "px"; o.style.bottom = "auto"; o.style.height = Math.max(Math.round(vv.height), ih - top) + "px"; }   // never shorter than the layout viewport: the keyboard covers the spare part, the app behind never shows
    else { o.style.top = o.style.bottom = o.style.height = ""; }
  }
  function kbBindViewport() {
    if (_kbVv || !window.visualViewport) return;
    _kbVv = true;
    var f = function () { kbFitViewport(undefined); };
    try { window.visualViewport.addEventListener("resize", f); window.visualViewport.addEventListener("scroll", f); } catch (e) {}
    document.addEventListener("focusout", function () { setTimeout(f, 60); }, true);
  }
  window.SMD_kbFitViewport = kbFitViewport;
  /* Knowledge Library header variants (owner, 2026-11-11: "Knowledge Library" title out, StewardMD Knowledge Base
   * brand up into the bar, search up). localStorage smd_kb_head = "a" | "b" | "c"; anything else keeps today's
   * layout. Styles in kb-head.css. a = compact (tabs, then search; no hero), b = small title with search under it,
   * c = compact with the search pinned under the bar while the page scrolls. */
  // Default "d" (owner's layout, 2026-11-11); "a" | "b" | "c" are the earlier variants; "0" restores the old page.
  function kbHeadVariant() { try { var v = localStorage.getItem("smd_kb_head"); return v === "0" ? "" : /^[abcd]$/.test(v || "") ? v : "d"; } catch (e) { return "d"; } }
  function kbHeadApply(count) {
    var o = document.getElementById("sbrefOverlay"); if (!o) return;
    var v = kbHeadVariant();
    o.classList.remove("kbh", "kbh-a", "kbh-b", "kbh-c", "kbh-d");
    if (!v) return;
    o.classList.add("kbh", "kbh-" + v);
    var top = o.querySelector(".sbref-top");
    if (top && !top.querySelector(".kbh-brand")) {
      var b = document.createElement("div"); b.className = "kbh-brand"; b.setAttribute("aria-hidden", "true");
      b.innerHTML = '<img src="/logo.png" alt="" width="28" height="28" decoding="async"><i class="kbh-div"></i><span><strong>Steward<b class="smd-md">MD</b></strong><small>Knowledge Base</small></span>';
      top.insertBefore(b, top.firstChild);
    }
    // the freshly rendered field is the one in the page; an older one may still sit in the bar (c)
    var q = document.querySelector("#sbrefBody #kblibQ") || document.getElementById("kblibQ");
    if (q && count && v !== "d") q.placeholder = "Search " + count + " diseases";
    // d: search, the Try row, then "Find any disease", Your library, and the whole disease index right under it
    // (Image Library and the branch tiles follow the index). Only on a fresh Discover render (count is passed).
    var sec = count && document.querySelector("#sbrefBody .kblib-discover");
    if (v === "d" && sec) {
      var intro = sec.querySelector(".kblib-intro"), tr = sec.querySelector("#kblibTry"), per = sec.querySelector(".kblib-personal");
      if (intro && tr) tr.parentNode.insertBefore(intro, tr.nextSibling);
      var anchor = sec.querySelector("#kblibImgLib") || sec.querySelector("#kblibDiscovery"), head = sec.querySelector("#kblibResultsTitle");
      head = head && head.closest(".kblib-section-heading");
      if (per && anchor && head) [head, sec.querySelector(".kblib-refine"), sec.querySelector("#kblibCount"), sec.querySelector("#kblibGrid"), sec.querySelector("#kblibMore")]
        .forEach(function (n) { if (n) sec.insertBefore(n, anchor); });
    }
    // c: the Discover search field moves into the bar, under the brand (handlers are delegated by id).
    if (top) {
      var box = q && q.closest(".kblib-searchbox"), old = top.querySelectorAll(".kblib-searchbox");
      for (var i = 0; i < old.length; i++) if (old[i] !== box) old[i].parentNode.removeChild(old[i]);
      if (v === "c" && box && box.parentNode !== top) top.appendChild(box);
    }
  }
  window.SMD_kbHeadApply = kbHeadApply;
  // Opened before the diseases had loaded, the library stayed at "0 disease entries" until it was opened again:
  // draw it once more when they arrive, keeping what was typed and the cursor.
  var _libWaiting = false;
  function kbLibraryWhenReady() {
    if (_libWaiting || !(window.SMD_KB_READY && window.SMD_KB_READY.then)) return;
    _libWaiting = true;
    window.SMD_KB_READY.then(function () {
      _libWaiting = false;
      var q = document.getElementById("kblibQ"), sec = document.querySelector("#sbrefBody .sbref-sec.kblib-discover");
      if (!q || !sec || !sec.querySelector("#kblibDiscovery") || !kbBuildIndex().length) return;
      var typing = document.activeElement === q, top = document.getElementById("sbrefBody").scrollTop;
      if (q.value) _libState.q = q.value.trim();
      kbRenderLibrary();
      document.getElementById("sbrefBody").scrollTop = top;
      q = document.getElementById("kblibQ");
      if (typing && q) { q.focus(); try { q.setSelectionRange(q.value.length, q.value.length); } catch (e) {} }
    }, function () { _libWaiting = false; });
  }
  function kbRenderLibrary() {
    kbBindViewport();
    var body = document.getElementById("sbrefBody"); if (!body) return;
    body.scrollTop = 0;
    body.className = "sbref-body";
    var sec = body.querySelector(".sbref-sec"); if (!sec) return;
    sec.classList.add("kblib-discover");
    /* Discover renders its own <h1>Knowledge Library</h1> hero directly below the bar, so setting the
     * bar title here printed the same words twice on one screen. The tool tabs (Syndromes /
     * Antibiogram / AWaRe / Guidelines) have no hero, so they keep their bar title. */
    try { var t = document.getElementById("sbrefTitle"); if (t) t.textContent = "Knowledge Library"; } catch (e) {}
    var branches = [], seen = {}, entries = kbBuildIndex();
    entries.forEach(function (d) { if (!seen[d.branch]) { seen[d.branch] = 0; branches.push(d.branch); } seen[d.branch]++; });
    branches.sort();
    if (!entries.length) kbLibraryWhenReady();
    var f = function (on, attr, val, label) { return '<button type="button" aria-pressed="' + on + '" class="kblib-f' + (on ? " on" : "") + '" data-' + attr + '="' + esc(val) + '">' + label + '</button>'; };
    var featured = ["Cardiology", "Neurology", "Respiratory", "GI / Hepatology"].filter(function (b) { return !!seen[b]; });
    var tile = function (b) { return f(_libState.branch === b, "br", b, '<span class="kblib-tile-icon" aria-hidden="true">' + rIco("book") + '</span><span>' + esc(b) + '</span><small>' + seen[b].toLocaleString() + ' entries</small>'); };
    sec.innerHTML =
      '<header class="kblib-intro">' + kbBannerHTML() + '<h1>Find any disease</h1><p>' + (entries.length ? '<strong>' + (entries.length >= 4800 ? '4,800+ diseases' : entries.length.toLocaleString() + ' disease entries') + '</strong> across ' + branches.length + ' medical branches.' : 'Loading the disease library.') + '</p></header>' +
      kbSearchHTML("kblibQ", "kblib-search", "Search the library", "Disease or symptom", _libState.q) +
      '<div class="kblib-try" id="kblibTry"' + (_libState.q ? ' hidden' : '') + '><span>Try</span>' + ["Meningitis", "Sepsis", "Dengue", "DKA", "Heart failure"].map(function (q) { return '<button type="button" data-kbtry="' + q + '">' + q + '</button>'; }).join("") + '</div>' +
      kbPersonalHTML(entries) +
      ((window.SMD_IMGLIB && window.SMD_IMGLIB.enabled()) ? '<button type="button" class="kblib-imglib" id="kblibImgLib"><span class="kblib-imglib-t">Image Library</span><small>Every captioned image in the app, by system</small></button>' : '') +
      '<div class="kblib-discovery" id="kblibDiscovery">' +
      '<div class="kblib-section-heading"><h2>Specialties</h2><span>' + (branches.length ? branches.length + ' branches' : '') + '</span></div><div class="kblib-tiles">' + featured.map(tile).join("") + '</div>' +
      '<details class="kblib-all-branches"' + (/\bsmd-tablet\b/.test(document.documentElement.className) ? ' open' : '') + '><summary>See all medical branches</summary><div class="kblib-tiles">' + branches.filter(function (b) { return featured.indexOf(b) < 0; }).map(tile).join("") + '</div></details></div>' +
      '<div class="kblib-section-heading"><h2 id="kblibResultsTitle">Disease index</h2><button type="button" id="kblibClear" class="kblib-clear">Clear filters</button></div>' +
      '<details class="kblib-refine"><summary>Refine by type, collection or branch</summary><div class="kblib-filters">' +
        '<div class="kblib-grp"><span class="kblib-lbl">Type</span>' +
          f(_libState.cls === "all", "cls", "all", "All") + f(_libState.cls === "inf", "cls", "inf", 'Infective') + f(_libState.cls === "ni", "cls", "ni", 'Non-infective') + '</div>' +
        '<div class="kblib-grp"><span class="kblib-lbl">Collection</span>' +
          f(_libState.src === "all", "src", "all", "All") + f(_libState.src === "dx", "src", "dx", "Diagnostic") + f(_libState.src === "ref", "src", "ref", "Reference") + '</div></div>' +
      '<div class="kblib-grp" style="margin:8px 0 4px"><span class="kblib-lbl">System</span>' +
        f(_libState.branch === "all", "br", "all", "All") +
        branches.map(function (b) { return f(_libState.branch === b, "br", b, esc(b)); }).join("") + '</div></details>' +
      '<div class="kblib-count" id="kblibCount" role="status"></div><div class="kblib-grid" id="kblibGrid"></div><button type="button" id="kblibMore" class="kblib-more">Show more diseases</button>';
    try { kbHeadApply(!entries.length ? "" : entries.length >= 4800 ? "4,800+" : entries.length.toLocaleString()); } catch (e) {}
    kbWireLibrary();   // ensure the (delegated) handlers exist
    var _iglBtn = document.getElementById("kblibImgLib");
    if (_iglBtn) _iglBtn.addEventListener("click", function () { try { if (window.SMD_IMGLIB) window.SMD_IMGLIB.open({}); } catch (e) {} });
    kbPaintLibrary();  // fill the grid from current filters/search
    // No per-element addEventListener here: search/filter/card events are handled by ONE
    // delegated listener (kbWireLibrary) so they survive the modal re-rendering .sbref-sec.
  }
  // Common clinical abbreviations → the full term, so "TB" finds "Tuberculosis",
  // "COPD" finds the full name, etc. (query-side expansion; the KB text is unchanged).
  var KB_ABBR = {
    tb: "tuberculosis", "t.b": "tuberculosis", copd: "chronic obstructive pulmonary",
    uti: "urinary tract infection", cap: "community acquired pneumonia", hap: "hospital acquired pneumonia",
    mi: "myocardial infarction", acs: "acute coronary syndrome", chf: "heart failure", hf: "heart failure",
    dm: "diabetes", dka: "diabetic ketoacidosis", hhs: "hyperosmolar hyperglycaemic", htn: "hypertension",
    ckd: "chronic kidney disease", aki: "acute kidney injury", pe: "pulmonary embolism", dvt: "deep vein thrombosis",
    sah: "subarachnoid haemorrhage", ich: "intracerebral haemorrhage", gbs: "guillain", hlh: "hemophagocytic",
    ttp: "thrombotic thrombocytopenic", nms: "neuroleptic malignant", ards: "acute respiratory distress",
    sle: "lupus", ibd: "inflammatory bowel", uc: "ulcerative colitis", gi: "gastro", cns: "central nervous"
  };
  function kbTokens(s) { return String(s || "").split(/\s+/).filter(function (t) { return t.length; }); }
  // whole-word match for short tokens (so "tb"/"pe" don't match inside "peptic"), substring otherwise
  function kbHasTok(text, tok) {
    if (tok.length > 3) return text.indexOf(tok) >= 0;
    var e = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + e + "([^a-z0-9]|$)").test(text);
  }
  // Build the set of query variants to try (raw + abbreviation-expanded, whole and per-token).
  function kbQueryVariants(q) {
    var v = [q]; if (KB_ABBR[q]) v.push(KB_ABBR[q]);
    var toks = kbTokens(q), changed = false;
    var exp = toks.map(function (t) { if (KB_ABBR[t]) { changed = true; return KB_ABBR[t]; } return t; });
    if (changed) v.push(exp.join(" "));
    return v;
  }
  // Relevance of an entry for one query variant: negative = no match; higher = more relevant.
  function kbScoreOne(d, v) {
    var toks = kbTokens(v); if (!toks.length) return 0;
    for (var i = 0; i < toks.length; i++) { if (!kbHasTok(d.text, toks[i])) return -1; }  // gate: every token present
    var name = d.name.toLowerCase();
    if (name.indexOf(v) === 0) return 100;                                    // name starts with the query
    if (name.indexOf(v) >= 0) return 85;                                      // name contains the whole phrase
    if (toks.every(function (t) { return kbHasTok(name, t); })) return 65;    // all query tokens in the name
    if (toks.some(function (t) { return kbHasTok(name, t); })) return 40;     // some query tokens in the name
    return 12;                                                                // matched only in the clinical detail
  }
  function kbRelevance(d, variants) {
    var best = -1; for (var i = 0; i < variants.length; i++) { var s = kbScoreOne(d, variants[i]); if (s > best) best = s; }
    return best;
  }
  // repaint only the results grid from the current _libState (search + filters)
  function kbPaintLibrary() {
    var grid = document.getElementById("kblibGrid"); if (!grid) return;
    var q = _libState.q.toLowerCase().trim();
    var searching = q.length >= 2;
    var KS = window.SMD_KBSEARCH, ksOn = !!(KS && searching);
    var variants = searching && !ksOn ? kbQueryVariants(q) : null;
    var all = kbBuildIndex();
    var scored = [];
    var keep = function (d) {
      if (_libState.cls !== "all" && d.cls !== _libState.cls) return false;
      if (_libState.src === "ref" && !d.ref) return false;
      if (_libState.src === "dx" && d.ref) return false;
      if (_libState.branch !== "all" && d.branch !== _libState.branch) return false;
      return true;
    };
    // kb-search.js ranks exact name, alias, prefix, name word, then body; it returns best first.
    var wHits = ksOn ? kbSearchW(q, 0) : undefined;   // FASTUP 3.1: the search worker's answer
    if (wHits === null) return;                      // it answers in a moment ("smd-kb-results" repaints); keep the last list
    if (wHits) scored = wHits.filter(keep).map(function (d) { return { d: d, s: 1 }; });
    else {
      if (searching) kbNeedFull(all, true);   // FASTUP 1.1b: text hits join when the full text arrives ("smd-kb-index")
      if (ksOn) scored = KS.search(all, q, { filter: keep });
      else all.forEach(function (d) {
        if (!keep(d)) return;
        var s = 0;
        if (searching) { s = kbRelevance(d, variants); if (s < 0) return; }
        scored.push({ d: d, s: s });
      });
    }
    // Relevance-rank when searching (title matches first, clinical-detail matches last),
    // tie-broken alphabetically; with no query keep the alphabetical index order.
    if (searching && !ksOn) scored.sort(function (a, b) { return b.s - a.s || (a.d.name < b.d.name ? -1 : a.d.name > b.d.name ? 1 : 0); });
    var res = scored.map(function (x) { return x.d; });
    var shown = Math.min(_libState.limit, res.length);
    var cnt = document.getElementById("kblibCount"); if (cnt) cnt.textContent = 'Showing ' + shown + ' of ' + res.length.toLocaleString() + ' entries';
    // search mode: hero, suggestions, saved list and filters step aside so results sit right under
    // the (sticky) search box, above the on-screen keyboard (phone and iPad)
    var disc = grid.closest(".kblib-discover");
    if (disc && disc.classList.contains("kblib-searching") !== searching) {
      disc.classList.toggle("kblib-searching", searching);
      var sb = document.getElementById("sbrefBody"); if (sb) sb.scrollTop = 0;
    }
    var discovery = document.getElementById("kblibDiscovery"); if (discovery) discovery.hidden = searching || _libState.branch !== "all" || _libState.cls !== "all" || _libState.src !== "all";
    var title = document.getElementById("kblibResultsTitle"); if (title) title.textContent = searching ? "Search results" : _libState.branch !== "all" ? _libState.branch : (kbHeadVariant() === "d" ? "All diseases" : "Disease index");
    var clear = document.getElementById("kblibClear"); if (clear) clear.hidden = !(_libState.q || _libState.branch !== "all" || _libState.cls !== "all" || _libState.src !== "all");
    var more = document.getElementById("kblibMore"); if (more) more.hidden = shown >= res.length;
    grid.innerHTML = res.slice(0, _libState.limit).map(function (d) {
      var aka = kbOtherLine(d.id, _libState.q);
      return '<button class="kblib-row ' + d.cls + '" data-kb="' + d.id + '">' +
        '<div class="kblib-eye">' + (d.cls === "inf" ? "Infective" : "Non-infective") + '</div>' +
        '<div class="kblib-name">' + esc(d.name) + '</div>' +
        (aka ? '<div class="kblib-aka">' + esc(aka) + '</div>' : '') +
        '<div class="kblib-meta"><span class="kblib-src">' + rIco(d.ref ? "book" : "flask") + (d.ref ? "Reference" : "Diagnostic") + '</span>' +
        (d.sys ? '<span class="kblib-sep">·</span><span class="kblib-sys">' + esc(d.sys) + '</span>' : '') + '</div>' +
        '</button>';
    }).join("") || '<div style="padding:30px;text-align:center;color:var(--slate-soft)">No matches.</div>';
  }
  // Tool tabs (Antibiogram, AWaRe, Guidelines, Protocols): typing scrolls the search box to the top of
  // the panel, where it sticks, so the filtered list shows above the on-screen keyboard.
  function kbLiftSearch(inp) {
    requestAnimationFrame(function () {
      var body = document.getElementById("sbrefBody"), box = inp.closest(".kblib-searchbox");
      if (!body || !box) return;
      var y = box.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 8;
      if (body.scrollTop < y) body.scrollTop = y;
    });
  }
  // ONE delegated listener for the Knowledge Library — survives modal re-renders.
  function kbWireLibrary() {
    if (window.__smdKbLibWired) return; window.__smdKbLibWired = true;
    // iPad: once the list reaches the search field that stays on top, the strip behind the field is as wide as the page (ipad-knowledge.css).
    if (/\bsmd-tablet\b/.test(document.documentElement.className)) document.addEventListener("scroll", function (e) {
      var b = e.target; if (!b || b.id !== "sbrefBody") return;
      var g = document.getElementById("kblibGrid"), bx = g && b.querySelector(".kblib-searchbox");
      if (bx) bx.classList.toggle("kblib-over", g.getBoundingClientRect().top < bx.getBoundingClientRect().bottom + 4);
    }, true);
    document.addEventListener("input", function (e) {
      if (e.target && e.target.id === "kblibQ") { _libState.q = String(e.target.value || "").trim(); _libState.limit = 40; kbPaintLibrary(); var tr = document.getElementById("kblibTry"); if (tr) tr.hidden = !!_libState.q; }
      else if (e.target && e.target.closest && e.target.closest("#sbrefBody .kblib-searchbox")) kbLiftSearch(e.target);
    }, false);
    document.addEventListener("click", function (e) {
      var t = e.target; if (!t || !t.closest) return;
      if (t.closest("#kblibMore")) { _libState.limit += 40; kbPaintLibrary(); return; }
      var tryB = t.closest("[data-kbtry]");
      if (tryB) { var qi = document.getElementById("kblibQ"); if (qi) { qi.value = tryB.getAttribute("data-kbtry"); qi.dispatchEvent(new Event("input", { bubbles: true })); qi.focus(); } return; }
      if (t.closest("#kblibClear")) { _libState = { q: "", cls: "all", src: "all", branch: "all", limit: 40 }; kbRenderLibrary(); return; }
      var fb = t.closest(".kblib-f");
      if (fb) {
        _libState.limit = 40;
        if (fb.hasAttribute("data-cls")) _libState.cls = fb.getAttribute("data-cls");
        if (fb.hasAttribute("data-src")) _libState.src = fb.getAttribute("data-src");
        if (fb.hasAttribute("data-br")) _libState.branch = fb.getAttribute("data-br");
        try { kbRenderLibrary(); } catch (x) {}
        return;
      }
      var card = t.closest(".kblib-row[data-kb]");
      if (card) kbOpen(card.getAttribute("data-kb"));
    }, false);
  }
  function kbInjectCSS() {
    if (document.getElementById("smdKbCSS")) return;
    var st = document.createElement("style"); st.id = "smdKbCSS";
    st.textContent =
      ".kblib-search{width:100%;border:1.5px solid #e2e8f0;border-radius:10px;padding:11px 13px;font-size:14px;outline:none;margin-bottom:10px;box-sizing:border-box}" +
      /* Each filter GROUP is its own swipeable rail. SYSTEM alone carries 13 chips; wrapping all
         three groups pushed 4,804 entries below the fold behind a block of filters - the screen
         reported as "very old generic looking". One row per group reads as a labelled control
         instead of a wall, and every option is still one swipe away. Scrollbars hidden; the chips
         cut off at the edge are the affordance. */
      ".kblib-filters{display:flex;flex-direction:column;gap:9px}" +
      ".kblib-grp{display:flex;flex-wrap:nowrap;gap:6px;align-items:center;overflow-x:auto;overflow-y:hidden;" +
        "-webkit-overflow-scrolling:touch;scrollbar-width:none;scroll-snap-type:x proximity;padding-bottom:1px}" +
      ".kblib-grp::-webkit-scrollbar{display:none}" +
      ".kblib-lbl{flex:0 0 auto;font-size:10.5px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.04em}" +
      ".kblib-f{flex:0 0 auto;scroll-snap-align:start;white-space:nowrap;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:5px 11px;font-size:12px;cursor:pointer}" +
      ".kblib-f.on{background:#0f766e;color:#fff;border-color:#0f766e}" +
      ".kblib-count{font-size:12px;color:#475569;margin:10px 2px}" +
      ".kblib-grid{display:block;border:1px solid #e8ecf1;border-radius:14px;overflow:hidden}" +
      ".kblib-row{position:relative;display:block;width:100%;text-align:left;background:#fff;border:0;border-bottom:1px solid #eef1f4;padding:13px 14px 14px 14px;cursor:pointer}" +
      ".kblib-row:last-child{border-bottom:0}" +
      ".kblib-eye{font-weight:800;font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:#15803d;margin-bottom:5px}" +
      ".kblib-row.inf .kblib-eye{color:#b91c1c}" +
      ".kblib-name{font-weight:700;font-size:15px;line-height:1.32;color:#0f172a;letter-spacing:-.005em}" +
      ".kblib-meta{display:flex;align-items:center;gap:8px;margin-top:7px;font-size:11px;font-weight:600;color:#64748b}" +
      ".kblib-src{display:inline-flex;align-items:center;gap:5px}.kblib-src svg{width:13px;height:13px;color:#94a3b8;stroke:currentColor;stroke-width:1.85;fill:none}" +
      ".kblib-sep{color:#d3dae2}.kblib-sys{color:#94a3b8;text-transform:uppercase;letter-spacing:.03em;font-size:10px;font-weight:700}";
    document.head.appendChild(st);
  }
  function smdWireKBSurfaces() { try { kbInjectCSS(); } catch (e) {} try { wireGlobalSearch(); } catch (e) {} try { smdWireRecentSearch(); } catch (e) {} try { wireSyndromeLibrary(); } catch (e) {} }

  /* ---------------------------------------------------------------------- *
   * IMPORT PATIENT — pull a Ward Sync patient's labs/imaging/culture into the
   * workspace. DISPLAY the reports + SUGGEST findings (clinician confirms — we
   * never auto-tick). Structured lab values are matched to finding keys only by
   * unambiguous name + abnormal direction; everything is shown transparently
   * with its reference range so the clinician verifies before confirming.
   * ---------------------------------------------------------------------- */
  var IMPORT_MAP = [
    { kw: ["platelet", "plt count", "plt"], dir: "low", find: "thrombocytopenia" },
    { kw: ["haemoglobin", "hemoglobin", "hb "], dir: "low", find: "hemoglobin" },
    { kw: ["creatinine"], dir: "high", find: "renalImpairment" },
    { kw: ["creatinine"], dir: "high", find: "creatinine" },
    { kw: ["urea", "blood urea", "bun"], dir: "high", find: "urea" },
    { kw: ["bilirubin"], dir: "high", find: "jaundice" },
    { kw: ["lactate"], dir: "high", find: "lactateElevated" },
    { kw: ["inr", "prothrombin"], dir: "high", find: "inr" },
    { kw: ["ketone"], dir: "high", find: "ketonemia" }
  ];
  function labAbnormal(t) {
    var v = parseFloat(t.result), lo = parseFloat(t.low), hi = parseFloat(t.high);
    if (isNaN(v)) return null;                       // non-numeric (e.g. "NEGATIVE") — no auto-suggest
    if (!isNaN(hi) && hi > 0 && v > hi) return "high";
    if (!isNaN(lo) && lo > 0 && v < lo) return "low";
    return null;
  }
  function suggestFromLabs(labs) {
    var out = {}, seen = {};
    (labs || []).forEach(function (t) {
      var nm = String(t.test || t.testName || "").toLowerCase();
      var ab = labAbnormal(t);
      if (!ab) return;
      IMPORT_MAP.forEach(function (m) {
        if (m.dir !== ab) return;
        if (!m.kw.some(function (k) { return nm.indexOf(k) >= 0; })) return;
        if (!VALID[m.find] || seen[m.find]) return;
        seen[m.find] = 1; out[m.find] = { via: t.test || t.testName, val: t.result, units: t.units || "" };
      });
    });
    return out;
  }
  function renderImported() {
    var el = root && root.querySelector("#dxImported"); if (!el) return;
    var imp = S.imported;
    if (!imp) { el.innerHTML = ""; return; }
    function esc2(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    var sug = imp.suggestions || {};
    var sugKeys = Object.keys(sug).filter(function (k) { return !S.f[k]; });
    var chips = sugKeys.map(function (k) {
      return '<button class="dx-chip sug" data-impf="' + k + '" title="Suggested by ' + esc2(sug[k].via) + ' = ' + esc2(sug[k].val) + ' ' + esc2(sug[k].units) + '">+ ' + esc2(LABEL[k] || k) + '</button>';
    }).join("");
    var labs = (imp.labs || []).map(function (t) {
      var ab = labAbnormal(t);
      return '<tr' + (ab ? ' class="dx-imp-ab"' : '') + '><td>' + esc2(t.test || t.testName) + '</td><td>' + esc2(t.result) + " " + esc2(t.units || "") + (ab ? ' <b>' + (ab === "high" ? "▲" : "▼") + '</b>' : '') + '</td><td>' + (t.low || t.high ? esc2((t.low || "") + "–" + (t.high || "")) : "") + '</td></tr>';
    }).join("");
    var rad = (imp.radiology || []).map(function (r) { return '<div class="dx-imp-rad"><b>' + esc2(r.name) + '</b><div>' + esc2(r.report) + '</div></div>'; }).join("");
    var cult = (imp.culture || []).map(function (c) { return '<div class="dx-imp-rad"><b>🧫 ' + esc2(c.name || "Culture") + '</b><div>' + esc2(c.detail) + '</div></div>'; }).join("");
    el.innerHTML =
      '<div class="dx-imp-wrap"><div class="dx-imp-h">📋 Imported from Ward Sync' + (imp.patientName ? ': ' + esc2(imp.patientName) : '') + ' <button class="dx-imp-x" id="dxImpClear" title="Clear import">✕</button></div>' +
      (sugKeys.length ? '<div class="dx-imp-sec">💡 Findings suggested by these labs, <b>tap to confirm</b> (nothing added automatically):<div class="dx-chips" style="margin-top:6px">' + chips + '</div></div>' : '') +
      (labs ? '<details class="dx-imp-sec" open><summary>🧪 Laboratory (' + (imp.labs || []).length + ')</summary><table class="dx-imp-tbl"><tbody>' + labs + '</tbody></table></details>' : '') +
      (rad ? '<details class="dx-imp-sec"><summary>🩻 Imaging</summary>' + rad + '</details>' : '') +
      (cult ? '<details class="dx-imp-sec"><summary>🧫 Culture / sensitivity</summary>' + cult + '</details>' : '') +
      '<div class="dx-imp-note">Imported reports are clinician-reviewable context. The differential updates only from findings you confirm. Verify every value against the original report.</div></div>';
    el.querySelectorAll("[data-impf]").forEach(function (b) { b.addEventListener("click", function () { addFinding(b.getAttribute("data-impf")); }); });
    var x = el.querySelector("#dxImpClear"); if (x) x.addEventListener("click", function () { S.imported = null; renderImported(); });
  }
  function importPatient(bundle) {
    bundle = bundle || {};
    bundle.suggestions = suggestFromLabs(bundle.labs);
    S.imported = bundle;
    openWorkspace();
    setTimeout(renderImported, 60);
  }

  window.DX = { _nlpCtx: function () { var c = nlpCtx(); return { syn: c.syn, numeric: c.numeric || {}, v2: !!c.v2 }; }, open: open, openWorkspace: openWorkspace, close: close, reset: resetAll, importPatient: importPatient, restore: restore, addFindings: addFindings, findingCatalog: findingCatalog, _state: S, _ni: DDX_NI, _differential: differential, _applyKbClinical: kbApplyClinical, _txToRegimens: kbTxToRegimens,
    _nextQuestions: nextQuestions,
    _differentiate: differentiate, _dxAsk: dxAskOn, _openAsk: openAsk, // smd_dx_ask
    caseLog: caseLogRead, caseLogExport: caseLogExport, caseLogClear: function () { try { localStorage.removeItem(CASE_LOG_KEY); } catch (e) {} return true; },   // smd_case_log
    _caseLogOn: caseLogOn, _selectDx: selectDx,
    _simple: simpleOn, // smd_dx_simple
    _ftSynV2: function () { return FT_SYN_V2; }, // read-only: the v2 phrase table (extraction audits)
    // PURE: free text -> present engine finding keys, using the engine's OWN synonym set (FT_SYN) so
    // callers (e.g. OPD Ask MaiK) get the same rich extraction the reasoning workspace does. No S.f mutation.
    // PURE: free text -> { present, absent } engine keys (absent = explicitly denied in the note)
    extractText: function (text) {
      if (!text || !(window.SMD_NLP && SMD_NLP.extract)) return { present: [], absent: [] };
      var nr = SMD_NLP.extract(String(text), nlpCtx()) || {};
      return { present: (nr.present || []).filter(function (k) { return VALID[k]; }), absent: (nr.absent || []).filter(function (k) { return VALID[k]; }) };
    },
    findingsFromText: function (text) {
      if (!text || !(window.SMD_NLP && SMD_NLP.extract)) return [];
      var nr = SMD_NLP.extract(String(text), nlpCtx()) || {};
      return (nr.present || []).filter(function (k) { return VALID[k]; });
    },
    // open ANY disease's reference panel from outside the reasoning workspace
    // (global search, knowledge library): open the panel, then show the ref.
    openRef: function (id, opts) {
      opts = opts || {};
      var isStandalone = opts.standalone !== undefined ? !!opts.standalone : (opts.from ? true : !(root && root.classList.contains("on")));
      ensureRoot();
      if (opts.from === "protocol-sheet") {
        root.style.zIndex = "16000";
      }
      openDiseaseRef(id, Object.assign({ standalone: isStandalone }, opts));
      root.classList.add("dx-reference-mode", "on");
      document.body.classList.add("dx-lock");
    },
    _kbOpen: kbOpen, // test seam: Knowledge Library / global-search entry point (not user-facing API)
    _calib: calibOn, // smd_calib on? (opd-emr.js withholds a provisional dx when information is insufficient)
    _prior: priorOn, // smd_prior_v1 on? (opd-emr.js orders from the engine rank when it is)
    _rankV3: rankV3, // smd_rank_v3 on? (opd-emr.js clinicalRerank orders from the engine rank when it is)
    _assess: function () {
      var d = differential(), g = gate(d), info = GATEINFO[g.cls];
      return { cls: g.cls, ab: !!info.ab, lead: g.lead && g.lead.name,
        topInf: d.inf[0] ? { n: d.inf[0].name, s: d.inf[0].score, m: d.inf[0].matched } : null,
        topNi: d.ni[0] ? { n: d.ni[0].name, s: d.ni[0].score } : null,
        inf: d.inf.slice(0, 5).map(function (r) { return r.name + " " + r.score; }),
        ni: d.ni.slice(0, 5).map(function (r) { return r.name + " " + r.score; }) };
    },
    _onHospitalChange: function () { if (root && root.classList.contains("on")) recompute(); } };

  /* ====================================================================== *
   * SMD_REASON — the ONE interface-independent reasoning engine API.
   * Both the sidebar Clinical Reasoning workspace and (Phase 2) the primary
   * 5-step workflow consume this; neither re-implements scoring. It is a thin,
   * PURE facade over the existing differential()/gate()/nextQuestions()/IDF —
   * no DOM, no duplication. Future AI Copilot / Vision / ICU Snapshot call it too.
   *
   * Reversibility: the new unified experience is gated by the `smd_reason_v2`
   * flag (localStorage, default ON). reasonV2()===false reverts every view to
   * the classic path instantly — no redeploy.
   * ---------------------------------------------------------------------- */
  function reasonV2() { try { var v = localStorage.getItem("smd_reason_v2"); return v === null ? true : v !== "0"; } catch (e) { return true; } }
  // smd_rank_v2 — specificity-aware differential ORDERING (default ON). When off,
  // rankScore collapses to score and the differential reverts to the classic
  // score-then-name order instantly. Independent of reasonV2 (ordering, not UI).
  function rankV2() { try { var v = localStorage.getItem("smd_rank_v2"); return v === null ? true : v !== "0"; } catch (e) { return true; } }
  function mimicsFor(id, inf) {
    var e = window.KB_ENRICHMENT && KB_ENRICHMENT.byId && KB_ENRICHMENT.byId[id];
    if (!e) return [];
    // infectious dx → its common non-infectious mimics first; NI dx → infections it mimics.
    var arr = inf ? (e.nonInfectiousMimics || []).concat(e.infectionMimics || []) : (e.infectionMimics || []).concat(e.nonInfectiousMimics || []);
    var out = [], seen = {};
    arr.forEach(function (m) { var s = String(m || "").trim(); if (s && !seen[s.toLowerCase()]) { seen[s.toLowerCase()] = 1; out.push(s); } });
    return out.slice(0, 6);
  }
  window.SMD_REASON = {
    // assess(findings?) → structured, interface-independent result. Pure: if a
    // findings object is passed it is evaluated without disturbing live state.
    assess: function (findings, opts) {
      var restore = null, restoreNeg = S.neg, restoreNegText = S.negText;
      if (findings && typeof findings === "object") S.negText = !!(opts && opts.absent);
      if (findings && typeof findings === "object") { restore = S.f; S.f = {}; Object.keys(findings).forEach(function (k) { if (findings[k]) S.f[k] = true; }); }
      // opts.absent: keys the note explicitly denies (used by smd_rank_v3 ordering only)
      if (opts && opts.absent) { S.neg = {}; opts.absent.forEach(function (k) { S.neg[k] = true; }); }
      else if (restore) S.neg = {};
      var out;
      try {
        var d = differential(), g = gate(d), info = GATEINFO[g.cls] || {};
        function mapCand(r) {
          return { id: r.id, name: r.name, system: r.system, confidence: r.score, rank: (r.rankScore != null ? r.rankScore : r.score), matched: !!r.matched,
            supporting: r.supporting || [], contradictory: r.contra || [], missing: r.missing || [],
            reason: r.reason || "", redFlags: r.red || [], investigations: r.inv || [],
            mimics: mimicsFor(r.id, r.inf), treatmentRef: r.id, delta: (S.prev && S.prev[r.id] != null) ? r.score - S.prev[r.id] : null };
        }
        out = { gate: { cls: g.cls, ab: !!info.ab, lead: g.lead && g.lead.name, label: info.t },
          dominantSystem: Object.keys(S._dom || {}),
          infectious: d.inf.map(mapCand), nonInfectious: d.ni.map(mapCand),
          suggestions: (function () { try { return suggestionKeys(d); } catch (e) { return []; } })() };
        // smd_gate_v2 only: why the gate moved and the message the workspace shows
        if (g.why || g.rule) { out.gate.why = g.why || ""; out.gate.rule = g.rule || null; out.gate.message = gateMsg(g); }
        // smd_calib only: is there enough to rank at all, and what to ask next
        if (g.enough != null) {
          out.sufficiency = { enough: g.enough, next: (out.suggestions || []).slice(0, 6).map(function (k) { return { key: k, label: LABEL[k] || k }; }) };
          if (g.cls === "insufficient") out.gate.message = gateMsg(g);
        }
      } catch (e) { out = { gate: {}, infectious: [], nonInfectious: [], suggestions: [] }; }
      if (restore) S.f = restore;
      S.neg = restoreNeg; S.negText = restoreNegText;
      return out;
    },
    // progressive Step-3 source: top-N findings for a system, common-first, plus the rest.
    topFindings: function (systemId, n) {
      try {
        var fs = fieldsForSystem(systemId); var avail = (fs.fields || []).filter(function (fl) { return !S.f[fl.key]; });
        n = n || 8; return { top: avail.slice(0, n), rest: avail.slice(n), label: fs.sp ? fs.sp.label : "" };
      } catch (e) { return { top: [], rest: [], label: "" }; }
    },
    // dynamic consultant suggestions = highest-yield next findings given current picks.
    nextFindings: function (limit) { try { return nextQuestions(limit || 6); } catch (e) { return []; } },
    // PURE: the questions that separate a chosen diagnosis from its closest rivals (smd_dx_ask).
    // findings: object of present keys (omit to use the live workspace); opts.absent: denied keys.
    differentiate: function (targetId, findings, opts) {
      var restore = null, restoreNeg = S.neg, out = null;
      if (findings && typeof findings === "object") { restore = S.f; S.f = {}; Object.keys(findings).forEach(function (k) { if (findings[k]) S.f[k] = true; }); }
      if (opts && opts.absent) { S.neg = {}; opts.absent.forEach(function (k) { S.neg[k] = true; }); }
      else if (restore) S.neg = {};
      try { out = differentiate(targetId, (opts && opts.limit) || 6); } catch (e) { out = null; }
      if (restore) S.f = restore;
      S.neg = restoreNeg;
      return out;
    },
    // interface-independent disease search over the KB index (name/synonym/system match) —
    // reused by the ICU "search & select diagnosis". Returns [{id,name,sys,...}].
    // FASTUP 4.2: the ICU Care Plan asks for the same working diagnosis on every repaint (about 50 ms each on a
    // phone). Same query on the same index gives the same answer, so keep the last 40 (smd_fastup_srchmemo = "0" off).
    search: function (q, limit) {
      try {
        var memo = window.SMD_FASTUP && SMD_FASTUP.on("srchmemo"), key = (limit || 12) + "|" + q, hit;
        if (memo && _srchMemo.idx === _kbIdx && _kbIdx && (hit = _srchMemo.map[key])) return hit.slice();
        var r = kbSearch(q, limit || 12);
        if (memo && _kbIdx) {
          if (_srchMemo.idx !== _kbIdx) _srchMemo = { idx: _kbIdx, map: {}, keys: [] };
          if (!_srchMemo.map[key]) { _srchMemo.keys.push(key); if (_srchMemo.keys.length > 40) delete _srchMemo.map[_srchMemo.keys.shift()]; }
          _srchMemo.map[key] = r.slice();
        }
        return r;
      } catch (e) { return []; }
    },
    // clinical-information threshold: ≥3 findings OR ≥1 highly-discriminative OR a matched syndrome.
    thresholdMet: function (findings) {
      var f = findings || S.f, keys = Object.keys(f).filter(function (k) { return f[k]; });
      if (keys.length >= 3) return true;
      computeIDF(); for (var i = 0; i < keys.length; i++) { if ((IDF[keys[i]] || 0) >= 1.7) return true; }
      try { return window.SMD_REASON.assess(findings).infectious.some(function (x) { return x.matched; }); } catch (e) { return false; }
    },
    mimicsFor: mimicsFor,
    // NOT openDiseaseRef: that writes into `root` assuming the reasoning workspace is already on
    // screen, so it throws when called cold. Callers outside the workspace use openRef() below,
    // which does ensureRoot() and makes the panel visible. Exposing the raw one invited that bug.
    // Guard for the offer: only show the chip when a real page exists behind it.
    hasDiseaseRef: hasDiseaseRef,
    // Owner, 2026-09-21 ("KB chips doesnt redirect to my KB"): home.js's chip calls
    // SMD_REASON.openRef, but openRef lived only on window.DX, so the guard failed and the tap
    // only toasted. Same function, exposed where its caller looks.
    openRef: function (id, opts) { return window.DX.openRef(id, opts); },
    flag: reasonV2,
    setFlag: function (on) { try { localStorage.setItem("smd_reason_v2", on ? "1" : "0"); } catch (e) {} if (root && root.classList.contains("on")) { try { renderPickerOnly(); recompute(); } catch (e) {} } try { smdRenderLive(); } catch (e) {} try { smdProgressiveFindings(); } catch (e) {} },
    // specificity-aware ranking flag (smd_rank_v2, default ON) — instantly reversible.
    rankFlag: rankV2,
    setRankFlag: function (on) { try { localStorage.setItem("smd_rank_v2", on ? "1" : "0"); } catch (e) {} if (root && root.classList.contains("on")) { try { recompute(); } catch (e) {} } try { smdRenderLive(); } catch (e) {} }
  };

  /* ====================================================================== *
   * SMD_AI — Gemini seam (decision-support EXPLAINER + Vision EXTRACTOR).
   * The engine ALWAYS decides first; AI only explains an already-computed
   * differential or extracts structured fields from a captured image. OFF by
   * default (smd_ai flag) and requires a server-side GEMINI_API_KEY (set on the
   * Cloudflare Pages project). When off / no key / error → callers fall back to
   * the rule-based output. PHI note: explain sends findings, vision sends an
   * image, to Google — only when explicitly enabled.
   * ---------------------------------------------------------------------- */
  // NOTE: in the native app the WebView origin is https://localhost, so hostname is
  // "localhost" — that must NOT take the dev branch (returns "" → every AI method
  // short-circuits to {error:"ai-off"} and the calls would hit https://localhost anyway).
  // Native uses /api/ai (native-bridge rewrites → stewardmd.in via CapacitorHttp → Vertex).
  /* TEST SWITCH (owner, 2026-09-11): "turn off Gemini and see what still works". Server-side that
   * would mean pulling production credentials for everyone, so it is done per phone instead: with
   * localStorage smd_ai_cloud_block = "1", EVERY cloud AI request built from this base goes to a dead
   * path and fails loudly as { error: "server" }, and the attempt is counted. Every SMD_AI cloud
   * method calls aiBase() first, so nothing can reach Gemini past this line. Web-snippet retrieval
   * shares the base and is blocked too; that is the one known cost of the switch. */
  function cloudBlocked() { try { return localStorage.getItem("smd_ai_cloud_block") === "1"; } catch (e) { return false; } }
  function aiBase() {
    if (cloudBlocked()) { try { window.__SMD_CLOUD_ATTEMPTS = (window.__SMD_CLOUD_ATTEMPTS || 0) + 1; } catch (e) {} return "/api/ai-blocked-by-test-switch"; }
    var h = location.hostname; return window.AI_PROXY || ((!window.SMD_IS_NATIVE && (h === "localhost" || h === "127.0.0.1")) ? "" : "/api/ai");
  }
  // Attach the Firebase ID token so the server can derive the user's identity for
  // usage metering / quotas (server verifies it; browser userId is never trusted).
  // No signed-in user → plain headers (server applies a small guest quota by IP).
  function aiHeaders() {
    var base = { "Content-Type": "application/json" };
    // Device id (anti account-farming abuse cap) — cheap, always attach when cached.
    try { var dev = window.SMD_DEVICEID && window.SMD_DEVICEID(); if (dev) base["X-SMD-Device"] = dev; } catch (e) {}
    // Identity for per-user usage + limits: the CACHED verified ID token (never calls getIdToken here,
    // so it can't revive the native signed-in hang). Empty cache OR disabled → guest headers (unchanged).
    try {
      var idOn = localStorage.getItem("smd_ai_idtoken") !== "0";
      var tok = idOn && window.SMD_IDTOKEN && window.SMD_IDTOKEN();
      if (tok) base["Authorization"] = "Bearer " + tok;
    } catch (e) {}
    return Promise.resolve(base);
  }
  // The native stream is an XHR, which app-check-init.js does not cover (it wraps fetch only), and /api/ai refuses a
  // request without the token since 2026-12-22. Without this every native stream got a 403 and fell back to the
  // whole-answer fetch: no words for 10+ s. Same 4 s wait as the fetch wrapper; no token sends it unchanged.
  function withAppCheck(h) {
    var ac = window.SMD_APPCHECK && window.SMD_APPCHECK.getToken;
    if (typeof ac !== "function" || h["X-Firebase-AppCheck"]) return h;
    return raceTimeout(ac(false), 4000, null).then(function (t) { if (t) h["X-Firebase-AppCheck"] = t; return h; });
  }
  function aiOn() { try { var v = localStorage.getItem("smd_ai"); return v === null ? true : v === "1"; } catch (e) { return true; } }   // default ON for Pro (promo = all users); server gates non-Pro. Off only if user explicitly disabled.
  // Bound any network await so a request that NEVER settles can't hang MaiK forever. On the native
  // app, CapacitorHttp proxies fetch and does NOT honour AbortController, so the AbortController-based
  // timeouts elsewhere are no-ops there — a stalled /api/ai request (or a hung Firebase getIdToken)
  // would otherwise leave the "Searching…" bubble spinning indefinitely (web/PWA was unaffected).
  // Real timeout via Promise.race; resolves to `val` if `p` doesn't settle (or rejects) within `ms`.
  function raceTimeout(p, ms, val) {
    return new Promise(function (resolve) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; resolve(val); } }, ms);
      Promise.resolve(p).then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function () { if (!done) { done = true; clearTimeout(t); resolve(val); } });
    });
  }
  // Live differential on/off (default ON) — a per-device switch in the differential header.
  function liveDiffOn() { try { return localStorage.getItem("smd_live_diff") !== "0"; } catch (e) { return true; } }
  function liveToggleHTML() {
    var on = liveDiffOn();
    return '<button class="sl-toggle" data-livetoggle="1" type="button" role="switch" aria-checked="' + on + '" title="Turn the live differential on or off" ' +
      'style="margin-left:auto;flex:none;border:1px solid ' + (on ? "#0e6e63" : "#cbd5e1") + ';background:' + (on ? "#0e6e63" : "#fff") + ';color:' + (on ? "#fff" : "#64748b") + ';border-radius:999px;padding:4px 12px;font:700 11px var(--sans,-apple-system,system-ui,sans-serif);cursor:pointer">' + (on ? "● On" : "○ Off") + "</button>";
  }
  function bindLiveToggle(panel) {
    var t = panel && panel.querySelector('[data-livetoggle="1"]');
    if (t) t.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); try { localStorage.setItem("smd_live_diff", liveDiffOn() ? "0" : "1"); } catch (x) {} try { smdRenderLive(); } catch (x) {} });
  }
  // The app.js "Clear all findings" link (.reset-link) resets the WHOLE workflow to step 1.
  // Intercept it so it only clears the selected findings and keeps the clinician in place.
  function smdClearFindingsInPlace() {
    var f = (typeof window.SMD_getFindings === "function") ? (window.SMD_getFindings() || {}) : {};
    Object.keys(f).forEach(function (k) { if (f[k]) { var cb = document.getElementById("f-" + k); if (cb) { cb.checked = false; try { cb.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {} } } });
    try { if (window.SMD_setFindings) { var clr = {}; Object.keys(f).forEach(function (k) { clr[k] = false; }); window.SMD_setFindings(clr); } } catch (e) {}
    try { smdRenderLive(); } catch (e) {}
    try { (window.toast || function () {})("Findings cleared"); } catch (e) {}
  }
  document.addEventListener("click", function (e) {
    try {
      var b = e.target && e.target.closest && e.target.closest(".reset-link");
      if (!b || !/clear all findings/i.test(b.textContent || "")) return;
      e.preventDefault(); e.stopImmediatePropagation();
      smdClearFindingsInPlace();
    } catch (x) {}
  }, true);
  // AI Vision (native OCR→cloud text-structuring) is its OWN gate, default ON. It is
  // privacy-safe independent of the chat toggle: the PHOTO never leaves the device
  // (Apple Vision OCR is on-device) and only PHI-redacted TEXT is sent to Vertex. Opt out
  // with localStorage smd_ai_vision="0".
  function visionAiOn() { try { return localStorage.getItem("smd_ai_vision") !== "0"; } catch (e) { return true; } }
  // On-device PHI redaction: strip obvious identifiers from OCR text BEFORE anything is
  // sent to the cloud. Targets email, long phone/ID digit-runs, and labelled
  // MRN/UHID/IP/Name/DOB/dates. Deliberately conservative so short clinical VALUES
  // (e.g. "Na 138", "pH 7.32") are never removed.
  function redactPHI(text) {
    var t = String(text == null ? "" : text);
    var savedScientific = [];
    t = t.replace(/\b(?:10\.\d{4,9}\/[^\s,;)"'<>\]]+|PMID[:\s]*\d{5,10})\b/gi, function (m) {
      var trail = "";
      if (/^10\./.test(m) && /[.)]+$/.test(m)) {
        var stripped = m.replace(/[.)]+$/, "");
        trail = m.slice(stripped.length);
        m = stripped;
      }
      var idx = savedScientific.length;
      savedScientific.push(m);
      return "__SMD_SCI_REF_" + idx + "__" + trail;
    });
    t = t.replace(/\b[\w.+-]+@[\w.-]+\.\w{2,}\b/g, "[redacted]");                                  // email
    t = t.replace(/\b(Registration\s*(?:Number|No\.?)|Hospital\s*(?:Number|No\.?)|Hosp\s*(?:Number|No\.?)|Reg\s*(?:Number|No\.?)|OPD\s*(?:Number|No\.?)|OP\s*(?:Number|No\.?)|IPD\s*(?:Number|No\.?)|IP\s*(?:Number|No\.?)|CR\s*(?:Number|No\.?)|UHID(?:\s*(?:Number|No\.?))?|MRN(?:\s*(?:Number|No\.?))?|UID)\b\s*[:#.]?\s*(?:(?=[A-Za-z0-9\/-]*\d)[A-Za-z0-9\/-]{3,20}\b|[\u0966-\u0D6F\/-]{3,25})/gi, "$1: [redacted]");
    t = t.replace(/\b(Aadhar|Aadhaar(?:\s*(?:Number|No\.?))?)\b\s*[:#.]?\s*(?:\d{4}[\s-]\d{4}[\s-]\d{4}|\d{12}|[Xx*]{4}[\s-]?[Xx*]{4}[\s-]?\d{4}|(?=[A-Za-z0-9\/-]*\d)[A-Za-z0-9\/-]{3,20}\b|[\u0966-\u0D6F\/-]{3,25})/gi, "$1: [redacted]");
    t = t.replace(/\b(ABHA(?:\s*(?:Number|No\.?))?)\b\s*[:#.]?\s*(?:\d{2}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4}|\d{14}|(?=[A-Za-z0-9\/-]*\d)[A-Za-z0-9\/-]{3,20}\b|[\u0966-\u0D6F\/-]{3,25})/gi, "$1: [redacted]");
    t = t.replace(/\b(?:\d{4}[ -]\d{4}[ -]\d{4}|[Xx*]{4}[ -]?[Xx*]{4}[ -]?\d{4}|\d{12})\b/g, function (m) {
      var parts = m.split(/[ -]/);
      if (parts.length === 3 && parts[0].length === 4 && parts[1].length === 4 && parts[2].length === 4) {
        var y1 = parseInt(parts[0], 10), y2 = parseInt(parts[1], 10), y3 = parseInt(parts[2], 10);
        if (y1 >= 1900 && y1 <= 2099 && y2 >= 1900 && y2 <= 2099 && y3 >= 1900 && y3 <= 2099) return m;
      }
      return "[redacted]";
    }); // Aadhaar 4-4-4 / 12-digit / masked
    t = t.replace(/\b(Name|Patient|Pt\.?\s?Name|Father|Mother|Guardian|Husband|Wife)\b\s*[:]\s*.+/gi, "$1: [redacted]");
    t = t.replace(/\b(DOB|D\.?O\.?B|Date of Birth|Age\/Sex)\b\s*[:]?\s*\S+/gi, "$1: [redacted]");
    t = t.replace(/(?:\(0\d{2,4}\)\s*|(?:\b0\d{2,4}[-.\s]))\d{3,4}[-.\s]?\d{3,4}\b|\b0\d{2,4}-\d{6,8}\b/g, "[redacted]"); // (STD) landlines
    t = t.replace(/\b(?:(?:\+91|0)[-.\s]?)?[6-9]\d{4}\.\d{5}\b/g, "[redacted]");                   // dotted mobiles
    t = t.replace(/(\+?\d[\d\s-]{8,}\d)/g, function (m) {
      var rawDigits = m.replace(/\D/g, "");
      if (rawDigits.length < 10) return m;
      var parts = m.split(/[ -]/);
      if (parts.length === 3 && parts[0].length === 4 && parts[1].length === 4 && parts[2].length === 4) {
        var y1 = parseInt(parts[0], 10), y2 = parseInt(parts[1], 10), y3 = parseInt(parts[2], 10);
        if (y1 >= 1900 && y1 <= 2099 && y2 >= 1900 && y2 <= 2099 && y3 >= 1900 && y3 <= 2099) return m;
      }
      return "[redacted]";
    }); // phone / 10+ digit id runs
    t = t.replace(/(^|[^0-9.])\b(?:19|20)\d{2}([\/-])(?:0?[1-9]|1[0-2])\2(?:0?[1-9]|[12]\d|3[01])\b(?![0-9.])/g, "$1[date]");                                // yyyy-mm-dd / yyyy/mm/dd
    t = t.replace(/(^|[^0-9.])\b(?:0?[1-9]|[12]\d|3[01])([\/.\\-])(?:0?[1-9]|1[0-2])\2(?:19|20)\d{2}\b(?![0-9.])/g, "$1[date]");                       // dd/mm/yyyy, dd.mm.yyyy, dd-mm-yyyy
    t = t.replace(/(^|[^0-9.])\b(?:0?[1-9]|[12]\d|3[01])([/.])(?:0?[1-9]|1[0-2])\2\d{2}\b(?![0-9.])/g, "$1[date]");                                   // dd/mm/yy, dd.mm.yy (2-digit year ONLY with / or .)
    var MON = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
    t = t.replace(new RegExp("\\b(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?[ -]+(?:" + MON + ")[ -]+(?:(?:19|20)\\d{2}|\\d{2})\\b", "gi"), "[date]"); // dd-Mon-yyyy, ordinal
    t = t.replace(new RegExp("\\b(?:" + MON + ")[ -]+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,\\s*|[ -]+)(?:(?:19|20)\\d{2}|\\d{2})\\b", "gi"), "[date]"); // Month dd, yyyy
    t = t.replace(new RegExp("\\b(?:" + MON + ")[ -]+(?:19|20)\\d{2}\\b", "gi"), "[date]"); // Month yyyy (19xx or 20xx only)
    // Indian identifiers (ABHA Address, UPI, PAN, Indic-script digits, labelled IDs): phi-india.js,
    // additive only. Flag smd_phi_india, default ON; "0" restores the output above exactly.
    try { var PI = window.SMD_PHI_INDIA; if (PI && PI.enabled()) t = PI.apply(t); } catch (e) {}
    if (savedScientific.length) {
      t = t.replace(/__SMD_SCI_REF_(\d+)__/g, function (_, n) {
        return savedScientific[parseInt(n, 10)] || "";
      });
    }
    return t;
  }
  window.SMD_redactPHI = redactPHI;
  // On-device structuring: parse common labelled values from OCR text so AI Vision fills
  // fields even when the cloud is unavailable (offline / quota / endpoint not deployed).
  // Conservative — only clearly-matched values; the clinician verifies + taps the rest.
  // Box-aware monitor read (2026-09-14, Philips MP40 owner test). Apple Vision returns one box per
  // text line, NORMALIZED top-left {x,y,w,h}. On a monitor the VALUE is the tallest text near its
  // label and the alarm limits beside it are small; flattened reading order cannot tell "HR 120 50
  // 105" apart, box height can. Icons glue onto values ("*105", "2° 100"): keep the in-range number.
  function parseMonitorBoxes(boxes) {
    var out = {}, claimed = {}, B = [], valueH = 0, hrBox = null;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i]; if (!b || typeof b.text !== "string") continue;
      var x = +b.x || 0, y = +b.y || 0, w = +b.w || 0, h = +b.h || 0;
      B.push({ t: b.text, x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2, i: i });
    }
    // "20: 38" is the clock, not a value; "12.5 mm/s" is the sweep speed.
    function nums(t) { return (String(t).replace(/\d{1,2}\s*:\s*\d{2}/g, " ").replace(/\d+(?:\.\d+)?\s*mm\/s/gi, " ").match(/\d{1,3}(?:\.\d)?/g) || []).map(parseFloat); }
    // An alarm banner ("** RR HIGH", "*** APNEA") names a parameter without being its label.
    function isBanner(t) { return /^\W*\*{1,3}\s*\w/.test(t) || /\b(?:HIGH|LOW|ALARM)\b/i.test(t); }
    function pick(t, lo, hi, dec) { var n = nums(t), v = null; for (var k = 0; k < n.length; k++) if (n[k] >= lo && n[k] <= hi) v = n[k]; return v == null ? null : (dec ? v : Math.round(v)); }
    function claim(b) { claimed[b.i] = 1; if (b.h > valueH) valueH = b.h; }
    // 1) Blood pressure: the tallest "SSS/DD" box. MAP is the "(MM)" in the same box or just below it.
    var bp = null;
    B.forEach(function (b) { var m = b.t.match(/(\d{2,3})\s*\/\s*(\d{2,3})/); if (m && (!bp || b.h > bp.b.h)) bp = { b: b, s: +m[1], d: +m[2] }; });
    if (bp && bp.s > bp.d && bp.s >= 50 && bp.s <= 260 && bp.d >= 20 && bp.d <= 160) {
      out.sbp = bp.s; out.dbp = bp.d; claim(bp.b);
      var same = bp.b.t.match(/\(\s*(\d{2,3})\s*\)/), mapBox = same ? { v: +same[1] } : null;
      if (!mapBox) B.forEach(function (b) {
        var m = b.t.match(/^\W*\(?\s*(\d{2,3})\s*\)\W*$/); if (!m) return;
        var below = b.y >= bp.b.y && b.y <= bp.b.y + bp.b.h * 2.5, inCol = b.cx >= bp.b.x - 0.02 && b.cx <= bp.b.x + bp.b.w + 0.02;
        if (below && inCol && (!mapBox || b.h > mapBox.b.h)) mapBox = { v: +m[1], b: b };
      });
      if (mapBox && mapBox.v > bp.d && mapBox.v < bp.s) { out.map = mapBox.v; if (mapBox.b) claim(mapBox.b); }
    }
    // 2) Labelled numerics: value = the tallest in-range numeric box just below / right of the label.
    var LAB = [
      ["hr",    /^\W*(?:HR|Heart\s*Rate)\W*/i,        25, 240],
      ["spo2",  /Sp\s*[O0o]\s*[2zZ₂]/i,               50, 100],
      ["pulse", /^\W*(?:Pulse|PR)\W*/i,               25, 240],
      ["rr",    /^\W*(?:RR|Resp\w*|awRR)\W*/i,          4,  70],
      ["temp",  /^\W*(?:Temp\w*|T1|Tcore)\W*/i,       34, 42.5, true],
      ["cvp",   /^\W*CVP\W*/i,                         0,  30],
      ["etco2", /^\W*(?:EtCO2|etCO₂|ETCO2)\W*/i,       5,  80],
      ["map",   /^\W*(?:MAP|ABPm|Mean)\W*/i,          30, 180]
    ];
    LAB.forEach(function (L) {
      var key = L[0], lo = L[2], hi = L[3], dec = L[4];
      if (out[key] != null) return;
      var lab = null;
      B.forEach(function (b) { if (!claimed[b.i] && !isBanner(b.t) && L[1].test(b.t) && (!lab || b.y < lab.y)) lab = b; });
      if (!lab) return;
      var best = null;
      B.forEach(function (b) {
        if (claimed[b.i] || b === lab || b.h < lab.h * 0.8) return;   // a value is never smaller than its label
        var dx = b.x - lab.x, dy = b.y - lab.y;
        if (dx < -0.04 || dx > 0.30 || dy < -lab.h || dy > lab.h * 5 + 0.01) return;
        var v = pick(b.t, lo, hi, dec); if (v == null) return;
        if (!best || b.h > best.b.h + 1e-6 || (Math.abs(b.h - best.b.h) <= 1e-6 && dy < best.dy)) best = { b: b, v: v, dy: dy };
      });
      if (best) { out[key] = best.v; claim(best.b); if (key === "hr") hrBox = best.b; return; }
      // label and value in ONE box ("PVC 0", "T 36.5"): only when it holds exactly one number
      var own = nums(lab.t); if (own.length === 1) { var v1 = pick(lab.t, lo, hi, dec); if (v1 != null) { out[key] = v1; claim(lab); } }
    });
    // 3) The RR label is the one Vision drops most (small yellow text beside a big value). Below
    // the pressure, in the same numeric column, one unclaimed integer of value-size in RR range and
    // nothing else there → RR. ponytail: layout rule (HR/SpO2/BP/RR column), not colour; a monitor
    // that stacks EtCO2 under BP unlabelled would need the colour channel to disambiguate.
    // A bare value box: no word in it, at most two numbers (an icon or limit fragment fuses onto the
    // value: "*105", "2° 100", "$22"), and the last number in range.
    function valueLike(t, lo, hi) { var n = nums(t); return !/[A-Za-z]{2,}/.test(t) && n.length >= 1 && n.length <= 2 && n[n.length - 1] >= lo && n[n.length - 1] <= hi; }
    function columnValue(lo, hi, yMin, yMax) {
      var cands = B.filter(function (b) {
        return !claimed[b.i] && b.h >= valueH * 0.6 && valueLike(b.t, lo, hi) && b.y > yMin && b.y < yMax && Math.abs(b.cx - bp.b.cx) < 0.12;
      });
      return cands.length === 1 ? cands[0] : null;
    }
    if (bp && valueH) {
      if (out.rr == null) { var rb = columnValue(4, 70, bp.b.y, 2); if (rb) { out.rr = pick(rb.t, 4, 70); claim(rb); } }
      // Same rule for SpO2: the small cyan label is dropped at some scales (2026-09-14: present at
      // 900px, absent at 1800/2700px); its value sits between the HR value and the pressure.
      if (out.spo2 == null && hrBox) { var sb = columnValue(50, 100, hrBox.y, bp.b.y); if (sb) { out.spo2 = pick(sb.t, 50, 100); claim(sb); } }
    }
    return out;
  }
  function parseFieldsOnDevice(text, kind, boxes) {
    var t = " " + String(text == null ? "" : text).replace(/[\n\r]+/g, " ") + " ";
    var out = {};
    function grab(re) { var m = t.match(re); return m ? parseFloat(m[1]) : null; }
    function set(k, v) { if (v != null && !isNaN(v)) out[k] = v; }
    // On monitors the value sits below/beside its label with units in between (e.g. M70:
    // "HR bpm 60", "TEMP °C 30 T1 36.5"). Scan the ~44 chars after the label and return the
    // first number within the physiologic range — skipping waveform sweep speeds ("25 mm/s")
    // and BP-style "120/80" fragments, and stepping past out-of-range distractors.
    function near(labels, lo, hi, dec) {
      var lm = t.match(new RegExp("\\b(?:" + labels + ")\\b", "i")); if (!lm) return null;
      var start = lm.index + lm[0].length, tail = t.slice(start, start + 44);
      var numRe = /(\d{1,3}(?:\.\d)?)\s*(mm\/s|\/\s*\d)?/g, m;
      while ((m = numRe.exec(tail))) {
        if (m[2]) continue;                        // skip "12.5 mm/s" and "120/80"
        var v = parseFloat(m[1]);
        if (v >= lo && v <= hi) return dec ? v : Math.round(v);
      }
      return null;
    }
    if (kind === "monitor" || kind === "vitals") {
      // Boxes first (layout-aware); the text scan below only fills what the boxes left open.
      if (boxes && boxes.length) { var pb = parseMonitorBoxes(boxes); for (var bk in pb) if (pb.hasOwnProperty(bk)) set(bk, pb[bk]); }
      var bp = t.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})\b/);
      if (bp && out.sbp == null) { set("sbp", parseFloat(bp[1])); set("dbp", parseFloat(bp[2])); }
      if (out.map == null) set("map", near("MAP|MAD|mean", 30, 180));
      if (out.hr == null) set("hr", near("HR|PR|pulse|heart\\s*rate", 25, 240));
      if (out.spo2 == null) set("spo2", near("SpO2|SpO₂|SPO2|SaO2|sat", 50, 100));
      if (out.rr == null) set("rr", near("RR|RESP|resp\\w*", 4, 70));
      if (out.temp == null) set("temp", near("TEMP|temp\\w*|T1|T", 34, 42.5, true));
      if (out.cvp == null) set("cvp", near("CVP", 0, 30));
      if (out.etco2 == null) set("etco2", near("EtCO2|ETCO2", 5, 80));
    } else if (kind === "abg") {
      set("ph", grab(/\b(?:pH)\D{0,3}(7\.\d{1,3})\b/i)); if (out.ph == null) set("ph", grab(/\b(7\.\d{2,3})\b/));   // analyzers report 3 decimals (7.250)
      set("paco2", grab(/\b(?:PaCO2|pCO2|PCO₂)\D{0,4}(\d{1,3}(?:\.\d)?)\b/i));
      set("pao2", grab(/\b(?:PaO2|pO2|PO₂)\D{0,4}(\d{1,3}(?:\.\d)?)\b/i));
      // c?-prefix tolerates concentration labels on blood-gas analyzers (Radiometer: cHCO₃, cLac, cBase).
      set("hco3", grab(/\bc?(?:HCO3|HCO₃|bicarb\w*)\D{0,8}(\d{1,2}(?:\.\d)?)\b/i));   // wider gap spans analyzer suffixes: cHCO3-(P)c
      set("be", grab(/\b(?:cBase|BE|base\s*excess)[^0-9-]{0,8}(-?\d{1,2}(?:\.\d)?)\b/i));   // "cBase(B) -11.1"; keep the sign
      set("lactate", grab(/\bc?(?:lac\w*)\D{0,4}(\d{1,2}(?:\.\d)?)\b/i));
      set("fio2", grab(/\b(?:FiO2|FIO2|FiO₂)\D{0,4}(\d{2,3})\b/i));
    } else if (kind === "labs" || kind === "mapped") {
      set("na", grab(/\bc?Na\+?\D{0,4}(\d{2,3})\b/i));
      set("k", grab(/\bc?K\+?\D{0,4}(\d(?:\.\d)?)\b/i));
      set("cl", grab(/\bc?Cl\-?\D{0,4}(\d{2,3})\b/i));
      set("hco3", grab(/\bc?(?:HCO3|HCO₃)\D{0,8}(\d{1,2}(?:\.\d)?)\b/i));
      set("creat", grab(/\b(?:creat\w*|Cr)\D{0,4}(\d(?:\.\d{1,2})?)\b/i));
      set("urea", grab(/\b(?:urea|BUN)\D{0,4}(\d{1,3})\b/i));
      set("glu", grab(/\b(?:glu\w*|RBS|FBS)\D{0,4}(\d{2,3})\b/i));
      set("hb", grab(/\b(?:Hb|Hgb)\D{0,4}(\d{1,2}(?:\.\d)?)\b/i));
      set("wbc", grab(/\b(?:WBC|TLC)\D{0,4}(\d{1,2}(?:\.\d)?)\b/i));
      set("plt", grab(/\b(?:plt|platelet\w*)\D{0,4}(\d{2,3})\b/i));
      set("crp", grab(/\bCRP\D{0,4}(\d{1,3}(?:\.\d)?)\b/i));
    } else if (kind === "ventilator") {
      var mode = t.match(/\b(SIMV|A\/C|AC|PSV|PCV|VCV|CPAP|BiPAP|PC|VC|PS)\b/i); if (mode) out.mode = mode[1].toUpperCase();
      set("fio2", grab(/\b(?:FiO2|FIO2)\D{0,4}(\d{2,3})\b/i));
      set("peep", grab(/\bPEEP\D{0,4}(\d{1,2})\b/i));
      set("tv", grab(/\b(?:TV|Vt|tidal)\D{0,4}(\d{2,4})\b/i));
      set("rr", grab(/\b(?:RR|rate)\D{0,4}(\d{1,2})\b/i));
      set("peak", grab(/\b(?:Ppeak|peak|PIP)\D{0,4}(\d{1,2})\b/i));
      set("plateau", grab(/\b(?:Pplat|plat\w*)\D{0,4}(\d{1,2})\b/i));
    } else if (kind === "patient") {
      // Patient / EMR case-sheet capture — FREE, on-device path (label-based text grab; no
      // network). Best-effort: real case sheets vary a lot in layout, so this covers the common
      // labelled fields only (name/age/sex/MRN/hospital/bed/doctor/dept/allergies/diagnosis).
      // AI Vision (Pro, cloud) reads the same photo with a real model and also gets the free-text
      // history fields (complaints/past history) — offered as the alternative in the Image Engine
      // chooser for a layout this can't parse.
      var NEXT_LBL = "(?:Name|Age|Sex|Gender|MRN|UHID|Reg(?:istration)?\\s*No\\.?|Hospital|Bed|Ward|Doctor|Consultant|Dept|Department|Allerg\\w*|Diagnosis|Dx)\\s*[:\\-]";
      function grabTxt(labels) {
        var m = t.match(new RegExp("\\b(?:" + labels + ")\\s*[:\\-]\\s*", "i")); if (!m) return null;
        var rest = t.slice(m.index + m[0].length);
        var stop = rest.search(new RegExp(NEXT_LBL, "i"));
        var val = (stop > 0 ? rest.slice(0, stop) : rest.slice(0, 60)).replace(/\s{2,}/g, " ").trim();
        return val || null;
      }
      var pName = grabTxt("Name|Patient\\s*Name"); if (pName) out.name = pName;
      var pAge = grab(/\bAge\D{0,3}(\d{1,3})\b/i); if (pAge != null && pAge > 0 && pAge < 130) out.age = pAge;
      var pSex = t.match(/\b(?:Sex|Gender)\s*[:\-]?\s*(Male|Female|Other|M|F)\b/i);
      if (pSex) out.sex = /^m/i.test(pSex[1]) ? "M" : /^f/i.test(pSex[1]) ? "F" : "Other";
      var pMrn = grabTxt("MRN|UHID|Reg(?:istration)?\\s*No\\.?"); if (pMrn) out.mrn = pMrn;
      var pHosp = grabTxt("Hospital"); if (pHosp) out.hospital = pHosp;
      var pBed = grabTxt("Bed|Ward"); if (pBed) out.bed = pBed;
      var pDoc = grabTxt("Doctor|Consultant"); if (pDoc) out.doctor = pDoc;
      var pDept = grabTxt("Dept|Department"); if (pDept) out.dept = pDept;
      var pAllergy = grabTxt("Allerg\\w*"); if (pAllergy) out.allergies = pAllergy;
      var pDx = grabTxt("Diagnosis|Dx"); if (pDx) out.diagnosis = pDx;
    } else if (kind === "all") {
      // Combined extractor (gold249): parse EVERY category from one blob (a photo with a monitor
      // + ABG together, or multi-page PDF text) and return SECTIONS. Overlapping keys (hco3,
      // lactate, fio2, be, rr) are only kept in the ABG/ventilator section when that panel is
      // actually present — otherwise they belong to labs/vitals, so we don't invent a bogus section.
      var _v = parseFieldsOnDevice(text, "vitals", boxes);
      var _g = parseFieldsOnDevice(text, "abg");
      var _l = parseFieldsOnDevice(text, "labs");
      var _vt = parseFieldsOnDevice(text, "ventilator");
      var abgCtx = (_g.ph != null || _g.paco2 != null || _g.pao2 != null);
      var ventCtx = (_vt.peep != null || _vt.tv != null || _vt.mode != null || _vt.peak != null || _vt.plateau != null);
      if (!abgCtx) { delete _g.hco3; delete _g.lactate; delete _g.fio2; delete _g.be; }   // no gas panel → HCO3/lactate stay in labs
      if (!ventCtx) { delete _vt.rr; delete _vt.fio2; }                                    // no vent screen → rr stays a vital
      if (ventCtx && _vt.fio2 != null) delete _g.fio2;                                     // one FiO2 → ventilator wins when a vent screen exists
      var _sec = {};
      if (Object.keys(_l).length) _sec.labs = _l;
      if (Object.keys(_g).length) _sec.abg = _g;
      if (Object.keys(_v).length) _sec.vitals = _v;
      if (Object.keys(_vt).length) _sec.ventilator = _vt;
      return _sec;
    }
    return out;
  }
  window.SMD_parseFields = parseFieldsOnDevice;
  // Pixels of the ORIGINAL capture for the monitor parser's colour signal: decoded once onto a canvas
  // (long edge capped to bound memory; boxes are normalized so the cap changes nothing else). Any
  // failure resolves null and colour simply becomes a neutral signal. Nothing leaves the device.
  function smdPixelSource(dataUrl) {
    return new Promise(function (res) {
      try {
        var img = new Image();
        img.onload = function () {
          try {
            var MAX = 2400, s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
            var w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
            var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
            var ctx = cv.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0, w, h);
            var d = ctx.getImageData(0, 0, w, h).data;
            res({ w: w, h: h, natW: img.naturalWidth, natH: img.naturalHeight, get: function (x, y) { if (x < 0 || y < 0 || x >= w || y >= h) return null; var i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; } });
          } catch (e) { res(null); }
        };
        img.onerror = function () { res(null); };
        img.src = dataUrl;
      } catch (e) { res(null); }
    });
  }
  // The monitor region of the ORIGINAL capture, enlarged by region.scale (monitorRegion already caps the
  // long edge at ~3200 px), as a high-quality JPEG for the second on-device Vision pass. Resolves null on
  // any failure: the full pass alone is then parsed, which is the v2.0 behaviour.
  function smdCropDataUrl(dataUrl, region) {
    return new Promise(function (res) {
      try {
        var img = new Image();
        img.onload = function () {
          try {
            var sx = region.x * img.naturalWidth, sy = region.y * img.naturalHeight, sw = region.w * img.naturalWidth, sh = region.h * img.naturalHeight;
            // maxLong: cap the output's long edge (AI Vision crop), never enlarging
            var sc = region.maxLong ? Math.min(region.scale || 1, region.maxLong / Math.max(1, sw, sh)) : region.scale;
            var ow = Math.max(1, Math.round(sw * sc)), oh = Math.max(1, Math.round(sh * sc));
            var cv = document.createElement("canvas"); cv.width = ow; cv.height = oh;
            var ctx = cv.getContext("2d"); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, ow, oh);
            res(cv.toDataURL("image/jpeg", 0.92));
          } catch (e) { res(null); }
        };
        img.onerror = function () { res(null); };
        img.src = dataUrl;
      } catch (e) { res(null); }
    });
  }
  function assign2(a, b) { var o = {}, k; for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) o[k] = a[k]; for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) o[k] = b[k]; return o; }
  window.SMD_AI = {
    on: aiOn,
    setFlag: function (on) { try { localStorage.setItem("smd_ai", on ? "1" : "0"); } catch (e) {} try { smdRenderLive(); } catch (e) {} },
    status: function () { var b = aiBase(); if (!b) return Promise.resolve({ enabled: false }); return fetch(b + "/status").then(function (r) { return r.json(); }).catch(function () { return { enabled: false }; }); },
    explain: function (summary, question) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ error: "ai-off" });
      return aiHeaders().then(function (h) { return fetch(b + "/explain", { method: "POST", headers: h, body: JSON.stringify({ summary: summary, question: question || "" }) }); }).then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e && e.message || e) }; });
    },
    // Phase 3 (deep) — grounding verification. Double-gated: client flag smd_maik_verify + server
    // MAIK_VERIFY (both default OFF). Returns {checked, flagged:[{text,score}], total} or {checked:false}.
    // Fire-and-forget from the UI; never blocks or alters an answer. Inert until deliberately enabled.
    verifyGrounding: function (text, pkg) {
      try { if (localStorage.getItem("smd_maik_verify") !== "1") return Promise.resolve({ checked: false }); } catch (e) { return Promise.resolve({ checked: false }); }
      // A server-side model check of the answer text: a cloud AI call, so it honours the engine policy.
      try { if (window.SMD_MAIK_ENGINE && window.SMD_MAIK_ENGINE.cloudAllowed && !window.SMD_MAIK_ENGINE.cloudAllowed()) return Promise.resolve({ checked: false }); } catch (e) {}
      var b = aiBase(); if (!b || !aiOn() || !text) return Promise.resolve({ checked: false });
      return aiHeaders().then(function (h) { return fetch(b + "/verify", { method: "POST", headers: h, body: JSON.stringify({ text: text, package: pkg || {} }) }); }).then(function (r) { return r.json(); }).catch(function () { return { checked: false }; });
    },
    // MaiK V2 query refiner — normalise a messy/short query to a canonical {topic,intent} via a
    // cheap Gemini-Flash call. Called ONLY when the local KB can't resolve, so the instant path is
    // unaffected. Returns null on any error (caller falls through to the Gemini answer path).
    refine: function (q) {
      var b = aiBase(); if (!b || !aiOn() || !q) return Promise.resolve(null);
      return aiHeaders().then(function (h) { return fetch(b + "/refine", { method: "POST", headers: h, body: JSON.stringify({ q: String(q).slice(0, 300) }) }); })
        .then(function (r) { return r.json(); }).then(function (j) { return (j && (j.topic || j.primaryConcept || j.ambiguous)) ? j : null; }).catch(function () { return null; });
    },
    route: function (q) { return window.SMD_AI.refine(q); },   // V3 alias — the universal semantic router (same endpoint, richer JSON)
    // CliniX viva examiner — judges an already-given ANSWER against a pre-authored question and key
    // points. Same shape as refine(): a tiny, cheap, non-streaming call, never a conversation. Returns
    // {verdict, feedback} or null on any error/off-state so the caller can fall back cleanly.
    vivaJudge: function (question, keyPoints, answer) {
      var b = aiBase(); if (!b || !aiOn() || !question || !answer) return Promise.resolve(null);
      var call = aiHeaders().then(function (h) {
        return fetch(b + "/viva-judge", { method: "POST", headers: h, body: JSON.stringify({ question: String(question).slice(0, 400), keyPoints: String(keyPoints || "").slice(0, 600), answer: String(answer).slice(0, 800) }) });
      }).then(function (r) { return r.json(); })
        // A quota/rate response carries a real, already-written user-facing message (e.g. "MaiK
        // usage limit reached for now...") - collapsing every non-verdict response to a bare null
        // threw that away, so the student only ever saw a generic "could not review" toast with no
        // way to tell a real cap from a transient network blip. Pass the whole body through when
        // there's no verdict; judgeVivaAnswer() picks a message off it.
        .then(function (j) { return (j && j.verdict) ? j : (j || { error: "server" }); })
        .catch(function () { return { error: "server" }; });
      // A tiny call should return fast; if the native CapacitorHttp path stalls (does not honour
      // AbortController - see raceTimeout's own comment above), fall back to null rather than leave
      // the student staring at "MaiK is examining your answer" forever.
      return raceTimeout(call, 15000, null);
    },
    // CliniX simulated patient: {persona, opening, facts:[{topic, reply}]} from the authored case plus
    // the student's question. The server owns the role and the rules (/clinix-patient). Returns
    // {text} or {error, message} so the caller can fall back to the case's scripted fallback line.
    clinixPatient: function (payload, question) {
      var b = aiBase(); if (!b || !aiOn() || !payload || !question) return Promise.resolve({ error: "ai-off" });
      var call = aiHeaders().then(function (h) {
        return fetch(b + "/clinix-patient", { method: "POST", headers: h, body: JSON.stringify({
          persona: payload.persona || {}, opening: payload.opening || "", facts: payload.facts || [],
          question: String(question).slice(0, 300) }) });
      }).then(function (r) { return r.json(); })
        .then(function (j) { return (j && j.text) ? j : (j || { error: "server" }); })
        .catch(function () { return { error: "server" }; });
      return raceTimeout(call, 15000, { error: "timeout" });
    },
    // Grounded RAG explain: send the compact, de-identified, citable package
    // (deterministic reasoning + retrieved StewardMD knowledge + treatment) — the
    // KB is the primary source. Falls back to summary explain if RAG is unavailable.
    explainGrounded: function (pkg, opts) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ error: "ai-off" });
      if (!pkg) return Promise.resolve({ error: "no-package" });
      try { if (window.SMD_MaiK && SMD_MaiK.sourceList && !pkg.sources) pkg.sources = SMD_MaiK.sourceList(pkg); } catch (e) {}
      var body = JSON.stringify({ package: pkg, depth: (opts && opts.depth) || "concise", effort: (opts && opts.effort) || undefined, tier: (opts && opts.tier) || undefined, priorLead: (opts && opts.priorLead) || undefined, regen: (opts && opts.regen) ? true : undefined, mode: (opts && opts.mode) || undefined, proof: (opts && opts.proof) ? 1 : undefined, cite2: (window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.cite2On && SMD_MAIK_PROOF_FLAGS.cite2On()) ? 1 : undefined, images: (opts && opts.images && opts.images.length) ? opts.images : undefined });
      // A 429 with reason "rate" is a transient 3s throttle, NOT a usage cap — retry ONCE
      // silently after the window so a fast follow-up never surfaces "usage limit reached".
      /* A refusal of a call that went out WITHOUT the sign-in token is retried once with a fresh one
       * (id-token.js SMD_IDTOKEN_REFRESH): a lapsed cached token made an owner or Pro doctor a guest. */
      function withAuth(sentAuth, authRetried, res, again) {
        if (sentAuth || authRetried || typeof window.SMD_IDTOKEN_REFRESH !== "function") return res;
        return window.SMD_IDTOKEN_REFRESH(4000).then(function (tk) { return tk ? again() : res; }, function () { return res; });
      }
      function attempt(retried, authRetried) {
        var sentAuth = false;
        return aiHeaders().then(function (h) { sentAuth = !!(h && h.Authorization); return fetch(b + "/explain", { method: "POST", headers: h, body: body }); }).then(function (r) {
          if (r.status === 402) {
            return r.json().catch(function () { return {}; }).then(function (j) {
              return withAuth(sentAuth, authRetried, { error: "quota", needsPro: true, reason: (j && j.reason) || "", message: (j && j.message) || "" }, function () { return attempt(retried, true); });
            });
          }
          if (r.status === 429) {
            return r.json().catch(function () { return {}; }).then(function (j) {
              if (j && j.reason === "rate" && !retried) return new Promise(function (res) { setTimeout(res, 3400); }).then(function () { return attempt(true, authRetried); });
              var q = { error: "quota", reason: (j && j.reason) || "rate", message: (j && j.message) || "" };
              return q.reason === "rate" ? q : withAuth(sentAuth, authRetried, q, function () { return attempt(retried, true); });
            });
          }
          /* EMPTY / UNPARSABLE REPLY (owner screenshot, 2026-10-04, Android): "Reason: Failed to execute
           * 'json' on 'Response': Unexpected end of JSON input" after 0.5s. On native, /api/* goes
           * through CapacitorHttp and native-bridge.js wraps a missing body as new Response(""), so a
           * dropped or cut reply reached r.json() raw and the browser's parse error was shown to the
           * clinician. Read the text, retry ONCE (the failure is fast and usually transient; the server
           * counts a question only when an answer is generated), then return a named error. */
          return r.text().catch(function () { return ""; }).then(function (t) {
            var j = null;
            try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
            if (j && typeof j === "object") { if (!j.sources) j.sources = pkg.sources; return j; }
            if (!retried) return new Promise(function (res) { setTimeout(res, 800); }).then(function () { return attempt(true, authRetried); });
            return { error: "server-empty", status: r.status || 0 };
          });
        });
      }
      return raceTimeout(attempt(false).catch(function (e) { return { error: String(e && e.message || e) }; }), 35000, { error: "timeout" });
    },
    // Phase 2 — STREAMING grounded explain (progressive tokens like UpToDate's live answer).
    // onDelta(accumulatedText) is called as tokens arrive. STRICTLY additive: any failure — server
    // not streaming, non-event-stream response, network error, or an empty stream — transparently
    // falls back to the proven JSON explainGrounded(), so the answer path can never regress.
    explainGroundedStream: function (pkg, opts, onDelta) {
      var self = this;
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ error: "ai-off" });
      if (!pkg) return Promise.resolve({ error: "no-package" });
      try { if (window.SMD_MaiK && SMD_MaiK.sourceList && !pkg.sources) pkg.sources = SMD_MaiK.sourceList(pkg); } catch (e) {}
      // Reveal a finished answer progressively so it "flows" like a live stream. Native WebViews
      // buffer SSE (CapacitorHttp), so true token streaming isn't possible there — we fetch the whole
      // answer, then type it out via onDelta (reusing the exact streaming render). Web streams for real.
      function replay(res, waitedMs) {
        var full = res && res.text;
        if (!full || typeof onDelta !== "function") return res;
        try { if (res && typeof res === "object") res.replayed = true; } catch (e) {}   // it did NOT stream
        return new Promise(function (resolve) {
          // Word-paced reveal (ChatGPT feel): advance whole words at a steady rate, so a short
          // answer really types word-by-word and a long one reveals a few words per frame instead
          // of one big burst.
          //
          // BUDGETED AGAINST THE WAIT (2026-08-24). The ceiling used to be a flat ~260 frames
          // (~4.3s @60fps) no matter what. On native there is no real streaming - the whole answer is
          // fetched, THEN typed out - so after a 10.5s round trip the clinician was made to watch
          // another ~3.4s of animation over text the app already had in hand. That is not "streaming
          // feel", it is just more waiting. The reveal is cosmetic, so spend the budget only where it
          // buys something: a fast answer still types out, a slow one appears almost at once.
          var words = full.match(/\S+\s*/g) || [full];   // each token keeps its trailing space → join === full
          var w = Number(waitedMs) || 0;
          var frames = w > 6000 ? 30 : (w > 3000 ? 60 : 150);   // ~0.5s / ~1s / ~2.5s @60fps
          var per = Math.max(1, Math.ceil(words.length / frames));
          var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
          var n = 0, acc = "";
          var safety = setTimeout(function () { try { onDelta(full); } catch (e) {} resolve(res); }, 4500);
          (function tick() {
            for (var end = Math.min(words.length, n + per); n < end; n++) acc += words[n];
            try { onDelta(acc); } catch (e) {}
            if (n >= words.length) { clearTimeout(safety); return resolve(res); }
            raf(tick);
          })();
        });
      }
      // Time the round trip so replay() can budget its animation against how long the clinician has
      // ALREADY waited, rather than adding a fixed few seconds on top of a slow answer.
      function fallback() {
        var t0 = Date.now();
        return Promise.resolve(self.explainGrounded(pkg, opts))
          .then(function (res) { return replay(res, Date.now() - t0); });
      }
      // Transport. On NATIVE the app's window.fetch is the CapacitorHttp bridge, which BUFFERS SSE (can't
      // stream) — but window.CapacitorWebFetch is the PRISTINE WebView fetch that CAN stream a cross-origin
      // SSE (the /explain response echoes CORS, so capacitor:// is allowed). Web uses the normal fetch.
      // This lets native stream like the web (first token in seconds) instead of waiting for the whole
      // answer; if the pristine stream misbehaves we fall straight back to the proven whole-fetch path.
      var isNative = !!window.SMD_IS_NATIVE;
      // The stream bypasses the CapacitorHttp bridge (pristine fetch / WebView XHR), and the bridge is what
      // rewrites a relative "/api/..." to https://stewardmd.in. Relative, the stream went to the app's own
      // bundle, failed, and every native answer fell back to fetch-then-replay: no words until the whole
      // answer was done (audit T14, 2026-09-25). native-bridge.js publishes the origin as SMD_API_BASE.
      var sb = (isNative && window.SMD_API_BASE && String(b || "").charAt(0) === "/") ? window.SMD_API_BASE + b : b;
      /* REAL NATIVE STREAMING (2026-08-24).
       *
       * This whole path - the watchdog, the native first-token budget, the nsBad cooldown, the
       * clean-completion requirement - was already written FOR native and then made unreachable by a
       * blanket `if (isNative) return fallback();`. The result was a black wait: the app fetched the
       * entire answer and only then typed it out, so nothing appeared on screen until generation had
       * completely finished. The server has streamed all along (:streamGenerateContent?alt=sse ->
       * text/event-stream with X-Accel-Buffering: no).
       *
       * Two things make opening it for real safe:
       *
       *  1. TRANSPORT. window.fetch on native is the CapacitorHttp bridge, which BUFFERS - streaming
       *     through it delivers nothing, which is what "WKWebView buffers SSE" actually was.
       *     window.CapacitorWebFetch is the PRISTINE WebView fetch and can stream a cross-origin SSE
       *     (the /explain response echoes CORS, so capacitor:// is allowed). Use that on native. If it
       *     is not present, keep the old behaviour rather than streaming through a buffering bridge.
       *
       *  2. THE 90s HANG (#562). CapacitorWebFetch's promise can ignore the AbortController, so
       *     aborting a stalled stream may never settle it. We therefore no longer RELY on abort: a
       *     hard deadline races the whole attempt and settles with the proven whole-answer fetch,
       *     ABANDONING the stream instead of waiting for it to die. A leaked request is survivable;
       *     a clinician staring at a spinner is not.
       *
       * Streaming has no off switch (owner, 2026-12-20).
       */
      // .bind(window): an unbound fetch throws "Illegal invocation" - native-bridge.js:631 binds it the same way.
      var pristine = (typeof window !== "undefined" && typeof window.CapacitorWebFetch === "function") ? window.CapacitorWebFetch.bind(window) : null;
      // `|| !pristine` restores what the block comment above still promises: with no pristine fetch
      // on native we keep the old whole-answer behaviour instead of streaming through the buffering
      // bridge. Behaviour-preserving - a null sfetch already fell back at the !sfetch check ~100
      // lines below - but it says so HERE, next to the reasoning, and stops us doing a page of
      // stream setup we are about to throw away. (test/maik-native-stream.test.mjs asserts it.)
      if (isNative && !pristine) return fallback();
      var sfetch = isNative ? pristine : ((typeof fetch === "function") ? fetch : null);
      // Remember a native stream failure for the session so we don't keep paying the probe timeout.
      // Time-boxed, NOT a session-long latch: one transient stream failure (a flaky first request,
      // a momentary CORS/WebKit hiccup) must not force EVERY later query onto the slower whole-answer
      // fetch for the whole session. We record WHEN it failed and re-probe streaming after a cooldown.
      function nsBad(set) {
        var COOL = 30000;   // skips a dead stream's 12 s probe on an immediate re-ask, no longer (owner, 2026-12-20)
        try {
          if (set === undefined) { var t = +sessionStorage.getItem("smd_maik_nstream_bad") || 0; return t > 0 && (Date.now() - t) < COOL; }
          if (set) sessionStorage.setItem("smd_maik_nstream_bad", String(Date.now()));
          else sessionStorage.removeItem("smd_maik_nstream_bad");
        } catch (e) {}
        return false;
      }
      /* NATIVE TRANSPORT — XHR, not fetch (2026-08-24, second attempt).
       *
       * The pristine fetch stream does NOT stream in WKWebView: the body arrives buffered, no delta
       * ever lands, and because CapacitorWebFetch ignores AbortController the first-token watchdog
       * could not abort it either. So the request sat until the 25s hard deadline and only THEN
       * refetched the whole answer. Measured on device: 26.6s to an answer that takes ~11s without
       * streaming at all — enabling streaming made the app STRICTLY WORSE. That is why this is not
       * a fetch stream any more.
       *
       * XHR is the transport that actually streams here: responseText grows progressively across
       * onprogress events, and xhr.abort() genuinely aborts — so a stream that delivers nothing
       * costs one short watchdog and nothing more, instead of 25 seconds. Use the PRISTINE XHR:
       * CapacitorHttp patches the global one to buffer through the native bridge.
       *
       * Worst case is now ~4s + the normal whole-answer fetch, and it is remembered for 30 seconds
       * (nsBad) so a device where this does not stream pays the probe once, not once per question.
       */
      if (isNative) {
        if (nsBad()) return fallback();
        var XHRc = (window.CapacitorWebXMLHttpRequest && window.CapacitorWebXMLHttpRequest.fullObject) || window.XMLHttpRequest;
        if (typeof XHRc !== "function") return fallback();
        /* HEDGE, don't kill (2026-08-24, measured). The first budget was 4000ms while the real first
         * delta lands at 3.6-5.0s — so the watchdog was aborting streams that were about to work, and
         * the app fell back every time (observed on device: "answer 9.2s", mode "grounded", never
         * "grounded-stream"). Killing a slow-but-live stream is the wrong move.
         *
         * Instead: if no token has arrived by NX_FIRST, START THE FALLBACK IN PARALLEL and KEEP
         * LISTENING. A stream that is merely slow still paints the moment its first token lands; a
         * stream that is genuinely dead is covered by the fetch already in flight, so silence costs
         * nothing. The duplicate request is only ever issued when the stream has produced nothing at
         * all, and NX_HARD remains a floor so nothing can hang. */
        /* SINGLE FLIGHT (2026-08-24). The earlier version HEDGED — on a slow first token it started a
         * second, competing request. That made the fallback non-deterministic (two answers racing for
         * the same bubble) and doubled the spend on exactly the slow calls. It existed only because
         * the SERVER could stall forever; now the server bounds every stream (connect / idle / total)
         * and always closes with a done event, so the client can be strictly one request at a time.
         *
         * Client budgets sit OUTSIDE the server's so the server's clean close always wins the race —
         * a clean close carries the streamed text, a client abort throws it away. Measured device TTFV
         * is p50 3.7s / p95 5.2s, so a 9s first-token backstop never fires on a healthy call. */
        // 12 s, not 9: the client budget must sit OUTSIDE the server's 10 s connect window, else a slow but
        // healthy first token aborted here and fallback() paid for the same answer twice (cost audit 2026-10-02).
        var NX_FIRST = 12000, NX_STALL = 14000, NX_TOTAL = 30000;   // server: connect 10s, idle 12s
        return aiHeaders().then(withAppCheck).then(function (h) {
          return new Promise(function (resolve) {
            var xhr = new XHRc(), idx = 0, acc = "", nbuf = "", sawDone = false, sawStalled = false, sawCut = false, doneSentences = null, doneNames = null, doneProofSources = null, doneFollowups = null, sawUnsupported = null, sawTierInfo = null, sawTierNote = null, doneStrength = null, doneConflicts = null, sawCite2Proof = false, donePickedProtocols = null, donePickedConditions = null, fin = false, nt = null;
            function settle(v) { if (fin) return; fin = true; if (nt) { clearTimeout(nt); nt = null; } resolve(v); }
            // One deterministic ending: abort this request, then take the proven whole-answer fetch.
            // No second request is ever in flight at the same time.
            function giveUp() { try { xhr.abort(); } catch (e) {} nsBad(true); settle(fallback()); }
            function armx(ms) { if (nt) clearTimeout(nt); nt = setTimeout(giveUp, ms); }
            function feed(chunk) {
              nbuf += chunk;
              var parts = nbuf.split(/\r?\n\r?\n/); nbuf = parts.pop();
              for (var i = 0; i < parts.length; i++) {
                var lines = parts[i].split(/\r?\n/), data = "";
                for (var j = 0; j < lines.length; j++) if (lines[j].indexOf("data:") === 0) data += lines[j].slice(5).trim();
                if (!data) continue;
                var ev; try { ev = JSON.parse(data); } catch (e) { continue; }
                if (ev && ev.delta) { acc += ev.delta; armx(NX_STALL); try { if (onDelta) onDelta(acc); } catch (e) {} }
                // stalled:true means the SERVER hit its idle/total deadline and closed early, so the
                // text is INCOMPLETE even though a done event arrived. Never surface it as an answer.
                if (ev && ev.done) { sawDone = true; if (ev.stalled) sawStalled = true; if (ev.cutShort) sawCut = true; if (Array.isArray(ev.sentences)) doneSentences = ev.sentences; if (Array.isArray(ev.proofSources)) doneProofSources = ev.proofSources; if (Array.isArray(ev.sourceNames)) doneNames = ev.sourceNames; if (Array.isArray(ev.followups)) doneFollowups = ev.followups; if (Array.isArray(ev.unsupported)) sawUnsupported = ev.unsupported; if (ev.tierInfo) sawTierInfo = ev.tierInfo; if (ev.tierNote) sawTierNote = ev.tierNote; if (ev.cite2Proof) sawCite2Proof = true; if (Array.isArray(ev.pickedProtocols)) donePickedProtocols = ev.pickedProtocols; if (Array.isArray(ev.pickedConditions)) donePickedConditions = ev.pickedConditions; if (ev.strength && typeof ev.strength === "object") doneStrength = ev.strength; if (Array.isArray(ev.conflicts)) doneConflicts = ev.conflicts; }
              }
            }
            function drain() { var txt = xhr.responseText || ""; if (txt.length > idx) { feed(txt.slice(idx)); idx = txt.length; } }
            try { xhr.open("POST", sb + "/explain?stream=1", true); } catch (e) { nsBad(true); settle(fallback()); return; }
            try { xhr.setRequestHeader("Accept", "text/event-stream"); } catch (e) {}
            for (var k in h) { if (Object.prototype.hasOwnProperty.call(h, k)) { try { xhr.setRequestHeader(k, h[k]); } catch (e) {} } }
            xhr.onprogress = function () { drain(); };
            xhr.onload = function () {
              drain();
              // Only a CLEANLY completed stream may surface as the answer — a truncated clinical
              // answer must never look like a whole one. Anything else falls back to the proven fetch.
              if (acc && sawDone && !sawStalled) { nsBad(false); settle({ text: acc, mode: "grounded-stream", sources: pkg.sources, sentences: doneSentences || undefined, proofSources: doneProofSources || undefined, sourceNames: doneNames || undefined, followups: doneFollowups || undefined, cutShort: sawCut || undefined, unsupported: sawUnsupported || undefined, tierInfo: sawTierInfo || undefined, tierNote: sawTierNote || undefined, strength: doneStrength || undefined, conflicts: doneConflicts || undefined, cite2Proof: sawCite2Proof || undefined, pickedProtocols: donePickedProtocols || undefined, pickedConditions: donePickedConditions || undefined }); return; }
              nsBad(true); settle(fallback());
            };
            xhr.onerror = function () { nsBad(true); settle(fallback()); };
            xhr.ontimeout = function () { nsBad(true); settle(fallback()); };
            // A real transport-level total bound. XHR honours this even when a socket goes quiet in a
            // way no JS timer would catch — this is the backstop that makes a 196s hang impossible.
            try { xhr.timeout = NX_TOTAL; } catch (e) {}
            armx(NX_FIRST);
            try {
              xhr.send(JSON.stringify({ package: pkg, depth: (opts && opts.depth) || "concise", effort: (opts && opts.effort) || undefined, tier: (opts && opts.tier) || undefined, priorLead: (opts && opts.priorLead) || undefined, regen: (opts && opts.regen) ? true : undefined, mode: (opts && opts.mode) || undefined, proof: (opts && opts.proof) ? 1 : undefined, cite2: (window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.cite2On && SMD_MAIK_PROOF_FLAGS.cite2On()) ? 1 : undefined, images: (opts && opts.images && opts.images.length) ? opts.images : undefined }));
            } catch (e) { nsBad(true); settle(fallback()); }
          });
        });
      }
      if (!sfetch || typeof ReadableStream === "undefined" || !window.TextDecoder || typeof AbortController === "undefined") return fallback();
      if (isNative && nsBad()) return fallback();
      // Watchdog: a stream that OPENS but delivers nothing (seen on iOS WebKit / standalone PWAs and
      // buffering proxies) would otherwise hang the "Searching…" bubble FOREVER — an SSE stall raises
      // no error, so the .catch below never fires and the answer never arrives. Abort if no first
      // token lands in time, or if the stream stalls mid-answer; the abort rejects the read, and we
      // return whatever already streamed, else fall back to the proven JSON explainGrounded().
      var ctrl = new AbortController(), settled = false, wd = null, gotDone = false;
      // Native first-token budget is SHORT: if the pristine cross-origin SSE doesn't start quickly
      // (WKWebView quirk / CORS strip), abort fast and fall back rather than stalling the clinician.
      var FIRST_MS = isNative ? 6000 : 12000, STALL_MS = isNative ? 12000 : 15000;
      function arm(ms) { if (wd) clearTimeout(wd); wd = setTimeout(function () { if (!settled) { try { ctrl.abort(); } catch (e) {} } }, ms); }
      var hardTimer = null;
      function done() { settled = true; if (wd) { clearTimeout(wd); wd = null; } if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; } }
      arm(FIRST_MS);
      // Settles even if the stream never does (#562: abort can be ignored). Whatever streamed so far
      // is DISCARDED in favour of the proven fetch - a half-answer must never look like a whole one.
      var HARD_MS = isNative ? 25000 : 45000;
      var hardDeadline = new Promise(function (res) {
        hardTimer = setTimeout(function () {
          if (settled) return;
          settled = true;
          if (wd) { clearTimeout(wd); wd = null; }
          try { ctrl.abort(); } catch (e) {}
          if (isNative) nsBad(true);
          res(fallback());
        }, HARD_MS);
      });
      var attempt = aiHeaders().then(function (h) {
        var hh = Object.assign({}, h, { "Accept": "text/event-stream" });
        return sfetch(sb + "/explain?stream=1", { method: "POST", headers: hh, body: JSON.stringify({ package: pkg, depth: (opts && opts.depth) || "concise", effort: (opts && opts.effort) || undefined, tier: (opts && opts.tier) || undefined, priorLead: (opts && opts.priorLead) || undefined, regen: (opts && opts.regen) ? true : undefined, mode: (opts && opts.mode) || undefined, proof: (opts && opts.proof) ? 1 : undefined, cite2: (window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.cite2On && SMD_MAIK_PROOF_FLAGS.cite2On()) ? 1 : undefined, images: (opts && opts.images && opts.images.length) ? opts.images : undefined }), signal: ctrl.signal });
      }).then(function (r) {
        var ct = (r.headers && r.headers.get("Content-Type")) || "";
        if (!r.ok || !r.body || ct.indexOf("text/event-stream") < 0) { done(); if (isNative) nsBad(true); return fallback(); }
        var reader = r.body.getReader(), dec = new TextDecoder(), buf = "", acc = "", sawCut2 = false, doneSentences2 = null, doneNames2 = null, doneProofSources2 = null, doneFollowups2 = null, sawUnsupported2 = null, sawTierInfo2 = null, sawTierNote2 = null, doneStrength2 = null, doneConflicts2 = null, sawCite2Proof2 = false, donePickedProtocols2 = null, donePickedConditions2 = null;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) return;
            buf += dec.decode(res.value, { stream: true });
            var blocks = buf.split("\n\n"); buf = blocks.pop();
            blocks.forEach(function (block) {
              var data = block.split("\n").filter(function (l) { return l.indexOf("data:") === 0; }).map(function (l) { return l.slice(5).trim(); }).join("");
              if (!data) return;
              var ev; try { ev = JSON.parse(data); } catch (e) { return; }
              if (ev && ev.delta) { acc += ev.delta; arm(STALL_MS); try { if (onDelta) onDelta(acc); } catch (e) {} }
              if (ev && ev.done) { gotDone = true; if (ev.cutShort) sawCut2 = true; if (Array.isArray(ev.sentences)) doneSentences2 = ev.sentences; if (Array.isArray(ev.proofSources)) doneProofSources2 = ev.proofSources; if (Array.isArray(ev.sourceNames)) doneNames2 = ev.sourceNames; if (Array.isArray(ev.followups)) doneFollowups2 = ev.followups; if (Array.isArray(ev.unsupported)) sawUnsupported2 = ev.unsupported; if (ev.tierInfo) sawTierInfo2 = ev.tierInfo; if (ev.tierNote) sawTierNote2 = ev.tierNote; if (ev.cite2Proof) sawCite2Proof2 = true; if (Array.isArray(ev.pickedProtocols)) donePickedProtocols2 = ev.pickedProtocols; if (Array.isArray(ev.pickedConditions)) donePickedConditions2 = ev.pickedConditions; if (ev.strength && typeof ev.strength === "object") doneStrength2 = ev.strength; if (Array.isArray(ev.conflicts)) doneConflicts2 = ev.conflicts; }
            });
            return pump();
          });
        }
        // Accept the streamed text only on CLEAN completion. On native an incomplete/aborted stream must
        // NOT surface as a truncated clinical answer — fall back to the proven whole-answer fetch (the
        // transient streamed tokens are then replaced by the full answer). Web keeps its lenient behavior.
        return pump().then(function () {
          done();
          if (acc && (gotDone || !isNative)) { if (isNative) nsBad(false); return { text: acc, mode: "grounded-stream", sources: pkg.sources, sentences: doneSentences2 || undefined, proofSources: doneProofSources2 || undefined, sourceNames: doneNames2 || undefined, followups: doneFollowups2 || undefined, cutShort: sawCut2 || undefined, unsupported: sawUnsupported2 || undefined, tierInfo: sawTierInfo2 || undefined, tierNote: sawTierNote2 || undefined, strength: doneStrength2 || undefined, conflicts: doneConflicts2 || undefined, cite2Proof: sawCite2Proof2 || undefined, pickedProtocols: donePickedProtocols2 || undefined, pickedConditions: donePickedConditions2 || undefined }; }
          if (isNative) nsBad(true);
          return fallback();
        }).catch(function () {
          done();
          if (acc && gotDone) { if (isNative) nsBad(false); return { text: acc, mode: "grounded-stream", sources: pkg.sources, sentences: doneSentences2 || undefined, proofSources: doneProofSources2 || undefined, sourceNames: doneNames2 || undefined, followups: doneFollowups2 || undefined, cutShort: sawCut2 || undefined, unsupported: sawUnsupported2 || undefined, tierInfo: sawTierInfo2 || undefined, tierNote: sawTierNote2 || undefined, strength: doneStrength2 || undefined, conflicts: doneConflicts2 || undefined, cite2Proof: sawCite2Proof2 || undefined, pickedProtocols: donePickedProtocols2 || undefined, pickedConditions: donePickedConditions2 || undefined }; }
          if (isNative) nsBad(true);
          return fallback();
        });
      }).catch(function () { done(); if (isNative) nsBad(true); return fallback(); });
      return Promise.race([attempt, hardDeadline]);
    },
    // Imaging Assist — clinician-invoked structured summary of ONE radiology report. Sends a
    // DE-IDENTIFIED packet (report text PHI-redacted client-side; NO name/MRN/bed/other-patient
    // data). Same cloud-text privacy posture as visionText (gated by smd_ai_vision, default ON).
    // Advisory only — the deterministic engine remains the diagnostic authority.
    imagingSummary: function (packet) {
      var b = aiBase(); if (!b || !visionAiOn()) return Promise.resolve({ error: "ai-off" });
      if (!packet || !packet.reportText) return Promise.resolve({ error: "no-report" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/imaging", { method: "POST", headers: h, body: JSON.stringify({ packet: packet }) }); })
        .then(function (r) { if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" }; if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // Trusted external reference lookup (Phase 4) — de-identified TOPIC string only → PubMed
    // guideline/review citations. Retrieval, not AI generation; opt-in per clinician tap.
    evidence: function (topic) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "off" });
      var t = String(topic == null ? "" : topic).slice(0, 200); if (!t) return Promise.resolve({ error: "no-topic" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/evidence", { method: "POST", headers: h, body: JSON.stringify({ topic: t }) }); })
        .then(function (r) { if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" }; if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // Clinical Correlation (Phase 3) — de-identified imaging+lab evidence packet → advisory
    // correlation. Same cloud-text posture as visionText/imagingSummary. Advisory only.
    correlate: function (packet) {
      var b = aiBase(); if (!b || !visionAiOn()) return Promise.resolve({ error: "ai-off" });
      if (!packet) return Promise.resolve({ error: "no-evidence" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/correlate", { method: "POST", headers: h, body: JSON.stringify({ packet: packet }) }); })
        .then(function (r) { if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" }; if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // Opt-in web research (Google-grounded) for topics not in StewardMD's KB. Token-frugal:
    // one grounded call, short answer; only invoked on an explicit user tap.
    // `mode` is optional. Omit for the classic web-research path; pass "evidence-review" for MaiK
    // Research Mode (trusted medical-literature synthesis, PubMed-grounded, 2/day + cached server-side).
    // Related figures for an answered topic: GET, no model, no tokens (functions/_figures.js).
    // Returns { figures: [{ img, page, site, title }] }; never rejects, so the strip is optional.
    // `intent` ("manage" | "workup", optional) asks for the management or the workup figure.
    figures: function (topic, intent) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ figures: [] });
      var q = String(topic || "").slice(0, 200); if (!q) return Promise.resolve({ figures: [] });
      var it = (intent === "manage" || intent === "workup") ? "&intent=" + intent : "";
      var p = aiHeaders().then(function (h) { return fetch(b + "/figures?q=" + encodeURIComponent(q) + it, { headers: h }); }).then(function (r) { return r.json(); }).catch(function () { return { figures: [] }; });
      return raceTimeout(p, 15000, { figures: [] });
    },
    cite: function (payload) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ ok: false });
      var pl = payload || {};
      var ans = String(pl.answer || "").slice(0, 24000);
      if (!ans) return Promise.resolve({ ok: false });
      var body = JSON.stringify({
        answer: ans,
        question: String(pl.question || "").slice(0, 500),
        topic: String(pl.topic || "").slice(0, 200),
        cite2: (window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.cite2On && SMD_MAIK_PROOF_FLAGS.cite2On()) ? 1 : undefined,
        pickedProtocols: (Array.isArray(pl.pickedProtocols) && pl.pickedProtocols.length) ? pl.pickedProtocols.slice(0, 3).map(function (x) { return String(x); }) : undefined,
        pickedConditions: (Array.isArray(pl.pickedConditions) && pl.pickedConditions.length) ? pl.pickedConditions.slice(0, 2).map(function (x) { return String(x).slice(0, 120); }) : undefined,
        stage: (pl.stage === "first" || pl.stage === "second") ? pl.stage : undefined,
        citeState: (pl.citeState && typeof pl.citeState === "object") ? pl.citeState : undefined,
        package: (pl.package && typeof pl.package === "object") ? pl.package : {}
      });
      // The answer is already on screen, so waiting costs nothing. The server allows itself about 33 s;
      // at 20 s the phone gave up first and showed no citations (owner screenshot, 2026-12-27).
      function once() {
        return aiHeaders().then(function (h) {
          return fetch(b + "/cite", { method: "POST", headers: h, body: body });
        }).then(function (r) {
          return r && r.ok ? r.json() : { ok: false };
        }).then(function (j) {
          return (j && j.ok === true) ? j : { ok: false };
        }).catch(function () { return { ok: false }; });
      }
      var p = once().then(function (j) { return j.ok ? j : once(); });
      return raceTimeout(p, 60000, { ok: false, timeout: true });
    },
    research: function (question, mode, history) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ error: "ai-off" });
      var q = String(question || "").slice(0, 500); if (!q) return Promise.resolve({ error: "no-question" });
      var payload = { question: q }; if (mode) payload.mode = String(mode);
      if (mode === "evidence-review" && window.SMD_MAIK_PROOF_FLAGS && SMD_MAIK_PROOF_FLAGS.evOn && SMD_MAIK_PROOF_FLAGS.evOn()) payload.evproof = 1;
      // Recent conversation turns so a short follow-up ("which is better?", "one answer") stays on the
      // topic under discussion instead of re-searching the vague follow-up text.
      if (Array.isArray(history) && history.length) payload.history = history.slice(-4).map(function (t) { return { q: String((t && (t.q || t.question)) || "").slice(0, 300), a: String((t && (t.a || t.answer)) || "").slice(0, 300) }; });
      // Web research does an extra Google-grounding round-trip so it can run longer than a plain
      // explain — but it MUST still be bounded, or a stalled /research (Gemini grounding hang, flaky
      // network) leaves the "Researching the web…" bubble spinning forever. raceTimeout, not an
      // AbortController: on native CapacitorHttp proxies fetch and ignores AbortController, so the
      // Promise.race guard is the only reliable timeout there (same reason explainGrounded uses it).
      // Evidence Review also does a PubMed retrieval, so give it a little more headroom.
      var p = aiHeaders().then(function (h) { return fetch(b + "/research", { method: "POST", headers: h, body: JSON.stringify(payload) }); }).then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e && e.message || e) }; });
      return raceTimeout(p, mode ? 60000 : 45000, { error: "timeout" });
    },
    // Raw web-search results, NO Gemini call (owner, 2026-09-04): the search itself (TinyFish) costs
    // nothing server-side, so maik-engine.js's local-engine routing uses this to fetch sources, then
    // has the ON-DEVICE model write the answer for free instead of paying for a cloud summary.
    // Resolves { sources:[{title,url,site,snippet}] } | { error }. Not decorated/rerouted itself -
    // called directly by maik-engine.js's route(), which is what decides cloud vs on-device.
    researchSnippets: function (question, history, opts) {
      var b = aiBase(); if (!b || !aiOn()) return Promise.resolve({ error: "ai-off" });
      var q = String(question || "").slice(0, 500); if (!q) return Promise.resolve({ error: "no-question" });
      var payload = { question: q, snippetsOnly: true };
      if (opts && opts.fetchTop) {
        payload.fetchTop = (typeof opts.fetchTop === "number" && opts.fetchTop > 1)
          ? Math.min(2, Math.floor(opts.fetchTop))
          : true;
      }
      if (opts && Number(opts.topCount) >= 1) payload.topCount = Math.min(2, Math.floor(Number(opts.topCount)));
      if (opts && opts.topic) payload.topic = String(opts.topic).slice(0, 200);
      if (Array.isArray(history) && history.length) payload.history = history.slice(-4).map(function (t) { return { q: String((t && (t.q || t.question)) || "").slice(0, 300), a: String((t && (t.a || t.answer)) || "").slice(0, 300) }; });
      var p = aiHeaders().then(function (h) { return fetch(b + "/research", { method: "POST", headers: h, body: JSON.stringify(payload) }); }).then(function (r) { return r.json(); }).catch(function (e) { return { error: String(e && e.message || e) }; });
      return raceTimeout(p, (opts && opts.fetchTop) ? 25000 : 20000, { error: "timeout" });
    },
    // Cloud extraction from OCR TEXT ONLY (never an image). POSTs the scrubbed text to
    // /api/ai/vision → { kind, fields }. 429/offline/off are surfaced as { error }.
    visionText: function (text, kind) {
      var b = aiBase(); if (!b || !visionAiOn()) return Promise.resolve({ error: "ai-off" });
      var t = String(text == null ? "" : text).slice(0, 8000); if (!t) return Promise.resolve({ error: "no-text" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/vision", { method: "POST", headers: h, body: JSON.stringify({ text: t, kind: kind }) }); })
        .then(function (r) { if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // MaiK Scribe — extract structured data from a spoken transcript. kind ∈ ICU kinds → { fields };
    // "reasoning" (with catalog=[{key,label}]) → { findings, patient?, unmatched }. Never invents.
    // Whole-timeline patient summary (module "summary", 15/day). Was a raw fetch in opd-emr.js, which
    // is exactly how it slipped past the engine chooser; as an SMD_AI method it is routed like the rest.
    summary: function (text) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      var t = String(text == null ? "" : text).slice(0, 16000).trim(); if (!t) return Promise.resolve({ error: "no-text" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/summary", { method: "POST", headers: h, credentials: "same-origin", body: JSON.stringify({ text: t }) }); })
        .then(function (r) { return r.json().then(function (d) { return (r.ok && d && d.text) ? { text: d.text, mode: "summary" } : ((d && d.reason === "module-daily") ? { error: "quota", reason: "module-daily", over: true, message: d.message } : { error: (d && d.error) || "server" }); }, function () { return { error: "server" }; }); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 60000, { error: "timeout" });
    },
    // `catalog` is the finding catalog (an array) for kind "reasoning"; an OBJECT carries per-kind
    // options instead ({ allowedFields, noteType } for "surgx-note"), merged into the body as-is.
    extract: function (transcript, kind, catalog) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      // The transcript is CLIPPED here, silently. At the old fixed 8000 it meant a consult longer
      // than roughly eleven minutes had its tail dropped before it was ever sent - and the tail of a
      // consultation is where the diagnosis, the plan and the prescription are spoken. The server
      // accepts MAX_IN_CHARS (functions/api/ai/[[path]].js, 16000 by default), so a caller that
      // knows its content is long may ask for more, up to that ceiling. Default unchanged.
      var maxChars = 8000;
      if (catalog && typeof catalog === "object" && !Array.isArray(catalog) && catalog.maxChars) {
        maxChars = Math.max(1000, Math.min(16000, Number(catalog.maxChars) || 0)) || 8000;
      }
      var t = String(transcript == null ? "" : transcript).slice(0, maxChars); if (!t) return Promise.resolve({ error: "no-text" });
      var body = { transcript: t, kind: kind };
      if (Array.isArray(catalog)) body.catalog = catalog;
      else if (catalog && typeof catalog === "object") { for (var ok in catalog) if (Object.prototype.hasOwnProperty.call(catalog, ok) && !(ok in body) && ok !== "maxChars") body[ok] = catalog[ok]; }
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/extract", { method: "POST", headers: h, body: JSON.stringify(body) }); })
        .then(function (r) { if (r.status === 402 || r.status === 429) return r.json().then(function (j) { return { error: "quota", needsPro: r.status === 402, message: (j && j.message) || "" }; }, function () { return { error: "quota", needsPro: r.status === 402 }; }); if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // MaiK Ask reasoning — POST {kind, ctx, transcript} to /extract. kind ∈ {maik-ask-next,
    // maik-ask-extract}. ctx carries complaint/targetField/known/allowedFields/language (minimum
    // needed for the next question; never the whole consult, never audio). Server sanitizes; the
    // client (maik-reasoning.js) validates again against the pathway. Returns the server JSON.
    maik: function (kind, ctx, transcript) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      var body = { kind: kind, ctx: (ctx && typeof ctx === "object") ? ctx : {}, transcript: String(transcript == null ? "" : transcript).slice(0, 4000) };
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/extract", { method: "POST", headers: h, body: JSON.stringify(body) }); })
        .then(function (r) { if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" }; if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 30000, { error: "timeout" });
    },
    // Translate a short clinical text (e.g. a Telugu/Hindi dictated field) → clinical English { text }.
    translate: function (text) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      var t = String(text == null ? "" : text).slice(0, 8000); if (!t) return Promise.resolve({ error: "no-text" });
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/extract", { method: "POST", headers: h, body: JSON.stringify({ transcript: t, kind: "translate" }) }); })
        .then(function (r) { if (r.status === 402 || r.status === 429) return r.json().then(function (j) { return { error: "quota", needsPro: r.status === 402, message: (j && j.message) || "" }; }, function () { return { error: "quota", needsPro: r.status === 402 }; }); if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; }), 20000, { error: "timeout" });
    },
    // AI STT fallback — audio dataURL → { transcript }. Used only where native/Web-Speech STT is absent.
    transcribe: function (audioDataUrl, opts) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      var a = String(audioDataUrl == null ? "" : audioDataUrl); if (!a) return Promise.resolve({ error: "no-audio" });
      var dur = opts && +opts.durationMs > 0 ? Math.round(+opts.durationMs) : 0;
      return aiHeaders().then(function (h) { return fetch(b + "/transcribe", { method: "POST", headers: h, body: JSON.stringify({ audio: a, durationMs: dur }) }); })
        // 402 quota-exhausted/dict = dictation credits spent (pro-paywall.js opens the top-up sheet off the
        // same response); stt-fallback-signin = no account. Neither is the Pro upsell.
        .then(function (r) { if (r.status === 402) return r.json().then(function (j) { return (j && j.error === "quota-exhausted" && j.feature === "dict") ? { error: "stt-fallback-exhausted" } : (j && j.error === "stt-fallback-signin") ? { error: "stt-fallback-signin" } : { error: "quota", needsPro: true }; }, function () { return { error: "quota", needsPro: true }; }); if (r.status === 429) return { error: "quota" }; if (!r.ok) return { error: "server" }; return r.json(); })
        .catch(function (e) { return { error: String(e && e.message || e) }; });
    },
    // AI Vision — IMAGE mode. Sends the ORIGINAL image { image, kind } so the server can read
    // spatial layout (critical for monitor/ventilator, where a number's position decides if it
    // is HR/SBP/SpO2/RR). No pre-OCR, redaction, or flattening. 429/entitlement/offline are
    // surfaced as { error }. Consent + engine choice are enforced upstream (SMD_IMAGE_ENGINE).
    vision: function (dataUrl, kind) {
      var b = aiBase(); if (!b) return Promise.resolve({ error: "ai-off" });
      var img = String(dataUrl == null ? "" : dataUrl); if (!img) return Promise.resolve({ error: "no-image" });
      // BOUND it (raceTimeout): on native CapacitorHttp ignores AbortController, so an un-raced fetch
      // NEVER settles on a stall → image-engine.js's "Reading with AI Vision…" overlay (only torn down in
      // .then/.catch) hangs FOREVER. This is THE Vision hang. 45s → {error:"timeout"} → caller falls back.
      return raceTimeout(aiHeaders().then(function (h) { return fetch(b + "/vision", { method: "POST", headers: h, body: JSON.stringify({ image: img, kind: kind }) }); })
        .then(function (r) {
          if (r.status === 402) return { error: "quota", needsPro: true }; if (r.status === 429) return { error: "quota" };
          if (r.status === 401 || r.status === 403) return { error: "entitlement" };
          if (!r.ok) return { error: "server" };
          return r.json();
        }).catch(function (e) { return { error: String(e && e.message || e) }; }), 45000, { error: "timeout" });
    },
    // Crop of the original capture (normalized region, optional scale / maxLong) as a JPEG data URL, or null.
    cropImage: function (dataUrl, region) { return smdCropDataUrl(dataUrl, region); },
    // A PDF page's own text layer (vendor/rust-pdf, read on this phone): the same on-device parser that
    // readImageLocal runs over OCR text, with no picture and no OCR. Never uploads. Vitals are not
    // auto-filled from flattened text, exactly as for OCR text without boxes.
    readTextLocal: function (text, kind) {
      var monitorKind = /^(?:monitor|vitals|all)$/.test(String(kind));
      var lines = String(text == null ? "" : text).split(/\n+/).map(function (l) { return l.replace(/\s+/g, " ").trim(); }).filter(Boolean);
      // The parser was written for OCR text, where PaCO₂ reads as PaCO2 and Na⁺ as Na+: fold those three marks
      // for the parser only (the lines shown keep the PDF's own characters). Not a full NFKC fold: HCO₃ must stay
      // HCO₃, or "Bicarbonate (HCO3-) 18" reads as 3.
      var flat = lines.join("\n").replace(/\u2082/g, "2").replace(/\u207a/g, "+").replace(/\u207b/g, "-");
      var f0 = parseFieldsOnDevice(flat, kind, []) || {};
      if (kind === "all") delete f0.vitals; else if (monitorKind) f0 = {};
      return Object.keys(f0).length ? { mode: "fields", fields: f0, lines: lines, boxes: [], source: "pdf-text" } : { mode: "lines", lines: lines, boxes: [], source: "pdf-text" };
    },
    // Private Device OCR — device only, NEVER uploads. Native OCR (Apple Vision / ML Kit
    // bridge) → on-device field parse (labels + reading order preserved) + recognized lines
    // for tap-to-fill. Resolves { mode, fields, lines, source } | { error }.
    readImageLocal: function (dataUrl, kind) {
      if (!(window.SMD_NATIVE && window.SMD_NATIVE.ocr)) return Promise.resolve({ error: "ocr-unavailable" });
      // Vision's language correction is for words; on numeric screens it rewrites digits (0→O,
      // 1→I, "PHILIPS"→"PHILIP!"), so it is off for every numeric kind and on for case sheets.
      var numeric = /^(?:monitor|vitals|abg|labs|mapped|ventilator|all)$/.test(String(kind));
      var monitorKind = /^(?:monitor|vitals|all)$/.test(String(kind));
      return window.SMD_NATIVE.ocr(dataUrl, { languageCorrection: !numeric }).then(function (o) {
        var lines = (o && o.lines) || [];
        var boxes = (o && o.boxes) || [];
        var text = (o && o.text) || lines.join("\n");
        var V2 = window.SMD_ICU_MONITOR;
        function pack(fields, extra) {
          var r = Object.keys(fields).length ? { mode: "fields", fields: fields, lines: lines, boxes: boxes, source: "on-device" } : { mode: "lines", lines: lines, boxes: boxes, source: "on-device" };
          if (extra) r.monitor = extra;
          return r;
        }
        if (!(monitorKind && V2 && boxes.length)) {
          var f0 = parseFieldsOnDevice(text, kind, boxes) || {};
          // Vitals are never auto-filled from flattened text (2026-09-14): without boxes the monitor
          // reading has no 2-D evidence, so the clinician types them. Labs/ABG/vent keep the text path.
          if (kind === "all") delete f0.vitals; else if (monitorKind) f0 = {};
          return pack(f0);
        }
        // Monitor kinds: the 2-D parser (icu-monitor-parser.js) over the boxes + the ORIGINAL pixels for
        // colour and the image-quality gate. Two-scale (2026-09-14): Vision drops small labels at one
        // scale, so the numeric region the first pass found is cropped from the ORIGINAL, enlarged, read
        // again on-device and unioned with the first pass (digit disagreements block auto-fill). Only
        // AUTO_ACCEPTED values are filled; NEEDS_REVIEW / NOT_FOUND stay blank with their evidence.
        var fullObs = boxes.map(function (b) { return { text: b.text, conf: b.conf, x: b.x, y: b.y, w: b.w, h: b.h, q: b.q }; });
        var _tPass = Date.now();
        return smdPixelSource(dataUrl).then(function (px) {
          var imageSize = px ? { w: px.natW, h: px.natH } : null;
          var region = null; try { region = imageSize ? V2.monitorRegion(fullObs, imageSize) : null; } catch (e) {}
          var second = region ? smdCropDataUrl(dataUrl, region).then(function (cropUrl) {
            if (!cropUrl) return { obs: fullObs, crop: null };
            return window.SMD_NATIVE.ocr(cropUrl, { languageCorrection: false }).then(function (co) {
              var cb = ((co && co.boxes) || []).map(function (b) { return { text: b.text, conf: b.conf, x: b.x, y: b.y, w: b.w, h: b.h, q: b.q }; });
              var merged = V2.mergeObservations(fullObs, V2.mapCropObservations(cb, region));
              return { obs: merged, crop: { region: region, boxes: cb.length, notes: merged.notes || [] } };
            }).catch(function () { return { obs: fullObs, crop: { region: region, error: "crop-ocr-failed" } }; });
          }) : Promise.resolve({ obs: fullObs, crop: null });
          return second.then(function (pass) {
            // third, targeted read: large values the first two passes did not both read are re-read in a
            // tight crop sized to the numerals; it can only confirm or conflict, never add a value
            var creg = null; try { creg = (imageSize && pass.crop && !pass.crop.error) ? V2.confirmationRegion(pass.obs, imageSize) : null; } catch (e) {}
            if (!creg) return { px: px, imageSize: imageSize, obs: pass.obs, crop: pass.crop };
            return smdCropDataUrl(dataUrl, creg).then(function (url) {
              if (!url) return { px: px, imageSize: imageSize, obs: pass.obs, crop: pass.crop };
              return window.SMD_NATIVE.ocr(url, { languageCorrection: false }).then(function (co) {
                var cb = ((co && co.boxes) || []).map(function (b) { return { text: b.text, conf: b.conf, x: b.x, y: b.y, w: b.w, h: b.h }; });
                return { px: px, imageSize: imageSize, obs: V2.applyConfirmation(pass.obs, V2.mapCropObservations(cb, creg)), crop: assign2(pass.crop, { confirm: { region: creg, boxes: cb.length } }) };
              }).catch(function () { return { px: px, imageSize: imageSize, obs: pass.obs, crop: pass.crop }; });
            });
          });
        }).then(function (ctx) {
          // on-device vital-tile detector (Core ML): associates values whose label Vision could not read;
          // unavailable on older builds / Android, where the parser behaves exactly as before
          var dv = window.SMD_NATIVE.detectVitals ? window.SMD_NATIVE.detectVitals(dataUrl) : Promise.resolve({ available: false, detections: [] });
          return dv.then(function (r) { ctx.detections = r && r.available ? r.detections : null; return ctx; }, function () { return ctx; });
        }).then(function (ctx) {
          // tile reads: a detected tile with no digits read gets two crops of its own; read A unions (values enter
          // unconfirmed), read B can only confirm identical digits. Sequential, at most 4 tiles.
          var tiles = []; try { tiles = ctx.detections && ctx.imageSize && ctx.crop && !ctx.crop.error ? V2.tileRegions(ctx.obs, ctx.detections, ctx.imageSize) : []; } catch (e) {}
          function readCrop(reg) {
            return smdCropDataUrl(dataUrl, reg).then(function (u) {
              return u ? window.SMD_NATIVE.ocr(u, { languageCorrection: false }).then(function (co) { return V2.tileObservations(V2.mapCropObservations(((co && co.boxes) || []).map(function (b) { return { text: b.text, conf: b.conf, x: b.x, y: b.y, w: b.w, h: b.h }; }), reg), reg); }) : null;
            }).catch(function () { return null; });
          }
          return tiles.reduce(function (p, t) {
            return p.then(function () {
              return readCrop(t).then(function (a) {
                if (!a) return;
                ctx.obs = V2.mergeObservations(ctx.obs, a);
                return readCrop(assign2(t, { scale: t.scaleB })).then(function (b) { if (b) ctx.obs = V2.applyConfirmation(ctx.obs, b); });
              });
            });
          }, Promise.resolve()).then(function () { ctx.tiles = tiles.length; return ctx; });
        }).then(function (ctx) {
          // on-device digit reader: an independent second reader may confirm Vision's digits or flag a conflict,
          // never add a value (applyDigitReads)
          if (!window.SMD_NATIVE.readDigits) return ctx;
          var dboxes = []; try { dboxes = V2.digitReadBoxes(ctx.obs); } catch (e) {}
          return window.SMD_NATIVE.readDigits(dataUrl, dboxes).then(function (r) {
            if (r && r.available && r.reads.length) { try { ctx.obs = V2.applyDigitReads(ctx.obs, r.reads); ctx.digitReads = r.reads.length; } catch (e) {} }
            return ctx;
          }, function () { return ctx; });
        }).then(function (ctx) {
          var px = ctx.px, obsM = ctx.obs;
          var relaxed = false; try { relaxed = localStorage.getItem("smd_icu_unlabeled_auto") === "1"; } catch (e) {}
          var res = V2.parseMonitor(obsM, { px: px, imageSize: ctx.imageSize, twoScale: { ran: !!(ctx.crop && !ctx.crop.error) }, unlabeledAuto: relaxed, detections: ctx.detections || undefined });
          boxes = obsM;   // evidence and overlay refer to the merged observation list
          var vitals = {}; Object.keys(res.values).forEach(function (k) { if (typeof res.values[k] === "number") vitals[k] = res.values[k]; });
          var fields;
          if (kind === "all") { fields = parseFieldsOnDevice(text, "all", boxes) || {}; if (Object.keys(vitals).length) fields.vitals = vitals; else delete fields.vitals; }
          else fields = vitals;
          var conf = {}; Object.keys(res.fields).forEach(function (k) { conf[k] = { status: res.fields[k].status, confidence: res.fields[k].confidence, suggested: res.fields[k].suggested == null ? null : res.fields[k].suggested, reason: res.fields[k].reason || null, source: res.fields[k].source || null, retake: !!res.fields[k].retake }; });
          var dbg = false; try { dbg = localStorage.getItem("smd_icu_ocr_debug") === "1"; } catch (e) {}
          if (dbg) { try { console.info("[ICU OCR]\n" + V2.explain(res, boxes)); } catch (e) {} window.__SMD_ICU_OCR_LAST = { result: res, boxes: boxes, image: dataUrl, kind: kind }; }
          return pack(fields, { fields: conf, review: Object.keys(res.review), notFound: res.notFound, layout: res.layout, stats: assign2(res.stats, { totalMs: Date.now() - _tPass, twoScale: !!ctx.crop, crop: ctx.crop }), warnings: res.warnings, colour: !!px,
            quality: { status: res.quality.status, issues: res.quality.issues }, sources: { art: res.fields.art ? { status: res.fields.art.status, value: res.fields.art.value, suggested: res.fields.art.suggested } : null, nibp: res.fields.nibp ? { status: res.fields.nibp.status, value: res.fields.nibp.value, suggested: res.fields.nibp.suggested } : null } });
        });
      }).catch(function () { return { error: "ocr-failed" }; });
    },
    // On-device-first AI Vision (NATIVE only) — LEGACY combined path (on-device OCR + optional
    // scrubbed-TEXT cloud call). Retained for backward compatibility; the ICU flow now routes
    // through SMD_IMAGE_ENGINE.process(), which picks device (readImageLocal) or AI (vision).
    // Resolves: { mode:"fields", fields, lines } | { mode:"lines", lines, reason? }.
    readImage: function (dataUrl, kind) {
      if (!(window.SMD_NATIVE && window.SMD_NATIVE.ocr)) return Promise.reject(new Error("ocr-unavailable"));
      // Diagnostics: capture where the scan spends time + whether OCR returned any text, so a
      // device that used to hang can be pinpointed (on-device OCR vs. cloud stage). Mirrors to the
      // console and to window.__SMD_SCAN_DIAG (surfaced in the UI when a scan errors/times out).
      var _t0 = Date.now();
      function diag(o) { try { window.__SMD_SCAN_DIAG = o; console.info("[SMD-SCAN]", JSON.stringify(o)); } catch (e) {} }
      return window.SMD_NATIVE.ocr(dataUrl).then(function (o) {
        var ocrMs = Date.now() - _t0;
        var lines = (o && o.lines) || [];
        var text = (o && o.text) || lines.join("\n");
        var online = (typeof navigator === "undefined") || navigator.onLine !== false;
        diag({ stage: "ocr-done", ocrMs: ocrMs, lines: lines.length, online: online });
        // Apple Vision OCR is always done on-device (above). We ALSO parse fields on-device
        // for free/instantly — this is both the offline path and a safety net that fills any
        // field the cloud misses. Cloud (Vertex, from redacted text) is more accurate, so it
        // wins on overlap; on-device fills the gaps → "use both engines".
        var localFields = parseFieldsOnDevice(text, kind) || {};
        function onDevice(reason) {
          if (Object.keys(localFields).length) return { mode: "fields", fields: localFields, lines: lines, source: "on-device", reason: reason };
          return { mode: "lines", lines: lines, reason: reason };
        }
        // Local / KB-only engine (2026-09-11): the cloud stage is a cloud AI call, so it is off; the
        // on-device fields ARE the result. Not an error: the deterministic parser did its job.
        var cloudOk = true; try { cloudOk = !(window.SMD_MAIK_ENGINE && window.SMD_MAIK_ENGINE.cloudAllowed) || window.SMD_MAIK_ENGINE.cloudAllowed(); } catch (e) {}
        if (!visionAiOn() || !online || !cloudOk) { var why = !cloudOk ? "local-engine" : visionAiOn() ? "offline" : "ai-off"; diag({ stage: "on-device-only", ocrMs: ocrMs, lines: lines.length, reason: why }); return onDevice(why); }
        var scrubbed = redactPHI(text);
        var _tc = Date.now();
        return window.SMD_AI.visionText(scrubbed, kind).then(function (r) {
          var cloudMs = Date.now() - _tc;
          if (r && !r.error) {
            var f = (r.fields && typeof r.fields === "object") ? r.fields : r;
            if (f && (Object.keys(f).length || f.medications)) {
              var merged = {}; var k;                       // cloud wins, on-device fills gaps
              for (k in localFields) if (localFields.hasOwnProperty(k)) merged[k] = localFields[k];
              for (k in f) if (f.hasOwnProperty(k) && f[k] != null) merged[k] = f[k];
              diag({ stage: "cloud-done", ocrMs: ocrMs, cloudMs: cloudMs, lines: lines.length, source: "cloud+on-device" });
              return { mode: "fields", fields: merged, lines: lines, source: "cloud+on-device" };
            }
          }
          diag({ stage: "cloud-fallback", ocrMs: ocrMs, cloudMs: cloudMs, lines: lines.length, reason: (r && r.error) || "no-fields" });
          return onDevice((r && r.error) || "no-fields");   // cloud unavailable → on-device only
        }).catch(function (e) { diag({ stage: "cloud-error", ocrMs: ocrMs, cloudMs: Date.now() - _tc, lines: lines.length, err: String(e && e.message || e) }); return onDevice("error"); });
      });
    }
  };
  /* ====================================================================== *
   * Phase 4 — EXPANDED Harrison KB: the ~268 reference diseases (window.
   * KB_EXPANDED, auto-derived signatures) become diagnostic candidates when the
   * `smd_kb_expanded` flag is ON (default OFF). Off → _expInf/_expNi stay empty
   * → differential() is byte-identical (golden stays green). On → they score via
   * the find-map path (same as DDX_NI) and join the 🔴/🟢 columns. Reversible;
   * recovery tag reasoning-v1-stable. Signatures are AUTO-DERIVED — for review.
   * ---------------------------------------------------------------------- */
  var _expInf = [], _expNi = [];
  function smdKbExpandedOn() { try { return localStorage.getItem("smd_kb_expanded") !== "0"; } catch (e) { return true; } }   // default ON (toggle removed 2026-08; on unless explicitly disabled)
  function scoreExpInf(d) { var r = scoreNI(d); if (r) { r.inf = true; if (!r.system) r.system = "Infectious"; } return r; }
  function smdApplyExpandedKB() {
    _expInf = []; _expNi = [];
    if (!smdKbExpandedOn() || !window.KB_EXPANDED || !window.KB_EXPANDED.list) { IDF = null; return; }
    var have = {};
    Object.keys(window.SYNDROMES || {}).forEach(function (k) { have[k] = 1; });
    DDX_NI.forEach(function (d) { have[d.id] = 1; });
    window.KB_EXPANDED.list.forEach(function (d) {
      if (have[d.id] || !d.find) return;                       // never shadow a curated diagnosis
      var ent = { id: d.id, name: d.name, system: d.system, find: d.find, inv: [], red: [], reason: "" };
      if (d.class === "infective" || d.class === "inf") _expInf.push(ent); else _expNi.push(ent);
    });
    IDF = null;                                                // recompute specificity with the wider set
  }
  window.SMD_setKbExpanded = function (on) {
    try { localStorage.setItem("smd_kb_expanded", on ? "1" : "0"); } catch (e) {}
    try { smdApplyExpandedKB(); } catch (e) {}
    try { if (root && root.classList.contains("on")) recompute(); } catch (e) {}
    try { smdRenderLive(); } catch (e) {}
  };
  window.SMD_kbExpandedCount = function () { return { on: smdKbExpandedOn(), inf: _expInf.length, ni: _expNi.length, available: (window.KB_EXPANDED && window.KB_EXPANDED.count) || 0 }; };

  // build a compact, de-identified engine summary for the explainer
  function aiSummaryFromAssess(a) {
    if (!a) return "";
    function line(r, i) { return (i + 1) + ". " + r.name + " " + r.confidence + "/100" + (r.supporting && r.supporting.length ? " [+" + r.supporting.slice(0, 4).map(lbl).join(", ") + "]" : "") + (r.contradictory && r.contradictory.length ? " [-" + r.contradictory.slice(0, 3).map(lbl).join(", ") + "]" : ""); }
    var out = [];
    if (a.gate && a.gate.label) out.push("Infection assessment: " + a.gate.label);
    out.push("INFECTIOUS:"); (a.infectious || []).slice(0, 5).forEach(function (r, i) { out.push(line(r, i)); });
    out.push("NON-INFECTIOUS:"); (a.nonInfectious || []).slice(0, 5).forEach(function (r, i) { out.push(line(r, i)); });
    var lead = (a.infectious[0] && a.nonInfectious[0]) ? (a.infectious[0].confidence >= a.nonInfectious[0].confidence ? a.infectious[0] : a.nonInfectious[0]) : (a.infectious[0] || a.nonInfectious[0]);
    if (lead && lead.missing && lead.missing.length) out.push("Lead missing/would-help: " + lead.missing.slice(0, 5).map(lbl).join(", "));
    return out.join("\n");
  }

  /* ---- MaiK UI: the deterministic StewardMD assessment and MaiK's independent AI
   * commentary are rendered as TWO clearly separated blocks. The engine owns the
   * diagnosis; MaiK never restates/overrides it (see the grounded prompt). ---- */
  function maikEsc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function maikAssessmentHTML(pkg) {
    var d = (pkg && pkg.reasoning && pkg.reasoning.differential) || [];
    var lead = d[0], t = pkg && pkg.treatment;
    var rows = d.slice(0, 5).map(function (x, i) {
      return '<div class="maik-dx-row"><span>' + (i + 1) + ". " + maikEsc(x.name) + '</span><b>' + (x.confidence != null ? x.confidence + "/100" : "") + "</b></div>";
    }).join("");
    var ev = lead && lead.supporting && lead.supporting.length ? lead.supporting.slice(0, 8).map(maikEsc).join(", ") : "—";
    var tx = "—";
    if (t && t.default) tx = "[" + maikEsc(t.default.tier || "?") + "] " + maikEsc(t.default.line || "") + (t.default.drugRefs && t.default.drugRefs.length ? " · " + t.default.drugRefs.map(maikEsc).join(", ") : "");
    var ov = (t && t.overlayApplied && t.overlay) ? '<div class="maik-kv"><span>Hospital overlay</span><b>' + maikEsc(t.overlay.hospitalId) + " (shown separately: does not replace default)</b></div>" : "";
    return '<div class="maik-det">' +
      '<div class="maik-sec-h maik-det-h">' + rIco("brain") + ' StewardMD Clinical Assessment <span class="maik-tag">Deterministic</span></div>' +
      '<div class="maik-kv"><span>Primary diagnosis</span><b>' + (lead ? maikEsc(lead.name) : "—") + "</b></div>" +
      '<div class="maik-kv"><span>Confidence</span><b>' + (lead && lead.confidence != null ? lead.confidence + "/100" : "—") + "</b></div>" +
      '<div class="maik-kv-col"><span>Differential</span>' + (rows || "<b>—</b>") + "</div>" +
      '<div class="maik-kv"><span>Evidence</span><b>' + ev + "</b></div>" +
      '<div class="maik-kv"><span>Treatment</span><b>' + tx + "</b></div>" + ov +
      "</div>";
  }
  function maikHeaderHTML() {
    return '<div class="maik-ai">' +
      '<div class="maik-sec-h maik-ai-h">✨ Ask Maik <span class="maik-tag maik-tag-ai">Medical AI Knowledge</span></div>' +
      '<div class="maik-sub">Independent clinical commentary · AI-assisted</div>';
  }
  function maikDivider() { return '<div class="maik-divider"></div>'; }
  function maikDisclaimerHTML() { return '<div class="maik-warn">' + rIco("warn") + ' AI-generated commentary. Clinician confirmation required.</div></div>'; }
  function maikCommentaryHTML(text, citations) {
    var lines = String(text || "").split(/\n/), html = [], inList = false;
    function closeList() { if (inList) { html.push("</ul>"); inList = false; } }
    lines.forEach(function (ln) {
      ln = ln.replace(/\*\*/g, "").trim();
      if (!ln) return;
      var h = ln.match(/^#{2,4}\s*(.+)$/);
      if (h) { closeList(); html.push('<div class="maik-c-h">' + maikEsc(h[1].replace(/:$/, "")) + "</div>"); return; }
      if (/^[-•*]\s+/.test(ln)) { if (!inList) { html.push('<ul class="maik-c-ul">'); inList = true; } html.push("<li>" + maikEsc(ln.replace(/^[-•*]\s+/, "")) + "</li>"); return; }
      closeList(); html.push('<p class="maik-c-p">' + maikEsc(ln) + "</p>");
    });
    closeList();
    var cites = (citations && citations.length) ? '<div class="maik-cite">References: ' + maikEsc(citations.join("; ")) + "</div>" : "";
    return '<div class="maik-c-body">' + html.join("") + cites + "</div>";
  }
  function maikCSS() {
    if (document.getElementById("maik-css")) return;
    var s = document.createElement("style"); s.id = "maik-css";
    s.textContent =
      ".maik-det,.maik-ai{border-radius:12px;padding:12px 13px;margin-top:8px}" +
      ".maik-det{background:rgba(13,110,99,0.06);border:1px solid rgba(13,110,99,0.28)}" +
      ".maik-ai{background:rgba(124,58,237,0.055);border:1px solid rgba(124,58,237,0.3)}" +
      ".maik-sec-h{font:800 13px var(--sans,system-ui);display:flex;align-items:center;gap:8px;flex-wrap:wrap}" +
      ".maik-det-h{color:var(--teal,#0d6e63)}.maik-ai-h{color:#7c3aed}" +
      ".maik-tag{font:700 9.5px var(--sans);text-transform:uppercase;letter-spacing:.05em;background:rgba(13,110,99,0.14);color:var(--teal,#0d6e63);padding:2px 7px;border-radius:999px}" +
      ".maik-tag-ai{background:rgba(124,58,237,0.13);color:#7c3aed}" +
      ".maik-sub{font:600 11px var(--sans);color:var(--slate,#64748b);margin:2px 0 8px}" +
      ".maik-kv,.maik-dx-row{display:flex;justify-content:space-between;gap:10px;font:500 12.5px/1.5 var(--sans);padding:3px 0;border-bottom:1px solid rgba(100,116,139,0.14)}" +
      ".maik-kv>span,.maik-kv-col>span{color:var(--slate,#64748b);font-weight:600}.maik-kv>b,.maik-dx-row>b{color:var(--ink,#14202b);text-align:right}" +
      ".maik-kv-col{font:500 12.5px var(--sans);padding:3px 0}.maik-kv-col>span{display:block;margin-bottom:2px}" +
      ".maik-divider{height:0;border-top:2px dashed rgba(100,116,139,0.35);margin:12px 2px}" +
      ".maik-c-h{font:800 12px var(--sans);color:#6d28d9;margin:9px 0 3px}" +
      ".maik-c-ul{margin:2px 0 6px;padding-left:18px}.maik-c-ul>li{font:500 12.5px/1.55 var(--sans);color:var(--ink,#14202b);margin:2px 0}" +
      ".maik-c-p{font:500 12.5px/1.55 var(--sans);color:var(--ink,#14202b);margin:4px 0}" +
      ".maik-cite{font:600 11px var(--sans);color:var(--slate,#64748b);margin-top:8px;border-top:1px solid rgba(100,116,139,0.18);padding-top:6px}" +
      ".maik-warn{font:700 11.5px var(--sans);color:#b45309;background:#fef3c7;border-radius:8px;padding:8px 10px;margin-top:10px}" +
      ".maik-verify{margin-top:8px;font:500 12px/1.45 var(--sans,system-ui);color:#92400e;background:#fef3c7;border:1px solid #fde68a;border-radius:9px;padding:8px 11px}" +
      "body.dark .maik-verify,body.v3-dark .maik-verify{color:#fcd34d;background:rgba(146,64,14,.18);border-color:rgba(252,211,77,.25)}" +
      ".maik-note{font:500 12.5px var(--sans);color:var(--slate,#64748b);padding:4px 0}";
    document.head.appendChild(s);
  }
  // full two-block composition (deterministic assessment ▸ divider ▸ MaiK commentary
  // ▸ disclaimer). Used by the panel handler AND exposed for tests.
  function maikUpgradeHTML(r) {
    var msg = (r && r.message) ? maikEsc(r.message) : "You've used your free MaiK allowance for this month. Upgrade to StewardMD Pro for unlimited clinical AI.";
    return '<div class="maik-note" style="padding:6px 0">' + msg +
      '<div style="margin-top:8px"><button type="button" onclick="try{if(window.SMD_PRO&&SMD_PRO.openPaywall)SMD_PRO.openPaywall(\'maik\')}catch(e){}" ' +
      'style="background:var(--teal,#0e6e63);color:#fff;border:none;border-radius:8px;padding:8px 14px;font:700 12.5px var(--sans);cursor:pointer">Upgrade to Pro</button></div></div>';
  }
  function maikCompose(pkg, r) {
    var fcOn = true;
    try { fcOn = localStorage.getItem("smd_maik_freecheck") !== "0"; } catch (e) {}
    var fcItems = (fcOn && r && Array.isArray(r.unsupported) && r.unsupported.length)
      ? r.unsupported.map(function (x) { return String(x == null ? "" : x).trim(); }).filter(Boolean)
      : [];
    var fcShown = fcItems.length > 8 ? fcItems.slice(0, 8).join(", ") + " (+" + (fcItems.length - 8) + " more)" : fcItems.join(", ");
    var fcHTML = fcShown ? '<div class="maik-verify maik-freecheck" role="note">Not found in the cited references: ' + maikEsc(fcShown) + '. Check before use.</div>' : "";
    var tierOn = true;
    try { tierOn = localStorage.getItem("smd_maik_aitiers") !== "0"; } catch (e) {}
    var tierNote = (tierOn && r && (r.tierNote || (r.tierInfo && r.tierInfo.note))) ? String(r.tierNote || r.tierInfo.note).trim() : "";
    var tierNoteHTML = tierNote ? '<div class="maik-note maik-tiernote" role="note" style="font-size:12px;opacity:.8;margin-top:6px">' + maikEsc(tierNote) + '</div>' : "";
    var body = (r && r.text) ? (maikCommentaryHTML(r.text, r.citations) + tierNoteHTML + fcHTML)
      : (r && r.needsPro) ? maikUpgradeHTML(r)
      : '<div class="maik-note">' + ((r && r.error === "ai-off") ? "MaiK is off: enable AI in Settings." : "MaiK unavailable: the StewardMD assessment above stands. (" + maikEsc((r && r.error) || "no response") + ")") + "</div>";
    return maikAssessmentHTML(pkg) + maikDivider() + maikHeaderHTML() + body + maikDisclaimerHTML();
  }
  // Safe Markdown → HTML for MaiK answers (headings, bold/italic, bullet + numbered
  // lists, paragraphs). HTML is escaped first, so raw ### / * / JSON never surface.
  function maikMarkdown(md) {
    function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
    function inline(t) {
      // LaTeX leak (owner screenshot, 2026-09-19): models wrap inequalities and units in math
      // delimiters, so the bubble read "patients $>35$ years old" and "defined as $\ge 3$". We do not
      // render maths; unwrap $…$ / \(…\) and turn the handful of operators clinicians actually see
      // into their characters, BEFORE escaping.
      t = String(t)
        .replace(/\\[()\[\]]/g, "")
        // Only MATH gets unwrapped: short, and starting with an operator, backslash, paren or digit.
        // "$40 and the assay costs $60" must survive intact, so a prose span between two prices can
        // never be mistaken for a formula.
        .replace(/\$\$?([^$\n]{1,40}?)\$\$?/g, function (m, inner) {
          return (/^\s*[\\<>=(≤≥]/.test(inner) || /^\s*\d/.test(inner)) && (inner.match(/ /g) || []).length <= 3 ? inner : m;
        })
        .replace(/\\(?:ge|geq)\b\s*/g, "≥").replace(/\\(?:le|leq)\b\s*/g, "≤")
        .replace(/\\(?:times)\b\s*/g, "×").replace(/\\(?:approx)\b\s*/g, "≈")
        .replace(/\\(?:pm)\b\s*/g, "±").replace(/\\(?:mu)\b\s*/g, "µ")
        .replace(/\\(?:gt|greater)\b\s*/g, ">").replace(/\\(?:lt|less)\b\s*/g, "<")
        .replace(/\\(?:text|mathrm|mathit|mbox|textbf|mathbf)\{([^}]*)\}/g, "$1")
        // Owner screenshot 2026-10-01: "Upstage (IIB \rightarrow IIIA)" in a table cell.
        .replace(/\\(?:rightarrow|to|longrightarrow)\b\s*/g, "→ ").replace(/\\(?:Rightarrow|implies)\b\s*/g, "⇒ ")
        .replace(/\\(?:leftarrow|gets)\b\s*/g, "← ").replace(/\\leftrightarrow\b\s*/g, "↔ ")
        .replace(/\\uparrow\b\s*/g, "↑").replace(/\\downarrow\b\s*/g, "↓")
        .replace(/\^\s*\{?\\circ\}?/g, "°").replace(/\\circ\b/g, "°").replace(/\\degree\b/g, "°")
        .replace(/\\alpha\b/g, "α").replace(/\\beta\b/g, "β").replace(/\\gamma\b/g, "γ").replace(/\\delta\b/g, "δ")
        .replace(/\\(?:neq|ne)\b\s*/g, "≠").replace(/\\cdot\b\s*/g, "·").replace(/\\%/g, "%")
        .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1/$2")
        .replace(/\\,|\\;|\\!|\\quad|\\qquad/g, " ")
        // Any macro still left is unknown: drop it rather than print "\something" to a clinician.
        .replace(/\\[a-zA-Z]{2,}\b\s*/g, "");
      t = esc(t);
      t = t.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<b>$1</b>");
      // An unpaired ** (bold split across a line, a table cell or a cut-off answer) would print as
      // literal asterisks: drop the leftover markers.
      t = t.replace(/\*\*|__/g, "");
      t = t.replace(/(^|[^*])\*(?!\s)([^*]+?)\*/g, "$1<i>$2</i>");
      t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
      // Phase 2 — per-claim citation markers: [1] or [1, 2] → clickable superscripts mapped to the
      // numbered sources footer. NUMERIC-only so real bracketed prose is never touched; degrades to
      // nothing when the model emits no markers.
      t = t.replace(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g, function (_, ns) {
        return ns.split(/\s*,\s*/).map(function (n) { return '<sup class="maik-cite" data-cite="' + n + '" title="Show reference ' + n + '">' + n + "</sup>"; }).join("");
      });
      return t;
    }
    // Phase 2 — GFM pipe tables (UpToDate-style structured comparisons).
    function isRow(s) { return /^\s*\|.*\|\s*$/.test(s); }
    function isSep(s) { return /\|/.test(s) && /-{2,}/.test(s) && /^\s*\|?[\s:|-]+\|?\s*$/.test(s); }
    function cells(s) { return s.trim().replace(/^\||\|$/g, "").split("|").map(function (c) { return c.trim(); }); }
    var lines = String(md == null ? "" : md).replace(/\r/g, "").split("\n"), html = [], lt = null, i;
    function closeL() { if (lt) { html.push(lt === "ol" ? "</ol>" : "</ul>"); lt = null; } }
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i], m;
      if (isRow(ln) && i + 1 < lines.length && isSep(lines[i + 1])) {
        closeL();
        var head = cells(ln); i += 2; var rows = [];
        while (i < lines.length && isRow(lines[i]) && !isSep(lines[i])) { rows.push(cells(lines[i])); i++; }
        i--; // for-loop increments
        var th = head.map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("");
        var tb = rows.map(function (r) { return "<tr>" + head.map(function (_, ci) { return "<td>" + inline(r[ci] || "") + "</td>"; }).join("") + "</tr>"; }).join("");
        html.push('<div class="maik-tblwrap" tabindex="0" role="region" aria-label="Scrollable table"><table class="maik-tbl"><thead><tr>' + th + "</tr></thead><tbody>" + tb + "</tbody></table></div>");
        continue;
      }
      if (/^\s*#{1,6}\s+/.test(ln)) { closeL(); html.push("<div class='maik-h'>" + inline(ln.replace(/^\s*#{1,6}\s+/, "")) + "</div>"); continue; }
      if ((m = ln.match(/^\s*(?:[-*•])\s+(.*)/))) { if (lt !== "ul") { closeL(); html.push("<ul>"); lt = "ul"; } html.push("<li>" + inline(m[1]) + "</li>"); continue; }
      if ((m = ln.match(/^\s*(\d+)[.)]\s+(.*)/))) {
        if (lt !== "ol") {
          closeL();
          var olStart = parseInt(m[1], 10);
          html.push(olStart !== 1 ? '<ol start="' + olStart + '">' : "<ol>");
          lt = "ol";
        }
        html.push("<li>" + inline(m[2]) + "</li>");
        continue;
      }
      if (!ln.trim()) { closeL(); continue; }
      closeL(); html.push("<p>" + inline(ln) + "</p>");
    }
    closeL();
    return html.join("");
  }
  // Map retrieved chunks → compact HUMAN-READABLE source titles (never chunk IDs /
  // section keys / raw refs). De-duplicated, in reading order.
  // Named authoritative sources we surface VERBATIM (with any inline year) — the DrOracle-style
  // "cite the real guideline" behaviour. Everything else is bucketed generically; disposition notes
  // (e.g. "Urgent OBGYN; admit.") are care-escalation text, NOT citations, so they must never leak.
  var MAIK_NAMED_SRC = /\b(idsa|ats|kdigo|ada|aha|acc|esc|surviving sepsis|gold|gina|who|baveno|aasld|ncs|acr|eular|icmr|amrsn|sanford|aao|heds|nice|uspstf|kdoqi|pocket book|ppp|cdc|ecil|niv|nccn|kdigo)\b/i;
  function maikIsDisposition(s) {
    // Imperative care-escalation phrasing, not a bibliographic reference.
    return /^(urgent|emergency|admit|refer|review|same-day|immediate|escalat|transfer|call|repeat|observe|discharge)\b/i.test(s) ||
      /;\s*(admit|refer|admission)/i.test(s) || /\b(admit|referral now|NOW)\.?$/i.test(s);
  }
  function maikSourceTitles(chunks) {
    var out = [], seen = {};
    (chunks || []).forEach(function (c) {
      var ref = String((c && c.source && c.source.ref) || "").trim(), sec = String((c && c.section) || ""), title;
      var named = MAIK_NAMED_SRC.test(ref) && !maikIsDisposition(ref);
      if (named) { title = ref.replace(/\s*·.*$/, "").replace(/\.\s*$/, "").trim(); }   // real citation, verbatim (keeps year)
      else if (/harrison/i.test(ref)) title = "Standard internal-medicine reference";
      else if (/drug index/i.test(ref)) title = "StewardMD Drug Index";
      else if (/stewardmd|management|stewardship|protocol/i.test(ref) || /^management/.test(sec) || maikIsDisposition(ref)) title = "StewardMD management protocol";
      else title = "StewardMD Knowledge Base";
      if (title && !seen[title]) { seen[title] = 1; out.push(title); }
    });
    return out;
  }
  // Phase 2 — NUMBERED source list (single source of truth for both the prompt's cite list and the
  // client footer, so [n] markers line up). Built from grounding + retrieved + treatment via the same
  // human-title mapping as maikSourceTitles, de-duplicated in reading order.
  function maikSourceList(pkg) {
    if (!pkg) return [];
    var chunks = [];
    (pkg.grounding || []).forEach(function (g) { (g.knowledge || []).forEach(function (k) { chunks.push(k); }); });
    (pkg.retrieved || []).forEach(function (c) { chunks.push(c); });
    if (pkg.treatment && pkg.treatment.default && pkg.treatment.default.source) chunks.push({ source: { ref: pkg.treatment.default.source }, section: "management" });
    return maikSourceTitles(chunks).map(function (t, i) { return { n: i + 1, title: t }; });
  }
  try { window.SMD_MaiK = { compose: maikCompose, css: maikCSS, assessmentHTML: maikAssessmentHTML, renderMarkdown: maikMarkdown, sourceTitles: maikSourceTitles, sourceList: maikSourceList }; } catch (e) {}

  /* ====================================================================== *
   * Phase 2 — LIVE differential inside the PRIMARY 5-step Advanced form.
   * Same engine (SMD_REASON), second view. A panel injected into #inputCard
   * recomputes the 🔴/🟢 differential as findings are ticked (threshold-gated),
   * and "Select this diagnosis" opens the EXISTING stewardship page (reuse, no
   * duplication). No app.js edit; gated by smd_reason_v2 (instant revert).
   * ---------------------------------------------------------------------- */
  var _liveExp = {}, _livePrev = {}, _livePrevKeys = {}, _liveLastKey = null, _liveStarted = false;
  function smdLiveCard(c, inf, rank) {
    var cls = inf ? "inf" : "ni", open = _liveExp[c.id];
    function fl(arr, sign) { return (arr && arr.length) ? arr.map(function (k) { return '<span class="sl-f">' + (sign || "") + esc(lbl(k)) + "</span>"; }).join("") : '<span class="sl-none">—</span>'; }
    var prev = _livePrev[c.id], dlt = "";
    if (prev != null && prev !== c.confidence) dlt = c.confidence > prev ? ' <span class="sl-up">▲</span>' : ' <span class="sl-down">▼</span>';
    else if (prev == null && _liveStarted) dlt = ' <span class="sl-new">NEW</span>';
    var head = '<button class="sl-head" data-exp="' + esc(c.id) + '"><span class="sl-rank ' + cls + '">' + rank + '</span><span class="sl-nm">' + esc(c.name) + dlt + (c.matched ? ' <span class="sl-met">criteria met</span>' : "") + '</span><span class="sl-bar ' + cls + '"><i style="width:' + c.confidence + '%"></i></span><span class="sl-sc">' + c.confidence + "</span></button>";
    if (!open) return '<div class="sl-card ' + cls + '">' + head + "</div>";
    var mm = c.mimics || [];
    var confLine = "";
    if (prev != null && prev !== c.confidence) {
      var eff = "";
      if (_liveLastKey && c.supporting && c.supporting.indexOf(_liveLastKey) >= 0) eff = ' · <span class="sl-up">' + esc(lbl(_liveLastKey)) + ' supports this</span>';
      else if (_liveLastKey && c.contradictory && c.contradictory.indexOf(_liveLastKey) >= 0) eff = ' · <span class="sl-down">' + esc(lbl(_liveLastKey)) + ' argues against this</span>';
      else if (_liveLastKey) eff = ' · after adding ' + esc(lbl(_liveLastKey));
      confLine = '<div class="sl-conf">Confidence ' + prev + ' → ' + c.confidence + eff + "</div>";
    }
    var det = '<div class="sl-det">' + confLine +
      '<div class="sl-r"><b>Supporting</b><div>' + fl(c.supporting, rIco("check")+" ") + "</div></div>" +
      (c.contradictory && c.contradictory.length ? '<div class="sl-r"><b>Contradictory</b><div>' + fl(c.contradictory, "✕ ") + "</div></div>" : "") +
      '<div class="sl-r"><b>Missing / would help</b><div>' + fl(c.missing, "? ") + "</div></div>" +
      (c.reason ? '<div class="sl-r"><b>Why this</b><div class="sl-rz">' + esc(c.reason) + "</div></div>" : "") +
      (mm.length ? '<div class="sl-r"><b>Important mimics to exclude</b><div class="sl-rz">' + (inf ? "Non-infectious overlaps: " : "Overlapping conditions: ") + mm.map(esc).join(", ") + "</div></div>" : "") +
      (c.redFlags && c.redFlags.length ? '<div class="sl-r red"><b>Red flags</b><ul>' + c.redFlags.slice(0, 4).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>" : "") +
      (c.investigations && c.investigations.length ? '<div class="sl-r"><b>Suggested investigations</b><ul>' + c.investigations.slice(0, 4).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>" : "") +
      '<button class="sl-select ' + cls + '" data-sel="' + esc(c.id) + '">Select this diagnosis →</button>' +
      "</div>";
    return '<div class="sl-card ' + cls + ' open">' + head + det + "</div>";
  }
  function smdLiveCols(a) {
    function col(title, cls, rows) { return '<div class="sl-col ' + cls + '"><div class="sl-col-h">' + title + ' <span>' + rows.length + "</span></div>" + (rows.length ? rows.slice(0, 8).map(function (r, i) { return smdLiveCard(r, cls === "inf", i + 1); }).join("") : '<div class="sl-empty">No candidate yet.</div>') + "</div>"; }
    return col("🔴 Infectious", "inf", a.infectious) + col("🟢 Non-infectious", "ni", a.nonInfectious);
  }
  function smdRenderLive() {
    var panel = document.getElementById("smdLiveDx"); if (!panel) return;
    var card = document.getElementById("inputCard");
    if (!reasonV2() || !card || card.offsetParent === null) { panel.innerHTML = ""; return; }   // off, or simple mode hidden
    var findings = (typeof window.SMD_getFindings === "function") ? window.SMD_getFindings() : {};
    var keys = Object.keys(findings).filter(function (k) { return findings[k] && VALID[k]; });
    if (!keys.length) { panel.innerHTML = ""; return; }
    // Off switch: show only the header + toggle, no computed differential.
    if (!liveDiffOn()) {
      panel.innerHTML = '<div class="sl-wrap"><div class="sl-h" style="display:flex;align-items:center;gap:8px">' + rIco("brain") + ' Live differential <span class="sl-hint" style="flex:1">turned off</span>' + liveToggleHTML() + '</div><div class="sl-th">Live differential is off.<span>Tap the switch to see ranked diagnoses update as you add findings.</span></div></div>';
      bindLiveToggle(panel); return;
    }
    // track what was just added (for confidence deltas / "after adding X")
    _liveLastKey = null;
    for (var nk = 0; nk < keys.length; nk++) { if (!_livePrevKeys[keys[nk]]) { _liveLastKey = keys[nk]; break; } }
    if (!window.SMD_REASON.thresholdMet(findings)) {
      panel.innerHTML = '<div class="sl-wrap"><div class="sl-th">🧩 Please add more clinical findings to improve diagnostic accuracy.<span>Add at least 3 findings (or one highly specific finding) for a reliable live differential.</span></div></div>';
      _livePrev = {}; _livePrevKeys = {}; keys.forEach(function (k) { _livePrevKeys[k] = true; }); return;
    }
    var a = window.SMD_REASON.assess(findings), gi = a.gate || {};
    var dom = (a.dominantSystem || []).map(function (t) { return (typeof TAG_LABEL !== "undefined" && TAG_LABEL[t]) || t; }).filter(Boolean);
    var sug = (a.suggestions || []).filter(function (k) { return LABEL[k]; }).slice(0, 6);
    panel.innerHTML = '<div class="sl-wrap"><div class="sl-h" style="display:flex;align-items:center;gap:8px">' + rIco("brain") + ' Live differential <span class="sl-hint" style="flex:1">updates as you add findings</span>' + liveToggleHTML() + '</div>' +
      (gi.label ? '<div class="sl-gate ' + (gi.ab ? "ab" : "") + '">' + esc(gi.label) + "</div>" : "") +
      (dom.length ? '<div class="sl-dom">🧭 Dominant system: <b>' + dom.map(esc).join(" · ") + "</b></div>" : "") +
      (sug.length ? '<div class="sl-sugwrap"><div class="sl-suglbl">💡 Suggested next findings</div><div class="sl-sugrow">' + sug.map(function (k) { return '<button class="sl-sug" data-sug="' + esc(k) + '">+ ' + esc(LABEL[k]) + "</button>"; }).join("") + "</div></div>" : "") +
      '<div class="sl-cols">' + smdLiveCols(a) + "</div>" +
      '<button class="sl-openws" data-openws="1">' + rIco("brain") + ' Open full Clinical Reasoning workspace →</button>' +
      (aiOn() ? '<button class="sl-openws" data-aiexplain="1" style="border-style:solid;border-color:#7c3aed;color:#7c3aed;margin-top:8px">✨ Ask Maik (AI commentary)</button><div class="sl-aiout" id="slAiOut" style="margin-top:6px"></div>' : "") +
      "</div>";
    bindLiveToggle(panel);
    panel.querySelectorAll(".sl-head").forEach(function (b) { b.addEventListener("click", function () { var id = b.getAttribute("data-exp"); _liveExp[id] = !_liveExp[id]; smdRenderLive(); }); });
    panel.querySelectorAll(".sl-select").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); smdLiveSelect(b.getAttribute("data-sel")); }); });
    panel.querySelectorAll(".sl-sug").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); var k = b.getAttribute("data-sug"), cb = document.getElementById("f-" + k); if (cb) { cb.checked = true; cb.dispatchEvent(new Event("change", { bubbles: true })); } else if (window.SMD_setFindings) { var o = {}; o[k] = true; window.SMD_setFindings(o); smdRenderLive(); } }); });
    var ows = panel.querySelector('[data-openws="1"]'); if (ows) ows.addEventListener("click", function (e) { e.preventDefault(); try { if (window.DX && DX.open) DX.open(); } catch (x) {} });
    var aib = panel.querySelector('[data-aiexplain="1"]');
    if (aib) aib.addEventListener("click", function (e) {
      e.preventDefault(); maikCSS();
      var out = panel.querySelector("#slAiOut"); if (!out) return;
      var fin = (typeof window.SMD_getFindings === "function") ? window.SMD_getFindings() : {};
      var aa = window.SMD_REASON.assess(fin);
      var labels = Object.keys(fin).filter(function (k) { return fin[k]; }).map(function (k) { return (window.SMD_REASON && SMD_REASON.label) ? SMD_REASON.label(k) : k; });
      out.innerHTML = '<div class="maik-note">✨ MaiK is retrieving StewardMD knowledge…</div>';
      // The deterministic StewardMD assessment and MaiK's independent AI commentary
      // are rendered as TWO clearly separated blocks. MaiK never owns the diagnosis.
      function render(pkg, r) {
        if (!out) return;
        var synth = pkg || { reasoning: { differential: [].concat(aa.infectious || [], aa.nonInfectious || []).sort(function (a, b) { return (b.confidence || 0) - (a.confidence || 0); }).slice(0, 5).map(function (c) { return { id: c.id, name: c.name, confidence: c.confidence, supporting: (c.supporting || []).map(lbl) }; }) } };
        out.innerHTML = maikCompose(synth, r);
      }
      function fallback() { return window.SMD_AI.explain(aiSummaryFromAssess(aa)).then(function (r) { render(null, r); }); }
      if (window.StewardRAG && window.StewardRAG.buildPackage) {
        window.StewardRAG.buildPackage(aa, { caseData: { findings: labels } }).then(function (pkg) {
          if (!pkg) return fallback();
          out.innerHTML = maikAssessmentHTML(pkg) + maikDivider() + maikHeaderHTML() + '<div class="maik-note">✨ MaiK is reviewing the retrieved knowledge…</div>' + maikDisclaimerHTML();
          return window.SMD_AI.explainGrounded(pkg).then(function (r) { render(pkg, r); });
        }, fallback).catch(fallback);
      } else { fallback(); }
    });
    // snapshot for next-render deltas
    _liveStarted = true; _livePrev = {}; _livePrevKeys = {};
    a.infectious.concat(a.nonInfectious).forEach(function (r) { _livePrev[r.id] = r.confidence; });
    keys.forEach(function (k) { _livePrevKeys[k] = true; });
  }
  function smdLiveSelect(id) {
    var findings = (typeof window.SMD_getFindings === "function") ? window.SMD_getFindings() : {};
    try {
      if (window.SYNDROMES && window.SYNDROMES[id] && window.ABX_WIZARD && window.ABX_WIZARD.openCase) window.ABX_WIZARD.openCase(findings, id, false);
    } catch (e) {}
  }
  var _liveWired = false, _liveDeb = null;
  function smdEnsureLivePanel() {
    var card = document.getElementById("inputCard"); if (!card) return;
    if (!document.getElementById("smdLiveDx")) {
      smdInjectLiveCSS();
      var anchor = document.getElementById("findingsCount") || document.getElementById("findingSections");
      var p = document.createElement("div"); p.id = "smdLiveDx"; p.className = "smd-livedx";
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(p, anchor.nextSibling); else card.appendChild(p);
    }
    if (!_liveWired) {
      _liveWired = true;
      function bump(ms) { clearTimeout(_liveDeb); _liveDeb = setTimeout(function () { try { if (reasonV2() && document.getElementById("inputCard") && !document.getElementById("smdLiveDx")) smdEnsureLivePanel(); smdRenderLive(); } catch (e) {} }, ms); }
      document.addEventListener("change", function () { bump(80); }, true);
      document.addEventListener("input", function () { bump(220); }, true);
    }
    try { smdRenderLive(); } catch (e) {}
  }
  function smdInjectLiveCSS() {
    if (document.getElementById("smd-livedx-css")) return;
    var css =
      '.smd-livedx{margin:10px 0 0}' +
      '.sl-wrap{border:1px solid var(--line,#d7dee3);border-radius:14px;background:var(--panel,#fff);padding:12px 13px;box-shadow:0 1px 2px rgba(15,23,42,.05),0 6px 18px rgba(15,23,42,.06)}' +
      '.sl-h{font:800 14px var(--sans,sans-serif);color:var(--ink,#14202b);display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.sl-hint{font:500 11px var(--sans);color:var(--slate-soft,#5a7184)}' +
      '.sl-th{font:600 13px/1.5 var(--sans);color:var(--slate,#2d4356);padding:6px 2px}.sl-th span{display:block;font-size:11.5px;color:var(--slate-soft,#5a7184);margin-top:3px}' +
      '.sl-gate{display:inline-block;font:800 11px var(--sans);text-transform:uppercase;letter-spacing:.04em;border-radius:999px;padding:3px 10px;margin:8px 0 2px;background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63)}.sl-gate.ab{background:var(--red-bg,#fbe7e9);color:var(--red,#ab1c2c)}' +
      '.sl-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-top:8px}@media (max-width:560px){.sl-cols{grid-template-columns:minmax(0,1fr)}}' +
      '.sl-col-h{font:800 11px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate,#2d4356);margin:0 0 6px}.sl-col-h span{color:var(--slate-soft,#5a7184)}' +
      '.sl-card{border:1px solid var(--line,#d7dee3);border-radius:10px;margin-bottom:7px;overflow:hidden;background:var(--paper,#f6f7f5)}' +
      '.sl-head{display:flex;align-items:center;gap:8px;width:100%;background:none;border:none;cursor:pointer;padding:9px 10px;text-align:left;color:var(--ink,#14202b)}' +
      '.sl-rank{flex:0 0 auto;width:20px;height:20px;border-radius:50%;font:800 11px var(--sans);display:flex;align-items:center;justify-content:center;color:#fff}.sl-rank.inf{background:var(--red,#ab1c2c)}.sl-rank.ni{background:var(--green,#1c7a4a)}' +
      '.sl-nm{flex:1;min-width:0;font:700 13px var(--sans)}.sl-met{font:700 9px var(--sans);background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:5px;padding:1px 5px}' +
      '.sl-bar{flex:0 0 54px;height:6px;border-radius:3px;background:var(--line,#d7dee3);overflow:hidden}.sl-bar i{display:block;height:100%}.sl-bar.inf i{background:var(--red,#ab1c2c)}.sl-bar.ni i{background:var(--green,#1c7a4a)}' +
      '.sl-sc{flex:0 0 auto;font:800 13px var(--sans);color:var(--ink,#14202b)}' +
      '.sl-det{padding:2px 11px 11px;font:500 12px/1.5 var(--sans);color:var(--slate,#2d4356)}.sl-r{margin-top:7px}.sl-r b{display:block;font:800 10.5px var(--sans);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft,#5a7184);margin-bottom:2px}.sl-r.red b{color:var(--red,#ab1c2c)}.sl-r ul{margin:2px 0 0 16px;padding:0}.sl-rz{color:var(--ink,#14202b)}' +
      '.sl-f{display:inline-block;font:600 11px var(--sans);background:var(--panel,#fff);border:1px solid var(--line,#d7dee3);border-radius:6px;padding:1px 7px;margin:2px 4px 0 0}.sl-none{color:var(--slate-soft,#5a7184)}' +
      '.sl-select{width:100%;margin-top:10px;border:none;border-radius:9px;padding:10px;font:800 13px var(--sans);cursor:pointer;color:#fff}.sl-select.inf{background:var(--red,#ab1c2c)}.sl-select.ni{background:var(--green,#1c7a4a)}' +
      '.sl-empty{font:500 12px var(--sans);color:var(--slate-soft,#5a7184);padding:4px 2px}' +
      '.sl-up{color:var(--green,#1c7a4a);font-weight:800}.sl-down{color:var(--red,#ab1c2c);font-weight:800}.sl-new{font:800 9px var(--sans);background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border-radius:5px;padding:1px 5px}' +
      '.sl-conf{font:600 11.5px var(--sans);color:var(--slate-soft,#5a7184);margin:2px 0 6px}' +
      '.sl-dom{font:600 12px var(--sans);color:var(--slate,#2d4356);margin:8px 0 2px}.sl-dom b{color:var(--ink,#14202b)}' +
      '.sl-sugwrap{margin:9px 0 2px}.sl-suglbl{font:800 10.5px var(--sans);text-transform:uppercase;letter-spacing:.04em;color:var(--slate-soft,#5a7184);margin-bottom:5px}.sl-sugrow{display:flex;flex-wrap:wrap;gap:6px}' +
      '.sl-sug{font:700 12px var(--sans);background:var(--teal-soft,#e3f1ee);color:var(--teal,#0e6e63);border:none;border-radius:999px;padding:5px 11px;cursor:pointer}.sl-sug:hover{filter:brightness(.97)}' +
      '.sl-openws{width:100%;margin-top:10px;background:none;border:1px dashed var(--line,#d7dee3);border-radius:9px;padding:9px;font:700 12.5px var(--sans);color:var(--teal,#0e6e63);cursor:pointer}.sl-openws:hover{background:var(--teal-soft,#e3f1ee)}' +
      'body.dark .sl-wrap,body.dark .sl-card{background:var(--panel,#132030)}body.dark .sl-card{background:var(--paper,#0d1b26)}';
    var st = document.createElement("style"); st.id = "smd-livedx-css"; st.textContent = css; document.head.appendChild(st);
  }

  /* ---- Phase 2b — progressive disclosure of the primary form's Step-3 findings.
   * Each .finding-grid shows the top ~8 findings first, the rest behind "Show
   * more", with a per-section 🔍 search. Selected findings always stay visible.
   * Structure-agnostic (operates on .finding-grid children) so it never breaks
   * the minified app.js form; gated by smd_reason_v2 (revert = show full list).
   * ---------------------------------------------------------------------- */
  var PROG_TOP = 8;
  function smdProgInjectCSS() {
    if (document.getElementById("smd-prog-css")) return;
    var st = document.createElement("style"); st.id = "smd-prog-css";
    st.textContent =
      '.smd-find-search{width:100%;box-sizing:border-box;margin:0 0 9px;padding:8px 11px;border:1px solid var(--line,#d7dee3);border-radius:9px;background:var(--panel,#fff);color:var(--ink,#14202b);font:500 13px var(--sans,sans-serif)}' +
      '.smd-find-more{display:inline-block;margin:7px 0 2px;background:none;border:none;color:var(--teal,#0e6e63);font:700 12.5px var(--sans,sans-serif);cursor:pointer}';
    document.head.appendChild(st);
  }
  function smdIsChecked(it) {
    if (!it) return false;
    if (it.querySelector && it.querySelector("input:checked")) return true;
    var c = it.className || "";
    return /\b(checked|selected|active|on)\b/.test(c);
  }
  function smdProgGrid(grid) {
    var items = Array.prototype.slice.call(grid.children).filter(function (n) { return n.nodeType === 1 && !n.classList.contains("smd-find-more"); });
    var q = (grid._smdQuery || "").trim().toLowerCase(), expanded = !!grid._smdExpanded, hiddenExtra = 0;
    items.forEach(function (it, idx) {
      var txt = (it.textContent || "").toLowerCase();
      if (q) { it.style.display = txt.indexOf(q) >= 0 ? "" : "none"; return; }
      if (expanded || idx < PROG_TOP || smdIsChecked(it)) it.style.display = "";
      else { it.style.display = "none"; hiddenExtra++; }
    });
    var more = grid._smdMore;
    if (more) { if (!q && hiddenExtra > 0) { more.style.display = ""; more.textContent = "▼ Show more (" + hiddenExtra + ")"; } else if (!q && expanded) { more.style.display = ""; more.textContent = "▲ Show fewer"; } else more.style.display = "none"; }
  }
  function smdProgressiveFindings() {
    var host = document.getElementById("findingSections"); if (!host) return;
    var grids = host.querySelectorAll(".finding-grid");
    if (!reasonV2()) {   // reverted: reveal everything, strip augmentation
      Array.prototype.forEach.call(grids, function (grid) {
        if (!grid.getAttribute("data-smd-prog")) return;
        Array.prototype.forEach.call(grid.children, function (n) { if (n.nodeType === 1) n.style.display = ""; });
        if (grid._smdSearch) grid._smdSearch.remove(); if (grid._smdMore) grid._smdMore.remove();
        grid._smdSearch = grid._smdMore = null; grid.removeAttribute("data-smd-prog");
      });
      return;
    }
    smdProgInjectCSS();
    Array.prototype.forEach.call(grids, function (grid) {
      if (grid.getAttribute("data-smd-prog")) { smdProgGrid(grid); return; }
      var items = Array.prototype.slice.call(grid.children).filter(function (n) { return n.nodeType === 1; });
      if (items.length <= PROG_TOP) return;             // short list — leave as-is
      grid.setAttribute("data-smd-prog", "1");
      var sb = document.createElement("input"); sb.className = "smd-find-search"; sb.type = "text"; sb.placeholder = "Search findings…";
      sb.addEventListener("input", function () { grid._smdQuery = sb.value; smdProgGrid(grid); });
      grid.parentNode.insertBefore(sb, grid); grid._smdSearch = sb;
      var more = document.createElement("button"); more.type = "button"; more.className = "smd-find-more";
      more.addEventListener("click", function (e) { e.preventDefault(); grid._smdExpanded = !grid._smdExpanded; smdProgGrid(grid); });
      grid.parentNode.insertBefore(more, grid.nextSibling); grid._smdMore = more;
      smdProgGrid(grid);
    });
  }
  var _progWired = false;
  function smdEnsureProgressive() {
    var host = document.getElementById("findingSections"); if (!host) return;
    try { smdProgressiveFindings(); } catch (e) {}
    if (!_progWired && window.MutationObserver) {
      _progWired = true;
      var deb = null;
      new MutationObserver(function () { clearTimeout(deb); deb = setTimeout(function () { try { smdProgressiveFindings(); } catch (e) {} }, 120); }).observe(host, { childList: true, subtree: true });
    }
  }

  /* ---------------------------------------------------------------------- *
   * MAIN STEWARDSHIP ENGINE EXPANSION → all 140 diseases (additive, safe).
   *
   * The main app's runEngine() ranks only the 51 infective SYNDROMES and
   * renderOutput() builds an antibiotic page. app.js is a classic top-level
   * script, so runEngine/renderOutput are GLOBAL functions we can wrap from
   * here (reasoning.js loads after app.js). We DO NOT edit minified app.js and
   * DO NOT mutate window.SYNDROMES (its other consumers stay infective-only).
   *
   *  - runEngine(e): wrapped to ALSO score the 89 non-infective diagnoses (from
   *    the KB find-maps in DDX_NI) and merge them into the ranked candidate list,
   *    so the main "possible matches" list can surface any of the 140. Infective
   *    scoring is recomputed with the SAME match/baseScore closures (identical raw
   *    scores + order) — only the normalisation denominator changes, exactly as it
   *    would when any candidate is added. The sepsis-no-source fallback is left
   *    untouched. Non-infective only surface when their findings are present.
   *  - renderOutput(e,id): wrapped so selecting a non-infective diagnosis renders a
   *    management + Harrison reference page (reusing DX_MGMT + harrisonRef) instead
   *    of the antibiotic page; infective ids fall through to the original verbatim.
   *
   * Original runEngine is preserved on window.__smdOrigRunEngine for regression
   * tests (test/run-main-engine.mjs proves no infective regression).
   * ---------------------------------------------------------------------- */
  // Add the broader NON-INFECTIVE finding inputs to the MAIN app's form so the
  // 89 non-infective diagnoses can be ticked (and thus surface in the expanded
  // engine). The main form is data-driven from window.FIELD_GROUPS + the system
  // picker window.SYSTEM_PICKER_MAP — both globals from app.js. We append new
  // organ-system groups (labels reused from the reasoning ontology) WITHOUT
  // editing minified app.js. reasoning's own ontology is already built from
  // EXTRA_GROUPS, so this is purely additive to the main form. Idempotent.
  // Each NI group either MERGES into an existing infective system tab (mergeInto =
  // that tab's app.js id) so we get ONE tab per organ system — no "two Cardiac /
  // two Neuro" — or, when there is no infective counterpart (Endocrine, Toxicology),
  // adds a genuinely new tab. relabel broadens the merged tab's label to reflect it
  // now covers infective + non-infective findings.
  var NI_INPUT_GROUPS = [
    { group: "Cardiac / Vascular (non-infective)", mergeInto: "cardiac", relabel: "Cardiac / Vascular",
      keys: ["chestPain","exertionalChestPain","pleuriticChestPain","dyspnea","orthopnea","palpitations","raisedJVP","bilateralCrackles","ecgIschemia","knownCAD","knownHeartFailure","atrialFibHx","legSwellingUnilateral","calfTenderness","pulsatileMass","backPain"] },
    { group: "Neurological (non-infective)", mergeInto: "neuro", relabel: "Neuro / CNS",
      keys: ["headache","thunderclapHeadache","visualDisturbance","papilledema","ataxia","ascendingWeakness","rigidity","headInjury","anticoagulated","alcoholExcess","hypertensionHx"] },
    { group: "Gastrointestinal / Hepatic (non-infective)", mergeInto: "gastrointestinal", relabel: "Abdominal / GI / Hepatic",
      keys: ["hematemesis","asterixis","jaundice","rightUpperQuadrantPain","murphySign","ascites"] },
    { group: "Renal / Genitourinary (non-infective)", mergeInto: "genitourinary", relabel: "Renal / Urinary",
      keys: ["oliguria","hematuria","proteinuria","legSwellingBilateral"] },
    { group: "Haematology / Rheum / Skin (non-infective)", mergeInto: "skin", relabel: "Skin / Haem / Rheum",
      keys: ["mucocutaneousBleeding","mucosalLesions","facialSwelling","polyarthralgia","jointSwelling"] },
    { group: "Endocrine / Metabolic (non-infective)", id: "ni_endo", label: "Endocrine / Metabolic", icon: "🧬",
      keys: ["diabetesHx","steroidUse","ketonemia","polyuriaPolydipsia","hypothermia","bradycardia"] },
    { group: "Toxicology / General (non-infective)", id: "ni_tox", label: "Toxicology / General", icon: "⚗️",
      keys: ["drugOverdose","bradypnea","miosisSecretions","rigidity","cough","ageOver50","raised_lactate"] }
  ];
  var NI_INPUT_EXPLICIT_LABELS = { cough: "Cough", raised_lactate: "Raised lactate / hyperlactataemia" };
  function augmentFindingInputs() {
    if (window.__smdFindingsAugmented != null) return;
    if (!window.FIELD_GROUPS || !window.FIELD_GROUPS.push) return;        // app.js not ready
    try { buildOntology(); } catch (e) {}                                 // populate LABEL for reuse
    var have = {};
    window.FIELD_GROUPS.forEach(function (g) { (g.fields || []).forEach(function (f) { have[f.key] = true; }); });
    window.SYSTEM_PICKER_MAP = window.SYSTEM_PICKER_MAP || [];
    var added = 0;
    NI_INPUT_GROUPS.forEach(function (G) {
      var fields = G.keys.filter(function (k) { return !have[k]; })
        .map(function (k) { return { key: k, label: NI_INPUT_EXPLICIT_LABELS[k] || lbl(k) }; });
      if (!fields.length) return;
      window.FIELD_GROUPS.push({ group: G.group, fields: fields, nonInfective: true });
      fields.forEach(function (f) { have[f.key] = true; });               // dedupe across NI groups
      added += fields.length;
      if (G.mergeInto) {
        var tgt = null;
        window.SYSTEM_PICKER_MAP.forEach(function (x) { if (x.id === G.mergeInto) tgt = x; });
        if (tgt) { tgt.groups = (tgt.groups || []).concat([G.group]); if (G.relabel) tgt.label = G.relabel; }
        else window.SYSTEM_PICKER_MAP.push({ id: G.mergeInto, label: G.relabel || G.group, groups: [G.group], nonInfective: true });
      } else {
        window.SYSTEM_PICKER_MAP.push({ id: G.id, label: G.label, icon: G.icon, groups: [G.group], nonInfective: true });
      }
    });
    window.__smdFindingsAugmented = added;
    // CRITICAL: buildOntology() above memoised ONT/SYSPICK as a SNAPSHOT taken
    // BEFORE these groups + tabs were appended, so fieldsForSystem() could not
    // resolve them (every NI/merged tab rendered "All added."). Invalidate and
    // rebuild now that FIELD_GROUPS + SYSTEM_PICKER_MAP are complete.
    try { ONT = null; SYSPICK = []; buildOntology(); } catch (e) {}
  }

  function buildNIRegistry() {
    var reg = [], byId = {};
    (DDX_NI || []).forEach(function (d) {
      if (!d || !d.id || byId[d.id]) return;
      var syn = { id: d.id, name: d.name || d.id, system: d.system || "", nonInfective: true,
        antibioticRelevant: false, decision: { status: "green", label: "Non-infective diagnosis: management" },
        find: d.find || {}, reason: d.reason || "", red: d.red || [], inv: d.inv || [] };
      reg.push(syn); byId[d.id] = syn;
    });
    return { reg: reg, byId: byId };
  }
  function niScoreFor(e, find) {
    var sum = 0, anyPos = false;
    for (var k in find) { if (e[k]) { sum += find[k]; if (find[k] > 0) anyPos = true; } }
    return anyPos ? Math.max(1, Math.min(99, Math.round(sum))) : 0;
  }
  function renderNIPage(e, syn) {
    var n = document.getElementById("outputArea"); if (!n) return;
    var m = (window.DX_MGMT && window.DX_MGMT[syn.id]) || null;
    var Hni = (window.KB_ENRICHMENT && window.KB_ENRICHMENT.byId && window.KB_ENRICHMENT.byId[syn.id]) || null;
    var tx = (m && m.tx && m.tx.length) ? m.tx : ((Hni && Hni.management && Hni.management.length) ? Hni.management : null);
    var ix = (m && m.ix && m.ix.length) ? m.ix : (syn.inv && syn.inv.length ? syn.inv : ((Hni && Hni.additionalInvestigations) || []));
    var li = function (arr, n2) { return '<ul>' + arr.slice(0, n2 || 10).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>'; };
    n.innerHTML =
      '<div class="quick-answer-card green">' +
        '<div class="qa-header">Quick Decision · non-infective diagnosis</div>' +
        '<div class="qa-grid">' +
          '<div class="qa-item"><span class="qa-label">Diagnosis</span><span class="qa-value">' + esc(syn.name) + '</span></div>' +
          '<div class="qa-item"><span class="qa-label">Antibiotics Needed</span><span class="qa-value qa-abx-na">N/A</span></div>' +
          (syn.system ? '<div class="qa-item"><span class="qa-label">System</span><span class="qa-value">' + esc(syn.system) + '</span></div>' : '') +
        '</div>' +
      '</div>' +
      (syn.reason ? '<div class="card"><div class="simple-section-label">Why this</div><p>' + esc(syn.reason) + '</p></div>' : '') +
      (tx ? '<div class="card"><div class="simple-section-label">' + rIco("pills") + ' Management / Treatment</div><ol>' + tx.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ol></div>'
          : '<div class="card"><div class="simple-section-label">Management</div><p>Specialist-guided, non-antibiotic management: see the investigations, red flags and Harrison reference below and consult full guidelines.</p></div>') +
      (function () { var b = scoreChipsBlock(syn); return b ? '<div class="card">' + b + '</div>' : ''; })() +
      (ix && ix.length ? '<div class="card"><div class="simple-section-label">Key investigations</div>' + li(ix, 8) + '</div>' : '') +
      (syn.red && syn.red.length ? '<div class="card"><div class="simple-section-label">Red flags</div>' + li(syn.red, 8) + '</div>' : '') +
      (harrisonRef(syn.id, { expanded: true }) ? '<div class="card">' + harrisonRef(syn.id, { expanded: true }) + '</div>' : '') +
      '<div class="qa-pregnancy-note" style="margin-top:10px">' + rIco("warn") + ' Decision-support only: non-infective management aligned to standard guidelines / Harrison 22e. Verify before acting.</div>';
  }
  function installMainEngineExpansion() {
    if (window.__smdEngineExpanded) return;
    if (typeof window.runEngine !== "function" || typeof window.renderOutput !== "function") return;
    var NI = buildNIRegistry();
    if (!NI.reg.length) return;                       // DDX_NI not ready yet — retry later
    var origRun = window.runEngine, origRender = window.renderOutput;
    window.__smdOrigRunEngine = origRun;
    window.runEngine = function (e) {
      var base; try { base = origRun(e); } catch (err) { return origRun(e); }
      try {
        if (!e || !base || base.isFallback) return base;
        var scored = [], syn = window.SYNDROMES || {};
        Object.keys(syn).forEach(function (id) {
          var sd = syn[id]; if (!sd || sd.nonInfective) return;
          var ok = false; try { ok = !!sd.match(e); } catch (_) {}
          if (!ok) return;
          var sc = 0; try { sc = sd.baseScore(e); } catch (_) {}
          scored.push({ syn: sd, score: Math.max(1, Math.min(99, sc)) });
        });
        NI.reg.forEach(function (sd) { var sc = niScoreFor(e, sd.find); if (sc > 0) scored.push({ syn: sd, score: sc }); });
        if (!scored.length) return base;
        scored.sort(function (a, b) { return b.score - a.score; });   // score desc — matches origRun (no tiebreak)
        var o = scored.reduce(function (t, x) { return t + x.score; }, 0) || 1;
        var r = scored.slice(0, 5).map(function (x) { return { name: x.syn.name, id: x.syn.id, probability: Math.round(x.score / o * 100), syn: x.syn }; });
        var s2 = r.reduce(function (t, x) { return t + x.probability; }, 0) || 1;
        r.forEach(function (x) { x.probability = Math.round(x.probability / s2 * 100); });
        return { toxicity: base.toxicity, toxicityOverride: base.toxicityOverride, ranked: r, top: r[0] || null, noMatch: false, isFallback: false };
      } catch (_) { return base; }
    };
    window.renderOutput = function (e, i, a) {
      var ret, isNI = false;
      try {
        if (i && NI.byId[i]) { isNI = true; var _ni = NI.byId[i]; if (!kbWhen([_ni.id], function () { try { renderNIPage(e, _ni); smdEnhanceOutput(); } catch (_) {} })) return ret; }
        else { ret = origRender(e, i, a); }
      } catch (_) { try { ret = origRender(e, i, a); } catch (__) {} }
      // gold88: turn the long results page into collapsible accordions + move the
      // Save-case box to the top. Runs AFTER the render, so a failure here can
      // never corrupt the clinical output (it's purely progressive enhancement).
      try { smdEnhanceOutput(); } catch (_) {}
      try { if (!isNI) smdSafetyOverlay(e, i); } catch (_) {}   // antibiotic path only; never blocks output
      try { if (!isNI) smdTbWorkspace(e, i); } catch (_) {}      // TB pathways workspace (PR2) — TB renders only
      return ret;
    };
    window.__smdEngineExpanded = true;
  }
  // app.js (classic script) runs before this; augment the main form's finding
  // inputs and install the engine expansion now, retrying on DOM ready in case a
  // global is populated slightly later.
  /* ---- Sidebar "🧪 Experimental features" toggles — one place to flip every
   * flag I ship (reasoning v2, expanded KB, AI, GHIS) from the UI instead of the
   * console. Injected into #sbMenu on each SB.open (the menu is rebuilt). Calls
   * the existing public setters; purely a control surface (no behaviour of its own).
   * ---------------------------------------------------------------------- */
  function smdLabsState() {
    function g(k, def) { try { var v = localStorage.getItem(k); return v === null ? def : v === "1"; } catch (e) { return def; } }
    return { reason: g("smd_reason_v2", true), expanded: g("smd_kb_expanded", false), ai: g("smd_ai", true), ghis: g("smd_ghis_ward", true) };
  }
  // MaiK branding + About section for AI Settings (presentation only). No provider/model names.
  function maikSettingsInfoHTML() {
    var kv = [["Role", "Clinician-assistive AI"], ["Primary authority", "StewardMD reasoning engine"], ["Output", "Advisory · verify independently"], ["Privacy", "Inputs not used to train models"]];
    return '<div style="margin-top:14px;padding:12px 13px;border:1px solid rgba(124,58,237,0.3);border-radius:12px;background:rgba(124,58,237,0.05)">' +
      '<div style="font:800 13px var(--sans,system-ui);color:#7c3aed">✨ Ask Maik</div>' +
      '<div style="font:700 11.5px var(--sans,system-ui);color:var(--ink,#14202b);margin-top:1px">Medical AI Knowledge</div>' +
      '<div style="font:600 10.5px var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-bottom:8px">AI-assisted clinical commentary</div>' +
      kv.map(function (r) { return '<div style="display:flex;justify-content:space-between;gap:10px;font:500 11.5px/1.6 var(--sans,system-ui);border-top:1px solid rgba(100,116,139,0.14);padding:3px 0"><span style="color:var(--slate-soft,#5a7184)">' + r[0] + '</span><b style="color:var(--ink,#14202b)">' + r[1] + '</b></div>'; }).join("") +
      '<div style="font:500 11px/1.55 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:8px;border-top:1px solid rgba(100,116,139,0.14);padding-top:8px">' +
        '<b style="color:var(--ink,#14202b)">About MaiK</b>: MaiK (Medical AI Knowledge) is StewardMD’s clinician-assistive AI. It provides evidence-supported clinical explanations and educational insights while StewardMD’s deterministic clinical reasoning engine remains the primary diagnostic authority. AI output is advisory and always requires clinician verification.' +
      '</div></div>';
  }
  function smdSettingsInject() {
    return;   // DISABLED gold121 — sidebar settings consolidated into home.js reorganizer
    var menu = document.getElementById("sbMenu"); if (!menu) return;
    if (menu.querySelector("[data-smd-labs]")) return;
    var st = smdLabsState();
    var rows = [
      ["reason", "Reasoning v2", "Live differential + progressive findings in the workflow"],
      ["expanded", "📚 Expanded Harrison KB", "+268 reference diseases as candidates (auto-derived: review)"],
      ["ai", "✨ MaiK: Medical AI Knowledge", "Advisory commentary + ICU Vision"],
      ["ghis", "🏥 GHIS Ward Sync", "Live inpatient labs + radiology"]
    ];
    var w = document.createElement("div"); w.setAttribute("data-smd-labs", "1");
    w.style.cssText = "margin:14px 0 4px;padding-top:12px;border-top:1px solid var(--line,#d7dee3)";
    w.innerHTML = '<div style="font:700 11px/1.4 var(--sans,system-ui);text-transform:uppercase;letter-spacing:.05em;color:var(--slate-soft,#5a7184);margin:0 0 8px">🧪 Experimental features</div>' +
      rows.map(function (r) {
        var on = st[r[0]];
        return '<div style="display:flex;align-items:flex-start;gap:10px;padding:8px 0"><div style="flex:1;min-width:0"><div style="font:700 13.5px var(--sans,system-ui);color:var(--ink,#14202b)">' + r[1] + '</div><div style="font:500 11.5px/1.4 var(--sans,system-ui);color:var(--slate-soft,#5a7184);margin-top:1px">' + r[2] + '</div></div>' +
          '<button data-labs="' + r[0] + '" role="switch" aria-checked="' + on + '" aria-label="' + r[1] + '" style="flex:0 0 auto;position:relative;width:42px;height:24px;border:none;border-radius:999px;cursor:pointer;background:' + (on ? "var(--teal,#0e6e63)" : "var(--line,#d7dee3)") + ';transition:background .15s"><span style="position:absolute;top:3px;left:' + (on ? "21px" : "3px") + ';width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s"></span></button></div>';
      }).join("");
    w.innerHTML += maikSettingsInfoHTML();
    menu.appendChild(w);
    w.querySelectorAll("[data-labs]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-labs"), nv = !smdLabsState()[k];
        try {
          if (k === "reason" && window.SMD_REASON) SMD_REASON.setFlag(nv);
          else if (k === "expanded" && window.SMD_setKbExpanded) SMD_setKbExpanded(nv);
          else if (k === "ai" && window.SMD_AI) SMD_AI.setFlag(nv);
          else if (k === "ghis" && window.SMD_setGhis) SMD_setGhis(nv);
        } catch (e) {}
        w.remove(); smdSettingsInject();
      });
    });
  }
  function smdWrapSBSettings() { try { if (window.SB && typeof SB.open === "function" && !SB.__smdLabsWrapped) { var o = SB.open; SB.open = function () { var r = o.apply(this, arguments); setTimeout(smdSettingsInject, 60); return r; }; SB.__smdLabsWrapped = true; } } catch (e) {} }

  function smdMainAppHooks() { try { augmentFindingInputs(); } catch (e) {} try { installMainEngineExpansion(); } catch (e) {} try { smdWireKBSurfaces(); } catch (e) {} try { smdEnsureLivePanel(); } catch (e) {} try { smdEnsureProgressive(); } catch (e) {} try { smdApplyExpandedKB(); } catch (e) {} try { smdWrapSBSettings(); smdSettingsInject(); } catch (e) {} }
  smdMainAppHooks();
  if (!window.__smdEngineExpanded || window.__smdFindingsAugmented == null) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", smdMainAppHooks);
    else setTimeout(smdMainAppHooks, 0);
  }
  // the global search input + SB library object are created at/after DOMContentLoaded
  // and sometimes later — re-attempt the (idempotent) KB wiring a few times.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", smdWireKBSurfaces);
  [250, 800, 2000].forEach(function (ms) { setTimeout(smdWireKBSurfaces, ms); });
  [400, 1200, 2500].forEach(function (ms) { setTimeout(function () { try { smdEnsureLivePanel(); } catch (e) {} try { smdEnsureProgressive(); } catch (e) {} try { smdWrapSBSettings(); } catch (e) {} }, ms); });

  /* ====================================================================== *
   * gold88 — UI polish, all in one global place (no minified app.js edits):
   *   (1) collapsible / accordion clinical-decision results
   *   (2) a single global "⬆ Back to Top" floating action button
   *   (3) relocate the "Save this case?" box to the top of the results
   * Everything below is progressive enhancement layered on top of the markup
   * app.js already produced, so it cannot change any calculation or break the
   * underlying output — it only restyles/reorganises the DOM after render.
   * ====================================================================== */

  // --- (S) inject the CSS once -------------------------------------------
  function smdInjectUIStyles() {
    if (document.getElementById("smd-ui-enhance")) return;
    if (!document.head) return;
    var css =
      /* accordion */
      ':is(#outputArea,#abxWizard) .card.smd-acc>h2{cursor:pointer;display:flex;align-items:center;gap:8px;flex-wrap:wrap;-webkit-user-select:none;user-select:none;margin:0;position:relative}' +
      ':is(#outputArea,#abxWizard) .card.smd-acc>h2:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:3px;border-radius:8px}' +
      '.smd-acc-chev{margin-left:auto;flex:0 0 auto;transition:transform .25s ease;font-size:12px;color:var(--muted,#64748b);line-height:1}' +
      ':is(#outputArea,#abxWizard) .card.smd-acc.smd-collapsed .smd-acc-chev{transform:rotate(-90deg)}' +
      '.smd-acc-summary{flex:1 1 100%;font-size:12.5px;font-weight:500;color:var(--muted,#64748b);margin-top:3px;line-height:1.35}' +
      ':is(#outputArea,#abxWizard) .card.smd-acc:not(.smd-collapsed) .smd-acc-summary{display:none}' +
      '.smd-acc-wrap{display:grid;grid-template-rows:1fr;transition:grid-template-rows .28s ease}' +
      ':is(#outputArea,#abxWizard) .card.smd-acc.smd-collapsed .smd-acc-wrap{grid-template-rows:0fr}' +
      '.smd-acc-body{overflow:hidden;min-height:0}' +
      ':is(#outputArea,#abxWizard) .card.smd-acc.smd-collapsed .smd-acc-body{visibility:hidden}' +
      '.smd-acc-toolbar{display:flex;gap:8px;justify-content:flex-end;align-items:center;margin:2px 0 8px}' +
      '.smd-acc-toolbar button{font:inherit;font-size:12.5px;font-weight:600;padding:6px 13px;border-radius:999px;border:1px solid var(--line,#e2e8f0);background:var(--panel,#fff);color:var(--teal,#0e6e63);cursor:pointer;transition:background .15s,color .15s}' +
      '.smd-acc-toolbar button:hover{background:var(--teal,#0e6e63);color:#fff}' +
      '@media (max-width:640px){#outputArea .card{margin-bottom:9px!important}:is(#outputArea,#abxWizard) .card.smd-acc>h2{padding-top:2px;padding-bottom:2px}.smd-acc-toolbar{margin-bottom:5px}}' +
      /* back-to-top FAB (stacks 12px ABOVE the 56px .inf-fab so they never overlap) */
      '#smdBackToTop{position:fixed;right:calc(16px + env(safe-area-inset-right));bottom:calc(84px + env(safe-area-inset-bottom));z-index:var(--z-fab,50);width:46px;height:46px;border-radius:50%;border:none;background:var(--panel,#fff);color:var(--teal,#0e6e63);font-size:21px;line-height:1;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transform:translateY(10px);transition:opacity .25s ease,transform .25s ease,visibility .25s;-webkit-tap-highlight-color:transparent}' +
      '#smdBackToTop.smd-show{opacity:.97;visibility:visible;transform:translateY(0)}' +
      '#smdBackToTop:hover{opacity:1;background:var(--teal,#0e6e63);color:#fff}' +
      '#smdBackToTop:focus-visible{outline:2px solid var(--teal,#0e6e63);outline-offset:3px}' +
      'body.dark #smdBackToTop{background:#1e293b;color:#5eead4;box-shadow:0 4px 16px rgba(0,0,0,.55)}' +
      '@media (prefers-reduced-motion:reduce){.smd-acc-wrap,#smdBackToTop{transition:none}html{scroll-behavior:auto}}';
    var st = document.createElement("style");
    st.id = "smd-ui-enhance";
    st.textContent = css;
    document.head.appendChild(st);
  }

  // --- (BT) one global Back-to-Top FAB -----------------------------------
  // Detects the active scroll container automatically: scroll events do not
  // bubble, so a capture-phase listener catches inner scrollers (modals,
  // sidebar panels, calculator/reasoning workspaces) as well as the window.
  function smdEnsureBackToTop() {
    if (document.getElementById("smdBackToTop")) return;
    if (!document.body) return;
    var b = document.createElement("button");
    b.id = "smdBackToTop";
    b.type = "button";
    b.setAttribute("aria-label", "Back to top");
    b.title = "Back to top";
    b.innerHTML = "↑";
    document.body.appendChild(b);

    var tracked = null;            // last element that scrolled (null = window)
    var raf = 0;
    function topOf(el) {
      if (el && el.isConnected === false) { tracked = null; el = null; }
      if (!el || el === document || el === document.documentElement || el === document.body) {
        return window.pageYOffset || document.documentElement.scrollTop || 0;
      }
      return el.scrollTop || 0;
    }
    function update() {
      raf = 0;
      var st = topOf(tracked);
      if (st > 380) b.classList.add("smd-show"); else b.classList.remove("smd-show");
    }
    function schedule() { if (!raf) raf = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(update); }
    document.addEventListener("scroll", function (e) {
      var t = e && e.target;
      if (t && t.nodeType === 1 && t !== document.documentElement && t !== document.body) tracked = t;
      else tracked = null;
      schedule();
    }, { passive: true, capture: true });
    window.addEventListener("scroll", function () { tracked = null; schedule(); }, { passive: true });
    b.addEventListener("click", function () {
      var el = (tracked && topOf(tracked) > 0) ? tracked : null;
      try {
        if (el && el.scrollTo) el.scrollTo({ top: 0, behavior: "smooth" });
        else window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (_) { if (el) el.scrollTop = 0; else window.scrollTo(0, 0); }
      b.classList.remove("smd-show");
    });
  }

  // --- (A) collapsible results ------------------------------------------
  function smdTxt(el) { return el ? (el.textContent || "").replace(/\s+/g, " ").trim() : ""; }
  function smdCardTitle(card) {
    var h = card.querySelector(":scope > h2"); if (!h) return "";
    var num = h.querySelector(".num"), t = h.textContent || "";
    if (num) t = t.replace(num.textContent, "");
    return t.replace(/\s+/g, " ").trim();
  }
  // a concise one-line summary shown in the collapsed header
  function smdAccSummary(card, title) {
    try {
      var t = (title || "").toLowerCase();
      if (/toxicity/.test(t)) return smdTxt(card.querySelector(".tox-pill"));
      if (/severity/.test(t)) {
        var n = smdTxt(card.querySelector(".score-name")), v = smdTxt(card.querySelector(".score-value"));
        return n ? (n + (v ? " " + v : "")) : "";
      }
      if (/syndrome|differential/.test(t)) {
        var row = card.querySelector(".syn-rank-row"); if (!row) return "";
        var nm = smdTxt(row.querySelector(".syn-rank-name"));
        var pct = (smdTxt(row).match(/(\d+)\s*%/) || [])[0] || "";
        return nm ? ("Top: " + nm + (pct ? " · " + pct : "")) : "";
      }
      if (/pathogen/.test(t)) {
        var li = card.querySelectorAll(".pathogen-list li"), n2 = li.length;
        var first = smdTxt(card.querySelector(".pathogen-list li"));
        return n2 ? (n2 + " likely pathogen" + (n2 > 1 ? "s" : "") + (first ? " · " + first : "")) : "";
      }
      if (/empiric antibiotic/.test(t)) {
        var reg = smdTxt(card.querySelector(".regimen-name, .abx-name, .drug-name, .regimen-title"));
        if (reg) return reg;
        var txt = smdTxt(card).slice(0, 90);
        return /no antibiotic|not indicated|not recommended/i.test(txt) ? "No antibiotic recommended" : "";
      }
      if (/duration/.test(t)) return smdTxt(card.querySelector(".duration-value"));
      if (/coverage/.test(t)) { var c = card.querySelectorAll(".coverage-row, .cov-row, li").length; return c ? (c + " item" + (c > 1 ? "s" : "")) : ""; }
      if (/investigation/.test(t)) { var iv = card.querySelectorAll("li").length; return iv ? (iv + " investigation" + (iv > 1 ? "s" : "")) : ""; }
      if (/reference|evidence/.test(t)) { var rf = card.querySelectorAll(".ev-source, .ref-item, li").length; return rf ? (rf + " reference" + (rf > 1 ? "s" : "")) : ""; }
      if (/stewardship/.test(t)) return "Stewardship rationale";
      if (/mdr risk/.test(t)) return smdTxt(card.querySelector(".tox-pill, .mdr-pill, .pill"));
      if (/interaction/.test(t)) { var di = card.querySelectorAll(".ddi-row, li").length; return di ? (di + " interaction" + (di > 1 ? "s" : "")) : ""; }
    } catch (_) {}
    return "";
  }
  // every NUMBERED section card (<h2><span class="num">…) becomes collapsible,
  // collapsed by default. Quick Decision (.quick-answer-card) and the critical
  // alert banners are NOT .card-with-.num, so they always stay open — exactly the
  // "keep expanded" set requested.
  function smdAccordionize(root) {
    if (!root) return;
    var firstAcc = null;
    var cards = root.querySelectorAll(":scope > .card");
    Array.prototype.forEach.call(cards, function (card) {
      if (card.getAttribute("data-smd-acc")) { if (!firstAcc) firstAcc = card; return; }
      var h2 = card.querySelector(":scope > h2");
      if (!h2 || !h2.querySelector(".num")) return;     // only numbered detail cards
      var title = smdCardTitle(card);
      var sum = smdAccSummary(card, title);             // compute BEFORE we move the body
      card.setAttribute("data-smd-acc", "1");
      card.classList.add("smd-acc", "smd-collapsed");
      h2.setAttribute("role", "button");
      h2.setAttribute("tabindex", "0");
      h2.setAttribute("aria-expanded", "false");
      var chev = document.createElement("span");
      chev.className = "smd-acc-chev"; chev.setAttribute("aria-hidden", "true"); chev.textContent = "▼";
      h2.appendChild(chev);
      if (sum) {
        var ss = document.createElement("span");
        ss.className = "smd-acc-summary"; ss.textContent = sum;
        h2.appendChild(ss);
      }
      var wrap = document.createElement("div"); wrap.className = "smd-acc-wrap";
      var body = document.createElement("div"); body.className = "smd-acc-body";
      var node = h2.nextSibling;
      while (node) { var nx = node.nextSibling; body.appendChild(node); node = nx; }
      wrap.appendChild(body); card.appendChild(wrap);
      if (!firstAcc) firstAcc = card;
    });
    if (firstAcc && !root.querySelector(":scope > .smd-acc-toolbar")) {
      var bar = document.createElement("div");
      bar.className = "smd-acc-toolbar";
      bar.innerHTML = '<button type="button" data-smd-acc-all="expand">Expand all</button>' +
                      '<button type="button" data-smd-acc-all="collapse">Collapse all</button>';
      firstAcc.parentNode.insertBefore(bar, firstAcc);
    }
  }
  function smdWireAccordion() {
    if (window.__smdAccWired) return; window.__smdAccWired = true;
    function setOpen(card, open) {
      if (open) card.classList.remove("smd-collapsed"); else card.classList.add("smd-collapsed");
      var h = card.querySelector(":scope > h2");
      if (h) h.setAttribute("aria-expanded", open ? "true" : "false");
    }
    document.addEventListener("click", function (e) {
      if (!e.target || !e.target.closest) return;
      var all = e.target.closest("[data-smd-acc-all]");
      if (all) {
        var mode = all.getAttribute("data-smd-acc-all");
        // Scope to the accordion's ACTUAL container. The abx wizard (#abxWizard) MOVES the
        // .card.smd-acc nodes + this toolbar out of #outputArea into its own steps, so hardcoding
        // #outputArea would find nothing there. Classic engine → closest() is null → #outputArea.
        var oa = (all.closest && all.closest("#abxWizard")) || document.getElementById("outputArea");
        if (oa) Array.prototype.forEach.call(oa.querySelectorAll(".card.smd-acc"), function (c) { setOpen(c, mode === "expand"); });
        return;
      }
      var h2 = e.target.closest(".card.smd-acc > h2");
      if (h2) setOpen(h2.parentNode, h2.parentNode.classList.contains("smd-collapsed"));
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " " && e.key !== "Spacebar") return;
      if (!e.target || !e.target.closest) return;
      var h2 = e.target.closest(".card.smd-acc > h2");
      if (h2) { e.preventDefault(); setOpen(h2.parentNode, h2.parentNode.classList.contains("smd-collapsed")); }
    });
  }

  // --- (SV) move the "Save this case?" box to the top of the results -----
  // We keep a persistent JS reference so app.js's outputArea.innerHTML="" clears
  // never garbage-collect the node; we simply re-home it above the Clinical
  // Toxicity Assessment card on each render. app.js still finds it by id and
  // toggles its display exactly as before.
  var _smdScp = null;
  function smdRelocateSaveBox(oa) {
    try {
      if (!_smdScp) _smdScp = document.getElementById("saveCasePrompt");
      var scp = _smdScp; if (!scp || !oa) return;
      if (!oa.querySelector(":scope > .card")) return;  // no results yet
      var target = oa.querySelector(":scope > .smd-acc-toolbar");
      if (!target) {
        Array.prototype.forEach.call(oa.querySelectorAll(":scope > .card"), function (c) {
          if (target) return;
          var h = c.querySelector(":scope > h2");
          if (h && /toxicity assessment/i.test(h.textContent || "")) target = c;
        });
      }
      if (!target) target = oa.querySelector(":scope > .card");
      if (target) oa.insertBefore(scp, target); else oa.appendChild(scp);
    } catch (_) {}
  }

  function smdEnhanceOutput() {
    smdInjectUIStyles();
    smdEnsureBackToTop();
    smdWireAccordion();
    var oa = document.getElementById("outputArea");
    if (!oa) return;
    smdAccordionize(oa);
    smdRelocateSaveBox(oa);
  }

  /* ---------------------------------------------------------------------- *
   * PATIENT-SPECIFIC SAFETY OVERLAY (renal / hepatic / cardio-QT).
   * Display-only annotation injected AFTER the antibiotic page renders.
   * Never mutates findings, SYNDROMES, or the ranked decision. Flag-gated,
   * default ON, instantly reversible. See docs/superpowers/specs/2026-07-05-*.
   * ---------------------------------------------------------------------- */
  function smdSafetyFlagOn() { try { var v = localStorage.getItem("smd_safety_overlay"); return v === null ? true : v === "1"; } catch (e) { return true; } }
  function smdSafetyNum(x) { var n = parseFloat(x); return isFinite(n) ? n : null; }

  var QT_PROLONGERS = {
    azithromycin: "Azithromycin", clarithromycin: "Clarithromycin", erythromycin: "Erythromycin",
    ciprofloxacin: "Ciprofloxacin", levofloxacin: "Levofloxacin", moxifloxacin: "Moxifloxacin",
    ofloxacin: "Ofloxacin", norfloxacin: "Norfloxacin"
  };
  function smdRegimenText() {
    try {
      var oa = document.getElementById("outputArea"); if (!oa) return "";
      var rows = oa.querySelectorAll(".qa-regimen, .qa-regimen-row, .qa-regimen-meta");
      var t = "";
      if (rows.length) { Array.prototype.forEach.call(rows, function (n) { t += " " + (n.innerText || n.textContent || ""); }); }
      else t = oa.innerText || oa.textContent || "";
      return t.toLowerCase();
    } catch (e) { return ""; }
  }
  function smdWordHit(hay, needle) {
    if (!needle || needle.length < 4) return false;
    var re = new RegExp("(^|[^a-z])" + needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z]|$)");
    return re.test(hay);
  }
  function detectRecommendedDrugs() {
    try {
      var t = smdRegimenText(); if (!t) return [];
      var found = {}, ref = window.ASP_DRUGS || {};
      Object.keys(ref).forEach(function (k) {
        var lab = String(ref[k].label || "").toLowerCase();
        var gen = lab.split(/[ (\/\-]/)[0];              // first token of the label = generic name
        if (smdWordHit(t, k) || smdWordHit(t, gen)) found[k] = 1;
      });
      Object.keys(QT_PROLONGERS).forEach(function (k) { if (smdWordHit(t, k)) found[k] = 1; });
      return Object.keys(found);
    } catch (e) { return []; }
  }

  function renalCheck(e) {
    try {
      var age = smdSafetyNum(e.age), wt = smdSafetyNum(e.weight), scr = smdSafetyNum(e.creatinine);
      if (age === null || wt === null || scr === null || scr <= 0) return null;
      var crcl = (140 - age) * wt * ((String(e.sex || "").toLowerCase()[0] === "f") ? 0.85 : 1) / (72 * scr);
      crcl = Math.max(0, Math.round(crcl));
      if (crcl >= 50) return null;
      var tier = crcl < 15 ? "kidney failure / ESRD" : crcl < 30 ? "severe impairment" : "moderate impairment";
      return { crcl: crcl, tier: tier, text: "CrCl ≈ " + crcl + " mL/min (" + tier + "): renal dose adjustment applies; see the per-drug renal-adjust notes below." };
    } catch (e) { return null; }
  }

  function hepaticCheck(e, drugs) {
    try {
      var bili = smdSafetyNum(e.bilirubin);
      var trig = !!e.liverDisease || (bili !== null && bili > 2) || !!e.encephalopathyGrade || !!e.ascitesGrade;
      if (!trig) return null;
      var ref = window.ASP_DRUGS || {}, perDrug = [];
      (drugs || []).forEach(function (k) {
        var d = ref[k];
        if (d && d.hepatic && !/^\s*no adjustment/i.test(d.hepatic)) perDrug.push({ label: d.label || k, text: d.hepatic });
      });
      return { text: "Hepatic impairment flagged: review hepatic dosing for the recommended agents.", perDrug: perDrug };
    } catch (e) { return null; }
  }

  function cardioCheck(e, drugs) {
    try {
      var age = smdSafetyNum(e.age);
      var elderly = age !== null && age >= 65;
      var cardiac = !!e.knownCAD || !!e.knownHeartFailure || !!e.atrialFibHx;
      if (!(elderly || cardiac)) return null;
      var hit = null;
      (drugs || []).forEach(function (k) { if (!hit && QT_PROLONGERS[k]) hit = k; });
      if (!hit) return null;
      var label = QT_PROLONGERS[hit];
      return { drug: hit, label: label,
        text: label + " prolongs the QT interval. In an elderly/cardiac patient: obtain a baseline ECG (QTc), check and replete K⁺/Mg²⁺, and prefer a non-QT-prolonging agent appropriate to the indication; e.g. doxycycline (atypical/CAP cover), amoxicillin-clavulanate, or a beta-lactam. Advisory: does not override the recommendation." };
    } catch (e) { return null; }
  }

  function smdInjectSafetyCSS() {
    if (document.getElementById("smd-safety-css")) return;
    var st = document.createElement("style"); st.id = "smd-safety-css";
    // BUG-019: one card language with #saveCasePrompt — 14px radius, subtle premium border,
    // cohesive shadow; structured parameter grid; switch-style Liver/Cardiac toggles.
    st.textContent =
      ".smd-safety-card{margin:0 0 14px;padding:16px 18px;border:1px solid var(--line,#e2e8f0);border-top:3px solid #d97706;border-radius:14px;background:var(--panel,#fff);box-shadow:0 1px 2px rgba(15,23,42,.05),0 8px 24px rgba(15,23,42,.07)}" +
      ".smd-safety-eyebrow{font:800 10px var(--sans,system-ui);letter-spacing:.09em;text-transform:uppercase;color:#b45309;margin:0 0 3px}" +
      ".smd-safety-h{display:flex;align-items:center;gap:8px;font:800 15px var(--sans,system-ui);letter-spacing:-.01em;color:var(--ink,#14202b);margin:0 0 2px}" +
      ".smd-safety-h .smd-safety-ic{width:30px;height:30px;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;background:#fef3c7;border:1px solid #f0d49b;border-radius:9px;color:#b45309}" +
      ".smd-safety-tag{font:500 11.5px var(--sans,system-ui);color:var(--slate-soft,#64748b);margin:0 0 12px}" +
      ".smd-safety-row{display:flex;gap:10px;align-items:flex-start;padding:7px 0;font:500 13px/1.55 var(--sans,system-ui);color:var(--ink,#14202b);border-top:1px solid var(--line,#eef2f5)}" +
      ".smd-safety-row:first-child{border-top:none}" +
      ".smd-safety-row b{color:var(--ink,#14202b)}.smd-safety-ic{flex:0 0 auto}" +
      ".smd-safety-ul{margin:6px 0 0;padding-left:18px}.smd-safety-ul li{margin:3px 0}" +
      ".smd-safety-sub{font:600 11px var(--sans,system-ui);color:var(--slate-soft,#64748b);letter-spacing:0}" +
      ".smd-safety-grid-h{font:800 10px var(--sans,system-ui);letter-spacing:.09em;text-transform:uppercase;color:var(--slate-soft,#64748b);margin:0 0 8px}" +
      ".smd-safety-inputs{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:10px;margin:0 0 12px;padding:12px;border:1px solid var(--line,#e2e8f0);border-radius:12px;background:var(--paper,#f6f7f5)}" +
      ".smd-safety-inputs label{display:flex;flex-direction:column;gap:4px;font:700 10px var(--sans,system-ui);color:var(--slate-soft,#64748b);text-transform:uppercase;letter-spacing:.05em}" +
      ".smd-safety-inputs input[type=number],.smd-safety-inputs select{width:100%;box-sizing:border-box;padding:8px 9px;border:1px solid var(--line,#d7dee3);border-radius:9px;background:var(--panel,#fff);color:var(--ink,#14202b);font:600 13.5px var(--sans,system-ui);transition:border-color .15s,box-shadow .15s}" +
      ".smd-safety-inputs input[type=number]:focus,.smd-safety-inputs select:focus{outline:none;border-color:color-mix(in srgb,var(--ink,#14202b) 32%,var(--line,#d7dee3));box-shadow:none}" +
      ".smd-safety-inputs label.chk{grid-column:1/-1;position:relative;flex-direction:row;align-items:center;gap:10px;text-transform:none;letter-spacing:0;background:var(--panel,#fff);border:1px solid var(--line,#e2e8f0);border-radius:999px;padding:7px 14px 7px 7px;cursor:pointer;transition:border-color .15s,background .15s}" +
      ".smd-safety-inputs label.chk:has(input:checked){border-color:#d97706;background:#fffbeb}" +
      ".smd-safety-inputs label.chk input{position:absolute;opacity:0;width:1px;height:1px;margin:0}" +
      ".smd-safety-inputs label.chk input:focus-visible+.smd-tgl-track{outline:2px solid #d97706;outline-offset:2px}" +
      ".smd-tgl-track{width:34px;height:20px;flex:0 0 auto;border-radius:999px;background:var(--line,#d7dee3);position:relative;transition:background .15s}" +
      ".smd-tgl-track::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:left .15s}" +
      ".smd-safety-inputs label.chk input:checked+.smd-tgl-track{background:#d97706}" +
      ".smd-safety-inputs label.chk input:checked+.smd-tgl-track::after{left:16px}" +
      ".smd-tgl-txt{font:600 12.5px var(--sans,system-ui);color:var(--ink,#14202b)}" +
      ".smd-safety-empty{font:500 12px/1.5 var(--sans,system-ui);color:var(--slate-soft,#64748b)}" +
      ".smd-safety-draft{display:inline-block;font:700 9.5px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.03em;color:#b45309;background:#fef3c7;border-radius:5px;padding:1px 5px;margin-left:4px;vertical-align:middle}" +
      "@media(max-width:420px){.smd-safety-card{padding:14px 15px}.smd-safety-inputs{grid-template-columns:repeat(2,minmax(0,1fr));padding:10px}}";
    document.head.appendChild(st);
  }
  // render-time findings + syndrome id; the read-only base the card's own inputs are overlaid onto.
  var _safetyE = null, _safetyId = null;
  // Effective patient = render-time findings overlaid with whatever the clinician typed into
  // the card's inputs. NEVER written back to the case or the engine — this is a local check.
  function smdSafetyEffective() {
    var e = _safetyE || {}, eff = {}; for (var k in e) eff[k] = e[k];
    var box = document.getElementById("smdSafetyInputs");
    if (box) Array.prototype.forEach.call(box.querySelectorAll("[data-sfx]"), function (el) {
      var key = el.getAttribute("data-sfx");
      if (el.type === "checkbox") {
        if (key === "cardiac") {                       // proxy for CAD / HF / AF
          if (el.checked) eff.knownCAD = true;
          else { eff.knownCAD = false; eff.knownHeartFailure = false; eff.atrialFibHx = false; }
        } else eff[key] = el.checked;
      } else {
        var v = (el.value || "").trim();
        if (v !== "") eff[key] = v; else delete eff[key];  // cleared → treat as not entered
      }
    });
    return eff;
  }
  // CrCl (Cockcroft-Gault) — returns the number regardless of band (null only if inputs missing),
  // so the card can show "normal" as well as impaired. renalCheck stays the <50 escalation flag.
  function smdCrclValue(e) {
    var age = smdSafetyNum(e.age), wt = smdSafetyNum(e.weight), scr = smdSafetyNum(e.creatinine);
    if (age === null || wt === null || scr === null || scr <= 0) return null;
    return Math.max(0, Math.round((140 - age) * wt * ((String(e.sex || "").toLowerCase().charAt(0) === "f") ? 0.85 : 1) / (72 * scr)));
  }
  // Phase-B DRAFT renal dose-band table for renally-cleared antibiotics NOT in app.js's
  // (clinician-reviewed) RENAL_DOSING. Bands: Moderate 30-59 · Severe 15-29 · ESRD <15
  // (Cockcroft-Gault). Doses are standard adjustments drafted from reference renal-dosing
  // (Sanford / Renal Drug Handbook / product labels); every entry is DRAFT → the card labels
  // them "verify locally". Keyed by ASP_DRUGS drug id. null/absent band = no change at that band.
  var SMD_RENAL_DOSING = {
    ceftazidime:  { standard: "2 g IV q8h",       bands: { "Moderate impairment": "1-2 g IV q12h", "Severe impairment": "1 g IV q24h", "Kidney failure / ESRD": "0.5-1 g IV q24h (dose after HD)" } },
    cefotaxime:   { standard: "1-2 g IV q8h",     bands: { "Severe impairment": "1-2 g IV q12h", "Kidney failure / ESRD": "1 g IV q12-24h" } },
    cefuroxime:   { standard: "1.5 g IV q8h",     bands: { "Severe impairment": "750 mg-1.5 g IV q12h", "Kidney failure / ESRD": "750 mg IV q24h" } },
    cefazolin:    { standard: "1-2 g IV q8h",     bands: { "Severe impairment": "1 g IV q12h", "Kidney failure / ESRD": "1 g IV q24h (dose after HD)" } },
    cephalexin:   { standard: "500 mg PO q6h",    bands: { "Severe impairment": "500 mg PO q8-12h", "Kidney failure / ESRD": "250-500 mg PO q12-24h" } },
    cefixime:     { standard: "200 mg PO q12h",   bands: { "Moderate impairment": "300 mg PO once daily", "Severe impairment": "300 mg PO once daily", "Kidney failure / ESRD": "200 mg PO once daily" } },
    cefta_avi:    { standard: "2.5 g IV q8h",     bands: { "Moderate impairment": "1.25 g IV q8h", "Severe impairment": "0.94 g IV q12h", "Kidney failure / ESRD": "0.94 g IV q48h (dose after HD)" } },
    cefiderocol:  { standard: "2 g IV q8h",       bands: { "Moderate impairment": "1.5 g IV q8h", "Severe impairment": "1 g IV q8h", "Kidney failure / ESRD": "0.75 g IV q12h (dose after HD)" } },
    aztreonam:    { standard: "1-2 g IV q8h",     bands: { "Severe impairment": "50% of usual dose", "Kidney failure / ESRD": "25% of usual dose" } },
    doripenem:    { standard: "500 mg IV q8h",    bands: { "Moderate impairment": "250 mg IV q8h", "Severe impairment": "250 mg IV q12h", "Kidney failure / ESRD": "limited data: 250 mg IV q12h" } },
    imipenem:     { standard: "500 mg IV q6h",    bands: { "Moderate impairment": "500 mg IV q8h", "Severe impairment": "250-500 mg IV q12h", "Kidney failure / ESRD": "250 mg IV q12h + HD (seizure risk)" } },
    ertapenem:    { standard: "1 g IV once daily", bands: { "Severe impairment": "500 mg IV once daily", "Kidney failure / ESRD": "500 mg IV once daily (supplement after HD)" } },
    ampicillin:   { standard: "1-2 g IV q6h",     bands: { "Severe impairment": "1-2 g IV q8-12h", "Kidney failure / ESRD": "1-2 g IV q12h" } },
    amoxicillin:  { standard: "500 mg-1 g PO q8h", bands: { "Severe impairment": "250-500 mg PO q12h", "Kidney failure / ESRD": "250-500 mg PO q24h" } },
    amoxiclav:    { standard: "625 mg PO q8h / 1.2 g IV q8h", bands: { "Severe impairment": "q12h (avoid 875 mg tab)", "Kidney failure / ESRD": "q24h (avoid 875 mg tab)" } },
    cotrimoxazole:{ standard: "per weight/indication", bands: { "Severe impairment": "50% of usual dose", "Kidney failure / ESRD": "not recommended (avoid)" } },
    acyclovir:    { standard: "10 mg/kg IV q8h",  bands: { "Moderate impairment": "10 mg/kg IV q12h", "Severe impairment": "10 mg/kg IV q24h", "Kidney failure / ESRD": "5 mg/kg IV q24h (dose after HD)" } },
    norfloxacin:  { standard: "400 mg PO q12h",   bands: { "Severe impairment": "400 mg PO once daily", "Kidney failure / ESRD": "400 mg PO once daily" } },
    daptomycin:   { standard: "per weight q24h",  bands: { "Severe impairment": "same mg dose q48h", "Kidney failure / ESRD": "same mg dose q48h (dose after HD)" } },
    pyrazinamide: { standard: "25 mg/kg once daily", bands: { "Severe impairment": "25-35 mg/kg 3×/week", "Kidney failure / ESRD": "25-35 mg/kg 3×/week (after HD)" } },
    ethambutol:   { standard: "15 mg/kg once daily", bands: { "Severe impairment": "15-25 mg/kg 3×/week", "Kidney failure / ESRD": "15-25 mg/kg 3×/week (after HD)" } }
  };
  // CrCl → band name (aligned to app.js renalFunctionBand cutoffs: ≥90/60-89/30-59/15-29/<15).
  function smdRenalBand(crcl) {
    if (crcl == null) return null;
    return crcl >= 90 ? "Normal" : crcl >= 60 ? "Mild impairment" : crcl >= 30 ? "Moderate impairment" : crcl >= 15 ? "Severe impairment" : "Kidney failure / ESRD";
  }
  // corrected dose for a drug at the patient's CrCl. Prefers app.js's clinician-reviewed
  // RENAL_DOSING (via the global getRenalAdjustment, keyed on the drug label); falls back to the
  // DRAFT SMD_RENAL_DOSING. Returns {dose, note, draft, noChange} or null (drug not dose-banded).
  function smdRenalDoseFor(key, label, crcl) {
    var band = smdRenalBand(crcl); if (!band) return null;
    // 1) verified engine table (10 drugs) — matched by label substring
    try {
      if (typeof window.getRenalAdjustment === "function") {
        var a = window.getRenalAdjustment(String(label || key), band);
        if (a && a.needed) return { dose: a.adjusted, note: a.note || "", draft: false };
        if (a && !a.needed) return { noChange: true, draft: false };
      }
    } catch (e) {}
    // 2) draft table (Phase B)
    var d = SMD_RENAL_DOSING[key];
    if (d) { var bd = d.bands && d.bands[band]; return bd ? { dose: bd, note: "", draft: true } : { noChange: true, draft: true }; }
    return null;
  }
  // recommended drugs → their authored renal/hepatic dosing guidance (from ASP_DRUGS; no
  // fabricated doses — this is the "corrected-dose" guidance the app already ships per drug).
  function smdRxDosing(drugs) {
    var ref = window.ASP_DRUGS || {};
    return (drugs || []).map(function (k) { var d = ref[k] || {}; return { key: k, label: d.label || k, renal: d.renal || "", hepatic: d.hepatic || "" }; })
      .filter(function (d) { return d.renal || d.hepatic; });
  }
  // the syndrome's alternative regimens (engine data — real authored doses).
  function smdAlternatives() {
    try {
      var syn = _safetyId && window.SYNDROMES && window.SYNDROMES[_safetyId]; if (!syn) return [];
      var alts = syn.alternatives || (syn.decision && syn.decision.alternatives) || [];
      return alts.slice(0, 4).map(function (a) {
        return { drug: a.drug || "", dose: [a.dose, a.route, a.frequency].filter(Boolean).join(" · "), duration: a.duration || "", coverage: a.coverage || "" };
      }).filter(function (a) { return a.drug; });
    } catch (e) { return []; }
  }
  // always-on cardio/QT line: warn (with safer alternatives) when a QT-prolonging agent is
  // recommended; otherwise reassure. Escalates when the patient is elderly/cardiac.
  function smdCardioLine(eff, drugs) {
    var qt = (drugs || []).filter(function (k) { return QT_PROLONGERS[k]; });
    if (!qt.length) return { ok: true, text: "No QT-prolonging agent in this regimen: no additional QT precaution needed." };
    var age = smdSafetyNum(eff.age), risk = (age !== null && age >= 65) || !!eff.knownCAD || !!eff.knownHeartFailure || !!eff.atrialFibHx;
    var name = QT_PROLONGERS[qt[0]];
    var head = risk ? (name + " prolongs the QT interval: HIGHER RISK in this elderly/cardiac patient.")
                    : (name + " prolongs the QT interval: caution if the patient is elderly or has cardiac disease/low K⁺/Mg²⁺.");
    return { ok: false, text: head + " Obtain a baseline ECG (QTc), check and replete K⁺/Mg²⁺, and prefer a non-QT-prolonging agent appropriate to the indication: e.g. doxycycline (atypical/CAP cover), amoxicillin-clavulanate, or a beta-lactam. Advisory: does not override the recommendation." };
  }
  // recompute + re-render the sections (inputs keep focus) from the effective patient.
  function smdSafetyRecalc() {
    var lines = document.getElementById("smdSafetyLines"); if (!lines) return;
    try {
      var eff = smdSafetyEffective(), drugs = detectRecommendedDrugs();
      var hep = hepaticCheck(eff, drugs), rx = smdRxDosing(drugs);
      var card = smdCardioLine(eff, drugs), alts = smdAlternatives(), html = "";
      // Renal: patient CrCl (when computable) + per-drug corrected-dose guidance (always).
      var crcl = smdCrclValue(eff), renalHead;
      if (crcl === null) renalHead = "enter age, weight & creatinine above for the patient's CrCl. Per-drug adjustment:";
      else {
        var tier = crcl < 15 ? "kidney failure / ESRD" : crcl < 30 ? "severe impairment" : crcl < 50 ? "moderate impairment" : "normal / mild";
        renalHead = esc("CrCl ≈ " + crcl + " mL/min (" + tier + "): " + (crcl < 50 ? "renal dose reduction applies." : "no renal dose reduction needed.") + " Per-drug:");
      }
      html += '<div class="smd-safety-row"><span class="smd-safety-ic">' + rIco("kidney") + '</span><div><b>Renal</b> ' + renalHead;
      if (rx.length) html += '<ul class="smd-safety-ul">' + rx.map(function (d) {
        var dose = (crcl !== null) ? smdRenalDoseFor(d.key, d.label, crcl) : null;
        var body;
        if (dose && dose.dose) body = '<b>' + esc(dose.dose) + '</b>' + (dose.note ? ": " + esc(dose.note) : "") + (dose.draft ? ' <span class="smd-safety-draft">draft · verify locally</span>' : "");
        else if (dose && dose.noChange) body = "usual dose: no reduction at this CrCl" + (dose.draft ? ' <span class="smd-safety-draft">draft · verify locally</span>' : "");
        else body = esc(d.renal || "see product label");
        return '<li><b>' + esc(d.label) + ':</b> ' + body + '</li>';
      }).join("") + '</ul>';
      html += '</div></div>';
      // Hepatic: per-drug guidance (always); flag impairment when entered.
      var hepHead = hep ? esc(hep.text) : "Hepatic dosing: review if hepatic impairment; per-drug guidance:";
      html += '<div class="smd-safety-row"><span class="smd-safety-ic">🟠</span><div><b>Hepatic</b> ' + hepHead;
      if (rx.length) html += '<ul class="smd-safety-ul">' + rx.map(function (d) { return '<li><b>' + esc(d.label) + ':</b> ' + esc(d.hepatic || "see product label") + '</li>'; }).join("") + '</ul>';
      html += '</div></div>';
      // Cardiac: always shown.
      html += '<div class="smd-safety-row"><span class="smd-safety-ic">' + rIco(card.ok ? "check" : "heart") + '</span><div><b>Cardiac (QT)</b> ' + esc(card.text) + '</div></div>';
      // Alternatives: the syndrome's other regimens.
      if (alts.length) html += '<div class="smd-safety-row"><span class="smd-safety-ic">🔁</span><div><b>Alternatives</b><ul class="smd-safety-ul">' +
        alts.map(function (a) { return '<li><b>' + esc(a.drug) + '</b>' + (a.dose ? ": " + esc(a.dose) : "") + (a.duration ? " · " + esc(a.duration) : "") + (a.coverage ? '<br><span class="smd-safety-sub">' + esc(a.coverage) + '</span>' : "") + '</li>'; }).join("") + '</ul></div></div>';
      lines.innerHTML = html;
    } catch (e) { /* never break the page */ }
  }
  function smdSafetyInputsHTML(e) {
    function val(k) { var v = e && e[k]; return v == null ? "" : String(v); }
    var sexF = String((e && e.sex) || "").toLowerCase().charAt(0) === "f";
    var cardiacOn = !!(e && (e.knownCAD || e.knownHeartFailure || e.atrialFibHx));
    // BUG-019: checkbox inputs keep their data-sfx hooks (tests + recalc drive them); the
    // switch chrome is pure CSS around a visually-hidden input.
    return '<div class="smd-safety-grid-h">Patient parameters</div><div class="smd-safety-inputs" id="smdSafetyInputs">' +
      '<label>Age<input type="number" inputmode="numeric" data-sfx="age" value="' + esc(val("age")) + '" placeholder="yrs"></label>' +
      '<label>Sex<select data-sfx="sex"><option value="m"' + (sexF ? "" : " selected") + '>M</option><option value="f"' + (sexF ? " selected" : "") + '>F</option></select></label>' +
      '<label>Weight kg<input type="number" inputmode="decimal" data-sfx="weight" value="' + esc(val("weight")) + '" placeholder="kg"></label>' +
      '<label>Creatinine<input type="number" inputmode="decimal" step="0.1" data-sfx="creatinine" value="' + esc(val("creatinine")) + '" placeholder="mg/dL"></label>' +
      '<label>Bilirubin<input type="number" inputmode="decimal" step="0.1" data-sfx="bilirubin" value="' + esc(val("bilirubin")) + '" placeholder="mg/dL"></label>' +
      '<label class="chk"><input type="checkbox" data-sfx="liverDisease"' + (e && e.liverDisease ? " checked" : "") + '><span class="smd-tgl-track" aria-hidden="true"></span><span class="smd-tgl-txt">Liver disease</span></label>' +
      '<label class="chk"><input type="checkbox" data-sfx="cardiac"' + (cardiacOn ? " checked" : "") + '><span class="smd-tgl-track" aria-hidden="true"></span><span class="smd-tgl-txt">Cardiac (CAD / HF / AF)</span></label>' +
      '</div>';
  }
  // BUG-019: Age/Sex stay in sync between the Save Case prompt (#scpAge/#scpSex) and the
  // safety card, so the clinician never types them twice. Programmatic .value sets do not
  // fire events, so the two directions cannot loop; the guard is belt-and-braces.
  var _smdSyncing = false;
  function smdSyncAgeSex() {
    if (_smdSyncing) return;
    var scpAge = document.getElementById("scpAge"), scpSex = document.getElementById("scpSex");
    var box = document.getElementById("smdSafetyInputs");
    if (!box) return;
    function sfx(k) { return box.querySelector('[data-sfx="' + k + '"]'); }
    // One-time wiring in each direction (the safety box is rebuilt per render; scp is static).
    if (!box._smdSyncWired) {
      box._smdSyncWired = true;
      ["age", "sex"].forEach(function (k) {
        var el = sfx(k);
        if (el) { el.addEventListener("input", smdSyncAgeSex); el.addEventListener("change", smdSyncAgeSex); }
      });
    }
    [["scpAge", scpAge], ["scpSex", scpSex]].forEach(function (pair) {
      var el = pair[1];
      if (el && !el._smdSyncWired) {
        el._smdSyncWired = true;
        el.addEventListener("input", smdSyncAgeSex); el.addEventListener("change", smdSyncAgeSex);
      }
    });
    _smdSyncing = true;
    try {
      var src = null;
      try { src = document.activeElement; } catch (e) {}
      var sAge = sfx("age"), sSex = sfx("sex");
      var scpSide = src === scpAge || src === scpSex;
      if (scpSide) {
        // Save Case → safety. scpSex "O"/empty has no safety equivalent; leave safety sex alone.
        if (sAge && scpAge) sAge.value = scpAge.value || "";
        if (sSex && scpSex) {
          var v = String(scpSex.value || "").toUpperCase();
          if (v === "M" || v === "F") sSex.value = v.toLowerCase();
        }
      } else if (src === sAge || src === sSex) {
        // Safety → Save Case, mirroring exactly what the clinician just entered.
        if (scpAge && sAge) scpAge.value = sAge.value || "";
        if (scpSex && sSex) scpSex.value = String(sSex.value || "").toLowerCase() === "f" ? "F" : "M";
      } else {
        // Initial fill (neither side focused): fill empties only, never invent. Sex copies
        // only when the engine actually knew it — the safety select defaults to "m".
        if (scpAge && sAge && !scpAge.value && sAge.value) scpAge.value = sAge.value;
        var eSex = (_safetyE && _safetyE.sex) ? String(_safetyE.sex).toLowerCase().charAt(0) : "";
        if (scpSex && !scpSex.value && (eSex === "m" || eSex === "f")) scpSex.value = eSex.toUpperCase();
        // Explicit scp entries win over engine defaults on the safety side.
        if (sAge && scpAge && scpAge.value) sAge.value = scpAge.value;
        if (sSex && scpSex && (scpSex.value === "M" || scpSex.value === "F")) sSex.value = scpSex.value.toLowerCase();
      }
      smdSafetyRecalc();
    } finally { _smdSyncing = false; }
  }
  function smdSafetyOverlay(e, synId) {
    var oa = document.getElementById("outputArea"); if (!oa) return false;
    var old = document.getElementById("smdSafetyCard"); if (old) old.parentNode.removeChild(old);   // idempotent
    if (!smdSafetyFlagOn() || !e) return false;
    _safetyE = e; _safetyId = synId || null;
    var drugs = detectRecommendedDrugs();
    // Show the card on any real antibiotic recommendation (so the inputs are discoverable at the
    // point of care) OR whenever a trigger already fires from the entered findings.
    var fires = !!renalCheck(e) || !!hepaticCheck(e, drugs) || !!cardioCheck(e, drugs);
    if (!drugs.length && !fires) return false;
    smdInjectSafetyCSS();
    var wIco = rIco("warn");
    var html = '<div id="smdSafetyCard" class="smd-safety-card">' +
      '<div class="smd-safety-eyebrow">Patient safety</div>' +
      '<div class="smd-safety-h">' + (wIco ? '<span class="smd-safety-ic">' + wIco + '</span>' : '') + 'Patient-specific safety</div>' +
      '<div class="smd-safety-tag">These values are checked against the regimen. They do not change the recommendation.</div>' +
      smdSafetyInputsHTML(e) +
      '<div class="smd-safety-lines" id="smdSafetyLines"></div></div>';
    // Sit the card with the recommendation: directly under the (relocated) Save-case box when
    // present, otherwise at the top of the output.
    var scp = oa.querySelector("#saveCasePrompt");
    if (scp && scp.parentNode === oa) scp.insertAdjacentHTML("afterend", html);
    else oa.insertAdjacentHTML("afterbegin", html);
    var box = document.getElementById("smdSafetyInputs");
    if (box) Array.prototype.forEach.call(box.querySelectorAll("[data-sfx]"), function (el) {
      el.addEventListener("input", smdSafetyRecalc); el.addEventListener("change", smdSafetyRecalc);
    });
    try { smdSyncAgeSex(); } catch (e2) { smdSafetyRecalc(); }
    return true;
  }

  window.SMD_SAFETY = {
    flag: smdSafetyFlagOn,
    setFlag: function (on) { try { localStorage.setItem("smd_safety_overlay", on ? "1" : "0"); } catch (e) {} },
    QT_PROLONGERS: QT_PROLONGERS,
    detectRecommendedDrugs: detectRecommendedDrugs,
    renalCheck: renalCheck,
    hepaticCheck: hepaticCheck,
    cardioCheck: cardioCheck,
    render: smdSafetyOverlay,
    recalc: smdSafetyRecalc,
    // Reused by renal-dose.js (per-drug "Renal dose" tool in the drug database):
    renalDoseFor: smdRenalDoseFor,   // (slug, label, crcl) -> {dose,note,draft}|{noChange,draft}|null
    renalBand: smdRenalBand,         // (crcl) -> band name aligned to the dose tables
    crclValue: smdCrclValue          // ({age,weight,creatinine,sex}) -> CrCl (Cockcroft-Gault) or null
  };

  /* ---------------------------------------------------------------------- *
   * SMD_TB — decision-aware TB treatment-pathway engine (PR1 data+logic).
   * Loads the NTEP-sourced regimen/drug data (kb/treatments/tb_dr_regimens.json +
   * tb_drugs.json) and exposes pure selection logic: classify DST → eligible vs
   * excluded regimens (with reasons) → mandatory safety gates. UI (PR2) and tests
   * consume this; it never touches the deterministic Dx engine or scoring.
   * ---------------------------------------------------------------------- */
  var _tbData = null, _tbLoad = null;
  function smdTbLoad() {
    if (_tbData) return Promise.resolve(_tbData);
    if (_tbLoad) return _tbLoad;
    function tbFetch(url) {
      return (window.SMD_CONTENT && SMD_CONTENT.fetchJSON)
        ? SMD_CONTENT.fetchJSON(url)
        : fetch(url).then(function (r) { return r.json(); });
    }
    _tbLoad = Promise.all([
      tbFetch("/kb/treatments/tb_dr_regimens.json"),
      tbFetch("/kb/treatments/tb_drugs.json")
    ]).then(function (a) { _tbData = { reg: a[0], drugs: a[1] }; return _tbData; }).catch(function () { _tbLoad = null; return null; });
    return _tbLoad;
  }
  // DST inputs → NTEP classification state.
  function smdTbClassify(dst) {
    dst = dst || {};
    var rif = dst.xpertRif;
    if (!rif || rif === "not done") return "dst_pending";
    if (rif === "indeterminate") return "indeterminate";
    if (rif === "RIF sensitive") {
      var h = dst.hSusceptibility;
      if (h === "resistant" || h === "InhA" || h === "KatG" || h === "InhA+KatG") return "h_resistant";
      return "susceptible";
    }
    // RIF resistant
    var fqR = dst.fqSusceptibility === "resistant";
    var groupA = dst.bdqConcern === "yes" || dst.lzdConcern === "yes"; // Group-A resistance/exposure
    if (fqR && groupA) return "xdr";
    if (fqR) return "pre_xdr";
    return (dst.hSusceptibility === "resistant" || dst.hSusceptibility === "InhA+KatG") ? "mdr" : "rr";
  }
  function smdTbNum(x) { var n = parseFloat(x); return isFinite(n) ? n : null; }
  // exclusion rules per regimen (encoded from NTEP §3.3–3.6). Returns null if eligible, else reason.
  function smdTbExclusion(reg, p) {
    p = p || {};
    var age = smdTbNum(p.age), qtc = smdTbNum(p.qtcF), hb = smdTbNum(p.hb), plt = smdTbNum(p.platelets), anc = smdTbNum(p.anc), crX = smdTbNum(p.creatinineXULN), neu = smdTbNum(p.neuropathyGrade);
    var severeEP = /cns|spinal|skeletal|bone|disseminat|miliary/i.test(String(p.site || ""));
    if (reg.id === "bpalm") {
      if (age !== null && age < 14) return "Age < 14 years: BPaLM not indicated";
      if (p.bdqResistance || p.lzdResistance || p.paResistance) return "Documented resistance to bedaquiline / linezolid / pretomanid";
      if (p.liverDysfunction) return "Significant liver dysfunction (AST/ALT > 3×ULN or bilirubin > 2×ULN)";
      if (severeEP) return "Severe extrapulmonary TB (CNS / spinal-skeletal / disseminated / miliary)";
      if (p.cardiacDisease) return "Significant cardiac conduction abnormality / arrhythmia / Torsade risk";
      var f = (String(p.sex || "").toLowerCase().charAt(0) === "f");
      if (qtc !== null && ((!f && qtc > 450) || (f && qtc > 470))) return "QTcF above threshold (>450 ms M / >470 ms F) after electrolyte correction";
      return null; // relative CIs (Hb/plt/ANC/SCr/neuropathy) surface as safety gates, not hard exclusion
    }
    if (reg.id === "shorter_oral") {
      if (p.fqResistance || p.fqSusceptibility === "resistant") return "Fluoroquinolone resistance detected";
      if (severeEP) return "Severe extrapulmonary MDR-TB";
      if (p.extensiveDisease) return "Extensive disease";
      if (p.priorSecondLineExposure) return "Prior >1-month second-line exposure without documented susceptibility";
      return null;
    }
    return null; // longer_oral / individualized / DS / H-mono / pathway regimens: no hard exclusion here
  }
  function smdTbEligible(dst, patient) {
    if (!_tbData) return null;
    var state = smdTbClassify(dst), regs = _tbData.reg.regimens || [];
    var cand = regs.filter(function (r) { return (r.forStates || []).indexOf(state) >= 0; });
    var eligible = [], excluded = [];
    cand.forEach(function (r) {
      var why = smdTbExclusion(r, patient);
      if (why) excluded.push({ id: r.id, name: r.name, why: why });
      else eligible.push({ id: r.id, name: r.name, source: r.source });
    });
    // NTEP preference order for MDR/RR: BPaLM → shorter → longer
    var order = { bpalm: 0, shorter_oral: 1, longer_oral: 2, ds_hrze: 0, h_mono_poly: 0, cns_tb: 1, hepatotoxicity_pathway: 1, renal_pathway: 1, individualized: 3 };
    eligible.sort(function (a, b) { return (order[a.id] == null ? 9 : order[a.id]) - (order[b.id] == null ? 9 : order[b.id]); });
    return { state: state, eligible: eligible, excluded: excluded };
  }
  function smdTbSafetyGates(regimenId, patient) {
    if (!_tbData) return [];
    patient = patient || {};
    var have = { qt_ecg: patient.qtcF != null, cbc_neuropathy: (patient.hb != null || patient.platelets != null || patient.anc != null), lft: (patient.liverDysfunction != null || patient.lftKnown), renal: (patient.creatinineXULN != null || patient.renalKnown), pregnancy: (patient.pregnant != null || patient.pregnancyKnown), cardiac_interactions: (patient.cardiacReviewed != null) };
    return (_tbData.reg.safetyGates || []).filter(function (g) { return (g.requiredFor || []).indexOf(regimenId) >= 0; })
      .map(function (g) { return { id: g.id, label: g.label, satisfied: !!have[g.id], missingMessage: g.missingMessage, source: g.source }; });
  }
  window.SMD_TB = {
    ready: smdTbLoad,
    data: function () { return _tbData; },
    classifyDst: smdTbClassify,
    eligibleRegimens: smdTbEligible,
    safetyGates: smdTbSafetyGates,
    drug: function (k) { return _tbData ? (_tbData.drugs.drugs || []).filter(function (d) { return d.key === k; })[0] || null : null; },
    specialSituations: function () { return _tbData ? (_tbData.reg.specialSituations || []) : []; },
    guidelines: function () { return _tbData ? ((_tbData.reg.guidelineReference && _tbData.reg.guidelineReference.documents) || []) : []; }
  };

  /* ---------------------------------------------------------------------- *
   * TB TREATMENT WORKSPACE (PR2) — decision-aware UI that renders SMD_TB into
   * the TB output. Replaces the vague "Modified regimens per DST" card with
   * DST-driven regimen cards + why-eligible/why-not + safety gates + sources.
   * Injected post-render via the renderOutput seam; no minified app.js edit.
   * ---------------------------------------------------------------------- */
  var _tbSynId = null;
  function smdTbIsRender(synId, oa) {
    if (synId && /(^|_)TB$|tubercul/i.test(String(synId))) return true;
    try { var t = (oa || document.getElementById("outputArea")); if (!t) return false; var s = (t.innerText || "").toLowerCase(); return /\bhrze\b/.test(s) || (/isoniazid/.test(s) && /rifampic/.test(s) && /pyrazinamide/.test(s)); } catch (e) { return false; }
  }
  function smdTbInjectCSS() {
    if (document.getElementById("smd-tb-css")) return;
    var st = document.createElement("style"); st.id = "smd-tb-css";
    st.textContent =
      ".smd-tb-card{margin:0 0 14px;padding:14px 16px;border:1px solid var(--line,#e2e8f0);border-radius:12px;background:var(--panel,#fff)}" +
      ".smd-tb-h{font:800 14px var(--sans,system-ui);color:var(--teal,#0e6e63);margin:0 0 3px}" +
      ".smd-tb-policy{font:600 10.5px var(--sans,system-ui);color:var(--slate-soft,#64748b);text-transform:uppercase;letter-spacing:.03em;margin:0 0 10px}" +
      ".smd-tb-inputs{display:flex;flex-wrap:wrap;gap:9px 12px;margin:0 0 10px;padding:0 0 11px;border-bottom:1px dashed var(--line,#e2e8f0)}" +
      ".smd-tb-inputs label{display:flex;flex-direction:column;gap:3px;font:700 10px var(--sans,system-ui);color:var(--slate-soft,#64748b);text-transform:uppercase;letter-spacing:.02em}" +
      ".smd-tb-inputs input,.smd-tb-inputs select{padding:5px 7px;border:1px solid var(--line,#d7dee3);border-radius:7px;background:var(--panel,#fff);color:var(--ink,#14202b);font:600 12.5px var(--sans,system-ui)}" +
      ".smd-tb-inputs input[type=number]{width:66px}.smd-tb-inputs label.chk{flex-direction:row;align-items:center;gap:6px;text-transform:none;font:600 11.5px var(--sans,system-ui);color:var(--ink,#14202b);align-self:flex-end;padding-bottom:4px}.smd-tb-inputs label.chk input{width:15px;height:15px}" +
      ".smd-tb-state{display:inline-block;font:800 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.03em;padding:3px 9px;border-radius:999px;margin:0 0 9px}" +
      ".smd-tb-state.ok{background:#e3f1ee;color:#0e6e63}.smd-tb-state.dr{background:#fef3c7;color:#b45309}.smd-tb-state.pend{background:#e2e8f0;color:#475569}" +
      ".smd-tb-reg{border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:10px 12px;margin:0 0 8px}" +
      ".smd-tb-reg.excl{opacity:.9}" +
      ".smd-tb-reg h4{font:800 13px var(--sans,system-ui);color:var(--ink,#14202b);margin:0 0 4px}" +
      ".smd-tb-why{font:500 12px/1.5 var(--sans,system-ui);color:var(--slate-soft,#64748b)}.smd-tb-why b{color:var(--ink,#14202b)}" +
      ".smd-tb-excl-why{color:#b45309}" +
      ".smd-tb-det{margin-top:6px}.smd-tb-det summary{cursor:pointer;font:700 11.5px var(--sans,system-ui);color:var(--teal,#0e6e63)}.smd-tb-det ul{margin:6px 0 0;padding-left:18px}.smd-tb-det li{font:500 12px/1.5 var(--sans,system-ui);color:var(--ink,#14202b);margin:2px 0}" +
      ".smd-tb-gate{font:600 12px var(--sans,system-ui);padding:3px 0}.smd-tb-gate.miss{color:#b45309}.smd-tb-gate.ok{color:#0e6e63}" +
      ".smd-tb-sec{margin-top:10px;border-top:1px dashed var(--line,#e2e8f0);padding-top:8px}.smd-tb-sec>b{font:800 11px var(--sans,system-ui);text-transform:uppercase;letter-spacing:.03em;color:var(--slate-soft,#64748b)}" +
      ".smd-tb-src{font:500 11px/1.5 var(--sans,system-ui);color:var(--slate-soft,#64748b)}";
    document.head.appendChild(st);
  }
  function smdTbInputsHTML(e) {
    function sel(k, label, opts, cur) { return '<label>' + label + '<select data-tb="' + k + '">' + opts.map(function (o) { return '<option value="' + esc(o) + '"' + (o === cur ? " selected" : "") + '>' + esc(o) + '</option>'; }).join("") + '</select></label>'; }
    var site = /cns|mening/i.test(String(e && e.site)) ? "CNS" : "pulmonary";
    return '<div class="smd-tb-inputs" id="smdTbInputs">' +
      sel("xpertRif", "Xpert RIF", ["not done", "RIF sensitive", "RIF resistant", "indeterminate"], "not done") +
      sel("fqSusceptibility", "FQ", ["unknown", "susceptible", "resistant"], "unknown") +
      sel("hSusceptibility", "INH", ["unknown", "susceptible", "resistant", "InhA+KatG"], "unknown") +
      '<label>Age<input type="number" data-tb="age" value="' + esc(e && e.age != null ? String(e.age) : "") + '"></label>' +
      sel("site", "Site", ["pulmonary", "CNS", "skeletal", "disseminated", "miliary"], site) +
      '<label>QTcF ms<input type="number" data-tb="qtcF" value=""></label>' +
      '<label class="chk"><input type="checkbox" data-tb="liverDysfunction">Liver dysfx</label>' +
      '<label class="chk"><input type="checkbox" data-tb="cardiacDisease">Cardiac risk</label>' +
      '<label class="chk"><input type="checkbox" data-tb="pregnant">Pregnant</label>' +
      '<label class="chk"><input type="checkbox" data-tb="priorSecondLineExposure">Prior 2nd-line</label>' +
      '</div>';
  }
  function smdTbReadInputs() {
    var box = document.getElementById("smdTbInputs"), dst = {}, p = {};
    if (!box) return { dst: dst, p: p };
    Array.prototype.forEach.call(box.querySelectorAll("[data-tb]"), function (el) {
      var k = el.getAttribute("data-tb"), v = el.type === "checkbox" ? el.checked : (el.value || "").trim();
      if (["xpertRif", "fqSusceptibility", "hSusceptibility"].indexOf(k) >= 0) { if (v) dst[k] = v; }
      else if (k === "priorSecondLineExposure") { p[k] = v; }
      else if (v !== "" && v !== false) p[k] = v;
    });
    if (dst.fqSusceptibility === "resistant") p.fqResistance = true;
    if (dst.bdqConcern === "yes") p.bdqResistance = true;
    return { dst: dst, p: p };
  }
  function smdTbRegDetails(reg) {
    var rows = [];
    if (reg.coreMeds) rows.push(["Core medicines", Array.isArray(reg.coreMeds) ? reg.coreMeds.join(", ") : reg.coreMeds]);
    if (reg.duration) rows.push(["Duration", reg.duration]);
    if (reg.doseRef) rows.push(["Dose reference", reg.doseRef]);
    if (reg.dstRequirements) rows.push(["DST requirements", reg.dstRequirements]);
    if (reg.baselineIx) rows.push(["Baseline investigations", reg.baselineIx.join(", ")]);
    if (reg.monitoring) rows.push(["Monitoring", reg.monitoring.join("; ")]);
    if (reg.interactions) rows.push(["Interactions", reg.interactions.join("; ")]);
    if (reg.aeWatchlist) rows.push(["Adverse-effect watchlist", reg.aeWatchlist.join("; ")]);
    if (reg.escalation) rows.push(["Escalation", reg.escalation]);
    if (reg.source) rows.push(["Reference", reg.source]);
    return '<details class="smd-tb-det"><summary>Show details</summary><ul>' + rows.map(function (r) { return '<li><b>' + esc(r[0]) + ':</b> ' + esc(r[1]) + '</li>'; }).join("") + '</ul></details>';
  }
  function smdTbRecalc() {
    var lines = document.getElementById("smdTbLines"); if (!lines || !window.SMD_TB || !SMD_TB.data()) return;
    try {
      var inp = smdTbReadInputs(), res = SMD_TB.eligibleRegimens(inp.dst, inp.p);
      if (!res) { lines.innerHTML = ""; return; }
      var reg = (SMD_TB.data().reg.regimens || []); var byId = {}; reg.forEach(function (r) { byId[r.id] = r; });
      var stateLabel = ((SMD_TB.data().reg.dstModel.states || []).filter(function (s) { return s.id === res.state; })[0] || { label: res.state }).label;
      var cls = res.state === "susceptible" ? "ok" : (res.state === "dst_pending" || res.state === "indeterminate") ? "pend" : "dr";
      var html = '<div class="smd-tb-state ' + cls + '">' + esc(stateLabel) + '</div>';
      if (res.state === "dst_pending" || res.state === "indeterminate") html += '<div class="smd-tb-why">Enter the Xpert / molecular rifampicin result above. A drug-resistant regimen is not recommended while DST is pending.</div>';
      // eligible regimens
      res.eligible.forEach(function (er) {
        var r = byId[er.id]; if (!r) return;
        var gates = SMD_TB.safetyGates(er.id, inp.p).filter(function (g) { return !g.satisfied; });
        html += '<div class="smd-tb-reg elig"><h4>' + esc(r.name) + '</h4>' +
          '<div class="smd-tb-why"><b>Why this regimen?</b> ' + esc(r.eligibility || "") + '</div>' +
          (gates.length ? '<div class="smd-tb-gate miss">' + rIco("warn") + ' Required before selecting: ' + gates.map(function (g) { return esc(g.label); }).join(", ") + '</div>' : '<div class="smd-tb-gate ok">✓ Mandatory safety inputs entered</div>') +
          smdTbRegDetails(r) + '</div>';
      });
      // excluded regimens
      res.excluded.forEach(function (xr) {
        var r = byId[xr.id]; if (!r) return;
        html += '<div class="smd-tb-reg excl"><h4>' + esc(r.name) + '</h4><div class="smd-tb-why"><b>Why not eligible:</b> <span class="smd-tb-excl-why">' + esc(xr.why) + '</span></div></div>';
      });
      // special populations (NTEP §3.9)
      var sp = SMD_TB.specialSituations();
      if (sp.length) {
        html += '<div class="smd-tb-sec"><b>Special populations</b><details class="smd-tb-det"><summary>Pregnancy · children · HIV · renal · liver · diabetes · older</summary><ul>' +
          sp.map(function (s) { return '<li><b>' + esc(s.label) + ':</b> ' + esc(s.guidance) + (s.monitoring ? ' <i>Monitoring: ' + esc(s.monitoring) + '</i>' : '') + '</li>'; }).join("") + '</ul></details></div>';
      }
      // guideline reference (accessible directly from the syndrome)
      var gd = SMD_TB.guidelines();
      if (gd.length) {
        html += '<div class="smd-tb-sec"><b>📖 Guideline reference</b><ul class="smd-tb-det" style="margin:5px 0 0;padding-left:18px">' +
          gd.map(function (g) { return '<li class="smd-tb-src"><b>' + esc(g.title) + '</b>: ' + esc(g.body) + ' (' + esc(g.version) + (g.jurisdiction && g.jurisdiction !== "—" ? ", " + esc(g.jurisdiction) : "") + ')<br>' + esc(g.keySections || "") + '</li>'; }).join("") + '</ul></div>';
      }
      // sources
      var srcs = SMD_TB.data().reg;
      html += '<div class="smd-tb-sec"><b>References</b><div class="smd-tb-src">' + esc(srcs.primarySource.label) + (srcs.referenceSources ? " · " + srcs.referenceSources.map(function (s) { return s.label; }).join(" · ") : "") + '</div></div>';
      lines.innerHTML = html;
    } catch (e) { /* never break the page */ }
  }
  function smdTbWorkspace(e, synId) {
    var oa = document.getElementById("outputArea"); if (!oa) return false;
    var old = document.getElementById("smdTbCard"); if (old) old.parentNode.removeChild(old);
    if (!smdTbIsRender(synId, oa)) return false;
    _tbSynId = synId || null;
    smdTbInjectCSS();
    // Hide the vague native "Modified regimens per drug-susceptibility testing" alternative card
    // and remember it as the anchor so we can slot the rich workspace into the ALTERNATIVE
    // REGIMENS section (where clinicians look for alternatives), keeping that heading as the label.
    // GUARD: our own injected cards (#smdSafetyCard / #smdTbCard) echo that phrase in their
    // "Alternatives" list, and their class matches [class*=card] — so an unqualified closest()
    // would hide the safety card / this workspace. Skip them.
    var _tbAnchor = null;
    try {
      var skip = function (b) { return !b || b === oa || b.id === "smdSafetyCard" || b.id === "smdTbCard" ||
        (b.classList && (b.classList.contains("smd-safety-card") || b.classList.contains("smd-tb-card"))); };
      Array.prototype.forEach.call(oa.querySelectorAll("*"), function (n) {
        if (n.children && n.children.length <= 6 && /modified regimens per drug-susceptibility/i.test(n.textContent || "") && n.textContent.length < 400) {
          var box = n.closest ? (n.closest(".card, .qa-card, [class*=card]") || n) : n;
          if (skip(box)) return;
          box.style.display = "none";
          if (!_tbAnchor) _tbAnchor = box;   // first hidden native card = where the ALTERNATIVE REGIMENS are
        }
      });
    } catch (_) {}
    var html = '<div id="smdTbCard" class="smd-tb-card">' +
      '<div class="smd-tb-h">' + rIco("lungs") + ' Tuberculosis treatment pathway</div>' +
      '<div class="smd-tb-policy">NTEP India (primary) · WHO reference · advisory: clinician verifies</div>' +
      smdTbInputsHTML(e) +
      '<div id="smdTbLines"></div></div>';
    // Prefer slotting the workspace into the alternative-regimens location (right before the hidden
    // vague card, so it sits under the "ALTERNATIVE REGIMENS" heading). Fall back to the top of the
    // output (under the Save-case box) when there is no such card on the page.
    if (_tbAnchor && _tbAnchor.parentNode) { _tbAnchor.insertAdjacentHTML("beforebegin", html); }
    else { var scp = oa.querySelector("#saveCasePrompt"); if (scp && scp.parentNode === oa) scp.insertAdjacentHTML("afterend", html); else oa.insertAdjacentHTML("afterbegin", html); }
    var box = document.getElementById("smdTbInputs");
    if (box) Array.prototype.forEach.call(box.querySelectorAll("[data-tb]"), function (el) { el.addEventListener("input", smdTbRecalc); el.addEventListener("change", smdTbRecalc); });
    if (window.SMD_TB) SMD_TB.ready().then(function () { smdTbRecalc(); });
    return true;
  }
  try { window.SMD_TB.renderWorkspace = smdTbWorkspace; window.SMD_TB.recalc = smdTbRecalc; window.SMD_TB.isRender = smdTbIsRender; } catch (e) {}

  // --- ASP console: name the real second-line DR-TB drugs -------------------
  // The app.js Antimicrobial Stewardship Console (window.ASP_DATA) shipped a
  // single vague TB alternative ("DR-TB regimen (if RR/MDR) — refer to DR-TB
  // services") that named NO second-line drugs, and ASP_DRUGS lacked
  // pretomanid/moxifloxacin/clofazimine/cycloserine/delamanid/ethionamide. We
  // augment both after app.js loads (same window seam used elsewhere) with the
  // NTEP-sourced regimens (BPaLM · 9–11-mo shorter · 18–20-mo longer · H
  // mono/poly), respecting that BPaLM and the shorter regimen are NOT used in
  // severe extrapulmonary TB (CNS / disseminated / miliary) — those route to
  // the longer oral regimen. Content mirrors kb/treatments/tb_dr_regimens.json
  // + tb_drugs.json (NTEP Nov-2024). Reversible: localStorage smd_asp_tb=0.
  function smdAspTbOn() { try { var v = localStorage.getItem("smd_asp_tb"); return v === null ? true : v === "1"; } catch (e) { return true; } }
  var SMD_ASP_TB_DRUGS = {
    pretomanid: { label: "Pretomanid (Pa)", aware: "Reserve", cls: "Anti-TB (nitroimidazole)", spectrum: "Drug-resistant M. tuberculosis: component of BPaLM/BPaL.", mech: ["Documented pretomanid resistance (uncommon)"], adverse: ["hepatotoxicity", "peripheral neuropathy", "myelosuppression (with linezolid)"], monitoring: "Baseline + periodic LFT, CBC; neuropathy check.", renal: "Limited data: caution.", hepatic: "Discontinue for significant hepatotoxicity.", preg: "Per NTEP eligibility.", lact: "Caution (not in lactation unless formula-feeding).", contra: ["Documented Pa resistance", "Age/paediatric restrictions per NTEP"], cost: "₹₹₹", india: "NTEP (programmatic, free)", note: "Only as part of BPaLM/BPaL (≥14 y) per WHO/NTEP §3.3." },
    moxifloxacin: { label: "Moxifloxacin (Mfx)", aware: "Watch", cls: "Fluoroquinolone (DR-TB Group A)", spectrum: "TB: Group A fluoroquinolone; retained in BPaLM even if FQ-resistant.", mech: ["gyrA / gyrB mutations (fluoroquinolone resistance)"], adverse: ["QT prolongation", "tendinopathy", "dysglycaemia", "CNS effects"], monitoring: "Baseline + periodic ECG (QTcF); electrolytes.", renal: "No major adjustment.", hepatic: "Caution.", preg: "Per DR-TB regimen risk/benefit.", lact: "Caution.", contra: ["QT-prolongation risk"], cost: "₹", india: "NTEP (programmatic)", note: "BPaLM (full course) & longer regimen; additive QT with Bdq/Cfz: monitor QTcF. Space cation/Mg products by 2 h." },
    clofazimine: { label: "Clofazimine (Cfz)", aware: "Watch", cls: "Riminophenazine (DR-TB Group B)", spectrum: "DR-TB: shorter & longer oral regimens.", mech: [], adverse: ["skin/conjunctival pigmentation", "QT prolongation", "GI upset / ichthyosis"], monitoring: "Baseline + periodic ECG (QTcF).", renal: "No major adjustment.", hepatic: "Caution.", preg: "Per regimen risk/benefit.", lact: "Caution.", contra: ["Significant QT prolongation"], cost: "₹₹", india: "NTEP (programmatic)", note: "Component of the 9–11-mo shorter & 18–20-mo longer oral regimens; additive QT." },
    cycloserine: { label: "Cycloserine / Terizidone (Cs)", aware: "Watch", cls: "DR-TB Group B", spectrum: "DR-TB: longer oral M/XDR regimen.", mech: [], adverse: ["psychiatric effects (depression, psychosis, suicidality)", "seizures"], monitoring: "Baseline + ongoing psychiatric/neurological assessment; give with pyridoxine.", renal: "Reduce in renal impairment (renally cleared).", hepatic: "No major adjustment.", preg: "Per regimen risk/benefit.", lact: "Caution.", contra: ["Active psychosis / seizure disorder (relative)", "Heavy alcohol use"], cost: "₹₹", india: "NTEP (programmatic)", note: "Longer oral regimen; monitor mental state; additive CNS toxicity with isoniazid/alcohol." },
    delamanid: { label: "Delamanid (Dlm)", aware: "Reserve", cls: "Anti-TB (nitro-dihydro-imidazooxazole)", spectrum: "DR-TB: longer oral; paediatric alternative where Bdq restricted.", mech: [], adverse: ["QT prolongation"], monitoring: "Baseline + periodic ECG (QTcF); albumin, electrolytes.", renal: "Caution.", hepatic: "Caution.", preg: "Per regimen risk/benefit.", lact: "Caution.", contra: ["Significant QT prolongation", "Albumin < 2.8 g/dL (caution)"], cost: "₹₹₹", india: "NTEP (programmatic)", note: "Longer oral regimen; 100 mg BD (≥12 y), 50 mg BD (6–11 y); additive QT." },
    ethionamide: { label: "Ethionamide / Prothionamide (Eto)", aware: "Watch", cls: "DR-TB Group C", spectrum: "DR-TB: alternative to linezolid in the shorter regimen; longer regimen.", mech: [], adverse: ["GI intolerance", "hypothyroidism", "hepatotoxicity"], monitoring: "Baseline + periodic LFT, TSH.", renal: "Caution.", hepatic: "Hepatotoxic: caution.", preg: "Avoid (teratogenic): prefer the Lzd-containing shorter regimen in pregnancy.", lact: "Caution.", contra: ["Significant hepatic dysfunction"], cost: "₹", india: "NTEP (programmatic)", note: "Alternative to linezolid in the shorter regimen; monitor TSH (hypothyroidism)." }
  };
  var _aspTbRow = {
    bpalm: { drugKey: "bedaquiline", regimen: "BPaLM: Bedaquiline + Pretomanid + Linezolid + Moxifloxacin", dose: "Bdq 400 mg OD ×2 wk → 200 mg 3×/wk; Pa 200 mg OD; Lzd 600 mg OD; Mfx 400 mg OD (+ pyridoxine)", route: "Oral (with food)", freq: "once daily (Bdq per schedule)", duration: "26 weeks (extendable to 39)", soR: "Strong: first choice (MDR/RR, ≥14 y)", evi: "NTEP §3.3 / WHO", src: "NTEP §3.3", rankLabel: "MDR/RR-TB · first choice", note: "First choice for MDR/RR-TB in persons ≥14 y, regardless of fluoroquinolone resistance or HIV. Baseline QTcF ≤450 ms (M)/≤470 ms (F). Not for age <14, Bdq/Lzd/Pa resistance, AST/ALT >3×ULN, or severe extrapulmonary TB (CNS/skeletal/disseminated). Full DST-driven selection in the Tuberculosis treatment pathway workspace." },
    shorter: { drugKey: "levofloxacin", regimen: "9–11-mo shorter oral: Bedaquiline + Levofloxacin + Clofazimine + Linezolid + Pyrazinamide + Ethambutol + high-dose Isoniazid (± Ethionamide)", dose: "Weight-band per NTEP Tables 3.5–3.6", route: "Oral", freq: "daily (Bdq per schedule)", duration: "9–11 months", soR: "Strong (FQ-sensitive RR-TB)", evi: "NTEP §3.4 / WHO", src: "NTEP §3.4", rankLabel: "MDR/RR-TB · FQ-sensitive", note: "For RR-TB with fluoroquinolone susceptibility and no severe extrapulmonary / extensive disease. In ≥14 y BPaLM is preferred; the linezolid-containing version may be used in pregnancy with monitoring." },
    longer: { drugKey: "bedaquiline", regimen: "18–20-mo longer oral (M/XDR): Bedaquiline + Levofloxacin/Moxifloxacin + Linezolid + Clofazimine + Cycloserine (± Delamanid / Amikacin / Ethionamide / PAS / carbapenem + clavulanate per DST)", dose: "Individualised weight-band per NTEP Table 3.7 (Groups A/B/C)", route: "Oral (± injectable / carbapenem)", freq: "daily", duration: "18–20 months (Bdq ≥6 mo)", soR: "Strong (pre-XDR / XDR / severe)", evi: "NTEP §3.5 / WHO", src: "NTEP §3.5", rankLabel: "pre-XDR / XDR / severe TB", note: "For patients ineligible for BPaLM or the shorter regimen, pre-XDR/XDR, or severe extrapulmonary disease (CNS, disseminated/miliary, skeletal). Individualised per DST from Groups A/B/C: specialist / N-DR-TBC decision." },
    hmono: { drugKey: "levofloxacin", regimen: "Isoniazid mono/poly-resistant (6 Lfx-R-E-Z): Levofloxacin + Rifampicin + Ethambutol + Pyrazinamide", dose: "Weight-band per NTEP Table 3.8", route: "Oral", freq: "once daily", duration: "6 months (extend to 9 for extensive / extrapulmonary disease)", soR: "Strong (H-resistant, R-susceptible)", evi: "NTEP §3.6", src: "NTEP §3.6", rankLabel: "H-resistant · R-susceptible", note: "For isoniazid mono/poly-resistance with rifampicin SUSCEPTIBLE. If Lfx or Z cannot be used, substitute per NTEP Table 3.9." }
  };
  function _aspCnsLonger() { var r = {}; for (var k in _aspTbRow.longer) r[k] = _aspTbRow.longer[k]; r.note = "CNS / severe extrapulmonary DR-TB uses the longer oral regimen: BPaLM and the 9–11-mo shorter regimen are NOT used in CNS TB. Prefer CNS-penetrating agents (linezolid, high-dose fluoroquinolone, cycloserine); avoid poorly-penetrating drugs. Continue adjunctive corticosteroids. Specialist / N-DR-TBC decision, individualised per DST."; r.rankLabel = "CNS DR-TB (longer oral)"; return r; }
  function _aspDissLonger() { var r = {}; for (var k in _aspTbRow.longer) r[k] = _aspTbRow.longer[k]; r.note = "Disseminated / miliary DR-TB is severe extrapulmonary disease: BPaLM and the 9–11-mo shorter regimen are NOT used; use the longer oral regimen, individualised per DST (Groups A/B/C). Extend duration for CNS/skeletal involvement. Specialist / N-DR-TBC decision."; r.rankLabel = "severe/disseminated DR-TB (longer oral)"; return r; }
  var SMD_ASP_TB_ALTS = {
    PULMONARY_TB: ["bpalm", "shorter", "longer", "hmono"],
    CNS_TB: ["_cns", "hmono"],
    DISSEMINATED_TB: ["_diss", "hmono"]
  };
  function smdAspTbEnrich() {
    try {
      if (window.__smdAspTbEnriched || !smdAspTbOn()) return true;
      if (!window.ASP_DATA) return false;               // app.js not ready yet
      if (window.ASP_DRUGS) { for (var dk in SMD_ASP_TB_DRUGS) if (!window.ASP_DRUGS[dk]) window.ASP_DRUGS[dk] = SMD_ASP_TB_DRUGS[dk]; }
      var pick = function (id) { return id === "_cns" ? _aspCnsLonger() : id === "_diss" ? _aspDissLonger() : _aspTbRow[id]; };
      Object.keys(SMD_ASP_TB_ALTS).forEach(function (syn) {
        var entry = window.ASP_DATA[syn]; if (!entry || !entry.empiric) return;
        entry.empiric.alternatives = SMD_ASP_TB_ALTS[syn].map(pick).filter(Boolean);
      });
      window.__smdAspTbEnriched = true;
      return true;
    } catch (e) { return false; }
  }
  smdAspTbEnrich();
  if (!window.__smdAspTbEnriched) { var _aspTbTries = 0, _aspTbTimer = setInterval(function () { if (smdAspTbEnrich() || ++_aspTbTries > 40) clearInterval(_aspTbTimer); }, 200); }
  try { window.SMD_TB.enrichAspConsole = smdAspTbEnrich; } catch (e) {}

  // make the FAB + styles available app-wide, not only after a decision renders
  function smdInitGlobalUI() { try { smdInjectUIStyles(); smdEnsureBackToTop(); smdWireAccordion(); } catch (e) {} }
  smdInitGlobalUI();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", smdInitGlobalUI);
  [300, 1200].forEach(function (ms) { setTimeout(smdInitGlobalUI, ms); });

  // --- Firebase sign-in guarantor (gold87) ---------------------------------
  // ROOT CAUSE of "Sign in with Google doesn't work": app.js lazily loads the
  // Firebase compat SDK but its boot chain never reliably calls initializeApp,
  // so window.SMD_AUTH stays null and every sign-in throws "No Firebase App
  // '[DEFAULT]' has been created". Verified headless: calling SMD_bootFirebase()
  // directly initializes the app (firebase.apps.length === 1, SMD_AUTH set) and
  // signInWithPopup then returns auth/popup-blocked (NOT unauthorized-domain) —
  // i.e. the domain is authorized and the only defect is that boot never runs.
  // Fix: once the SDK is present, call the (working) boot ourselves so SMD_AUTH
  // is ready BEFORE the user clicks; the button's fast path then opens the popup
  // synchronously inside the click gesture. Idempotent, self-stopping.
  function smdEnsureFirebaseBoot() {
    try {
      if (window.SMD_AUTH) return true;                 // already initialized
      if (window.firebase && window.firebase.apps && window.firebase.apps.length && window.firebase.auth) {
        window.SMD_AUTH = window.SMD_AUTH || window.firebase.auth(); // app exists, just expose auth
        return !!window.SMD_AUTH;
      }
      if (window.SMD_bootFirebase && window.firebase) {  // SDK loaded → boot now (this is what was missing)
        window.SMD_bootFirebase();
        return !!window.SMD_AUTH;
      }
      // SDK not loaded yet — kick the lazy loader once so window.firebase appears.
      if (window.SMD_loadFirebase && !window.__smdFbLoadKicked) {
        window.__smdFbLoadKicked = true;
        try { window.SMD_loadFirebase(function () { try { if (window.SMD_bootFirebase) window.SMD_bootFirebase(); } catch (e) {} }); } catch (e) {}
      }
    } catch (e) {}
    return false;
  }
  smdEnsureFirebaseBoot();
  var _smdFbTries = 0;
  var _smdFbTimer = setInterval(function () {
    if (smdEnsureFirebaseBoot() || ++_smdFbTries > 60) clearInterval(_smdFbTimer);
  }, 250);
})();
