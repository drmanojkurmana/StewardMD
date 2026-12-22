import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";
import MaiKGround from "../kb/ai/maik-grounding.js";
import { stripIdentifiers } from "./_deid.js";
import { ncbiFetch, parsePubmedXml, params as ncbiParams } from "./_pubmed.js";
import { splitAnswerSentencesWithCites, passageSupportsSentence, compileFactEntry } from "./_maik_proof.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: {} };

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
const UA = "StewardMD/1.0 (+https://stewardmd.in)";
const DEFAULT_FILTER =
  '(Practice Guideline[ptyp] OR Guideline[ptyp] OR "Systematic Review"[ptyp] OR "Meta-Analysis"[ptyp] OR "Randomized Controlled Trial"[ptyp] OR Review[ptyp])';
const EPMC_PTYPE_FILTER =
  '(PUB_TYPE:"Practice Guideline" OR PUB_TYPE:"Guideline" OR PUB_TYPE:"Systematic Review" OR PUB_TYPE:"Meta-Analysis" OR PUB_TYPE:"Randomized Controlled Trial" OR PUB_TYPE:"Review" OR PUB_TYPE:"review-article")';
const CLOSING_LINE = "This is an evidence summary, not a substitute for clinical judgment.";
const MAX_PASSAGE = 480;
const MAX_PASSAGES_PER_SOURCE = 6;
const MAX_SOURCES_PER_SENTENCE = 3;
const TIMEOUT_MS = 12000;
const DEFAULT_BUDGET_MS = 6000;
const MAX_ESEARCH_CALLS = 3;
const MAX_EFETCH_IDS = 20;
const MIN_USABLE_STOP = 6;
// Real drug abbreviations shorter than 4 chars (FreeCheck maps "flu" -> influenza vaccine, "ccb" -> amlodipine).
const SAFE_SHORT_DRUGS = new Set("asa pcm gtn ntg tdf mtx hcq inh pza emb".split(" "));
// One limit for what the model reads and what a citation may quote; long enough to keep the conclusion.
export const ABSTRACT_MAX = 3000;
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref|inc|ltd)$/i;

// Clinical acronyms not in kb/ai/maik-grounding.js ABBR (which already covers pe, dvt, mi, cap, uti,
// copd, chf, ckd, aki, dka, tb, af, htn, lmwh, ufh, nsaid, ppi, acei, arb, ssri, hb, hgb, bp, ecg, ekg).
const EXTRA_ABBR = {
  acs: "acute coronary syndrome",
  ards: "acute respiratory distress syndrome",
  art: "antiretroviral therapy",
  ccb: "calcium channel blocker",
  cin: "cervical intraepithelial neoplasia",
  cva: "stroke",
  dic: "disseminated intravascular coagulation",
  dm: "diabetes mellitus",
  gbs: "guillain barre syndrome",
  gdm: "gestational diabetes mellitus",
  gerd: "gastroesophageal reflux disease",
  gi: "gastrointestinal",
  gib: "gastrointestinal bleeding",
  hap: "hospital acquired pneumonia",
  hbv: "hepatitis b",
  hcv: "hepatitis c",
  he: "hepatic encephalopathy",
  hf: "heart failure",
  hfpef: "heart failure preserved ejection fraction",
  hfref: "heart failure reduced ejection fraction",
  hiet: "high dose insulin euglycemic therapy",
  hiv: "human immunodeficiency virus",
  ibd: "inflammatory bowel disease",
  ibs: "irritable bowel syndrome",
  ich: "intracerebral hemorrhage",
  itp: "immune thrombocytopenia",
  leep: "loop electrosurgical excision procedure",
  mdd: "major depressive disorder",
  nstemi: "non st elevation myocardial infarction",
  oa: "osteoarthritis",
  osa: "obstructive sleep apnea",
  pcp: "pneumocystis pneumonia",
  pcos: "polycystic ovary syndrome",
  pph: "postpartum hemorrhage",
  pud: "peptic ulcer disease",
  ra: "rheumatoid arthritis",
  rsi: "rapid sequence intubation",
  sah: "subarachnoid hemorrhage",
  sbp: "spontaneous bacterial peritonitis",
  sle: "systemic lupus erythematosus",
  stemi: "st elevation myocardial infarction",
  svt: "supraventricular tachycardia",
  tia: "transient ischemic attack",
  ttp: "thrombotic thrombocytopenic purpura",
  uc: "ulcerative colitis",
  ugib: "upper gastrointestinal bleeding",
  vap: "ventilator associated pneumonia",
  vf: "ventricular fibrillation",
  vt: "ventricular tachycardia",
  vte: "venous thromboembolism"
};

// Acronyms PubMed indexes natively in one token so expanding them wastes word slots.
const NATIVE_PUBMED_ACRONYMS = new Set(
  "hiv copd ckd aki dka dvt uti sle acs gbs ttp dic ibd ibs gerd osa pcos gdm mdd bph rsi hbv hcv ards stemi nstemi svt tia sah ich".split(" ")
);

// Keep genuine clinical population words (pregnant, neonatal, infant, pediatric, child).
const DROP_WORDS = new Set((
  // English stopwords, booleans, question/comparison words
  "a an the and or nor not of to in into on at by for from with without vs versus v is are was were " +
  "be been being do does did done should would could can cannot may might will shall must have has had " +
  "which what who whom whose when where why how whether if then than that this these those it its their " +
  "our your my his her him she he they them we us i you as also more most least much many any some each " +
  "both either neither other another such same own only even still yet just very really actually simply " +
  "please kindly want need needs needed get got give given giving take taken taking make made makes " +
  "best better worse worst superior inferior good bad prefer preferred choice choose compare comparison " +
  "between difference role effect effects efficacy safety safe suitable appropriate ok okay " +
  "use used using used case cases patient patients per over under above below after before during since " +
  "until while about against through between within along across toward towards upon " +
  // Numbers written out, time, frequency, routes, forms
  "one two three four five six seven eight nine ten single double triple " +
  "hour hours hr hrs min mins minute minutes day days week weeks wk wks month months mo mos year years yr yrs " +
  "daily once twice thrice weekly monthly yearly hourly every stat " +
  "oral orally po iv im sc subcut subcutaneous topical inhaled nebulized " +
  "tablet tablets tab pill capsule cream ointment drops syrup injection infusion bolus boluses " +
  // Ages, adult sex descriptors, vitals, labs, units, story/vignette words
  "old man woman male female boy girl gentleman lady adult adults " +
  "mr mrs ms dr prof shri smt " +
  "follow followup follow-up review history presenting presents presentation admitted admission " +
  "currently stable unstable ward hospital clinic opd er ed icu doctor doctors specialist specialists " +
  "involved advise advice plan planned order ordered step steps next now today yesterday tomorrow later " +
  "wait waiting judge confirm confirmed confirms suspected likely newly diagnosed asking asks asks " +
  "progressive back travel traveler traveller returned international country india indian pakistan uk usa " +
  "baseline elevated elevation rising rising falling low high mild moderate severe persistent positive negative " +
  "normal abnormal suppressed flaring controlled uncontrolled well poor " +
  "serum blood plasma urine stool sputum level levels count value values result results " +
  "pulse systolic diastolic bp spo rr temp temperature weight height bmi inr hb hgb wbc platelets platelet " +
  "creatinine sodium potassium chloride magnesium kcl glucose albumin " +
  "mg mcg ug gm gram grams kg ml dl cc mm cm mmhg bpm meq mmol iu " +
  "line first second third initial option options drug drugs medication medications medicine medical " +
  "therapy treatment management treat managing care regimen start starting started switch switching " +
  "stop stopping replace replacement repeat repete calculate dosing dose doses dosage " +
  "shows showing show seen found having instead alone apply already " +
  "say says said tell think know mean means explain elaborate detail details reason reasons " +
  "something anything everything nothing thing things way ways time times " +
  "guideline guidelines evidence trial trials study studies data " +
  // General clinical vignette and non-disease descriptive adjectives that dilute PubMed AND queries
  "size coarse sweaty snoring brief rolling right left bilateral side ring shoe face gum heavy " +
  "flabby contracted well-contracted repair routine continuous worsens worsening persists persisting " +
  "features checks farmer drive bathe family recurs recur video pt wht paed paeds " +
  "prescribe perscribe repeat repete sugar suger bright brigth " +
  "oxygen spots ears behind extra needed risk change ask asks " +
  "red fitzpatrick centrofacial evaluate threshold antibiotic antibiotics " +
  // Hinglish grammar and filler words
  "kya hai hain karu karun karau kare karen karna karo nahi nhi bheju bhejein dena dein lena " +
  "baad pehle kab kitna kitni kitne kaun kaha kaisa kaisi batao bata sakta sakti chahiye " +
  "wala wali wale abhi bahut thoda zyada raha rahi rahe chal gaya gayi gaye chalu shuru " +
  "theek thik kharab jaruri zaruri dunga dungi khaya rakhne samajh turant wapas lao diye diya " +
  "liye phir kal roz mahine saal bina sirf ya aur lekin agar toh matlab bhi hota hoti hoga hogi " +
  "badh kam me mein ke ki ka ko se par pe ne ye yeh wo woh iss uss koi kuch sab ab tak " +
  "du dun de lo le ho hua hui hue kar rokne badhane dikh lag aa ja aata aati jaata jaati rakh " +
  "dawa goli khoon peshab"
).split(/\s+/));

// Short (2-3 letter) clinical acronyms worth keeping in PubMed terms.
const KEEP_SHORT_ACRONYMS = new Set(
  "tb pe mi af hf vt bp dka aki ckd uti sbp ttp dic gbs ibs ibd sle acs dvt sah ich tia cva hbv hcv hiv art itp pcp pph ccb cin rsi rsv lvh pud ocd bph osa gdm mdd lti copd ards vte tsh pcr mri ecg ekg eeg".split(" ")
);

// General modifier words kept in narrow queries only if paired, never as the sole condition term.
// Keep neonatal, pediatric, pregnant, pregnancy, postpartum as core disease qualifiers.
const MODIFIER_WORDS = new Set(
  "acute chronic severe mild moderate subacute recurrent persistent refractory primary secondary idiopathic uncomplicated complicated early late active latent compensated decompensated resistant unprovoked newly suspected adult post surgical empiric prophylaxis prophylactic maintenance rescue salvage adjunctive adjuvant combination monotherapy failure failing lower upper left right bilateral diffuse focal localized".split(" ")
);

// Diagnostic/test terms that help keep step 1 specific.
const TEST_TERMS = new Set(
  "mri ct ultrasound doppler ecg ekg eeg biopsy pap pcr culture cultures endoscopy colonoscopy echo echocardiography spirometry angiography screening confirmatory igf tsh hba inr ddimer troponin bnp procalcitonin".split(" ")
);

// Generic constitutional symptoms placed behind specific disease nouns when picking step terms.
const GENERIC_SYMPTOMS = new Set(
  "fever cough pain rash headache vomiting nausea weakness fatigue drowsiness sweating chills swelling weight bleeding abdominal chest throat back joint".split(" ")
);

const INTENT_RULES = [
  { intent: "treatment failure", re: /\b(?:treatment\s+fail|failing|non[- ]?respons|refractory|resistant)\b/i },
  { intent: "dosing", re: /\b(?:dose|dosing|dosage|how\s+much|loading\s+dose|maintenance\s+dose|infusion\s+rate|mg\s*\/\s*kg|calculate)\b/i },
  { intent: "prophylaxis", re: /\b(?:prophylax|prevent(?:ion|ing)?|maintenance)\b/i },
  { intent: "screening", re: /\b(?:screen(?:ing)?)\b/i },
  { intent: "diagnosis", re: /\b(?:diagnos|confirmatory|work[- ]?up|which\s+(?:test|imaging)|what\s+(?:test|imaging)|blood\s+test|first\s+imaging)\b/i },
  { intent: "prognosis", re: /\b(?:prognos|mortality|survival|life\s+expectancy|outcome)\b/i },
  { intent: "treatment", re: /\b(?:treat|manage|therap|regimen|first[- ]?line|second[- ]?line|drug\s+of\s+choice|antibiotic|empiric|switch|start)\b/i }
];

// Normalize UK medical spelling to US so PubMed text matching and ranking see one form.
function normUkUs(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\bhaem/g, "hem")
    .replace(/haemorrhag/g, "hemorrhag")
    .replace(/haemoglobin/g, "hemoglobin")
    .replace(/hypokalaem/g, "hypokalem")
    .replace(/hyperkalaem/g, "hyperkalem")
    .replace(/kalaem/g, "kalem")
    .replace(/calcaem/g, "calcem")
    .replace(/natraem/g, "natrem")
    .replace(/glycaem/g, "glycem")
    .replace(/phosphataem/g, "phosphatem")
    .replace(/candidaem/g, "candidem")
    .replace(/anaem/g, "anem")
    .replace(/bacteraem/g, "bacterem")
    .replace(/oedema/g, "edema")
    .replace(/oesophag/g, "esophag")
    .replace(/diarrhoe/g, "diarrhe")
    .replace(/manoeuvr/g, "maneuver")
    .replace(/paediatr/g, "pediatr")
    .replace(/faec/g, "fec")
    .replace(/sulph/g, "sulf")
    .replace(/tumour/g, "tumor")
    .replace(/leucocyt/g, "leukocyt")
    .replace(/aetiolog/g, "etiolog")
    .replace(/aemia\b/g, "emia");
}

// Strip ages, vitals, labs, doses, numeric expressions and all remaining digits before building terms.
function cleanClinicalText(raw) {
  let t = stripIdentifiers(String(raw || ""));
  t = t.replace(/[’']/g, "'").replace(/[_/]+/g, " ");
  // Expand hyphenated kbTopic slugs without losing phrase word order.
  t = t.replace(/-/g, " ");
  // Drop honorifics and age/sex markers like "44 year old", "46M", "19m", "28yo".
  t = t.replace(/\b\d+(?:\.\d+)?\s*(?:year|yr|month|mo|week|wk|day)s?\s*old\b/gi, " ");
  t = t.replace(/\b\d+(?:\.\d+)?\s*(?:y\s*o|yo)\b/gi, " ");
  t = t.replace(/\b\d+(?:\.\d+)?\s*[mf]\b/gi, " ");
  // Drop lab/vital/dose measurements and attached units.
  t = t.replace(/\b\d+(?:\.\d+)?\s*(?:x\s*10\^?\d*|mg\s*kg|mcg\s*kg|ug\s*kg|g\s*dl|mg\s*dl|mmol\s*l|meq\s*l|iu\s*l|mmhg|bpm|min|hr|hrs|hours?|mins?|minutes?|days?|weeks?|wks?|months?|mos?|years?|yrs?|ml|cc|mg|mcg|ug|gm?|kg|cm|mm|c|f)\b/gi, " ");
  // Disambiguate vital-sign abbreviations followed by a number before punctuation stripping.
  t = t.replace(/\b(?:sbp|dbp|map|hr|rr|spo\s*2?)\s*[:=]?\s*\d+(?:\/\d+)?\b/gi, " ");
  // Keep common GI-bleed phrasing intact before dropping standalone "blood".
  t = t.replace(/\bblood\s+(?:per\s+rectum|in\s+stool|in\s+stools)\b/gi, "rectal bleeding");
  t = t.replace(/\bspo\s*\d+\b/gi, " ");
  t = t.replace(/\bk\s*\+\s*\d*(?:\.\d+)?\b/gi, " ");
  // Remove punctuation except spaces, then remove every digit so no digit ever reaches PubMed.
  t = t.replace(/[^a-zA-Z\s]+/g, " ");
  t = t.replace(/\d+/g, " ");
  return normUkUs(t).replace(/\s+/g, " ").trim();
}

// Expand known bedside abbreviations using maik-grounding.js (via facts) plus EXTRA_ABBR.
// Set keepNativeAcronyms=true when building compact PubMed queries so HIV/COPD stay 1 token.
function expandClinicalAbbr(cleanText, keepNativeAcronyms) {
  const words = cleanText.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length >= 2 && w.length <= 6 && !DROP_WORDS.has(w)) {
      if (keepNativeAcronyms && NATIVE_PUBMED_ACRONYMS.has(w)) {
        out.push(w);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(EXTRA_ABBR, w)) {
        out.push(EXTRA_ABBR[w]);
        continue;
      }
      if (MaiKGround && MaiKGround.facts) {
        const gf = MaiKGround.facts(w);
        const expanded = String((gf && gf.t) || "").trim();
        if (expanded && expanded !== w && /^[a-z\s]+$/.test(expanded) && !/^(?:oncedaily|twicedaily|thricedaily|fourtimesdaily|sixtimesdaily|onceweekly|singledose|iv|im|po|sc|icdcode)$/.test(expanded)) {
          if (!/^(?:blood pressure|hemoglobin|treatment|diagnosis)$/.test(expanded)) {
            out.push(expanded);
            continue;
          }
        }
      }
    }
    out.push(w);
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}

function detectIntent(rawQuestion) {
  const q = String(rawQuestion || "");
  for (let i = 0; i < INTENT_RULES.length; i++) {
    if (INTENT_RULES[i].re.test(q)) return INTENT_RULES[i].intent;
  }
  return "";
}

function extractDrugsFromText(cleanText) {
  if (!FreeCheck || !FreeCheck.extractFacts) return [];
  try {
    const fc = FreeCheck.extractFacts(cleanText, APP_INDEX.lex);
    const seen = new Set();
    const out = [];
    const list = (fc && fc.drugs) || [];
    for (let i = 0; i < list.length; i++) {
      const rawTok = String(list[i].raw || "").toLowerCase().trim();
      // Skip <=3-char FreeCheck brand collisions ("flu" -> influenza vaccine, "ccb" -> amlodipine)
      // unless the token is a known short drug abbreviation.
      if (rawTok.length <= 3 && !SAFE_SHORT_DRUGS.has(rawTok)) continue;
      let name = String(list[i].canon || list[i].raw || "").toLowerCase();
      name = name.replace(/\s*\+\s*/g, " ").replace(/[^a-z\s-]/g, " ").replace(/\s+/g, " ").trim();
      if (!name || name.length < 4 || DROP_WORDS.has(name) || seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
    return out;
  } catch (e) {
    return [];
  }
}

function extractTokens(cleanText, drugWordSet, keepNativeAcronyms) {
  const expanded = expandClinicalAbbr(cleanText, keepNativeAcronyms);
  const parts = expanded.split(/\s+/);
  const condWords = [];
  const coreWords = [];
  const testWords = [];
  const seen = new Set();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (!w || DROP_WORDS.has(w) || seen.has(w)) continue;
    if (w.length < 3 && !KEEP_SHORT_ACRONYMS.has(w)) continue;
    if (drugWordSet && drugWordSet.has(w)) continue;
    seen.add(w);
    if (TEST_TERMS.has(w)) {
      testWords.push(w);
      continue;
    }
    condWords.push(w);
    if (!MODIFIER_WORDS.has(w)) coreWords.push(w);
  }
  condWords.sort((a, b) => (GENERIC_SYMPTOMS.has(a) ? 1 : 0) - (GENERIC_SYMPTOMS.has(b) ? 1 : 0));
  coreWords.sort((a, b) => (GENERIC_SYMPTOMS.has(a) ? 1 : 0) - (GENERIC_SYMPTOMS.has(b) ? 1 : 0));
  return { condWords, coreWords, testWords, expanded };
}

function sanitiseStep(step) {
  // Final safety pass: never emit digits, stray punctuation, or long sentence-like queries.
  return String(step || "")
    .replace(/\d+/g, "")
    .replace(/[^a-zA-Z()\s-]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^\s+|\s+$/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 96);
}

/**
 * Pure function: returns 2 to 4 PubMed query terms ordered narrow -> broad.
 * Uses FreeCheck's drug lexicon, maik-grounding.js abbreviations, and kbTopic when provided.
 */
export function searchSteps(input) {
  const opts = (typeof input === "string") ? { question: input } : (input || {});
  const qRaw = String(opts.question || "");
  const topicRaw = String(opts.topic || "");
  const kbRaw = String(opts.kbTopic || "");

  const qClean = cleanClinicalText(qRaw);
  const topicClean = cleanClinicalText(topicRaw);
  const kbClean = cleanClinicalText(kbRaw);
  const combined = [kbClean, topicClean, qClean].filter(Boolean).join(" ");
  if (!combined) return [];

  // Extract drugs from raw+clean text so FreeCheck catches brand names and UK/US synonyms.
  const drugs = extractDrugsFromText(qClean + " " + topicClean);
  const drugWordSet = new Set();
  for (let i = 0; i < drugs.length; i++) {
    drugs[i].split(/\s+/).forEach((w) => { if (w) drugWordSet.add(w); });
  }

  // Condition source priority: kbTopic -> question -> topic.
  // Never let a pre-filtered `topic` (e.g. old researchTermFor output) discard words from `question`.
  const kbToks = kbClean ? extractTokens(kbClean, drugWordSet, true) : { condWords: [], coreWords: [], testWords: [] };
  const qToks = qClean ? extractTokens(qClean, drugWordSet, true) : { condWords: [], coreWords: [], testWords: [] };
  const topicToks = topicClean ? extractTokens(topicClean, drugWordSet, true) : { condWords: [], coreWords: [], testWords: [] };

  let condWords = [];
  let coreWords = [];
  if (kbToks.coreWords.length) {
    condWords = kbToks.condWords;
    coreWords = kbToks.coreWords;
  } else if (qToks.coreWords.length) {
    condWords = qToks.condWords;
    coreWords = qToks.coreWords;
  } else if (topicToks.coreWords.length) {
    condWords = topicToks.condWords;
    coreWords = topicToks.coreWords;
  } else {
    condWords = kbToks.condWords.length ? kbToks.condWords : (qToks.condWords.length ? qToks.condWords : topicToks.condWords);
    coreWords = condWords;
  }

  const testWords = qToks.testWords.length ? qToks.testWords : topicToks.testWords;
  const intent = detectIntent(qRaw || topicRaw);

  // Pick a compact condition phrase (at most 3 words, preferring core non-modifier words).
  const condFull = (condWords.length <= 3 ? condWords : coreWords.slice(0, 3)).slice(0, 3).join(" ");
  const condShort = (coreWords.length ? coreWords : condWords).slice(0, 2).join(" ");
  const condSingle = (coreWords.length ? coreWords : condWords)[0] || "";

  const drug1 = drugs[0] || "";
  const drug2 = drugs[1] || "";
  const test1 = testWords[0] || "";
  const focusList = [];
  if (drug1) focusList.push(drug1);
  if (drug2) focusList.push(drug2);
  if (test1 && focusList.length < 2) focusList.push(test1);

  const steps = [];
  const seen = new Set();
  function push(raw) {
    const s = sanitiseStep(raw);
    if (!s) return;
    const key = s.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    steps.push(s);
  }

  // Step 1 (narrowest): condition + drug(s) or test or intent.
  if (condShort && drug1) {
    push(condShort + " " + drug1);
  } else if (condShort && test1) {
    push(condShort + " " + test1);
  } else if (condFull && intent) {
    push(condFull + " " + intent);
  } else if (condFull) {
    push(condFull);
  } else if (drug1 && intent) {
    push(drug1 + " " + intent);
  } else if (drug1) {
    push(drug1);
  }

  // Step 2 (medium): OR focus terms with core condition, or drop intent/modifier.
  if (condShort && focusList.length >= 2) {
    push(condShort + " (" + focusList.slice(0, 2).join(" OR ") + ")");
  } else if (condFull && condFull !== condShort && !drug1 && !test1) {
    push(condShort);
  } else if (condSingle && focusList.length === 1) {
    push(condShort + (intent ? " (" + focusList[0] + " OR " + intent + ")" : ""));
  } else if (condShort && intent) {
    push(condShort);
  } else if (condShort) {
    push(condShort + " management");
  }

  // Step 3 (broad): core condition alone (up to 2 words).
  if (condShort) push(condShort);

  // Step 4 (broadest fallback): single core noun OR two core words when multi-word.
  if (coreWords.length >= 2) {
    push("(" + coreWords.slice(0, 2).join(" OR ") + ")");
  } else if (condSingle && condSingle !== condShort) {
    push(condSingle);
  } else if (drug1 && condSingle && steps.length < 2) {
    push(drug1);
  } else if (steps.length === 1) {
    // Guarantee at least 2 narrow->broad steps when there is a valid term.
    const only = steps[0];
    steps.length = 0;
    seen.clear();
    push(only + " " + (intent || "management"));
    push(only);
  }

  return steps.slice(0, 4);
}

// Parse PubMed translationset to identify terms that mapped to MeSH or Supplementary Concept.
function extractMeshMappedTerms(translationset) {
  const mapped = [];
  const list = Array.isArray(translationset) ? translationset : [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (!entry || !entry.from || !entry.to) continue;
    if (/\[MeSH Terms\]|\[Supplementary Concept\]/i.test(entry.to)) {
      const clean = sanitiseStep(entry.from);
      if (clean && !DROP_WORDS.has(clean.toLowerCase())) mapped.push(clean);
    }
  }
  return mapped;
}

// The timer stays armed across ncbiFetch's rate-limit sleep and the body read so budgetMs is strictly respected.
async function ncbiRead(url, accept, env, read, timeoutMs) {
  const ctrl = new AbortController();
  const limit = Math.max(1, Math.min(TIMEOUT_MS, timeoutMs || TIMEOUT_MS));
  let timer;
  const abortPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    }, limit);
  });
  try {
    const work = (async () => {
      const r = await ncbiFetch(url, { headers: { "User-Agent": UA, "Accept": accept }, signal: ctrl.signal }, env);
      if (!r.ok) throw new Error("ncbi " + r.status);
      return await read(r);
    })();
    work.catch(() => {});
    return await Promise.race([work, abortPromise]);
  } finally {
    clearTimeout(timer);
  }
}

function normalizePubTypes(list) {
  const out = [];
  const seen = new Set();
  const arr = Array.isArray(list) ? list : [];
  for (let i = 0; i < arr.length; i++) {
    const s = String(arr[i] || "").replace(/\s+/g, " ").trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

// Tier order: Guideline > Meta-Analysis / Systematic Review > Review > Randomized Controlled Trial > other.
export function pubTypeTier(pubTypes) {
  const pts = Array.isArray(pubTypes) ? pubTypes : [pubTypes];
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = String(pts[i] || "").toLowerCase();
    if (!p) continue;
    if (/practice guideline|guideline|consensus development/.test(p)) return 4;
    if (/meta-analysis|systematic review/.test(p)) { if (best < 3) best = 3; }
    else if (/\breview\b/.test(p) && !/peer review|book review/.test(p)) { if (best < 2) best = 2; }
    else if (/randomized controlled trial|controlled clinical trial|clinical trial|\brct\b/.test(p)) { if (best < 1) best = 1; }
  }
  return best;
}

function pickPrimaryPubType(pubTypes) {
  const pts = normalizePubTypes(pubTypes);
  return pts.filter((p) => /practice guideline|guideline/i.test(p))[0] ||
    pts.filter((p) => /systematic review|meta-analysis/i.test(p))[0] ||
    pts.filter((p) => /\breview\b/i.test(p))[0] ||
    pts.filter((p) => /randomized controlled trial|clinical trial/i.test(p))[0] ||
    pts[0] || "";
}

function stripTags(s) {
  return String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function buildEpmcQuery(step) {
  const s = sanitiseStep(step);
  if (!s) return "";
  return "(" + s + ") AND " + EPMC_PTYPE_FILTER + " AND LANG:eng AND (PUB_YEAR:[2013 TO 3000])";
}

function buildRankProfile(question, topic, kbTopic) {
  const qClean = cleanClinicalText(question || "");
  const topicClean = cleanClinicalText(topic || "");
  const kbClean = cleanClinicalText(kbTopic || "");
  const qAndTopic = [qClean, topicClean].filter(Boolean).join(" ");
  const drugs = extractDrugsFromText(qAndTopic);
  const drugWordSet = new Set();
  for (let i = 0; i < drugs.length; i++) {
    drugs[i].split(/\s+/).forEach((w) => { if (w) drugWordSet.add(w); });
  }

  const kbToks = kbClean ? extractTokens(kbClean, drugWordSet) : { condWords: [], coreWords: [] };
  const topicToks = topicClean ? extractTokens(topicClean, drugWordSet) : { condWords: [], coreWords: [] };
  const qToks = qClean ? extractTokens(qClean, drugWordSet) : { condWords: [], coreWords: [] };

  // Core condition tokens used for the hard "condition must appear in title or abstract" gate.
  const condSource = kbToks.coreWords.length ? kbToks.coreWords
    : (qToks.coreWords.length ? qToks.coreWords
      : (topicToks.coreWords.length ? topicToks.coreWords : (qToks.condWords.length ? qToks.condWords : topicToks.condWords)));
  const condTokens = Array.from(new Set(condSource.slice(0, 4)));

  // Lexical scoring token set (matches lexicalRank's 4+ char overlap + short medical acronyms).
  const allText = normUkUs([kbClean, topicClean, qClean].filter(Boolean).join(" "));
  const lexSet = new Set();
  const rawWords = expandClinicalAbbr(allText).split(/\s+/);
  for (let i = 0; i < rawWords.length; i++) {
    const w = rawWords[i];
    if (!w || DROP_WORDS.has(w)) continue;
    if (w.length >= 4 || KEEP_SHORT_ACRONYMS.has(w)) lexSet.add(w);
  }
  const stemSet = new Set();
  if (MaiKGround && MaiKGround.facts) {
    const gf = MaiKGround.facts(allText);
    Object.keys((gf && gf.terms) || {}).forEach((t) => {
      if (t.length >= 4 && !DROP_WORDS.has(t)) stemSet.add(t);
    });
  }

  return { condTokens, drugs, lexSet, stemSet };
}

function tokenMatchesText(tok, normText, wordSet) {
  if (!tok) return false;
  if (tok.length <= 3) return wordSet.has(tok);
  if (normText.indexOf(tok) >= 0) return true;
  // Light stem match for inflected clinical nouns (e.g. "acromegalic" / "acromegaly", "vasculitic" / "vasculitis").
  if (tok.length >= 6 && normText.indexOf(tok.slice(0, tok.length - 2)) >= 0) return true;
  return false;
}

function scorePaper(paper, profile) {
  const titleBase = normUkUs(paper.title || "");
  const absBase = normUkUs(paper.abstract || "");
  const titleNorm = expandClinicalAbbr(titleBase.replace(/[^a-z0-9\s]+/g, " "), false);
  const absNorm = expandClinicalAbbr(absBase.replace(/[^a-z0-9\s]+/g, " "), false);
  const titleWords = new Set((titleBase + " " + titleNorm).match(/[a-z]{2,}/g) || []);
  const absWords = new Set((absBase + " " + absNorm).match(/[a-z]{2,}/g) || []);
  const combinedNorm = titleNorm + " " + absNorm;
  const combinedWords = new Set([...titleWords, ...absWords]);

  // Condition gate: at least one core condition token must appear in title or abstract.
  // If no condition token existed (drug-only query), require a drug match.
  let condMatches = 0;
  let condTitleMatches = 0;
  if (profile.condTokens.length) {
    for (let i = 0; i < profile.condTokens.length; i++) {
      const tok = profile.condTokens[i];
      if (tokenMatchesText(tok, titleNorm, titleWords)) { condMatches++; condTitleMatches++; }
      else if (tokenMatchesText(tok, absNorm, absWords)) { condMatches++; }
    }
    if (condMatches === 0) return { pass: false, score: 0 };
  }

  let score = 0;
  // Title hits weighted 2x over abstract hits.
  profile.lexSet.forEach((tok) => {
    if (tokenMatchesText(tok, titleNorm, titleWords)) score += 2;
    else if (tokenMatchesText(tok, absNorm, absWords)) score += 1;
  });

  // Grounding stem hits add light recall for paraphrases.
  if (MaiKGround && MaiKGround.facts && profile.stemSet.size) {
    const titleStems = MaiKGround.facts(titleNorm).terms || {};
    const absStems = MaiKGround.facts(absNorm).terms || {};
    profile.stemSet.forEach((st) => {
      if (profile.lexSet.has(st)) return;
      if (titleStems[st]) score += 1;
      else if (absStems[st]) score += 0.5;
    });
  }

  // Canonical drug matches via FreeCheck.
  let drugHits = 0;
  for (let i = 0; i < profile.drugs.length; i++) {
    const d = profile.drugs[i];
    if (titleNorm.indexOf(d) >= 0) { score += 3; drugHits++; }
    else if (absNorm.indexOf(d) >= 0) { score += 1.5; drugHits++; }
  }
  if (!profile.condTokens.length && profile.drugs.length && drugHits === 0) {
    return { pass: false, score: 0 };
  }

  // Bonus when the core condition appears in the title itself.
  if (condTitleMatches > 0) score += condTitleMatches;
  if (combinedNorm.trim() && combinedWords.size === 0) return { pass: false, score: 0 };

  return { pass: score > 0 || condMatches > 0, score };
}

function mergePaper(target, incoming) {
  if (!target.abstract && incoming.abstract) target.abstract = incoming.abstract;
  else if (incoming.abstract && target.abstract && incoming.abstract.length > target.abstract.length) {
    target.abstract = incoming.abstract;
  }
  if (!target.journal && incoming.journal) target.journal = incoming.journal;
  if (!target.year && incoming.year) target.year = incoming.year;
  if (!target.doi && incoming.doi) target.doi = incoming.doi;
  const mergedPts = normalizePubTypes([].concat(target.pubTypes || [], incoming.pubTypes || []));
  target.pubTypes = mergedPts;
  target.pubtype = pickPrimaryPubType(mergedPts);
  return target;
}

export async function fetchEvidencePapers(env, topic, opts) {
  opts = opts || {};
  const limit = Math.max(1, Math.min(25, opts.limit || 6));
  const budgetMs = Math.max(1, Number(opts.budgetMs) || DEFAULT_BUDGET_MS);
  const deadline = Date.now() + budgetMs;
  const remainingMs = () => Math.max(0, deadline - Date.now());
  const filt = opts.ptypeFilter || DEFAULT_FILTER;
  const cred = ncbiParams(env);
  const question = opts.question != null ? String(opts.question) : String(topic || "");
  const kbTopic = opts.kbTopic != null ? String(opts.kbTopic) : "";

  const steps = searchSteps({ question, topic: String(topic || ""), kbTopic });
  const fallbackTopic = sanitiseStep(String(topic || question || ""));
  const querySteps = steps.length ? steps : (fallbackTopic ? [fallbackTopic] : []);
  if (!querySteps.length) return [];

  // Start Europe PMC in parallel with NCBI esearch; failure or timeout never blocks NCBI.
  // Pick a plain (non-OR) condition step so Europe PMC returns rich candidates in ~500 ms.
  // Omit `sort`: Europe PMC's default sort is relevance, and `sort=RELEVANCE desc` returns HTTP 503.
  const epmcCtrl = new AbortController();
  const plainSteps = querySteps.filter((s) => !/\bOR\b/.test(s));
  const epmcStep = (plainSteps.length >= 2 && plainSteps[0].split(/\s+/).length >= 3)
    ? plainSteps[plainSteps.length - 1]
    : (plainSteps[0] || querySteps[0]);
  let epmcResolved = null;
  const epmcPromise = (opts.disableEuropePmc || remainingMs() <= 50)
    ? Promise.resolve([])
    : (async () => {
      const q = buildEpmcQuery(epmcStep);
      if (!q) return [];
      const t = Math.max(1, remainingMs());
      const timer = setTimeout(() => epmcCtrl.abort(), t);
      try {
        const url = EPMC + "?query=" + encodeURIComponent(q) +
          "&format=json&resultType=core&pageSize=" + Math.max(limit, 12);
        const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" }, signal: epmcCtrl.signal });
        if (!r.ok) return [];
        const j = await r.json();
        const list = (j && j.resultList && j.resultList.result) || [];
        const out = [];
        for (let i = 0; i < list.length; i++) {
          const x = list[i];
          if (!x) continue;
          const title = stripTags(x.title).replace(/\.$/, "").trim();
          if (!title) continue;
          const pmid = String(x.pmid || "").trim();
          const doi = String(x.doi || "").trim().toLowerCase();
          const ptsRaw = (x.pubTypeList && Array.isArray(x.pubTypeList.pubType)) ? x.pubTypeList.pubType : [];
          const pubTypes = normalizePubTypes(ptsRaw);
          const year = x.pubYear ? String(x.pubYear) : (x.firstPublicationDate ? String(x.firstPublicationDate).slice(0, 4) : "");
          const urlOut = pmid
            ? "https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/"
            : (doi ? "https://doi.org/" + doi : "https://europepmc.org/article/" + (x.source || "MED") + "/" + x.id);
          out.push({
            title,
            journal: stripTags((x.journalInfo && x.journalInfo.journal && (x.journalInfo.journal.medlineAbbreviation || x.journalInfo.journal.title)) || x.journalTitle || ""),
            year: /^\d{4}$/.test(year) ? year : "",
            pubtype: pickPrimaryPubType(pubTypes),
            pubTypes,
            url: urlOut,
            pmid,
            doi,
            abstract: stripTags(x.abstractText)
          });
        }
        return out;
      } catch (e) {
        return [];
      } finally {
        clearTimeout(timer);
      }
    })();
  epmcPromise.then((res) => { epmcResolved = res; }, () => { epmcResolved = []; });

  // Run narrow -> broad esearch steps (max 3 calls), stopping once 6+ unique IDs are collected.
  const idList = [];
  const seenIds = new Set();
  const usedTerms = [];
  let esearchError = null;
  let esearchSucceeded = 0;
  let timedOut = false;

  const efetchCap = Math.min(MAX_EFETCH_IDS, Math.max(limit * 2, 12));
  const plan = querySteps.slice(0, MAX_ESEARCH_CALLS);
  for (let i = 0; i < plan.length && idList.length < MIN_USABLE_STOP; i++) {
    const rem = remainingMs();
    if (rem <= 20) { timedOut = true; break; }
    const stepTerm = plan[i];
    usedTerms.push(stepTerm);
    const q = "(" + stepTerm + " AND " + filt + ' AND English[lang] AND ("2013"[dp] : "3000"[dp])) NOT ("Retracted Publication"[pt] OR "Published Erratum"[pt])';
    try {
      // Cap each esearch call so a single slow NCBI response cannot starve efetch or consume the whole budget.
      const esTimeout = Math.min(rem, 3000);
      const ej = await ncbiRead(
        EUTILS + "esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=" + efetchCap + "&term=" + encodeURIComponent(q) + cred,
        "application/json", env, (r) => r.json(), esTimeout
      );
      if (ej && ej.esearchresult && ej.esearchresult.ERROR) {
        esearchError = new Error("esearch-error");
        continue;
      }
      esearchSucceeded++;
      const ids = (ej && ej.esearchresult && ej.esearchresult.idlist) || [];
      for (let j = 0; j < ids.length; j++) {
        const id = String(ids[j] || "").trim();
        if (id && !seenIds.has(id)) {
          seenIds.add(id);
          idList.push(id);
        }
      }
      // If step 1 came back sparse and PubMed mapped a subset of words to MeSH, insert those as next step.
      if (i === 0 && idList.length < MIN_USABLE_STOP && plan.length < MAX_ESEARCH_CALLS) {
        const meshTerms = extractMeshMappedTerms(ej && ej.esearchresult && ej.esearchresult.translationset);
        const meshStep = sanitiseStep(meshTerms.slice(0, 2).join(" "));
        if (meshStep && meshStep.toLowerCase() !== stepTerm.toLowerCase() && plan.indexOf(meshStep) < 0) {
          plan.splice(1, 0, meshStep);
        }
      }
    } catch (e) {
      if (e && e.name === "AbortError") {
        timedOut = true;
        // Leave enough budget for efetch / Europe PMC rather than burning the rest on another esearch timeout.
        if (remainingMs() < 2000) break;
        continue;
      }
      esearchError = e;
    }
  }

  // ONE efetch for up to 20 unioned PMIDs (12 when limit <= 6 to keep XML payload fast).
  const fetchIds = idList.slice(0, efetchCap);
  let ncbiPapers = [];
  let efetchError = null;
  if (fetchIds.length && remainingMs() > 20) {
    try {
      const xml = await ncbiRead(
        EUTILS + "efetch.fcgi?db=pubmed&retmode=xml&rettype=abstract&id=" + fetchIds.join(",") + cred,
        "application/xml", env, (r) => r.text(), remainingMs()
      );
      const recs = parsePubmedXml(xml);
      const byId = new Map();
      for (let i = 0; i < recs.length; i++) {
        if (recs[i] && recs[i].pmid) byId.set(String(recs[i].pmid), recs[i]);
      }
      for (let i = 0; i < fetchIds.length; i++) {
        const id = String(fetchIds[i]);
        const r = byId.get(id);
        if (!r || !r.title) continue;
        const pubTypes = normalizePubTypes(r.pubTypes || []);
        ncbiPapers.push({
          title: String(r.title).replace(/\s+/g, " ").replace(/\.$/, "").trim(),
          journal: r.journal || "",
          year: r.ts ? String(new Date(r.ts).getUTCFullYear()) : "",
          pubtype: pickPrimaryPubType(pubTypes),
          pubTypes,
          url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/",
          pmid: id,
          doi: String(r.doi || "").trim().toLowerCase(),
          abstract: r.abstract || ""
        });
      }
    } catch (e) {
      if (e && e.name === "AbortError") timedOut = true;
      else efetchError = e;
    }
  } else if (fetchIds.length) {
    timedOut = true;
  }

  // Collect Europe PMC results within remaining budget; never discard an already-resolved result.
  let epmcPapers = [];
  if (epmcResolved !== null) {
    epmcPapers = epmcResolved;
  } else {
    const epmcRem = remainingMs();
    if (epmcRem > 5) {
      epmcPapers = await Promise.race([
        epmcPromise,
        new Promise((resolve) => setTimeout(() => { epmcCtrl.abort(); resolve(epmcResolved || []); }, epmcRem))
      ]);
    } else {
      epmcCtrl.abort();
      epmcPapers = epmcResolved || [];
    }
  }

  // Merge NCBI and Europe PMC by PMID first, then DOI.
  const merged = [];
  const byPmid = new Map();
  const byDoi = new Map();
  let order = 0;

  function addPaper(p) {
    if (!p || !p.title) return;
    const pmid = String(p.pmid || "").trim();
    const doi = String(p.doi || "").trim().toLowerCase();
    const existing = (pmid && byPmid.get(pmid)) || (doi && byDoi.get(doi)) || null;
    if (existing) {
      mergePaper(existing.paper, p);
      if (pmid && !byPmid.has(pmid)) byPmid.set(pmid, existing);
      if (doi && !byDoi.has(doi)) byDoi.set(doi, existing);
      return;
    }
    const rec = {
      idx: order++,
      paper: {
        title: p.title,
        journal: p.journal || "",
        year: p.year || "",
        pubtype: p.pubtype || "",
        pubTypes: normalizePubTypes(p.pubTypes || []),
        url: p.url,
        pmid,
        doi,
        abstract: p.abstract || ""
      }
    };
    merged.push(rec);
    if (pmid) byPmid.set(pmid, rec);
    if (doi) byDoi.set(doi, rec);
  }

  for (let i = 0; i < ncbiPapers.length; i++) addPaper(ncbiPapers[i]);
  for (let i = 0; i < epmcPapers.length; i++) addPaper(epmcPapers[i]);

  if (!merged.length) {
    if (!timedOut && efetchError) throw efetchError;
    if (!timedOut && esearchSucceeded === 0 && esearchError) throw esearchError;
    return [];
  }

  // Score, filter out off-topic/loosely related papers, and rank.
  const profile = buildRankProfile(question, String(topic || ""), kbTopic);
  const scored = [];
  let maxScore = 0;
  for (let i = 0; i < merged.length; i++) {
    const sc = scorePaper(merged[i].paper, profile);
    if (!sc.pass) continue;
    if (sc.score > maxScore) maxScore = sc.score;
    scored.push({
      paper: merged[i].paper,
      score: sc.score,
      tier: pubTypeTier(merged[i].paper.pubTypes),
      year: parseInt(merged[i].paper.year, 10) || 0,
      idx: merged[i].idx
    });
  }

  // Drop weakly related papers when strong matches exist: 2 good papers beat 6 poor ones.
  const floor = maxScore >= 6 ? Math.max(2, maxScore * 0.25) : 0;
  const kept = floor > 0 ? scored.filter((x) => x.score >= floor) : scored;

  kept.sort((a, b) =>
    (b.score - a.score) ||
    (b.tier - a.tier) ||
    (b.year - a.year) ||
    (a.idx - b.idx)
  );

  return kept.slice(0, limit).map((x) => ({
    title: x.paper.title,
    journal: x.paper.journal,
    year: x.paper.year,
    pubtype: x.paper.pubtype,
    pubTypes: x.paper.pubTypes,
    url: x.paper.url,
    pmid: x.paper.pmid,
    abstract: x.paper.abstract
  }));
}

function splitIntoSentences(text) {
  const out = [];
  let start = 0;
  for (let i = 1; i < text.length - 1; i++) {
    const ch = text[i];
    if (!/[.!?]/.test(ch)) continue;
    if (!/\s/.test(text[i + 1])) continue;
    if (ch === "." && /\d/.test(text[i - 1]) && /\d/.test(text[i + 2] || "")) continue;
    if (ABBR_END_RE.test(text.slice(Math.max(0, i - 8), i))) continue;
    const seg = text.slice(start, i + 1).trim();
    if (seg) out.push(seg);
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

function cutLongSentence(s, maxLen) {
  const chunks = [];
  let rest = s;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf(" ", maxLen);
    // Avoid breaking across a spaced decimal such as "2. 5".
    while (cut > 0 && /\d\.$/.test(rest.slice(Math.max(0, cut - 2), cut)) && /^\d/.test(rest.slice(cut + 1))) {
      cut = rest.lastIndexOf(" ", cut - 1);
    }
    if (cut <= 0) cut = maxLen;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function splitPassages(abstract) {
  const clean = String(abstract || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sents = splitIntoSentences(clean);
  const out = [];
  let buf = "";
  for (let i = 0; i < sents.length; i++) {
    const s = sents[i];
    if (!s) continue;
    if (s.length > MAX_PASSAGE) {
      if (buf) { out.push(buf); buf = ""; }
      const parts = cutLongSentence(s, MAX_PASSAGE);
      for (let j = 0; j < parts.length; j++) out.push(parts[j]);
      continue;
    }
    if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= MAX_PASSAGE) {
      buf += " " + s;
    } else {
      out.push(buf);
      buf = s;
    }
  }
  if (buf) out.push(buf);
  return out;
}

function scoreSupport(sentEntry, passEntry) {
  let score = 0;
  sentEntry.drugs.forEach((d) => { if (passEntry.drugs.has(d)) score += 3; });
  const sTerms = Object.keys(sentEntry.terms);
  const matchedTerms = new Set();
  for (let i = 0; i < sTerms.length; i++) {
    if (passEntry.terms[sTerms[i]]) { matchedTerms.add(sTerms[i]); score += 1; }
  }
  sentEntry.lex.forEach((tok) => {
    if (passEntry.lex.has(tok) && !matchedTerms.has(tok)) score += 1;
  });
  const pFreqs = new Set(passEntry.freq);
  for (let i = 0; i < sentEntry.freq.length; i++) {
    if (pFreqs.has(sentEntry.freq[i])) score += 1;
  }
  return score;
}

function bestMatchForSource(sentEntry, compiledSrc) {
  let bestScore = -1;
  let bestIdx = -1;
  for (let pi = 0; pi < compiledSrc.passages.length; pi++) {
    const entry = compiledSrc.passages[pi].entry;
    if (!passageSupportsSentence(sentEntry, entry)) continue;
    const sc = scoreSupport(sentEntry, entry);
    if (sc > bestScore) { bestScore = sc; bestIdx = pi; }
  }
  return bestIdx >= 0 ? { id: compiledSrc.id, score: bestScore, passIdx: bestIdx } : null;
}

export function evidenceProof(answerText, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const compiled = [];
  const byId = new Map();
  const usedById = new Map();

  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s) continue;
    const id = Number(s.n) || (i + 1);
    const rawPassages = Array.isArray(s.passages) ? s.passages : [];
    const passages = [];
    for (let p = 0; p < rawPassages.length; p++) {
      const t = typeof rawPassages[p] === "string" ? rawPassages[p] : (rawPassages[p] && rawPassages[p].text);
      const clean = String(t || "").trim();
      if (clean) passages.push({ text: clean, entry: compileFactEntry(clean) });
    }
    const rec = {
      id,
      title: String(s.title || ""),
      url: s.url ? String(s.url) : "",
      pmid: s.pmid ? String(s.pmid) : "",
      site: s.site ? String(s.site) : "",
      year: s.year ? String(s.year) : "",
      passages
    };
    compiled.push(rec);
    byId.set(id, rec);
    usedById.set(id, new Set());
  }

  const rawSentences = splitAnswerSentencesWithCites(answerText);
  const sentences = [];
  for (let i = 0; i < rawSentences.length; i++) {
    const rs = rawSentences[i];
    if (rs.text === CLOSING_LINE) continue;
    const sentEntry = compileFactEntry(rs.text);

    // Check the model's own [n] markers first; keep only those backed by that paper's abstract.
    const survivingOwn = [];
    for (let ci = 0; ci < rs.cites.length; ci++) {
      const src = byId.get(rs.cites[ci]);
      if (!src) continue;
      const m = bestMatchForSource(sentEntry, src);
      if (m) survivingOwn.push(m);
    }

    let chosen = survivingOwn;
    if (!chosen.length) {
      chosen = [];
      for (let si = 0; si < compiled.length; si++) {
        const m = bestMatchForSource(sentEntry, compiled[si]);
        if (m) chosen.push(m);
      }
    }

    chosen.sort((a, b) => (b.score - a.score) || (a.id - b.id));
    chosen = chosen.slice(0, MAX_SOURCES_PER_SENTENCE);

    const ids = [];
    for (let k = 0; k < chosen.length; k++) {
      ids.push(chosen[k].id);
      usedById.get(chosen[k].id).add(chosen[k].passIdx);
    }
    sentences.push({ text: rs.text, sources: ids, supported: ids.length > 0 });
  }

  const proofSources = compiled.map((s) => {
    const used = usedById.get(s.id);
    const kept = [];
    for (let pi = 0; pi < s.passages.length && kept.length < MAX_PASSAGES_PER_SOURCE; pi++) {
      if (used.has(pi)) kept.push({ text: s.passages[pi].text });
    }
    return {
      id: s.id,
      title: s.title,
      url: s.url,
      pmid: s.pmid,
      site: s.site,
      year: s.year,
      passages: kept
    };
  });

  return { sentences, proofSources };
}
