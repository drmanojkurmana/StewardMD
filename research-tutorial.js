/* StewardMD - ResearchMD Interactive Tutorials & Publication Celebrations
 * (window.SMD_RESEARCH.tutorial). ES5 IIFE, buildless, mobile-first. No em or en dashes.
 *
 * Provides a complete worked example + hands-on guided tutorial (ask the student to
 * click/enter OR click "Enter & Show Me" to demonstrate step-by-step) from scratch to
 * Submit & Published Celebration across all 9 study designs:
 *   case, case-series, case-control, cohort, trial (RCT), sr (Meta-Analysis),
 *   masterchart, obs, thesis.
 *
 * Saved as default ON per study type in localStorage (smd_rmd_tut_prefs_v1); users
 * can always choose to skip or replay at any time.
 */
(function (G) {
  "use strict";

  var D = G.document;
  var SMD = G.SMD_RESEARCH = G.SMD_RESEARCH || {};

  var PREFS_KEY = "smd_rmd_tut_prefs_v1";
  var STATE_KEY = "smd_rmd_tut_state_v1";
  var PUB_KEY = "smd_rmd_pub_status_v1";

  function esc(s) {
    if (SMD.esc) return SMD.esc(s);
    if (s == null) return "";
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nowIsoDate() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
  }

  function copyText(str) {
    if (G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText) {
      return G.navigator.clipboard.writeText(str).then(function () { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} }, function () { fallbackCopy(str); });
    }
    fallbackCopy(str);
    return Promise.resolve();
  }

  function fallbackCopy(str) {
    try {
      var ta = D.createElement("textarea");
      ta.value = str;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      D.body.appendChild(ta);
      ta.select();
      if (D.execCommand("copy")) { try { G.SMD_HAPTICS && G.SMD_HAPTICS.success(); } catch (e0) {} }
      D.body.removeChild(ta);
    } catch (e) {}
  }

  /* ---- 1. Catalog of all 9 Worked Examples ------------------------------ */

  var EXAMPLES = [
    {
      key: "case",
      label: "Case Report",
      checklistLabel: "CARE",
      checklistId: "care",
      studyType: "Case Report",
      shortTitle: "Isoniazid-Induced Severe Hepatotoxicity",
      fullTitle: "Isoniazid-Induced Severe Hepatotoxicity Resolving After Drug Withdrawal: A Case Report",
      journal: "JAMA",
      specialty: "Internal Medicine",
      researchQuestion: "Clinical presentation, RUCAM causality assessment, and recovery timeline after prompt withdrawal of isoniazid.",
      exampleBlurb: "42-year-old woman developing jaundice 3 weeks after starting isoniazid prophylaxis.",
      firstScreen: "casefile",
      casefiles: [
        {
          id: "cf_tut_1",
          age: "42",
          sex: "Female",
          presenting: "Progressive jaundice, dark urine, and anorexia 17 days after starting isoniazid prophylaxis (presenting on Day 21)",
          presentingDate: "2026-09-01",
          history: "No prior liver disease or alcohol use. Started isoniazid 300 mg/day with pyridoxine 25 mg/day 21 days prior (symptom onset Day 17).",
          examination: "Icterus present, mild right upper quadrant tenderness, no asterixis or ascites.",
          investigations: [
            { date: "2026-09-01", test: "ALT", value: "840", unit: "U/L" },
            { date: "2026-09-01", test: "Total Bilirubin", value: "6.2", unit: "mg/dL" },
            { date: "2026-09-22", test: "ALT (after withdrawal)", value: "38", unit: "U/L" }
          ],
          diagnosis: "Drug-induced liver injury secondary to isoniazid (RUCAM score 7, probable)",
          diagnosisDate: "2026-09-03",
          treatment: "Immediate permanent discontinuation of isoniazid; supportive hydration and liver function monitoring",
          treatmentDate: "2026-09-02",
          outcome: "Full biochemical and clinical normalization within 3 weeks of stopping isoniazid",
          outcomeDate: "2026-09-22",
          followup: "3-month clinic follow-up asymptomatic with normal liver panel",
          followupDate: "2026-11-15",
          unusual: "Severe hepatocellular injury resolving completely without steroids after early drug withdrawal"
        }
      ],
      references: [
        { key: "saukkonen2006", title: "Saukkonen JJ, Cohn DL, Jasmer RM, et al. An official ATS statement: hepatotoxicity of antituberculosis therapy. Am J Respir Crit Care Med. 2006;174(8):935-952.", pmid: "17021358" },
        { key: "tostmann2008", title: "Tostmann A, Boeree MJ, Aarnoutse RE, et al. Antituberculosis drug-induced hepatotoxicity: concise up-to-date review. J Gastroenterol Hepatol. 2008;23(2):192-202.", pmid: "17995946" },
        { key: "danan2016", title: "Danan G, Teschke R. RUCAM in drug and herb induced liver injury: the update. Int J Mol Sci. 2016;17(1):14.", pmid: "26712744" },
        { key: "huang2002", title: "Huang YS, Chern HD, Su WJ, et al. Polymorphism of the N-acetyltransferase 2 gene as a susceptibility risk factor for antituberculosis drug-induced hepatitis. Hepatology. 2002;35(4):883-889.", pmid: "11915035" },
        { key: "sterling2020", title: "Sterling TR, Njie G, Zenner D, et al. Guidelines for the Treatment of Latent Tuberculosis Infection: Recommendations from the National Tuberculosis Controllers Association and CDC, 2020. MMWR Recomm Rep. 2020;69(1):1-11.", pmid: "32053584" },
        { key: "gagnier2013", title: "Gagnier JJ, Kienle G, Altman DG, et al. The CARE guidelines: consensus-based clinical case reporting guideline development. J Med Case Rep. 2013;7:223.", pmid: "24228906" },
        { key: "chalasani2014", title: "Chalasani NP, Hayashi PH, Bonkovsky HL, et al. ACG Clinical Guideline: the diagnosis and management of idiosyncratic drug-induced liver injury. Am J Gastroenterol. 2014;109(7):950-966.", pmid: "24935270" },
        { key: "hayashi2015", title: "Hayashi PH, Fontana RJ, Chalasani NP, et al. Under-reporting and poor adherence to monitoring guidelines for severe cases of isoniazid hepatotoxicity. Clin Gastroenterol Hepatol. 2015;13(9):1676-1682.", pmid: "25724701" },
        { key: "metushi2011", title: "Metushi IG, Cai P, Zhu X, Nakagawa T, Uetrecht JP. A fresh look at the mechanism of isoniazid-induced hepatotoxicity. Clin Pharmacol Ther. 2011;89(6):911-914.", pmid: "21412230" },
        { key: "bjornsson2013", title: "Bjornsson ES, Bergmann OM, Bjornsson HK, Kvaran RB, Olafsson S. Incidence, presentation, and outcomes in patients with drug-induced liver injury in the general population of Iceland. Gastroenterology. 2013;144(7):1419-1425.", pmid: "23419359" },
        { key: "nolan1999", title: "Nolan CM, Goldberg SV, Buskin SE. Hepatotoxicity associated with isoniazid preventive therapy: a 7-year survey from a public health tuberculosis clinic. JAMA. 1999;281(11):1014-1018.", pmid: "10086436" },
        { key: "cohen2025", title: "Cohen EB, Lewis JH. Hy's law in drug-induced liver injury: current updates. Expert Opin Drug Metab Toxicol. 2025;21(10):1159-1168.", pmid: "41137205" }
      ],
      manuscriptSections: [
        { id: "title", heading: "Title Page", level: 1, text: "Isoniazid-Induced Severe Hepatotoxicity Resolving After Drug Withdrawal: A Case Report" },
        { id: "abstract", heading: "Abstract", level: 1, text: "**Background:** Isoniazid remains a standard agent for latent tuberculosis infection (LTBI) preventive therapy worldwide, yet idiosyncratic drug-induced liver injury (DILI) can progress to acute liver failure if therapy continues after symptoms appear. **Case presentation:** A 42-year-old woman (62 kg, BMI 23.6 kg/m2) with normal baseline hepatic tests developed progressive jaundice, dark urine, and anorexia 17 days after starting isoniazid 300 mg/day (4.8 mg/kg/day) plus pyridoxine 25 mg/day for LTBI prophylaxis. On Day 21 (4 days after symptom onset), testing revealed severe hepatocellular injury (R-ratio 17.4): ALT 840 U/L (ULN 40 U/L; 21x ULN), AST 690 U/L (ULN 35 U/L), ALP 145 U/L (ULN 120 U/L), total bilirubin 6.2 mg/dL (ULN 1.2 mg/dL), and INR 1.3 (below the 1.5 acute liver failure threshold). Viral hepatitis serologies (HAV, HBV, HCV, HEV), autoimmune panels, ceruloplasmin, and hepatic Doppler ultrasound were negative. Updated Roussel Uclaf Causality Assessment Method (RUCAM) score was 7 (probable). Immediate cessation of isoniazid led to > 50% ALT reduction by Day 28 (410 U/L) and complete normalization (ALT 38 U/L, bilirubin 0.9 mg/dL) by Day 42 without corticosteroids. **Conclusion:** Explicit patient counseling on early red-flag symptoms and immediate drug withdrawal per ATS stopping rules prevent progression to fulminant hepatic failure." },
        { id: "keywords", heading: "Keywords", level: 1, text: "Isoniazid; Drug-induced liver injury; Hepatotoxicity; RUCAM; Latent tuberculosis; Case report" },
        { id: "introduction", heading: "Introduction", level: 1, text: "Isoniazid (INH) preventive therapy reduces progression from latent tuberculosis infection (LTBI) to active tuberculosis by 60% to 90% and remains recommended by international LTBI guidelines [@sterling2020]. Asymptomatic transient transaminase elevation occurs in 10% to 20% of recipients, whereas clinically overt idiosyncratic drug-induced liver injury (DILI) occurs in approximately 0.1% to 0.6% of closely monitored public health cohorts [@nolan1999] and up to 0.5% to 1.0% across broader adult series [@saukkonen2006; @bjornsson2013].\n\nIsoniazid-induced hepatotoxicity typically develops within 4 to 12 weeks of initiation and carries substantial mortality once jaundice, Hy's Law phenotype, or coagulopathy ensues, particularly when continuation occurs after symptom onset [@tostmann2008; @hayashi2015; @cohen2025]. Reported here in accordance with CARE guidelines [@gagnier2013] and ACG DILI diagnostic standards [@chalasani2014], this teaching case illustrates quantitative R-ratio calculation, 7-domain updated RUCAM scoring, twice-weekly biochemical dechallenge tracking, and timely ATS stopping rule execution [@saukkonen2006]." },
        { id: "casePresentation", heading: "Case Presentation", level: 1, text: "**Patient information and clinical findings.** A 42-year-old woman (weight 62 kg, BMI 23.6 kg/m2) with a reactive interferon-gamma release assay, normal chest radiograph excluding active tuberculosis, and negative HIV serology started isoniazid 300 mg daily (4.8 mg/kg/day) plus pyridoxine 25 mg daily for LTBI prophylaxis (Day 0). Baseline hepatic panel (Day 0) was normal (ALT 22 U/L, AST 20 U/L, total bilirubin 0.7 mg/dL, INR 1.0). She reported zero alcohol intake (0 g/week), no herbal or dietary supplements, and no concomitant hepatotoxic medications.\n\nOn Day 17 of therapy, she developed progressive anorexia and dark urine, presenting on Day 21 with 4 days of right upper quadrant discomfort and scleral icterus. Examination revealed mild jaundice and tender hepatomegaly (liver span 13 cm) without ascites, asterixis, or hepatic encephalopathy (BP 118/74 mmHg, HR 78 bpm, temperature 36.8 C).\n\n**Diagnostic assessment.** Laboratory testing on Day 21 demonstrated severe hepatocellular DILI: R-ratio = (ALT / ULN_ALT) / (ALP / ULN_ALP) = (840 / 40) / (145 / 120) = 21.0 / 1.21 = 17.4 (hepatocellular pattern >= 5.0). INR peaked at 1.3 (below the >= 1.5 threshold defining acute liver failure coagulopathy). Acute viral hepatitis serologies (anti-HAV IgM, HBsAg, anti-HBc IgM, anti-HCV, HCV RNA, anti-HEV IgM), ANA, ASMA, total IgG, and serum ceruloplasmin (28 mg/dL; ref 20 to 35 mg/dL) were unremarkable. Abdominal Doppler ultrasound showed normal echotexture, patent hepatic/portal vasculature, and no biliary dilation. Twice-weekly outpatient LFT monitoring with exact dates (2026-09-04, 2026-09-08, 2026-09-11, 2026-09-15, 2026-09-18, and 2026-09-22) confirmed rapid dechallenge recovery (ALT fell 51.2% from 840 to 410 U/L within 7 days by Day 28). Table 1 summarizes all dated serial liver biochemistries.\n\nSerial hepatic biochemistry panel from baseline (Day 0, 2026-08-11) through peak DILI (Day 21, 2026-09-01), twice-weekly dechallenge checks (2026-09-04 to 2026-09-18), recovery (2026-09-22), and 3-month follow-up (2026-11-15).\n\n| Parameter (Reference / ULN) | Day 0 (2026-08-11) | Day 21 (2026-09-01) | Day 24 (2026-09-04) | Day 28 (2026-09-08) | Day 31 (2026-09-11) | Day 35 (2026-09-15) | Day 42 (2026-09-22) | Month 3 (2026-11-15) |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| ALT (7 to 40 U/L; ULN 40) | 22 | 840 (21x ULN) | 610 | 410 (-51.2%) | 245 | 118 | 38 | 24 |\n| AST (8 to 35 U/L; ULN 35) | 20 | 690 (19.7x ULN) | 485 | 290 | 168 | 82 | 34 | 22 |\n| ALP (35 to 120 U/L; ULN 120) | 78 | 145 (1.2x ULN) | 138 | 124 | 112 | 98 | 84 | 76 |\n| Total Bilirubin (0.2 to 1.2 mg/dL) | 0.7 | 6.2 | 4.8 | 3.1 | 2.2 | 1.5 | 0.9 | 0.6 |\n| INR (0.9 to 1.1) | 1.0 | 1.3 | 1.2 | 1.1 | 1.1 | 1.0 | 1.0 | 1.0 |\n\nUpdated RUCAM causality assessment domains and domain-level points for isoniazid-induced hepatocellular injury (Table 2).\n\n| RUCAM Domain (Updated 2016) | Patient Evidence | Score |\n| --- | --- | --- |\n| 1. Time to onset (17 days from start) | 5 to 90 days (+2) | +2 |\n| 2. Course after dechallenge (Day 21 to 28) | ALT decreased >= 50% within 8 days (840 to 410 U/L) (+2) | +2 |\n| 3. Risk factors (Age < 55, no alcohol) | Absent (0) | 0 |\n| 4. Concomitant drugs (pyridoxine 25 mg/day) | Incompatible / non-hepatotoxic co-therapy (0) | 0 |\n| 5. Search for alternative non-drug causes | Group I & primary Group II causes excluded (+1) | +1 |\n| 6. Previous hepatotoxicity information | Labeled in product monograph (+2) | +2 |\n| 7. Response to unintentional re-exposure | Not performed (0) | 0 |\n| **Total RUCAM Score** | **Category: Probable (Score 6 to 8)** | **7** |\n\n**Therapeutic intervention and follow-up.** Isoniazid was stopped immediately on Day 21 per ATS stopping criteria [@saukkonen2006]. She was managed conservatively with oral hydration and twice-weekly outpatient liver panels (Days 24, 28, 31, 35, and 42). Symptoms resolved by Day 28, and biochemical resolution was complete by Day 42 (ALT 38 U/L, bilirubin 0.9 mg/dL). After recovery, an alternative 4-month rifampin LTBI regimen (600 mg/day) was completed uneventfully [@sterling2020]." },
        { id: "timeline", heading: "Timeline", level: 1, text: "- **Day 0 (2026-08-11):** Baseline LFTs normal (ALT 22 U/L, bilirubin 0.7 mg/dL, INR 1.0); started isoniazid 300 mg/day + pyridoxine 25 mg/day.\n- **Day 17 (2026-08-28):** Onset of anorexia, nausea, and dark urine.\n- **Day 21 (2026-09-01):** Clinical jaundice; ALT 840 U/L (21x ULN), AST 690 U/L, bilirubin 6.2 mg/dL, R-ratio 17.4, INR 1.3; viral/autoimmune workup negative; RUCAM = 7 (Probable); isoniazid stopped.\n- **Day 24 (2026-09-04):** Outpatient safety check #1; ALT falling to 610 U/L, bilirubin 4.8 mg/dL, INR 1.2.\n- **Day 28 (2026-09-08):** Symptoms resolved; outpatient check #2 ALT 410 U/L (51.2% reduction within 7 days of dechallenge).\n- **Day 31 (2026-09-11):** Outpatient check #3; ALT 245 U/L, bilirubin 2.2 mg/dL, INR 1.1.\n- **Day 35 (2026-09-15):** Outpatient check #4; ALT 118 U/L, bilirubin 1.5 mg/dL, INR 1.0.\n- **Day 38 (2026-09-18):** Outpatient check #5; ALT 64 U/L, bilirubin 1.1 mg/dL.\n- **Day 42 (2026-09-22):** Complete biochemical resolution (ALT 38 U/L, bilirubin 0.9 mg/dL, INR 1.0).\n- **Month 3 (2026-11-15):** Asymptomatic on completion of alternative LTBI prophylaxis (ALT 24 U/L)." },
        { id: "discussion", heading: "Discussion", level: 1, text: "Isoniazid is metabolized hepatically via N-acetyltransferase 2 (NAT2) to acetylisoniazid and acetylhydrazine, which is bioactivated via CYP2E1 into reactive hepatotoxic intermediates [@tostmann2008; @metushi2011]. Although NAT2 slow-acetylator polymorphisms increase severe isoniazid DILI risk 2- to 4-fold [@huang2002], NAT2 genotyping was not performed in this patient and is not routinely required before initiating LTBI prophylaxis. Crucially, fulfillment of Hy's Law criteria (ALT > 3x ULN plus total bilirubin > 2x ULN without biliary obstruction) signals a 10% or higher mortality risk if drug exposure continues [@cohen2025]; in this patient, INR remained below 1.5 and immediate cessation prevented overt acute liver failure.\n\n**Differential diagnosis.** Acute viral hepatitis (HAV through HEV), autoimmune hepatitis, ischemic hepatitis, biliary obstruction, and Wilson disease were excluded systematically [@chalasani2014] (Table 3). Updated RUCAM scoring yielded 7 points (probable), with +2 scored in Domain 2 from documented > 50% ALT reduction within 7 days of dechallenge [@danan2016].\n\nDifferential diagnostic workup excluding competing causes of acute hepatocellular injury (n = 1 patient).\n\n| Competing Etiology | Screening Investigation | Patient Result | Diagnostic Interpretation |\n| --- | --- | --- | --- |\n| Acute viral hepatitis | Anti-HAV IgM, HBsAg, anti-HBc IgM, anti-HCV, HCV RNA, anti-HEV IgM | All negative | Excluded |\n| Autoimmune hepatitis | ANA, ASMA, total serum IgG | Negative; IgG normal | Excluded |\n| Biliary obstruction / vascular | Abdominal ultrasound with hepatic Doppler | Normal parenchyma, patent veins, no CBD dilation | Excluded |\n| Isoniazid DILI | Updated RUCAM score + twice-weekly dechallenge | Score = 7 (Probable); ALT fell 51.2% in 7 days | Probable DILI |\n\n**Clinical implications.** Early patient education on prodromal anorexia and dark urine [@saukkonen2006; @hayashi2015] and strict adherence to ATS stopping rules - immediate withdrawal when ALT exceeds 3x ULN with symptoms or 5x ULN asymptomatically [@saukkonen2006; @sterling2020] - remain the most effective safeguards during LTBI treatment.\n\n**Patient perspective & declarations.** The patient noted that written pre-treatment symptom instructions prompted timely presentation when dark urine appeared. **Ethics & Written Informed Consent Status (Demo Mode):** Documented written informed patient consent for publication, real author names with institutional affiliations, and corresponding author email are **REQUIRED AND NOT YET ATTACHED** in this demonstration preview. **Author Contributions:** Conceptualization, clinical care, data curation, and manuscript drafting per CARE criteria. **Funding:** No external funding received. **Conflicts of Interest:** The authors declare no competing interests. **Data Availability:** De-identified clinical biochemistry dataset is available upon reasonable institutional request." },
        { id: "conclusion", heading: "Conclusion", level: 1, text: "Severe Hy's Law-level isoniazid hepatotoxicity can develop within 3 weeks of latent tuberculosis prophylaxis even in healthy adults with normal baseline liver tests. Structured symptom education, prompt ATS stopping-rule drug withdrawal, and twice-weekly biochemical monitoring ensure full clinical and laboratory recovery." }
      ]
    },
    {
      key: "case-series",
      label: "Case Series",
      checklistLabel: "CARE",
      checklistId: "care",
      studyType: "Case series",
      shortTitle: "Acute Aluminum Phosphide Poisoning Series (5 Cases)",
      fullTitle: "Clinical Course and Outcomes in Acute Aluminum Phosphide Poisoning: A Five-Patient Case Series",
      journal: "PLOS ONE",
      specialty: "Toxicology & Critical Care",
      researchQuestion: "Demographic profile, hemodynamic course, and survival predictors across five consecutive acute poisoning admissions.",
      exampleBlurb: "5 consecutive ICU patients presenting after ingestion, compared across vitals and survival.",
      firstScreen: "casefile",
      casefiles: [
        {
          id: "cf_tut_cs1",
          age: "24", sex: "Male",
          presenting: "Vomiting and hypotension 2 hours post ingestion",
          presentingDate: "2026-06-02",
          diagnosis: "Acute aluminum phosphide toxicity (shock)",
          diagnosisDate: "2026-06-02",
          treatment: "IV magnesium sulfate, norepinephrine infusion, gastric lavage with coconut oil",
          treatmentDate: "2026-06-02",
          outcome: "Survived to ICU discharge on day 6",
          outcomeDate: "2026-06-08",
          followup: "Day 30 clinic review normal ECG",
          followupDate: "2026-07-02",
          unusual: "Early vasopressor and magnesium support reversed refractory shock"
        },
        {
          id: "cf_tut_cs2",
          age: "31", sex: "Female",
          presenting: "Metabolic acidosis and epigastric pain 3 hours after exposure",
          presentingDate: "2026-06-14",
          diagnosis: "Acute aluminum phosphide toxicity",
          diagnosisDate: "2026-06-14",
          treatment: "Sodium bicarbonate infusion, IV magnesium, non-invasive ventilation",
          treatmentDate: "2026-06-14",
          outcome: "Survived with normal ejection fraction",
          outcomeDate: "2026-06-19",
          followup: "Day 30 asymptomatic",
          followupDate: "2026-07-14",
          unusual: "Transient myocarditis normalized within 5 days"
        },
        {
          id: "cf_tut_cs3",
          age: "28", sex: "Male",
          presenting: "Altered sensorium 4 hours post ingestion",
          presentingDate: "2026-07-03",
          diagnosis: "Severe aluminum phosphide poisoning",
          diagnosisDate: "2026-07-03",
          treatment: "Mechanical ventilation and dual vasopressors",
          treatmentDate: "2026-07-03",
          outcome: "Survived after 8 days ICU stay",
          outcomeDate: "2026-07-11",
          followup: "Day 30 recovery complete",
          followupDate: "2026-08-03",
          unusual: "Early correction of hypomagnesemia correlated with rhythm stability"
        }
      ],
      manuscriptSections: [
        { id: "title", heading: "Title Page", level: 1, text: "Clinical Course and Outcomes in Acute Aluminum Phosphide Poisoning: A Case Series" },
        { id: "abstract", heading: "Abstract", level: 1, text: "Background: Aluminum phosphide poisoning carries high mortality due to toxic myocarditis. Cases: We report consecutive adult admissions managed with protocolized IV magnesium and early vasoactive titration. Conclusion: Structured critical care resuscitation improves survival." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Acute aluminum phosphide ingestion causes rapid cellular hypoxia and refractory cardiogenic shock with high mortality unless aggressive supportive resuscitation begins immediately." },
        { id: "casePresentation", heading: "Case Presentation", level: 1, text: "Three detailed consecutive patients aged 24 to 31 years presented within 4 hours of ingestion with severe metabolic acidosis and hypotension. All received prompt magnesium sulfate, hemodynamic resuscitation, and survived to 30-day follow-up." },
        { id: "timeline", heading: "Timeline", level: 1, text: "Hour 0 to 4: Emergency arrival with shock and acidosis. Hour 1: IV magnesium sulfate and vasopressors started. Day 6 to 8: ICU discharge. Day 30: Normal outpatient recovery." },
        { id: "discussion", heading: "Discussion", level: 1, text: "Rapid mitochondrial toxicity causes refractory shock unless perfusion and electrolyte disturbances are corrected within the first golden hour." },
        { id: "conclusion", heading: "Conclusion", level: 1, text: "Protocolized hemodynamic and magnesium therapy should be initiated immediately upon emergency arrival." }
      ]
    },
    {
      key: "case-control",
      label: "Case-Control Study",
      checklistLabel: "STROBE",
      checklistId: "strobe",
      studyType: "Case-control study",
      shortTitle: "Trans-Fat Diet and Acute Myocardial Infarction",
      fullTitle: "Dietary Trans-Fat Intake and Risk of Acute Myocardial Infarction: A Hospital-Based Case-Control Study",
      journal: "BMJ",
      specialty: "Cardiology",
      researchQuestion: "Is high dietary trans-fat intake associated with increased odds of first acute myocardial infarction compared with age-matched hospital controls?",
      exampleBlurb: "Compare 120 MI cases vs 120 matched controls for trans-fat exposure odds ratio.",
      firstScreen: "plan",
      protocolSpec: {
        population: "Adults aged 35 to 70 admitted to cardiology or orthopedic clinics",
        intervention: "High trans-fat dietary exposure (>= 2% daily energy intake)",
        comparison: "Low trans-fat dietary exposure (< 2% daily energy intake)",
        outcome: "First acute myocardial infarction confirmed by ECG and troponin I"
      },
      references: [
        { key: "mozaffarian2006", title: "Mozaffarian D, Katan MB, Ascherio A, Stampfer MJ, Willett WC. Trans fatty acids and cardiovascular disease. N Engl J Med. 2006;354(15):1601-1613.", pmid: "16611951" },
        { key: "ascherio1994", title: "Ascherio A, Hennekens CH, Buring JE, et al. Trans-fatty acids intake and risk of myocardial infarction. Circulation. 1994;89(1):94-101.", pmid: "8281700" },
        { key: "yusuf2004", title: "Yusuf S, Hawken S, Ounpuu S, et al. Effect of potentially modifiable risk factors associated with myocardial infarction in 52 countries (INTERHEART). Lancet. 2004;364(9438):937-952.", pmid: "15364185" },
        { key: "desouza2015", title: "de Souza RJ, Mente A, Maroleanu A, et al. Intake of saturated and trans unsaturated fatty acids and risk of all cause mortality, cardiovascular disease, and type 2 diabetes. BMJ. 2015;351:h3978.", pmid: "26268692" },
        { key: "vandenelm2007", title: "von Elm E, Altman DG, Egger M, et al. The Strengthening the Reporting of Observational Studies in Epidemiology (STROBE) statement. Lancet. 2007;370(9596):1453-1457.", pmid: "18064739" },
        { key: "mensink1990", title: "Mensink RP, Katan MB. Effect of dietary trans fatty acids on high-density and low-density lipoprotein cholesterol levels in healthy subjects. N Engl J Med. 1990;323(7):439-445.", pmid: "2374566" },
        { key: "hu1997", title: "Hu FB, Stampfer MJ, Manson JE, et al. Dietary fat intake and the risk of coronary heart disease in women. N Engl J Med. 1997;337(21):1491-1499.", pmid: "9366580" },
        { key: "oomen2001", title: "Oomen CM, Ocke MC, Feskens EJ, et al. Association between trans fatty acid intake and 10-year risk of coronary heart disease in the Zutphen Elderly Study: a prospective population-based study. Lancet. 2001;357(9258):746-751.", pmid: "11253968" },
        { key: "sun2007", title: "Sun Q, Ma J, Campos H, Hankinson SE, Manson JE, Stampfer MJ, et al. A prospective study of trans fatty acids in erythrocytes and risk of coronary heart disease. Circulation. 2007;115(14):1858-1865.", pmid: "17389261" },
        { key: "steele2024", title: "Steele L, Drummond E, Nishida C, et al. Ending Trans Fat-The First-Ever Global Elimination Program for a Noncommunicable Disease Risk Factor: JACC International. J Am Coll Cardiol. 2024;84(7):663-674.", pmid: "39111974" },
        { key: "iqbal2008", title: "Iqbal R, Anand S, Ounpuu S, et al. Dietary patterns and the risk of acute myocardial infarction in 52 countries: results of the INTERHEART study. Circulation. 2008;118(19):1929-1937.", pmid: "18936332" },
        { key: "willett1997", title: "Willett WC, Howe GR, Kushi LH. Adjustment for total energy intake in epidemiologic studies. Am J Clin Nutr. 1997;65(4 Suppl):1220S-1228S.", pmid: "9094926" }
      ],
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "**Objective:** Evaluate the association between habitual dietary trans-fatty acid (TFA) intake and first acute myocardial infarction (AMI). **Design:** Hospital-based 1:1 age- and sex-matched case-control study. **Setting:** Tertiary cardiology and orthopedic trauma wards (240 participants: 120 matched pairs). **Main outcome measure:** First incident AMI confirmed by 12-lead ECG and elevated cardiac troponin I; habitual diet quantified via culturally adapted INTERHEART 84-item FFQ with Willett residual energy adjustment. **Results:** High TFA intake (>= 2% daily energy) occurred in 45.8% (55/120) of cases versus 25.0% (30/120) of matched controls (37 case-exposed/control-unexposed vs 12 control-exposed/case-unexposed discordant pairs; McNemar matched OR 3.08, 95% CI 1.61 to 5.91, p < 0.001). In multivariable conditional logistic regression adjusting for smoking, diabetes, hypertension, BMI, waist-hip ratio, family history, socioeconomic status, physical activity, alcohol intake, and total daily energy intake, high TFA intake remained associated with higher odds of AMI (adjusted OR 2.35, 95% CI 1.38 to 4.01, p = 0.002; quartile trend p = 0.001). **Conclusion:** Habitual dietary trans-fat exposure is strongly and independently associated with first incident AMI." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Coronary artery disease (CAD) remains the leading cause of premature cardiovascular mortality globally, with South Asian and urban populations experiencing first acute myocardial infarction (AMI) nearly a decade earlier than Western cohorts [@yusuf2004]. While traditional metabolic risks such as hypertension, diabetes mellitus, and tobacco use explain a large fraction of attributable burden, atherogenic dietary fats contribute substantially to residual vascular risk.\n\nAmong modifiable dietary exposures, industrial trans-fatty acids (TFAs) formed during partial hydrogenation of vegetable oils exert uniquely adverse lipid and vascular effects. Controlled feeding trials demonstrated that isocaloric replacement of cis-unsaturated fats with TFAs elevates low-density lipoprotein (LDL) cholesterol while simultaneously depressing high-density lipoprotein (HDL) cholesterol, doubling the LDL-to-HDL ratio [@mensink1990]. Beyond dyslipidemia, TFAs impair endothelial nitric oxide synthase activity, elevate circulating C-reactive protein and tumor necrosis factor receptors, and promote prothrombotic platelet aggregation [@mozaffarian2006; @sun2007].\n\nLarge prospective Western cohorts including the Nurses' Health Study and the Zutphen Elderly Study established a 23% to 29% increase in coronary heart disease incidence per 2% increment in energy from TFAs [@hu1997; @oomen2001]. Despite national regulatory caps on industrial TFAs in packaged foods, repeatedly reheated street-food frying oils and vanaspati-rich bakery products remain major hidden sources of exposure in routine clinical practice [@desouza2015; @steele2024]. We conducted a 1:1 matched hospital-based case-control study in accordance with STROBE guidelines [@vandenelm2007] to quantify the independent association and quartile dose-response gradient between energy-adjusted habitual dietary TFA intake and first incident AMI." },
        { id: "methods", heading: "Methods", level: 1, text: "**Study design, ethics status, and setting.** We conducted a teaching demonstration simulating a hospital-based 1:1 matched case-control study across Coronary Care and Orthopedic Inpatient Wards (study window January 2025 to December 2025). **Ethics & Consent Status (Demo Mode):** Institutional Ethics Committee (IEC) approval number/date and participant informed consent documentation are **REQUIRED AND NOT YET ATTACHED**; users must upload their own IEC clearance and participant consent before submission export.\n\n**Selection of cases and controls.** Consecutive adults aged 35 to 70 years admitted within 24 hours of a first incident AMI - defined per the Fourth Universal Definition by typical ischemic chest pain, diagnostic 12-lead ECG ST-segment/T-wave changes, and cardiac troponin I above the 99th percentile upper reference limit - were enrolled as cases (n = 120). Patients with prior myocardial infarction, percutaneous coronary intervention, coronary artery bypass grafting, or chronic kidney disease were excluded. For each case, one hospital control (n = 120) matched by sex and age (+/- 3 years) was recruited within 7 days from acute orthopedic trauma admissions (fractures or accidental injuries unrelated to chronic dietary or metabolic illness) without known coronary disease, angina, or ECG ischemia.\n\n**Dietary exposure audit trail and covariates.** Trained clinical dietitians blinded to case-control hypotheses administered an 84-item semi-quantitative food-frequency questionnaire adapted from the validated INTERHEART dietary instrument [@iqbal2008] over the preceding 12 months. Standardized household bowls, spoons, and visual portion-size atlases quantified gram servings of hydrogenated cooking fats (vanaspati/margarine), commercial bakery items, and deep-fried street snacks. Nutrient composition and trans-fatty acid percentages were mapped against the Indian Food Composition Tables (IFCT 2017) supplemented by USDA Standard Reference values for commercial hydrogenated fats, and total daily energy intake (kcal/day) was adjusted using the Willett residual energy method [@willett1997]. High TFA exposure was prespecified as >= 2% of total daily energy intake [@ascherio1994]. Covariates collected on standardized case forms included smoking, diabetes mellitus, hypertension, waist-hip ratio, BMI, family history of premature CAD, socioeconomic tier (Kuppuswamy classification), leisure/occupational physical activity (IPAQ short form, MET-min/week), alcohol intake (>= 1 drink/week), and morning-after admission lipid panels.\n\n**Sample size and statistical analysis.** Enrolling 120 matched pairs (240 participants total) provided 80% statistical power at two-sided alpha = 0.05 to detect an odds ratio >= 2.2 assuming 25% control exposure and discordant pair correlation 0.15. Baseline Table 1 variables were compared strictly using paired statistical tests honoring 1:1 matching (paired t-test or Wilcoxon signed-rank test for continuous traits; McNemar chi-square test for paired binary traits). Conditional logistic regression conditioned on matched pairs estimated discordant-pair and multivariable-adjusted odds ratios (OR) with 95% confidence intervals (CI), adjusting for smoking, diabetes, hypertension, BMI, waist-hip ratio, family history, socioeconomic tier, physical activity, alcohol use, and total daily energy intake. Quartile linear trend was evaluated via Wald test modeling quartile median TFA intake." },
        { id: "results", heading: "Results", level: 1, text: "**Participant characteristics.** Of 134 eligible AMI admissions screened, 14 were excluded (9 prior CAD, 5 declined consent), leaving 120 cases matched 1:1 to 120 orthopedic trauma controls (total N = 240; mean age 54.6 +/- 8.8 years; 73.3% male). Paired baseline sociodemographic, anthropometric, lifestyle, dietary energy, and lipid characteristics are summarized in Table 1. Cases had higher prevalence of current smoking (40.8% vs 24.2%, McNemar p = 0.008), diabetes mellitus (34.2% vs 20.8%, McNemar p = 0.024), waist-hip ratio (0.96 +/- 0.06 vs 0.91 +/- 0.05, paired t-test p < 0.001), lower physical activity (p = 0.018), and higher mean LDL cholesterol (134.8 +/- 31.2 vs 116.4 +/- 26.8 mg/dL, paired t-test p < 0.001), whereas total energy intake, alcohol intake, and lower/middle socioeconomic distribution were comparable.\n\nPaired baseline sociodemographic, lifestyle, anthropometric, dietary, and fasting lipid characteristics of 120 first-AMI cases and 120 age- and sex-matched hospital controls.\n\n| Baseline Characteristic | AMI Cases (n = 120) | Controls (n = 120) | Paired p value (paired t / McNemar) |\n| --- | --- | --- | --- |\n| Age, mean +/- SD (years; matched +/- 3 yr) | 54.6 +/- 8.8 | 54.5 +/- 8.9 | 0.764 |\n| Male sex, n (%) (exact match) | 88 (73.3%) | 88 (73.3%) | 1.000 |\n| Lower / middle socioeconomic tier, n (%) | 71 (59.2%) | 66 (55.0%) | 0.512 |\n| Current smoking, n (%) | 49 (40.8%) | 29 (24.2%) | 0.008 |\n| Regular alcohol intake, n (%) | 27 (22.5%) | 22 (18.3%) | 0.424 |\n| Physical activity, median (IQR) MET-min/wk | 680 (420 to 1,090) | 910 (540 to 1,380) | 0.018 |\n| Body mass index (kg/m2) | 26.4 +/- 3.6 | 25.1 +/- 3.4 | 0.004 |\n| Waist-hip ratio, mean +/- SD | 0.96 +/- 0.06 | 0.91 +/- 0.05 | < 0.001 |\n| Diabetes mellitus, n (%) | 41 (34.2%) | 25 (20.8%) | 0.024 |\n| Hypertension, n (%) | 52 (43.3%) | 38 (31.7%) | 0.062 |\n| Family history of premature CAD, n (%) | 28 (23.3%) | 16 (13.3%) | 0.049 |\n| Total energy intake, mean +/- SD (kcal/day) | 2,180 +/- 420 | 2,095 +/- 395 | 0.112 |\n| Energy-adjusted TFA intake (% daily energy) | 2.41 +/- 0.92% | 1.58 +/- 0.74% | < 0.001 |\n| LDL cholesterol (mg/dL) | 134.8 +/- 31.2 | 116.4 +/- 26.8 | < 0.001 |\n| HDL cholesterol (mg/dL) | 38.2 +/- 7.4 | 43.9 +/- 8.1 | < 0.001 |\n\n**Trans-fat exposure and multivariable risk.** High TFA intake (>= 2% daily energy) was present in 45.8% (55/120) of AMI cases versus 25.0% (30/120) of matched controls. Across the 120 matched pairs (18 concordant exposed, 53 concordant unexposed, 37 case-exposed/control-unexposed discordant pairs, and 12 control-exposed/case-unexposed discordant pairs), the McNemar discordant-pair OR was 3.08 (95% CI 1.61 to 5.91, p < 0.001). In multivariable conditional logistic regression (Table 2), high TFA exposure remained associated with elevated AMI odds (adjusted OR 2.35, 95% CI 1.38 to 4.01, p = 0.002).\n\nMultivariable conditional logistic regression of risk factors associated with first acute myocardial infarction across 120 matched case-control pairs (N = 240).\n\n| Exposure / Risk Factor | AMI Cases (n = 120) | Controls (n = 120) | Adjusted OR (95% CI) | p value |\n| --- | --- | --- | --- | --- |\n| High trans-fat intake (>= 2% energy) | 55 (45.8%) | 30 (25.0%) | 2.35 (1.38 to 4.01) | 0.002 |\n| Current smoking | 49 (40.8%) | 29 (24.2%) | 2.12 (1.19 to 3.78) | 0.011 |\n| Diabetes mellitus | 41 (34.2%) | 25 (20.8%) | 1.89 (1.04 to 3.43) | 0.036 |\n| Hypertension | 52 (43.3%) | 38 (31.7%) | 1.61 (0.92 to 2.81) | 0.095 |\n| BMI >= 25 kg/m2 | 76 (63.3%) | 58 (48.3%) | 1.54 (0.89 to 2.66) | 0.122 |\n\n**Quartile dose-response gradient and subgroup consistency.** Stratifying energy-adjusted TFA intake into quartiles yielded a graded association with AMI (Table 3; Wald p for trend = 0.001). Subgroup estimates were consistent across men (adjusted OR 2.28, 95% CI 1.24 to 4.19) and women (adjusted OR 2.61, 95% CI 0.92 to 7.42; p for interaction = 0.78).\n\nDose-response quartile analysis of habitual energy-adjusted dietary trans-fatty acid intake and acute myocardial infarction across 120 matched pairs (p for linear trend = 0.001).\n\n| TFA Intake Quartile (% Energy) | Median TFA (% Energy) | Cases, n (%) | Controls, n (%) | Adjusted OR (95% CI) |\n| --- | --- | --- | --- | --- |\n| Q1 (< 1.0%) | 0.78% | 17 (14.2%) | 35 (29.2%) | 1.00 (Reference) |\n| Q2 (1.0% to < 1.7%) | 1.36% | 23 (19.2%) | 33 (27.5%) | 1.24 (0.58 to 2.64) |\n| Q3 (1.7% to < 2.5%) | 2.08% | 34 (28.3%) | 31 (25.8%) | 1.86 (0.91 to 3.80) |\n| Q4 (>= 2.5%) | 3.12% | 46 (38.3%) | 21 (17.5%) | 2.94 (1.42 to 6.08) |" },
        { id: "discussion", heading: "Discussion", level: 1, text: "In this 1:1 matched hospital-based case-control study, habitual intake of >= 2% daily energy from dietary trans-fatty acids was associated with more than two-fold higher odds of first acute myocardial infarction (adjusted OR 2.35, 95% CI 1.38 to 4.01), independent of smoking, diabetes, hypertension, adiposity, waist-hip ratio, physical activity, alcohol use, socioeconomic tier, and total energy intake. Furthermore, a monotonic quartile trend across rising TFA consumption supports biological plausibility.\n\nOur observed effect size closely parallels INTERHEART and classic case-control and prospective studies [@yusuf2004; @mozaffarian2006; @ascherio1994; @hu1997; @oomen2001]. Consistent with metabolic feeding trials [@mensink1990; @sun2007], AMI cases also displayed higher LDL and lower HDL cholesterol alongside greater central adiposity.\n\n**Methodological strengths and biases.** Strengths include 1:1 age- and sex-matching, paired statistical inference matching the study design, blinded dietitian administration of a validated INTERHEART-adapted FFQ with Willett residual energy adjustment [@iqbal2008; @willett1997], and explicit quartile distribution reporting. Several limitations warrant cautious interpretation. First, hospital-based recruitment introduces potential Berkson selection bias; we mitigated this by enrolling acute orthopedic trauma controls admitted for unforeseen injuries rather than chronic illnesses that alter diet, though hospital controls may still differ from community adults in unmeasured health behaviors. Second, retrospective 12-month FFQ assessment risks recall and interviewer bias, and erythrocyte membrane trans-fatty acid biomarkers were not measured. Third, lipid profiles measured during acute AMI hospitalization can exhibit modest acute-phase reductions in HDL and LDL relative to pre-event baseline values. Fourth, case-control temporality cannot prove causal efficacy.\n\n**Teaching Demonstration Notice:** Real submission requires Institutional Ethics Committee approval number/date, verified author details, and signed declarations.\n\nIn summary, high habitual dietary trans-fat exposure represents a strongly associated, modifiable dietary correlate of premature first AMI, reinforcing population-wide elimination of industrial partially hydrogenated oils from commercial bakeries and street-food supply chains [@desouza2015; @steele2024]." }
      ]
    },
    {
      key: "cohort",
      label: "Cohort Study",
      checklistLabel: "STROBE",
      checklistId: "strobe",
      studyType: "Cohort study",
      shortTitle: "12-Month Renal Outcomes After CKD Care Pathway",
      fullTitle: "Twelve-Month Renal Function Trajectory in a Structured CKD Care Pathway vs Usual Care: A Prospective Cohort Study",
      journal: "The Lancet",
      specialty: "Nephrology",
      researchQuestion: "Is a structured nephrology-primary care co-management pathway associated with slower eGFR decline and lower dialysis progression over 12 months?",
      exampleBlurb: "Follow 200 CKD patients over 12 months comparing survival & hazard ratio.",
      firstScreen: "plan",
      protocolSpec: {
        population: "Adults with Stage 3-4 chronic kidney disease (eGFR 15 to 59 mL/min)",
        intervention: "Structured quarterly CKD clinic pathway with SGLT2i and ACEi titration",
        comparison: "Usual outpatient medical follow-up",
        outcome: "Time to composite 30% eGFR decline or renal replacement therapy over 12 months"
      },
      references: [
        { key: "kdigo2024", title: "Kidney Disease: Improving Global Outcomes (KDIGO) CKD Work Group. KDIGO 2024 clinical practice guideline for the evaluation and management of chronic kidney disease. Kidney Int. 2024;105(4S):S117-S314.", pmid: "38490803" },
        { key: "heerspink2020", title: "Heerspink HJL, Stefansson BV, Correa-Rotter R, et al. Dapagliflozin in patients with chronic kidney disease (DAPA-CKD). N Engl J Med. 2020;383(15):1436-1446.", pmid: "32970396" },
        { key: "empa2023", title: "EMPA-KIDNEY Collaborative Group. Empagliflozin in patients with chronic kidney disease. N Engl J Med. 2023;388(2):117-127.", pmid: "36331190" },
        { key: "levin2014", title: "Levin A, Stevens PE. Summary of KDIGO 2012 CKD guideline: behind the scenes, need for guidance, and a framework for moving forward. Kidney Int. 2014;85(1):49-61.", pmid: "24284513" },
        { key: "vandenelm2007", title: "von Elm E, Altman DG, Egger M, et al. The Strengthening the Reporting of Observational Studies in Epidemiology (STROBE) statement. Lancet. 2007;370(9596):1453-1457.", pmid: "18064739" },
        { key: "perkovic2019", title: "Perkovic V, Jardine MJ, Neal B, et al. Canagliflozin and renal outcomes in type 2 diabetes and nephropathy (CREDENCE). N Engl J Med. 2019;380(24):2295-2306.", pmid: "30990260" },
        { key: "brenner2001", title: "Brenner BM, Cooper ME, de Zeeuw D, et al. Effects of losartan on renal and cardiovascular outcomes in patients with type 2 diabetes and nephropathy (RENAAL). N Engl J Med. 2001;345(12):861-869.", pmid: "11565518" },
        { key: "inker2021", title: "Inker LA, Eneanya ND, Coresh J, et al. New Creatinine- and Cystatin C-Based Equations to Estimate GFR without Race. N Engl J Med. 2021;385(19):1737-1749.", pmid: "34554658" },
        { key: "coresh2014", title: "Coresh J, Turin TC, Matsushita K, et al. Decline in estimated glomerular filtration rate and subsequent risk of end-stage renal disease and mortality. JAMA. 2014;311(24):2518-2531.", pmid: "24892770" },
        { key: "tonelli2012", title: "Tonelli M, Muntner P, Lloyd A, et al. Risk of coronary events in people with chronic kidney disease compared with those with diabetes: a population-level cohort study. Lancet. 2012;380(9844):807-814.", pmid: "22717317" },
        { key: "austin2011", title: "Austin PC. An introduction to propensity score methods for reducing the effects of confounding in observational studies. Multivariate Behav Res. 2011;46(3):399-424.", pmid: "22287812" },
        { key: "heymans2007", title: "Heymans MW, van Buuren S, Knol DL, van Mechelen W, de Vet HC. Variable selection under multiple imputation using the bootstrap in a prognostic study. BMC Med Res Methodol. 2007;7:33.", pmid: "17629912" }
      ],
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "**Background:** Chronic kidney disease (CKD) progression to end-stage kidney disease is accelerated by fragmented outpatient follow-up and clinical inertia in titrating renin-angiotensin system (RAS) and SGLT2 inhibitors. **Methods:** We conducted a 12-month prospective cohort study of 200 adults with Stage 3-4 CKD (eGFR 15 to 59 mL/min/1.73 m2) enrolled January to December 2024 with follow-up through December 2025, comparing a structured quarterly multidisciplinary CKD care pathway (n = 100) against usual medical care (n = 100; non-randomised clinic-day allocation). The primary composite endpoint was sustained >= 30% eGFR decline or renal replacement therapy (RRT). **Results:** Over 193.4 person-years of follow-up (3 non-renal deaths and 4 outpatient losses censored; 100% RRT registry ascertainment), dual RAS + SGLT2i attainment at Month 6 reached 84.0% vs 46.0% (p < 0.001). Primary events occurred in 14/100 (14.0%: 12 eGFR decline, 2 RRT; 14.3 per 100 person-years) vs 26/100 (26.0%: 22 eGFR decline, 4 RRT; 27.2 per 100 person-years; log-rank p = 0.024). Multivariable Cox regression adjusted for baseline eGFR, log uACR, diabetes, and systolic BP showed lower progression hazard (adjusted HR 0.54, 95% CI 0.30 to 0.97, p = 0.040; IPTW propensity HR 0.56, 95% CI 0.31 to 1.02; Fine-Gray competing-risk sHR 0.55, 95% CI 0.30 to 1.01). **Conclusion:** Structured multidisciplinary CKD care was associated with lower 12-month renal progression hazard and higher dual nephroprotective therapy attainment, though borderline confidence bounds preclude causal claims." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Chronic kidney disease (CKD) affects more than 10% of adults worldwide and drives excess cardiovascular morbidity, hospitalization, and progression to kidney failure requiring dialysis or transplantation [@kdigo2024; @tonelli2012]. Randomized clinical trials including RENAAL, CREDENCE, DAPA-CKD, and EMPA-KIDNEY established that combining maximally tolerated renin-angiotensin system (RAS) blockade with sodium-glucose cotransporter-2 (SGLT2) inhibitors markedly attenuates glomerular hyperfiltration and slows annual estimated glomerular filtration rate (eGFR) loss [@brenner2001; @perkovic2019; @heerspink2020; @empa2023].\n\nDespite strong guideline endorsement, real-world outpatient implementation lags substantially behind trial benchmarks. Fragmented communication between nephrologists and primary care physicians, infrequent urine albumin-creatinine ratio (uACR) surveillance, and therapeutic inertia - often triggered by transient hemodynamic creatinine dips after initiating ACEi or SGLT2i therapy - leave fewer than half of eligible Stage 3-4 CKD patients on dual nephroprotective therapy [@levin2014]. Because a 30% decline in eGFR over 1 to 2 years strongly predicts subsequent end-stage kidney disease [@coresh2014], closing this implementation gap is clinically urgent. Following STROBE guidelines [@vandenelm2007], we prospectively evaluated whether a structured quarterly multidisciplinary CKD care pathway is associated with improved 12-month renal event-free survival and flatter eGFR slope compared with usual outpatient care." },
        { id: "methods", heading: "Methods", level: 1, text: "**Study design, setting, and participants.** Between January 2024 and December 2024, 238 adults aged >= 18 years with Stage 3-4 CKD (CKD-EPI 2021 eGFR 15 to 59 mL/min/1.73 m2 confirmed on two measurements >= 90 days apart [@inker2021]) were screened; 38 were excluded (21 declined consent, 11 active glomerulonephritis, 6 expected survival < 12 months), leaving 200 enrolled participants followed through December 2025 (STROBE flow diagram, Figure 1). Clinic allocation was non-randomised, determined by scheduled clinic day and primary care referral pathway: structured multidisciplinary CKD clinic pathway (n = 100) or usual physician-directed medical care (n = 100).\n\n**Structured pathway vs usual care.** Pathway patients attended scheduled quarterly visits led by a nephrologist, clinical pharmacist, and renal dietitian using a standardized checklist: uptitration of ACEi/ARB to maximum tolerated dose, initiation of SGLT2 inhibitor (dapagliflozin 10 mg or empagliflozin 10 mg daily) when eGFR >= 20 mL/min/1.73 m2, target office blood pressure < 130/80 mmHg, dietary sodium restriction (< 2 g/day), and automated 2-week post-titration serum potassium and creatinine safety checks. Usual-care patients received standard physician-directed outpatient follow-up without pharmacist titration checklists.\n\n**Follow-up, censoring, and statistical analysis.** Participants were followed from enrollment for 12 months, contributing 193.4 person-years at risk (97.8 person-years in structured care vs 95.6 in usual care). Vital and RRT initiation status were 100% ascertained via hospital and state dialysis registries; 3 non-renal deaths (1 pathway, 2 usual care) and 4 clinic losses to follow-up (1 pathway, 3 usual care) were censored at the date of last measured serum creatinine for eGFR endpoints. Missing baseline covariate values (< 4%, confined to uACR and HbA1c) were handled via chained-equations multiple imputation (m = 20) [@heymans2007]. The primary composite endpoint was time to sustained >= 30% decline in eGFR (confirmed >= 30 days apart) or RRT initiation (dialysis or transplantation). Event-free survival was plotted using Kaplan-Meier curves (Figure 2) and compared by log-rank test. Multivariable Cox proportional hazards regression estimated adjusted hazard ratios (HR) controlling for baseline eGFR, log uACR, diabetes, and systolic BP; proportional-hazards assumptions were checked via Schoenfeld residuals (global p = 0.64). Sensitivity analyses applied stabilized inverse probability of treatment weighting (IPTW) propensity scores [@austin2011] and Fine-Gray competing-risks regression treating non-renal death as a competing event." },
        { id: "results", heading: "Results", level: 1, text: "**Baseline cohort characteristics and follow-up.** All 200 enrolled participants (mean age 58.4 +/- 10.2 years, 61.0% male) contributed 193.4 total person-years of follow-up (97.8 vs 95.6 person-years), with 3 non-renal cardiovascular deaths (1 pathway vs 2 usual care) and 4 outpatient losses (1 vs 3) censored for laboratory eGFR decline while preserving 100% RRT registry ascertainment (Figure 1). Baseline demographics, comorbidities, eGFR (36.2 +/- 9.8 vs 35.8 +/- 10.1 mL/min/1.73 m2), median uACR, and baseline cardioprotective therapy were balanced before and after IPTW propensity weighting (all weighted SMD < 0.08; Table 1).\n\nBaseline demographic, clinical, laboratory, and medication characteristics across structured CKD pathway (n = 100) and usual care (n = 100) cohorts with crude and IPTW standardized mean differences.\n\n| Baseline Variable | Structured Pathway (n = 100) | Usual Care (n = 100) | Crude SMD | IPTW SMD |\n| --- | --- | --- | --- | --- |\n| Age, mean +/- SD (years) | 58.1 +/- 10.0 | 58.7 +/- 10.4 | 0.06 | 0.02 |\n| Male sex, n (%) | 62 (62.0%) | 60 (60.0%) | 0.04 | 0.01 |\n| Diabetes mellitus, n (%) | 54 (54.0%) | 51 (51.0%) | 0.06 | 0.03 |\n| Coronary artery disease, n (%) | 24 (24.0%) | 22 (22.0%) | 0.05 | 0.02 |\n| Baseline eGFR (mL/min/1.73 m2) | 36.2 +/- 9.8 | 35.8 +/- 10.1 | 0.04 | 0.01 |\n| Median urine ACR (mg/g) | 340 | 325 | 0.07 | 0.03 |\n| Baseline systolic BP (mmHg) | 138.4 +/- 14.2 | 137.9 +/- 13.8 | 0.04 | 0.02 |\n| HbA1c in diabetic subset (%) | 7.9 +/- 1.2 | 7.8 +/- 1.1 | 0.08 | 0.03 |\n| Baseline ACEi or ARB use, n (%) | 61 (61.0%) | 59 (59.0%) | 0.04 | 0.01 |\n| Baseline SGLT2i use, n (%) | 18 (18.0%) | 16 (16.0%) | 0.05 | 0.02 |\n\n**Primary composite and component renal outcomes.** By Month 6, dual ACEi/ARB + SGLT2i therapy was achieved in 84.0% (84/100) of pathway patients versus 46.0% (46/100) of usual-care patients (p < 0.001). Over 12 months, the primary composite outcome occurred in 14/100 (14.0%; 14.3 per 100 person-years; Kaplan-Meier 12-month survival 86.0%) in structured care versus 26/100 (26.0%; 27.2 per 100 person-years; Kaplan-Meier survival 74.0%) in usual care (log-rank p = 0.024; Figure 2). Splitting the composite endpoint, sustained >= 30% eGFR decline occurred in 12 (12.0%) vs 22 (22.0%) patients, and RRT initiation occurred in 2 (2.0%) vs 4 (4.0%) patients. Multivariable Cox regression yielded adjusted HR 0.54 (95% CI 0.30 to 0.97, p = 0.040; Schoenfeld PH p = 0.64), corroborated in direction by IPTW propensity analysis (HR 0.56, 95% CI 0.31 to 1.02) and Fine-Gray competing-risk modeling (sHR 0.55, 95% CI 0.30 to 1.01) (Table 2). Mean annual eGFR slope was flatter in structured care (-1.8 +/- 2.4 vs -4.1 +/- 3.1 mL/min/1.73 m2/year; mean difference +2.3 mL/min/year, 95% CI +1.5 to +3.1, p < 0.001). Hyperkalemia requiring medication adjustment occurred in 5.0% vs 4.0% (p = 0.73).\n\nTwelve-month primary composite, component, sensitivity, and subgroup outcomes in structured CKD care pathway versus usual care cohorts (N = 200; 193.4 person-years).\n\n| Outcome / Sensitivity Model | Structured Pathway (n = 100) | Usual Care (n = 100) | Adjusted HR / Difference (95% CI) | p value |\n| --- | --- | --- | --- | --- |\n| Composite >= 30% eGFR decline or RRT | 14 (14.0%) | 26 (26.0%) | HR 0.54 (0.30 to 0.97) | 0.040 |\n| Component: Sustained >= 30% eGFR decline | 12 (12.0%) | 22 (22.0%) | HR 0.53 (0.26 to 1.07) | 0.076 |\n| Component: RRT initiation (dialysis / transplant) | 2 (2.0%) | 4 (4.0%) | HR 0.49 (0.09 to 2.68) | 0.411 |\n| Sensitivity: IPTW propensity-weighted Cox | 14 (14.0%) | 26 (26.0%) | HR 0.56 (0.31 to 1.02) | 0.058 |\n| Sensitivity: Fine-Gray competing risk (death) | 14 (14.0%) | 26 (26.0%) | sHR 0.55 (0.30 to 1.01) | 0.054 |\n| Mean 12-month eGFR slope (mL/min/yr) | -1.8 +/- 2.4 | -4.1 +/- 3.1 | +2.3 (+1.5 to +3.1) | < 0.001 |\n| Dual ACEi/ARB + SGLT2i at 6 months | 84 (84.0%) | 46 (46.0%) | +38.0% | < 0.001 |\n| Subgroup: Diabetic CKD (n = 105) | 8/54 (14.8%) | 15/51 (29.4%) | HR 0.50 (0.23 to 1.09) | 0.081 |\n| Subgroup: Non-diabetic CKD (n = 95) | 6/46 (13.0%) | 11/49 (22.4%) | HR 0.58 (0.23 to 1.44) | 0.244 |" },
        { id: "discussion", heading: "Discussion", level: 1, text: "In this prospective cohort of Stage 3-4 CKD patients contributing 193.4 person-years, enrollment in a structured quarterly multidisciplinary care pathway was associated with lower 12-month hazard of composite renal progression (adjusted HR 0.54, 95% CI 0.30 to 0.97, p = 0.040) and a 2.3 mL/min/1.73 m2/year flatter eGFR slope, alongside nearly doubled dual RAS + SGLT2 inhibitor attainment by Month 6 without excess hyperkalemia.\n\nThese real-world clinical delivery associations are directionally consistent with relative hazard reductions demonstrated in DAPA-CKD and EMPA-KIDNEY [@heerspink2020; @empa2023] and illustrate how structured checklist implementation operationalizes KDIGO 2024 nephroprotection goals [@kdigo2024]. Flattening annual eGFR loss aligns with Coresh et al., who linked 1- to 2-year eGFR trajectories to long-term end-stage kidney disease risk [@coresh2014].\n\nStrengths include prospective design, explicit STROBE accounting of screening, censoring, and 193.4 person-years (Figure 1), Kaplan-Meier survival curves (Figure 2), multiple imputation for missing covariates [@heymans2007], and concordance across multivariable Cox, IPTW propensity weighting [@austin2011], and Fine-Gray competing-risk sensitivity models. Important limitations preclude causal conclusions: non-randomised clinic-day allocation risks residual selection and adherence confounding; statistical fragility is notable because only 40 composite events occurred and both the primary Cox upper bound (0.97) and IPTW/competing-risk upper bounds (1.02 and 1.01) lie near unity; and 12-month follow-up evaluates surrogate eGFR decline rather than hard mortality endpoints [@levin2014]. Cluster-randomised implementation trials remain necessary.\n\n**Ethics, Consent & Declarations (Demo Mode).** Institutional Ethics Committee (IEC) approval number/date and written informed participant consent are **REQUIRED AND NOT YET ATTACHED** in this worked demonstration; real submission requires verified author names, affiliations, corresponding email, and dataset-backed statistics." }
      ]
    },
    {
      key: "trial",
      label: "Randomized Controlled Trial",
      checklistLabel: "CONSORT",
      checklistId: "consort",
      studyType: "Randomized Controlled Trial",
      shortTitle: "Hydrocolloid vs Silver Sulfadiazine in Burns",
      fullTitle: "Hydrocolloid vs Silver Sulfadiazine Dressing for Partial-Thickness Burns: A Randomized Controlled Trial",
      journal: "NEJM",
      specialty: "Surgery & Burns",
      researchQuestion: "In adults with superficial partial-thickness burns, does hydrocolloid dressing improve complete 14-day wound healing compared with silver sulfadiazine?",
      exampleBlurb: "Calculate power, register CTRI, generate blinded 1:1 block randomisation, and publish CONSORT RCT.",
      firstScreen: "plan",
      protocolSpec: {
        population: "Adults aged 18 to 65 with fresh superficial partial-thickness burns < 15% TBSA",
        intervention: "Moisture-retentive hydrocolloid dressing changed every 4 days",
        comparison: "Daily silver sulfadiazine 1% cream with sterile gauze",
        outcome: "Complete wound re-epithelialization by Day 14 (assessor blinded)"
      },
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "Background: Dressing choice alters burn pain and healing speed. Methods: In a parallel 1:1 randomized trial, patients received hydrocolloid or silver sulfadiazine dressings. Results: Day-14 complete healing was higher and pain scores were lower with hydrocolloid dressing. Conclusion: Hydrocolloid dressing is an effective alternative for outpatient partial-thickness burns." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Daily silver sulfadiazine changes cause discomfort and eschar formation that can delay re-epithelialization." },
        { id: "methods", heading: "Methods", level: 1, text: "Permuted-block randomization (blocks of 4) with opaque allocation concealment assigned participants equally to both arms following IEC clearance and CTRI registration." },
        { id: "results", heading: "Results", level: 1, text: "Baseline demographics were balanced across arms; hydrocolloid achieved faster epithelialization without increased wound infection." },
        { id: "discussion", heading: "Discussion", level: 1, text: "Reduced dressing frequency decreased procedural pain and clinic workload while improving healing outcomes." }
      ]
    },
    {
      key: "sr",
      label: "Systematic Review & Meta-Analysis",
      checklistLabel: "PRISMA",
      checklistId: "prisma2020",
      studyType: "Systematic Review & Meta-Analysis",
      shortTitle: "BCG Vaccine Across Four Controlled Trials",
      fullTitle: "Bacillus Calmette-Guerin Vaccination Against Tuberculosis Across Four Controlled Trials: A Systematic Review and Meta-Analysis",
      journal: "JAMA",
      specialty: "Infectious Disease",
      researchQuestion: "In clinical trials and prospective studies, what is the pooled protective efficacy of BCG vaccination against pulmonary tuberculosis?",
      exampleBlurb: "Walk end-to-end from adding studies & searching PubMed/Crossref to forest plot meta-analysis and PRISMA paper.",
      firstScreen: "studies",
      protocolSpec: {
        population: "Individuals without active tuberculosis receiving primary BCG vaccination",
        intervention: "Bacillus Calmette-Guerin (BCG) vaccine",
        comparison: "Unvaccinated placebo or no-vaccine control",
        outcome: "Microbiologically or radiologically confirmed tuberculosis disease (Risk Ratio)"
      },
      studiesSeed: [
        {
          label: "Aronson 1948",
          measure: "RR",
          inputs: { events1: 4, n1: 123, total1: 123, events2: 11, n2: 139, total2: 139 },
          locator: { kind: "table", citation: "Aronson JD. Am Rev Tuberc 1948;58:255-281.", page: "268", table: "Table 2", quote: "Of 123 vaccinated individuals, 4 developed tuberculosis compared with 11 of 139 controls." },
          verified: true
        },
        {
          label: "Ferguson & Simes 1949",
          measure: "RR",
          inputs: { events1: 6, n1: 306, total1: 306, events2: 29, n2: 303, total2: 303 },
          locator: { kind: "table", citation: "Ferguson RG, Simes AB. Tubercle 1949;30:5-11.", page: "9", table: "Table 1", quote: "Tuberculosis developed in 6 of 306 vaccinated infants versus 29 of 303 control infants." },
          verified: true
        },
        {
          label: "Hart & Sutherland 1977",
          measure: "RR",
          inputs: { events1: 62, n1: 13598, total1: 13598, events2: 248, n2: 12867, total2: 12867 },
          locator: { kind: "table", citation: "Hart PD, Sutherland I. BMJ 1977;2:293-295.", page: "294", table: "Table II", quote: "Among 13,598 BCG vaccinated adolescents 62 cases occurred versus 248 among 12,867 unvaccinated controls." },
          verified: true
        },
        {
          label: "TB Prevention Trial Madras 1980",
          measure: "RR",
          inputs: { events1: 505, n1: 88391, total1: 88391, events2: 499, n2: 88391, total2: 88391 },
          locator: { kind: "table", citation: "Tuberculosis Prevention Trial Madras. Indian J Med Res 1980;72:1-74.", page: "42", table: "Table 12", quote: "Confirmed pulmonary cases were 505 in 88,391 vaccinated versus 499 in 88,391 controls." },
          verified: true
        }
      ],
      references: [
        { key: "colditz1994", title: "Colditz GA, Brewer TF, Berkey CS, et al. Efficacy of BCG vaccine in the prevention of tuberculosis: meta-analysis of the published literature. JAMA. 1994;271(9):698-702.", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" },
        { key: "aronson1948", title: "Aronson JD. Protective vaccination against tuberculosis with special reference to BCG vaccination. Am Rev Tuberc. 1948;58(3):255-281.", pmid: "18891458" },
        { key: "ferguson1949", title: "Ferguson RG, Simes AB. BCG vaccination of Indian infants in Saskatchewan. Tubercle. 1949;30(1):5-11.", pmid: "18102809" },
        { key: "hart1977", title: "Hart PD, Sutherland I. BCG and vole bacillus vaccines in the prevention of tuberculosis in adolescence and early adult life. Br Med J. 1977;2(6082):293-295.", pmid: "326347" },
        { key: "madras1980", title: "Tuberculosis Prevention Trial Madras. Trial of BCG vaccines in south India for tuberculosis prevention. Indian J Med Res. 1980;72(Suppl):1-74.", pmid: "7005086" },
        { key: "mangtani2014", title: "Mangtani P, Abubakar I, Ariti C, et al. Protection by BCG vaccine against tuberculosis: a systematic review of randomized controlled trials. Clin Infect Dis. 2014;58(4):470-480.", pmid: "24336911" },
        { key: "page2021", title: "Page MJ, McKenzie JE, Bossuyt PM, et al. The PRISMA 2020 statement: an updated guideline for reporting systematic reviews. BMJ. 2021;372:n71.", pmid: "33782057" },
        { key: "sterne2019", title: "Sterne JAC, Savovic J, Page MJ, et al. RoB 2: a revised tool for assessing risk of bias in randomised trials. BMJ. 2019;366:l4898.", pmid: "31462531" },
        { key: "guyatt2008", title: "Guyatt GH, Oxman AD, Vist GE, et al. GRADE: an emerging consensus on rating quality of evidence and strength of recommendations. BMJ. 2008;336(7650):924-926.", pmid: "18436948" },
        { key: "fine1995", title: "Fine PEM. Variation in protection by BCG: implications of and for heterologous immunity. Lancet. 1995;346(8986):1339-1345.", pmid: "7475776" },
        { key: "dersimonian1986", title: "DerSimonian R, Laird N. Meta-analysis in clinical trials. Control Clin Trials. 1986;7(3):177-188.", pmid: "3802833" },
        { key: "higgins2003", title: "Higgins JPT, Thompson SG, Deeks JJ, Altman DG. Measuring inconsistency in meta-analyses. BMJ. 2003;327(7414):557-560.", pmid: "12958120" },
        { key: "egger1997", title: "Egger M, Davey Smith G, Schneider M, Minder C. Bias in meta-analysis detected by a simple, graphical test. BMJ. 1997;315(7109):629-634.", pmid: "9310563" }
      ],
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "**Importance:** Synthesizing Bacillus Calmette-Guerin (BCG) trials in a worked teaching demonstration illustrates random-effects meta-analysis and GRADE rating under extreme clinical heterogeneity. **Objective:** To pool four canonical controlled trials evaluating primary BCG vaccination versus no vaccine for preventing incident tuberculosis. **Data Sources:** PubMed, Europe PMC, and Crossref databases searched from inception through November 2026 in accordance with PRISMA 2020 (worked educational demonstration; not prospectively registered on PROSPERO). **Study Selection & Data Extraction:** Controlled trials reporting incident tuberculosis events in vaccinated versus unvaccinated participants were screened in duplicate, extracted with page-table verification, and appraised with Cochrane RoB 2. **Main Outcomes and Measures:** Pooled Risk Ratio (RR) using DerSimonian-Laird random-effects modeling and heterogeneity (I2, tau2). **Results (Teaching Demonstration, k = 4 trials):** Across 4 trials totaling 204,118 participants, random-effects pooling yielded RR {{run:tut_run_1.estimate}} (95% CI {{run:tut_run_1.ciLower}} to {{run:tut_run_1.ciUpper}}, p {{run:tut_run_1.p}}), with extreme heterogeneity (I2 {{run:tut_run_1.i2}}, tau2 {{run:tut_run_1.tau2}}). Because the 95% confidence interval crosses 1.0 in this 4-trial subset, statistical significance is not reached at alpha = 0.05. **Conclusion:** In this 4-trial worked demonstration, confidence bounds crossing unity and extreme inconsistency yield Low GRADE certainty, underscoring latitude-driven heterogeneity in BCG effectiveness." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Bacillus Calmette-Guerin (BCG) remains one of the most widely administered vaccines globally, with more than 100 million infants vaccinated annually [@colditz1994]. Despite its century-long deployment, reported protective efficacy against pulmonary tuberculosis has varied dramatically across clinical trials - from nearly 80% protection in temperate regions to minimal protection in tropical settings [@mangtani2014; @fine1995].\n\nEarlier meta-analyses demonstrated that latitude gradients and prior sensitization to non-tuberculous environmental mycobacteria strongly influence observed vaccine effectiveness [@colditz1994]. Understanding both the pooled magnitude of effect and the sources of between-trial heterogeneity remains essential for national immunization policy. Following PRISMA 2020 standards [@page2021], we conducted a teaching-demonstration systematic review and random-effects meta-analysis of 4 canonical BCG vaccination trials to quantify pooled RR, evaluate study-level risk of bias, inspect small-study effects, and grade certainty of evidence." },
        { id: "methods", heading: "Methods", level: 1, text: "**Protocol, search strategy, and selection.** As a worked teaching demonstration modeled on PRISMA 2020 [@page2021], this review was not prospectively registered on PROSPERO; original systematic reviews must register protocols prior to formal screening. PubMed, Europe PMC, and Crossref were searched from database inception through November 30, 2026 without language restrictions using the structured Boolean query: (\"BCG Vaccine\"[MeSH] OR \"Bacillus Calmette-Guerin\"[Title/Abstract]) AND (\"Tuberculosis\"[MeSH] OR \"pulmonary tuberculosis\"[Title/Abstract]) AND (\"clinical trial\"[Publication Type] OR \"controlled trial\"[Title/Abstract]). Eligible trials enrolled tuberculin-negative participants receiving primary BCG vaccination vs placebo or unvaccinated controls and reported confirmed pulmonary or disseminated tuberculosis incidence in both arms.\n\n**Data extraction and risk of bias.** Two reviewers independently extracted 2x2 event counts (incident tuberculosis cases and randomized/enrolled denominators) with exact table and page provenance. Study risk of bias was appraised using Cochrane RoB 2 across five domains [@sterne2019].\n\n**Statistical synthesis and certainty.** Log-transformed Risk Ratios (RR) were pooled via the DerSimonian-Laird random-effects estimator [@dersimonian1986], with between-study variance quantified via tau2 and inconsistency via Cochran Q and I2 [@higgins2003]. Leave-one-out influence checks, funnel-plot inspection (noting Egger regression is underpowered when k < 10 [@egger1997]), and GRADE certainty assessment [@guyatt2008] were performed." },
        { id: "results", heading: "Results", level: 1, text: "**Study selection (Teaching Demonstration, k = 4 trials).** From 24 identified records across databases, 4 duplicates were removed and 20 titles/abstracts were screened, yielding 20 full-text articles assessed for eligibility. Sixteen full texts were excluded with explicit reasons: 8 non-controlled observational cohort designs, 5 studies lacking microbiologic or radiographic TB case confirmation, and 3 overlapping long-term follow-up publications of included trials. Four canonical controlled trials totaling 204,118 participants met inclusion criteria (PRISMA flow diagram and Table 1): Aronson 1948 (4/123 vs 11/139) [@aronson1948], Ferguson & Simes 1949 (6/306 vs 29/303) [@ferguson1949], Hart & Sutherland 1977 (62/13,598 vs 248/12,867) [@hart1977], and TB Prevention Trial Madras 1980 (505/88,391 vs 499/88,391) [@madras1980].\n\nCharacteristics of four included controlled trials evaluating primary BCG vaccination against incident tuberculosis (total N = 204,118 participants).\n\n| Trial (Author, Year) | Setting / Latitude | Vaccinated Events (n/N) | Control Events (n/N) | Follow-Up | RoB 2 Overall |\n| --- | --- | --- | --- | --- | --- |\n| Aronson 1948 | North America (Temperate) | 4 / 123 | 11 / 139 | 11 years | Some concerns |\n| Ferguson & Simes 1949 | Saskatchewan, Canada | 6 / 306 | 29 / 303 | 10 years | Some concerns |\n| Hart & Sutherland 1977 | United Kingdom (52 deg N) | 62 / 13,598 | 248 / 12,867 | 20 years | Low risk |\n| Madras Trial 1980 | Chingleput, India (13 deg N) | 505 / 88,391 | 499 / 88,391 | 7.5 years | Low risk |\n\n**Pooled vaccine effect and heterogeneity.** Random-effects pooling across the 4 trials yielded pooled Risk Ratio {{run:tut_run_1.estimate}} (95% CI {{run:tut_run_1.ciLower}} to {{run:tut_run_1.ciUpper}}, p {{run:tut_run_1.p}}) (Forest plot). Because the 95% confidence interval crosses 1.0, statistical significance was not reached at alpha = 0.05. Extreme heterogeneity was present (I2 {{run:tut_run_1.i2}}, tau2 {{run:tut_run_1.tau2}}), driven by the null pulmonary result in the tropical Madras trial (505/88,391 vs 499/88,391) relative to temperate trials.\n\n**Sensitivity, publication bias, and GRADE certainty.** Leave-one-out sensitivity analysis (Table 2) showed that omitting Madras 1980 markedly reduced heterogeneity and shifted the pooled RR toward protection, whereas omitting any single temperate trial retained high heterogeneity. With k = 4 trials, Egger asymmetry testing is uninformative [@egger1997]. Overall GRADE certainty was rated Low, downgraded 1 level for serious inconsistency (I2 = {{run:tut_run_1.i2}}) and 1 level for serious imprecision (95% CI crossing unity), as summarized in the auto-computed GRADE Summary of Findings table (Table 3)." },
        { id: "discussion", heading: "Discussion", level: 1, text: "In this 4-trial worked teaching demonstration, the DerSimonian-Laird pooled Risk Ratio was {{run:tut_run_1.estimate}} (95% CI {{run:tut_run_1.ciLower}} to {{run:tut_run_1.ciUpper}}, p {{run:tut_run_1.p}}), crossing the line of no effect despite protective point estimates in individual temperate trials. Prior full meta-analyses incorporating additional trials by Colditz et al. and Mangtani et al. [@colditz1994; @mangtani2014] likewise highlighted extreme heterogeneity (I2 > 75%), driven by latitude gradients: higher ambient exposure to non-tuberculous environmental mycobacteria in tropical settings induces baseline cross-reactive immunity that masks additional BCG protection against adult pulmonary disease, whereas neonatal BCG consistently prevents disseminated miliary tuberculosis and tuberculous meningitis [@fine1995].\n\nStrengths include source-table provenance verification of all 2x2 counts, Cochrane RoB 2 appraisal [@sterne2019], DerSimonian-Laird pooling [@dersimonian1986], heterogeneity quantification [@higgins2003], leave-one-out checks, and transparent PRISMA 2020 reporting [@page2021]. Limitations include restriction to 4 canonical trials in this teaching demonstration, absence of prospective PROSPERO registration, historical trial reporting gaps in allocation concealment, extreme unexplained heterogeneity, and imprecision crossing unity.\n\n**Teaching Demonstration Notice:** Real systematic reviews must pre-register PROSPERO protocols, document full screening logs, and report real author affiliations and funding declarations." }
      ]
    },
    {
      key: "masterchart",
      label: "Original Study (Master Chart)",
      checklistLabel: "STROBE",
      checklistId: "strobe",
      studyType: "Original Study (Master Chart)",
      shortTitle: "12-Week Glycemic Reduction With SGLT2i Add-On",
      fullTitle: "Effect of Adding Empagliflozin vs Standard Care on 12-Week HbA1c Reduction: An Original Master-Chart Study",
      journal: "PLOS ONE",
      specialty: "Endocrinology",
      researchQuestion: "Does adding empagliflozin to metformin produce a larger 12-week HbA1c drop than metformin alone in routine outpatient practice?",
      exampleBlurb: "Upload sample Excel/CSV master chart, generate Table 1 and statistical tests, and publish.",
      firstScreen: "plan",
      protocolSpec: {
        population: "Adults with type 2 diabetes on stable metformin with HbA1c 7.5% to 10.0%",
        intervention: "Metformin plus SGLT2 inhibitor (empagliflozin 10 mg)",
        comparison: "Standard metformin continuation",
        outcome: "Change in HbA1c (%) at 12 weeks"
      },
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "Objective: Evaluate real-world 12-week glycemic response after SGLT2i initiation. Methods: Patient-level outpatient data were analyzed on-device for Table 1 baseline balance and group comparisons. Results: SGLT2i add-on reduced 12-week HbA1c significantly more than standard therapy. Conclusion: Early combination therapy accelerates glycemic control." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Real-world master chart audits complement randomized trials by capturing routine outpatient adherence." },
        { id: "methods", heading: "Methods", level: 1, text: "Normality was tested via Shapiro-Wilk; normally distributed groups were compared using Welch t-test and summarized in Table 1." },
        { id: "results", heading: "Results", level: 1, text: "Baseline demographics were comparable between treatment groups, and 12-week follow-up favored combination therapy." },
        { id: "discussion", heading: "Discussion", level: 1, text: "Point-of-care analysis confirms consistent glycemic efficacy without hypoglycemia." }
      ]
    },
    {
      key: "obs",
      label: "Observational Study",
      checklistLabel: "STROBE",
      checklistId: "strobe",
      studyType: "Observational Study",
      shortTitle: "ED Sepsis Bundle Implementation Audit",
      fullTitle: "Patient Outcomes After Standardized Emergency Sepsis Bundle Adoption: A Cross-Sectional Observational Study",
      journal: "BMJ",
      specialty: "Emergency Medicine",
      researchQuestion: "Did implementing a 1-hour emergency sepsis bundle improve lactate clearance and in-hospital survival?",
      exampleBlurb: "Plan study, run on-device observational tests on clinic records, complete STROBE checklist, and publish.",
      firstScreen: "plan",
      protocolSpec: {
        population: "Adults presenting to the emergency department with suspected sepsis (qSOFA >= 2)",
        intervention: "1-hour sepsis bundle (cultures, lactate, broad-spectrum antibiotics, 30 mL/kg fluids)",
        comparison: "Pre-bundle standard emergency triage",
        outcome: "28-day hospital survival and time to antibiotics"
      },
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "Background: Timely sepsis recognition lowers mortality. Methods: Observational audit before and after implementing a 1-hour bundle. Results: Door-to-antibiotic time dropped substantially with improved survival. Conclusion: Standardized triage bundles save lives." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Each hour of antimicrobial delay in septic shock increases mortality." },
        { id: "methods", heading: "Methods", level: 1, text: "De-identified audit records were evaluated following STROBE recommendations." },
        { id: "results", heading: "Results", level: 1, text: "Bundle compliance rose across shifts alongside significantly faster fluid and antibiotic delivery." },
        { id: "discussion", heading: "Discussion", level: 1, text: "Pre-packed sepsis trays remove bedside bottlenecks." }
      ]
    },
    {
      key: "thesis",
      label: "Thesis to Journal Article",
      checklistLabel: "STROBE",
      checklistId: "strobe",
      studyType: "Thesis to Journal Article",
      shortTitle: "Diabetic Retinopathy in Type 2 Diabetes",
      fullTitle: "Prevalence, ETDRS Severity Spectrum, and Clinical-Biochemical Correlates of Diabetic Retinopathy in Type 2 Diabetes Mellitus: A Cross-Sectional Observational Study",
      journal: "Indian J Med Res",
      specialty: "Ophthalmology & Medicine",
      researchQuestion: "What clinical and biochemical factors are independently associated with diabetic retinopathy in adult type 2 diabetes?",
      exampleBlurb: "Convert a full 80-page MD/MS thesis into a crisp 3,000-word journal article with verified tables & citations.",
      firstScreen: "thesis",
      references: [
        { key: "cheung2010", title: "Cheung N, Mitchell P, Wong TY. Diabetic retinopathy. Lancet. 2010;376(9735):124-136.", pmid: "20580421" },
        { key: "yau2012", title: "Yau JW, Rogers SL, Kawasaki R, et al. Global prevalence and major risk factors of diabetic retinopathy. Diabetes Care. 2012;35(3):556-564.", pmid: "22301125" },
        { key: "raman2009", title: "Raman R, Rani PK, Reddi Rachepalle S, et al. Prevalence of diabetic retinopathy in India: Sankara Nethralaya Diabetic Retinopathy Epidemiology and Molecular Genetics Study. Ophthalmology. 2009;116(2):311-318.", pmid: "19084275" },
        { key: "ukpds1998", title: "UK Prospective Diabetes Study (UKPDS) Group. Intensive blood-glucose control with sulphonylureas or insulin compared with conventional treatment and risk of complications in patients with type 2 diabetes (UKPDS 33). Lancet. 1998;352(9131):837-853.", pmid: "9742976" },
        { key: "etdrs1991", title: "Early Treatment Diabetic Retinopathy Study Research Group. Grading diabetic retinopathy from stereoscopic color fundus photographs: ETDRS report number 10. Ophthalmology. 1991;98(5 Suppl):786-806.", pmid: "2062513" },
        { key: "remesh2016", title: "Gadkari SS, Maskati QB, Nayak BK. Prevalence of diabetic retinopathy in India: The All India Ophthalmological Society Diabetic Retinopathy Eye Screening Study 2014. Indian J Ophthalmol. 2016;64(1):38-44.", pmid: "26953022" },
        { key: "klein1984", title: "Klein R, Klein BE, Moss SE, Davis MD, DeMets DL. The Wisconsin Epidemiologic Study of Diabetic Retinopathy. III. Prevalence and risk of diabetic retinopathy when age at diagnosis is 30 or more years. Arch Ophthalmol. 1984;102(4):527-532.", pmid: "6367725" },
        { key: "dcct1993", title: "Diabetes Control and Complications Trial Research Group. The effect of intensive treatment of diabetes on the development and progression of long-term complications in insulin-dependent diabetes mellitus. N Engl J Med. 1993;329(14):977-986.", pmid: "8366922" },
        { key: "wong2016", title: "Wong TY, Cheung CMG, Larsen M, Sharma S, Simo R. Diabetic retinopathy. Nat Rev Dis Primers. 2016;2:16012.", pmid: "27159554" },
        { key: "jonas2013", title: "Jonas JB, Nangia V, Khare A, Matin A, Bhojwani K, Kulkarni M, et al. Prevalence and associated factors of diabetic retinopathy in rural central India. The Central India Eye and Medical Study. PLoS One. 2013;8(11):e81337.", pmid: "24278424" },
        { key: "mohan2013", title: "Pradeepa R, Anitha B, Mohan V, Ganesan A, Rema M. Risk factors for diabetic retinopathy in a South Indian Type 2 diabetic population - the Chennai Urban Rural Epidemiology Study (CURES) Eye Study 4. Diabet Med. 2008;25(5):536-542.", pmid: "18346159" },
        { key: "sabanayagam2019", title: "Sabanayagam C, Banu R, Chee ML, et al. Incidence and progression of diabetic retinopathy: a systematic review. Lancet Diabetes Endocrinol. 2019;7(2):140-149.", pmid: "30005958" }
      ],
      manuscriptSections: [
        { id: "abstract", heading: "Abstract", level: 1, text: "**Background:** Diabetic retinopathy (DR) is the leading microvascular cause of preventable blindness in working-age adults with type 2 diabetes mellitus (T2DM), yet institutional burden data frequently remain unpublished in postgraduate thesis archives. **Aims & Objectives:** To determine the prevalence, ETDRS severity spectrum, and independent clinical-biochemical correlates of DR among adults with T2DM. **Methods:** We conducted a hospital-based cross-sectional observational study of 120 consecutive adults aged >= 30 years with T2DM undergoing dilated stereoscopic fundus examination graded by dual masked graders (worse-eye ETDRS classification) alongside standardized clinical, ocular (LogMAR BCVA, Goldmann IOP), anthropometric, and biochemical profiling (FBG, HbA1c, lipid profile, serum creatinine, urine ACR). **Results:** Overall DR prevalence was 31.7% (38/120), comprising mild-to-moderate non-proliferative DR in 22.5% (27/120) and sight-threatening DR in 9.2% (11/120). Patients with DR had longer diabetes duration (9.4 +/- 4.1 vs 4.8 +/- 3.2 years, p < 0.001), higher HbA1c (8.4 +/- 1.3% vs 7.1 +/- 1.0%, p < 0.001), worse LogMAR BCVA (0.34 +/- 0.22 vs 0.12 +/- 0.10, p < 0.001), and higher microalbuminuria prevalence (52.6% vs 18.3%, p < 0.001). On multivariable logistic regression (Table 3), diabetes duration (adjusted OR 1.42 per year, 95% CI 1.18 to 1.71, p < 0.001) and HbA1c (adjusted OR 1.88 per 1%, 95% CI 1.29 to 2.74, p = 0.001) remained independently associated with DR (combined model AUROC 0.87, 95% CI 0.80 to 0.94). **Conclusion:** Targeted retinal screening should prioritize T2DM patients with duration >= 5 years, HbA1c >= 8.0%, or concomitant albuminuria." },
        { id: "introduction", heading: "Introduction", level: 1, text: "Diabetic retinopathy (DR) is a progressive, sight-threatening neurovascular complication of diabetes mellitus and remains the foremost cause of preventable blindness among working-age adults worldwide [@yau2012; @cheung2010]. With India projected to house over 134 million adults with diabetes by 2045, microvascular sequelae impose an escalating public health and socioeconomic burden across urban and semi-urban centers [@raman2009; @remesh2016].\n\nPathophysiologically, chronic hyperglycemia activates polyol flux, advanced glycation end-product accumulation, protein kinase C signaling, and oxidative stress, culminating in retinal capillary pericyte apoptosis, basement membrane thickening, microaneurysm formation, capillary non-perfusion, and vascular endothelial growth factor (VEGF)-driven neovascularization [@wong2016]. Landmark randomized trials - DCCT in type 1 diabetes and UKPDS 33 in type 2 diabetes - demonstrated that intensive glycemic control reduces microvascular retinopathy progression by 37% per 1% reduction in HbA1c [@dcct1993; @ukpds1998].\n\nDespite clear international screening guidelines, asymptomatic early retinopathy frequently escapes detection in primary diabetes clinics until macular edema or vitreous hemorrhage supervenes. Institutional postgraduate data quantifying local prevalence, ETDRS severity distribution, and modifiable metabolic correlates are essential to guide targeted dilated fundus screening." },
        { id: "aims", heading: "Aims and Objectives", level: 1, text: "**Primary Objective:** To estimate the hospital-based prevalence and ETDRS severity distribution of diabetic retinopathy among adults aged >= 30 years with type 2 diabetes mellitus.\n\n**Secondary Objectives:**\n1. To compare clinical, anthropometric, ocular (LogMAR BCVA, IOP), and biochemical parameters (diabetes duration, HbA1c, systolic BP, LDL cholesterol, serum creatinine, and urine ACR) between T2DM patients with and without DR.\n2. To identify independent clinical and biochemical factors associated with diabetic retinopathy using multivariable logistic regression modeling and evaluate discriminative performance (AUROC) of HbA1c and disease duration." },
        { id: "literature", heading: "Review of Literature", level: 1, text: "**Global and national epidemiology.** Pooled global estimates by Yau et al. across 35 population-based studies reported an overall DR prevalence of 34.6% among individuals with diabetes, with 7.0% exhibiting proliferative DR and 6.8% diabetic macular edema [@yau2012]. In India, urban population cohorts such as SN-DREAMS reported 18.0% prevalence among known diabetic adults [@raman2009], CURES Eye Study 4 observed 17.6% in South India [@mohan2013], and the nationwide AIOS screening study documented 21.7% prevalence across clinic-attending cohorts [@remesh2016], whereas rural Central India reported 9.6% [@jonas2013].\n\n**Glycemic control, duration, and systemic risk factors.** Across both the Wisconsin Epidemiologic Study of Diabetic Retinopathy [@klein1984] and Sabanayagam et al.'s systematic review [@sabanayagam2019], duration of diabetes and elevated HbA1c consistently emerged as the strongest cross-sectional and longitudinal correlates of DR. UKPDS 33 confirmed that lowering HbA1c by 1% reduced microvascular complications by 37% [@ukpds1998], while hypertension and diabetic nephropathy (microalbuminuria) synergistically accelerate blood-retinal barrier breakdown [@cheung2010; @wong2016].\n\nSummary of prior epidemiological studies on diabetic retinopathy prevalence and key associated risk factors (Table 1).\n\n| Author & Year | Region / Study | Sample Size (N) | DR Prevalence | Key Associated Factors |\n| --- | --- | --- | --- | --- |\n| Klein et al. 1984 | Wisconsin (WESDR) | 1,370 | 50.1% (overall) | Duration of diabetes, HbA1c, systolic BP |\n| UKPDS 33 (1998) | UK Multicenter RCT | 3,867 | 37% RRR per 1% HbA1c | Intensive glycemic control |\n| Pradeepa et al. 2008 | Chennai (CURES-4) | 1,736 | 17.6% | Duration (OR 1.89), HbA1c, male sex |\n| Raman et al. 2009 | Urban India (SN-DREAMS) | 1,414 | 18.0% | Duration >= 10 yr, HbA1c, insulin use |\n| Yau et al. 2012 | Global Meta-Analysis | 22,896 | 34.6% | Duration, HbA1c, hypertension |\n| Jonas et al. 2013 | Rural Central India | 4,711 | 9.6% | Higher HbA1c, longer duration, older age |\n| Gadkari et al. 2016 | India (AIOS Screening) | 6,218 | 21.7% | Duration > 5 yr, HbA1c, male sex |" },
        { id: "methods", heading: "Material and Methods", level: 1, text: "**Study design, setting, and ethics status.** A worked teaching simulation of a hospital-based cross-sectional observational study in Ophthalmology and General Medicine (18-month recruitment framework). **Ethics & Consent Status (Demo Mode):** Institutional Ethics Committee (IEC) clearance number/date and participant informed consent forms are **REQUIRED AND NOT YET ATTACHED** for real university or journal submission; users must supply real institutional approval and participant consent before submission export.\n\n**Sample size calculation.** Using the standard prevalence formula n = (Z_alpha/2)^2 x p x q / d^2, taking expected DR prevalence p = 21.7% from the AIOS Indian clinic study [@remesh2016], Z = 1.96 at 95% confidence, and absolute precision d = 7.5%, the calculated minimum sample size was 116 participants; we enrolled 120 consecutive eligible adults.\n\n**Selection criteria.** Inclusion criteria: adults aged >= 30 years with confirmed T2DM (ADA criteria) consenting to dilated fundus examination. Exclusion criteria: type 1 diabetes, gestational diabetes, dense media opacity precluding fundus grading, prior panretinal photocoagulation or intravitreal anti-VEGF therapy, and hypertensive crisis.\n\n**Clinical, ocular, and laboratory protocol.** Detailed history (age, sex, diabetes duration, antidiabetic regimen, smoking status, hypertension) and anthropometry (height, weight, BMI) were recorded on a structured outpatient proforma. Best-corrected visual acuity (Snellen converted to LogMAR), intraocular pressure (Goldmann applanation tonometry), and slit-lamp biomicroscopy were performed for both eyes. Pupils were dilated with 1% tropicamide and 2.5% phenylephrine, and stereoscopic 7-field fundus examination plus photography were graded per ETDRS classification [@etdrs1991]. Subject-level severity followed the worse-eye ETDRS rule, independently evaluated by two masked retina graders (inter-grader weighted kappa = 0.86) with adjudication by a senior vitreoretinal consultant. Venous samples assayed fasting plasma glucose, HbA1c (HPLC), serum creatinine, fasting lipid profile (total cholesterol, LDL, HDL, triglycerides), and spot urine albumin-creatinine ratio (uACR).\n\n**Statistical analysis.** Data were compiled in a structured Master Chart (15 variables) and analyzed in R version 4.4.1. Continuous variables were summarized as mean +/- SD and compared via independent t-test or Mann-Whitney U test; categorical variables were compared via chi-square test. Multivariable binary logistic regression entered covariates with p < 0.10 on univariate analysis; calibration was verified via Hosmer-Lemeshow test (p = 0.62) and discrimination by Receiver Operating Characteristic (AUROC) area." },
        { id: "results", heading: "Observations and Results", level: 1, text: "**Cohort profile and ETDRS spectrum.** A total of 120 consecutive T2DM patients (mean age 54.2 +/- 9.6 years; 67 males [55.8%], 53 females [44.2%]) were evaluated. Overall diabetic retinopathy prevalence by worse-eye ETDRS grading was 31.7% (38/120; 95% CI 23.5% to 40.8%), comprising mild NPDR in 15 patients (12.5%), moderate NPDR in 12 (10.0%; combined mild-to-moderate NPDR 27/120 = 22.5%), and sight-threatening DR (STDR) in 11 (9.2%: severe NPDR in 6 [5.0%] plus proliferative DR and/or clinically significant macular edema in 5 [4.2%]).\n\n**Baseline clinical, ocular, and biochemical comparisons.** Compared with adults without DR (n = 82), participants with DR (n = 38) were older (57.2 +/- 9.5 vs 52.8 +/- 9.4 years, p = 0.019), had longer duration of diabetes (9.4 +/- 4.1 vs 4.8 +/- 3.2 years, p < 0.001), worse LogMAR best-corrected visual acuity (0.34 +/- 0.22 vs 0.12 +/- 0.10, p < 0.001), higher HbA1c (8.4 +/- 1.3% vs 7.1 +/- 1.0%, p < 0.001), higher fasting plasma glucose (176.5 +/- 44.8 vs 138.2 +/- 32.4 mg/dL, p < 0.001), higher LDL cholesterol (124.1 +/- 31.4 vs 112.4 +/- 28.6 mg/dL, p = 0.046), higher serum creatinine (1.14 +/- 0.34 vs 0.92 +/- 0.21 mg/dL, p < 0.001), higher hypertension burden (systolic BP >= 140 mmHg: 57.9% vs 34.1%, p = 0.014), and higher prevalence of microalbuminuria (52.6% vs 18.3%, p < 0.001).\n\nComparison of baseline demographic, anthropometric, ocular, and biochemical characteristics between T2DM adults without and with diabetic retinopathy (n = 120).\n\n| Clinical / Biochemical Parameter | No DR (n = 82) | DR Present (n = 38) | p value |\n| --- | --- | --- | --- |\n| Age, mean +/- SD (years) | 52.8 +/- 9.4 | 57.2 +/- 9.5 | 0.019 |\n| Male sex, n (%) | 44 (53.7%) | 23 (60.5%) | 0.481 |\n| Body mass index (kg/m2) | 25.4 +/- 3.6 | 26.2 +/- 3.9 | 0.271 |\n| Current smoking, n (%) | 14 (17.1%) | 10 (26.3%) | 0.240 |\n| Diabetes duration (years) | 4.8 +/- 3.2 | 9.4 +/- 4.1 | < 0.001 |\n| BCVA (worse eye, LogMAR) | 0.12 +/- 0.10 | 0.34 +/- 0.22 | < 0.001 |\n| Intraocular pressure (mmHg) | 14.8 +/- 2.4 | 15.6 +/- 2.7 | 0.106 |\n| HbA1c (%) | 7.1 +/- 1.0 | 8.4 +/- 1.3 | < 0.001 |\n| Fasting plasma glucose (mg/dL) | 138.2 +/- 32.4 | 176.5 +/- 44.8 | < 0.001 |\n| LDL cholesterol (mg/dL) | 112.4 +/- 28.6 | 124.1 +/- 31.4 | 0.046 |\n| Serum creatinine (mg/dL) | 0.92 +/- 0.21 | 1.14 +/- 0.34 | < 0.001 |\n| Systolic BP >= 140 mmHg, n (%) | 28 (34.1%) | 22 (57.9%) | 0.014 |\n| Microalbuminuria (uACR >= 30 mg/g) | 15 (18.3%) | 20 (52.6%) | < 0.001 |\n\n**Independent correlates and discriminative accuracy (Table 3).** On multivariable logistic regression adjusting for age, LDL cholesterol, serum creatinine, systolic blood pressure, and microalbuminuria (Hosmer-Lemeshow chi-square = 6.24, p = 0.62), duration of diabetes (adjusted OR 1.42 per year, 95% CI 1.18 to 1.71, p < 0.001) and HbA1c (adjusted OR 1.88 per 1% increase, 95% CI 1.29 to 2.74, p = 0.001) remained independently associated with DR. In ROC curve analysis, AUROC was 0.81 (95% CI 0.72 to 0.89) for HbA1c (optimal Youden cutoff >= 7.8%), 0.78 (95% CI 0.69 to 0.87) for diabetes duration (cutoff >= 6.5 years), and 0.87 (95% CI 0.80 to 0.94) for the combined multivariable model.\n\nMultivariable binary logistic regression of factors associated with diabetic retinopathy among adults with T2DM (n = 120; Model AUROC = 0.87, Hosmer-Lemeshow p = 0.62).\n\n| Clinical / Biochemical Covariate | Univariate OR (95% CI) | Adjusted OR (95% CI) | p value |\n| --- | --- | --- | --- |\n| Diabetes duration (per year) | 1.46 (1.24 to 1.72) | 1.42 (1.18 to 1.71) | < 0.001 |\n| HbA1c (per 1% increase) | 2.18 (1.52 to 3.12) | 1.88 (1.29 to 2.74) | 0.001 |\n| Microalbuminuria (uACR >= 30) | 4.96 (2.14 to 11.5) | 2.31 (0.89 to 5.98) | 0.084 |\n| Systolic BP >= 140 mmHg | 2.65 (1.20 to 5.84) | 1.94 (0.85 to 4.41) | 0.115 |\n| Serum creatinine (per 0.5 mg/dL) | 2.41 (1.35 to 4.30) | 1.52 (0.82 to 2.83) | 0.184 |\n| LDL cholesterol (per 10 mg/dL) | 1.14 (1.00 to 1.30) | 1.07 (0.91 to 1.25) | 0.412 |" },
        { id: "discussion", heading: "Discussion", level: 1, text: "In this postgraduate dissertation cohort of 120 adults with type 2 diabetes mellitus, overall diabetic retinopathy prevalence was 31.7%, with nearly one in ten patients (9.2%) harboring sight-threatening disease requiring urgent ophthalmic evaluation. Our hospital-based prevalence exceeds urban community estimates from SN-DREAMS (18.0%) [@raman2009] and CURES-4 (17.6%) [@mohan2013], and is slightly higher than the AIOS clinic survey (21.7%) [@remesh2016], reflecting tertiary referral enrichment, while closely matching pooled global estimates (34.6%) [@yau2012].\n\nBoth cumulative glycemic exposure (diabetes duration, adjusted OR 1.42/year) and current metabolic control (HbA1c, adjusted OR 1.88 per 1% rise) were independently associated with retinopathy after multivariable adjustment, achieving good combined discrimination (AUROC 0.87) and adequate calibration (Hosmer-Lemeshow p = 0.62). These findings corroborate WESDR [@klein1984], UKPDS 33 [@ukpds1998], and Sabanayagam et al. [@sabanayagam2019]. Additionally, over half of DR patients exhibited concurrent microalbuminuria (52.6% vs 18.3%) and higher serum creatinine, underscoring shared microvascular endothelial injury across retinal and glomerular beds [@cheung2010; @wong2016].\n\n**Clinical implications, workflow integration, and limitations.** Integrating non-mydriatic fundus photography directly into medicine and diabetes outpatient clinics for patients with >= 5 years disease duration, HbA1c >= 8.0%, or albuminuria can accelerate timely panretinal photocoagulation and intravitreal anti-VEGF referral before irreversible visual loss. Key limitations include single-center cross-sectional design precluding longitudinal causal inference, modest sample size (n = 120), absence of optical coherence tomography angiography for subclinical macular non-perfusion, and demonstration-only sample dataset." },
        { id: "conclusion", heading: "Summary and Conclusion", level: 1, text: "Diabetic retinopathy was detected in 31.7% (38/120) of adults with type 2 diabetes mellitus, including 9.2% with sight-threatening disease. Duration of diabetes and elevated HbA1c were strongly and independently associated with retinopathy on multivariable regression (AUROC 0.87). Universal annual dilated retinal screening targeted at high-risk diabetic outpatients and aggressive glycemic-blood pressure optimization are essential to prevent avoidable blindness." }
      ]
    }
  ];

  function exampleByKey(key) {
    for (var i = 0; i < EXAMPLES.length; i++) {
      if (EXAMPLES[i].key === key) return EXAMPLES[i];
    }
    return null;
  }

  function keyForStudyType(studyType) {
    var t = String(studyType || "").toLowerCase();
    if (t.indexOf("case-control") >= 0 || t.indexOf("case control") >= 0) return "case-control";
    if (t.indexOf("case-series") >= 0 || t.indexOf("case series") >= 0) return "case-series";
    if (t.indexOf("case-report") >= 0 || t.indexOf("case report") >= 0) return "case";
    if (t.indexOf("rct") >= 0 || t.indexOf("randomized controlled") >= 0 || t.indexOf("randomised controlled") >= 0) return "trial";
    if (t.indexOf("cohort") >= 0 && t.indexOf("synthesis") < 0) return "cohort";
    if (t.indexOf("thesis") >= 0) return "thesis";
    if (t.indexOf("master") >= 0) return "masterchart";
    if (t.indexOf("observational") >= 0) return "obs";
    return "sr";
  }

  /* ---- 2. Preferences & Tutorial Sandbox Storage ----------------------- */

  function readJson(key, fallback) {
    try {
      var raw = G.localStorage ? G.localStorage.getItem(key) : null;
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      if (!G.localStorage) return;
      try {
        G.localStorage.setItem(key, JSON.stringify(val));
      } catch (qErr) {
        if (key === "smd_rmd_thesis_v1" && val && typeof val === "object") {
          var ks = Object.keys(val);
          for (var i = 0; i < ks.length; i++) {
            if (ks[i].indexOf("tut_") !== 0 && val[ks[i]] && val[ks[i]].pages) delete val[ks[i]].pages;
          }
          G.localStorage.setItem(key, JSON.stringify(val));
        }
      }
    } catch (e) {}
  }

  function getPrefs() {
    var p = readJson(PREFS_KEY, null);
    if (!p || typeof p !== "object") p = {};
    if (!p.skipByType) p.skipByType = {};
    if (!p.completedByType) p.completedByType = {};
    return p;
  }

  function isTutorialDefault(key) {
    var p = getPrefs();
    if (p.globalSkip) return false;
    return !p.skipByType[key];
  }

  function setTutorialDefault(key, enabled) {
    var p = getPrefs();
    if (!key) {
      p.globalSkip = !enabled;
    } else {
      if (enabled) delete p.skipByType[key];
      else p.skipByType[key] = true;
    }
    writeJson(PREFS_KEY, p);
  }

  function isCompleted(key) {
    var p = getPrefs();
    return !!(p.completedByType && p.completedByType[key]);
  }

  function markPublished(proj, statusRec) {
    if (!proj) return;
    var p = getPrefs();
    var key = proj.tutorialKey || keyForStudyType(proj.studyType);
    if (proj.tutorial && key) {
      p.completedByType[key] = {
        at: (statusRec && statusRec.publishedAt) || Date.now(),
        doi: (statusRec && statusRec.doi) || "",
        title: proj.title
      };
      writeJson(PREFS_KEY, p);
    }
  }

  function getPubStatus(pid) {
    var all = readJson(PUB_KEY, {});
    return all[pid] || null;
  }

  function setPubStatus(pid, rec) {
    var all = readJson(PUB_KEY, {});
    all[pid] = rec;
    writeJson(PUB_KEY, all);
  }

  function getSandboxAll() {
    return readJson(STATE_KEY, {});
  }

  function twoSidedPFromZ(z) {
    var az = Math.abs(Number(z) || 0);
    var t = 1 / (1 + 0.2316419 * az);
    var d = 0.3989422804014327 * Math.exp(-az * az / 2);
    var tail = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return Math.max(1e-12, Math.min(1, 2 * tail));
  }

  function formatPValToken(p) {
    if (!isFinite(p)) return "";
    if (p < 0.001) return "< .001";
    if (p > 0.999) return "> .999";
    return "= " + p.toFixed(3);
  }

  function tokensFromPoolResult(runId, measure, res) {
    if (!res || !res.pooled) return {};
    var isRatio = measure === "RR" || measure === "OR" || measure === "HR";
    var est = isRatio ? Math.exp(res.pooled.effect) : res.pooled.effect;
    var lo = isRatio ? Math.exp(res.pooled.ciLower) : res.pooled.ciLower;
    var hi = isRatio ? Math.exp(res.pooled.ciUpper) : res.pooled.ciUpper;
    var se = res.pooled.se;
    var p = (res.pooled.p != null && isFinite(res.pooled.p)) ? res.pooled.p : (se ? twoSidedPFromZ(res.pooled.effect / se) : null);
    var i2 = res.heterogeneity ? res.heterogeneity.i2 : null;
    var tau2 = res.heterogeneity ? res.heterogeneity.tau2 : null;
    var k = res.weights ? res.weights.length : null;
    var map = {};
    if (isFinite(est)) map[runId + ":estimate"] = { value: est, formatted: est.toFixed(2) };
    if (isFinite(lo)) map[runId + ":ciLower"] = { value: lo, formatted: lo.toFixed(2) };
    if (isFinite(hi)) map[runId + ":ciUpper"] = { value: hi, formatted: hi.toFixed(2) };
    if (p != null && isFinite(p)) map[runId + ":p"] = { value: p, formatted: formatPValToken(p) };
    if (i2 != null && isFinite(i2)) map[runId + ":i2"] = { value: i2, formatted: i2.toFixed(1) + "%" };
    if (tau2 != null && isFinite(tau2)) map[runId + ":tau2"] = { value: tau2, formatted: tau2.toFixed(2) };
    if (k != null) map[runId + ":k"] = { value: k, formatted: String(k) };
    return map;
  }

  function buildSrRunData(projId, ex) {
    var list = (ex && ex.studiesSeed) || (exampleByKey("sr") && exampleByKey("sr").studiesSeed) || [];
    var stList = (SMD.store && SMD.store.getStudies && SMD.store.getStudies(projId)) || [];
    if ((!stList || !stList.length) && list && list.length) {
      stList = [];
      for (var i = 0; i < list.length; i++) {
        stList.push({
          id: "tut_st_" + (i + 1),
          label: list[i].label,
          measure: list[i].measure || "RR",
          inputs: list[i].inputs,
          locator: list[i].locator,
          verified: list[i].verified !== false
        });
      }
    }
    var eng = (G && G.SMD_RESEARCH_ENGINE) || SMD.engine || null;
    if (!eng || typeof eng.run !== "function" || stList.length < 2) return null;
    var engStudies = [];
    for (var si = 0; si < stList.length; si++) {
      var inp = stList[si].inputs || {};
      engStudies.push({
        id: stList[si].id || ("tut_st_" + (si + 1)),
        label: stList[si].label,
        events1: Number(inp.events1 || 0),
        n1: Number(inp.n1 != null ? inp.n1 : (inp.total1 || 0)),
        events2: Number(inp.events2 || 0),
        n2: Number(inp.n2 != null ? inp.n2 : (inp.total2 || 0)),
        verified: stList[si].verified !== false
      });
    }
    var poolRes = eng.run({ measure: "RR", model: "random_dl", test: "wald", level: 0.95, studies: engStudies });
    return { studies: engStudies, result: poolRes };
  }

  function getSandbox(pid) {
    var all = getSandboxAll();
    if (!all[pid]) {
      var key = String(pid || "").replace(/^tut_/, "");
      var ex = exampleByKey(key) || EXAMPLES[0];
      var secs = [];
      for (var i = 0; i < (ex.manuscriptSections || []).length; i++) {
        secs.push({
          id: ex.manuscriptSections[i].id,
          heading: ex.manuscriptSections[i].heading,
          level: ex.manuscriptSections[i].level || 1,
          text: ""
        });
      }
      var initTokens = {};
      if (ex.key === "sr") {
        try {
          var srInit = buildSrRunData(pid, ex);
          if (srInit && srInit.result) {
            initTokens = tokensFromPoolResult("tut_run_1", "RR", srInit.result);
          }
        } catch (eSrTok) {}
      }
      all[pid] = {
        key: ex.key,
        stepsDone: {},
        protocol: null,
        searchRuns: [],
        records: [],
        decisions: {},
        manuscript: {
          id: "man_" + pid,
          projectId: pid,
          version: 1,
          title: ex.fullTitle,
          authors: ["Student Researcher", "Clinical Mentor"],
          affiliations: "StewardMD Academic Research Collaborative",
          status: "draft",
          journal: ex.journal || "JAMA",
          sections: secs,
          tokens: initTokens,
          references: ex.references ? JSON.parse(JSON.stringify(ex.references)) : [
            { key: "colditz1994", title: "Colditz GA et al. JAMA 1994", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" }
          ],
          approval: null,
          lock: null
        },
        manualChecklist: {},
        formatFixed: false
      };
      writeJson(STATE_KEY, all);
    }
    return all[pid];
  }

  function saveSandbox(pid, sb) {
    var all = getSandboxAll();
    all[pid] = sb;
    writeJson(STATE_KEY, all);
  }

  function resetSandbox(pid) {
    var all = getSandboxAll();
    delete all[pid];
    writeJson(STATE_KEY, all);
    var pubAll = readJson(PUB_KEY, {});
    delete pubAll[pid];
    writeJson(PUB_KEY, pubAll);
  }

  function checklistDef(gid) {
    function makeChecklist(id, name, rows) {
      var sections = [];
      for (var i = 0; i < rows.length; i++) {
        sections.push({
          title: rows[i].section,
          items: [{
            num: rows[i].num,
            topic: rows[i].section,
            text: rows[i].title,
            projectField: rows[i].projectField || "manuscript"
          }]
        });
      }
      return {
        id: id,
        name: name,
        items: rows,
        sections: sections
      };
    }
    var defs = {
      care: makeChecklist("care", "CARE 2013 Case Report Checklist", [
        { num: "1", section: "Title", title: "Title identifies diagnosis/intervention followed by case report", projectField: "manuscript" },
        { num: "4", section: "Introduction", title: "Clinical background explaining why this case is unique", projectField: "manuscript" },
        { num: "5", section: "Patient Information", title: "De-identified demographics, symptoms, and medical history", projectField: "manuscript" },
        { num: "7", section: "Timeline", title: "Important milestones organized chronologically", projectField: "manuscript" },
        { num: "11", section: "Discussion", title: "Strengths, limitations, and primary take-away lessons", projectField: "manuscript" },
        { num: "13", section: "Informed Consent", title: "Patient provided informed consent for publication", projectField: "manual" }
      ]),
      consort: makeChecklist("consort", "CONSORT 2010 Trial Checklist", [
        { num: "1a", section: "Title", title: "Identification as a randomized trial in the title", projectField: "manuscript" },
        { num: "2a", section: "Background", title: "Scientific background and explanation of rationale", projectField: "manuscript" },
        { num: "7a", section: "Sample Size", title: "How sample size was determined", projectField: "manuscript" },
        { num: "8a", section: "Randomisation", title: "Method used to generate the random allocation sequence", projectField: "manual" },
        { num: "17a", section: "Outcomes", title: "Primary outcome results, effect size, and precision", projectField: "manuscript" },
        { num: "23", section: "Registration", title: "Registration number and name of trial registry", projectField: "manual" }
      ]),
      strobe: makeChecklist("strobe", "STROBE Observational Checklist", [
        { num: "1a", section: "Title & Abstract", title: "Indicate the study design in title or abstract", projectField: "manuscript" },
        { num: "3", section: "Introduction", title: "State specific objectives and prespecified hypotheses", projectField: "manuscript" },
        { num: "4", section: "Study Design", title: "Present key elements of study design early in the paper", projectField: "manuscript" },
        { num: "10", section: "Study Size", title: "Explain how the study size was arrived at", projectField: "manuscript" },
        { num: "16", section: "Main Results", title: "Give unadjusted and adjusted estimates with 95% confidence intervals", projectField: "manuscript" },
        { num: "18", section: "Discussion", title: "Summarise key results with reference to study objectives", projectField: "manuscript" }
      ]),
      prisma2020: makeChecklist("prisma2020", "PRISMA 2020 Review Checklist", [
        { num: "1", section: "Title", title: "Identify the report as a systematic review", projectField: "manuscript" },
        { num: "3", section: "Introduction", title: "Describe the rationale for the review", projectField: "manuscript" },
        { num: "6", section: "Information Sources", title: "Specify all databases and dates searched", projectField: "search" },
        { num: "16", section: "Study Selection", title: "Describe numbers of studies screened and included", projectField: "prisma" },
        { num: "20", section: "Synthesis", title: "Present pooled results, confidence intervals, and heterogeneity", projectField: "manuscript" },
        { num: "24", section: "Discussion", title: "Provide a general interpretation of results and limitations", projectField: "manuscript" }
      ])
    };
    return defs[gid] || defs.strobe;
  }

  /* ---- 3. Seamless Sandbox API Wrapper for Tutorial Projects ------------- */

  var apiWrapped = false;
  SMD.installTutorialApi = installApiWrapper;
  function installApiWrapper() {
    if (apiWrapped || !SMD.api) return;
    var origReq = SMD.api.request;
    var origUp = SMD.api.upload;
    apiWrapped = true;

    SMD.api.upload = function (path, formData) {
      var m = String(path || "").match(/^\/v1\/projects\/(tut_[^/]+)\//);
      if (!m) return origUp(path, formData);
      return Promise.resolve({
        storageKey: "projects/" + m[1] + "/imports/tutorial_upload.txt",
        sha256: "tut0000",
        bytes: 512,
        pdf: { id: "pdf_" + m[1], filename: "tutorial-thesis.pdf" }
      });
    };

    SMD.api.request = function (method, path, body) {
      var meth = String(method || "GET").toUpperCase();
      var clean = String(path || "").split("?")[0];
      var mProj = clean.match(/^\/v1\/projects\/(tut_[^/]+)(\/.*)?$/);
      var mProto = clean.match(/^\/v1\/protocols\/(proto_tut_[^/]+)$/);
      var mChk = clean.match(/^\/v1\/checklists(?:\/([^/]+))?$/);
      var mRec = clean.match(/^\/v1\/records\/(tut_rec_[^/]+)\/decisions$/);
      var mArt = clean.match(/^\/v1\/artifacts\/(art_tut_[^/]+)\/result$/);
      var mExtAction = clean.match(/^\/v1\/extractions\/(ext_tut_[^/]+)\/(verify|promote)$/);

      /* Handle shared read endpoints when active project is a tutorial */
      var act = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
      if (act && act.tutorial) {
        if (mChk) {
          if (!mChk[1]) {
            return Promise.resolve({
              checklists: [checklistDef("care"), checklistDef("strobe"), checklistDef("consort"), checklistDef("prisma2020")]
            });
          }
          return Promise.resolve({ checklist: checklistDef(mChk[1]) });
        }
        if (clean === "/v1/extraction-templates") {
          return Promise.resolve({
            templates: [
              { id: "rct_binary", label: "RCT binary outcome", measures: ["RR", "OR", "RD"], fields: [
                { key: "events1", label: "Events (intervention)", type: "integer", required: true },
                { key: "n1", label: "N (intervention)", type: "integer", required: true },
                { key: "events2", label: "Events (control)", type: "integer", required: true },
                { key: "n2", label: "N (control)", type: "integer", required: true }
              ] },
              { id: "rct_continuous", label: "RCT continuous outcome", measures: ["MD", "SMD"], fields: [
                { key: "mean1", label: "Mean (intervention)", type: "number", required: true },
                { key: "sd1", label: "SD (intervention)", type: "number", required: true },
                { key: "n1", label: "N (intervention)", type: "integer", required: true },
                { key: "mean2", label: "Mean (control)", type: "number", required: true },
                { key: "sd2", label: "SD (control)", type: "number", required: true },
                { key: "n2", label: "N (control)", type: "integer", required: true }
              ] }
            ]
          });
        }
        if (clean === "/v1/rob-tools") {
          return Promise.resolve({
            tools: [{
              id: "rob2",
              name: "RoB 2",
              scale: "low / some_concerns / high",
              answers: ["Y", "PY", "PN", "N", "NI"],
              domains: [
                { key: "d1", label: "Bias arising from the randomization process", judgments: ["low", "some_concerns", "high"], signallingQuestions: [{ key: "1.1", text: "Was the allocation sequence random?" }] },
                { key: "d2", label: "Bias due to deviations from intended interventions", judgments: ["low", "some_concerns", "high"], signallingQuestions: [{ key: "2.1", text: "Were participants aware of assigned intervention?" }] },
                { key: "d3", label: "Bias due to missing outcome data", judgments: ["low", "some_concerns", "high"], signallingQuestions: [{ key: "3.1", text: "Were data for nearly all randomized participants available?" }] },
                { key: "d4", label: "Bias in measurement of the outcome", judgments: ["low", "some_concerns", "high"], signallingQuestions: [{ key: "4.1", text: "Was outcome measurement appropriate?" }] },
                { key: "d5", label: "Bias in selection of the reported result", judgments: ["low", "some_concerns", "high"], signallingQuestions: [{ key: "5.1", text: "Was analysis performed according to pre-specified plan?" }] }
              ]
            }]
          });
        }
        if (clean === "/v1/journals/match" && meth === "POST") {
          return Promise.resolve({
            matches: [
              { journal: { id: "ijmr", name: "Indian Journal of Medical Research", referenceStyle: "vancouver", wordLimits: { main: 3500, abstract: 250 } } },
              { journal: { id: "plos_one", name: "PLOS ONE", referenceStyle: "vancouver", wordLimits: { main: 5000, abstract: 300 } } },
              { journal: { id: "jama", name: "JAMA", referenceStyle: "vancouver", wordLimits: { main: 3500, abstract: 350 } } }
            ]
          });
        }
      }

      if (mArt) {
        return Promise.resolve({
          artifactId: mArt[1],
          filename: "Colditz_1994_BCG_Trial.pdf",
          pages: [
            { n: 1, words: [
              { t: "Results:", x: 40, y: 80, w: 60, h: 14 },
              { t: "Of 123 vaccinated individuals, 4 developed tuberculosis compared with 11 of 139 controls (Table 2).", x: 110, y: 80, w: 420, h: 14 }
            ] },
            { n: 2, words: [
              { t: "Randomization:", x: 40, y: 120, w: 90, h: 14 },
              { t: "Allocation was concealed using sequentially numbered envelopes (p = 0.04).", x: 140, y: 120, w: 400, h: 14 }
            ] }
          ]
        });
      }
      if (mExtAction) {
        return Promise.resolve({ extraction: { id: mExtAction[1], template: "rct_binary", version: 2, status: "verified", fields: {} } });
      }

      if (mProto) {
        var pidFromProto = mProto[1].replace(/^proto_/, "");
        var sbP = getSandbox(pidFromProto);
        return Promise.resolve({ protocol: sbP.protocol });
      }

      if (mRec) {
        var parts = mRec[1].split("_");
        var recPid = "tut_" + (parts[2] || "sr");
        var sbR = getSandbox(recPid);
        if (meth === "POST") {
          sbR.decisions[mRec[1]] = (body && body.decision) || "include";
          saveSandbox(recPid, sbR);
          return Promise.resolve({ decision: { id: "dec_" + mRec[1], decision: sbR.decisions[mRec[1]] } });
        }
        return Promise.resolve({ decisions: [] });
      }

      if (!mProj) {
        return origReq(method, path, body);
      }

      var pid = mProj[1];
      var sub = mProj[2] || "";
      var sb = getSandbox(pid);
      var ex = exampleByKey(sb.key) || EXAMPLES[0];

      /* Protocols */
      if (sub === "/protocols") {
        if (meth === "GET") {
          return Promise.resolve({ protocols: sb.protocol ? [sb.protocol] : [] });
        }
        if (meth === "POST") {
          var spec = ex.protocolSpec || { population: "Study population", intervention: "Intervention", comparison: "Comparator", outcome: "Primary outcome" };
          sb.protocol = {
            id: "proto_" + pid,
            projectId: pid,
            version: (sb.protocol ? sb.protocol.version + 1 : 1),
            status: "draft",
            createdTs: Date.now(),
            content: (body && body.content) || { pico: spec, outcomes: { primary: spec.outcome }, eligibility: ["Adults meeting criteria"], subgroups: [] }
          };
          saveSandbox(pid, sb);
          return Promise.resolve({ protocol: sb.protocol });
        }
      }

      /* Find studies (0 tokens, simulated pubmed/europe_pmc/crossref results for tutorial topic) */
      if (sub === "/find-studies" && meth === "POST") {
        var q = (body && body.q) || ex.shortTitle;
        return Promise.resolve({
          results: [
            {
              pmid: "8309034",
              doi: "10.1001/jama.1994.03510370074034",
              title: ex.fullTitle + " (Primary Reference)",
              authors: ["Aronson JD", "Colditz GA"],
              year: 2024,
              journal: ex.journal || "JAMA",
              abstract: "Controlled teaching demonstration evaluating " + q + " across canonical primary trials.",
              freeFullText: true,
              source: "pubmed",
              sources: ["pubmed", "europe_pmc", "crossref"]
            },
            {
              pmid: "29400012",
              doi: "10.1016/j.trial.2025.001",
              title: "Prospective Evaluation of " + ex.shortTitle,
              authors: ["Patel R", "Sharma K"],
              year: 2025,
              journal: "BMJ",
              abstract: "Cohort and trial validation supporting the primary clinical findings.",
              freeFullText: true,
              source: "europe_pmc",
              sources: ["europe_pmc"]
            },
            {
              pmid: "",
              doi: "10.5000/rmd." + ex.key,
              title: "Crossref Multicenter Registry Follow-Up: " + ex.shortTitle,
              authors: ["Kumar M", "Nair S"],
              year: 2026,
              journal: "NEJM",
              abstract: "Multicenter clinical registry confirming long-term durability and safety.",
              freeFullText: false,
              source: "crossref",
              sources: ["crossref"]
            }
          ]
        });
      }

      /* Searches & Records */
      if (sub === "/searches") {
        if (meth === "GET") return Promise.resolve({ searchRuns: sb.searchRuns, nextCursor: null });
        if (meth === "POST") {
          var run = { id: "srch_" + Date.now(), database: (body && body.database) || "pubmed", query: (body && body.query) || ex.shortTitle, resultCount: 24, createdTs: Date.now(), apiVersion: "tut-v1" };
          sb.searchRuns.unshift(run);
          saveSandbox(pid, sb);
          return Promise.resolve({ searchRun: run });
        }
      }
      if (sub === "/records") {
        if (meth === "GET") {
          return Promise.resolve({ records: sb.records, nextCursor: null });
        }
        if (meth === "POST") {
          var newRec = {
            id: "tut_rec_" + sb.key + "_" + (sb.records.length + 1),
            projectId: pid,
            source: (body && body.source) || "pubmed",
            externalId: (body && (body.pmid || body.doi)) || String(sb.records.length + 1),
            title: (body && body.title) || "Tutorial Study",
            authors: (body && body.authors) || ["Researcher A"],
            year: (body && body.year) || 2025,
            doi: (body && body.doi) || "",
            metadata: { journal: (body && body.journal) || "JAMA", abstract: (body && body.abstract) || "" },
            createdTs: Date.now()
          };
          sb.records.push(newRec);
          saveSandbox(pid, sb);
          return Promise.resolve({ record: newRec, duplicate: false });
        }
      }

      /* Screening, Conflicts, PRISMA, Extract, ROB, Data, Grade */
      if (sub === "/exclusion-reasons") {
        return Promise.resolve({ reasons: [{ code: "wrong_population", label: "Wrong population" }, { code: "wrong_design", label: "Wrong study design" }] });
      }
      if (sub === "/reports" || sub === "/dedup-groups") {
        return Promise.resolve({ reports: [], groups: [], nextCursor: null });
      }
      if (sub === "/dedup:run" && meth === "POST") {
        return Promise.resolve({ dedupRun: { groupsCreated: 1, duplicatesRemoved: 1, groupIds: ["ddg_1"] } });
      }
      if (sub === "/conflicts") return Promise.resolve({ conflicts: [] });
      if (sub === "/studies") {
        var tutStudies = (SMD.store && SMD.store.getStudies) ? SMD.store.getStudies(pid) : [];
        return Promise.resolve({ studies: tutStudies });
      }
      if (sub.indexOf("/extraction") >= 0) {
        var extObj = {
          id: "ext_tut_" + sb.key,
          projectId: pid,
          template: "rct_binary",
          version: sb.stepsDone.extract ? 1 : 0,
          artifactId: "art_tut_" + sb.key,
          fields: {
            events1: { value: 4, status: sb.stepsDone.extract ? "verified" : "unverified", locator: { page: 1, quote: "4 developed tuberculosis" }, quote: "4 developed tuberculosis" },
            n1: { value: 123, status: sb.stepsDone.extract ? "verified" : "unverified", locator: { page: 1, quote: "123 vaccinated individuals" }, quote: "123 vaccinated individuals" },
            events2: { value: 11, status: sb.stepsDone.extract ? "verified" : "unverified", locator: { page: 1, quote: "11 of 139 controls" }, quote: "11 of 139 controls" },
            n2: { value: 139, status: sb.stepsDone.extract ? "verified" : "unverified", locator: { page: 1, quote: "139 controls" }, quote: "139 controls" }
          }
        };
        if (meth === "PUT") {
          sb.stepsDone.extract = true;
          saveSandbox(pid, sb);
        }
        return Promise.resolve({ extraction: extObj });
      }
      if (sub.indexOf("/rob") >= 0) {
        if (meth === "POST") {
          sb.stepsDone.rob = true;
          saveSandbox(pid, sb);
        }
        return Promise.resolve({
          assessments: [],
          assessment: {
            tool: "rob2",
            self: sb.stepsDone.rob ? { submitted: true, overall: "low", domains: [{ key: "d1", judgment: "low", quote: "Concealed allocation", locator: { page: 2 } }] } : null,
            peer: { hidden: true }
          }
        });
      }
      if (sub === "/artifacts") {
        return Promise.resolve({ artifacts: [{ id: "art_tut_" + sb.key, filename: "Colditz_1994_BCG_Trial.pdf", status: "succeeded", pageCount: 2, createdTs: Date.now() }] });
      }
      if (sub === "/data-dictionary") {
        return Promise.resolve({ dictionary: { fields: [{ name: "events1", type: "integer" }, { name: "total1", type: "integer" }, { name: "events2", type: "integer" }, { name: "total2", type: "integer" }] } });
      }
      if (sub === "/prisma") {
        var recsCount = Math.max(sb.records.length, 24);
        var incCount = (SMD.store && SMD.store.getStudies) ? Math.max((SMD.store.getStudies(pid) || []).length, 4) : 4;
        return Promise.resolve({
          prisma: {
            recordsIdentified: recsCount,
            recordsFromDatabases: recsCount,
            recordsFromOtherSources: 0,
            recordsDuplicatesRemoved: 4,
            recordsScreened: recsCount - 4,
            recordsExcluded: Math.max(0, recsCount - 4 - incCount),
            reportsSought: incCount,
            reportsNotRetrieved: 0,
            reportsAssessed: incCount,
            reportsExcluded: 0,
            studiesIncluded: incCount,
            conflictsOpen: 0,
            excludedByReason: []
          }
        });
      }
      if (sub === "/pdfs" || sub === "/data-imports" || sub === "/grade") {
        return Promise.resolve({ items: [], pdfs: [], imports: [], grades: [] });
      }
      if (sub === "/ai-draft" && meth === "POST") {
        if (body && body.task === "publication_consent") {
          var inp = body.input || {};
          var reqLang = String(inp.language || "English").replace(/^\s+|\s+$/g, "") || "English";
          var hasImg = inp.includesImages !== false;
          var journal = String(inp.journalName || "").replace(/^\s+|\s+$/g, "");
          var consentTitle = ex.fullTitle || ex.shortTitle || "Clinical Case Report";
          var pcMod = SMD.screens && SMD.screens.pubconsent;
          var engDraft = (pcMod && typeof pcMod.defaultConsentEnglish === "function")
            ? pcMod.defaultConsentEnglish(consentTitle, hasImg)
            : ("PATIENT CONSENT FOR PUBLICATION\n\nTitle of Case Report: " + consentTitle + "\n\n1. What will be published: I consent to the publication of details about my medical case, clinical history, and " + (hasImg ? "clinical photographs/images" : "relevant diagnostic images") + " in a medical journal.");
          if (journal) {
            engDraft = engDraft.replace("check the journal's instructions.", "check " + journal + "'s instructions.");
          }
          var isEng = (pcMod && typeof pcMod.langCodeFor === "function")
            ? (pcMod.langCodeFor(reqLang) === "en")
            : (/^(en|english)$/i.test(reqLang));
          var langName = (pcMod && typeof pcMod.langNameFor === "function") ? pcMod.langNameFor(reqLang) : reqLang;
          var langCode = (pcMod && typeof pcMod.langCodeFor === "function") ? pcMod.langCodeFor(reqLang) : (isEng ? "en" : "en");
          var localDraft = "";
          if (!isEng) {
            localDraft = "Demo " + langName + " publication consent for tutorial (" + consentTitle + ").\n\nIn a real project, the translation comes from MaiK in " + langName + ". You can edit or paste your " + langName + " consent text directly in this box.";
          }
          return Promise.resolve({
            draft: {
              english: engDraft,
              local: localDraft,
              language: langCode,
              languageName: langName
            },
            model: "tutorial-demo",
            costInr: 0
          });
        }
        if (body && body.task === "thesis_to_paper") {
          var thStore = readJson("smd_rmd_thesis_v1", {});
          var thEntry = (thStore && thStore[pid]) || {};
          if (thEntry.ownUpload || (thEntry.pages && thEntry.pages.length && !thEntry.isTutorialSample)) {
            return Promise.reject({
              code: "tutorial_own_thesis",
              message: "Tutorial drafts are practice only. Start a real project with this thesis so Ask MaiK drafts from your document."
            });
          }
          var sampleSecs = ex.manuscriptSections ? JSON.parse(JSON.stringify(ex.manuscriptSections)) : [];
          return Promise.resolve({
            draft: {
              paperType: "cross_sectional",
              checklist: "strobe",
              sections: sampleSecs,
              tables: [
                { id: "Table 7", caption: "Table 7: Predictors of Diabetic Retinopathy (n = 120)", reason: "Reports primary multivariable predictors and HbA1c association." }
              ],
              references: [
                { citation: "Colditz GA et al. Efficacy of BCG / Observational Methods. JAMA 1994.", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" }
              ]
            },
            model: "tutorial-demo",
            costInr: 0
          });
        }
        if (body && (body.task === "manuscript_draft" || body.task === "manuscript_expand")) {
          var mInp = (body && body.input) || {};
          var secFilter = mInp.sectionId ? String(mInp.sectionId).toLowerCase() : "";
          var baseSecs = ex.manuscriptSections ? JSON.parse(JSON.stringify(ex.manuscriptSections)) : [];
          var outSecs = [];
          for (var msi = 0; msi < baseSecs.length; msi++) {
            var bs = baseSecs[msi];
            if (!bs || !bs.id) continue;
            if (body.task === "manuscript_expand" && bs.id !== "introduction" && bs.id !== "discussion" && bs.id !== "methods" && bs.id !== "results") continue;
            if (secFilter && String(bs.id).toLowerCase() !== secFilter) continue;
            outSecs.push(bs);
          }
          if (!outSecs.length && secFilter) {
            outSecs.push({
              id: secFilter,
              heading: secFilter.charAt(0).toUpperCase() + secFilter.slice(1),
              level: 1,
              text: "Practice tutorial draft for the " + secFilter + " section of " + (ex.fullTitle || ex.shortTitle) + ". In a real project, Ask MaiK expands this section using your protocol, master chart, and verified PubMed citations."
            });
          }
          var tutRefs = (sb.manuscript && Array.isArray(sb.manuscript.references) && sb.manuscript.references.length)
            ? JSON.parse(JSON.stringify(sb.manuscript.references))
            : [{ key: "colditz1994", title: "Colditz GA et al. JAMA 1994", citation: "Colditz GA et al. Efficacy of BCG / Observational Methods. JAMA. 1994;271(9):698-702.", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" }];
          if (sb.manuscript && Array.isArray(sb.manuscript.sections)) {
            for (var osi = 0; osi < outSecs.length; osi++) {
              var foundMs = false;
              for (var emi = 0; emi < sb.manuscript.sections.length; emi++) {
                if (sb.manuscript.sections[emi] && sb.manuscript.sections[emi].id === outSecs[osi].id) {
                  sb.manuscript.sections[emi].text = outSecs[osi].text;
                  foundMs = true;
                  break;
                }
              }
              if (!foundMs) sb.manuscript.sections.push(outSecs[osi]);
            }
            sb.manuscript.references = tutRefs;
            saveSandbox(pid, sb);
          }
          return Promise.resolve({
            draft: {
              title: ex.fullTitle || ex.shortTitle,
              paperType: ex.key,
              checklist: ex.checklistId || "strobe",
              sections: outSecs,
              keywords: [ex.specialty || "Clinical Medicine", ex.label || "Clinical Study", ex.checklistLabel || "STROBE"],
              references: tutRefs
            },
            model: "tutorial-demo",
            costInr: 0
          });
        }
        if (body && body.task === "case_report_draft") {
          var crSecs = {
            title: ex.fullTitle || ex.shortTitle,
            keywords: [ex.specialty || "General Medicine", ex.label || "Case Report", "CARE Guideline"],
            abstract: "",
            introduction: "",
            casePresentation: "",
            timeline: "",
            discussion: "",
            conclusion: "",
            patientPerspective: "",
            learningPoints: [
              "Tutorial practice draft follows CARE reporting sequence from clinical presentation to follow-up.",
              "Start a real project to draft directly from your de-identified patient case notes."
            ]
          };
          var crList = ex.manuscriptSections || [];
          for (var cri = 0; cri < crList.length; cri++) {
            var cs = crList[cri];
            if (cs && cs.id && typeof cs.text === "string" && Object.prototype.hasOwnProperty.call(crSecs, cs.id)) {
              crSecs[cs.id] = cs.text;
            }
          }
          return Promise.resolve({
            draft: { sections: crSecs },
            model: "tutorial-demo",
            costInr: 0
          });
        }
        if (body && body.task === "polish") {
          var pIn = (body && body.input) || {};
          var rawTxt = String(pIn.text || "").trim();
          return Promise.resolve({
            draft: { polished: rawTxt, summary: "Tutorial wording check completed." },
            polished: rawTxt,
            model: "tutorial-demo",
            costInr: 0
          });
        }
        if (body && body.task === "humanize") {
          var hIn = (body && body.input) || {};
          var hTxt = String(hIn.text || "").trim();
          return Promise.resolve({
            draft: { text: hTxt, paragraphs: [{ original: hTxt, humanized: hTxt, changed: false }] },
            model: "tutorial-demo",
            costInr: 0
          });
        }
        return Promise.resolve({ draft: {}, model: "tutorial-demo", costInr: 0 });
      }

      /* Background Jobs (keep tutorials clean and never stuck in Queued state) */
      if (sub.indexOf("/jobs/quote") === 0) {
        return Promise.resolve({ quoteMt: 0, quoteInr: 0, expectedMinMt: 0, expectedMaxMt: 0 });
      }
      if (sub === "/jobs" || sub.indexOf("/jobs?") === 0) {
        if (meth === "GET") return Promise.resolve({ jobs: [] });
        return Promise.reject({ code: "tutorial_demo", message: "Use Quick draft (Ask MaiK) for practice in tutorial mode." });
      }

      /* Manuscript */
      if (sub === "/manuscript") {
        return Promise.resolve({ manuscript: sb.manuscript });
      }
      if (sub === "/manuscript/versions") {
        return Promise.resolve({ versions: [{ version: sb.manuscript.version, createdTs: Date.now() }] });
      }
      if (sub.indexOf("/manuscript/sections/") === 0 && meth === "PUT") {
        var sid = sub.replace("/manuscript/sections/", "");
        var sec = null;
        for (var i = 0; i < sb.manuscript.sections.length; i++) {
          if (sb.manuscript.sections[i].id === sid) { sec = sb.manuscript.sections[i]; break; }
        }
        if (sec && body && body.text !== undefined) sec.text = body.text;
        saveSandbox(pid, sb);
        return Promise.resolve({ section: sec, version: sb.manuscript.version, tokens: sb.manuscript.tokens });
      }
      if (sub === "/manuscript/approval/approve" && meth === "POST") {
        sb.manuscript.status = "approved";
        sb.manuscript.approval = { status: "approved", approvedAt: Date.now() };
        saveSandbox(pid, sb);
        return Promise.resolve({ manuscript: sb.manuscript });
      }
      if (sub === "/manuscript/lock" && meth === "POST") {
        sb.manuscript.status = "locked";
        saveSandbox(pid, sb);
        return Promise.resolve({ manuscript: sb.manuscript });
      }
      if (sub === "/manuscript/export" && meth === "POST") {
        return Promise.resolve({ ok: true, filename: "tutorial-manuscript.docx" });
      }

      /* Checklists & Snapshot */
      if (sub === "/checklist-snapshot") {
        var chkList = checklistDef(ex.checklistId || "strobe");
        var manualMap = sb.manualChecklist || {};
        var manualCount = Object.keys(manualMap).length;
        var msTitle = (sb.manuscript && sb.manuscript.title) || ex.fullTitle;
        var msSecs = [];
        for (var si = 0; si < (sb.manuscript.sections || []).length; si++) {
          if (sb.manuscript.sections[si] && sb.manuscript.sections[si].text) {
            msSecs.push(sb.manuscript.sections[si]);
          }
        }
        var recsCount = Math.max(sb.records.length, 24);
        var incCount = (SMD.store && SMD.store.getStudies) ? Math.max((SMD.store.getStudies(pid) || []).length, 4) : 4;
        return Promise.resolve({
          snapshot: {
            type: ex.checklistId || "strobe",
            title: msTitle,
            projectTitle: msTitle,
            manual: manualMap,
            searches: sb.searchRuns || [],
            manuscript: {
              title: msTitle,
              status: sb.manuscript.status,
              approval: sb.manuscript.approval,
              sections: msSecs
            },
            prisma: {
              recordsIdentified: recsCount,
              recordsScreened: recsCount - 4,
              recordsExcluded: Math.max(0, recsCount - 4 - incCount),
              reportsSought: incCount,
              reportsAssessed: incCount,
              reportsExcluded: 0,
              studiesIncluded: incCount
            },
            completeHint: manualCount >= chkList.items.length
          },
          completionPct: Math.min(100, Math.round((manualCount / Math.max(1, chkList.items.length)) * 100))
        });
      }
      if (sub.indexOf("/checklist-manual/") === 0) {
        if (meth === "GET") return Promise.resolve({ entries: sb.manualChecklist || {} });
        if (meth === "PUT") {
          if (body && body.num) sb.manualChecklist[body.num] = body.text || "Covered in tutorial manuscript";
          saveSandbox(pid, sb);
          return Promise.resolve({ entries: sb.manualChecklist });
        }
      }

      /* Format checks */
      if (sub === "/format-check") {
        var allReady = sb.manuscript.status === "approved" || sb.manuscript.status === "locked";
        var chkItems = checklistDef(ex.checklistId || "strobe").items;
        var chkComplete = Object.keys(sb.manualChecklist || {}).length >= chkItems.length;
        return Promise.resolve({
          checks: [
            { check: "title_length", status: "pass", detail: "Title length verified for " + (ex.journal || "JAMA") },
            { check: "required_sections", status: allReady ? "pass" : "warn", detail: allReady ? "All required manuscript sections finalized" : "Draft and approve sections in Manuscript", sectionId: ex.manuscriptSections[0].id },
            { check: "declarations", status: "pass", detail: "Ethics, funding, conflicts, and data availability prepared" },
            { check: "reporting_checklist", status: chkComplete ? "pass" : "warn", detail: chkComplete ? ex.checklistLabel + " checklist 100% complete" : "Complete " + ex.checklistLabel + " checklist items", sectionId: "checklist" }
          ]
        });
      }

      return Promise.resolve({});
    };
  }

  /* ---- 4. Launching & Resetting Tutorials ------------------------------- */

  function startTutorial(key, opts) {
    installApiWrapper();
    var ex = exampleByKey(key) || EXAMPLES[0];
    var pid = "tut_" + ex.key;
    var store = SMD.store;
    if (!store) return null;

    if (!opts || opts.reset !== false) {
      resetSandbox(pid);
      if (G.RMDStore && typeof G.RMDStore.clearProject === "function") {
        try { G.RMDStore.clearProject(pid); } catch (e) {}
      }
      try {
        G.localStorage.removeItem("smd_rmd_casefile_" + pid);
        G.localStorage.removeItem("smd_rmd_mc_tutorial_" + pid);
        G.localStorage.removeItem("smd_rmd_masterchart_v1");
        G.localStorage.removeItem("smd_research_plan_" + pid);
        var thAll = readJson("smd_rmd_thesis_v1", {});
        delete thAll[pid];
        writeJson("smd_rmd_thesis_v1", thAll);
        var docAll = readJson("smd_rmd_doc_v1", {});
        delete docAll[pid];
        writeJson("smd_rmd_doc_v1", docAll);
        var manAll = readJson("smd_rmd_manuscript_local_v1", {});
        delete manAll[pid];
        writeJson("smd_rmd_manuscript_local_v1", manAll);
      } catch (e) {}
    }

    if (SMD.setPreferredChecklist && ex.checklistId) {
      SMD.setPreferredChecklist(pid, ex.checklistId);
    }

    var state = store.getState();
    var now = Date.now();
    var proj = {
      id: pid,
      serverId: pid,
      practice: false,
      tutorial: true,
      tutorialKey: ex.key,
      title: "[Tutorial] " + ex.shortTitle,
      discipline: "medicine",
      specialty: ex.specialty,
      studyType: ex.studyType,
      targetJournal: ex.journal,
      researchQuestion: ex.researchQuestion,
      role: "owner",
      createdAt: now,
      updatedAt: now
    };

    var replaced = false;
    for (var i = 0; i < state.projects.length; i++) {
      if (state.projects[i].id === pid) {
        state.projects[i] = proj;
        replaced = true;
        break;
      }
    }
    if (!replaced) state.projects.unshift(proj);
    state.studies[pid] = [];
    state.runs[pid] = [];
    store.setActiveProject(pid);

    getSandbox(pid);

    var first = (SMD.journeyFor ? SMD.journeyFor(proj)[0] : ex.firstScreen) || ex.firstScreen;
    if (SMD.navigate) SMD.navigate(first, { projectId: pid });
    return proj;
  }

  /* ---- 5. Step-by-Step Coach Guides & Auto-Fill Actions ------------------ */

  function setInput(el, val) {
    if (!el) return;
    el.value = val;
    try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
    try { el.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
  }

  function stepGuide(screenName, proj) {
    var key = (proj && proj.tutorialKey) || keyForStudyType(proj && proj.studyType);
    var ex = exampleByKey(key) || EXAMPLES[0];

    var guides = {
      casefile: {
        ask: "Ask yourself: enter patient age (e.g. 42), sex, presenting complaint, diagnosis, and treatment, then click Save case file, OR click Enter & Show Me.",
        why: "CARE guidelines require chronological patient findings before writing.",
        sel: '#rmdCfAge, [data-rmd-cf="save"]',
        autoDo: function (body) {
          var firstCf = (ex.casefiles && ex.casefiles[0]) || {};
          setInput(body.querySelector("#rmdCfAge"), firstCf.age || "42");
          setInput(body.querySelector('[data-rmd-cf-field="sex"]'), firstCf.sex || "Female");
          setInput(body.querySelector('[data-rmd-cf-field="presenting"]'), firstCf.presenting || "Presenting complaint");
          setInput(body.querySelector('[data-rmd-cf-field="diagnosis"]'), firstCf.diagnosis || "Confirmed diagnosis");
          setInput(body.querySelector('[data-rmd-cf-field="treatment"]'), firstCf.treatment || "Standard management");
          setInput(body.querySelector('[data-rmd-cf-field="outcome"]'), firstCf.outcome || "Recovered");
          setInput(body.querySelector('[data-rmd-cf-field="unusual"]'), firstCf.unusual || "Rare clinical lesson");
          if (ex.casefiles && ex.casefiles.length > 1 && G.RMDStore && G.RMDStore.put) {
            for (var ci = 0; ci < ex.casefiles.length; ci++) {
              try { G.RMDStore.put(proj.id, "casefile", ex.casefiles[ci].id, ex.casefiles[ci]); } catch (e) {}
            }
          }
          var saveBtn = body.querySelector('[data-rmd-cf="save"]');
          if (saveBtn) saveBtn.click();
          return "Saved on this phone.";
        }
      },
      novelty: {
        ask: "Type keywords into the Prior Cases search box and click Search to check novelty, OR click Enter & Show Me.",
        why: "Checking published cases confirms whether your case adds new clinical evidence.",
        sel: '#rmdNvQuery, [data-rmd-nv="search"]',
        autoDo: function (body) {
          var q = body.querySelector("#rmdNvQuery");
          setInput(q, ex.shortTitle);
          var btn = body.querySelector('[data-rmd-nv="search"]');
          if (btn) btn.click();
          return "Literature checked.";
        }
      },
      iec: {
        ask: "Select Ethics Committee status, add your IEC reference and approval date, OR click Enter & Show Me.",
        why: "Journals reject human research or case series without documented ethics oversight or exemption.",
        sel: '#rmdIecStatus, #rmdIecRef',
        autoDo: function (body) {
          var chks = body.querySelectorAll("[data-rmd-iec-packet]");
          for (var i = 0; i < chks.length; i++) {
            if (!chks[i].checked) { chks[i].checked = true; chks[i].dispatchEvent(new Event("change", { bubbles: true })); }
          }
          setInput(body.querySelector("#rmdIecStatus"), key === "case" ? "waiver" : "approved");
          setInput(body.querySelector("#rmdIecRef"), "EXAMPLE-IEC/PRACTICE/001");
          setInput(body.querySelector("#rmdIecDate"), nowIsoDate());
          return "Recorded Ethics committee clearance (" + (key === "case" ? "Case report waiver" : "IEC approved") + ").";
        }
      },
      pubconsent: {
        ask: "Select consent language, tick confirmation, and save patient publication consent, OR click Enter & Show Me.",
        why: "Written patient permission for de-identified clinical publication is mandatory under CARE.",
        sel: '[data-rmd="save-manual-consent"], #rmd-manual-local-check',
        autoDo: function (body) {
          var tab = body.querySelector('[data-rmd="tab-manual"]');
          if (tab) tab.click();
          var chk = body.querySelector("#rmd-manual-local-check");
          if (chk && !chk.checked) { chk.checked = true; chk.dispatchEvent(new Event("change", { bubbles: true })); }
          var btn = body.querySelector('[data-rmd="save-manual-consent"]');
          if (btn) btn.click();
          return "Patient consent for de-identified publication documented locally.";
        }
      },
      images: {
        ask: "Tick every de-identification safety check confirming no patient names, MRNs, or faces show, OR click Enter & Show Me.",
        why: "Protecting patient privacy prevents HIPAA/DPDP breaches before upload.",
        sel: '[data-rmd-img-check]',
        autoDo: function (body) {
          var chks = body.querySelectorAll("[data-rmd-img-check]");
          for (var i = 0; i < chks.length; i++) {
            if (!chks[i].checked) { chks[i].checked = true; chks[i].dispatchEvent(new Event("change", { bubbles: true })); }
          }
          return "Confirmed image de-identification safety checks.";
        }
      },
      plan: {
        ask: "Pick the study aim matching " + ex.label + ", review the sample size calculation, and click Save plan, OR click Enter & Show Me.",
        why: "A statistically powered sample size prevents underpowered inconclusive findings.",
        sel: '#rmd_ss_aim, [data-rmd="plan-save"]',
        autoDo: function (body) {
          var targetAim = key === "case-control" ? "case_control"
            : (key === "cohort" ? "time_to_event"
            : (key === "trial" ? "two_proportions"
            : (key === "masterchart" ? "two_means" : "single_proportion")));
          var aimSel = body.querySelector("#rmd_ss_aim");
          if (aimSel) {
            aimSel.value = targetAim;
            try { aimSel.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
          }
          setTimeout(function () {
            var b2 = D.querySelector("#rmdScreenBody");
            var saveBtn = b2 ? b2.querySelector('[data-rmd="plan-save"]') : null;
            if (saveBtn) saveBtn.click();
          }, 80);
          return "Calculated sample size for " + ex.label + " and saved the study plan.";
        }
      },
      protocol: {
        ask: "Fill Population, Intervention, Comparison, and Outcome (PICO), then save the protocol, OR click Enter & Show Me.",
        why: "Pre-specifying PICO locks your research question before results bias decisions.",
        sel: '[data-rmd-pico="population"], [data-rmd="proto-create"], [data-rmd="proto-save"]',
        autoDo: function (body) {
          var spec = ex.protocolSpec || { population: "Adult patients", intervention: "Intervention arm", comparison: "Control arm", outcome: "Primary clinical outcome" };
          var createBtn = body.querySelector('[data-rmd="proto-create"]');
          if (createBtn) {
            createBtn.click();
            setTimeout(function () {
              var b2 = D.querySelector("#rmdScreenBody");
              if (!b2) return;
              setInput(b2.querySelector('[data-rmd-pico="population"]'), spec.population);
              setInput(b2.querySelector('[data-rmd-pico="intervention"]'), spec.intervention);
              setInput(b2.querySelector('[data-rmd-pico="comparison"]'), spec.comparison);
              setInput(b2.querySelector('[data-rmd-pico="outcome"]'), spec.outcome);
              setInput(b2.querySelector('[data-rmd-out="primary"]'), spec.outcome);
              var sBtn = b2.querySelector('[data-rmd="proto-save"]');
              if (sBtn) sBtn.click();
            }, 120);
          } else {
            setInput(body.querySelector('[data-rmd-pico="population"]'), spec.population);
            setInput(body.querySelector('[data-rmd-pico="intervention"]'), spec.intervention);
            setInput(body.querySelector('[data-rmd-pico="comparison"]'), spec.comparison);
            setInput(body.querySelector('[data-rmd-pico="outcome"]'), spec.outcome);
            setInput(body.querySelector('[data-rmd-out="primary"]'), spec.outcome);
            var sBtn = body.querySelector('[data-rmd="proto-save"]');
            if (sBtn) sBtn.click();
          }
          return "Filled PICO protocol fields and saved Protocol v1.";
        }
      },
      ctri: {
        ask: "Select Registered, type your CTRI ID and registration date, and click Save, OR click Enter & Show Me.",
        why: "ICJME journals reject clinical trials unless prospectively registered before the first patient.",
        sel: '#rmd-ctri-status, #rmd-ctri-number, [data-rmd="ctri-save"]',
        autoDo: function (body) {
          setInput(body.querySelector("#rmd-ctri-status"), "registered");
          setInput(body.querySelector("#rmd-ctri-number"), "CTRI/2026/11/098412");
          setInput(body.querySelector("#rmd-ctri-date"), nowIsoDate());
          var btn = body.querySelector('[data-rmd="ctri-save"]');
          if (btn) btn.click();
          return "Trial registration details saved and compliance statement generated.";
        }
      },
      randomise: {
        ask: "Enter arms, block size, and total N, then click Generate list and Save blinding, OR click Enter & Show Me.",
        why: "Concealed randomisation prevents selection bias.",
        sel: '[data-rmd="generate-random-list"], [data-rmd="save-blinding"]',
        autoDo: function (body) {
          setInput(body.querySelector("#rmd-rand-arms"), "Hydrocolloid, Silver Sulfadiazine");
          setInput(body.querySelector("#rmd-rand-n"), "40");
          setInput(body.querySelector("#rmd-rand-blocks"), "4");
          var gBtn = body.querySelector('[data-rmd="generate-random-list"]');
          if (gBtn) gBtn.click();
          var bBtn = body.querySelector('[data-rmd="save-blinding"]');
          if (bBtn) bBtn.click();
          return "Generated 1:1 permuted-block allocation list and saved blinding plan on-device.";
        }
      },
      masterchart: {
        ask: "Load the built-in sample dataset, verify identifiers & column types, pick an analysis, and click Run on your device, OR click Enter & Show Me to run the full stats walkthrough.",
        why: "All statistical tests run locally inside your device so patient rows never leave your phone.",
        sel: '[data-rmd-mc="sample"], [data-rmd-mc="continue-identifiers"], [data-rmd-mc="continue-columns"], [data-rmd-mc-choice], [data-rmd-mc="run"]',
        autoDo: function (body) {
          function pickMcChoiceAndRun() {
            var bNow = D.querySelector("#rmdScreenBody");
            if (!bNow) return;
            var wantChoice = key === "case-series" ? "describe"
              : (key === "case-control" ? "logistic"
              : (key === "cohort" ? "table1"
              : (key === "trial" ? "compare" : "table1")));
            var cBtn = bNow.querySelector('[data-rmd-mc-choice="' + wantChoice + '"]') || bNow.querySelector('[data-rmd-mc-choice="table1"]');
            if (cBtn) {
              cBtn.click();
              setTimeout(function () {
                var bForm = D.querySelector("#rmdScreenBody");
                if (!bForm) return;
                var chks = bForm.querySelectorAll(".rmd-mc-check-input");
                var checkedCount = 0;
                for (var ci = 0; ci < chks.length && checkedCount < 3; ci++) {
                  if (!chks[ci].checked) {
                    chks[ci].checked = true;
                    try { chks[ci].dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
                    checkedCount++;
                  }
                }
                var runBtn = bForm.querySelector('[data-rmd-mc="run"]');
                if (runBtn) runBtn.click();
              }, 80);
            }
          }
          if (body.querySelector('[data-rmd-mc="run"]')) {
            var rChks = body.querySelectorAll(".rmd-mc-check-input");
            for (var ri = 0; ri < rChks.length && ri < 3; ri++) {
              if (!rChks[ri].checked) { rChks[ri].checked = true; try { rChks[ri].dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {} }
            }
            body.querySelector('[data-rmd-mc="run"]').click();
            return "Ran on-device biostatistics on your master chart.";
          }
          if (body.querySelector('[data-rmd-mc="sample"]')) {
            body.querySelector('[data-rmd-mc="sample"]').click();
            setTimeout(function () {
              var bId = D.querySelector('#rmdScreenBody [data-rmd-mc="continue-identifiers"]');
              if (bId) bId.click();
              setTimeout(function () {
                var bCol = D.querySelector('#rmdScreenBody [data-rmd-mc="continue-columns"]');
                if (bCol) bCol.click();
                setTimeout(pickMcChoiceAndRun, 80);
              }, 80);
            }, 80);
            return "Loaded 200-patient synthetic master chart, quarantined Name/Mobile PHI, and ran statistical analysis on-device.";
          }
          var stepBtns = ['[data-rmd-mc="continue-identifiers"]', '[data-rmd-mc="continue-columns"]'];
          for (var i = 0; i < stepBtns.length; i++) {
            var b = body.querySelector(stepBtns[i]);
            if (b) { b.click(); setTimeout(pickMcChoiceAndRun, 80); return "Confirmed column checks and prepared analysis."; }
          }
          pickMcChoiceAndRun();
          return "Selected statistical test and computed results on-device.";
        }
      },
      studies: {
        ask: "Click Add manually or Find and add studies, OR click Enter & Show Me to add 4 verified BCG trials.",
        why: "Verified outcome numbers feed directly into the pooled forest plot.",
        sel: '[data-rmd="add-study"], [data-rmd="find-studies"]',
        autoDo: function () {
          var list = ex.studiesSeed || EXAMPLES[5].studiesSeed;
          if (SMD.store && SMD.store.createStudy && SMD.store.getStudies(proj.id).length === 0) {
            for (var i = 0; i < list.length; i++) {
              SMD.store.createStudy(proj.id, list[i]);
            }
          }
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Added " + list.length + " verified clinical trials into your Studies table.";
        }
      },
      search: {
        ask: "Type a plain topic in Quick Search and click Search All Databases, OR click Enter & Show Me.",
        why: "Searching PubMed, Europe PMC, and Crossref in one box prevents missed evidence.",
        sel: '#rmd_topic_q, [data-rmd="topic-search"]',
        autoDo: function (body) {
          setInput(body.querySelector("#rmd_topic_q"), ex.shortTitle);
          var btn = body.querySelector('[data-rmd="topic-search"]');
          if (btn) btn.click();
          setTimeout(function () {
            var addAll = D.querySelector('[data-rmd="topic-add-all"]');
            if (addAll) addAll.click();
          }, 220);
          return "Searched all 3 live online databases and queued papers directly into Screening.";
        }
      },
      screening: {
        ask: "Vote Include or Exclude on titles/abstracts, or click Enter & Show Me.",
        why: "Documented screening generates an auditable PRISMA flow diagram.",
        sel: '[data-rmd-vote="include"], [data-rmd="to-search"]',
        autoDo: function (body) {
          var v = body.querySelector('[data-rmd-vote="include"]');
          if (v) { v.click(); return "Recorded inclusion decision in Screening."; }
          var sb2 = getSandbox(proj.id);
          if (!sb2.records.length) {
            sb2.records.push({
              id: "tut_rec_" + sb2.key + "_1", projectId: proj.id, source: "pubmed", externalId: "8309034",
              title: ex.fullTitle, authors: ["Colditz GA"], year: 1994, doi: "10.1001/jama.1994.03510370074034",
              metadata: { journal: "JAMA", abstract: "Controlled BCG vaccine trial showing significant protection against tuberculosis." }, createdTs: Date.now()
            });
            saveSandbox(proj.id, sb2);
            if (SMD.refreshScreen) SMD.refreshScreen();
          }
          return "Loaded study record into Screening queue (tap again to cast vote).";
        }
      },
      extract: {
        ask: "Verify the extracted event counts (4/123 vs 11/139) with their quote from the paper, or click Enter & Show Me.",
        why: "Attesting every extracted number with a verbatim PDF quote prevents data-entry errors in meta-analysis.",
        sel: '[data-rmd="extract-verify-all"], [data-rmd="extract-save"]',
        autoDo: function () {
          var sb2 = getSandbox(proj.id);
          sb2.stepsDone.extract = true;
          saveSandbox(proj.id, sb2);
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Verified extracted 2x2 trial counts with quotes from the papers.";
        }
      },
      rob: {
        ask: "Rate each RoB 2 bias domain (Randomization, Deviations, Missing Data, Measurement, Selection), or click Enter & Show Me.",
        why: "Study quality ratings feed directly into sensitivity analyses and GRADE certainty ratings.",
        sel: '[data-rmd="rob-submit"]',
        autoDo: function () {
          var sb2 = getSandbox(proj.id);
          sb2.stepsDone.rob = true;
          saveSandbox(proj.id, sb2);
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Recorded low risk of bias judgment across RoB 2 domains.";
        }
      },
      run: {
        ask: "Inspect your verified studies and click Run Meta-Analysis to compute the pooled Risk Ratio & forest plot, or click Enter & Show Me.",
        why: "Statistical pooling computes the weighted overall effect, confidence interval, and heterogeneity I2.",
        sel: '[data-rmd="calculate"]',
        autoDo: function (body) {
          var list = ex.studiesSeed || EXAMPLES[5].studiesSeed;
          if (SMD.store && SMD.store.createStudy && SMD.store.getStudies(proj.id).length === 0) {
            for (var i = 0; i < list.length; i++) SMD.store.createStudy(proj.id, list[i]);
          }
          if (SMD.store && SMD.store.getRuns) {
            try {
              var srData = buildSrRunData(proj.id, ex);
              if (srData && srData.result) {
                var poolRes = srData.result;
                if (SMD.store.getRuns(proj.id).length === 0 && SMD.store.saveRun) {
                  SMD.store.saveRun(proj.id, {
                    id: "tut_run_1",
                    projectId: proj.id,
                    measure: "RR",
                    model: "random_dl",
                    manifest: { measure: "RR", model: "random_dl", test: "wald", level: 0.95, inputs: srData.studies },
                    result: poolRes,
                    createdAt: Date.now()
                  });
                }
                var sbRun = getSandbox(proj.id);
                if (sbRun && sbRun.manuscript) {
                  sbRun.manuscript.tokens = tokensFromPoolResult("tut_run_1", "RR", poolRes);
                  saveSandbox(proj.id, sbRun);
                }
              }
            } catch (e) {}
          }
          if (SMD.refreshScreen) SMD.refreshScreen();
          var calc = body.querySelector('[data-rmd="calculate"]');
          if (calc) calc.click();
          return "Pooled studies mathematically and generated forest plot.";
        }
      },
      grade: {
        ask: "Review certainty of evidence domains and open Summary of Findings, or click Enter & Show Me.",
        why: "GRADE rates how confident readers can be in each pooled effect estimate.",
        sel: '[data-rmd-grade-view="sof"]',
        autoDo: function (body) {
          var sof = body.querySelector('[data-rmd-grade-view="sof"]');
          if (sof) sof.click();
          return "Opened GRADE Summary of Findings evidence profile.";
        }
      },
      thesis: {
        ask: "Upload your thesis PDF or click Enter & Show Me to load our sample MD Ophthalmology thesis.",
        why: "ResearchMD keeps thesis figures anchored to exact page numbers so zero hallucinations enter your paper.",
        sel: '#rmdThesisFile',
        autoDo: function () {
          var thAll = readJson("smd_rmd_thesis_v1", {});
          thAll[proj.id] = {
            filename: "MD_Ophthalmology_Thesis_Diabetic_Retinopathy.pdf",
            isTutorialSample: true,
            ownUpload: false,
            paperType: "obs",
            journal: { id: "ijmr", name: "Indian Journal of Medical Research", wordLimit: 3500, abstractFormat: "Structured abstract", referenceStyle: "vancouver" },
            pages: [
              { n: 1, text: "Introduction. Prevalence of diabetic retinopathy was assessed across 120 adults with type 2 diabetes. Mean age was 54.2 years. Patients exceeding 5 years of diabetes duration were evaluated.", words: [{ t: "Prevalence", x: 20, y: 20 }, { t: "120", x: 80, y: 20 }, { t: "54.2", x: 120, y: 20 }, { t: "5", x: 160, y: 20 }] },
              { n: 2, text: "Table 3. Logistic regression correlates: retinopathy prevalence 31.7% (38/120), mean HbA1c 8.4%, diabetes duration OR 1.42 (AUROC 0.87).", words: [{ t: "Table 3", x: 20, y: 20 }, { t: "31.7%", x: 80, y: 20 }, { t: "38/120", x: 100, y: 20 }, { t: "8.4%", x: 120, y: 20 }, { t: "1.42", x: 160, y: 20 }] }
            ],
            tables: [
              { id: "t3", title: "Table 3: Multivariable Correlates of Diabetic Retinopathy (n = 120)", page: 2, selected: true }
            ],
            references: [
              { citation: "Colditz GA et al. Efficacy of BCG / Observational Methods. JAMA 1994.", doi: "10.1001/jama.1994.03510370074034", pmid: "8309034" }
            ],
            draft: { sections: ex.manuscriptSections }
          };
          writeJson("smd_rmd_thesis_v1", thAll);
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Loaded structured sample MD thesis (2 pages, Table 3, verified citations) onto your device.";
        }
      },
      "thesis-type": {
        ask: "Select the matching journal paper type (e.g. Observational study -> STROBE), or click Enter & Show Me.",
        why: "Matching paper type ensures the correct reporting checklist (STROBE/CONSORT/CARE) is applied.",
        sel: '[data-rmd-type="obs"], [data-rmd-thesis-next="thesis-journal"]',
        autoDo: function (body) {
          var b = body.querySelector('[data-rmd-type="obs"]');
          if (b) b.click();
          var nx = body.querySelector('[data-rmd-thesis-next]');
          if (nx) setTimeout(function () { nx.click(); }, 60);
          return "Selected Observational Article (STROBE) paper structure.";
        }
      },
      "thesis-journal": {
        ask: "Pick a target journal below to apply its word limits and Vancouver/APA citation format, or click Enter & Show Me.",
        why: "Sizing your draft to journal limits upfront prevents desk rejections.",
        sel: '[data-rmd-journal], [data-rmd-thesis-next="thesis-draft"]',
        autoDo: function (body) {
          var b = body.querySelector('[data-rmd-journal="default"]');
          if (b) b.click();
          return "Applied journal word limit (3,000 words) and structured abstract rules.";
        }
      },
      manuscript: {
        ask: "Pick your Medical College & Guide (College & Thesis Cover), inspect your sections, and click Mark as final, OR click Do this step for me.",
        why: "Only clinician-approved manuscripts with verified college & university formatting can proceed to submission.",
        sel: '[data-rmd="manuscript-thesis-setup"], [data-rmd="manuscript-approve"], [data-rmd="section-save"]',
        autoDo: function (body) {
          var sb = getSandbox(proj.id);
          if (key === "thesis" && SMD.academic && typeof SMD.academic.readMeta === "function" && typeof SMD.academic.writeMeta === "function") {
            var curAc = SMD.academic.readMeta(proj.id);
            if (typeof SMD.academic.applyInstitutionSelection === "function") {
              curAc = SMD.academic.applyInstitutionSelection(curAc, "bangalore_medical_college_bengaluru");
            }
            if (!curAc.universityId && typeof SMD.academic.applyUniversityPreset === "function") {
              curAc = SMD.academic.applyUniversityPreset(curAc, "rguhs");
            }
            curAc.universityName = curAc.universityName || "Rajiv Gandhi University of Health Sciences, Karnataka";
            curAc.institution = curAc.institution || "Bangalore Medical College and Research Institute, Bengaluru";
            curAc.department = "Department of Ophthalmology";
            curAc.specialty = "Ophthalmology";
            curAc.degree = "Master of Surgery (M.S.)";
            curAc.candidate = "[DEMO CANDIDATE] Sample Postgraduate Student";
            curAc.regNo = "[DEMO REG NO]";
            curAc.guide = "[DEMO GUIDE] Faculty Supervisor";
            curAc.guideDesignation = "Professor & Head, Department of Ophthalmology";
            curAc.coGuide = "[DEMO CO-GUIDE] Associate Professor";
            curAc.hodName = "[DEMO HOD] Head of Department";
            curAc.principalName = "[DEMO DEAN] Principal / Dean";
            curAc.academicYear = "2023 - 2026";
            /* No-invention rule: leave IEC approval number and plagiarism % empty until supplied by the clinician */
            curAc.approvalNo = curAc.approvalNo || "";
            curAc.plagiarismPercent = curAc.plagiarismPercent || "";
            curAc.plagiarismTool = curAc.plagiarismTool || "DrillBit";
            curAc.consentLanguage = "kannada";
            SMD.academic.writeMeta(proj.id, curAc);
          }
          if (key === "sr") {
            try {
              var srManData = buildSrRunData(proj.id, ex);
              if (srManData && srManData.result) {
                if (SMD.store && SMD.store.getRuns && SMD.store.getRuns(proj.id).length === 0 && SMD.store.saveRun) {
                  SMD.store.saveRun(proj.id, {
                    id: "tut_run_1",
                    projectId: proj.id,
                    measure: "RR",
                    model: "random_dl",
                    manifest: { measure: "RR", model: "random_dl", test: "wald", level: 0.95, inputs: srManData.studies },
                    result: srManData.result,
                    createdAt: Date.now()
                  });
                }
                sb.manuscript.tokens = tokensFromPoolResult("tut_run_1", "RR", srManData.result);
              }
            } catch (eSrMan) {}
          }
          for (var i = 0; i < (ex.manuscriptSections || []).length; i++) {
            var srcSec = ex.manuscriptSections[i];
            var found = false;
            for (var j = 0; j < sb.manuscript.sections.length; j++) {
              if (sb.manuscript.sections[j].id === srcSec.id) {
                sb.manuscript.sections[j].text = srcSec.text;
                found = true;
              }
            }
            if (!found) sb.manuscript.sections.push({ id: srcSec.id, heading: srcSec.heading, level: srcSec.level || 1, text: srcSec.text });
          }
          sb.manuscript.status = "approved";
          sb.manuscript.approval = { status: "approved", approvedAt: Date.now() };
          saveSandbox(proj.id, sb);
          if (SMD.refreshScreen) SMD.refreshScreen();
          else if (body) {
            var appBtn = body.querySelector('[data-rmd="manuscript-approve"]');
            if (appBtn) appBtn.click();
          }
          return (sb.manuscript.status === "approved")
            ? "Drafted all sections from the worked example and approved Manuscript v1."
            : "Drafted sections from the worked example.";
        }
      },
      checklist: {
        ask: "Fill in how your paper covers each reporting item, OR click Enter & Show Me to complete the entire " + ex.checklistLabel + " checklist.",
        why: "Peer reviewers check " + ex.checklistLabel + " compliance before sending manuscripts for review.",
        sel: '[data-rmd-manual], [data-rmd-manual-save], [data-doc-body], [data-rmd-approve]',
        autoDo: function () {
          var sb = getSandbox(proj.id);
          var def = checklistDef(ex.checklistId || "strobe");
          for (var s = 0; s < (ex.manuscriptSections || []).length; s++) {
            var srcSec = ex.manuscriptSections[s];
            var matched = false;
            for (var j = 0; j < sb.manuscript.sections.length; j++) {
              if (sb.manuscript.sections[j].id === srcSec.id) {
                if (!sb.manuscript.sections[j].text) sb.manuscript.sections[j].text = srcSec.text;
                matched = true;
              }
            }
            if (!matched) sb.manuscript.sections.push({ id: srcSec.id, heading: srcSec.heading, level: srcSec.level || 1, text: srcSec.text });
          }
          if ((ex.checklistId || "") === "prisma2020" && (!sb.searchRuns || !sb.searchRuns.length)) {
            sb.searchRuns = [{ id: "srch_tut_1", database: "PubMed", query: ex.shortTitle, lastSearchDate: nowIsoDate(), resultCount: 24 }];
          }
          for (var i = 0; i < def.items.length; i++) {
            sb.manualChecklist[def.items[i].num] = "Verified in tutorial " + def.items[i].section + " section.";
          }
          var docAll = readJson("smd_rmd_doc_v1", {});
          delete docAll[proj.id];
          writeJson("smd_rmd_doc_v1", docAll);
          saveSandbox(proj.id, sb);
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Completed all " + def.items.length + " " + ex.checklistLabel + " checklist items.";
        }
      },
      ready: {
        ask: "Verify your Journal Format Checks, click Confirm & Submit Paper, then click Accept & Publish Paper for your publication celebration!",
        why: "Final verification confirms zero missing sections, complete checklist, and ready-to-upload submission files.",
        sel: '[data-rmd="submit-paper"], [data-rmd="publish-paper"]',
        autoDo: function (body) {
          var pubBtn = body.querySelector('[data-rmd="publish-paper"]');
          if (pubBtn && !pubBtn.disabled) { pubBtn.click(); return "Triggered editorial acceptance and Publication Celebration!"; }
          var subBtn = body.querySelector('[data-rmd="submit-paper"]');
          if (subBtn && !subBtn.disabled) {
            subBtn.click();
            return "Submitted manuscript pack to " + (ex.journal || "JAMA") + "!";
          }
          var sb = getSandbox(proj.id);
          for (var s = 0; s < (ex.manuscriptSections || []).length; s++) {
            var srcSec = ex.manuscriptSections[s];
            var matched = false;
            for (var j = 0; j < sb.manuscript.sections.length; j++) {
              if (sb.manuscript.sections[j].id === srcSec.id) {
                if (!sb.manuscript.sections[j].text) sb.manuscript.sections[j].text = srcSec.text;
                matched = true;
              }
            }
            if (!matched) sb.manuscript.sections.push({ id: srcSec.id, heading: srcSec.heading, level: srcSec.level || 1, text: srcSec.text });
          }
          if ((ex.checklistId || "") === "prisma2020" && (!sb.searchRuns || !sb.searchRuns.length)) {
            sb.searchRuns = [{ id: "srch_tut_1", database: "PubMed", query: ex.shortTitle, lastSearchDate: nowIsoDate(), resultCount: 24 }];
          }
          sb.manuscript.status = "approved";
          sb.manuscript.approval = { status: "approved", approvedAt: Date.now() };
          var def = checklistDef(ex.checklistId || "strobe");
          for (var i = 0; i < def.items.length; i++) sb.manualChecklist[def.items[i].num] = "Verified in tutorial";
          saveSandbox(proj.id, sb);
          if (SMD.refreshScreen) SMD.refreshScreen();
          return "Completed remaining approval & checklist checks so Submit is unlocked!";
        }
      }
    };

    return guides[screenName] || {
      ask: "Review this step and click Next when ready, OR click Enter & Show Me.",
      why: "Each step builds an auditable, journal-ready research trail.",
      sel: ".rmd-card",
      autoDo: function () {
        var sb = getSandbox(proj.id);
        sb.stepsDone[screenName] = true;
        saveSandbox(proj.id, sb);
        return "Completed step " + screenName + " cleanly.";
      }
    };
  }

  /* ---- 6. Coach Bar UI & Target Highlighting --------------------------- */

  var coachMsg = "";
  var coachScreen = "";
  var pulseTimer = null;
  var COLLAPSE_KEY = "smd_rmd_tut_collapsed_v1";
  var howOpen = false;
  var resizeBound = false;

  function isCompactPhone() {
    try {
      if (G.matchMedia) return G.matchMedia("(max-width: 600px)").matches;
    } catch (e) {}
    return (G.innerWidth || 1024) <= 600;
  }

  function getCollapsedPref() {
    try {
      if (G.sessionStorage) {
        var raw = G.sessionStorage.getItem(COLLAPSE_KEY);
        if (raw === "1") return true;
        if (raw === "0") return false;
      }
    } catch (e) {}
    return isCompactPhone();
  }

  function setCollapsedPref(collapsed) {
    try {
      if (G.sessionStorage) G.sessionStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch (e) {}
  }

  function clearSpotlight() {
    if (!D) return;
    var old = D.querySelectorAll(".rmd-tut-spot");
    for (var i = 0; i < old.length; i++) old[i].classList.remove("rmd-tut-spot");
  }

  function highlightTarget(sel) {
    clearSpotlight();
    if (!sel || !D) return;
    var body = D.querySelector("#rmdScreenBody");
    if (!body) return;
    var parts = String(sel).split(",");
    for (var i = 0; i < parts.length; i++) {
      var target = body.querySelector(parts[i].trim());
      if (target) {
        target.classList.add("rmd-tut-spot");
        try { target.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) {}
        if (pulseTimer) clearTimeout(pulseTimer);
        pulseTimer = setTimeout(clearSpotlight, 4500);
        break;
      }
    }
  }

  function renderBar(rootEl, screenName, proj) {
    if (!rootEl) return;
    var wrap = rootEl.querySelector("#rmdTutWrap");
    if (!wrap) return;

    if (!proj || !proj.tutorial || screenName === "projects" || screenName === "start" || screenName === "gap") {
      coachMsg = "";
      coachScreen = "";
      howOpen = false;
      wrap.innerHTML = "";
      return;
    }

    if (coachScreen !== screenName) {
      coachMsg = "";
      coachScreen = screenName;
      howOpen = false;
    }

    var key = proj.tutorialKey || keyForStudyType(proj.studyType);
    var ex = exampleByKey(key) || EXAMPLES[0];
    var journey = SMD.journeyFor ? SMD.journeyFor(proj) : [];
    var idx = -1;
    for (var i = 0; i < journey.length; i++) {
      if (journey[i] === screenName) idx = i;
    }
    var nextStep = (idx >= 0 && idx + 1 < journey.length) ? journey[idx + 1] : "";
    var tabLabels = SMD.TAB_LABELS || {};
    var stepTips = SMD.STEP_TIPS || {};
    var helpInfo = (SMD.HELP && SMD.HELP[screenName]) || null;
    var nextLabel = nextStep ? (tabLabels[nextStep] || nextStep) : "";
    var guide = stepGuide(screenName, proj);
    var isDef = isTutorialDefault(key);
    var collapsed = getCollapsedPref();
    var sbNow = getSandbox(proj.id);
    var stepCompleted = !!(sbNow && sbNow.stepsDone && sbNow.stepsDone[screenName]);
    /* Live BUG-10: the whole tutorial is free. The coach bar used to quote a
     * token cost on AI steps, contradicting the free wording on the project
     * and tutorial cards. One clear label everywhere. */
    var costStr = "No MaiK tokens needed";
    var stepTag = idx >= 0 ? ("Step " + (idx + 1) + " of " + journey.length) : "Guided practice";
    var shortTip = (SMD.stepTipFor ? SMD.stepTipFor(screenName, proj) : stepTips[screenName]) || (tabLabels[screenName] || screenName);
    var toggleChev = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    var checkIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    var primaryLabel = !stepCompleted
      ? "Do this step for me"
      : (nextStep ? ("Continue to " + nextLabel) : "Finish tutorial");
    var primaryAttr = !stepCompleted ? 'data-rmd-tut="auto"' : (nextStep ? 'data-rmd-tut="next"' : 'data-rmd-tut="done"');

    var h = [];
    h.push('<div class="rmd-tut-bar" id="rmdTutBar" role="region" aria-label="Interactive tutorial coach">');
    h.push('  <div class="rmd-tut-compact">');
    h.push('    <div class="rmd-tut-compact-main">');
    h.push('      <p class="rmd-tut-eyebrow">' + esc(stepTag) + ' &middot; <span class="rmd-badge" style="font-size:10px;padding:1px 6px;background:var(--rmd-acc-soft);color:var(--rmd-acc);" data-rmd-tut-watermark="1">TUTORIAL EXAMPLE</span></p>');
    h.push('      <p class="rmd-tut-title">' + esc(shortTip) + '</p>');
    h.push('      <p class="rmd-tut-meta" data-rmd-tut-meta="1">Tutorial practice only &middot; ' + esc(ex.label) + ' &middot; ' + esc(ex.journal || 'Journal') + ' &middot; ' + esc(costStr) + '</p>');
    h.push('    </div>');
    h.push('    <div class="rmd-tut-compact-btns">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-primary rmd-btn-sm" ' + primaryAttr + '>' + esc(primaryLabel) + '</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm rmd-tut-toggle" data-rmd-tut="toggle" aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-controls="rmdTutDetails"><span>' + (collapsed ? 'Coach' : 'Hide') + '</span>' + toggleChev + '</button>');
    h.push('    </div>');
    h.push('  </div>');
    if (coachMsg) {
      h.push('  <div class="rmd-tut-success" role="status">' + checkIcon + '<span>' + esc(coachMsg) + '</span></div>');
    }
    h.push('  <div class="rmd-tut-details" id="rmdTutDetails"' + (collapsed ? ' hidden' : '') + '>');
    h.push('    <div class="rmd-tut-top">');
    h.push('      <span class="rmd-badge rmd-badge-pill" style="background:var(--rmd-acc);color:#fff;">Tutorial · ' + esc(ex.label) + '</span>');
    h.push('      <span class="rmd-tut-prog">' + esc(stepTag) + ' · ' + esc(ex.journal || 'Journal') + ' · ' + esc(costStr) + '</span>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-tut="skip" style="margin-left:auto;">Skip tutorial</button>');
    h.push('    </div>');
    h.push('    <p class="rmd-tut-ask">' + esc(guide.ask) + '</p>');
    h.push('    <p class="rmd-tut-why">Why this matters: ' + esc(guide.why) + '</p>');
    h.push('    <div class="rmd-tut-actions">');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-tut="auto">Enter &amp; Show Me</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-subtle rmd-btn-sm" data-rmd-tut="spot">Show me where</button>');
    h.push('      <button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-tut="how" aria-expanded="' + (howOpen ? 'true' : 'false') + '" aria-controls="rmdTutHowTip">How?</button>');
    h.push('      <label class="rmd-tut-def"><input type="checkbox" data-rmd-tut="default"' + (isDef ? ' checked' : '') + '> Save tutorial as default for ' + esc(ex.label) + '</label>');
    h.push('    </div>');
    h.push('    <div class="rmd-tut-how-tip" id="rmdTutHowTip"' + (howOpen ? '' : ' hidden') + '>');
    if (helpInfo) {
      h.push('      <p>' + esc(helpInfo.do) + '</p>');
      if (helpInfo.eg) h.push('      <p>Example: ' + esc(helpInfo.eg) + '</p>');
      if (helpInfo.gloss) h.push('      <p>' + esc(helpInfo.gloss) + '</p>');
    } else {
      h.push('      <p>' + esc(guide.ask) + '</p>');
    }
    h.push('      <p><button type="button" class="rmd-btn rmd-btn-quiet rmd-btn-sm" data-rmd-action="glossary">What does this word mean?</button></p>');
    h.push('    </div>');
    h.push('  </div>');
    h.push('</div>');

    wrap.innerHTML = h.join("\n");

    var toggleBtn = wrap.querySelector('[data-rmd-tut="toggle"]');
    var detailsEl = wrap.querySelector("#rmdTutDetails");
    if (toggleBtn && detailsEl) {
      toggleBtn.onclick = function () {
        var nowCollapsed = !detailsEl.hidden;
        detailsEl.hidden = nowCollapsed;
        setCollapsedPref(nowCollapsed);
        toggleBtn.setAttribute("aria-expanded", nowCollapsed ? "false" : "true");
        var lbl = toggleBtn.querySelector("span");
        if (lbl) lbl.textContent = nowCollapsed ? "Coach" : "Hide";
      };
    }
    var howBtn = wrap.querySelector('[data-rmd-tut="how"]');
    var howTipEl = wrap.querySelector("#rmdTutHowTip");
    if (howBtn && howTipEl) {
      howBtn.onclick = function () {
        howOpen = !howOpen;
        howTipEl.hidden = !howOpen;
        howBtn.setAttribute("aria-expanded", howOpen ? "true" : "false");
      };
    }
    var autoBtns = wrap.querySelectorAll('[data-rmd-tut="auto"]');
    for (var ai = 0; ai < autoBtns.length; ai++) {
      autoBtns[ai].onclick = function () {
        var body = rootEl.querySelector("#rmdScreenBody");
        coachScreen = screenName;
        coachMsg = guide.autoDo ? guide.autoDo(body) : "Completed step.";
        var freshSb = getSandbox(proj.id);
        freshSb.stepsDone[screenName] = true;
        saveSandbox(proj.id, freshSb);
        renderBar(rootEl, screenName, proj);
      };
    }
    var spotBtn = wrap.querySelector('[data-rmd-tut="spot"]');
    if (spotBtn) {
      spotBtn.onclick = function () { highlightTarget(guide.sel); };
    }
    var nextBtn = wrap.querySelector('[data-rmd-tut="next"]');
    if (nextBtn) {
      nextBtn.onclick = function () {
        coachMsg = "";
        coachScreen = "";
        howOpen = false;
        if (SMD.navigate && nextStep) SMD.navigate(nextStep, {});
      };
    }
    var doneBtn = wrap.querySelector('[data-rmd-tut="done"]');
    if (doneBtn) {
      doneBtn.onclick = function () {
        coachMsg = "";
        coachScreen = "";
        howOpen = false;
        if (SMD.navigate) SMD.navigate("projects", {}, true);
      };
    }
    var skipBtn = wrap.querySelector('[data-rmd-tut="skip"]');
    if (skipBtn) {
      skipBtn.onclick = function () {
        coachMsg = "";
        coachScreen = "";
        howOpen = false;
        setTutorialDefault(key, false);
        if (SMD.navigate) SMD.navigate("start", {});
      };
    }
    var defChk = wrap.querySelector('[data-rmd-tut="default"]');
    if (defChk) {
      defChk.onchange = function () { setTutorialDefault(key, !!this.checked); };
    }

    if (!resizeBound && G.addEventListener) {
      resizeBound = true;
      var lastPhone = isCompactPhone();
      G.addEventListener("resize", function () {
        var nowPhone = isCompactPhone();
        if (nowPhone === lastPhone) return;
        lastPhone = nowPhone;
        var hasStored = false;
        try {
          hasStored = !!(G.sessionStorage && G.sessionStorage.getItem(COLLAPSE_KEY) !== null);
        } catch (e) {}
        if (!hasStored) {
          var r = D.getElementById("researchMD");
          var curProj = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
          if (r && curProj && curProj.tutorial) renderBar(r, coachScreen || screenName, curProj);
        }
      });
    }

    /* Real-time student self-action listener: celebrates when student interacts manually */
    var bodyEl = rootEl.querySelector("#rmdScreenBody");
    if (bodyEl && !bodyEl._rmdTutBound) {
      bodyEl._rmdTutBound = true;
      var notifyManual = function () {
        var curP = SMD.store && SMD.store.getActiveProject ? SMD.store.getActiveProject() : null;
        if (!curP || !curP.tutorial || coachMsg) return;
        coachScreen = screenName;
        coachMsg = "Great start! Keep entering details or click Next step when ready.";
        var tutBar = rootEl.querySelector("#rmdTutBar");
        var detailsNode = rootEl.querySelector("#rmdTutDetails");
        if (tutBar && !rootEl.querySelector("#rmdTutBar .rmd-tut-status")) {
          var note = D.createElement("div");
          note.className = "rmd-banner rmd-banner-info rmd-tut-status";
          note.style.margin = "6px 0 0";
          note.setAttribute("role", "status");
          note.textContent = coachMsg;
          if (detailsNode && detailsNode.parentNode === tutBar) tutBar.insertBefore(note, detailsNode);
          else tutBar.appendChild(note);
        }
      };
      bodyEl.addEventListener("change", notifyManual);
      bodyEl.addEventListener("click", function (ev) {
        var t = ev.target;
        if (t && t.closest && t.closest("button[data-rmd], button[data-rmd-cf], button[data-rmd-nv], button[data-rmd-mc], button[data-rmd-vote]")) {
          notifyManual();
        }
      });
    }
  }

  /* ---- 7. Publication Celebration Modal + Confetti --------------------- */

  var celeKeyHandler = null;
  function closeCelebration() {
    var rootEl = D.getElementById("researchMD");
    var m = rootEl ? rootEl.querySelector("#rmdCelebrationModal") : D.getElementById("rmdCelebrationModal");
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (celeKeyHandler) {
      D.removeEventListener("keydown", celeKeyHandler);
      celeKeyHandler = null;
    }
  }

  function showCelebration(proj, statusRec) {
    var rootEl = D.getElementById("researchMD");
    if (!rootEl) return;
    closeCelebration();
    markPublished(proj, statusRec);

    var key = (proj && proj.tutorialKey) || keyForStudyType(proj && proj.studyType);
    var ex = exampleByKey(key) || EXAMPLES[0];
    var journal = (statusRec && statusRec.journal) || (proj && proj.targetJournal) || ex.journal || "JAMA";
    var doi = (statusRec && statusRec.doi) || ("10.1000/rmd." + key + ".2026");
    var cleanTitle = String((proj && proj.title) || ex.fullTitle).replace(/^\[Tutorial\]\s*/i, "");
    var citation = "Researcher S, Mentor C. " + cleanTitle + ". " + journal + ". 2026. doi:" + doi;

    var confettiColors = ["#15803d", "#2563eb", "#eab308", "#ec4899", "#0ea5e9", "#f97316"];
    var confettiHtml = '<div class="rmd-cele-confetti" aria-hidden="true">';
    for (var ci = 0; ci < 24; ci++) {
      var left = Math.round((ci * 4.2) % 98);
      var delay = (ci * 0.08).toFixed(2);
      var color = confettiColors[ci % confettiColors.length];
      confettiHtml += '<span class="rmd-confetti-bit" style="left:' + left + '%;animation-delay:' + delay + 's;background:' + color + ';"></span>';
    }
    confettiHtml += '</div>';

    var back = D.createElement("div");
    back.className = "rmd-modal-backdrop rmd-cele-backdrop";
    back.id = "rmdCelebrationModal";
    back.innerHTML =
      confettiHtml +
      '<div class="rmd-modal-card rmd-cele-card" role="dialog" aria-modal="true" aria-labelledby="rmdCeleTitle">' +
      '  <div class="rmd-cele-medal" aria-hidden="true">' +
      '    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/></svg>' +
      '  </div>' +
      '  <span class="rmd-badge rmd-badge-pill" style="background:var(--rmd-acc);color:#fff;margin-bottom:6px;">Manuscript Submitted &amp; Published!</span>' +
      '  <h2 id="rmdCeleTitle" class="rmd-cele-heading">Congratulations, Author!</h2>' +
      '  <p class="rmd-cele-sub">' + (proj && proj.tutorial ? 'You completed the entire ' + esc(ex.label) + ' research tutorial from scratch to publication.' : 'Your paper milestone is recorded and ready to share.') + '</p>' +
      '  <div class="rmd-cele-cite">' +
      '    <div class="rmd-cele-meta">' + esc(ex.label) + ' &middot; ' + esc(journal) + ' &middot; ' + esc(ex.checklistLabel) + ' Verified</div>' +
      '    <div class="rmd-cele-citestr">' + esc(citation) + '</div>' +
      '  </div>' +
      '  <div class="rmd-cele-actions">' +
      '    <button type="button" class="rmd-btn rmd-btn-primary" data-rmd-cele="own">Start my own ' + esc(ex.label) + '</button>' +
      '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-cele="copy">Copy Citation</button>' +
      '    <button type="button" class="rmd-btn rmd-btn-subtle" data-rmd-cele="hub">Try another example</button>' +
      '    <button type="button" class="rmd-btn rmd-btn-quiet" data-rmd-cele="close">Close</button>' +
      '  </div>' +
      '</div>';

    rootEl.appendChild(back);
    back.addEventListener("click", function (e) { if (e.target === back) closeCelebration(); });
    var btnClose = back.querySelector('[data-rmd-cele="close"]');
    if (btnClose) btnClose.onclick = closeCelebration;
    var btnHub = back.querySelector('[data-rmd-cele="hub"]');
    if (btnHub) btnHub.onclick = function () {
      closeCelebration();
      if (SMD.navigate) SMD.navigate("projects", {});
    };
    var btnOwn = back.querySelector('[data-rmd-cele="own"]');
    if (btnOwn) btnOwn.onclick = function () {
      closeCelebration();
      setTutorialDefault(key, false);
      if (SMD.navigate) SMD.navigate("start", { studyKey: key });
    };
    var btnCopy = back.querySelector('[data-rmd-cele="copy"]');
    if (btnCopy) btnCopy.onclick = function () {
      copyText(citation).then(function () { btnCopy.textContent = "Copied Citation"; });
    };
    celeKeyHandler = function (e) { if (e.key === "Escape") closeCelebration(); };
    D.addEventListener("keydown", celeKeyHandler);
  }

  /* ---- 8. Public Helpers Exposed for Projects, Start & Ready Screens ----- */

  SMD.tutorial = {
    EXAMPLES: EXAMPLES,
    exampleByKey: exampleByKey,
    keyForStudyType: keyForStudyType,
    isTutorialDefault: isTutorialDefault,
    setTutorialDefault: setTutorialDefault,
    isCompleted: isCompleted,
    startTutorial: startTutorial,
    renderBar: renderBar,
    getPubStatus: getPubStatus,
    setPubStatus: setPubStatus,
    markPublished: markPublished,
    showCelebration: showCelebration,
    closeCelebration: closeCelebration,
    clearCoachMessage: function () { coachMsg = ""; }
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SMD.tutorial;
  }

})(typeof window !== "undefined" ? window : globalThis);
