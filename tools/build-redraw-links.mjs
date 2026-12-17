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
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DOC_PREFIX = "title: none | text: ";
export const QUERY_PREFIX = "task: search result | query: ";
export const EMB_DIMS = 768;
export const DEFAULT_EMB_MODEL = "/Users/mkk/emb-bench/embeddinggemma-2-UD-Q5_K_XL.gguf";
export const DEFAULT_LLAMA_SERVER = "/Users/mkk/emb-bench/llama.cpp/build/bin/llama-server";
export const DEFAULT_EMB_CACHE_DIR = path.join(process.env.HOME || "/Users/mkk", "prep-data/imgbank/cache");

export function norm(s) {
  return String(s || "").toLowerCase()
    .replace(/[\u2019'"]/g, "")
    .replace(/\bpaed/g, "ped").replace(/\bhaem/g, "hem").replace(/\banaes/g, "anes")
    .replace(/\bgynaec/g, "gynec").replace(/\boesoph/g, "esoph").replace(/\bfoet/g, "fet")
    .replace(/\bcaesar/g, "cesar").replace(/\bleukaem/g, "leukem")
    .replace(/oedema/g, "edema").replace(/anaemia/g, "anemia").replace(/diarrhoea/g, "diarrhea")
    .replace(/tumour/g, "tumor").replace(/labour/g, "labor").replace(/praevia/g, "previa")
    .replace(/([a-z]{3,})isation\b/g, "$1ization")
    .replace(/([a-z]{3,})ising\b/g, "$1izing")
    .replace(/([a-z]{3,})ised\b/g, "$1ized")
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
  "mechanism", "mechanisms", "agent", "agents", "pattern", "patterns", "type", "types", "stage", "stages", "criteria", "criterion", "comparison", "versus", "vs",
  "manifestation", "manifestations", "characteristic", "characteristics", "spectrum", "relationship", "relationships", "distribution", "implication", "implications",
  "dynamic", "dynamics", "cascade", "model", "models", "pathway", "concept", "concepts", "strategy", "strategies", "scalar", "scalars"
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
  "vascular", "systemic", "deformity", "deformities", "neuromodulation", "stimulation", "preparedness", "provider", "regulation", "palsy", "neuropathy", "plexus",
  "tenderness", "prolapse", "pressure", "exertion", "exertional", "exercise", "rotational", "osteotomy"
].map(stemWord));

/* imgbank8 Phase 2: words that never count as a shared SPECIFIC topic term in the no-orphans fallback
 * (on top of STOP and GENERIC_SINGLE). A disease, procedure, organ structure, drug or test name must be shared. */
const FALLBACK_GENERIC = new Set([
  "skin", "tissue", "pain", "child", "infant", "infantile", "level", "lesion", "facial", "image", "photo", "photograph", "picture",
  "micrograph", "histology", "histological", "histologic", "histopathology", "histopathological", "section", "view", "finding", "appearance",
  "patient", "abnormal", "example", "tool", "equipment", "instrument", "device", "surgical", "medical", "clinical", "diagnostic", "examination",
  "structure", "specimen", "sample", "wall", "region", "area", "left", "right", "anterior", "posterior", "superior", "inferior", "lateral",
  "medial", "proximal", "distal", "small", "large", "diffuse", "focal", "case", "presence", "swollen", "swelling", "enlarged", "enlargement",
  "thickening", "thickened", "change", "changes", "site", "part", "body", "organ", "layer", "surface", "shape", "size", "color", "colour",
  // imgbank8 Phase 3 audit: modifier words that produced wrong fallback links (defect/closure, suspected, clearance, lumbar plexus vs lumbar hernia,
  // flexion-rotation vs flexion-distraction, avulsion) and similar qualifiers
  "defect", "closure", "suspected", "clearance", "lumbar", "thoracic", "cervical", "sacral", "flexion", "extension", "rotation", "avulsion",
  "volume", "distribution", "peak", "onset", "time", "rate", "dose", "concentration", "pressure", "flow", "space", "support", "central", "peripheral",
  "weight", "vector", "shaft", "birth", "sleep", "beam", "pulse", "resistance", "breathing", "positioning", "tracing", "boundary", "boundaries",
  "approach", "algorithm", "recording", "recordings", "technique", "method", "principle", "measurement", "monitoring", "classification",
  "induced", "associated", "related", "mediated", "dependent", "resistant", "refractory", "recurrent", "idiopathic", "unknown", "unspecified"
].map(stemWord));

/* Cosine floor for a fallback placement. Normal matching accepts a figure from cosine 0.72 (tagCosFloor, figure has a tag hit)
 * and 0.77 (semFloor, no tag hit). A fallback is kept only at or above this value AND with a shared specific term. */
export const FALLBACK_COS_FLOOR = 0.70;

/* Kinds that are diagnostic images (a photo or tracing of a real patient or specimen). */
const DIAG_KINDS = new Set(["clinical_photo", "microscopy", "ecg_tracing", "histopathology", "histology", "xray", "x_ray", "radiograph", "ct", "mri", "ultrasound", "fundus", "imaging"]);
const DIAG_UNTYPED_KINDS = new Set(["", "other"]);
const DIAG_TEXT_RE = /\b(clinical photo|clinical photograph|histopatholog\w*|histolog\w*|micrograph|biopsy|x ray|xray|radiograph\w*|ct scan|ct|mri|ultrasound|sonogra\w*|fundus|fundoscop\w*|ecg|electrocardiogra\w*|angiogra\w*|endoscop\w*|dermoscop\w*)\b/;
/* A caption sentence that mentions a disease only to contrast it does not name THAT disease. */
const HEDGE_RE = /\b(differential|differentiat\w*|mimic\w*|resembl\w*|look alike|lookalike|simulat\w*|distinguish\w*|confus\w*|versus|vs|rule out|ruled out|unlike|instead of|other than|contrast(?:ed)? with|compared with|as opposed to)\b/;

/* Place buckets that are galleries or procedures rather than a disease or topic page: the diagnostic-name rule does not apply. */
const DIAG_EXEMPT_BUCKETS = new Set(["atlases", "protocols", "neo", "clinixSkills"]);

export function isDiagnosticFigure(f) {
  const kind = String((f && f.kind) || "");
  if (DIAG_KINDS.has(kind)) return true;
  if (DIAG_UNTYPED_KINDS.has(kind)) return DIAG_TEXT_RE.test(norm((f && f.title) || ""));
  return false;
}

/* Word sets in which a place name must appear for a diagnostic image: title + alt + tags (unconditional), and each caption sentence
 * that is not a differential or look-alike remark. */
export function figureNameSets(f) {
  const sets = [];
  const head = new Set(words([f.title || "", f.alt || "", ...(f.tags || [])].join(" ")));
  sets.push(head);
  for (const sent of String(f.caption || "").split(/(?<=[.;!?])\s+/)) {
    const n = norm(sent);
    if (!n || HEDGE_RE.test(n)) continue;
    sets.push(new Set(words(sent)));
  }
  return sets;
}

export function splitSubPhrases(phrases) {
  const subPhrases = [];
  for (const p of phrases || []) {
    const parts = String(p || "").replace(/\([^)]*\)/g, " ").split(/\s*(?:\/|,|;|:| - |\band\b|\bor\b)\s*/i);
    // imgbank8 Phase 3: remember when a name is only a FRAGMENT of a longer title ("Pterygium and degenerations" -> "degenerations"):
    // a one-word fragment is too weak to name a disease for a diagnostic image (see figureNamesPlace).
    const split = parts.filter((x) => x && x.trim()).length > 1;
    let first = true;
    for (const part of parts) {
      const n = norm(part);
      if (!n || n.length < 3) continue;
      const rawWs = words(n);
      const pws = new Set(rawWs.filter((w, wi) => (!STOP.has(w) && w.length >= 2) || (wi > 0 && /^(type|stage|grade|class|group|factor)$/.test(rawWs[wi - 1]) && /^[1-9ivx]+$/.test(w))));
      if (pws.size) {
        subPhrases.push({ norm: n, ws: pws, frag: split, first, acr: /^[A-Z][A-Z0-9]{2,}$/.test(String(part).trim()) });
        first = false;
      }
    }
  }
  return subPhrases;
}

/* A name that may identify a disease for a diagnostic image: a whole name, a fragment of two or more content words, the FIRST fragment of a
 * title, or an upper-case acronym (DRESS). A later one-word fragment (the "degenerations" of "Pterygium and degenerations") never counts,
 * and a first one-word fragment that is a generic word (skin, acute, injury) does not either. */
function strongName(sp) {
  if (!sp.frag || sp.ws.size >= 2 || sp.acr) return true;
  if (!sp.first) return false;
  const w = [...sp.ws][0];
  return !(GENERIC_SINGLE.has(w) || FALLBACK_GENERIC.has(w));
}

/* True when the figure's title, alt, tags or a non-hedged caption sentence contains every content word of one name of the place. */
export function figureNamesPlace(nameSets, subPhrases) {
  if (!subPhrases || !subPhrases.length) return false;
  for (const sp of subPhrases) {
    if (!strongName(sp)) continue;
    for (const set of nameSets) {
      let all = true;
      for (const w of sp.ws) if (!set.has(w)) { all = false; break; }
      if (all) return true;
    }
  }
  return false;
}

const SYS_GROUPS = {
  respiratory: ["Respiratory", "Critical Care", "Emergency and Critical Care", "Anaesthesia", "Radiology", "Paediatrics", "Infectious Diseases", "Physiology", "Medicine", "Clinical Skills", "Pharmacology", "Oncology"],
  cardiovascular: ["Cardiology", "Emergency and Critical Care", "Anaesthesia", "Pharmacology", "Physiology", "Paediatrics", "Medicine", "Clinical Skills", "Radiology", "Dermatology"],
  abdomen: ["Gastroenterology", "Surgery", "Infectious Diseases", "Radiology", "Paediatrics", "Medicine", "Clinical Skills", "Oncology"],
  gastroenterology: ["Gastroenterology", "Surgery", "Infectious Diseases", "Radiology", "Paediatrics", "Medicine", "Oncology", "Physiology"],
  neurology: ["Neurology", "Anatomy", "Physiology", "Emergency and Critical Care", "Paediatrics", "Anaesthesia", "Orthopaedics and Rheumatology", "Medicine", "Radiology", "Oncology"],
  obgyn: ["Obstetrics and Gynaecology", "Paediatrics", "Endocrine and Metabolic", "Surgery", "Haematology", "Pharmacology", "Anatomy", "Radiology", "Oncology", "Physiology"],
  paediatrics: ["Paediatrics", "Infectious Diseases", "Emergency and Critical Care", "Anaesthesia", "Obstetrics and Gynaecology", "Neurology", "Cardiology", "Respiratory", "Haematology", "Endocrine and Metabolic", "Gastroenterology", "Renal and Urology", "Dermatology", "Orthopaedics and Rheumatology", "Radiology", "Physiology"],
  surgery: ["Surgery", "Orthopaedics and Rheumatology", "Gastroenterology", "Renal and Urology", "Anaesthesia", "Emergency and Critical Care", "Oncology", "Anatomy", "Clinical Skills", "Radiology", "Medicine", "Obstetrics and Gynaecology"],
  anaesthesia: ["Anaesthesia", "Emergency and Critical Care", "Physiology", "Pharmacology", "Cardiology", "Respiratory", "Anatomy", "Clinical Skills", "Neurology", "Medicine"],
  ophthalmology: ["Eye", "Neurology", "Anatomy", "Radiology"],
  dermatology: ["Dermatology", "Infectious Diseases", "Pathology and Immunology", "Pharmacology", "Medicine"],
  orthopaedics: ["Orthopaedics and Rheumatology", "Anatomy", "Surgery", "Paediatrics", "Radiology"],
  "infectious-diseases": ["Infectious Diseases", "Paediatrics", "Dermatology", "Respiratory", "Community Medicine", "Pharmacology", "Obstetrics and Gynaecology", "Medicine", "Radiology"],
  microbiology: ["Infectious Diseases", "Dermatology", "Respiratory", "Pathology and Immunology", "Clinical Skills", "Pharmacology", "Medicine"],
  pharmacology: ["Pharmacology", "Anaesthesia", "Cardiology", "Respiratory", "Infectious Diseases", "Emergency and Critical Care", "Neurology", "Endocrine and Metabolic", "Eye", "Medicine", "Dermatology", "Oncology", "Renal and Urology", "Gastroenterology", "Anatomy"],
  physiology: ["Physiology", "Cardiology", "Respiratory", "Neurology", "Renal and Urology", "Endocrine and Metabolic", "Anaesthesia", "Haematology", "Gastroenterology", "Pharmacology", "Anatomy", "Medicine", "Paediatrics"],
  anatomy: ["Anatomy", "Orthopaedics and Rheumatology", "Neurology", "Eye", "ENT and Head and Neck", "Surgery", "Obstetrics and Gynaecology", "Renal and Urology", "Respiratory", "Cardiology", "Gastroenterology", "Radiology", "Physiology", "Anaesthesia"],
  radiology: ["Radiology", "Orthopaedics and Rheumatology", "Respiratory", "Emergency and Critical Care", "Surgery", "Neurology", "Cardiology", "Gastroenterology", "Obstetrics and Gynaecology", "Paediatrics", "Anatomy", "Oncology", "Medicine", "Renal and Urology", "ENT and Head and Neck"],
  "community-medicine": ["Community Medicine", "Infectious Diseases", "Paediatrics", "Obstetrics and Gynaecology", "Medicine"],
  "forensic-medicine": ["Forensic and Toxicology", "Emergency and Critical Care", "Pharmacology", "Medicine"],
  haematology: ["Haematology", "Paediatrics", "Oncology", "Obstetrics and Gynaecology", "Pathology and Immunology", "Medicine"],
  oncology: ["Oncology", "Haematology", "Obstetrics and Gynaecology", "Surgery", "Dermatology", "Paediatrics", "Medicine", "Radiology"],
  endocrinology: ["Endocrine and Metabolic", "Obstetrics and Gynaecology", "Paediatrics", "Pharmacology", "Physiology", "Medicine"],
  nephrology: ["Renal and Urology", "Paediatrics", "Physiology", "Emergency and Critical Care", "Medicine", "Radiology"],
  rheumatology: ["Orthopaedics and Rheumatology", "Pathology and Immunology", "Dermatology", "Paediatrics", "Medicine", "Radiology"],
  ent: ["ENT and Head and Neck", "Paediatrics", "Anaesthesia", "Anatomy", "Radiology", "Oncology"],
  "critical-care": ["Emergency and Critical Care", "Anaesthesia", "Respiratory", "Cardiology", "Infectious Diseases", "Paediatrics", "Physiology", "Medicine", "Radiology", "Anatomy"],
  psychiatry: ["Neurology", "Pharmacology", "Paediatrics", "Medicine"],
  biochemistry: ["Biochemistry", "Endocrine and Metabolic", "Haematology", "Paediatrics", "Medicine"],
  pathology: ["Pathology and Immunology", "Haematology", "Oncology", "Dermatology", "Infectious Diseases", "Neurology", "Medicine"]
};

export function compatSystemsFor(hint) {
  if (hint instanceof Set) return hint;
  const s = String(hint || "").toLowerCase().trim();
  if (!s || s === "general" || s === "medicine" || s === "adult-health-medicine" || s === "ss-general-medicine" || s === "mcc-acute-care" || s === "mcc-chronic-care") {
    return null; // broad medical subjects may draw across all clinical systems (subject to population/gender/topic guards)
  }
  const base = s.replace(/^(?:plab|mrcs|mrcp|ss)-/, "");
  if (SYS_GROUPS[base]) return new Set(SYS_GROUPS[base]);
  if (base === "obstetrics-gynaecology" || base === "obg" || base === "gynaecological-oncology" || base === "fetal-medicine" || base === "womens-health" || base === "reproductive-medicine") return new Set(SYS_GROUPS.obgyn);
  if (base === "child-health" || base === "neonatology" || base === "paediatric-anaesthesia") return new Set(SYS_GROUPS.paediatrics);
  if (base === "paediatric-cardiology") return new Set([...SYS_GROUPS.paediatrics, ...SYS_GROUPS.cardiovascular]);
  if (base === "paediatric-surgery" || base === "paediatric-orthopaedics") return new Set([...SYS_GROUPS.paediatrics, ...SYS_GROUPS.surgery, ...SYS_GROUPS.orthopaedics]);
  if (base === "paediatric-radiology") return new Set([...SYS_GROUPS.paediatrics, ...SYS_GROUPS.radiology]);
  if (base.startsWith("paediatric-")) return new Set(SYS_GROUPS.paediatrics);
  if (base === "pulmonology") return new Set(SYS_GROUPS.respiratory);
  if (base === "cardiology" || base === "ctvs" || base === "cardiac-anaesthesia") return new Set(SYS_GROUPS.cardiovascular);
  if (base === "hepatology") return new Set(SYS_GROUPS.gastroenterology);
  if (base === "neurosurgery" || base === "neuroanaesthesia") return new Set(SYS_GROUPS.neurology);
  if (base === "hand-surgery" || base === "adult-health-surgery" || base === "general-surgery" || base === "gi-surgery") return new Set(SYS_GROUPS.surgery);
  if (base === "surgical-gastroenterology") return new Set([...SYS_GROUPS.surgery, ...SYS_GROUPS.gastroenterology]);
  if (base === "surgical-oncology") return new Set([...SYS_GROUPS.surgery, ...SYS_GROUPS.oncology]);
  if (base === "plastic-surgery") return new Set([...SYS_GROUPS.surgery, "Dermatology"]);
  if (base === "urology") return new Set(["Renal and Urology", "Surgery", "Paediatrics", "Oncology", "Radiology"]);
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
  ["ahm-", "medicine"], ["med-", "medicine"], ["sgm-", "medicine"], ["mgeri-", "medicine"], ["mcc-", "medicine"],
  ["ahs-", "surgery"], ["sur-", "surgery"], ["sgs-", "surgery"], ["ssg-", "surgery"], ["sva-", "surgery"], ["spl-", "ss-plastic-surgery"], ["hnd-", "hand-surgery"],
  ["obg-", "obstetrics-gynaecology"], ["obs-", "obstetrics-gynaecology"], ["sob-", "obstetrics-gynaecology"], ["sgo-", "ss-gynaecological-oncology"], ["srm-", "ss-reproductive-medicine"], ["rep-", "ss-reproductive-medicine"], ["gyn-", "ss-gynaecological-oncology"], ["wh-", "womens-health"],
  ["ped-", "paediatrics"], ["pae-", "paediatrics"], ["sps-", "ss-paediatric-surgery"], ["prd-", "ss-paediatric-radiology"], ["pnp-", "ss-paediatric-nephrology"], ["pcc-", "paediatrics"], ["pcd-", "ss-paediatric-cardiology"], ["pen-", "ss-paediatric-endocrinology"], ["pgt-", "ss-paediatric-gastroenterology"], ["phm-", "paediatrics"], ["php-", "paediatrics"], ["pnr-", "ss-paediatric-neurology"], ["pon-", "paediatrics"], ["por-", "ss-paediatric-orthopaedics"], ["ch-", "child-health"], ["neo-", "neonatology"], ["cap-", "paediatrics"],
  ["ort-", "orthopaedics"], ["oph-", "ophthalmology"], ["mopht-", "ophthalmology"], ["der-", "dermatology"], ["mderm-", "dermatology"],
  ["ane-", "anaesthesia"], ["ans-", "anaesthesia"], ["nan-", "neuroanaesthesia"], ["pan-", "paediatric-anaesthesia"], ["can-", "cardiac-anaesthesia"], ["tan-", "anaesthesia"],
  ["ana-", "anatomy"], ["phy-", "physiology"], ["mbsci-", "basic-science"],
  ["pha-", "pharmacology"], ["mphar-", "pharmacology"], ["cph-", "pharmacology"],
  ["pat-", "pathology"], ["mic-", "microbiology"], ["vir-", "microbiology"],
  ["radbook-", "radiology"], ["rad-", "radiology"], ["srd-", "ss-radiology"],
  ["com-", "community-medicine"], ["psm-", "community-medicine"], ["cm-", "community-medicine"], ["phe-", "population-health-and-ethics"], ["mstat-", "biostatistics"], ["sbs-", "biostatistics"],
  ["fmt-", "forensic-medicine"], ["for-", "forensic-medicine"],
  ["ent-", "ent"], ["hnc-", "head-neck-surgery"],
  ["psy-", "psychiatry"], ["mpsyc-", "psychiatry"], ["gmh-", "psychiatry"], ["mh-", "psychiatry"],
  ["bio-", "biochemistry"],
  ["car-", "cardiology"], ["scs-", "ss-cardiology"], ["mcard-", "cardiology"], ["sct-", "ss-ctvs"],
  ["sge-", "ss-gastroenterology"], ["mgas-", "gastroenterology"], ["sgi-", "ss-surgical-gastroenterology"],
  ["sne-", "ss-neurology"], ["neu-", "neurology"], ["mneur-", "neurology"], ["sns-", "neurosurgery"],
  ["snp-", "ss-nephrology"], ["mneph-", "nephrology"],
  ["sen-", "ss-endocrinology"], ["mendo-", "endocrinology"],
  ["shm-", "ss-haematology"], ["mhaem-", "haematology"],
  ["shp-", "ss-hepatology"],
  ["sid-", "ss-infectious-diseases"], ["minf-", "infectious-diseases"],
  ["son-", "ss-medical-oncology"], ["onc-", "oncology"], ["sso-", "ss-surgical-oncology"],
  ["spu-", "ss-pulmonology"], ["mresp-", "respiratory"],
  ["srh-", "ss-rheumatology-immunology"], ["mrheu-", "rheumatology"],
  ["scc-", "ss-critical-care"],
];

export function inferSubjectFromKey(key) {
  const k = String(key || "").toLowerCase();
  for (const [pre, subj] of PREFIX_SUBJECT) if (k.startsWith(pre)) return subj;
  return "";
}

const CANCER_RE = /\b(cancer|carcinoma|sarcoma|malignancy|malignant(?!\s+(?:hyperthermia|hypertension|otitis|hyperpyrexia))|neoplasm|tumor|lymphoma|leukemia|melanoma|myeloma)\b/;
const PREG_RE = /\b(pregnancy|pregnant|gestational|obstetric|maternal|intrapartum|postpartum|antenatal|labor|preeclampsia|eclampsia)\b/;
const PED_RE = /\b(pediatric|child|children|childhood|infant|neonatal|newborn)\b/;
const ADULT_RE = /\b(adult|elderly|geriatric)\b/;

export function figureVersion(f) {
  if (f && f.version != null) return Number(f.version) || 1;
  return (f && (f.v1 || /-v2$/.test(String(f.id || "")))) ? 2 : 1;
}

export function figureBaseId(f) {
  return String((f && (f.v1 || f.id)) || "").replace(/-(?:v2|g)$/, "");
}

/* Link-placement preference: paired/standalone v2 drawings (3) > paired v1 / premium photos (2) > Gemini -g alternates (1). */
export function figureLinkPriority(f) {
  const id = String((f && f.id) || "");
  if (/-g$/.test(id)) return 1;
  return figureVersion(f) >= 2 ? 3 : 2;
}

export function buildMatcher(items, opts = {}) {
  const df = new Map();
  const capAltDf = new Map();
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
    const capAltWs = new Set(words([f.caption || "", f.alt || ""].join(" ")).filter((w) => !STOP.has(w)));
    const allWs = new Set([...titleWs]);
    for (const tg of tags) for (const w of tg.ws) allWs.add(w);
    for (const w of allWs) {
      df.set(w, (df.get(w) || 0) + 1);
      if (!byWord.has(w)) byWord.set(w, []);
      byWord.get(w).push(idx);
    }
    for (const w of capAltWs) {
      capAltDf.set(w, (capAltDf.get(w) || 0) + 1);
    }
    const titleNorm = norm(f.title);
    const allTextNorm = norm(f.title + " " + (f.tags || []).join(" "));
    return {
      f,
      baseId: figureBaseId(f),
      version: figureVersion(f),
      priority: figureLinkPriority(f),
      tags,
      titleNorm,
      titleWs,
      capAltWs,
      allWs,
      allTextNorm,
      gFemaleTitle: /\bfemale\b|\bwoman\b|\bwomen\b|\buter|\bovari|\bcervi|\bpregnan|\bamenorrhea/.test(titleNorm),
      gMaleTitle: /\bmale\b|\btestis\b|\btesticular\b|\bprostat/.test(titleNorm),
      gPregTitle: PREG_RE.test(titleNorm),
      gCancerAll: CANCER_RE.test(allTextNorm),
      gAdultTitle: ADULT_RE.test(titleNorm),
      gPedTitle: PED_RE.test(titleNorm),
      gShortStatureTitle: /\bshort stature\b|\bconstitutional delay\b/.test(titleNorm),
      gTallStatureTitle: /\btall stature\b|\bovergrowth\b/.test(titleNorm),
      gGabaATitle: /\bgaba a\b/.test(titleNorm),
      gGabaBTitle: /\bgaba b\b/.test(titleNorm),
      gPlacentaPartTitle: /\bparturition\b|\bplacental?\b/.test(titleNorm),
      gVertTalusTitle: /\bvertical talus\b/.test(titleNorm),
      gClubfootTitle: /\bclubfoot\b|\btalipes\b/.test(titleNorm),
      gPemphVulgTitle: /\bpemphigus vulgaris\b/.test(titleNorm),
      gPemphOtherTitle: /\biga pemphigus\b|\bpemphigus foliaceus\b|\bbullous pemphigoid\b|\bparaneoplastic pemphigus\b/.test(titleNorm),
      gAdultFluidCap: /\b(1,?000\s*ml|500\s*ml\s*colloid|sbp\s*<\s*90)\b/i.test(f.caption || ""),
      gAtopicDermTitle: /\batopic dermatitis\b/.test(titleNorm),
      gHyperIgeAll: /\bhyper ige\b|\bjob\b/.test(allTextNorm),
      gPlacentaTitle: /\bplacenta\b/.test(titleNorm),
      isDiag: isDiagnosticFigure(f),
      nameSets: figureNameSets(f), // every figure (the fallback needs it too); the gate itself applies to diagnostic images only
      gAtonyAll: /\batony\b/.test(allTextNorm),
      gEcgAll: f.kind === "ecg" || /\becg\b|\belectrocardiogra|\brhythm\b|\btracing\b|\bqrs\b|\bp wave\b|\bt wave\b|\bst segment\b|\binterval\b|\bblock\b|\bfibrillation\b|\bflutter\b|\btachycardia\b/.test(allTextNorm),
    };
  });

  const N = items.length || 1;
  const idf = (w) => Math.log((N + 1) / ((df.get(w) || 0) + 1)) + 1;
  const capAltIdf = (w) => Math.log((N + 1) / ((capAltDf.get(w) || 0) + (df.get(w) || 0) + 1)) + 1;

  function buildTargetContext(phrases, sysHint, embedText = "", placeMeta = null) {
    const tStr = phrases.map(norm).join(" ");
    const sysLower = typeof sysHint === "string" ? sysHint.toLowerCase() : "";
    const targetIsCancer = CANCER_RE.test(tStr);
    const targetIsPreg = PREG_RE.test(tStr) || /\b(obgyn|obstetrics|womens-health|obg|reproductive-medicine|gynaecological-oncology|fetal-medicine)\b/.test(sysLower);
    const targetIsPed = PED_RE.test(tStr) || /\b(paediatrics|child-health|neonatology|paediatric)\b/.test(sysLower);
    const targetIsAdultOnly = ADULT_RE.test(tStr) && !PED_RE.test(tStr) && !targetIsPed;
    const compat = compatSystemsFor(sysHint);
    const isEcgAtlas = !!(placeMeta && placeMeta.bucket === "atlases" && /^ecg\b/.test(String(placeMeta.id || "")));
    const embedWs = new Set(words(embedText || phrases.join(" ")).filter((w) => !STOP.has(w) && w.length >= 3));
    const subPhrases = splitSubPhrases(phrases);
    const nameWs = new Set();
    for (const sp of subPhrases) for (const w of sp.ws) nameWs.add(w);
    return {
      subPhrases, nameWs, diagGate: !!(placeMeta && placeMeta.diagGate),
      tStr, targetIsCancer, targetIsPreg, targetIsPed, targetIsAdultOnly, compat, isEcgAtlas, embedWs,
      tMale: /\bmale\b|\btestis\b|\btesticular\b|\bscrot|\bprostat|\bpenis\b|\bepididym/.test(tStr),
      tFemale: /\bfemale\b|\buter|\bovari|\bcervi|\bpregnan|\bplacenta|\bobstet|\bgynec|\bamenorrhea/.test(tStr),
      tTallStature: /\btall stature\b|\bovergrowth\b/.test(tStr),
      tShortStature: /\bshort stature\b|\bconstitutional delay\b/.test(tStr),
      tGabaA: /\bgaba a\b/.test(tStr),
      tGabaB: /\bgaba b\b/.test(tStr),
      tPlacentaPart: /\bplacenta|\bparturition\b/.test(tStr),
      tClubfoot: /\bclubfoot\b|\btalipes\b/.test(tStr),
      tVertTalus: /\bvertical talus\b/.test(tStr),
      tPemphOther: /\biga pemphigus\b|\bpemphigus foliaceus\b|\bbullous pemphigoid\b|\bparaneoplastic pemphigus\b/.test(tStr),
      tPemphVulg: /\bpemphigus vulgaris\b/.test(tStr),
      tHyperIgeJob: /\bhyper ige\b|\bjob syndrome\b/.test(tStr),
      tAtopicPreg: /\batopic eruption of pregnancy\b|\batopic dermatitis of pregnancy\b/.test(tStr),
      tUterineAtony: /\buterine atony\b/.test(tStr),
    };
  }

  function passesClinicalGuards(item, ctx, optsGuard = {}) {
    const checkCompat = optsGuard.checkCompat !== false;
    const strictSubtype = optsGuard.strictSubtype !== false;
    const sys = item.f.system;
    if (checkCompat && ctx.compat && !ctx.compat.has(sys)) return false;
    if (ctx.tMale && (sys === "Obstetrics and Gynaecology" || item.gFemaleTitle)) return false;
    if (ctx.tFemale && item.gMaleTitle) return false;
    if (!ctx.targetIsPreg && item.gPregTitle) return false;
    // imgbank8: a diagnostic image goes on a disease/topic page only when it names THAT disease (or a synonym); a look-alike or differential is not a match.
    if (ctx.diagGate && item.isDiag && !figureNamesPlace(item.nameSets, ctx.subPhrases)) return false;
    if (!strictSubtype) return true;
    if (ctx.targetIsCancer && !item.gCancerAll) return false;
    if (ctx.targetIsPed && item.gAdultTitle && !item.gPedTitle) return false;
    if (ctx.targetIsAdultOnly && item.gPedTitle && !item.gAdultTitle) return false;
    if ((ctx.tTallStature && item.gShortStatureTitle) || (ctx.tShortStature && item.gTallStatureTitle)) return false;
    if ((ctx.tGabaA && item.gGabaBTitle) || (ctx.tGabaB && item.gGabaATitle)) return false;
    if (!ctx.targetIsPreg && !ctx.tPlacentaPart && item.gPlacentaPartTitle) return false;
    if ((item.gVertTalusTitle && ctx.tClubfoot && !ctx.tVertTalus) || (item.gClubfootTitle && ctx.tVertTalus && !ctx.tClubfoot)) return false;
    if ((item.gPemphVulgTitle && ctx.tPemphOther && !ctx.tPemphVulg) || (item.gPemphOtherTitle && ctx.tPemphVulg)) return false;
    if (ctx.targetIsPed && !item.gPedTitle && item.gAdultFluidCap) return false;
    if (ctx.tHyperIgeJob && item.gAtopicDermTitle && !item.gHyperIgeAll) return false;
    if (ctx.tAtopicPreg && item.gAtopicDermTitle && !item.gPregTitle) return false;
    if (ctx.tUterineAtony && item.gPlacentaTitle && !item.gAtonyAll) return false;
    if (ctx.isEcgAtlas && !item.gEcgAll) return false;
    return true;
  }

  function matchTargetScored(phrases, sysHint, max = 6, placeVec = null, embedText = "", placeMeta = null) {
    const subPhrases = splitSubPhrases(phrases);
    const targetWs = new Set();
    for (const sp of subPhrases) for (const w of sp.ws) targetWs.add(w);
    if (!targetWs.size && !placeVec) return [];

    const figVecs = opts.figVecs || null;
    const useVec = !!(figVecs && placeVec && placeVec.length === EMB_DIMS);
    const semFloor = opts.semFloor != null ? opts.semFloor : 0.77;
    const highSemFloor = opts.highSemFloor != null ? opts.highSemFloor : 0.82;
    const tagCosFloor = opts.tagCosFloor != null ? opts.tagCosFloor : 0.72;
    const embedWs = new Set(words(embedText || phrases.join(" ")).filter((w) => !STOP.has(w) && w.length >= 3));

    let candIndices;
    if (useVec) {
      candIndices = Array.from({ length: figIndex.length }, (_, i) => i);
    } else {
      const candSet = new Set();
      for (const w of targetWs) {
        const list = byWord.get(w);
        if (list) for (const idx of list) candSet.add(idx);
      }
      if (!candSet.size) return [];
      candIndices = [...candSet];
    }

    const ctx = buildTargetContext(phrases, sysHint, embedText, placeMeta);

    const minCosNeeded = Math.min(tagCosFloor, semFloor);
    const scored = [];
    for (const idx of candIndices) {
      const item = figIndex[idx];
      if (!passesClinicalGuards(item, ctx)) continue;

      let cos = null;
      if (useVec) {
        const off = idx * EMB_DIMS;
        let dot = 0;
        for (let d = 0; d < EMB_DIMS; d++) dot += figVecs[off + d] * placeVec[d];
        cos = dot;
        if (cos < minCosNeeded) continue;
      }

      let bestTagScore = 0;
      let matchedTagInTitle = false;

      if (!useVec || cos >= tagCosFloor) {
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
      }

      let tagScore = 0;
      if (bestTagScore > 0) {
        const titleHits = [...targetWs].filter((w) => item.titleWs.has(w));
        const titleNonGen = titleHits.filter((w) => !GENERIC_SINGLE.has(w));
        if (matchedTagInTitle || titleNonGen.length > 0 || titleHits.length >= 2) {
          const titleBonus = titleHits.length * 3 + titleNonGen.length * 6;
          tagScore = bestTagScore + titleBonus;
        }
      }

      if (tagScore <= 0 && (cos === null || cos < semFloor)) continue;

      let specCapAltHits = 0;
      for (const w of item.capAltWs) {
        if (w.length >= 4 && !GENERIC_SINGLE.has(w) && !item.titleWs.has(w) && embedWs.has(w) && capAltIdf(w) >= 3.2) {
          specCapAltHits++;
        }
      }

      if (tagScore > 0) {
        if (cos !== null && cos < tagCosFloor) continue;
        scored.push({
          id: item.f.id,
          baseId: item.baseId,
          version: item.version,
          priority: item.priority,
          titleNorm: item.titleNorm,
          tagScore,
          cosine: cos,
          score: (cos !== null ? (cos * 100 + Math.min(12, tagScore * 0.15)) : tagScore) + Math.min(2, specCapAltHits * 0.6),
        });
      } else {
        let anchorBonus = Math.min(2, specCapAltHits * 0.6);
        if (cos < highSemFloor) {
          let specTitleHits = 0;
          let titleHits = 0;
          for (const w of item.titleWs) {
            if (!embedWs.has(w)) continue;
            titleHits++;
            if (!GENERIC_SINGLE.has(w) && idf(w) >= 3.2) {
              specTitleHits++;
              anchorBonus = Math.max(anchorBonus, idf(w));
            }
          }
          let tagAnchor = false;
          for (const tg of item.tags) {
            if (tg.idx > 4 || !tg.ws.length) continue;
            if (tg.ws.length === 1) {
              const w = tg.ws[0];
              if (!GENERIC_SINGLE.has(w) && idf(w) >= 4.0 && embedWs.has(w)) {
                tagAnchor = true;
                anchorBonus = Math.max(anchorBonus, idf(w));
              }
            } else if (tg.ws.some((w) => !GENERIC_SINGLE.has(w) && idf(w) >= 3.2) && tg.ws.every((w) => embedWs.has(w))) {
              tagAnchor = true;
              anchorBonus = Math.max(anchorBonus, 5.0);
            }
          }
          if (specTitleHits === 0 && !tagAnchor && titleHits < 2 && specCapAltHits < 2) continue;
          if (specCapAltHits >= 2) anchorBonus = Math.max(anchorBonus, Math.min(4, specCapAltHits * 1.2));
        }
        scored.push({
          id: item.f.id,
          baseId: item.baseId,
          version: item.version,
          priority: item.priority,
          titleNorm: item.titleNorm,
          tagScore: 0,
          cosine: cos,
          score: cos * 100 + Math.min(6, anchorBonus * 0.8),
        });
      }
    }

    // Never place two versions of the same figure in the same place; prefer highest link priority (-v2 > premium photo > v1/-g).
    const bestByBase = new Map();
    for (const s of scored) {
      const prev = bestByBase.get(s.baseId);
      if (!prev || s.priority > prev.priority || (s.priority === prev.priority && s.score > prev.score)) {
        bestByBase.set(s.baseId, s);
      }
    }
    const deduped = [...bestByBase.values()];
    deduped.sort((a, b) => b.score - a.score || b.priority - a.priority || b.version - a.version || a.id.localeCompare(b.id));
    if (!Number.isFinite(max)) return deduped;
    const out = [];
    for (const s of deduped) {
      if (out.length >= max) break;
      // Avoid near-duplicate titles or duplicate base figures on the same place
      if (out.some((o) => o.baseId === s.baseId || o.titleNorm === s.titleNorm)) continue;
      out.push(s);
    }
    return out;
  }

  function matchTarget(phrases, sysHint, max = 6, placeVec = null, embedText = "") {
    return matchTargetScored(phrases, sysHint, max, placeVec, embedText).map((o) => o.id);
  }

  /* Specific topic terms a figure shares with a place: a disease, procedure, organ structure, drug or test name taken from the figure's
   * title and tags. Generic words (STOP, GENERIC_SINGLE, FALLBACK_GENERIC such as skin, tissue, pain, child, infant, level, lesion) never count.
   * The term must be in the place's NAME (title, subtitle, alias), never only in its longer text. */
  function sharedSpecificTerms(item, ctx) {
    const out = [];
    for (const w of item.allWs) {
      if (w.length < 4 || GENERIC_SINGLE.has(w) || FALLBACK_GENERIC.has(w)) continue;
      const iw = idf(w);
      if (iw < 3.6) continue;
      if (ctx.nameWs.has(w)) out.push(w);
    }
    return out;
  }

  /* No-orphans fallback candidates for ONE figure. A place is kept only when (1) the clinical guards pass, (2) figure and place share a
   * specific topic term and (3) the cosine is at or above fallbackCosFloor (near the normal 0.72/0.77 floors). Nothing else is relaxed. */
  function scoreFallbackFor(figIdx, placeContexts, placeVecs) {
    const item = figIndex[figIdx];
    if (!item) return [];
    const figVecs = opts.figVecs || null;
    const useVec = !!(figVecs && placeVecs && figVecs.length >= (figIdx + 1) * EMB_DIMS);
    const figOff = figIdx * EMB_DIMS;
    const cosFloor = opts.fallbackCosFloor != null ? opts.fallbackCosFloor : FALLBACK_COS_FLOOR;
    const figAllWs = item.allWs;

    const cands = [];
    for (let i = 0; i < placeContexts.length; i++) {
      const pc = placeContexts[i];
      if (!passesClinicalGuards(item, pc.ctx, { checkCompat: true, strictSubtype: true })) continue;
      const shared = sharedSpecificTerms(item, pc.ctx);
      if (!shared.length) continue;
      // imgbank8 Phase 3 audit: a shared word alone put figures on look-alike pages (cholinergic urticaria, liver abscess, mitral stenosis,
      // ectopic pregnancy ...). The fallback now also needs the figure to NAME the place: its title, alt, tags or a non-hedged caption
      // sentence contains every content word of one of the place's names (the rule diagnostic images already follow), whatever the bucket.
      if (!figureNamesPlace(item.nameSets, pc.ctx.subPhrases)) continue;
      let cos = null;
      if (useVec) {
        const pOff = i * EMB_DIMS;
        let dot = 0;
        for (let d = 0; d < EMB_DIMS; d++) dot += figVecs[figOff + d] * placeVecs[pOff + d];
        cos = dot;
        if (cos < cosFloor) continue;
      } else if (!shared.some((w) => idf(w) >= 5.0)) {
        continue; // tag-only mode has no cosine: demand a rarer shared term instead
      }
      let lexBonus = 0;
      for (const w of figAllWs) {
        if (pc.ctx.embedWs.has(w)) lexBonus += idf(w) * (item.titleWs.has(w) ? 1.5 : 1.0);
      }
      const sysMatchBonus = pc.ctx.compat && pc.ctx.compat.has(item.f.system) ? 0.5 : 0;
      const score = (cos !== null ? cos * 100 : 0) + Math.min(24, lexBonus) + sysMatchBonus + pc.bucketBoost;
      cands.push({
        placeIdx: i,
        hit: {
          id: item.f.id,
          baseId: item.baseId,
          version: item.version,
          priority: item.priority,
          titleNorm: item.titleNorm,
          tagScore: 0,
          cosine: cos,
          score,
          sharedTerms: shared,
          sharedIdf: shared.map((w) => Math.round(idf(w) * 100) / 100),
        },
      });
    }
    cands.sort((a, b) => b.hit.score - a.hit.score || a.placeIdx - b.placeIdx);
    return cands;
  }

  return { matchTarget, matchTargetScored, buildTargetContext, scoreFallbackFor };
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
    o: f.origin || "StewardMD original",
    tg: f.tags || [],
  };
}

function clipText(s, max = 950) {
  const clean = String(s || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

export function figureDocText(f) {
  return [
    String(f.title || "").trim(),
    String(f.caption || "").trim(),
    Array.isArray(f.tags) ? f.tags.join(", ") : "",
  ]
    .filter(Boolean)
    .join(". ");
}

function extractSpecialtyPlaces(root, modDir, sysHint, pushPlace) {
  const lix = readJSONSafe(path.join(root, modDir, "learn/index.json"));
  if (lix) {
    const lMap = lix.lessons || {};
    const ids = new Set(Object.keys(lMap));
    for (const u of lix.units || []) for (const lid of u.lessons || []) ids.add(lid);
    for (const lid of ids) {
      const lDoc = readJSONSafe(path.join(root, modDir, "learn/lessons", lid + ".json"));
      const title = (lMap[lid] && lMap[lid].title) || (lDoc && lDoc.title);
      const en = (title && (title.en || title)) || "";
      if (!en) continue;
      const idea = lDoc && lDoc.idea && (lDoc.idea.en || lDoc.idea);
      const rem = lDoc && lDoc.remember && (lDoc.remember.en || lDoc.remember);
      pushPlace({
        bucket: modDir,
        id: "lesson:" + lid,
        phrases: [en],
        embedText: clipText([en, idea, rem].filter(Boolean).join(". ")),
        sysHint,
        label: `${modDir} lesson: ${en}`,
      });
    }
  }
  const mcqIx = readJSONSafe(path.join(root, modDir, "decks/mcq/index.json"));
  if (mcqIx && Array.isArray(mcqIx.topics)) {
    for (const t of mcqIx.topics) {
      const en = (t.title && (t.title.en || t.title)) || t.id || "";
      pushPlace({
        bucket: modDir,
        id: "mcq:" + t.id,
        phrases: [en],
        embedText: clipText(en),
        sysHint,
        label: `${modDir} MCQ: ${en}`,
      });
    }
  }
  const singleMcq = readJSONSafe(path.join(root, modDir, "decks/mcq.json"));
  if (singleMcq && singleMcq.topics && !Array.isArray(singleMcq.topics)) {
    for (const [tid, label] of Object.entries(singleMcq.topics)) {
      const en = (label && (label.en || label)) || tid;
      pushPlace({
        bucket: modDir,
        id: "mcq:" + tid,
        phrases: [en],
        embedText: clipText(en),
        sysHint,
        label: `${modDir} MCQ: ${en}`,
      });
    }
  }
  const notesDoc = readJSONSafe(path.join(root, modDir, "notes.json"));
  if (notesDoc && Array.isArray(notesDoc.notes)) {
    for (const n of notesDoc.notes) {
      const t = (n.title && (n.title.en || n.title)) || "";
      const sub = (n.sub && (n.sub.en || n.sub)) || "";
      pushPlace({
        bucket: modDir,
        id: "note:" + n.id,
        phrases: [t, sub],
        embedText: clipText([t, sub].filter(Boolean).join(". ")),
        sysHint,
        label: `${modDir} note: ${t}`,
      });
    }
  }
}

export function extractPlaces(root = ROOT) {
  const man = readJSON(path.join(root, "clinix/manifest.json"));
  const tax = readJSON(path.join(root, "prep/taxonomy.json"));
  const lix = (readJSON(path.join(root, "prep/lessons/v1/index.json")) || {}).modules || {};
  const cix = (readJSON(path.join(root, "prep/cards/v1/index.json")) || {}).modules || {};

  const places = [];
  const seen = new Set();
  const pushPlace = (p) => {
    const key = p.bucket + "\0" + p.id;
    if (seen.has(key)) return;
    seen.add(key);
    if (p.diagGate == null) p.diagGate = !DIAG_EXEMPT_BUCKETS.has(p.bucket);
    places.push(p);
  };

  for (const s of man.systems || []) {
    if (s.module) {
      pushPlace({
        bucket: "clinix",
        id: s.module.id,
        phrases: [s.module.title],
        embedText: clipText(s.module.title),
        sysHint: s.id,
        label: `CliniX module: ${s.module.title}`,
      });
    }
    for (const d of s.diseases || []) {
      const doc = readJSONSafe(path.join(root, "clinix", d.file));
      const oneLine = (doc && doc.oneLine) || "";
      pushPlace({
        bucket: "clinix",
        id: d.id,
        phrases: [d.title, d.subtitle],
        embedText: clipText([d.title, d.subtitle, oneLine].filter(Boolean).join(". ")),
        sysHint: s.id,
        label: `CliniX disease: ${d.title}${d.subtitle ? " — " + d.subtitle : ""}`,
      });
    }
  }
  for (const p of man.presentations || []) {
    let pSys = "";
    let sub = "";
    const pDoc = readJSONSafe(path.join(root, "clinix", p.file));
    if (pDoc) {
      pSys = pDoc.system || "";
      sub = pDoc.subtitle || "";
    }
    pushPlace({
      bucket: "clinix",
      id: p.id,
      phrases: [p.title],
      embedText: clipText([p.title, sub].filter(Boolean).join(". ")),
      sysHint: pSys,
      label: `CliniX presentation: ${p.title}`,
    });
  }

  for (const sp of man.skillPacks || []) {
    const doc = readJSONSafe(path.join(root, "clinix", sp.file));
    if (!doc || !doc.skills) continue;
    const arr = Array.isArray(doc.skills) ? doc.skills : Object.values(doc.skills);
    const sys = (sp.id === "core" || sp.id === "general") ? "" : sp.id;
    for (const sk of arr) {
      if (!sk || !sk.id || !sk.title) continue;
      pushPlace({
        bucket: "clinixSkills",
        id: sk.id,
        phrases: [sk.title],
        embedText: clipText([sk.title, sk.oneLine].filter(Boolean).join(". ")),
        sysHint: sys,
        label: `CliniX skill: ${sk.title}`,
      });
    }
  }

  for (const s of man.systems || []) {
    for (const d of s.diseases || []) {
      const doc = readJSONSafe(path.join(root, "clinix", d.file));
      for (const st of (doc && doc.osce && doc.osce.stations) || []) {
        if (!st || !st.id) continue;
        pushPlace({
          bucket: "clinixStations",
          id: st.id,
          phrases: [st.title, st.task],
          embedText: clipText([st.title, st.task].filter(Boolean).join(". ")),
          sysHint: s.id,
          label: `CliniX OSCE: ${st.title}`,
        });
      }
    }
  }

  // Preload lesson texts once so both lessons and modules can use them
  const lessonDocs = new Map();
  for (const key of Object.keys(lix)) {
    const lDoc = readJSONSafe(path.join(root, "prep/lessons/v1", key + ".json"));
    if (lDoc) lessonDocs.set(key, lDoc);
  }

  const modSubject = new Map();
  const seenMods = new Set();
  const addModulePlace = (mid, name, subj) => {
    if (seenMods.has(mid)) return;
    seenMods.add(mid);
    const ownLsn = lessonDocs.get(mid);
    const ownStep = ownLsn && Array.isArray(ownLsn.steps) && ownLsn.steps[0] ? ownLsn.steps[0].tx : "";
    let cardHint = "";
    if (!ownStep) {
      const cDoc = readJSONSafe(path.join(root, "prep/cards/v1", mid + ".json"));
      if (cDoc && Array.isArray(cDoc.cards)) {
        cardHint = cDoc.cards.slice(0, 3).map((c) => c.fr || "").filter(Boolean).join(" ");
      }
    }
    pushPlace({
      bucket: "modules",
      id: mid,
      phrases: [name],
      embedText: clipText([name, ownLsn && ownLsn.title !== name ? ownLsn.title : "", ownStep || cardHint].filter(Boolean).join(". ")),
      sysHint: subj,
      label: `Prep module (${subj || "general"}): ${name}`,
    });
  };

  for (const b of tax.branches || []) {
    for (const s of b.subjects || []) {
      for (const sec of s.sections || []) {
        for (const m of sec.modules || []) {
          if (!modSubject.has(m.id)) modSubject.set(m.id, s.id);
          const name = (m.name && (m.name.en || m.name)) || "";
          if (!name || /^Mixed practice/i.test(name)) continue;
          addModulePlace(m.id, name, s.id);
        }
      }
    }
  }
  for (const mid of Object.keys(cix)) {
    if (seenMods.has(mid)) continue;
    const subj = modSubject.get(mid) || inferSubjectFromKey(mid);
    addModulePlace(mid, mid.replace(/^[a-z]+-/, "").replace(/-/g, " "), subj);
  }

  for (const [key, meta] of Object.entries(lix)) {
    const lDoc = lessonDocs.get(key);
    const title = (meta && meta.title) || (lDoc && lDoc.title) || "";
    if (!title || /^Mixed practice/i.test(title)) continue;
    const subj = (lDoc && lDoc.subject) || (meta.module && modSubject.get(meta.module)) || inferSubjectFromKey(key) || inferSubjectFromKey(meta.module);
    const stepText = (lDoc && Array.isArray(lDoc.steps) ? lDoc.steps : []).map((s) => (s && s.tx) || "").filter(Boolean).join(" ");
    pushPlace({
      bucket: "lessons",
      id: key,
      phrases: [title],
      embedText: clipText([title, stepText].filter(Boolean).join(". ")),
      sysHint: subj,
      label: `Prep lesson (${subj || "general"}): ${title}`,
    });
  }

  // Knowledge Library: kb/diseases and kb/reference
  for (const subDir of ["kb/diseases", "kb/reference"]) {
    const dir = path.join(root, subDir);
    for (const fn of listJsonFiles(dir)) {
      const doc = readJSONSafe(path.join(dir, fn));
      if (!doc) continue;
      const id = doc.id || fn.replace(/\.json$/, "");
      const phrases = [doc.name, ...(Array.isArray(doc.aliases) ? doc.aliases : [])].filter(Boolean);
      if (!phrases.length) continue;
      const compat = compatForKbSystem(doc.system);
      let summary = "";
      if (subDir === "kb/diseases") {
        const hy = Array.isArray(doc.hyTerms) ? doc.hyTerms.slice(0, 10).join(", ") : "";
        const inv = Array.isArray(doc.investigations) ? doc.investigations.slice(0, 3).map((x) => [x.test, x.why].filter(Boolean).join(" ")).join(" ") : "";
        summary = [hy, inv].filter(Boolean).join(". ");
      } else {
        const ref = doc.reference || {};
        const pearls = Array.isArray(ref.clinicalPearls) ? ref.clinicalPearls.slice(0, 2).join(" ") : "";
        const patho = ref.pathophysiology || "";
        const hy = Array.isArray(doc.hyTerms) ? doc.hyTerms.slice(0, 8).join(", ") : "";
        summary = [pearls, patho, hy].filter(Boolean).join(". ");
      }
      pushPlace({
        bucket: "kb",
        id,
        phrases,
        embedText: clipText([...phrases.slice(0, 3), summary].filter(Boolean).join(". ")),
        sysHint: compat,
        diagGate: true, // kb/reference pages are disease pages too (androgenetic alopecia, cherry angioma ...): the diagnostic-name rule applies
        label: `KB (${doc.system || "general"}): ${doc.name}`,
      });
    }
  }

  // Knowledge Library Clinical Protocols
  const protoDir = path.join(root, "kb/clinical-protocols");
  for (const fn of listJsonFiles(protoDir)) {
    const doc = readJSONSafe(path.join(protoDir, fn));
    if (!doc) continue;
    const id = doc.id || fn.replace(/\.json$/, "");
    const compat = compatForKbSystem(doc.subject);
    const phrases = [doc.title, ...(Array.isArray(doc.aliases) ? doc.aliases : [])].filter(Boolean);
    pushPlace({
      bucket: "protocols",
      id,
      phrases: [doc.title],
      embedText: clipText([...phrases.slice(0, 3), doc.summary].filter(Boolean).join(". ")),
      sysHint: compat,
      label: `Protocol (${doc.subject || "general"}): ${doc.title}`,
    });
  }

  // PrepNucleus Image Library atlases (ECG, Eye, Community Medicine)
  const eyeAtlas = readJSONSafe(path.join(root, "prep/imglearn/eye.json"));
  if (eyeAtlas && Array.isArray(eyeAtlas.items)) {
    const allPh = ["Ophthalmology", ...eyeAtlas.items.map((x) => x.dx)];
    pushPlace({ bucket: "atlases", id: "eye", phrases: allPh, embedText: clipText(allPh.slice(0, 20).join(". ")), sysHint: "ophthalmology", label: "Atlas: Ophthalmology" });
    for (const dk of [...new Set(eyeAtlas.items.map((x) => x.deck).filter(Boolean))]) {
      const ph = [dk, ...eyeAtlas.items.filter((x) => x.deck === dk).map((x) => x.dx)];
      pushPlace({ bucket: "atlases", id: "eye:" + dk, phrases: ph, embedText: clipText(ph.slice(0, 20).join(". ")), sysHint: "ophthalmology", label: `Atlas Eye: ${dk}` });
    }
  }
  const psmAtlas = readJSONSafe(path.join(root, "prep/imglearn/psm.json"));
  if (psmAtlas && Array.isArray(psmAtlas.items)) {
    const allPh = ["Community Medicine Epidemiology Biostatistics", ...psmAtlas.items.map((x) => x.dx)];
    pushPlace({ bucket: "atlases", id: "psm", phrases: allPh, embedText: clipText(allPh.slice(0, 20).join(". ")), sysHint: "community-medicine", label: "Atlas: Community Medicine" });
    for (const dk of [...new Set(psmAtlas.items.map((x) => x.deck).filter(Boolean))]) {
      const ph = [dk, ...psmAtlas.items.filter((x) => x.deck === dk).map((x) => x.dx)];
      pushPlace({ bucket: "atlases", id: "psm:" + dk, phrases: ph, embedText: clipText(ph.slice(0, 20).join(". ")), sysHint: "community-medicine", label: `Atlas PSM: ${dk}` });
    }
  }
  const kxPath = path.join(root, "kardiox-content.js");
  if (fs.existsSync(kxPath)) {
    const kxSrc = fs.readFileSync(kxPath, "utf8");
    const ecgEntries = [...kxSrc.matchAll(/"title":"([^"]+)","category":"([^"]+)"/g)].map((m) => ({ title: m[1], cat: m[2] }));
    if (ecgEntries.length) {
      const allPh = ["Electrocardiogram ECG", ...ecgEntries.map((x) => x.title)];
      pushPlace({ bucket: "atlases", id: "ecg", phrases: allPh, embedText: clipText(allPh.slice(0, 20).join(". ")), sysHint: "cardiology", label: "Atlas: ECG" });
      for (const cat of [...new Set(ecgEntries.map((x) => x.cat).filter(Boolean))]) {
        const ph = [cat, ...ecgEntries.filter((x) => x.cat === cat).map((x) => x.title)];
        pushPlace({ bucket: "atlases", id: "ecg:" + cat, phrases: ph, embedText: clipText(ph.slice(0, 20).join(". ")), sysHint: "cardiology", label: `Atlas ECG: ${cat}` });
      }
    }
  }

  // Specialty modules
  extractSpecialtyPlaces(root, "narke", "anaesthesia", pushPlace);
  extractSpecialtyPlaces(root, "tokos", "obstetrics-gynaecology", pushPlace);
  extractSpecialtyPlaces(root, "ophthalmos", "ophthalmology", pushPlace);

  // Neonatal / Paediatrics screens
  const neoSys = new Set(["Paediatrics"]);
  const neoBili = readJSONSafe(path.join(root, "data/neo/bili.json"));
  if (neoBili) {
    const ph = ["Bhutani Hour-Specific Neonatal Total Serum Bilirubin Nomogram", "Neonatal Hyperbilirubinemia", "Neonatal Cholestasis"];
    pushPlace({ bucket: "neo", id: "bili", phrases: ph, embedText: clipText(ph.join(". ")), sysHint: neoSys, label: "Neo: Neonatal Bilirubin" });
  }
  const neoScores = readJSONSafe(path.join(root, "data/neo/scores.json"));
  if (neoScores && Array.isArray(neoScores.scores)) {
    const ph = ["Expanded Apgar Scoring", "Neonatal Encephalopathy", ...neoScores.scores.map((s) => s.name)];
    pushPlace({ bucket: "neo", id: "scores", phrases: ph, embedText: clipText(ph.join(". ")), sysHint: neoSys, label: "Neo: Neonatal Scores" });
    for (const sc of neoScores.scores) {
      const sph = [sc.name, sc.purpose].filter(Boolean);
      pushPlace({ bucket: "neo", id: "scores:" + sc.id, phrases: sph, embedText: clipText(sph.join(". ")), sysHint: neoSys, label: `Neo score: ${sc.name}` });
    }
  }
  const neoMs = readJSONSafe(path.join(root, "data/neo/milestones.json"));
  if (neoMs) {
    const ph = ["Speech-Language and Audiologic Referral", "Developmental Milestones"];
    pushPlace({ bucket: "neo", id: "growth:ms", phrases: ph, embedText: clipText(ph.join(". ")), sysHint: neoSys, label: "Neo: Developmental Milestones" });
  }
  const neoRx = readJSONSafe(path.join(root, "data/neo/reflexes.json"));
  if (neoRx && Array.isArray(neoRx.reflexes)) {
    const ph = ["Primitive Reflexes", ...neoRx.reflexes.map((r) => r.name)];
    pushPlace({ bucket: "neo", id: "growth:rx", phrases: ph, embedText: clipText(ph.join(". ")), sysHint: neoSys, label: "Neo: Primitive Reflexes" });
  }

  return places;
}

function normaliseF32(vec) {
  let ss = 0;
  for (let d = 0; d < EMB_DIMS; d++) {
    const v = Number(vec[d]);
    ss += v * v;
  }
  const inv = 1 / (Math.sqrt(ss) + 1e-12);
  const out = new Float32Array(EMB_DIMS);
  for (let d = 0; d < EMB_DIMS; d++) out[d] = Number(vec[d]) * inv;
  return out;
}

async function embHealthOk(baseUrl) {
  try {
    const r = await fetch(baseUrl.replace(/\/v1\/embeddings$/, "") + "/health");
    return r.ok;
  } catch {
    return false;
  }
}

async function embBatch(url, inputs) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: inputs }),
  });
  if (!r.ok) throw new Error(`embeddings HTTP ${r.status}: ${await r.text()}`);
  const j = await r.json();
  if (!j || !Array.isArray(j.data) || j.data.length !== inputs.length) {
    throw new Error("unexpected embeddings response shape");
  }
  return j.data.sort((a, b) => (a.index || 0) - (b.index || 0)).map((d) => d.embedding);
}

async function ensureEmbServer(url, serverBin, modelPath) {
  if (await embHealthOk(url)) return null;
  if (!fs.existsSync(serverBin)) throw new Error(`llama-server not found at ${serverBin}`);
  if (!fs.existsSync(modelPath)) throw new Error(`EmbeddingGemma model not found at ${modelPath}`);
  const u = new URL(url);
  const port = u.port || "8096";
  const proc = spawn(serverBin, [
    "-m", modelPath,
    "--embeddings",
    "--host", u.hostname || "127.0.0.1",
    "--port", String(port),
    "-c", "8192",
    "-b", "4096",
    "-ub", "1024",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (d) => { stderr = (stderr + d.toString()).slice(-4000); });
  for (let i = 0; i < 120; i++) {
    if (proc.exitCode !== null) throw new Error(`llama-server exited (${proc.exitCode}): ${stderr}`);
    if (await embHealthOk(url)) return proc;
    await sleep(250);
  }
  proc.kill("SIGTERM");
  throw new Error(`llama-server failed to become healthy within 30s: ${stderr}`);
}

export async function embedTextsCached(texts, opts = {}) {
  const cacheDir = opts.cacheDir || DEFAULT_EMB_CACHE_DIR;
  const idxPath = path.join(cacheDir, "redraw-emb-v1.idx.json");
  const binPath = path.join(cacheDir, "redraw-emb-v1.f32");
  const url = opts.url || "http://127.0.0.1:8096/v1/embeddings";
  const modelPath = opts.modelPath || DEFAULT_EMB_MODEL;
  const serverBin = opts.serverBin || DEFAULT_LLAMA_SERVER;

  fs.mkdirSync(cacheDir, { recursive: true });
  let hashes = [];
  let rowMap = new Map();
  let buf = Buffer.alloc(0);
  if (fs.existsSync(idxPath) && fs.existsSync(binPath)) {
    hashes = JSON.parse(fs.readFileSync(idxPath, "utf8"));
    buf = fs.readFileSync(binPath);
    if (buf.length === hashes.length * EMB_DIMS * 4) {
      for (let i = 0; i < hashes.length; i++) rowMap.set(hashes[i], i);
    } else {
      hashes = [];
      buf = Buffer.alloc(0);
    }
  }

  const textHashes = texts.map((t) => createHash("sha256").update(t).digest("hex").slice(0, 24));
  const missing = [];
  const missingSeen = new Set();
  for (let i = 0; i < texts.length; i++) {
    const h = textHashes[i];
    if (!rowMap.has(h) && !missingSeen.has(h)) {
      missingSeen.add(h);
      missing.push({ h, text: texts[i] });
    }
  }

  if (missing.length) {
    let proc = null;
    const newChunks = [];
    const saveCache = () => {
      if (!newChunks.length) return;
      buf = Buffer.concat([buf, ...newChunks]);
      newChunks.length = 0;
      fs.writeFileSync(binPath, buf);
      fs.writeFileSync(idxPath, JSON.stringify(hashes));
    };
    try {
      proc = await ensureEmbServer(url, serverBin, modelPath);
      const t0 = Date.now();
      const batchSize = 8;
      for (let i = 0; i < missing.length; i += batchSize) {
        const sl = missing.slice(i, i + batchSize);
        const vecs = await embBatch(url, sl.map((x) => x.text));
        const chunk = Buffer.allocUnsafe(sl.length * EMB_DIMS * 4);
        for (let k = 0; k < sl.length; k++) {
          const u = normaliseF32(vecs[k]);
          Buffer.from(u.buffer, u.byteOffset, u.byteLength).copy(chunk, k * EMB_DIMS * 4);
          rowMap.set(sl[k].h, hashes.length);
          hashes.push(sl[k].h);
        }
        newChunks.push(chunk);
        if ((i / batchSize) % 40 === 0 || i + batchSize >= missing.length) {
          if (!opts.quiet) {
            console.log(`embedded ${Math.min(i + batchSize, missing.length)}/${missing.length} uncached (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
          }
          saveCache();
        }
      }
      saveCache();
    } finally {
      if (proc && proc.exitCode === null) proc.kill("SIGTERM");
    }
  }

  const out = new Float32Array(texts.length * EMB_DIMS);
  const f32All = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
  for (let i = 0; i < texts.length; i++) {
    const row = rowMap.get(textHashes[i]);
    out.set(f32All.subarray(row * EMB_DIMS, (row + 1) * EMB_DIMS), i * EMB_DIMS);
  }
  return out;
}

export function buildRedrawLinks(root = ROOT, opts = {}) {
  const rf = (readJSON(path.join(root, "kb/imglib/redraw-figures.json")).items || []).filter((f) => !f.libraryOnly);
  const byId = new Map(rf.map((f) => [f.id, f]));
  const places = opts.places || extractPlaces(root);
  const placeVecs = opts.placeVecs || null;
  const maxPerPlace = opts.maxPerPlace != null ? opts.maxPerPlace : 6;
  const maxPlacesPerFig = opts.maxPlacesPerFig != null ? opts.maxPlacesPerFig : 12;
  const { matchTargetScored, buildTargetContext, scoreFallbackFor } = buildMatcher(rf, {
    figVecs: opts.figVecs || null,
    semFloor: opts.semFloor,
    highSemFloor: opts.highSemFloor,
    tagCosFloor: opts.tagCosFloor,
    fallbackCosFloor: opts.fallbackCosFloor,
  });

  const buckets = {
    clinix: {},
    clinixSkills: {},
    clinixStations: {},
    lessons: {},
    modules: {},
    kb: {},
    protocols: {},
    atlases: {},
    narke: {},
    tokos: {},
    ophthalmos: {},
    neo: {},
  };
  const linkMeta = [];

  const placeCandidates = [];
  const chosenHits = Array.from({ length: places.length }, () => []);
  const figPlaceCount = new Map();
  const basePlaceCount = new Map();
  const fallbackHits = new Set();
  const allPairs = [];

  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const pv = placeVecs ? placeVecs.subarray(i * EMB_DIMS, (i + 1) * EMB_DIMS) : null;
    const pool = matchTargetScored(p.phrases, p.sysHint, Infinity, pv, p.embedText, p);
    placeCandidates.push(pool);
    for (const h of pool) {
      allPairs.push({ placeIdx: i, hit: h });
    }
  }

  // Global best-score-first allocation obeying both maxPerPlace (6) and maxPlacesPerFig (12).
  allPairs.sort((a, b) =>
    b.hit.score - a.hit.score ||
    b.hit.priority - a.hit.priority ||
    b.hit.version - a.hit.version ||
    a.hit.id.localeCompare(b.hit.id) ||
    a.placeIdx - b.placeIdx
  );
  for (const { placeIdx, hit } of allPairs) {
    const cur = chosenHits[placeIdx];
    if (cur.length >= maxPerPlace) continue;
    if ((figPlaceCount.get(hit.id) || 0) >= maxPlacesPerFig) continue;
    if (cur.some((o) => o.baseId === hit.baseId || o.titleNorm === hit.titleNorm)) continue;
    cur.push(hit);
    figPlaceCount.set(hit.id, (figPlaceCount.get(hit.id) || 0) + 1);
    basePlaceCount.set(hit.baseId, (basePlaceCount.get(hit.baseId) || 0) + 1);
  }

  const figIdxById = new Map(rf.map((f, idx) => [f.id, idx]));
  const rescueOrder = [...rf].sort((a, b) => figureLinkPriority(b) - figureLinkPriority(a) || figureVersion(b) - figureVersion(a));

  // Rescue pass: if a figure met the floor & all guards for at least one place,
  // but every such place already filled its slots with multi-placed figures,
  // swap it into the lowest-scoring multi-placed slot so no covered figure is orphaned.
  if (maxPerPlace >= 2) {
    const candsByFig = new Map();
    for (let i = 0; i < placeCandidates.length; i++) {
      for (const h of placeCandidates[i]) {
        if (!candsByFig.has(h.id)) candsByFig.set(h.id, []);
        candsByFig.get(h.id).push({ placeIdx: i, hit: h });
      }
    }
    for (const f of rescueOrder) {
      if ((figPlaceCount.get(f.id) || 0) > 0) continue;
      if ((basePlaceCount.get(figureBaseId(f)) || 0) > 0) continue;
      const cands = candsByFig.get(f.id);
      if (!cands || !cands.length) continue;
      cands.sort((a, b) => b.hit.score - a.hit.score);
      for (const { placeIdx, hit } of cands) {
        const cur = chosenHits[placeIdx];
        if (cur.length < maxPerPlace && !cur.some((x) => x.baseId === hit.baseId || x.titleNorm === hit.titleNorm)) {
          cur.push(hit);
          figPlaceCount.set(hit.id, 1);
          basePlaceCount.set(hit.baseId, (basePlaceCount.get(hit.baseId) || 0) + 1);
          break;
        }
        let swapPos = -1;
        for (let k = cur.length - 1; k >= 0; k--) {
          if ((figPlaceCount.get(cur[k].id) || 0) >= 2 &&
              !cur.some((x, xi) => xi !== k && (x.baseId === hit.baseId || x.titleNorm === hit.titleNorm))) {
            swapPos = k;
            break;
          }
        }
        if (swapPos >= 0) {
          const evicted = cur[swapPos];
          figPlaceCount.set(evicted.id, figPlaceCount.get(evicted.id) - 1);
          basePlaceCount.set(evicted.baseId, Math.max(0, (basePlaceCount.get(evicted.baseId) || 1) - 1));
          cur[swapPos] = hit;
          figPlaceCount.set(hit.id, 1);
          basePlaceCount.set(hit.baseId, (basePlaceCount.get(hit.baseId) || 0) + 1);
          break;
        }
      }
    }
  }

  // Fallback (imgbank8): a figure that matched nowhere keeps ONE placement only when it shares a specific topic term with the place and the
  // cosine is near the normal floor (see scoreFallbackFor). It only fills a free slot: it NEVER evicts a figure that matched normally.
  // Figures with no acceptable place stay out of the pages (still in the Image Library and Ask MaiK).
  let fallbackCount = 0;
  let unplacedCount = 0;
  if (opts.noOrphans !== false && places.length > 0 && maxPerPlace >= 1) {
    const placeContexts = places.map((p) => ({
      ctx: buildTargetContext(p.phrases, p.sysHint, p.embedText, p),
      bucketBoost: (p.bucket === "lessons" || p.bucket === "kb" || p.bucket === "clinix") ? 0.05 : 0,
    }));
    const tryPlaceCandidate = (cands, allowTitleDup) => {
      for (const { placeIdx, hit } of cands) {
        const cur = chosenHits[placeIdx];
        const dup = (x) => x.baseId === hit.baseId || (!allowTitleDup && x.titleNorm === hit.titleNorm);
        if (cur.length < maxPerPlace && !cur.some(dup)) {
          cur.push(hit);
          figPlaceCount.set(hit.id, 1);
          basePlaceCount.set(hit.baseId, (basePlaceCount.get(hit.baseId) || 0) + 1);
          fallbackHits.add(hit.id + "\0" + placeIdx);
          return true;
        }
      }
      return false;
    };
    for (const f of rescueOrder) {
      if ((figPlaceCount.get(f.id) || 0) > 0) continue;
      if ((basePlaceCount.get(figureBaseId(f)) || 0) > 0) continue;
      const figIdx = figIdxById.get(f.id);
      if (figIdx == null) continue;
      const cands = scoreFallbackFor(figIdx, placeContexts, placeVecs);
      if (tryPlaceCandidate(cands, false) || tryPlaceCandidate(cands, true)) {
        fallbackCount++;
      } else {
        unplacedCount++;
      }
    }
  }

  for (const cur of chosenHits) {
    cur.sort((a, b) => b.score - a.score || b.priority - a.priority || b.version - a.version || a.id.localeCompare(b.id));
  }

  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const hits = chosenHits[i];
    if (hits.length) {
      buckets[p.bucket][p.id] = hits.map((h) => h.id);
      if (opts.collectMeta) {
        for (const h of hits) {
          linkMeta.push({
            figId: h.id,
            bucket: p.bucket,
            placeId: p.id,
            placeLabel: p.label,
            placeText: p.embedText,
            score: h.score,
            tagScore: h.tagScore,
            cosine: h.cosine,
            fallback: fallbackHits.has(h.id + "\0" + i),
            sharedTerms: h.sharedTerms || null,
            sharedIdf: h.sharedIdf || null,
          });
        }
      }
    }
  }

  const usedIds = new Set();
  for (const map of Object.values(buckets)) {
    for (const ids of Object.values(map)) for (const id of ids) usedIds.add(id);
  }
  const figures = {};
  for (const id of [...usedIds].sort()) {
    const f = byId.get(id);
    if (f) figures[id] = compactFigure(f);
  }

  const out = {
    v: 1,
    origin: "StewardMD original",
    counts: {
      figures: Object.keys(figures).length,
      clinix: Object.keys(buckets.clinix).length,
      clinixSkills: Object.keys(buckets.clinixSkills).length,
      clinixStations: Object.keys(buckets.clinixStations).length,
      lessons: Object.keys(buckets.lessons).length,
      modules: Object.keys(buckets.modules).length,
      kb: Object.keys(buckets.kb).length,
      protocols: Object.keys(buckets.protocols).length,
      atlases: Object.keys(buckets.atlases).length,
      narke: Object.keys(buckets.narke).length,
      tokos: Object.keys(buckets.tokos).length,
      ophthalmos: Object.keys(buckets.ophthalmos).length,
      neo: Object.keys(buckets.neo).length,
    },
    figures,
    ...buckets,
  };
  if (opts.collectMeta) out._linkMeta = linkMeta;
  Object.defineProperty(out, "_fallbackCount", { value: fallbackCount, enumerable: false });
  Object.defineProperty(out, "_unplacedCount", { value: unplacedCount, enumerable: false });
  return out;
}

export async function buildRedrawLinksWithEmbeddings(root = ROOT, opts = {}) {
  const rf = (readJSON(path.join(root, "kb/imglib/redraw-figures.json")).items || []).filter((f) => !f.libraryOnly);
  const places = extractPlaces(root);
  const texts = [
    ...rf.map((f) => DOC_PREFIX + figureDocText(f)),
    ...places.map((p) => QUERY_PREFIX + p.embedText),
  ];
  const allVecs = await embedTextsCached(texts, opts);
  const figVecs = allVecs.subarray(0, rf.length * EMB_DIMS);
  const placeVecs = allVecs.subarray(rf.length * EMB_DIMS);
  return {
    data: buildRedrawLinks(root, { ...opts, places, figVecs, placeVecs }),
    rf,
    places,
    figVecs,
    placeVecs,
  };
}

function argVal(flag, def = null) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : def;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const outPath = path.resolve(argVal("--out", path.join(ROOT, "kb/imglib/redraw-figures-links.json")));
  const tagOnly = process.argv.includes("--tag-only");
  const quiet = process.argv.includes("--quiet");
  const semFloor = argVal("--sem-floor") != null ? Number(argVal("--sem-floor")) : undefined;
  const tagCosFloor = argVal("--tag-cos-floor") != null ? Number(argVal("--tag-cos-floor")) : undefined;
  const fallbackCosFloor = argVal("--fallback-cos-floor") != null ? Number(argVal("--fallback-cos-floor")) : undefined;
  const maxPerPlace = argVal("--max-per-place") != null ? Number(argVal("--max-per-place")) : undefined;
  const maxPlacesPerFig = argVal("--max-places-per-fig") != null ? Number(argVal("--max-places-per-fig")) : undefined;

  let data;
  if (tagOnly) {
    data = buildRedrawLinks(ROOT, { semFloor, tagCosFloor, fallbackCosFloor, maxPerPlace, maxPlacesPerFig });
  } else {
    const res = await buildRedrawLinksWithEmbeddings(ROOT, { semFloor, tagCosFloor, fallbackCosFloor, maxPerPlace, maxPlacesPerFig, quiet });
    data = res.data;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const body = JSON.stringify(data);
  fs.writeFileSync(outPath, body);
  if (!quiet) {
    const c = data.counts;
    console.log(
      `redraw-figures-links: ${c.figures} unique figures -> ` +
      `clinix ${c.clinix} (skills ${c.clinixSkills}, stations ${c.clinixStations}), ` +
      `prep (lessons ${c.lessons}, modules ${c.modules}, atlases ${c.atlases}), ` +
      `kb ${c.kb} (protocols ${c.protocols}), ` +
      `narke ${c.narke}, tokos ${c.tokos}, ophthalmos ${c.ophthalmos}, neo ${c.neo} ` +
      `(fallback ${data._fallbackCount || 0}, left out of pages ${data._unplacedCount || 0}) ` +
      `(${Math.round(Buffer.byteLength(body) / 1024)} KB) -> ${outPath}`
    );
  }
}
