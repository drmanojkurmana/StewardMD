/* ============================================================================
   StewardMD — Shared ward formulary and Drug Interactions
   A standalone, searchable reference of commonly used non-antimicrobial drugs
   (PPIs, analgesics, anticoagulants, cardiac, respiratory, endocrine, sedation,
   electrolytes). Integrates with the global search (brand & class aware) and
   provides a browse overlay. Adult dosing only — verify against the patient,
   renal/hepatic function and local protocol. Exposes window.MEDDRUGS.
   ========================================================================== */
(function () {
  "use strict";

  /* id, cat, generic, cls (pharmacologic class), brands[] (incl. class abbrevs
     for searching), dose (adult), notes.
     checked:1 = ward dose, read by the clinician against the label and guidelines (2026-12-19); label:1 = the label's own dose;
     more = label and guideline detail, shown under it; guide = a use the label does not carry. The dose
     calculator shows these same lines (dose-calc.js wardLine), so change a dose here only. */
  var DRUGS = [
    /* ---- Gastrointestinal ---- */
    { cat:"Gastrointestinal", generic:"Pantoprazole", cls:"Proton pump inhibitor (PPI)", brands:["pan","pantop","pantocid","pan-d","protonix","ppi"], dose:"40 mg IV/PO once daily.", checked:1, guide:"High-risk bleeding ulcer after endoscopic treatment: 80 mg IV bolus, then 8 mg/h for 72 h.", notes:"Give before breakfast for PO. Step down to oral when tolerating." },
    { cat:"Gastrointestinal", generic:"Omeprazole", cls:"Proton pump inhibitor (PPI)", brands:["omez","omecip","omeprazole","ppi"], dose:"20–40 mg PO once daily before food.", label:1, notes:"" },
    { cat:"Gastrointestinal", generic:"Esomeprazole", cls:"Proton pump inhibitor (PPI)", brands:["nexium","esoz","esomep","ppi"], dose:"40 mg PO/IV once daily.", checked:1, more:"Label range 20–40 mg once daily. To prevent ulcer rebleeding after therapeutic endoscopy: 80 mg IV over 30 min, then 8 mg/h, 72 h in total, then oral. Liver impairment: 6 mg/h (mild to moderate), 4 mg/h (severe).", notes:"" },
    { cat:"Gastrointestinal", generic:"Rabeprazole", cls:"Proton pump inhibitor (PPI)", brands:["rabium","razo","rabeprazole","ppi"], dose:"20 mg PO once daily.", label:1, notes:"" },
    { cat:"Gastrointestinal", generic:"Famotidine", cls:"H2-receptor antagonist", brands:["famocid","famtac","h2 blocker","h2"], dose:"GERD or duodenal ulcer: 20 mg PO twice daily. Duodenal or gastric ulcer: 40 mg PO once daily. Erosive oesophagitis: 20–40 mg PO twice daily. IV: 20 mg every 12 h.", label:1, more:"Reduce in renal impairment.", notes:"Preferred H2 blocker (ranitidine withdrawn: NDMA)." },
    { cat:"Gastrointestinal", generic:"Ondansetron", cls:"Antiemetic (5-HT3 antagonist)", brands:["emeset","ondem","vomikind","zofran","antiemetic"], dose:"4–8 mg IV/PO every 8 h as needed. Max single IV dose 16 mg (QT).", checked:1, more:"After surgery: 4 mg IV/IM once (a second dose adds no benefit). Chemotherapy: 0.15 mg/kg IV (max 16 mg) 30 min before, then 4 h and 8 h after the first dose; or 8 mg PO before, 8 mg 8 h later, then every 12 h for 1–2 days. Severe liver impairment: max 8 mg/day.", notes:"Caution: QT prolongation." },
    { cat:"Gastrointestinal", generic:"Metoclopramide", cls:"Prokinetic / antiemetic", brands:["perinorm","reglan","maxeron","antiemetic"], dose:"10 mg IV over 1–2 min, IM or PO, up to three times daily. Max 30 mg/day (0.5 mg/kg/day) for up to 5 days.", checked:1, more:"US label for gastroparesis: 10 mg PO four times daily, not beyond 12 weeks (tardive dyskinesia). This is above the UK limit.", notes:"Extrapyramidal effects; avoid in young/obstruction." },
    { cat:"Gastrointestinal", generic:"Domperidone", cls:"Prokinetic / antiemetic", brands:["domstal","vomistop","antiemetic"], dose:"10 mg PO three times daily before meals.", notes:"QT caution." },
    { cat:"Gastrointestinal", generic:"Lactulose", cls:"Osmotic laxative", brands:["duphalac","looz","laxative"], dose:"Constipation: 15 mL PO twice daily, then adjust. Hepatic encephalopathy: 30–45 mL PO three or four times daily, titrate to 2–3 soft stools/day.", checked:1, notes:"Mainstay for hepatic encephalopathy." },
    { cat:"Gastrointestinal", generic:"Sucralfate", cls:"Mucosal protectant", brands:["sucrafil","sucralfate"], dose:"1 g PO four times daily on an empty stomach for 4–8 weeks (active duodenal ulcer). Maintenance: 1 g twice daily.", label:1, notes:"Separate from other drugs (binds them)." },

    /* ---- Analgesia / antipyretic ---- */
    { cat:"Analgesia", generic:"Paracetamol", cls:"Analgesic / antipyretic", brands:["crocin","dolo","calpol","pcm","acetaminophen","tylenol"], dose:"650 mg–1 g PO/IV every 6 h. Max 4 g/day (3 g if hepatic risk, low weight or frail).", checked:1, more:"IV, 50 kg or more: 1 g every 6 h or 650 mg every 4 h. IV, under 50 kg: 15 mg/kg every 6 h or 12.5 mg/kg every 4 h, max 75 mg/kg/day. Give over 15 min.", notes:"First-line antipyretic." },
    { cat:"Analgesia", generic:"Diclofenac", cls:"NSAID", brands:["voveran","dynapar","nsaid"], dose:"50 mg PO BD or 75 mg IM.", notes:"Avoid in renal impairment, GI bleed, heart failure." },
    { cat:"Analgesia", generic:"Ibuprofen", cls:"NSAID", brands:["brufen","combiflam","nsaid"], dose:"400 mg PO every 8 h as needed with food. Lowest dose, shortest time.", checked:1, more:"Label: pain 400 mg every 4–6 h; arthritis 400–800 mg three or four times daily. Max 3200 mg/day.", notes:"Same NSAID cautions." },
    { cat:"Analgesia", generic:"Ketorolac", cls:"NSAID (parenteral)", brands:["ketanov","ketorol","nsaid"], dose:"30 mg IV/IM every 6 h as needed, max 120 mg/day, max 5 days in total. Age 65 or over, renal impairment or under 50 kg: 15 mg every 6 h, max 60 mg/day.", checked:1, more:"Do not raise the dose for breakthrough pain.", notes:"Potent; high GI/renal risk." },
    { cat:"Analgesia", generic:"Tramadol", cls:"Opioid analgesic (weak)", brands:["ultracet","tramazac","tramadol"], dose:"50–100 mg PO/IV every 6–8 h. Max 400 mg/day.", notes:"Lowers seizure threshold; serotonergic." },
    { cat:"Analgesia", generic:"Morphine", cls:"Opioid analgesic", brands:["morphine"], dose:"2.5–5 mg slow IV every 4 h as needed, in small steps. Oral immediate release: 5–10 mg every 4 h as needed.", checked:1, more:"Use the lower dose if elderly, frail or in renal impairment. The US label's 0.1–0.2 mg/kg IV is too high as a first dose if opioid-naive.", notes:"Monitor breathing and sedation; have naloxone ready." },
    { cat:"Analgesia", generic:"Fentanyl", cls:"Opioid analgesic", brands:["fentanyl"], dose:"25–50 mcg slow IV as needed, monitored. Infusion 25–100 mcg/h only with continuous monitoring.", checked:1, more:"Anaesthesia only: 50–100 mcg IM or slow IV for premedication or with regional block; 25–100 mcg as needed for maintenance.", notes:"Preferred in renal failure / haemodynamic instability." },
    { cat:"Analgesia", generic:"Tranexamic acid", cls:"Antifibrinolytic", brands:["txa","trapic","clotonil"], dose:"Trauma with major bleeding, within 3 h: 1 g IV over 10 min, then 1 g over 8 h. Postpartum haemorrhage, within 3 h of birth: 1 g IV over 10 min; repeat 1 g if bleeding continues after 30 min or restarts within 24 h. Other bleeding: 500 mg–1 g PO three times daily.", checked:1, more:"Trauma and postpartum use is guideline use, not on the US label. Label: haemophilia dental extraction 10 mg/kg IV before, then three or four times daily for 2–8 days; heavy periods 1300 mg PO three times daily, max 5 days (normal kidneys).", notes:"IV only, never spinal or epidural." },

    /* ---- Anticoagulation / antiplatelet ---- */
    { cat:"Anticoagulation", generic:"Enoxaparin", cls:"Low-molecular-weight heparin (LMWH)", brands:["clexane","lmwh"], dose:"DVT/PE treatment: 1 mg/kg SC every 12 h (inpatients can have 1.5 mg/kg once daily). Prophylaxis: 40 mg SC once daily.", checked:1, more:"CrCl below 30: treatment 1 mg/kg once daily, prophylaxis 30 mg once daily. Hip or knee surgery on the label: 30 mg every 12 h.", notes:"Anti-Xa monitoring if needed." },
    { cat:"Anticoagulation", generic:"Heparin (unfractionated)", cls:"Anticoagulant", brands:["ufh","heparin"], dose:"80 units/kg IV bolus, then 18 units/kg/h, adjusted to aPTT or anti-Xa by local protocol.", checked:1, more:"Label: 5,000 units IV, then 20,000–40,000 units over 24 h (based on 68 kg).", notes:"Reverse with protamine." },
    { cat:"Anticoagulation", generic:"Warfarin", cls:"Vitamin K antagonist", brands:["warf","uniwarfin","warfarin"], dose:"Start 2–5 mg PO once daily, lower if elderly, frail or at high bleeding risk. Usual maintenance 2–10 mg daily by INR.", label:1, more:"No routine loading dose.", notes:"Bridge with heparin; many interactions." },
    { cat:"Anticoagulation", generic:"Aspirin", cls:"Antiplatelet", brands:["ecosprin","disprin","asa","aspirin"], dose:"75–150 mg PO once daily. ACS loading 300 mg.", notes:"" },
    { cat:"Anticoagulation", generic:"Clopidogrel", cls:"Antiplatelet (P2Y12)", brands:["clopilet","plavix","deplatt"], dose:"75 mg PO once daily. Loading: 600 mg for PCI; 300–600 mg for ACS without PCI; 300 mg with fibrinolysis if 75 or younger.", checked:1, more:"Fibrinolysis and over 75: no loading dose. Label: ACS 300 mg once, then 75 mg daily.", notes:"" },
    { cat:"Anticoagulation", generic:"Rivaroxaban", cls:"Direct oral anticoagulant (DOAC)", brands:["xarelto","doac"], dose:"AF: 20 mg PO once daily with the evening meal (15 mg if CrCl 15–50). DVT/PE: 15 mg twice daily with food for 21 days, then 20 mg once daily with food.", checked:1, more:"CrCl 15 to below 30 in DVT/PE: watch closely for bleeding. Use actual body weight for CrCl.", notes:"Avoid CrCl <15." },
    { cat:"Anticoagulation", generic:"Apixaban", cls:"Direct oral anticoagulant (DOAC)", brands:["eliquis","doac"], dose:"AF: 5 mg PO twice daily (2.5 mg if 2 or more of: age 80 or over, 60 kg or less, creatinine 1.5 mg/dL or more). DVT/PE: 10 mg twice daily for 7 days, then 5 mg twice daily.", checked:1, more:"Do not use the AF dose reduction for DVT/PE. After at least 6 months of treatment: 2.5 mg twice daily to prevent recurrence.", notes:"Dialysis: specialist advice." },
    { cat:"Anticoagulation", generic:"Dabigatran", cls:"Direct oral anticoagulant (DOAC)", brands:["pradaxa","doac"], dose:"AF: 150 mg PO twice daily (CrCl above 30); 75 mg twice daily (CrCl 15–30). DVT/PE: after 5–10 days of injected anticoagulant, 150 mg twice daily (CrCl above 30).", checked:1, more:"Avoid or get specialist advice: AF with CrCl below 15 or dialysis; DVT/PE with CrCl 30 or below.", notes:"Reverse with idarucizumab." },
    { cat:"Anticoagulation", generic:"Vitamin K (Phytomenadione)", cls:"Anticoagulant reversal", brands:["phytomenadione","kapter","vitamin k"], dose:"INR above 8 without bleeding: 1–5 mg PO once. Major bleeding: 5 mg slow IV (max 1 mg/min) with PCC 25–50 units/kg by INR.", checked:1, more:"US guidance: vitamin K above INR 10; 5–10 mg IV in major bleeding. Avoid SC and IM for warfarin reversal: absorption is erratic. IV can cause anaphylactoid reactions: give slowly, monitored.", notes:"Warfarin reversal." },

    /* ---- Cardiac / vasoactive ---- */
    { cat:"Cardiac", generic:"Furosemide", cls:"Loop diuretic", brands:["lasix","frusemide","frusenex"], dose:"20–40 mg IV/PO once or twice daily; infusion 5–20 mg/h. Acute pulmonary oedema: 40 mg slow IV, then 80 mg if the response is poor at 1 h.", checked:1, more:"Oral range 20–80 mg once or twice daily.", notes:"Monitor K+, renal function, volume." },
    { cat:"Cardiac", generic:"Spironolactone", cls:"Aldosterone antagonist", brands:["aldactone","spiractin"], dose:"25–50 mg PO once daily.", notes:"Watch hyperkalaemia." },
    { cat:"Cardiac", generic:"Metoprolol", cls:"Beta-blocker (β1-selective)", brands:["metolar","betaloc","bb","beta blocker"], dose:"Tartrate: 25–50 mg PO twice daily. ACS, stable circulation: 5 mg slow IV every 2 min, up to 3 doses, then 50 mg PO every 6 h for 48 h.", checked:1, more:"Label for hypertension or angina: start 100 mg/day, range 100–450 mg/day. Succinate (extended release) is once daily: do not interchange.", notes:"Avoid in acute decompensated HF, severe bradycardia." },
    { cat:"Cardiac", generic:"Carvedilol", cls:"Beta-blocker (non-selective)", brands:["carca","carvil","bb"], dose:"3.125–25 mg PO twice daily with food.", checked:1, more:"Heart failure: start 3.125 mg twice daily for 2 weeks, double every 2 weeks or more to 25 mg twice daily (50 mg if over 85 kg with mild to moderate failure). Hypertension or after MI: start 6.25 mg twice daily.", notes:"Up-titrate slowly in heart failure." },
    { cat:"Cardiac", generic:"Amlodipine", cls:"Calcium channel blocker", brands:["amlong","amlokind","ccb"], dose:"5–10 mg PO once daily. Start 2.5 mg if small, frail, elderly or with liver impairment.", checked:1, notes:"Ankle oedema common." },
    { cat:"Cardiac", generic:"Ramipril", cls:"ACE inhibitor", brands:["cardace","ramistar","acei"], dose:"2.5–10 mg PO once daily. Heart failure after MI: start 2.5 mg twice daily.", checked:1, more:"Renal impairment: start 1.25 mg daily, max 5 mg/day. The US label allows 20 mg/day for hypertension; 10 mg is the usual ceiling.", notes:"Watch K+, creatinine, cough, angioedema." },
    { cat:"Cardiac", generic:"Telmisartan", cls:"Angiotensin receptor blocker (ARB)", brands:["telma","telsar","arb"], dose:"40–80 mg PO once daily.", label:1, notes:"" },
    { cat:"Cardiac", generic:"Sacubitril / Valsartan", cls:"Neprilysin inhibitor + ARB (ARNI)", brands:["entresto","sacubitril","valsartan","arni"], dose:"Start 49/51 mg PO twice daily; double every 2–4 weeks to 97/103 mg twice daily. Stop any ACE inhibitor 36 h before.", checked:1, more:"Start 24/26 mg twice daily if new to or on a low dose of ACE inhibitor or ARB, severe renal impairment or moderate liver impairment.", notes:"HFrEF. Contra with ACEi (36 h washout), angioedema Hx, pregnancy (boxed fetal toxicity)." },
    { cat:"Cardiac", generic:"Atorvastatin", cls:"Statin", brands:["atorva","storvas","lipitor","statin"], dose:"10–80 mg PO once daily, any time of day.", label:1, notes:"Check LFTs; myopathy risk." },
    { cat:"Cardiac", generic:"Rosuvastatin", cls:"Statin", brands:["rosuvas","crestor","statin"], dose:"5–40 mg PO once daily. Asian patients: start 5 mg.", checked:1, more:"Asian patients: weigh risk and benefit above 20 mg/day.", notes:"" },
    { cat:"Cardiac", generic:"Nitroglycerin (GTN)", cls:"Nitrate / vasodilator", brands:["gtn","nitrocontin","angised","ntg"], dose:"Infusion: start 5 mcg/min, raise by 5 mcg/min every 3–5 min (usual range 5–200 mcg/min). SL: 0.4 mg every 5 min, max 3 doses in 15 min.", checked:1, notes:"Avoid if SBP <90 or recent PDE5 inhibitor." },
    { cat:"Cardiac", generic:"Digoxin", cls:"Cardiac glycoside", brands:["lanoxin","digoxin"], dose:"0.125–0.25 mg PO once daily. Over 70, renal impairment or low lean mass: start 0.125 mg daily or on alternate days.", checked:1, more:"Load only if needed: 10–15 mcg/kg PO in total, half first, then a quarter after 6–8 h, twice, checking before each.", notes:"Narrow window; reduce in renal failure, watch K+." },
    { cat:"Cardiac", generic:"Amiodarone", cls:"Antiarrhythmic (class III)", brands:["cordarone","tachyra","amiodarone"], dose:"IV: 150 mg over 10 min, then 1 mg/min for 6 h, then 0.5 mg/min. PO: 800–1600 mg/day loading, then 600–800 mg/day, then 200–400 mg/day.", checked:1, more:"300 mg IV is for the cardiac arrest protocol only. 200 mg/day is the common long-term dose.", notes:"Many long-term toxicities." },
    { cat:"Cardiac", generic:"Atropine", cls:"Antimuscarinic", brands:["atropine"], dose:"Symptomatic bradycardia: 1 mg IV every 3–5 min, max 3 mg. Organophosphate or carbamate poisoning: 1–6 mg IV every 3–5 min, doubling until secretions dry; then infuse 10–20% of the total loading dose per hour.", checked:1, more:"No maximum in poisoning: get toxicology advice. Do not delay pacing in Mobitz II or complete heart block.", notes:"" },
    { cat:"Cardiac", generic:"Adrenaline (Epinephrine)", cls:"Vasopressor / inotrope", brands:["adrenaline","epinephrine"], dose:"Cardiac arrest: 1 mg IV/IO every 3–5 min. Anaphylaxis (30 kg or more): 0.3–0.5 mg IM outer thigh, repeat every 5–10 min. Septic shock: 0.05–2 mcg/kg/min, titrate to MAP.", checked:1, more:"The cardiac arrest dose is guideline use, not on the label.", notes:"Wean infusions slowly." },
    { cat:"Cardiac", generic:"Noradrenaline (Norepinephrine)", cls:"Vasopressor", brands:["levophed","norad","norepinephrine"], dose:"Infusion 0.05–0.5 mcg/kg/min (as base), titrate to MAP 65 mmHg or above.", checked:1, more:"At 0.25–0.5 mcg/kg/min consider adding vasopressin and hydrocortisone. Check the vial: 2 mg bitartrate = 1 mg base. The label's 2–4 mcg/min is not a ceiling.", notes:"First-line vasopressor in septic shock." },
    { cat:"Cardiac", generic:"Labetalol", cls:"Alpha/beta-blocker", brands:["labetalol"], dose:"Hypertensive emergency: 10–20 mg IV over 2 min, then 20–80 mg every 10 min, usual total up to 300 mg; or infusion 0.5–2 mg/min. Oral: start 100 mg twice daily, usual 200–400 mg twice daily.", checked:1, notes:"Avoid in asthma, bradycardia, heart block and decompensated heart failure." },

    /* ---- Respiratory ---- */
    { cat:"Respiratory", generic:"Salbutamol", cls:"Short-acting β2-agonist (SABA)", brands:["asthalin","ventolin","saba"], dose:"2.5–5 mg nebulised every 4–6 h; MDI 100 mcg, 2 puffs.", notes:"Watch tachycardia, K+." },
    { cat:"Respiratory", generic:"Ipratropium", cls:"Inhaled anticholinergic", brands:["ipravent","atrovent"], dose:"500 mcg nebulised every 6 h.", notes:"Combine with salbutamol in exacerbations." },
    { cat:"Respiratory", generic:"Budesonide", cls:"Inhaled corticosteroid", brands:["budecort","pulmicort","ics"], dose:"Nebulised: 0.5–1 mg twice daily. Starting treatment or severe asthma: 1–2 mg twice daily, then the lowest dose that works.", checked:1, more:"Usual maximum 2 mg/day once controlled. The US nebuliser label covers children only.", notes:"Not for acute relief." },
    { cat:"Respiratory", generic:"Montelukast", cls:"Leukotriene receptor antagonist", brands:["montair","singulair"], dose:"10 mg PO once daily in the evening.", label:1, more:"Boxed warning: agitation, depression, sleep disturbance and suicidal thoughts. Warn the patient and stop if they occur.", notes:"" },

    /* ---- Corticosteroids ---- */
    { cat:"Endocrine", generic:"Prednisolone", cls:"Corticosteroid (oral)", brands:["omnacortil","wysolone","steroid"], dose:"Asthma exacerbation: 40–50 mg PO daily for 5–7 days. COPD exacerbation: 40 mg PO daily for 5 days.", checked:1, more:"Other uses: follow that disease's protocol (label range 5–60 mg/day).", notes:"" },
    { cat:"Endocrine", generic:"Hydrocortisone", cls:"Corticosteroid (IV)", brands:["efcorlin","solu-cortef","steroid"], dose:"Adrenal crisis: 100 mg IV/IM at once, then 50 mg every 6 h or 200 mg over 24 h. Septic shock still needing vasopressors: 50 mg IV every 6 h. Other acute use: 100 mg IV every 6–8 h, short term.", checked:1, more:"Do not delay for tests in adrenal crisis. Label starting range 100–500 mg.", notes:"" },
    { cat:"Endocrine", generic:"Methylprednisolone", cls:"Corticosteroid (IV)", brands:["solu-medrol","medrol","steroid"], dose:"10–40 mg IV to start, by indication. 125 mg only where a severe-disease protocol names it.", checked:1, more:"High-dose pulse (specialist only): 30 mg/kg IV over at least 30 min, repeated every 4–6 h for up to 48 h.", notes:"" },
    { cat:"Endocrine", generic:"Dexamethasone", cls:"Corticosteroid", brands:["decadron","dexona","steroid"], dose:"Cerebral oedema: 10 mg IV, then 4 mg IM every 6 h, then taper. COVID-19 needing oxygen: 6 mg PO/IV daily for up to 10 days.", checked:1, more:"Other uses: dose by indication (label 0.5–9 mg/day).", notes:"Also antiemetic, raised ICP." },

    /* ---- Endocrine / metabolic ---- */
    { cat:"Endocrine", generic:"Insulin (Regular)", cls:"Short-acting insulin", brands:["actrapid","huminsulin-r","insulin"], dose:"DKA: 0.1 U/kg/h IV infusion. Ward: SC per sliding scale.", notes:"Monitor glucose & K+ hourly in DKA." },
    { cat:"Endocrine", generic:"Metformin", cls:"Biguanide (antidiabetic)", brands:["glycomet","glucophage"], dose:"Start 500 mg PO twice daily or 850 mg daily with meals; raise by 500 mg a week to 1000 mg twice daily. Max 2550 mg/day.", checked:1, more:"eGFR 30–45: do not start; if already on it and eGFR is below 45, reduce and monitor. eGFR below 30: stop. Check B12 long term.", notes:"Hold if eGFR <30, sepsis, contrast, acidosis." },
    { cat:"Endocrine", generic:"Glimepiride", cls:"Sulfonylurea", brands:["amaryl"], dose:"Start 1–2 mg PO once daily with breakfast; raise by 1–2 mg every 1–2 weeks. Max 8 mg daily.", label:1, more:"Start 1 mg if elderly, renal impairment or hypoglycaemia risk.", notes:"Hypoglycaemia risk." },
    { cat:"Endocrine", generic:"Levothyroxine", cls:"Thyroid hormone", brands:["thyronorm","eltroxin"], dose:"Healthy adult: about 1.6 mcg/kg PO daily on an empty stomach, 30–60 min before breakfast. Elderly, heart disease or AF risk: start 12.5–25 mcg daily.", checked:1, more:"Adjust by 12.5–25 mcg every 4–6 weeks by TSH (every 6–8 weeks if elderly or cardiac).", notes:"Start low in elderly/cardiac." },
    { cat:"Endocrine", generic:"Tirzepatide", cls:"Dual GIP/GLP-1 receptor agonist", brands:["mounjaro","zepbound","tirzepatide","gip","glp1"], dose:"2.5 mg SC once weekly for 4 weeks, then 5 mg weekly. Raise by 2.5 mg after at least 4 weeks on each dose: 7.5, 10, 12.5, max 15 mg weekly.", label:1, more:"2.5 mg is only a starting dose; it does not control glucose.", notes:"Boxed warning: Thyroid C-cell tumors / MTC. Contraindicated in MEN2 or personal/family Hx MTC. Delayed gastric emptying alters oral drug absorption (use barrier contraception during escalation)." },

    /* ---- Neuro / sedation ---- */
    { cat:"Neuro/Sedation", generic:"Phenytoin", cls:"Anticonvulsant", brands:["eptoin","dilantin"], dose:"Status epilepticus, second line: 20 mg/kg IV (max 1500 mg) at 50 mg/min or slower, with ECG and BP. Maintenance: 100 mg PO/IV every 6–8 h by level.", checked:1, more:"Fosphenytoin is preferred in status: 20 mg PE/kg IV (max 1500 mg PE) at up to 150 mg PE/min. Non-emergency load on the label: 10–15 mg/kg IV. The status dose is guideline use, not on the label.", notes:"Correct level for albumin; cardiac monitoring on IV load." },
    { cat:"Neuro/Sedation", generic:"Levetiracetam", cls:"Anticonvulsant", brands:["levipil","keppra"], dose:"Start 500 mg PO/IV twice daily; raise by 1000 mg/day every 2 weeks to max 1500 mg twice daily.", checked:1, guide:"Status epilepticus, second line: 60 mg/kg IV once, max 4500 mg.", notes:"Renal dose adjustment." },
    { cat:"Neuro/Sedation", generic:"Sodium valproate", cls:"Anticonvulsant", brands:["valparin","encorate","valproate"], dose:"Status epilepticus, second line: 20–40 mg/kg IV once, max 3000 mg. Maintenance: start 10–15 mg/kg/day in divided doses, raise by 5–10 mg/kg/day weekly, max 60 mg/kg/day.", checked:1, more:"The status dose is guideline use, not on the label. Screen for pregnancy, severe liver disease and mitochondrial disease.", notes:"Avoid in pregnancy / hepatic disease." },
    { cat:"Neuro/Sedation", generic:"Lorazepam", cls:"Benzodiazepine", brands:["ativan","lorazepam"], dose:"Status epilepticus: 4 mg slow IV (0.1 mg/kg, max 4 mg, 2 mg/min); repeat once after 10–15 min, then second-line treatment. Anxiety: 2–3 mg PO per day in 2–3 divided doses.", checked:1, more:"Anxiety: usual 2–6 mg/day; elderly or frail start 1–2 mg/day, divided.", notes:"" },
    { cat:"Neuro/Sedation", generic:"Midazolam", cls:"Benzodiazepine", brands:["midazolam","fulsed"], dose:"Procedural sedation: 1–2.5 mg IV over at least 2 min; wait at least 2 min before more. More than 5 mg in total is rarely needed (3.5 mg if 60 or over, frail or on other sedatives).", checked:1, more:"ICU infusion: monitored, local protocol only.", guide:"Status epilepticus without IV access: 10 mg IM once if over 40 kg.", notes:"Reverse with flumazenil." },
    { cat:"Neuro/Sedation", generic:"Diazepam", cls:"Benzodiazepine", brands:["valium","calmpose"], dose:"Status epilepticus: 0.15–0.2 mg/kg slow IV, max 10 mg; repeat once after 5 min, then second-line treatment.", checked:1, more:"Seizure clusters, age 12 or over: 0.2 mg/kg rectal gel once. Anxiety: 2–10 mg PO two to four times daily. Muscle spasm: 2–10 mg PO three or four times daily.", notes:"" },
    { cat:"Neuro/Sedation", generic:"Haloperidol", cls:"Antipsychotic (typical)", brands:["haldol","serenace"], dose:"Acute agitation or delirium: 2.5–5 mg IM once; reassess before repeating. Elderly or frail: start 0.5 mg PO/IM, max 5 mg/day.", checked:1, more:"Psychosis, PO: moderate 0.5–2 mg, severe 3–5 mg, two or three times daily. Avoid IV: it is off label and can cause torsades. If it must be used, monitor the ECG throughout and correct potassium and magnesium.", notes:"QT, EPS; avoid in Parkinson's." },
    { cat:"Neuro/Sedation", generic:"Naloxone", cls:"Opioid antagonist", brands:["narcan","naloxone"], dose:"Opioid overdose: 0.4–2 mg IV every 2–3 min until breathing is adequate (IM/SC if no IV). After surgery or anaesthesia: 0.1–0.2 mg IV every 2–3 min.", checked:1, more:"No response after 10 mg: rethink the diagnosis. Watch for re-sedation with long-acting opioids: repeat every 1–2 h, or infuse from 2 mg in 500 mL.", notes:"Opioid overdose reversal; short half-life." },

    /* ---- Antihistamines ---- */
    { cat:"Other", generic:"Pheniramine", cls:"Antihistamine (sedating)", brands:["avil"], dose:"22.75–45.5 mg IV/IM (allergic reactions).", notes:"" },
    { cat:"Other", generic:"Cetirizine", cls:"Antihistamine (non-sedating)", brands:["cetzine","zyrtec","alerid"], dose:"5–10 mg PO once daily, max 10 mg in 24 h. Age 65 or over: 5 mg daily.", label:1, more:"Caution in liver or kidney disease.", notes:"" },
    { cat:"Other", generic:"Chlorpheniramine", cls:"Antihistamine (sedating)", brands:["cpm","piriton"], dose:"4 mg PO every 6 h.", notes:"" },

    /* ---- Electrolytes / emergency ---- */
    { cat:"Electrolytes", generic:"Calcium gluconate", cls:"Electrolyte", brands:["calcium gluconate"], dose:"Hyperkalaemia with ECG changes: 30 mL of 10% IV over 10 min, repeat if changes persist. Symptomatic hypocalcaemia: 10–20 mL of 10% IV (max 200 mg/min), may repeat every 6 h.", checked:1, more:"Repeat the ECG 5–10 min after each dose.", notes:"Large vein, cardiac monitoring. Does not lower potassium: give shifting and removal treatment too." },
    { cat:"Electrolytes", generic:"Magnesium sulfate", cls:"Electrolyte", brands:["magsulf","mgso4"], dose:"Torsades: 1–2 g IV over about 15 min. Severe asthma, poor first response: 2 g IV over 20 min once. Eclampsia or severe pre-eclampsia: 4–5 g IV, then 1–2 g/h.", checked:1, more:"Torsades, sustained or unstable: shock first. Torsades and asthma are guideline use, not on the label.", notes:"Monitor reflexes, breathing, BP, urine output and magnesium, above all in renal impairment." },
    { cat:"Electrolytes", generic:"Potassium chloride", cls:"Electrolyte", brands:["kcl","potklor"], dose:"IV, always diluted: max 10 mmol/h and 40 mmol/L by peripheral vein, max 200 mmol in 24 h. PO: 40–100 mmol/day, divided (20 mmol or less per dose).", checked:1, more:"Potassium below 2.0 with ECG changes or paralysis: up to 40 mmol/h with continuous ECG and central access, max 400 mmol in 24 h. Prevention: 20 mmol/day PO.", notes:"Never IV push or undiluted. Recheck potassium and ECG." },
    { cat:"Electrolytes", generic:"Sodium bicarbonate", cls:"Alkalinising agent", brands:["nahco3","sodabicarb"], dose:"Not routine in cardiac arrest or hyperkalaemia. Consider for severe metabolic acidosis (such as septic shock with pH 7.2 or below and AKI), hyperkalaemic arrest, or sodium-channel blocker or TCA poisoning with wide QRS.", checked:1, more:"Less urgent acidosis: 2–5 mEq/kg IV over 4–8 h by blood gas. Arrest where indicated: 44.6–100 mEq IV, then 44.6–50 mEq every 5–10 min by blood gas.", notes:"Watch sodium, volume, potassium and ionised calcium." },
    { cat:"Electrolytes", generic:"Mannitol", cls:"Osmotic diuretic", brands:["mannitol"], dose:"Raised ICP: 0.25 g/kg IV over at least 30 min, may repeat every 6–8 h. Herniation or ICP crisis: 0.5–1 g/kg IV over 5–15 min, may repeat every 4–6 h.", checked:1, notes:"Monitor osmolality and gap, sodium, kidney function, urine output and BP." },

    /* ---- Antimicrobial (reserve agents also in the gold monograph library) ---- */
    { cat:"Antimicrobial", generic:"Cefiderocol", cls:"Siderophore cephalosporin", brands:["fetroja","cefiderocol"], dose:"IV over 3 h. CrCl 60–119: 2 g every 8 h. CrCl 120 or more: 2 g every 6 h. CrCl 30–59: 1.5 g every 8 h. CrCl 15–29: 1 g every 8 h. CrCl below 15 or haemodialysis: 0.75 g every 12 h.", label:1, more:"Usually 7–14 days. On dialysis days give it straight after the session. CRRT by effluent: up to 2 L/h 1.5 g every 12 h; 2.1–3 L/h 2 g every 12 h; 3.1–4 L/h 1.5 g every 8 h; 4.1 L/h or more 2 g every 8 h.", notes:"Reserve siderophore cephalosporin for carbapenem-resistant Gram-negatives (CRE, CRAB, DTR-P. aeruginosa). Dose adjust in renal impairment." },

    /* ---- Vaccines & Immunobiologicals ---- */
    { cat:"Vaccine", generic:"Rabies Vaccine", cls:"Inactivated cell-culture viral vaccine", brands:["rabipur","verorab","abhayrab","indirab","rabivax","berab","human rabies vaccine","human + rabies vaccine"], dose:"PEP (Essen): 1 vial IM on Days 0, 3, 7, 14, 28 (deltoid; never gluteal). Updated Thai Red Cross: 2-site ID (0.1 mL left & right deltoid) on Days 0, 3, 7. PrEP: Days 0, 7, 21/28.", notes:"Wound wash >=15 min with soap & water. Category III bites require RIG (HRIG 20 IU/kg or ERIG 40 IU/kg) infiltrated into wound on Day 0. Rabies is 100% fatal: NO contraindications to PEP, pregnancy included." },
    { cat:"Vaccine", generic:"Tetanus Toxoid", cls:"Inactivated bacterial toxoid (TT / Td / Tdap)", brands:["tetvac","bett","boostrix","adacel","dual antigen","tt","td","tdap"], dose:"0.5 mL IM (deltoid). Primary: 3 doses (0, 1-2, 6-12 mo). Routine adult booster every 10 yr. Clean minor wound: booster if >=10 yr. Dirty/tetanus-prone: booster if >=5 yr + TIG 250-500 IU if unimmunized.", notes:"Maternal immunization in pregnancy (2 doses Td/TT or 1 dose Tdap at 27-36 weeks) prevents neonatal tetanus." },
    { cat:"Vaccine", generic:"Hepatitis B Vaccine", cls:"Recombinant viral surface antigen (HBsAg)", brands:["engerix-b","genevac-b","shanvac-b","elovac-b","hep b"], dose:"Adults (>=20 yr): 1 mL (20 mcg) IM at 0, 1, 6 months (deltoid). Infants/children: 0.5 mL (10 mcg) IM at birth, 6, 10, 14 weeks. Dialysis/immunocompromised: 40 mcg at 0, 1, 2, 6 months.", notes:"Universal infant birth dose within 24 hours. Anti-HBs titer >=10 mIU/mL indicates seroprotection." },
    { cat:"Vaccine", generic:"Hepatitis A Vaccine", cls:"Inactivated viral vaccine", brands:["havrix","avaxim","biovac-a","hep a"], dose:"Adults (>=19 yr): 1.0 mL (1440 EL.U) IM at 0 and 6–12 months. Children (1-18 yr): 0.5 mL (720 EL.U) IM at 0 and 6–12 months.", notes:"Pre-exposure prophylaxis for travel, chronic liver disease, MSM, clotting factor disorders. Post-exposure within 14 days of contact." },
    { cat:"Vaccine", generic:"Influenza Vaccine", cls:"Inactivated quadrivalent influenza vaccine", brands:["vaxigrip","fluarix","influvac","fluquadri","flu"], dose:"0.5 mL IM once annually (deltoid). Children 6 mo–8 yr receiving first-ever flu vaccine require 2 doses >=4 weeks apart.", notes:"Annual vaccination recommended for pregnant women, elderly >=65 yr, chronic pulmonary/cardiac disease, healthcare workers. Safe in pregnancy." },
    { cat:"Vaccine", generic:"Pneumococcal Conjugate Vaccine", cls:"Bacterial capsular polysaccharide conjugate (PCV13 / PCV15 / PCV20)", brands:["prevenar","prevenar-13","vaxneuvance","synflorix","pcv"], dose:"Infants: 0.5 mL IM at 6, 10, 14 weeks + booster at 9-12 months. Adults >=65 yr or high-risk (asplenia, CKD, CSF leak, immunocompromise): single dose PCV20 IM (or PCV15 followed by PPSV23 >=1 yr later).", notes:"Prevents invasive pneumococcal disease (meningitis, bacteremia, bacteremic pneumonia). Deltoid injection." },
    { cat:"Vaccine", generic:"Pneumococcal Polysaccharide Vaccine", cls:"Bacterial capsular polysaccharide vaccine (PPSV23)", brands:["pneumovax","pneumovax-23","ppsv23"], dose:"0.5 mL IM or SC single dose in adults >=65 yr, or adults 19-64 with chronic medical conditions (DM, COPD, cirrhosis, heart failure).", notes:"If PCV was given first, give PPSV23 >=1 year later (>=8 weeks in immunocompromised/asplenia). Revaccination after 5 years for asplenia/immunocompromise." },
    { cat:"Vaccine", generic:"Typhoid Vaccine", cls:"Conjugate / Vi polysaccharide vaccine (TCV / Vi-PS)", brands:["typbar","typbar-tcv","typhivax","typhoid"], dose:"Typhoid Conjugate (TCV): single 0.5 mL IM dose from 6 months of age. Vi Polysaccharide: single 0.5 mL IM/SC dose (>=2 yr), booster every 2-3 years.", notes:"TCV provides superior immunogenicity and long-lasting T-cell dependent memory in young infants and adults." },
    { cat:"Vaccine", generic:"MMR Vaccine", cls:"Live attenuated viral vaccine (Measles, Mumps, Rubella)", brands:["tresivac","priorix","m-vac","mmr"], dose:"0.5 mL SC. Children: 2 doses (first at 9-12 months, second at 15-18 months). Non-immune adults: 1 or 2 doses SC >=4 weeks apart.", notes:"Live vaccine: CONTRAINDICATED in pregnancy and severe immunocompromise. Avoid pregnancy for 1 month after vaccination." },
    { cat:"Vaccine", generic:"Varicella Vaccine", cls:"Live attenuated viral vaccine", brands:["varilrix","variped","varicella"], dose:"0.5 mL SC as a 2-dose series separated by 4-8 weeks (first dose at 12-15 months, second at 4-6 years; or unimmunized adolescents/adults).", notes:"Live vaccine: CONTRAINDICATED in pregnancy and severe cell-mediated immunocompromise. Avoid salicylates for 6 weeks (Reye syndrome risk)." },
    { cat:"Vaccine", generic:"Human Papillomavirus Vaccine", cls:"Recombinant viral capsid L1 VLP vaccine (Gardasil / Cervavac)", brands:["gardasil","gardasil-9","cervavac","hpv"], dose:"Age 9-14 yr: 2 doses (0, 6 months) 0.5 mL IM. Age >=15 yr or immunocompromised: 3 doses (0, 1-2, 6 months) 0.5 mL IM.", notes:"Prevents cervical, anogenital, and oropharyngeal cancers. Observe seated for 15 min post-injection (syncope precaution). Defer in pregnancy." },
    { cat:"Vaccine", generic:"Herpes Zoster Vaccine", cls:"Recombinant adjuvanted subunit vaccine (Shingrix)", brands:["shingrix","zoster"], dose:"0.5 mL IM as a 2-dose series (Month 0 and Month 2 to 6). Reconstitute antigen with AS01B adjuvant liquid.", notes:"Indicated for adults >=50 yr and immunocompromised >=19 yr to prevent shingles and postherpetic neuralgia. Non-live; safe in immunocompromised." },
    { cat:"Vaccine", generic:"Rotavirus Vaccine", cls:"Live attenuated oral viral vaccine", brands:["rotavac","rotasiil","rotateq","rotarix"], dose:"STRICTLY ORAL: 3 doses at 6, 10, 14 weeks (Rotavac/Rotasiil/Rotateq) or 2 doses at 6, 10 weeks (Rotarix). Finish series by 8 months (32 weeks).", notes:"NEVER INJECT. Contraindicated in history of intussusception, uncorrected GI malformation, or SCID. Warn parents of intussusception signs." },
    { cat:"Vaccine", generic:"BCG Vaccine", cls:"Live attenuated bacterial vaccine (Mycobacterium bovis)", brands:["bcg","tubervac"], dose:"STRICTLY INTRADERMAL into left deltoid: neonates <1 mo: 0.05 mL; infants >=1 mo: 0.1 mL as single dose at birth or first contact.", notes:"Prevents TB meningitis and miliary TB. Pale wheal must appear. Never give SC (causes cold abscesses/lymphadenitis). Normal scar evolves by 8-12 weeks." },

    /* ---- Oncology (targeted / immunotherapy reference) ---- */
    { cat:"Oncology", generic:"Trastuzumab deruxtecan", cls:"HER2-directed antibody-drug conjugate", brands:["enhertu","her2 adc"], dose:"HER2-selected breast cancer, HER2-mutant NSCLC, HER2-positive (IHC 3+) solid tumours: 5.4 mg/kg IV q3w. HER2-positive gastric/GEJ after trastuzumab: 6.4 mg/kg IV q3w.", label:1, more:"Breast: HER2-positive, HER2-low or ultralow metastatic, and early disease as on the label. With pertuzumab first line: 840 mg, then 420 mg q3w. Stop for good if ILD is grade 2 or worse. Monitor CBC and LVEF. Premedicate for vomiting.", notes:"Boxed: ILD/pneumonitis (fatal risk, hold early), LVEF decline, embryo-fetal toxicity. Not interchangeable with trastuzumab." },
    { cat:"Oncology", generic:"Zanubrutinib", cls:"BTK inhibitor (2nd generation, covalent)", brands:["brukinsa","btk"], dose:"160 mg PO twice daily or 320 mg PO once daily.", label:1, more:"Child-Pugh C: 80 mg twice daily. Moderate CYP3A inhibitor: 80 mg twice daily. Strong inhibitor: usually 80 mg once daily (80 mg twice daily with clarithromycin 250 mg twice daily or posaconazole suspension 100 mg daily). Avoid strong inducers; with a moderate inducer that cannot be avoided, 320 mg twice daily.", notes:"B-cell malignancies (MCL, CLL, Waldenstrom, MZL). Bleeding, AF, cytopenias; hold peri-operatively." },
    { cat:"Oncology", generic:"Cemiplimab", cls:"Anti-PD-1 monoclonal antibody", brands:["libtayo","pd1"], dose:"350 mg IV over 30 min q3w.", label:1, more:"Adjuvant high-risk cutaneous SCC after surgery and radiation: 350 mg q3w for 12 weeks then 700 mg q6w, or 350 mg q3w, up to 48 weeks in total. Advanced skin cancers: up to 24 months.", notes:"Cutaneous SCC, basal cell, NSCLC. Immune-mediated toxicities (colitis, pneumonitis, hepatitis, endocrinopathies)." },
    { cat:"Oncology", generic:"Daraxonrasib", cls:"Pan-RAS inhibitor (KRAS G12 / multi-RAS)", brands:["rasonque","daraxonrasib","ras","kras","pancreatic"], dose:"300 mg PO once daily, only after at least 1 earlier systemic treatment for metastatic pancreatic adenocarcinoma, or if not fit for multi-drug treatment.", label:1, more:"For side effects: 200 mg, then 150 mg daily; stop if 150 mg is not tolerated. Strong inducer that cannot be avoided: 400 mg daily. Start skin protection at the beginning. First-line and combination use is still investigational. Availability in India not verified.", notes:"Targeted pan-RAS(ON) inhibitor for KRAS-mutated pancreatic adenocarcinoma (RASolute 302). Rash, GI, LFT monitoring." },
    { cat:"Oncology", generic:"Cisplatin", cls:"Platinum alkylating-like (DNA cross-linker)", brands:["cismap","platinex","cisplatin"], dose:"Testicular: 20 mg/m² IV daily for 5 days per cycle. Ovarian: 75–100 mg/m² q3–4w. Bladder: 50–70 mg/m² q3–4w.", checked:1, more:"Bladder, heavily pretreated: start 50 mg/m² q4w.", guide:"With radiotherapy (such as cervical cancer): 40 mg/m² IV weekly.", notes:"Hydration protocol mandatory. High emetogenic risk (NK1+5-HT3+dex); nephrotoxicity and ototoxicity." },
    { cat:"Oncology", generic:"Carboplatin", cls:"Platinum alkylating-like (DNA cross-linker)", brands:["carboplatin","paraplatin"], dose:"Dose in mg (not mg/m²) = target AUC × (GFR + 25). Ovarian: AUC 4–6. Other regimens: the protocol's AUC.", checked:1, more:"Cap estimated GFR at 125 mL/min: max 600 mg for AUC 4, 750 mg for AUC 5, 900 mg for AUC 6. Label alternatives: 360 mg/m² q4w alone, 300 mg/m² q4w with cyclophosphamide.", notes:"Dose based on GFR (CrCl). Myelosuppression (nadir day 21)." },
    { cat:"Oncology", generic:"Oxaliplatin", cls:"Platinum alkylating-like (DNA cross-linker)", brands:["eloxatin","oxaltor"], dose:"IV over 2 h. FOLFOX: 85 mg/m² q2w. CAPOX: 130 mg/m² q3w with capecitabine 1000 mg/m² twice daily on days 1–14.", checked:1, more:"CrCl below 30: 65 mg/m² in the q2w regimen; do not carry this over to CAPOX, get specialist advice. CrCl 30–79: no change to the starting dose.", notes:"Acute cold-induced dysesthesia/pharyngolaryngeal dysesthesia; avoid cold drinks/exposure." },
    { cat:"Oncology", generic:"Paclitaxel", cls:"Taxane microtubule inhibitor", brands:["taxol","paclitaxel"], dose:"175 mg/m² IV over 3 h q3w (breast, or ovarian with cisplatin), or 135 mg/m² over 24 h q3w (ovarian or NSCLC with cisplatin).", checked:1, more:"Kaposi sarcoma: 135 mg/m² over 3 h q3w or 100 mg/m² q2w. Liver impairment, 3 h infusion: bilirubin 1.26–2 × ULN 135 mg/m²; 2.01–5 × ULN 90 mg/m²; above 5 × ULN or transaminases 10 × ULN or more, not recommended.", guide:"Breast regimens: 80 mg/m² IV weekly.", notes:"Mandatory premedication (dexamethasone, H1, H2 blockers) for hypersensitivity. Peripheral neuropathy." },
    { cat:"Oncology", generic:"Docetaxel", cls:"Taxane microtubule inhibitor", brands:["taxotere","docetaxel"], dose:"IV over 1 h q3w. Breast, single agent: 60–100 mg/m². Adjuvant breast, NSCLC, prostate, gastric, head and neck: 75 mg/m².", label:1, more:"Do not give if bilirubin is above ULN, or AST/ALT above 1.5 × ULN with alkaline phosphatase above 2.5 × ULN. Prostate: with prednisone 5 mg twice daily.", notes:"Mandatory oral dexamethasone premedication for fluid retention and hypersensitivity." },
    { cat:"Oncology", generic:"Doxorubicin", cls:"Anthracycline topoisomerase II inhibitor", brands:["adriamycin","doxorubicin"], dose:"Adjuvant breast with cyclophosphamide: 60 mg/m² IV q21d for 4 cycles. Single agent: 60–75 mg/m² q21d. Combination: 40–75 mg/m² q21–28d.", checked:1, more:"Track the lifetime dose: cardiomyopathy risk is about 1–2% at 300, 3–5% at 400, 5–8% at 450 and 6–20% at 500 mg/m². Bilirubin 1.2–3 mg/dL: cut by 50%; 3.1–5: cut by 75%; above 5 or Child-Pugh C: do not give. Not interchangeable with liposomal doxorubicin.", notes:"Cardiotoxicity: baseline LVEF required; vesicant (dexrazoxane for extravasation); red urine discoloration." },
    { cat:"Oncology", generic:"Fluorouracil (5-FU)", cls:"Antimetabolite (pyrimidine analogue)", brands:["5-fu","fluorouracil","flurox"], dose:"Colorectal: 400 mg/m² IV bolus on day 1, then 2400–3000 mg/m² over 46 h, q2w. Pancreatic: 400 mg/m² bolus, then 2400 mg/m² over 46 h, q2w.", label:1, more:"Boxed warning: test for DPYD variants before starting unless treatment cannot wait. Complete DPD deficiency: avoid, no safe dose. Partial: reduce. Bolus colorectal regimen: 500 mg/m² on days 1, 8, 15, 22, 29, 36 of 8 weeks.", notes:"DPD deficiency risk. Stomatitis, diarrhea, hand-foot syndrome, coronary vasospasm." },
    { cat:"Oncology", generic:"Capecitabine", cls:"Antimetabolite (oral 5-FU prodrug)", brands:["xeloda","capnat","capecitabine"], dose:"PO twice daily on days 1–14 of 21. Colorectal, single agent: 1250 mg/m². With oxaliplatin (CAPOX): 1000 mg/m². Metastatic breast: 1000 or 1250 mg/m².", label:1, more:"CrCl 30–50: reduce by 25%. CrCl below 30: do not use. Complete DPD deficiency: avoid (boxed warning). Rectal with radiation 825 mg/m² twice daily; gastric 625 mg/m² twice daily on days 1–21 of 21; adjuvant pancreatic 830 mg/m² twice daily on days 1–21 of 28.", notes:"Oral 5-FU prodrug. Take with water within 30 min after meals. Hand-foot syndrome, diarrhea." },
    { cat:"Oncology", generic:"Gemcitabine", cls:"Antimetabolite (nucleoside analogue)", brands:["gemzar","gemtaz"], dose:"IV over 30 min. NSCLC: 1000 mg/m² days 1, 8, 15 of 28, or 1250 mg/m² days 1, 8 of 21. Breast: 1250 mg/m² days 1, 8 of 21. Ovarian: 1000 mg/m² days 1, 8 of 21. Pancreatic: 1000 mg/m² weekly for 7 weeks, 1 week off, then weekly for 3 of every 4 weeks.", label:1, more:"Infusions over 60 min, or more often than weekly, are more toxic.", notes:"Infusion rate control (fixed dose rate 10 mg/m²/min optimizes intracellular activation). Flu-like symptoms." },
    { cat:"Oncology", generic:"Irinotecan", cls:"Topoisomerase I inhibitor (camptothecin)", brands:["camptosar","irinotecan"], dose:"Colorectal, single agent: 125 mg/m² IV on days 1, 8, 15, 22 then 2 weeks off, or 350 mg/m² q3w. With infusional 5-FU/LV on the label: 180 mg/m² on days 1, 15, 29 of a 6-week cycle.", checked:1, more:"With bolus 5-FU/LV: 125 mg/m² on days 1, 8, 15, 22 of 6 weeks. UGT1A1 *28/*28, *6/*6 or *6/*28: start at least one dose level lower.", guide:"FOLFIRI: 180 mg/m² q2w with infusional 5-FU/LV.", notes:"Early acute cholinergic syndrome: treat with Atropine 0.25-1 mg IV/SC. Late delayed diarrhea: high-dose Loperamide." },
    { cat:"Oncology", generic:"Methotrexate", cls:"Antimetabolite (antifolate)", brands:["folitrax","methotrexate"], dose:"Rheumatoid arthritis: start 7.5 mg PO once WEEKLY, same day each week; raise by response. Above 20 mg/week serious toxicity is more likely.", checked:1, more:"Give folic acid. Cancer: the dose is set by the regimen; 500 mg/m² or more needs leucovorin rescue, hydration, alkaline urine and drug levels, and consider leucovorin from 100 mg/m².", notes:"Never daily for RA or psoriasis: daily dosing has killed patients." },
    { cat:"Oncology", generic:"Pembrolizumab", cls:"Anti-PD-1 checkpoint inhibitor", brands:["keytruda","pembrolizumab"], dose:"200 mg IV over 30 min q3w, or 400 mg q6w.", label:1, more:"Children (labelled uses): 2 mg/kg q3w, max 200 mg. The SC product is dosed separately.", notes:"Immune checkpoint inhibitor (anti-PD-1). Monitor for immune-related adverse events (irAEs: pneumonitis, colitis, hepatitis, endocrinopathies)." },
    { cat:"Oncology", generic:"Nivolumab", cls:"Anti-PD-1 checkpoint inhibitor", brands:["opdivo","nivolumab"], dose:"Single agent: 240 mg IV over 30 min q2w, or 480 mg q4w.", label:1, more:"Combinations differ. Melanoma or HCC: 1 mg/kg with ipilimumab 3 mg/kg q3w for 4 doses. Renal or oesophageal SCC: 3 mg/kg with ipilimumab 1 mg/kg q3w for 4 doses. NSCLC, mesothelioma, urothelial, gastric: 360 mg q3w. Age 12 or over and under 40 kg: 3 mg/kg q2w or 6 mg/kg q4w. The SC product is dosed separately.", notes:"Anti-PD-1 checkpoint inhibitor. Immune-related adverse events; manage with corticosteroids." },
    { cat:"Oncology", generic:"Osimertinib", cls:"EGFR tyrosine kinase inhibitor (3rd generation)", brands:["tagrisso","osimertinib"], dose:"80 mg PO once daily.", label:1, notes:"3rd-gen EGFR TKI (Exon 19 del, L858R, T790M). QTc prolongation, cardiomyopathy, ILD/pneumonitis." },
    { cat:"Oncology", generic:"Tarlatamab", cls:"DLL3 x CD3 bispecific T-cell engager", brands:["imdelltra","tarlatamab"], dose:"Cycle 1: 1 mg IV over 1 h on day 1, 10 mg on day 8, 10 mg on day 15; then 10 mg q2w.", label:1, more:"Observe for 6–8 h from the start of the infusion on days 1 and 8, and stay within 1 h of care, with a carer, for 48 h after each. Day 15 and cycle 2: 6–8 h; cycles 3–4: 3–4 h; from cycle 5: 2 h.", notes:"DLL3-targeted bispecific for ES-SCLC after platinum. Boxed warning: CRS and ICANS." },
    { cat:"Oncology", generic:"Vorasidenib", cls:"Dual IDH1/IDH2 inhibitor", brands:["voranigo","vorasidenib"], dose:"40 mg PO once daily, with or without food, swallowed whole.", label:1, more:"Age 12 or over and under 40 kg: 20 mg daily. For side effects: 40, then 20, then 10 mg. The Indian product information differs on food: follow it when prescribing in India.", notes:"Dual IDH1/IDH2 inhibitor for IDH-mutant grade 2 diffuse glioma. LFT elevation monitoring." },
    { cat:"Oncology", generic:"Zolbetuximab", cls:"Claudin-18.2-directed cytolytic antibody", brands:["vyloy","zolbetuximab"], dose:"800 mg/m² IV first dose, then 600 mg/m² q3w or 400 mg/m² q2w.", label:1, more:"No dose reductions: pause or stop for toxicity. Start the first infusion slowly. Needs a CLDN18.2-positive, HER2-negative tumour.", notes:"CLDN18.2-targeted antibody for gastric/GEJ adenocarcinoma with chemotherapy. Nausea/vomiting premedication." }
  ];

  /* ---- search helpers (self-contained fuzzy) ---- */
  function lev(a,b){if(a===b)return 0;var m=a.length,n=b.length;if(!m)return n;if(!n)return m;var d=[];for(var i=0;i<=n;i++)d[i]=i;for(var i2=1;i2<=m;i2++){var prev=d[0];d[0]=i2;for(var j=1;j<=n;j++){var t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a.charAt(i2-1)===b.charAt(j-1)?0:1));prev=t;}}return d[n];}
  function fuzzy(q,gen){if(gen.indexOf(q)>=0)return true;var toks=gen.split(/[^a-z0-9]+/);for(var i=0;i<toks.length;i++){var w=toks[i];if(w.length<3)continue;var max=q.length<=5?1:2;if(Math.abs(w.length-q.length)<=max&&lev(q,w)<=max)return true;}return false;}

  function toResult(d){ return { drug:d.generic, dose:d.dose, route:"", frequency:"", duration:"", why:d.cls, syndromes:[d.cls], _med:true }; }

  // returns search-result-shaped entries for the global search
  function match(q){
    q=(q||"").toLowerCase().trim(); if(q.length<2) return [];
    var out=[];
    DRUGS.forEach(function(d){
      var hay=(d.generic+" "+d.cls+" "+d.brands.join(" ")).toLowerCase();
      var hit=hay.indexOf(q)>=0;
      if(!hit) hit=d.brands.some(function(b){b=b.toLowerCase();return b===q||(q.length>=3&&(b.indexOf(q)===0||q.indexOf(b)===0));});
      if(!hit&&q.length>=4) hit=fuzzy(q,d.generic.toLowerCase());
      if(hit) out.push(toResult(d));
    });
    return out;
  }
  function findByName(name){
    if(!name) return null;
    var n=String(name).toLowerCase().trim();
    if (/rabies\s*vaccine|human\s*\+\s*rabies|rabies.*human/i.test(n)) n = "rabies vaccine";
    else if (/tetanus\s*toxoid|tdap|\btt\b|adsorbed\s*tetanus/i.test(n)) n = "tetanus toxoid";
    else if (/rotavirus\s*vaccine/i.test(n)) n = "rotavirus vaccine";
    else if (/typhoid\s*vaccine|salmonella\s*typhi|purified\s*vi.*typhoid/i.test(n)) n = "typhoid vaccine";
    else if (/hepatitis\s*b\s*vaccine|aluminium.*hepatitis\s*b/i.test(n)) n = "hepatitis b vaccine";
    else if (/hepatitis\s*a\s*vaccine/i.test(n)) n = "hepatitis a vaccine";
    else if (/influenza\s*vaccine/i.test(n)) n = "influenza vaccine";
    else if (/pneumococc\w*\s*(?:polysaccharide\s*)?conjugate\s*vaccine/i.test(n)) n = "pneumococcal conjugate vaccine";
    else if (/pneumococc\w*\s*polysaccharide\s*vaccine/i.test(n)) n = "pneumococcal polysaccharide vaccine";
    else if (/measles.*mumps.*rubella|mmr/i.test(n)) n = "mmr vaccine";
    else if (/varicella\s*vaccine/i.test(n)) n = "varicella vaccine";
    else if (/human\s*papilloma\w*|hpv/i.test(n)) n = "human papillomavirus vaccine";
    else if (/herpes\s*zoster|shingles/i.test(n)) n = "herpes zoster vaccine";
    else if (/\bbcg\b/i.test(n)) n = "bcg vaccine";
    for(var i=0;i<DRUGS.length;i++) if(DRUGS[i].generic.toLowerCase()===n) return DRUGS[i];
    var baseName=n.replace(/\s*\([^)]*\)/g," ").replace(/\s+\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|g|ml|l|%|iu|units?|meq|mmol)\b/gi," ").trim();
    if(baseName&&baseName!==n){
      for(var j=0;j<DRUGS.length;j++) if(DRUGS[j].generic.toLowerCase()===baseName) return DRUGS[j];
    }
    return null;
  }

  /* ---- structured on-device index search (powers the Drug Index sheet) ----
     Returns ranked rows shaped for the medication-list UI:
       { generic, cls, brands:[realBrandsOnly], form, dose }
     Pure, synchronous, offline. Real curated data — never fabricated. */
  var CLASS_ABBR = { ppi:1,h2:1,"h2 blocker":1,nsaid:1,doac:1,lmwh:1,ufh:1,statin:1,ccb:1,acei:1,
    arb:1,bb:1,"beta blocker":1,saba:1,ics:1,steroid:1,antiemetic:1,laxative:1,insulin:1,asa:1,
    ntg:1,gtn:1,txa:1,mgso4:1,kcl:1,nahco3:1,pcm:1,cpm:1 };
  function realBrands(d){ return (d.brands||[]).filter(function(b){ return !CLASS_ABBR[String(b).toLowerCase()]; }); }
  // Coarse formulation hint parsed from the adult-dose string (display only).
  function formHint(dose){
    var s=(dose||"").toLowerCase(), f=[];
    if(/\biv\b|infusion|bolus|\bim\b/.test(s)) f.push("Injection");
    if(/\bpo\b|oral|tablet|before food|before breakfast|once daily|twice daily|\bod\b|\bbd\b|\btds\b/.test(s)) f.push("Tablet");
    if(/neb/.test(s)) f.push("Nebule");
    if(/\bsc\b/.test(s)) f.push("SC");
    if(/\bsl\b|sublingual/.test(s)) f.push("SL");
    if(!f.length) f.push("—");
    return f.slice(0,2).join(" / ");
  }
  // q==="" returns the whole formulary (caller shows it as "common medicines").
  function searchIndex(q){
    q=(q||"").toLowerCase().trim();
    var out=[];
    DRUGS.forEach(function(d){
      var gen=d.generic.toLowerCase(), cls=(d.cls||"").toLowerCase();
      var brs=realBrands(d), brsL=brs.map(function(b){return b.toLowerCase();});
      var rank=-1;
      if(!q) rank=5;
      else if(gen===q||brsL.indexOf(q)>=0) rank=0;
      else if(gen.indexOf(q)===0||brsL.some(function(b){return b.indexOf(q)===0;})) rank=1;
      else if(gen.indexOf(q)>=0||cls.indexOf(q)>=0||brsL.some(function(b){return b.indexOf(q)>=0;})) rank=2;
      else if(q.length>=4&&fuzzy(q,gen)) rank=3;
      if(rank>=0) out.push({ rank:rank, generic:d.generic, cls:d.cls, brands:brs, form:formHint(d.dose), dose:d.dose });
    });
    out.sort(function(a,b){ return a.rank-b.rank || a.generic.localeCompare(b.generic); });
    return out;
  }

  function esc(s){return String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
  function detailHTML(d){
    // Legacy formulary card retired — all drugs display the Gold-Standard clinical monograph
    return "";
  }

  /* The Drugs Database is the single browse/dosing surface. Keep the old API
     as a redirect for callers such as Oncology; shared formulary data stays local. */
  function dIco(n,c){ return (window.ICONS&&ICONS.get)?ICONS.get(n,c||"mc-ico"):""; }
  function openList(){
    if(window.MEDDB && window.MEDDB.openList) return window.MEDDB.openList();
    if(window.toast) window.toast("Drugs Database loading…");
  }
  function close(){ if(window.MEDDB && window.MEDDB.close) window.MEDDB.close(); }

  /* ---- Drug Interactions entry point (mounts window.MEDLIST's med-list builder) ----
     Uses the shared mc-overlay chrome; the body is fully
     owned/rendered by MEDLIST.mount (medlist.js), not by this file. */
  var interactionsRoot = null;
  function ensureInteractionsRoot(){
    if(interactionsRoot) return interactionsRoot;
    injectFallbackCSS();
    interactionsRoot=document.createElement("div");
    interactionsRoot.id="miOverlay"; interactionsRoot.className="mc-overlay ddi-overlay";
    // One clean sticky header (no duplicated title): back · title/subtitle · patient pill,
    // then a thin advisory line, then the workspace body owned by MEDLIST.mount.
    interactionsRoot.innerHTML=
      '<header class="ddi-head">'+
        '<button class="ddi-back" id="miClose" aria-label="Back" title="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button>'+
        '<div class="ddi-head-titles"><div class="ddi-head-title">Drug Interactions</div>'+
        '<div class="ddi-head-sub">Medication safety check</div></div>'+
        '<button type="button" class="ddi-patient" id="ddiPatientPill" aria-label="Ward Sync: no patient selected, select patient">Select patient</button>'+
      '</header>'+
      '<div class="ddi-advisory">Clinical decision support: verify with local protocol.</div>'+
      '<div class="ddi-body" id="miBody"></div>';
    document.body.appendChild(interactionsRoot);
    interactionsRoot.querySelector("#miClose").addEventListener("click", closeInteractions);
    interactionsRoot.querySelector("#ddiPatientPill").addEventListener("click", function(){
      try { if (window.openGHIS) { window.openGHIS(); return; } } catch(e){}
      if (window.toast) window.toast("Open Ward Sync from the menu to pick a patient.");
    });
    return interactionsRoot;
  }
  function ptInitials(name){
    name=String(name||"").trim(); if(!name) return "PT";
    return name.split(/\s+/).map(function(p){return p.charAt(0).toUpperCase();}).join("").slice(0,3) || "PT";
  }
  // Patient pill = initials only (never full identifiers), reflecting Ward-Sync selection.
  function updatePatientPill(){
    var pill=interactionsRoot&&interactionsRoot.querySelector("#ddiPatientPill"); if(!pill) return;
    var pt=null; try{ pt=window.GHISMEDS&&window.GHISMEDS.getSelectedPatient&&window.GHISMEDS.getSelectedPatient(); }catch(e){}
    if(pt&&pt.patientId){ pill.textContent="● "+ptInitials(pt.name); pill.className="ddi-patient ddi-patient-on"; pill.title="Ward Sync patient selected"; }
    else { pill.textContent="Select patient"; pill.className="ddi-patient"; pill.title=""; }
  }
  function openInteractions(){
    ensureInteractionsRoot();
    interactionsRoot.classList.add("on");
    document.body.classList.add("mc-lock","smd-ddi-open");   // smd-ddi-open hides the floating Home/ICU FABs
    updatePatientPill();
    if(window.MEDLIST && window.MEDLIST.mount) window.MEDLIST.mount(interactionsRoot.querySelector("#miBody"));
  }
  function closeInteractions(){ if(interactionsRoot){ interactionsRoot.classList.remove("on"); document.body.classList.remove("mc-lock","smd-ddi-open"); } }
  document.addEventListener("keydown", function(e){ if(e.key==="Escape"&&interactionsRoot&&interactionsRoot.classList.contains("on")){ e.stopPropagation(); closeInteractions(); } }, true);

  function injectFallbackCSS(){
    if(document.getElementById("mc-styles")||document.getElementById("md-fallback-styles")) return;
    var css=".mc-overlay{position:fixed;inset:0;z-index:872;background:var(--paper,#f7f7f5);display:none;flex-direction:column;overflow:hidden}.mc-overlay.on{display:flex}.mc-top{display:flex;align-items:center;gap:10px;padding:14px;background:var(--panel,#fff);border-bottom:1px solid var(--line,#e5e5e0)}.mc-back{background:transparent;border:1px solid var(--teal,#0a9396);color:var(--teal,#0a9396);border-radius:9px;height:34px;padding:0 12px;font:600 13px system-ui;cursor:pointer}.mc-title{flex:1;text-align:center;font:800 16px system-ui}.mc-count{font-size:11px;background:var(--teal-soft,#e0f2f1);color:var(--teal,#0a9396);border-radius:8px;padding:1px 7px}.mc-body{flex:1;overflow-y:auto;padding:14px;max-width:1100px;margin:0 auto;width:100%;box-sizing:border-box}.mc-search{width:100%;box-sizing:border-box;border:1.5px solid var(--line,#e5e5e0);border-radius:11px;padding:11px 14px;font:500 14px system-ui;margin-bottom:11px}.mc-cats{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:14px}.mc-cat{background:var(--panel,#fff);border:1px solid var(--line,#e5e5e0);border-radius:16px;padding:6px 12px;font:600 12px system-ui;cursor:pointer}.mc-cat.on{background:var(--teal,#0a9396);color:#fff}.mc-grp-h{font:800 12px system-ui;text-transform:uppercase;color:var(--slate-soft,#888);margin:14px 0 8px}.mc-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}@media(min-width:720px){.mc-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}.mc-card{border:1px solid var(--line,#e5e5e0);border-radius:12px;background:var(--panel,#fff)}.mc-card.open{grid-column:1/-1}.mc-card-head{display:flex;align-items:center;gap:11px;padding:12px 13px;cursor:pointer;width:100%;background:transparent;border:none;text-align:left}.mc-ic{font-size:20px}.mc-card-main{flex:1}.mc-card-t{display:block;font:700 13.5px system-ui}.mc-card-d{display:block;font:500 11.5px system-ui;color:var(--slate-soft,#888)}.mc-chev{color:#888}.mc-panel{padding:4px 13px 14px;border-top:1px solid var(--line,#e5e5e0)}.mc-empty{padding:30px;text-align:center;color:#888}.mc-disc{font:500 11px system-ui;color:#888;border:1px dashed var(--line,#e5e5e0);border-radius:10px;padding:10px 12px;margin-top:18px}.mc-ico{width:14px;height:14px;vertical-align:-2px;display:inline-block;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}.mc-ic svg{width:20px;height:20px;color:var(--teal,#0a9396)}.mc-cat svg,.mc-grp-h svg{width:14px;height:14px;vertical-align:-2px;margin-right:4px}.mc-grp-h svg{color:var(--teal,#0a9396)}.mc-disc svg,#mdInteractionsBtn svg{width:14px;height:14px;vertical-align:-2px;margin-right:4px}body.mc-lock{overflow:hidden}";
    var st=document.createElement("style"); st.id="md-fallback-styles"; st.textContent=css; document.head.appendChild(st);
  }

  window.MEDDRUGS = { match: match, findByName: findByName, searchIndex: searchIndex, detailHTML: detailHTML, openList: openList, close: close, _list: DRUGS,
    openInteractions: openInteractions, closeInteractions: closeInteractions, updatePatientPill: updatePatientPill };
})();
