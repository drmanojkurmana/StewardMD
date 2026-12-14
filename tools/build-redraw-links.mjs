#!/usr/bin/env node
/* tools/build-redraw-links.mjs — Link StewardMD redrawn textbook figures to CliniX pathways
 * and PrepNucleus lessons, MCQ modules, and flashcards by clinical tag + title match.
 *
 * Reads:
 *   kb/imglib/redraw-figures.json
 *   clinix/manifest.json (+ presentations/*.json for system hints)
 *   prep/taxonomy.json
 *   prep/lessons/v1/index.json
 *   prep/cards/v1/index.json
 * Writes:
 *   kb/imglib/redraw-figures-links.json
 *
 * Never emits internal provenance (source book/page) into the output.
 * Pure helpers exported for unit testing.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function norm(s) {
  return String(s || "").toLowerCase()
    .replace(/[\u2019'"]/g, "")
    .replace(/\bpaed/g, "ped").replace(/\bhaem/g, "hem").replace(/\banaes/g, "anes")
    .replace(/\bgynaec/g, "gynec").replace(/\boesoph/g, "esoph").replace(/\bfoet/g, "fet")
    .replace(/\bcaesar/g, "cesar").replace(/\bleukaem/g, "leukem")
    .replace(/oedema/g, "edema").replace(/anaemia/g, "anemia").replace(/diarrhoea/g, "diarrhea")
    .replace(/tumour/g, "tumor").replace(/labour/g, "labor").replace(/praevia/g, "previa")
    .replace(/ae/g, "e").replace(/oe/g, "e")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export function stemWord(w) {
  if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
  if (w.length > 4 && /[^s]s$/.test(w) && !/(?:is|us|os)$/.test(w)) return w.slice(0, -1);
  return w;
}

export function words(s) {
  return norm(s).split(" ").filter(Boolean).map(stemWord);
}

const STOP = new Set([
  "and", "or", "of", "in", "the", "a", "an", "to", "for", "with", "on", "by", "from", "at", "as", "is", "are", "its", "their", "this", "that",
  "approach", "patient", "patients", "clinical", "management", "treatment", "diagnosis", "diagnostic", "evaluation", "assessment",
  "examination", "history", "general", "principles", "basics", "overview", "introduction", "review", "summary", "high", "yield",
  "mixed", "practice", "rapid", "part", "chapter", "module", "notes", "exam", "test", "tests", "common", "other", "others", "miscellaneous",
  "feature", "features", "sign", "signs", "symptom", "symptoms", "presentation", "presentations", "workup", "care", "therapy", "therapies", "drug", "drugs",
  "disease", "diseases", "disorder", "disorders", "condition", "conditions", "syndrome", "syndromes", "cause", "causes", "aetiology", "etiology",
  "system", "systems", "organ", "organs", "structure", "structures", "function", "functions", "dysfunction", "anatomy", "physiology", "pathology",
  "pharmacology", "medicine", "surgery", "obstetrics", "gynecology", "orthopedics", "dermatology", "ophthalmology", "anesthesia",
  "radiology", "imaging", "investigation", "investigations", "procedure", "procedures", "technique", "techniques", "complication", "complications",
  "factor", "factors", "risk", "score", "scores", "scoring", "classification", "staging", "grading", "algorithm", "pathway", "pathways", "guidelines", "protocol", "protocols",
  "short", "long", "case", "cases", "osce", "viva", "station", "stations", "core", "skills", "skill", "bedside", "emergency", "emergencies",
  "essential", "essentials", "differential", "key", "topic", "topics", "concept", "concepts", "principle", "update", "updates",
  "mechanism", "mechanisms", "agent", "agents", "pattern", "patterns", "type", "types", "stage", "stages", "criteria", "comparison", "versus", "vs"
].map(stemWord));

const GENERIC_SINGLE = new Set([
  "fracture", "ulcer", "anemia", "shock", "trauma", "fever", "pain", "edema", "infection", "cancer", "tumor", "abscess", "hernia",
  "sepsis", "bleeding", "hemorrhage", "delivery", "labor", "airway", "ventilation", "ventilator", "block", "nerve",
  "joint", "spine", "hand", "foot", "knee", "hip", "shoulder", "eye", "lens", "cornea", "retina", "skin", "rash", "fungal", "bacterial",
  "viral", "cough", "dyspnea", "jaundice", "ascites", "cyanosis", "clubbing", "diarrhea", "vomiting", "headache", "seizure", "convulsion",
  "coma", "stroke", "paralysis", "weakness", "hypertension", "hypotension", "arrhythmia", "murmur", "heart", "lung", "liver", "kidney",
  "renal", "hepatic", "cardiac", "pulmonary", "cerebral", "spinal", "pelvic", "uterine", "ovarian", "cervical", "cervix", "thyroid", "breast",
  "bone", "muscle", "tendon", "artery", "vein", "venous", "arterial", "lymph", "node", "blood", "plasma", "cell", "protein", "glucose",
  "insulin", "oxygen", "carbon", "fluid", "electrolyte", "sodium", "potassium", "calcium", "acid", "base", "ph", "antibiotic", "steroid",
  "opioid", "anesthetic", "intubation", "catheter", "biopsy", "ultrasound", "radiograph", "xray", "ct", "mri", "ecg", "eeg", "monitoring",
  "nutrition", "growth", "development", "immunization", "vaccine", "screening", "prevention", "poisoning", "toxicity", "overdose", "burn", "burns",
  "diaphragm", "esophagus", "duodenum", "ureter", "skull", "axilla", "pelvis", "perineum", "thorax", "thoracic", "abdomen", "abdominal", "orbit", "eyeball", "brainstem",
  "implantation", "placenta", "membrane", "fertility", "infertility", "menopause", "miscarriage", "contraception", "pregnancy", "pregnant", "resuscitation",
  "rehabilitation", "prophylaxis", "control", "repair", "swelling", "lump", "mass", "lesion", "lesions", "discharge", "retention", "induction",
  "acute", "chronic", "primary", "secondary", "severe", "mild", "moderate", "early", "late", "adult", "elderly", "geriatric", "child", "pediatric", "infant", "infancy", "neonatal",
  "newborn", "male", "female", "woman", "man", "normal", "reproductive", "endocrine", "metabolic", "congenital", "acquired", "benign", "malignant",
  "developmental", "hereditary", "familial", "postoperative", "preoperative", "perioperative", "intraoperative", "postpartum", "antenatal",
  "intrapartum", "prenatal", "fetal", "maternal", "gestational", "term", "stratification", "planning", "supply", "circulation", "cavity", "oral", "vaginal",
  "respiratory", "cardiovascular", "neurology", "nervous", "bowel", "gastric", "intestinal", "hepatic", "biliary", "urinary", "tract",
  "upper", "lower", "limb", "neck", "head", "chest", "back", "face", "scalp", "ear", "nose", "throat", "mouth", "tongue",
  "dislocation", "injury", "failure", "deficiency", "obstruction", "inflammation", "stenosis", "regurgitation", "effusion", "embolism", "thrombosis",
  "health", "genetic", "genetics", "molecular", "traction", "preservation", "transplantation", "transplant", "targeted", "ventricular", "atrial",
  "vascular", "systemic", "deformity", "deformities", "neuromodulation", "stimulation", "preparedness", "provider", "regulation", "palsy", "neuropathy", "plexus"
].map(stemWord));

const SYS_GROUPS = {
  respiratory: ["Respiratory", "Critical Care", "Emergency and Critical Care", "Anaesthesia", "Radiology", "Paediatrics", "Infectious Diseases", "Physiology", "Medicine", "Clinical Skills", "Pharmacology"],
  cardiovascular: ["Cardiology", "Emergency and Critical Care", "Anaesthesia", "Pharmacology", "Physiology", "Paediatrics", "Medicine", "Clinical Skills"],
  abdomen: ["Gastroenterology", "Surgery", "Infectious Diseases", "Radiology", "Paediatrics", "Medicine", "Clinical Skills"],
  gastroenterology: ["Gastroenterology", "Surgery", "Infectious Diseases", "Radiology", "Paediatrics", "Medicine"],
  neurology: ["Neurology", "Anatomy", "Physiology", "Emergency and Critical Care", "Paediatrics", "Anaesthesia", "Orthopaedics and Rheumatology"],
  obgyn: ["Obstetrics and Gynaecology", "Paediatrics", "Endocrine and Metabolic", "Surgery", "Haematology", "Pharmacology"],
  paediatrics: ["Paediatrics", "Infectious Diseases", "Emergency and Critical Care", "Obstetrics and Gynaecology", "Neurology", "Cardiology", "Respiratory", "Haematology", "Endocrine and Metabolic", "Gastroenterology", "Renal and Urology", "Dermatology", "Orthopaedics and Rheumatology"],
  surgery: ["Surgery", "Orthopaedics and Rheumatology", "Gastroenterology", "Renal and Urology", "Anaesthesia", "Emergency and Critical Care", "Oncology", "Anatomy", "Clinical Skills"],
  anaesthesia: ["Anaesthesia", "Emergency and Critical Care", "Physiology", "Pharmacology", "Cardiology", "Respiratory", "Anatomy", "Clinical Skills", "Neurology"],
  ophthalmology: ["Eye", "Neurology", "Anatomy"],
  dermatology: ["Dermatology", "Infectious Diseases", "Pathology and Immunology"],
  orthopaedics: ["Orthopaedics and Rheumatology", "Anatomy", "Surgery", "Paediatrics"],
  "infectious-diseases": ["Infectious Diseases", "Paediatrics", "Dermatology", "Respiratory", "Community Medicine", "Pharmacology"],
  microbiology: ["Infectious Diseases", "Dermatology", "Respiratory", "Pathology and Immunology"],
  pharmacology: ["Pharmacology", "Anaesthesia", "Cardiology", "Respiratory", "Infectious Diseases", "Emergency and Critical Care", "Neurology", "Endocrine and Metabolic"],
  physiology: ["Physiology", "Cardiology", "Respiratory", "Neurology", "Renal and Urology", "Endocrine and Metabolic", "Anaesthesia", "Haematology"],
  anatomy: ["Anatomy", "Orthopaedics and Rheumatology", "Neurology", "Eye", "ENT and Head and Neck", "Surgery", "Obstetrics and Gynaecology"],
  radiology: ["Radiology", "Orthopaedics and Rheumatology", "Respiratory", "Emergency and Critical Care", "Surgery", "Neurology", "Cardiology", "Gastroenterology", "Obstetrics and Gynaecology", "Paediatrics"],
  "community-medicine": ["Community Medicine", "Infectious Diseases", "Paediatrics", "Obstetrics and Gynaecology"],
  "forensic-medicine": ["Forensic and Toxicology", "Emergency and Critical Care", "Pharmacology"],
  haematology: ["Haematology", "Paediatrics", "Oncology", "Obstetrics and Gynaecology", "Pathology and Immunology"],
  oncology: ["Oncology", "Haematology", "Obstetrics and Gynaecology", "Surgery", "Dermatology", "Paediatrics"],
  endocrinology: ["Endocrine and Metabolic", "Obstetrics and Gynaecology", "Paediatrics", "Pharmacology", "Physiology"],
  nephrology: ["Renal and Urology", "Paediatrics", "Physiology", "Emergency and Critical Care", "Medicine"],
  rheumatology: ["Orthopaedics and Rheumatology", "Pathology and Immunology", "Dermatology", "Paediatrics"],
  ent: ["ENT and Head and Neck", "Paediatrics", "Anaesthesia", "Anatomy"],
  "critical-care": ["Emergency and Critical Care", "Anaesthesia", "Respiratory", "Cardiology", "Infectious Diseases", "Paediatrics", "Physiology"],
  psychiatry: ["Neurology", "Pharmacology", "Paediatrics"],
  biochemistry: ["Biochemistry", "Endocrine and Metabolic", "Haematology", "Paediatrics"],
  pathology: ["Pathology and Immunology", "Haematology", "Oncology", "Dermatology", "Infectious Diseases"]
};

export function compatSystemsFor(hint) {
  if (hint instanceof Set) return hint;
  const s = String(hint || "").toLowerCase().trim();
  if (!s || s === "general" || s === "medicine" || s === "adult-health-medicine" || s === "ss-general-medicine" || s === "mcc-acute-care" || s === "mcc-chronic-care") {
    return null; // broad medical subjects may draw across all clinical systems (subject to population/gender/topic guards)
  }
  const base = s.replace(/^(?:plab|mrcs|mrcp|ss)-/, "");
  if (SYS_GROUPS[base]) return new Set(SYS_GROUPS[base]);
  if (base === "obstetrics-gynaecology" || base === "obg" || base === "gynaecological-oncology" || base === "fetal-medicine") return new Set(SYS_GROUPS.obgyn);
  if (base === "child-health" || base === "neonatology" || base === "paediatric-anaesthesia") return new Set(SYS_GROUPS.paediatrics);
  if (base === "pulmonology") return new Set(SYS_GROUPS.respiratory);
  if (base === "cardiology" || base === "ctvs" || base === "cardiac-anaesthesia") return new Set(SYS_GROUPS.cardiovascular);
  if (base === "hepatology") return new Set(SYS_GROUPS.gastroenterology);
  if (base === "neurosurgery" || base === "neuroanaesthesia") return new Set(SYS_GROUPS.neurology);
  if (base === "hand-surgery" || base === "adult-health-surgery" || base === "general-surgery" || base === "gi-surgery") return new Set(SYS_GROUPS.surgery);
  if (base === "head-neck-surgery") return new Set([...SYS_GROUPS.ent, ...SYS_GROUPS.surgery]);
  if (base === "medical-oncology" || base === "onco-pathology") return new Set(SYS_GROUPS.oncology);
  if (base === "haematology-oncology") return new Set([...SYS_GROUPS.haematology, ...SYS_GROUPS.oncology]);
  if (base === "rheumatology-immunology") return new Set(SYS_GROUPS.rheumatology);
  if (base === "clinical-pharmacology") return new Set(SYS_GROUPS.pharmacology);
  if (base === "mental-health" || base === "child-adolescent-psychiatry" || base === "geriatric-mental-health") return new Set(SYS_GROUPS.psychiatry);
  if (base === "basic-science") return new Set(["Anatomy", "Physiology", "Biochemistry", "Pathology and Immunology", "Pharmacology"]);
  if (base === "statistics" || base === "biostatistics") return new Set(["Community Medicine"]);
  if (base === "population-health-and-ethics" || base === "health-promotion") return new Set(SYS_GROUPS["community-medicine"]);
  return null;
}

const KB_SYS_RULES = [
  [/\bcardio|\bheart\b|\bvascular|\bhypertens|\belectrophysiolog|\bcoronary/i, "cardiovascular"],
  [/\brespirat|\bpulm|\bchest\b|\bthorac|\blung\b|\basthma|\bcopd/i, "respiratory"],
  [/\bgastro|\bhepat|\bliver\b|\bbiliar|\bpancrea|\bcolorectal|\babdom|\bbowel|\besophag/i, "gastroenterology"],
  [/\bneuro|\bcns\b|\bbrain\b|\bspinal|\bautonomic|\bcerebr/i, "neurology"],
  [/\bobstet|\bgynaec|\bgynec|\bmatern|\bfetal|\bplacenta|\breproduc/i, "obgyn"],
  [/\bneonat/i, ["Paediatrics", "Emergency and Critical Care"]],
  [/\bpaed|\bpediat|\bchild|\binfant/i, "paediatrics"],
  [/\bsurg|\btrauma\b|\bbreast\b|\bhernia|\burolog/i, "surgery"],
  [/\banaes|\banes|\bperioper/i, "anaesthesia"],
  [/\bophth|\beye\b|\bretina|\bcornea|\bglaucoma|\bocul|\bvisu/i, "ophthalmology"],
  [/\bderm|\bskin\b|\bcutane|\bnail|\btrichol|\bpigment/i, "dermatology"],
  [/\bortho|\bskelet|\bmusculoskelet|\bjoint\b|\bbone\b|\bfracture/i, "orthopaedics"],
  [/\binfect|\btubercul|\bmicrobial|\bparasit|\bviral|\btropical/i, "infectious-diseases"],
  [/\bpharm|\btoxicol/i, "pharmacology"],
  [/\bphysiol/i, "physiology"],
  [/\banatom/i, "anatomy"],
  [/\bradiol|\bimaging/i, "radiology"],
  [/\bcommunit|\bprevent|\bepidemiol|\bpublic health/i, "community-medicine"],
  [/\bforens/i, "forensic-medicine"],
  [/\bhaem|\bhem|\bcoagulat|\banemi|\bbleeding/i, "haematology"],
  [/\boncol|\bcancer|\btumou?r|\bmalignan|\bleukem|\blymphom/i, "oncology"],
  [/\bendocr|\bmetabol|\bdiabet|\bthyroid|\badrenal|\bpituitar/i, "endocrinology"],
  [/\bnephr|\brenal|\bkidney|\burin/i, "nephrology"],
  [/\brheum|\bautoimmun|\bconnective/i, "rheumatology"],
  [/\bent\b|\botorhin|\bear\b|\baudit|\bnose\b|\bthroat|\blaryng|\botolog/i, "ent"],
  [/\bcritical|\bemergen|\bshock\b|\bsepsis|\bicu\b/i, "critical-care"],
  [/\bpsych|\bmental\b/i, "psychiatry"],
  [/\bbiochem|\bnutrit|\blysosom/i, "biochemistry"],
  [/\bpathol|\bimmunol/i, "pathology"],
];

export function compatForKbSystem(sysStr) {
  const s = String(sysStr || "").trim();
  if (!s || /\b(multisystem|general medicine|internal medicine|genetics)\b/i.test(s)) return null;
  const out = new Set();
  for (const [re, target] of KB_SYS_RULES) {
    if (!re.test(s)) continue;
    const list = Array.isArray(target) ? target : SYS_GROUPS[target] || [];
    for (const sys of list) out.add(sys);
  }
  return out.size ? out : null;
}

const PREFIX_SUBJECT = [
  ["ahm-", "medicine"], ["med-", "medicine"], ["sgm-", "medicine"],
  ["ahs-", "surgery"], ["sur-", "surgery"],
  ["obg-", "obstetrics-gynaecology"], ["obs-", "obstetrics-gynaecology"],
  ["ped-", "paediatrics"], ["pae-", "paediatrics"],
  ["ort-", "orthopaedics"], ["oph-", "ophthalmology"], ["der-", "dermatology"],
  ["ane-", "anaesthesia"], ["ana-", "anatomy"], ["phy-", "physiology"],
  ["pha-", "pharmacology"], ["pat-", "pathology"], ["mic-", "microbiology"],
  ["radbook-", "radiology"], ["rad-", "radiology"], ["srd-", "ss-radiology"],
  ["com-", "community-medicine"], ["psm-", "community-medicine"],
  ["fmt-", "forensic-medicine"], ["for-", "forensic-medicine"],
  ["ent-", "ent"], ["psy-", "psychiatry"], ["bio-", "biochemistry"],
  ["car-", "cardiology"], ["scs-", "ss-cardiology"],
  ["sge-", "ss-gastroenterology"], ["sne-", "ss-neurology"], ["neu-", "neurology"],
  ["snp-", "ss-nephrology"], ["sen-", "ss-endocrinology"], ["shm-", "ss-haematology"],
  ["shp-", "ss-hepatology"], ["sid-", "ss-infectious-diseases"], ["son-", "ss-medical-oncology"],
  ["spu-", "ss-pulmonology"], ["srh-", "ss-rheumatology-immunology"], ["scc-", "ss-critical-care"],
];

export function inferSubjectFromKey(key) {
  const k = String(key || "").toLowerCase();
  for (const [pre, subj] of PREFIX_SUBJECT) if (k.startsWith(pre)) return subj;
  return "";
}

const CANCER_RE = /\b(cancer|carcinoma|sarcoma|malignancy|malignant|neoplasm|tumor|lymphoma|leukemia|melanoma|myeloma)\b/;
const PREG_RE = /\b(pregnancy|pregnant|gestational|obstetric|maternal|intrapartum|postpartum|antenatal|labor|preeclampsia|eclampsia)\b/;
const PED_RE = /\b(pediatric|child|children|childhood|infant|neonatal|newborn)\b/;
const ADULT_RE = /\b(adult|elderly|geriatric)\b/;

export function buildMatcher(items) {
  const df = new Map();
  const byWord = new Map();
  const figIndex = items.map((f, idx) => {
    const tags = (f.tags || []).map((t, ti) => ({
      raw: t,
      norm: norm(t),
      origCount: words(t).length,
      ws: words(t).filter((w) => !STOP.has(w)),
      idx: ti,
    }));
    const titleWs = new Set(words(f.title).filter((w) => !STOP.has(w)));
    const allWs = new Set([...titleWs]);
    for (const tg of tags) for (const w of tg.ws) allWs.add(w);
    for (const w of allWs) {
      df.set(w, (df.get(w) || 0) + 1);
      if (!byWord.has(w)) byWord.set(w, []);
      byWord.get(w).push(idx);
    }
    return {
      f,
      tags,
      titleNorm: norm(f.title),
      titleWs,
      allTextNorm: norm(f.title + " " + (f.tags || []).join(" ")),
    };
  });

  const N = items.length || 1;
  const idf = (w) => Math.log((N + 1) / ((df.get(w) || 0) + 1)) + 1;

  function matchTarget(phrases, sysHint, max = 2) {
    const subPhrases = [];
    for (const p of phrases) {
      for (const part of String(p || "").replace(/\([^)]*\)/g, " ").split(/\s*(?:\/|,|;|:| - |\band\b|\bor\b)\s*/i)) {
        const n = norm(part);
        if (!n || n.length < 3) continue;
        const pws = new Set(words(n).filter((w) => !STOP.has(w) && w.length >= 2));
        if (pws.size) subPhrases.push({ norm: n, ws: pws });
      }
    }
    const targetWs = new Set();
    for (const sp of subPhrases) for (const w of sp.ws) targetWs.add(w);
    if (!targetWs.size) return [];

    // Candidate indices via inverted index (only figures sharing at least 1 non-stop word)
    const candSet = new Set();
    for (const w of targetWs) {
      const list = byWord.get(w);
      if (list) for (const idx of list) candSet.add(idx);
    }
    if (!candSet.size) return [];

    const tStr = phrases.map(norm).join(" ");
    const targetIsCancer = CANCER_RE.test(tStr);
    const targetIsPreg = PREG_RE.test(tStr) || sysHint === "obgyn" || sysHint === "obstetrics-gynaecology";
    const targetIsPed = PED_RE.test(tStr) || sysHint === "paediatrics" || sysHint === "child-health" || sysHint === "ss-neonatology";
    const compat = compatSystemsFor(sysHint);

    const scored = [];
    for (const idx of candSet) {
      const item = figIndex[idx];
      const sys = item.f.system;
      if (compat && !compat.has(sys)) continue;

      if (/\bmale\b|\btestis\b|\btesticular\b|\bscrot|\bprostat|\bpenis\b|\bepididym/.test(tStr) && sys === "Obstetrics and Gynaecology") continue;
      if (/\bfemale\b|\buter|\bovari|\bcervi|\bpregnan|\bplacenta|\bobstet|\bgynec/.test(tStr) && /\bmale\b|\btestis\b|\bprostat/.test(item.titleNorm)) continue;
      if (targetIsCancer && !CANCER_RE.test(item.allTextNorm)) continue;
      if (!targetIsPreg && PREG_RE.test(item.titleNorm)) continue;
      if (targetIsPed && ADULT_RE.test(item.titleNorm) && !PED_RE.test(item.titleNorm)) continue;

      let bestTagScore = 0;
      let matchedTagInTitle = false;

      for (const tg of item.tags) {
        if (!tg.ws.length) continue;
        // Require ALL non-stop words of the tag to fit inside a single sub-phrase
        const fitSub = subPhrases.find((sp) => tg.ws.every((w) => sp.ws.has(w)));
        if (!fitSub) continue;

        const inTitle = tg.ws.every((w) => item.titleWs.has(w)) || item.titleNorm.includes(tg.norm);
        const isPrimary = tg.idx <= 1;

        if (tg.ws.length === 1) {
          const w = tg.ws[0];
          if (GENERIC_SINGLE.has(w)) continue;
          // Reject multi-word tags whose stop words stripped down to a single word unless exact phrase matches
          if (tg.origCount >= 2 && !fitSub.norm.includes(tg.norm)) continue;
          if (!inTitle && !(tg.idx === 0 && fitSub.norm === tg.norm)) continue;
          if (idf(w) < 3.6) continue;
          const sc = (fitSub.norm === tg.norm ? 18 : 12) + idf(w) * 2.5 + (inTitle ? 10 : 0);
          if (sc > bestTagScore) { bestTagScore = sc; matchedTagInTitle = inTitle; }
        } else {
          const nonGen = tg.ws.filter((w) => !GENERIC_SINGLE.has(w));
          if (!nonGen.length && !inTitle) continue;
          const exactSub = fitSub.norm === tg.norm || fitSub.norm.includes(tg.norm) || (tg.norm.includes(fitSub.norm) && fitSub.ws.size >= 2);
          if (!inTitle && !isPrimary && !exactSub) continue;
          const sumIdf = tg.ws.reduce((a, w) => a + idf(w), 0);
          const sc = (exactSub ? 26 : 16) + sumIdf * 2.5 + (inTitle ? 12 : isPrimary ? 5 : 0);
          if (sc > bestTagScore) { bestTagScore = sc; matchedTagInTitle = inTitle; }
        }
      }
      if (bestTagScore <= 0) continue;

      const titleHits = [...targetWs].filter((w) => item.titleWs.has(w));
      const titleNonGen = titleHits.filter((w) => !GENERIC_SINGLE.has(w));
      if (!matchedTagInTitle && titleNonGen.length === 0 && titleHits.length < 2) continue;

      const titleBonus = titleHits.length * 3 + titleNonGen.length * 6;
      scored.push({
        id: item.f.id,
        titleNorm: item.titleNorm,
        score: bestTagScore + titleBonus,
      });
    }

    scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const out = [];
    for (const s of scored) {
      if (out.length >= max) break;
      // Avoid near-duplicate titles when picking the 2nd figure
      if (out.some((o) => o.titleNorm === s.titleNorm)) continue;
      out.push(s);
    }
    return out.map((o) => o.id);
  }

  return { matchTarget };
}

function readJSON(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function readJSONSafe(p) {
  try {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
  } catch {
    return null;
  }
}

function listJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
}

function compactFigure(f) {
  return {
    id: f.id,
    s: f.src,
    t: f.title,
    c: f.caption,
    a: f.alt,
    ar: f.ar,
    k: f.kind,
    o: f.origin || "StewardMD redrawn figure",
    tg: f.tags || [],
  };
}

function matchSpecialtyHost(root, modDir, sysHint, matchTarget) {
  const out = {};
  const lix = readJSONSafe(path.join(root, modDir, "learn/index.json"));
  if (lix) {
    const lMap = lix.lessons || {};
    const ids = new Set(Object.keys(lMap));
    for (const u of lix.units || []) for (const lid of u.lessons || []) ids.add(lid);
    for (const lid of ids) {
      let title = lMap[lid] && lMap[lid].title;
      if (!title) {
        const lDoc = readJSONSafe(path.join(root, modDir, "learn/lessons", lid + ".json"));
        title = lDoc && lDoc.title;
      }
      const en = (title && (title.en || title)) || "";
      if (!en) continue;
      const hits = matchTarget([en], sysHint, 2);
      if (hits.length) out["lesson:" + lid] = hits;
    }
  }
  const mcqIx = readJSONSafe(path.join(root, modDir, "decks/mcq/index.json"));
  if (mcqIx && Array.isArray(mcqIx.topics)) {
    for (const t of mcqIx.topics) {
      const en = (t.title && (t.title.en || t.title)) || t.id || "";
      const hits = matchTarget([en], sysHint, 2);
      if (hits.length) out["mcq:" + t.id] = hits;
    }
  }
  const singleMcq = readJSONSafe(path.join(root, modDir, "decks/mcq.json"));
  if (singleMcq && singleMcq.topics && !Array.isArray(singleMcq.topics)) {
    for (const [tid, label] of Object.entries(singleMcq.topics)) {
      const en = (label && (label.en || label)) || tid;
      const hits = matchTarget([en], sysHint, 2);
      if (hits.length) out["mcq:" + tid] = hits;
    }
  }
  const notesDoc = readJSONSafe(path.join(root, modDir, "notes.json"));
  if (notesDoc && Array.isArray(notesDoc.notes)) {
    for (const n of notesDoc.notes) {
      const t = (n.title && (n.title.en || n.title)) || "";
      const sub = (n.sub && (n.sub.en || n.sub)) || "";
      const hits = matchTarget([t, sub], sysHint, 2);
      if (hits.length) out["note:" + n.id] = hits;
    }
  }
  return out;
}

export function buildRedrawLinks(root = ROOT) {
  const rf = readJSON(path.join(root, "kb/imglib/redraw-figures.json")).items || [];
  const man = readJSON(path.join(root, "clinix/manifest.json"));
  const tax = readJSON(path.join(root, "prep/taxonomy.json"));
  const lix = (readJSON(path.join(root, "prep/lessons/v1/index.json")) || {}).modules || {};
  const cix = (readJSON(path.join(root, "prep/cards/v1/index.json")) || {}).modules || {};

  const byId = new Map(rf.map((f) => [f.id, f]));
  const { matchTarget } = buildMatcher(rf);

  const clinix = {};
  for (const s of man.systems || []) {
    if (s.module) {
      const ids = matchTarget([s.module.title], s.id, 2);
      if (ids.length) clinix[s.module.id] = ids;
    }
    for (const d of s.diseases || []) {
      const ids = matchTarget([d.title, d.subtitle], s.id, 2);
      if (ids.length) clinix[d.id] = ids;
    }
  }
  for (const p of man.presentations || []) {
    let pSys = "";
    try {
      const pDoc = readJSON(path.join(root, "clinix", p.file));
      pSys = (pDoc && pDoc.system) || "";
    } catch {}
    const ids = matchTarget([p.title], pSys, 2);
    if (ids.length) clinix[p.id] = ids;
  }

  const clinixSkills = {};
  for (const sp of man.skillPacks || []) {
    const doc = readJSONSafe(path.join(root, "clinix", sp.file));
    if (!doc || !doc.skills) continue;
    const arr = Array.isArray(doc.skills) ? doc.skills : Object.values(doc.skills);
    const sys = (sp.id === "core" || sp.id === "general") ? "" : sp.id;
    for (const sk of arr) {
      if (!sk || !sk.id || !sk.title) continue;
      const ids = matchTarget([sk.title], sys, 2);
      if (ids.length) clinixSkills[sk.id] = ids;
    }
  }

  const clinixStations = {};
  for (const s of man.systems || []) {
    for (const d of s.diseases || []) {
      const doc = readJSONSafe(path.join(root, "clinix", d.file));
      for (const st of (doc && doc.osce && doc.osce.stations) || []) {
        if (!st || !st.id) continue;
        const ids = matchTarget([st.title, st.task], s.id, 2);
        if (ids.length) clinixStations[st.id] = ids;
      }
    }
  }

  const modules = {};
  const modSubject = new Map();
  for (const b of tax.branches || []) {
    for (const s of b.subjects || []) {
      for (const sec of s.sections || []) {
        for (const m of sec.modules || []) {
          if (!modSubject.has(m.id)) modSubject.set(m.id, s.id);
          if (modules[m.id]) continue;
          const name = (m.name && (m.name.en || m.name)) || "";
          if (!name || /^Mixed practice/i.test(name)) continue;
          const ids = matchTarget([name], s.id, 2);
          if (ids.length) modules[m.id] = ids;
        }
      }
    }
  }
  for (const mid of Object.keys(cix)) {
    if (modules[mid]) continue;
    const subj = modSubject.get(mid) || inferSubjectFromKey(mid);
    const ids = matchTarget([mid.replace(/^[a-z]+-/, "").replace(/-/g, " ")], subj, 2);
    if (ids.length) modules[mid] = ids;
  }

  const lessons = {};
  for (const [key, meta] of Object.entries(lix)) {
    const title = (meta && meta.title) || "";
    if (!title || /^Mixed practice/i.test(title)) continue;
    const subj = (meta.module && modSubject.get(meta.module)) || inferSubjectFromKey(key) || inferSubjectFromKey(meta.module);
    const ids = matchTarget([title], subj, 2);
    if (ids.length) lessons[key] = ids;
  }

  // Knowledge Library: kb/diseases and kb/reference
  const kb = {};
  for (const subDir of ["kb/diseases", "kb/reference"]) {
    const dir = path.join(root, subDir);
    for (const fn of listJsonFiles(dir)) {
      const doc = readJSONSafe(path.join(dir, fn));
      if (!doc) continue;
      const id = doc.id || fn.replace(/\.json$/, "");
      if (kb[id]) continue;
      const phrases = [doc.name, ...(Array.isArray(doc.aliases) ? doc.aliases : [])].filter(Boolean);
      if (!phrases.length) continue;
      const compat = compatForKbSystem(doc.system);
      const ids = matchTarget(phrases, compat, 2);
      if (ids.length) kb[id] = ids;
    }
  }

  // Knowledge Library Clinical Protocols (covers orthopaedics, dermatology, paediatrics, etc.)
  const protocols = {};
  const protoDir = path.join(root, "kb/clinical-protocols");
  for (const fn of listJsonFiles(protoDir)) {
    const doc = readJSONSafe(path.join(protoDir, fn));
    if (!doc) continue;
    const id = doc.id || fn.replace(/\.json$/, "");
    const compat = compatForKbSystem(doc.subject);
    const ids = matchTarget([doc.title], compat, 2);
    if (ids.length) protocols[id] = ids;
  }

  // PrepNucleus Image Library atlases (ECG, Eye, Community Medicine)
  const atlases = {};
  const eyeAtlas = readJSONSafe(path.join(root, "prep/imglearn/eye.json"));
  if (eyeAtlas && Array.isArray(eyeAtlas.items)) {
    const allIds = matchTarget(["Ophthalmology", ...eyeAtlas.items.map((x) => x.dx)], "ophthalmology", 2);
    if (allIds.length) atlases.eye = allIds;
    const decks = [...new Set(eyeAtlas.items.map((x) => x.deck).filter(Boolean))];
    for (const dk of decks) {
      const ph = [dk, ...eyeAtlas.items.filter((x) => x.deck === dk).map((x) => x.dx)];
      const ids = matchTarget(ph, "ophthalmology", 2);
      if (ids.length) atlases["eye:" + dk] = ids;
    }
  }
  const psmAtlas = readJSONSafe(path.join(root, "prep/imglearn/psm.json"));
  if (psmAtlas && Array.isArray(psmAtlas.items)) {
    const allIds = matchTarget(["Community Medicine Epidemiology Biostatistics", ...psmAtlas.items.map((x) => x.dx)], "community-medicine", 2);
    if (allIds.length) atlases.psm = allIds;
    const decks = [...new Set(psmAtlas.items.map((x) => x.deck).filter(Boolean))];
    for (const dk of decks) {
      const ph = [dk, ...psmAtlas.items.filter((x) => x.deck === dk).map((x) => x.dx)];
      const ids = matchTarget(ph, "community-medicine", 2);
      if (ids.length) atlases["psm:" + dk] = ids;
    }
  }
  const kxPath = path.join(root, "kardiox-content.js");
  if (fs.existsSync(kxPath)) {
    const kxSrc = fs.readFileSync(kxPath, "utf8");
    const ecgEntries = [...kxSrc.matchAll(/"title":"([^"]+)","category":"([^"]+)"/g)].map((m) => ({ title: m[1], cat: m[2] }));
    if (ecgEntries.length) {
      const allIds = matchTarget(["Electrocardiogram ECG", ...ecgEntries.map((x) => x.title)], "cardiology", 2);
      if (allIds.length) atlases.ecg = allIds;
      const cats = [...new Set(ecgEntries.map((x) => x.cat).filter(Boolean))];
      for (const cat of cats) {
        const ph = [cat, ...ecgEntries.filter((x) => x.cat === cat).map((x) => x.title)];
        const ids = matchTarget(ph, "cardiology", 2);
        if (ids.length) atlases["ecg:" + cat] = ids;
      }
    }
  }

  // Specialty modules matching the redrawn textbook figures
  const narke = matchSpecialtyHost(root, "narke", "anaesthesia", matchTarget);
  const tokos = matchSpecialtyHost(root, "tokos", "obstetrics-gynaecology", matchTarget);
  const ophthalmos = matchSpecialtyHost(root, "ophthalmos", "ophthalmology", matchTarget);

  // Neonatal / Paediatrics screens (strictly Paediatrics system figures to avoid adult/OB false positives)
  const neo = {};
  const neoSys = new Set(["Paediatrics"]);
  const neoBili = readJSONSafe(path.join(root, "data/neo/bili.json"));
  if (neoBili) {
    const ids = matchTarget(["Bhutani Hour-Specific Neonatal Total Serum Bilirubin Nomogram", "Neonatal Hyperbilirubinemia", "Neonatal Cholestasis"], neoSys, 2);
    if (ids.length) neo.bili = ids;
  }
  const neoScores = readJSONSafe(path.join(root, "data/neo/scores.json"));
  if (neoScores && Array.isArray(neoScores.scores)) {
    const allIds = matchTarget(["Expanded Apgar Scoring", "Neonatal Encephalopathy", ...neoScores.scores.map((s) => s.name)], neoSys, 2);
    if (allIds.length) neo.scores = allIds;
    for (const sc of neoScores.scores) {
      const ids = matchTarget([sc.name, sc.purpose], neoSys, 2);
      if (ids.length) neo["scores:" + sc.id] = ids;
    }
  }
  const neoMs = readJSONSafe(path.join(root, "data/neo/milestones.json"));
  if (neoMs) {
    const ids = matchTarget(["Speech-Language and Audiologic Referral", "Developmental Milestones"], neoSys, 2);
    if (ids.length) neo["growth:ms"] = ids;
  }
  const neoRx = readJSONSafe(path.join(root, "data/neo/reflexes.json"));
  if (neoRx && Array.isArray(neoRx.reflexes)) {
    const ids = matchTarget(["Primitive Reflexes", ...neoRx.reflexes.map((r) => r.name)], neoSys, 2);
    if (ids.length) neo["growth:rx"] = ids;
  }

  const usedIds = new Set();
  for (const map of [clinix, clinixSkills, clinixStations, modules, lessons, kb, protocols, atlases, narke, tokos, ophthalmos, neo]) {
    for (const ids of Object.values(map)) for (const id of ids) usedIds.add(id);
  }
  const figures = {};
  for (const id of [...usedIds].sort()) {
    const f = byId.get(id);
    if (f) figures[id] = compactFigure(f);
  }

  return {
    v: 1,
    origin: "StewardMD redrawn figure",
    counts: {
      figures: Object.keys(figures).length,
      clinix: Object.keys(clinix).length,
      clinixSkills: Object.keys(clinixSkills).length,
      clinixStations: Object.keys(clinixStations).length,
      lessons: Object.keys(lessons).length,
      modules: Object.keys(modules).length,
      kb: Object.keys(kb).length,
      protocols: Object.keys(protocols).length,
      atlases: Object.keys(atlases).length,
      narke: Object.keys(narke).length,
      tokos: Object.keys(tokos).length,
      ophthalmos: Object.keys(ophthalmos).length,
      neo: Object.keys(neo).length,
    },
    figures,
    clinix,
    clinixSkills,
    clinixStations,
    lessons,
    modules,
    kb,
    protocols,
    atlases,
    narke,
    tokos,
    ophthalmos,
    neo,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const oi = process.argv.indexOf("--out");
  const outPath = oi >= 0 ? path.resolve(process.argv[oi + 1]) : path.join(ROOT, "kb/imglib/redraw-figures-links.json");
  const data = buildRedrawLinks(ROOT);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const body = JSON.stringify(data);
  fs.writeFileSync(outPath, body);
  if (!process.argv.includes("--quiet")) {
    const c = data.counts;
    console.log(
      `redraw-figures-links: ${c.figures} unique figures -> ` +
      `clinix ${c.clinix} (skills ${c.clinixSkills}, stations ${c.clinixStations}), ` +
      `prep (lessons ${c.lessons}, modules ${c.modules}, atlases ${c.atlases}), ` +
      `kb ${c.kb} (protocols ${c.protocols}), ` +
      `narke ${c.narke}, tokos ${c.tokos}, ophthalmos ${c.ophthalmos}, neo ${c.neo} ` +
      `(${Math.round(Buffer.byteLength(body) / 1024)} KB) -> ${outPath}`
    );
  }
}
