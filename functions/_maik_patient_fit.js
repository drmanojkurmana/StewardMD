/* functions/_maik_patient_fit.js — Job S: fit the answer to THIS patient (cite2 only).
 *
 * Deterministic modifier detection over the question + patientCase, verbatim
 * fit lines from the picked protocol records, and at most one extra protocol
 * (the modifier disease's own) whose lines share a topic with the question.
 * No clinical facts live here: every line quoted comes from our source files.
 */

import { possibleAnaphylaxis, protocolFullParts, protocolPartsWithSections, protocolRecord, loadProtocolIndex, loadProtocolById, pickedProtocolSources, normConditionName, conditionNameVariants } from "./_maik_protocol_pick.js";
import { splitSourceItems, extractQuotePassage } from "./_maik_judge.js";
import { parseDoses, textMentionsDrug, clauseFiguresForDrug } from "./_maik_protocol_dose.js";
import { drugCanonsOf } from "./_maik_dose_sources.js";

const G6PD_UNKNOWN = "status not known: test pending or a relative affected";
const G6PD_UNKNOWN_RULE = "G6PD STATUS IS NOT KNOWN: for a drug the sources call contraindicated in G6PD deficiency, the first line must say to wait for an urgent G6PD result, what to give meanwhile, and only then any exception the sources allow and who decides it. Never open with a plain yes.";
// Our AKI and CKD pages say avoid NSAIDs (NICE NG203 1.3.8 is softer: caution, acute use lowers GFR). 2026-12-25: a dehydrated 82-year-old
// with eGFR 36 was offered an anti-inflammatory on a cut-off borrowed from the wrist fracture page.
const RENAL_RULE = "KIDNEY IMPAIRMENT: do not offer an NSAID or 'anti-inflammatory' by mouth or injection, whatever eGFR cut-off a source quotes for stable patients, above all with dehydration, infection, shock or a rising creatinine; name a kidney-safe pain relief instead. Give a drug dose only if the source line fits this kidney function; if it gives just the general rule, say the dose for this kidney function must be checked and do not print the general dose.";
const REACTION_RULE = "ANAPHYLAXIS IS POSSIBLE (skin signs with airway, breathing or circulation trouble within minutes of a trigger): the first lines must say to give IM adrenaline now, with the source's dose and site, if anaphylaxis is suspected or cannot be excluded. A milder look-alike may be named as more likely, but only after that. Never use the response to an antihistamine to decide.";
const KIND_ORDER = ["reaction", "pregnancy", "breastfeeding", "age", "child", "older_adult", "renal", "liver", "copd", "asthma", "heart_failure", "shock", "anticoagulant", "allergy", "immunosuppression", "g6pd"];
const KIND_LABEL = {
  reaction: "possible anaphylaxis",
  pregnancy: "pregnant", breastfeeding: "breastfeeding", age: "age", child: "child", older_adult: "older adult (75+)",
  renal: "renal impairment", liver: "liver disease", copd: "COPD/CO2 retention", asthma: "asthma",
  heart_failure: "heart failure", shock: "shock/instability", anticoagulant: "on anticoagulant/antiplatelet",
  allergy: "drug allergy", immunosuppression: "immunosuppression", g6pd: "G6PD deficiency"
};

// Term patterns per kind, matched whole-word on the lowered text. A few cheap
// misspellings ride along; nothing probabilistic.
const TERMS = {
  pregnancy: ["pregnan\\w*", "pregnent", "preganant", "gestation\\w*", "antenatal", "(?:first|second|third)\\s*trimester"],
  breastfeeding: ["breastfeed\\w*", "breast\\s*feeding", "lactating", "lactation"],
  child: ["child(?![-\\s]*(?:pugh|turcotte))\\w*", "paediatric", "pediatric", "infant\\w*", "neonat\\w*", "baby", "babies", "toddler\\w*", "adolescen\\w*"],
  older_adult: ["elderly", "geriatric", "older\\s*adult"],
  renal: ["egfr", "crcl", "creatinine\\s*clearance", "chronic\\s*kidney\\s*disease", "\\bckd\\b", "acute\\s*kidney\\s*injury", "\\baki\\b", "renal\\s*(impairment|failure|insufficiency|dysfunction)", "kidney\\s*(failure|impairment)", "dialysis", "haemodialysis", "hemodialysis", "\\besrd\\b", "\\besrf\\b", "oliguria", "oliguric", "anuria", "anuric"],
  liver: ["cirrho\\w*", "liver\\s*(disease|failure|impairment|dysfunction)", "hepatic\\s*(impairment|failure|dysfunction)", "chronic\\s*liver", "child[-\\s]pugh"],
  copd: ["copd", "chronic\\s*obstructive\\s*pulmonary", "co2\\s*retention", "co2\\s*retainer", "hypercapni\\w*", "hypercarbi\\w*"],
  asthma: ["asthm\\w*"],
  heart_failure: ["heart\\s*failure", "cardiac\\s*failure", "congestive\\s*cardiac", "\\bchf\\b", "hfref", "hfpef"],
  shock: ["shock(?!\\s*index)", "haemodynamically\\s*unstable", "hemodynamically\\s*unstable", "hypotens\\w+", "unstable\\s*(patient|bleed|for)"],
  anticoagulant: ["anticoagul\\w*", "antiplatelet", "(?:on|taking|receiving|prescribed)\\s*(?:warfarin|apixaban|rivaroxaban|dabigatran|heparin|enoxaparin|aspirin|clopidogrel|ticagrelor|prasugrel)"],
  immunosuppression: ["immunosuppress\\w*", "immunocompromised", "immunocomprise\\w*", "neutropeni\\w*", "on\\s*chemotherapy", "remains\\s*neutropenic"],
  g6pd: ["g6pd", "glucose[-\\s]6[-\\s]phosphate\\s*dehydrogenase"]
};
const termRe = (kind) => new RegExp("\\b(?:" + TERMS[kind].join("|") + ")\\b", "gi");

const NEG_RE = /\b(?:not|no|never|without|denies|denied|non[- ]|does\s+not\s+have|doesn'?t\s+have|no\s+history\s+of|not\s+known\s+to\s+have)\b[^,;]{0,24}$/;
const OTHER_RE = /\b(?:wife|husband|partner|mother|father|sister|brother|daughter|son|spouse|family\s+history)\b[^,;]{0,30}$/;

function flattenCase(patientCase) {
  const out = [];
  if (!patientCase || typeof patientCase !== "object") return out;
  for (const [k, v] of Object.entries(patientCase)) {
    if (v == null) continue;
    if (k === "age" && typeof v === "number") { out.push(v + " years old"); continue; }
    if (Array.isArray(v)) {
      v.forEach((x) => {
        if (typeof x === "string") out.push(x);
        else if (x && typeof x === "object") out.push([x.name, x.value, x.unit, x.text].filter((p) => p != null).join(" "));
      });
    } else if (typeof v === "string") out.push(v);
    else if (typeof v === "number") out.push(k + " " + v);
  }
  return out;
}

function ageFrom(text) {
  const m = /(\d{1,3})[-\s]*(?:years?|yrs?)[-\s]*old\b/.exec(text)
    || /\baged\s*(\d{1,3})\b/.exec(text)
    // A bare "5 years" is usually a duration: count it only beside a person.
    || /(\d{1,3})\s*-?\s*(?:years?|yrs?|yo|y\/o|y)\s*-?\s*(?:boy|girl|child|man|woman|male|female|lady|gentleman|m|f)\b/.exec(text)
    || /(\d{1,3})\s*(?:yo|y\/o|m|f)\b/.exec(text.slice(0, 40));
  return m ? Number(m[1]) : null;
}
function monthsFrom(text) {
  const m = /(\d{1,3})[-\s]*months?[-\s]*old\b/.exec(text);
  return m ? Number(m[1]) : null;
}
function weightFrom(text) {
  const m = /(\d{1,3}(?:\.\d+)?)\s*kg\b/.exec(text);
  return m ? Number(m[1]) : null;
}
function bpFrom(text) {
  let sys = null, hr = null;
  let m = /\b(?:bp|systolic|sbp)\s*(?:is|:|=)?\s*(\d{2,3})\s*(?:\/\s*\d{2,3})?/.exec(text);
  if (m) sys = Number(m[1]);
  m = /\b(?:hr|heart\s*rate|pulse)\s*(?:is|:|=)?\s*(\d{2,3})/.exec(text);
  if (m) hr = Number(m[1]);
  m = /shock\s*index\s*(?:is|:|=|of)?\s*(\d+(?:\.\d+)?)/.exec(text);
  return { sys, hr, shockIndex: m ? Number(m[1]) : null };
}

/* ---------- Job Z point 1: age shorthand "<n>m" / "<n>f" ----------
 * Doctors in India write 58m / 34f for years + sex. "<n>m" straight after the
 * start or a comma is years UNLESS the question shows a small child (baby,
 * infant, neonate, newborn, toddler, "month(s)", "mo", weight under 20 kg,
 * feeding words such as breastfed). "<n>f" is never months; a lone m/f age of
 * 0 to 36 with no such clue is years. A breastfeeding mother, a pregnancy, or
 * a relative ("brother", "his son", "her 4m baby") never makes the patient a
 * child: clues introduced by a relative possessive or noun do not count when
 * the patient is anchored as an adult (pregnant, breastfeeding, an explicit
 * adult age/shorthand, or an explicit years age). */
function clauseBeforeText(text, idx) {
  const cut = Math.max(text.lastIndexOf(".", idx), text.lastIndexOf(",", idx), text.lastIndexOf(";", idx), text.lastIndexOf("\n", idx));
  return text.slice(cut + 1, idx);
}
function relativeIntroduced(text, idx, adultAnchor) {
  const before = clauseBeforeText(text, idx);
  if (adultAnchor && /\b(?:her|his|their)\s+(?:\d{1,3}\s*(?:m|mo|months?|mos?)?\s*)?$/.test(before)) return true;
  if (/\b(?:wife|husband|brother|sister|son|daughter|partner|spouse|father)\b[^,;]{0,30}$/.test(before)) return true;
  return false;
}
// Same rule as WT_CHANGE in maik-local.js: "lost 8 kg" is not the patient's weight.
const WT_CHANGE_RE = /\b(?:gain\w*|los[st]\w*|down|dropp?\w*|put on|reduc\w*)\s*(?:of\s*)?(?:about\s*|around\s*|~\s*)?\d{1,3}(?:\.\d)? ?kgs?\b|\b\d{1,3}(?:\.\d)? ?kgs? ?(?:of )?(?:weight )?(?:loss|gain|lost|gained|down|up|less|more|in (?:the last )?\d+ ?(?:days?|weeks?|wks?|months?|mo|yrs?|years?))\b/g;
function smallChildClue(text, adultAnchor, age) {
  let m;
  const clueRe = /\b(?:baby|babies|infant\w*|neonat\w*|newborn|toddler\w*|breast[\s-]*fed|formula[\s-]*fed)\b/g;
  while ((m = clueRe.exec(text))) { if (!relativeIntroduced(text, m.index, adultAnchor)) return true; }
  const monthRe = /(\d{1,3})[\s-]*months?\b/g;
  while ((m = monthRe.exec(text))) {
    // Only the typed age itself: "30m cough for 3 months" is a duration, "6m, 6 months" an age.
    if (Number(m[1]) === age && age <= 36 && !relativeIntroduced(text, m.index, adultAnchor)) return true;
  }
  const wtRe = /(\d{1,3}(?:\.\d+)?)\s*kg\b/g;
  const weighed = text.replace(WT_CHANGE_RE, (w) => " ".repeat(w.length)); // same length: indexes still match text
  while ((m = wtRe.exec(weighed))) {
    if (Number(m[1]) < 20 && !relativeIntroduced(text, m.index, adultAnchor)) return true;
  }
  return false;
}
/* One reading for the whole pipeline: {shorthand, years, months, sex, text,
 * adultAnchor}. text is the plain line for the writer ("19-year-old male",
 * "11-month-old child"); shorthand is true only for the m/f/mo token. */
export function patientAgeReading(question, patientCase) {
  const parts = [String(question || "")].concat(flattenCase(patientCase));
  const text = expandPregnancyShorthand(parts.join(". ").toLowerCase().replace(/’/g, "'"));
  const cand = /(?:^|[,;]\s*)(\d{1,3})\s*(mo|m|f)\b/.exec(text);
  const candN = cand ? Number(cand[1]) : null;
  const candSuf = cand ? cand[2] : null;
  const pregHit = !!firstNonExcludedMatch("pregnancy", text);
  const bfHit = !!firstNonExcludedMatch("breastfeeding", text);
  const plainAge = ageFrom(text);
  const adultAnchor = pregHit || bfHit || (candSuf === "f") || (candN != null && candSuf === "m" && candN >= 18) || (plainAge != null && plainAge >= 18);
  let explicitMonths = null;
  const mmRe = /(\d{1,3})[-\s]*months?[-\s]*old\b/g;
  let m;
  while ((m = mmRe.exec(text))) {
    if (!relativeIntroduced(text, m.index, adultAnchor)) { explicitMonths = Number(m[1]); break; }
  }
  const out = { shorthand: false, years: null, months: null, sex: null, text: "", adultAnchor };
  if (cand) {
    out.shorthand = true;
    if (candSuf === "mo") {
      out.months = candN; out.sex = "m";
      out.text = candN + "-month-old child";
      return out;
    }
    if (candSuf === "f") {
      out.years = candN; out.sex = "f";
      out.text = candN + "-year-old female";
      return out;
    }
    out.sex = "m";
    if (explicitMonths != null) {
      out.months = explicitMonths;
      out.text = explicitMonths + "-month-old child";
    } else if (smallChildClue(text, adultAnchor, candN)) {
      out.months = candN;
      out.text = candN + "-month-old child";
    } else {
      out.years = candN;
      out.text = candN + "-year-old male";
    }
    return out;
  }
  if (explicitMonths != null) {
    out.months = explicitMonths;
    out.text = explicitMonths + "-month-old child";
  }
  return out;
}
/* First child-word match that is about the patient: the shared negation and
 * other-person exclusions, plus a relative's baby ("her 4m baby") when the
 * patient is anchored as an adult. */
function firstPatientChildMatch(text, adultAnchor) {
  const re = termRe("child");
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    if (NEG_RE.test(before)) continue;
    if (OTHER_RE.test(before) && !/\bpatient\b[^,;]{0,30}$/.test(before)) continue;
    if (relativeIntroduced(text, m.index, adultAnchor)) continue;
    return m;
  }
  return null;
}

/* Doctors type "37 wk prgnant", "G1 33 wks", "primi 20wk", "26f 37 wks": each once skipped every pregnancy
 * check. The shorthand is spelled out for matching only; the question itself is never changed. */
export function expandPregnancyShorthand(text) {
  let t = String(text || "").replace(/\bpr[aei]?gn?[aei]*n?t\b|\bpreg\b/g, "pregnant")
    .replace(/\b(\d{1,2})\s*(?:\+\s*\d\s*)?w(?:ee)?ks?\s*(?:pog|ga|amenorr?h?o?ea)\b/g, "$1 weeks pregnant");
  if (/\b(?:post[- ]?partum|post[- ]?natal|puerper\w*|delivered|after\s+(?:delivery|childbirth|lscs))\b/.test(t)) return t;
  t = t.replace(/\b(?:primi(?:gravida)?|multigravida)\b/g, "$& pregnant")
    .replace(/\bg\d{1,2}(?:\s*p\d{1,2})?(?:\s*[al]\d{1,2})*\s*,?\s*(?:at\s*)?(\d{1,2})\s*(?:\+\s*\d\s*)?w(?:ee)?ks?\b/g, "$1 weeks pregnant");
  // A woman's age followed straight by 13 to 42 weeks, unless the weeks date something else.
  return t.replace(/((?:^|[.,;]\s*)(?:1[2-9]|[2-4]\d)\s*(?:yo?\s*)?f\s*,?\s*)(1[3-9]|[23]\d|4[0-2])\s*(?:\+\s*\d\s*)?w(?:ee)?ks?\b(?!\s*(?:back|ago|of\b|h\/o|hist|post|pp\b|old|durat|since|cough|fever|pain\b|foll))/g, "$1$2 weeks pregnant");
}

function firstNonExcludedMatch(kind, text) {
  const re = termRe(kind);
  let m;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 60), m.index);
    if (NEG_RE.test(before)) continue;
    // Another person's attribute ("his wife is pregnant", "family history of COPD").
    if (OTHER_RE.test(before) && !/\bpatient\b[^,;]{0,30}$/.test(before)) continue;
    return m;
  }
  return null;
}

export function patientModifiers(question, patientCase) {
  const parts = [String(question || "")].concat(flattenCase(patientCase));
  const text = expandPregnancyShorthand(parts.join(". ").toLowerCase().replace(/’/g, "'"));
  const found = new Map();
  const add = (kind, detail) => { if (!found.has(kind)) found.set(kind, { kind, label: KIND_LABEL[kind], detail: detail || "" }); };

  if (possibleAnaphylaxis(question)) add("reaction", "");
  const preg = firstNonExcludedMatch("pregnancy", text);
  if (preg) {
    const near = text.slice(Math.max(0, preg.index - 40), preg.index + 80);
    const tri = /(first|second|third)\s*trimester/.exec(near) || /(first|second|third)\s*trimester/.exec(text);
    const wks = /(\d{1,2})\s*(?:weeks?|wks?)\s*(?:pregnant|pregnancy|gestation|gestational)?/.exec(near) || /(\d{1,2})\s*weeks?\s*gestation/.exec(text);
    add("pregnancy", (tri ? tri[1] + " trimester" : "") + (wks ? ((tri ? ", " : "") + wks[1] + " weeks") : ""));
  }
  if (firstNonExcludedMatch("breastfeeding", text)) add("breastfeeding", "");

  const reading = patientAgeReading(text);
  const age = ageFrom(text);
  const months = reading.months != null ? reading.months : null;
  const yearsAge = reading.years != null ? reading.years : age;
  const weight = weightFrom(text);
  const childAnchor = reading.adultAnchor || found.has("pregnancy") || found.has("breastfeeding");
  const childWord = firstPatientChildMatch(text, childAnchor);
  if (childWord || (reading.months == null && yearsAge != null && yearsAge < 18) || (months != null && months < 216) || (weight != null && weight < 40 && (childWord || yearsAge != null))) {
    add("child", months != null ? months + " months old" : (yearsAge != null ? yearsAge + " years old" : (weight != null ? weight + " kg" : "")));
  }
  if ((reading.months == null && yearsAge != null && yearsAge >= 75) || firstNonExcludedMatch("older_adult", text)) {
    add("older_adult", yearsAge != null && yearsAge >= 75 ? yearsAge + " years old" : "");
  }
  if (reading.shorthand && !found.has("age")) {
    found.set("age", { kind: "age", label: reading.text, detail: "", shorthand: true, ageText: reading.text, years: reading.years, months: reading.months, sex: reading.sex });
  }

  const renalHit = firstNonExcludedMatch("renal", text);
  if (renalHit) {
    // An eGFR/CrCl term alone, valued at or above 60, is not impairment.
    const eg = /(?:egfr|crcl|creatinine\s*clearance)\D{0,12}(\d{1,3})/.exec(text);
    const egfrOnly = /egfr|crcl|creatinine\s*clearance/.test(renalHit[0]);
    const impaired = !(egfrOnly && eg && Number(eg[1]) >= 60);
    if (impaired) add("renal", eg ? (text.slice(Math.max(0, eg.index), eg.index + 24).trim()) : "");
  }
  // Creatinine 2 mg/dL (177 micromol/L) or more, in either unit.
  const cr = /\b(?:creatinine|creat|crea|scr|cr)\s*(?:is|:|=|of)?\s*(\d{1,4}(?:\.\d+)?)/.exec(text);
  if (cr && !found.has("renal") && ((Number(cr[1]) >= 2 && Number(cr[1]) < 25) || Number(cr[1]) >= 177)) add("renal", cr[0]);
  // "rose from 1.3 to 3.9": the latest value counts.
  const crRise = /\b(?:creatinine(?!\s*clearance)|creat|crea|scr|cr)\b[^.,;\d]{0,30}\d{1,4}(?:\.\d+)?\s*(?:mg\/dl|[uµ]mol\/l)?\s*(?:to|->|→)\s*(\d{1,4}(?:\.\d+)?)/.exec(text);
  if (crRise && !found.has("renal") && ((Number(crRise[1]) >= 2 && Number(crRise[1]) < 25) || Number(crRise[1]) >= 177)) add("renal", crRise[0]);
  if (firstNonExcludedMatch("liver", text)) add("liver", "");
  if (firstNonExcludedMatch("copd", text)) add("copd", /co2\s*ret|hypercapni/.test(text) && !/\bcopd\b/.test(text) ? "CO2 retention" : "");
  if (firstNonExcludedMatch("asthma", text)) add("asthma", "");
  if (firstNonExcludedMatch("heart_failure", text)) add("heart_failure", "");

  // Shock: stated, or systolic <100 with HR >100, or shock index >1.
  let shock = !!firstNonExcludedMatch("shock", text);
  const bp = bpFrom(text);
  if (!shock) {
    if (bp.shockIndex != null && bp.shockIndex > 1) shock = true;
    else if (bp.sys != null && bp.sys < 90) shock = true;
    else if (bp.sys != null && bp.hr != null && bp.sys < 100 && bp.hr > 100) shock = true;
    else if (bp.sys != null && bp.hr != null && bp.hr / bp.sys > 1) shock = true;
  }
  if (shock) add("shock", bp.sys != null && bp.hr != null ? "systolic " + bp.sys + ", hr " + bp.hr : "");
  if (firstNonExcludedMatch("anticoagulant", text)) add("anticoagulant", "");

  const allergy = /(?:allergic|allergy|allergies|hypersensitivity)\s*(?:to\s+)?([a-z][a-z0-9-]{2,}(?:\s+[a-z][a-z0-9-]{2,})?)/.exec(text)
    || /([a-z][a-z0-9-]{2,})\s+(?:allergy|allergies)\b/.exec(text);
  if (allergy && !/^\s*(?:history|reaction|test|rhinitis|conjunctivitis|contact|dermatitis|asthma|bronchopulmonary|food|dust|pollen)\b/.test(allergy[1])) {
    const before = text.slice(Math.max(0, allergy.index - 60), allergy.index);
    if (!NEG_RE.test(before)) add("allergy", allergy[1].trim());
  }
  if (firstNonExcludedMatch("immunosuppression", text)) add("immunosuppression", "");
  // An affected blood relative or a pending test is not the diagnosis, but it must not be dropped:
  // "brother known G6PD def, screen pending" once got an unqualified yes to rasburicase.
  const g6 = /\bg6pd\b|glucose[-\s]6[-\s]phosphate\s*dehydrogenase/.exec(text);
  const g6Pending = /(?:g6pd|dehydrogenase)[^.;]{0,60}\b(?:pending|awaited|not\s+(?:done|known|tested|available|back)|unknown)\b/.test(text);
  const g6Relative = /\b(?:brother|sister|mother|father|son|daughter|uncle|cousin|sibling|family)\b[^.;]{0,40}(?:g6pd|dehydrogenase)/.test(text);
  if (g6 && (g6Pending || g6Relative)) add("g6pd", G6PD_UNKNOWN);
  else if (firstNonExcludedMatch("g6pd", text)) add("g6pd", "");

  return KIND_ORDER.filter((k) => found.has(k)).map((k) => found.get(k));
}

/* Lines of a record with their section titles: fullParts+partSections when
 * carried, protocolPartsWithSections for raw protocol objects, else "". */
export function recordLineEntries(record) {
  if (!record || typeof record !== "object") return [];
  if (Array.isArray(record.fullParts) && record.fullParts.length) {
    const secs = Array.isArray(record.partSections) ? record.partSections : [];
    const out = [];
    for (let i = 0; i < record.fullParts.length; i++) {
      const text = String(record.fullParts[i] || "").replace(/\s+/g, " ").trim();
      if (text) out.push({ text, section: String(secs[i] || "").replace(/\s+/g, " ").trim() });
    }
    return out;
  }
  if (Array.isArray(record.sections) || Array.isArray(record.drugs)) {
    return protocolPartsWithSections(record).map((p) => ({
      text: String(p.text || "").replace(/\s+/g, " ").trim(),
      section: String(p.title || "").replace(/\s+/g, " ").trim()
    })).filter((e) => e.text);
  }
  if (Array.isArray(record.lines)) {
    return record.lines.map((p) => ({ text: String(p || "").replace(/\s+/g, " ").trim(), section: "" })).filter((e) => e.text);
  }
  if (record.text) return splitSourceItems(String(record.text)).map((text) => ({ text, section: "" }));
  return [];
}

/* Lines of a record: full protocol parts when carried, else the protocol
 * object's own sections/drug rows, else sentences split from plain text. */
export function recordLines(record) {
  return recordLineEntries(record).map((e) => e.text);
}

const FIT_TERMS = {
  // Protocol-line match only. "at 36 weeks" counts, "treat for 2 weeks" does not.
  pregnancy: /\b(?:pregnan\w*|gestation\w*|antenatal|trimester|first[- ]trimester|second[- ]trimester|third[- ]trimester|(?:at|from|after|before|by|under|until)\s+(?:[6-9]|[1-3]\d|4[0-2])\s+weeks|deliver(?:y|ies|ed|ing)?|labou?r|postpartum|post[- ]partum)\b/i,
  breastfeeding: /\b(?:breastfeed\w*|breast\s*feeding|lactating|lactation)\b/i,
  child: /\b(?:child(?![-\s]*(?:pugh|turcotte))\w*|paediatric|pediatric|infant\w*|neonat\w*|baby|babies|toddler\w*|adolescen\w*)\b/i,
  older_adult: /\b(?:elderly|geriatric|older\s*(?:adult|patient|people|person))\b/i,
  renal: /\b(?:renal|kidney|egfr|crcl|creatinine\s*clearance|dialysis|ckd)\b/i,
  liver: /\b(?:liver|hepatic|cirrho\w*|child[-\s]pugh)\b/i,
  copd: /\b(?:copd|chronic\s*obstructive|hypercapni\w*|co2\s*retention)\b/i,
  asthma: /\b(?:asthm\w*)\b/i,
  heart_failure: /\b(?:heart\s*failure|cardiac\s*failure|hfref|hfpef)\b/i,
  shock: /\b(?:shock|unstable|haemodynamically|hemodynamically|hypotens\w+)\b/i,
  anticoagulant: /\b(?:anticoagul\w*|antiplatelet|warfarin|apixaban|rivaroxaban|dabigatran|heparin|enoxaparin|clopidogrel|aspirin)\b/i,
  allergy: /\b(?:allerg\w*|hypersensitivity)\b/i,
  immunosuppression: /\b(?:immunosuppress\w*|immunocompromised|neutropeni\w*)\b/i,
  g6pd: /\b(?:g6pd|glucose[- ]6[- ]phosphate)\b/i
};
// Stricter terms for section headings and sister-protocol lookups so bare
// "weeks" or "delivery" in an unrelated section never triggers a state match.
const SECTION_STATE_TERMS = Object.assign({}, FIT_TERMS, {
  pregnancy: /\b(?:pregnan\w*|gestation\w*|antenatal|trimester|labou?r|postpartum|post[- ]partum)\b/i
});
const STATE_KINDS = Object.keys(FIT_TERMS);

function lineStartsWithOtherStateLabel(line, targetKinds, activeKindsSet) {
  const t = String(line || "");
  const colon = t.indexOf(":");
  if (colon <= 0 || colon > 45) return false;
  const label = t.slice(0, colon);
  if (targetKinds.some((k) => SECTION_STATE_TERMS[k] && SECTION_STATE_TERMS[k].test(label))) return false;
  return STATE_KINDS.some((k) => !activeKindsSet.has(k) && SECTION_STATE_TERMS[k] && SECTION_STATE_TERMS[k].test(label));
}

function formatLineWithSection(line, section, matchedSectionKinds) {
  const sec = String(section || "").replace(/\s+/g, " ").trim();
  const text = String(line || "").replace(/\s+/g, " ").trim();
  if (!sec || !text || !matchedSectionKinds.length) return text;
  if (text.toLowerCase().indexOf(sec.toLowerCase()) === 0) return text;
  const colon = text.indexOf(":");
  if (colon > 0 && colon <= 45) {
    const label = text.slice(0, colon);
    if (matchedSectionKinds.some((k) => SECTION_STATE_TERMS[k] && SECTION_STATE_TERMS[k].test(label))) return text;
  }
  return sec + ": " + text;
}
// A disease modifier's own record: its lines qualify by topic, not by naming the disease.
const DISEASE_RECORD = {
  copd: /copd|chronic\s*obstructive/i,
  asthma: /asthma/i,
  heart_failure: /heart\s*failure/i,
  renal: /kidney|renal/i,
  liver: /cirrhosis|liver|hepatic/i
};

const TOPIC_STOP = new Set("what when which with without from that this have has had are was were will would should could about into dose doses patient child adult pregnant pregnancy years year old male female with and the for".split(" "));
export function questionTopicTokens(question) {
  const out = new Set();
  String(question || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(/\s+/).forEach((w) => {
    if (w.length >= 4 && !TOPIC_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  });
  // Keep the topics the brief names even when short forms differ.
  return out;
}
function topicHits(line, toks) {
  const low = " " + String(line || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ") + " ";
  let n = 0;
  toks.forEach((w) => { if (low.indexOf(" " + w) >= 0) n++; });
  return n;
}

/* Job T point 5: a line that STARTS with the modifier or its state (first 40
 * chars, "Unstable with a negative CTA: ...", "Pregnancy: avoid fluconazole")
 * outranks lines mentioning it later; MISTAKE lines rank below direct
 * instructions however well they match. */
function startsWithModifier(line, kinds) {
  const head = String(line || "").slice(0, 40);
  return (kinds || []).some((kind) => {
    const re = FIT_TERMS[kind];
    return re && re.test(head);
  });
}
function isMistakeLine(line) {
  return /^mistake\s+to\s+avoid\s*:/i.test(String(line || "").trim());
}
function fitBoost(line, kinds) {
  let boost = 0;
  if (startsWithModifier(line, kinds)) boost += 25;
  if (isMistakeLine(line)) boost -= 30;
  return boost;
}

/* ---------- Job U point 2: exception lines between two picked protocols ----------
 * Real error, three times: for ANCA vasculitis with haemoptysis the writer used
 * "bronchial artery embolisation as first-line definitive control" from the
 * massive-haemoptysis protocol, although that protocol holds the line "Diffuse
 * alveolar haemorrhage (for example ANCA vasculitis or anti-GBM disease): ...
 * embolisation does not treat it". When two or more protocols are in the sources,
 * a line of one that names ANOTHER picked protocol's condition (its title or
 * usable aliases, whole words, the usableNames length rule) or a condition
 * stated in the question is an exception line: it joins the THIS PATIENT lines.
 * Same usable-name rule as usableNames in _maik_evidence.js: names longer than
 * 4 characters win; only when none is longer do the short ones count. */
function usableNameList(names) {
  const list = (names || []).map((n) => String(n || "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const long = list.filter((n) => n.length > 4);
  return long.length ? long : list;
}
function normPhrase(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
function phraseInNorm(phrase, normLine) {
  const p = normPhrase(phrase);
  if (!p) return false;
  return (" " + normLine + " ").indexOf(" " + p + " ") >= 0;
}
function isProtocolRecord(rec) {
  return !!(rec && (rec.protocolId || rec.id || rec.kind === "protocol"));
}
function recordConditionNames(rec) {
  return usableNameList([rec && rec.title].concat(rec && Array.isArray(rec.aliases) ? rec.aliases : []));
}
/* Condition phrases stated in the question itself: 2-3 word runs over the
 * question's words, plus any caller-supplied conditions (the matched topic's
 * name/aliases passed from /explain). Whole-word matching does the rest. */
export function questionConditionPhrases(question, extra) {
  const out = new Set();
  usableNameList(Array.isArray(extra) ? extra : []).forEach((p) => { const n = normPhrase(p); if (n) out.add(n); });
  // Condition-like runs only: every word at least 4 letters and none a framing
  // word, so "first line" or "with haemoptysis" never reads as a condition.
  const FRAME_STOP = new Set(["first", "second", "third", "line", "control", "treatment", "manage", "management", "therapy"]);
  const raw = String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean);
  for (let i = 0; i < raw.length; i++) {
    for (let len = 2; len <= 3 && i + len <= raw.length; len++) {
      const run = raw.slice(i, i + len);
      if (!run.every((w) => w.length >= 4 && !/^\d+$/.test(w) && !TOPIC_STOP.has(w) && !FRAME_STOP.has(w))) continue;
      const ph = run.join(" ");
      if (ph.length >= 8) out.add(ph);
    }
  }
  return [...out];
}
/* Job Y point 2: folding for line matching keeps bracketed words (the
 * exception "Severe starvation (for example anorexia nervosa): ..." names the
 * condition inside brackets, which normConditionName would strip) and folds
 * spelling the same way normConditionName does (haem/hem, ae/e, oe/e). */
function foldLineForMatch(s) {
  let t = String(s == null ? "" : s).toLowerCase();
  t = t.replace(/haem/g, "hem").replace(/ae/g, "e").replace(/oe/g, "e");
  t = t.replace(/[^a-z0-9]+/g, " ");
  return t.replace(/\s+/g, " ").trim();
}
/* Folded phrases for the named conditions (opts.namedConditions) as seen
 * from one record: each condition in its normConditionName variants, plus
 * the title/aliases/variants of any OTHER record equalling that condition.
 * A condition that IS this record's own topic is skipped for this record:
 * its own lines naming its own condition are its main text, not exceptions,
 * and would otherwise flood the pool ahead of another protocol's exception. */
function recordMatchesCondition(rec, condition) {
  const names = [rec && rec.title].concat(rec && Array.isArray(rec.aliases) ? rec.aliases : []);
  const vars = conditionNameVariants(condition);
  return names.some((nm) => { const nn = normConditionName(nm); return !!nn && vars.indexOf(nn) >= 0; });
}
function namedPhrasesForRecord(records, conditions, self) {
  const list = Array.isArray(conditions) ? conditions : [];
  if (!list.length || !self) return [];
  const phrases = new Set();
  const variantsOf = (name) => conditionNameVariants(name).forEach((v) => { if (v) phrases.add(v); });
  list.forEach((c) => {
    if (recordMatchesCondition(self, c)) return;
    variantsOf(c);
    (Array.isArray(records) ? records : []).forEach((other) => {
      if (other === self || !isProtocolRecord(other)) return;
      if (!recordMatchesCondition(other, c)) return;
      [other && other.title].concat(other && Array.isArray(other.aliases) ? other.aliases : []).forEach(variantsOf);
    });
  });
  return [...phrases].filter(Boolean);
}
function exceptionCandidates(records, opts) {
  const list = Array.isArray(records) ? records : [];
  const protos = [];
  list.forEach((rec, ri) => { if (isProtocolRecord(rec)) protos.push({ rec, ri, names: recordConditionNames(rec) }); });
  // Job Y point 2: a line naming a named condition counts from ANY picked
  // protocol, even a single one; the older between-protocols rule needs two.
  const namedByRec = new Map(protos.map(({ rec }) => [rec, namedPhrasesForRecord(list, opts.namedConditions, rec)]));
  if (protos.length < 2 && ![...namedByRec.values()].some((p) => p.length)) return [];
  const qPhrases = questionConditionPhrases(opts.question || "", opts.conditions);
  const toks = questionTopicTokens(opts.question || "");
  const cands = [];
  protos.forEach(({ rec, ri }) => {
    const namedPhrases = namedByRec.get(rec) || [];
    const others = protos.length >= 2 ? protos.filter((p) => p.ri !== ri).flatMap((p) => p.names) : [];
    recordLines(rec).forEach((line, ord) => {
      const folded = namedPhrases.length ? foldLineForMatch(line) : "";
      const namedHit = !!folded && namedPhrases.some((ph) => phraseInNorm(ph, folded));
      if (namedHit) {
        cands.push({ line, title: String(rec.title || "Source"), n: rec.n != null ? rec.n : null, score: 100 + topicHits(line, toks) + fitBoost(line, []), rec: ri, ord, named: true });
        return;
      }
      if (protos.length < 2) return;
      const nl = normPhrase(line);
      const otherHit = others.some((nm) => phraseInNorm(nm, nl));
      const qHit = !otherHit && qPhrases.length > 0 && qPhrases.some((ph) => phraseInNorm(ph, nl));
      if (otherHit || qHit) cands.push({ line, title: String(rec.title || "Source"), n: rec.n != null ? rec.n : null, score: (otherHit ? 40 : 20) + topicHits(line, toks) + fitBoost(line, []), rec: ri, ord });
    });
  });
  return cands;
}
/* The exception lines alone (same ranking inputs as patientFitLines). */
export function exceptionLines(records, opts) {
  const o = opts || {};
  const cap = o.cap > 0 ? o.cap : 1500;
  const toks = questionTopicTokens(o.question || "");
  const cands = exceptionCandidates(records, o);
  const seen = new Set();
  const deduped = cands.filter((c) => { const k = c.line.toLowerCase().slice(0, 120); if (seen.has(k)) return false; seen.add(k); return true; });
  return rankLines(deduped, toks, cap).map((c) => ({ line: c.line, title: c.title, n: c.n, named: !!c.named }));
}

function rankLines(cands, toks, cap) {
  const ranked = cands.sort((a, b) => (b.score - a.score) || (a.rec - b.rec) || (a.ord - b.ord));
  const out = [];
  let used = 0;
  for (const c of ranked) {
    const add = c.line.length + (out.length ? 1 : 0);
    if (used + add <= cap) { out.push(c); used += add; }
  }
  return out;
}

/* ---------- Job Z point 2: the protocol's own drug limits ----------
 * A picked protocol's section line may give the general dose ("allopurinol
 * up to 800 mg/day") while its drugs entry holds the limit for this patient
 * ("100 to 200 mg once daily if CrCl below 20 mL/min"). When the section line
 * doses a drug whose entry holds a kidney, liver, age or pregnancy limit
 * that fits this patient, the limit clause rides right beside the dose line
 * under THIS PATIENT, and /cite warns on a higher dose with no reduction
 * mentioned. No clinical facts are invented: every clause is verbatim. */
const LIMIT_KIND_RES = {
  renal: /\b(?:renal|kidney|crcl|egfr|creatinine\s*clearance|dialysis|ckd)\b/i,
  liver: /\b(?:hepatic|liver|cirrhosis|child[- ]pugh)\b/i,
  pregnancy: /\bpregnan\w*\b/i,
  breastfeeding: /\b(?:breastfeed\w*|breast\s*feeding|lactat\w*)\b/i,
  child: /\b(?:child(?:ren)?|paediatric|pediatric|infant\w*|neonat\w*|baby|babies|toddler\w*|adolescen\w*)\b/i,
  older_adult: /\b(?:elderly|geriatric|older\s+(?:adult|patient|people|person))\b/i
};
const LIMIT_KIND_ORDER = ["renal", "liver", "pregnancy", "breastfeeding", "child", "older_adult"];
function splitLimitClauses(text) {
  const prot = String(text || "").replace(/(\d)\.(\d)/g, "$1<DEC>$2");
  return prot.split(/[;.]+/).map((s) => s.trim().split("<DEC>").join(".")).filter(Boolean);
}
function patientCrClValue(textLower) {
  const t = String(textLower || "");
  const m = /(?:crcl|creatinine\s*clearance)\D{0,12}(\d{1,3})/.exec(t) || /\begfr\D{0,12}(\d{1,3})/.exec(t);
  return m ? Number(m[1]) : null;
}
function renalConditionOf(clause) {
  const m = /(?:crcl|egfr|creatinine\s*clearance)\s*(below|less\s+than|under|above|greater\s+than|over|<=|>=|<|>|≤|≥)\s*(\d{1,3})/i.exec(String(clause || ""));
  if (!m) return null;
  const cmp = m[1].toLowerCase().replace(/\s+/g, " ");
  const dir = (cmp === "above" || cmp === "greater than" || cmp === "over" || cmp === ">" || cmp === ">=" || cmp === "≥") ? "above" : "below";
  let end = m.index + m[0].length;
  const unitM = /^\s*(?:ml\s*\/?\s*(?:min|minute|hour|hr|s|sec)\b|ml\b|units?\b)/i.exec(String(clause || "").slice(end));
  if (unitM) end += unitM[0].length;
  return { dir, value: Number(m[2]), idx: m.index, end };
}
function conditionHolds(value, cond) {
  return cond.dir === "below" ? value < cond.value : value > cond.value;
}
function drugEntriesOfRecord(rec) {
  const out = [];
  if (!rec || typeof rec !== "object") return out;
  if (Array.isArray(rec.drugs) && rec.drugs.length) {
    rec.drugs.forEach((d) => {
      if (!d || !(d.name || d.drug)) return;
      const name = String(d.name || d.drug).replace(/\s+/g, " ").trim();
      const doseText = d.dose ? String(d.dose) : "";
      const notesText = d.notes ? String(d.notes) : "";
      const text = [name, doseText ? ": " + doseText : "", notesText ? " " + notesText : ""].join("").replace(/\s+/g, " ").trim();
      if (name && text.length >= 8) out.push({ name, doseText, notesText, text });
    });
    return out;
  }
  if (Array.isArray(rec.fullParts) && Array.isArray(rec.partSections)) {
    rec.fullParts.forEach((p, i) => {
      if (String(rec.partSections[i] || "") !== "") return;
      const text = String(p || "").replace(/\s+/g, " ").trim();
      if (!text || /^summary:/i.test(text)) return;
      const name = text.split(":")[0].trim();
      if (!name || name.length > 60 || name.split(/\s+/).length > 6) return;
      out.push({ name, doseText: text, notesText: "", text });
    });
  }
  return out;
}
function drugLimitsOfRecord(rec, kindsSet, patientTextLower) {
  const out = [];
  if (!LIMIT_KIND_ORDER.some((k) => kindsSet.has(k))) return out;
  const known = patientCrClValue(patientTextLower);
  drugEntriesOfRecord(rec).forEach((entry) => {
    const clauseTexts = [];
    splitLimitClauses(entry.doseText).forEach((c) => clauseTexts.push(c));
    if (entry.notesText) splitLimitClauses(entry.notesText).forEach((c) => clauseTexts.push(c));
    for (const clause of clauseTexts) {
      const doses = parseDoses(clause, {});
      if (!doses.length) continue;
      let kindHit = null;
      for (const kind of LIMIT_KIND_ORDER) {
        if (!kindsSet.has(kind)) continue;
        if (LIMIT_KIND_RES[kind].test(clause)) { kindHit = kind; break; }
        if (kind === "renal" && doses.some((d) => d.renal)) { kindHit = kind; break; }
        if (kind === "child" && doses.some((d) => d.peds)) { kindHit = kind; break; }
      }
      if (!kindHit) continue;
      const cond = kindHit === "renal" ? renalConditionOf(clause) : null;
      if (cond && known != null && !conditionHolds(known, cond)) continue;
      let displayClause = clause.trim();
      if (cond) displayClause = clause.slice(0, cond.end).trim();
      const dose = doses[0];
      out.push({
        drug: entry.name, kind: kindHit, clause: displayClause,
        text: entry.name + ": " + displayClause,
        dose: { lo: dose.lo, hi: dose.hi, fam: dose.fam, basis: dose.basis, freq: dose.freq != null ? dose.freq : null },
        crclKnown: known != null, cond
      });
      break;
    }
  });
  return out;
}
function patientTextLowerOf(opts) {
  const o = opts || {};
  return [String(o.question || "")].concat(flattenCase(o.patientCase)).join(". ").toLowerCase().replace(/’/g, "'");
}
export function protocolDrugLimits(modifiers, records, opts) {
  const kindsSet = new Set((Array.isArray(modifiers) ? modifiers : []).map((m) => m && m.kind));
  if (!LIMIT_KIND_ORDER.some((k) => kindsSet.has(k))) return [];
  const patientText = patientTextLowerOf(opts || {});
  const out = [], seen = new Set();
  (Array.isArray(records) ? records : []).forEach((rec) => {
    drugLimitsOfRecord(rec, kindsSet, patientText).forEach((lim) => {
      const k = lim.drug.toLowerCase() + "|" + lim.clause.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(lim);
    });
  });
  return out;
}
function limitForLine(line, limits) {
  const t = String(line || "");
  if (!parseDoses(t, {}).length) return null;
  for (const lim of limits) {
    if (t.toLowerCase().indexOf(lim.clause.toLowerCase()) >= 0) continue;
    if (!textMentionsDrug(t, lim.drug)) continue;
    // The dose must belong to this drug (nearest drug named before it), so
    // "Allopurinol intolerant: febuxostat 120 mg" never pairs allopurinol.
    const hasFig = splitLimitClauses(t).some((cl) => {
      try { return clauseFiguresForDrug(cl, lim.drug, {}).doses.length > 0; } catch (e) { return false; }
    });
    if (hasFig) return lim;
  }
  return null;
}
const REDUCTION_RE = /\b(?:reduc\w*|lower\w*|adjust\w*|decreas\w*|halv\w*)\b/i;
/* /cite gate: a cited/partial statement giving a higher dose of a drug than
 * its protocol limit for this patient, with no mention of reducing it, gains
 * warn with the limit entry as the reason. When the patient's CrCl is not
 * known the reason asks for it instead of claiming the limit applies. */
export function applyProtocolDrugLimitGate(units, verdicts, sources, opts) {
  const o = opts || {};
  const vs = Array.isArray(verdicts) ? verdicts.slice() : [];
  let mods = Array.isArray(o.modifiers) ? o.modifiers : null;
  if (!mods) { try { mods = patientModifiers(o.question || "", o.patientCase); } catch (e) { mods = []; } }
  const limits = protocolDrugLimits(mods, Array.isArray(sources) ? sources : [], o);
  if (!limits.length) return vs;
  (Array.isArray(units) ? units : []).forEach((u, i) => {
    const v = vs[i];
    if (!v || (v.status !== "cited" && v.status !== "partial")) return;
    if (v.warnReason) return;
    const text = String((u && (u.checkText || u.text)) || "");
    if (!text || REDUCTION_RE.test(text)) return;
    for (const lim of limits) {
      if (!textMentionsDrug(text, lim.drug)) continue;
      const figs = [];
      splitLimitClauses(text).forEach((cl) => {
        try { clauseFiguresForDrug(cl, lim.drug, {}).doses.forEach((d) => figs.push(d)); } catch (e) {}
      });
      const exceed = figs.some((d) => {
        if (d.fam !== lim.dose.fam) return false;
        if (/perkg/.test(String(d.basis || "")) || /perkg/.test(String(lim.dose.basis || ""))) return false;
        const dHi = (d.freq != null && lim.dose.freq != null) ? d.hi * d.freq : d.hi;
        const lHi = (d.freq != null && lim.dose.freq != null) ? lim.dose.hi * lim.dose.freq : lim.dose.hi;
        return dHi > lHi + 1e-9;
      });
      if (!exceed) continue;
      let reason = lim.text;
      if (lim.kind === "renal" && !lim.crclKnown) reason = lim.text + "; check creatinine clearance first";
      vs[i] = Object.assign({}, v, { warn: true, warnReason: String(reason).replace(/\s+/g, " ").trim().slice(0, 500) });
      break;
    }
  });
  return vs;
}

/* Every line mentioning a modifier, verbatim, best fit first, cap 1,500 chars.
 * records: [{title, protocolId?, n?, fullParts|sections|text}]. Returns
 * [{line, title, n}] where n is the record's own number when carried. */
export function patientFitLines(modifiers, records, opts) {
  opts = opts || {};
  const mods = Array.isArray(modifiers) ? modifiers : [];
  if (!Array.isArray(records) || !records.length) return [];
  // Job U: with two or more picked protocols, exception lines join the fit lines
  // in the same ranked, capped pool — and they work with no modifier at all.
  const exc = exceptionCandidates(records, opts);
  if (!mods.length && !exc.length) return [];
  const cap = opts.cap > 0 ? opts.cap : 1500;
  const toks = questionTopicTokens(opts.question || "");
  const kinds = mods.map((m) => m.kind);
  const allergyDrug = (mods.find((m) => m.kind === "allergy") || {}).detail || "";
  const cands = [];
  const kindsSet = new Set(kinds);
  const patientText = patientTextLowerOf(opts);
  records.forEach((rec, ri) => {
    const head = String((rec && (rec.protocolId || "")) + " " + (rec && (rec.title || ""))).replace(/-/g, " ");
    // Job Z point 2: this record's drug limits for this patient, computed once.
    const recLimits = drugLimitsOfRecord(rec, kindsSet, patientText);
    const drugTexts = new Set(drugEntriesOfRecord(rec).map((e) => e.text));
    const hitOrds = new Set();
    const entries = recordLineEntries(rec);
    entries.forEach(({ text: line, section }, ord) => {
      let score = 0, hit = false;
      const matchedSectionKinds = [];
      for (const kind of kinds) {
        const secRe = SECTION_STATE_TERMS[kind];
        const secMatch = !!(section && secRe && secRe.test(section));
        if (secMatch && !lineStartsWithOtherStateLabel(line, [kind], kindsSet)) {
          // State-section lines outrank passing mentions elsewhere in the protocol.
          score += 30;
          hit = true;
          matchedSectionKinds.push(kind);
        }
        const re = FIT_TERMS[kind];
        if (re && re.test(line)) { const words = (line.match(new RegExp(re.source, "gi")) || []).length; score += 10 * Math.min(3, words); hit = true; }
        else if (kind === "allergy" && allergyDrug && line.toLowerCase().indexOf(allergyDrug.toLowerCase()) >= 0) { score += 10; hit = true; }
        if (!hit && DISEASE_RECORD[kind] && DISEASE_RECORD[kind].test(head)) {
          const th = topicHits(line, toks);
          if (th > 0) { score += th; hit = true; }
        }
      }
      if (hit) {
        hitOrds.add(ord);
        let outLine = formatLineWithSection(line, section, matchedSectionKinds), boost = 0;
        if (recLimits.length && !drugTexts.has(line)) {
          const lim = limitForLine(line, recLimits);
          if (lim) { outLine = outLine + " " + lim.text; boost = 50; }
        }
        cands.push({ line: outLine, title: String(rec.title || "Source"), n: rec.n != null ? rec.n : null, score: score + boost + topicHits(section ? section + " " + line : line, toks) + fitBoost(line, kinds), rec: ri, ord });
      }
    });
    // A dose line that mentions no modifier word still carries its limit.
    if (recLimits.length) {
      entries.forEach(({ text: line }, ord) => {
        if (hitOrds.has(ord) || drugTexts.has(line)) return;
        const lim = limitForLine(line, recLimits);
        if (!lim) return;
        cands.push({ line: line + " " + lim.text, title: String(rec.title || "Source"), n: rec.n != null ? rec.n : null, score: 60 + topicHits(line, toks), rec: ri, ord });
      });
    }
  });
  for (const c of exc) cands.push(c);
  const seen = new Set();
  const deduped = cands.filter((c) => { const k = c.line.toLowerCase().slice(0, 120); if (seen.has(k)) return false; seen.add(k); return true; });
  return rankLines(deduped, toks, cap).map((c) => ({ line: c.line, title: c.title, n: c.n, named: !!c.named }));
}

/* Lines of one extra protocol that share a topic with the question, cap 600. */
export function extraProtocolLines(modifiers, lines, question) {
  const list = (Array.isArray(lines) ? lines : []).map((p) => String(p || "").replace(/\s+/g, " ").trim()).filter((p) => p.length >= 8);
  if (!list.length) return [];
  const toks = questionTopicTokens(question || "");
  if (!toks.size) return [];
  // Extra-protocol lines rank by topic share alone, with MISTAKE lines demoted
  // below direct instructions; the start-of-line boost is patientFitLines only
  // (it otherwise crowds the topic line out of the 600-char cap).
  const cands = list.map((line, ord) => ({ line, ord, rec: 0, th: topicHits(line, toks) }))
    .filter((c) => c.th > 0)
    .map((c) => ({ line: c.line, ord: c.ord, rec: 0, score: c.th - (isMistakeLine(c.line) ? 30 : 0) }));
  return rankLines(cands, toks, 600).map((c) => c.line);
}

const EXTRA_IDS = {
  copd: ["copd-exacerbation", "copd-stable-management"],
  asthma: ["acute-asthma-adult", "asthma-long-term-management", "acute-asthma-child"],
  heart_failure: ["acute-heart-failure", "chronic-heart-failure-hfref", "heart-failure-with-preserved-ef"],
  renal: ["chronic-kidney-disease"],
  liver: ["acute-variceal-bleeding", "ascites-and-sbp", "hepatic-encephalopathy"]
};

/* The one extra protocol for the first disease modifier (fixed kind order)
 * whose own protocol is not already picked. Deterministic across /explain
 * and /cite: same modifiers, same index, same picked ids, same answer. */
export function deriveExtraProtocolId(modifiers, index, pickedIds) {
  const mods = Array.isArray(modifiers) ? modifiers : [];
  const picked = new Set((Array.isArray(pickedIds) ? pickedIds : []).map((x) => String(x || "")).filter(Boolean));
  const byId = new Map((Array.isArray(index) ? index : []).map((p) => [String(p && p.id), p]));
  for (const mod of mods) {
    const wants = EXTRA_IDS[mod.kind];
    if (!wants) continue;
    // One target protocol per disease: the first preferred id the index
    // holds. Already picked means no extra for this kind, never the runner-up.
    const target = wants.find((id) => byId.has(id));
    if (target) {
      if (!picked.has(target)) return target;
      continue;
    }
    // Fall back to a title match inside the index (same order every call).
    const list = Array.isArray(index) ? index : [];
    const head = DISEASE_RECORD[mod.kind];
    if (head) {
      const hit = list.find((p) => p && head.test(String(p.title || "") + " " + String(p.id || "").replace(/-/g, " ")));
      if (hit && !picked.has(String(hit.id))) return String(hit.id);
    }
  }
  return null;
}

/* Load the extra protocol as a numbered-source object holding only its
 * topic-sharing fit lines (<=600 chars). Null when there is no extra
 * protocol or no line shares a topic, so numbering simply has no extra. */
export async function loadExtraProtocolSource(env, modifiers, pickedIds, question, opts) {
  opts = opts || {};
  try {
    const index = Array.isArray(opts.index) ? opts.index : await loadProtocolIndex(env, opts);
    const id = deriveExtraProtocolId(modifiers, index, pickedIds);
    if (!id) return null;
    const loaded = await pickedProtocolSources(env, [id], String(question || ""), { index });
    const src = loaded && loaded[0];
    if (!src) return null;
    const lines = extraProtocolLines(modifiers, src.fullParts || [], question);
    if (!lines.length) return null;
    const rec = protocolRecord(index, id);
    return Object.assign({}, src, {
      title: String(src.title || (rec && rec.title) || id).slice(0, 140),
      protocolId: id,
      kind: "protocol",
      fullParts: lines,
      text: lines.join(" ").slice(0, 600)
    });
  } catch (e) { return null; }
}

/* ---------- Job AA point 2: sister-protocol state lines ----------
 * When no picked protocol has a line for a present patient state, search other
 * protocols in the same disease family (shared folded main disease word in
 * title or aliases) and add up to 2 state lines marked with that protocol's
 * title. */
const FAMILY_STOP = new Set([
  "acute", "chronic", "subacute", "severe", "mild", "moderate", "adult", "adults",
  "child", "children", "paediatric", "pediatric", "infant", "infants", "neonatal",
  "neonate", "newborn", "pregnancy", "pregnant", "elderly", "geriatric", "older",
  "syndrome", "disease", "diseases", "disorder", "disorders", "condition",
  "management", "treatment", "therapy", "care", "prevention", "preventive",
  "prophylaxis", "control", "approach", "evaluation", "assessment", "workup",
  "diagnosis", "guideline", "guidelines", "protocol", "pathway", "review",
  "first", "second", "third", "line", "stage", "type", "grade", "form",
  "primary", "secondary", "tertiary", "early", "late", "stable", "unstable",
  "simple", "complex", "complicated", "uncomplicated", "general", "systemic",
  "susceptible", "resistant", "drug", "drugs", "associated", "induced",
  "related", "unknown", "other", "including", "with", "without", "from",
  "into", "over", "under", "after", "before", "during", "long", "short",
  "term", "high", "low", "risk", "who", "ntep", "rntcp", "india", "indian",
  "international", "national", "global", "clinic", "clinical", "hospital",
  "inpatient", "outpatient", "emergency", "community", "acquired",
  "infection", "infections", "infectious", "bacterial", "viral", "fungal",
  "autoimmune", "idiopathic", "recurrent", "relapsing", "refractory", "active",
  "latent", "diffuse", "focal", "local", "central", "peripheral", "upper",
  "lower", "left", "right", "non", "and", "the", "for", "per", "via",
  "based", "like", "state", "crisis", "failure", "injury", "impairment",
  "deficiency", "toxicity", "poisoning", "overdose", "bleeding", "bleed",
  "pain", "fever", "mass", "ulcer", "lesion", "rash", "loss", "edema", "oedema",
  "shock", "arrest", "attack", "episode", "flare", "exacerbation", "status",
  "illness", "seasonal", "cns", "neuro", "gi", "ent", "icu", "ed", "opd"
]);

function diseaseFamilyWords(text) {
  const out = new Set();
  foldLineForMatch(text).split(/\s+/).forEach((w) => {
    if (w.length >= 4 && !FAMILY_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  });
  return out;
}

function protocolFamilyWordSet(entry) {
  const tw = diseaseFamilyWords(entry && entry.title);
  const all = new Set(tw);
  const aliases = entry && Array.isArray(entry.aliases) ? entry.aliases : [];
  aliases.forEach((a) => diseaseFamilyWords(a).forEach((w) => all.add(w)));
  return { tw, all };
}

function entryMatchesState(entry, kinds, activeKindsSet, strict) {
  const map = strict ? SECTION_STATE_TERMS : FIT_TERMS;
  const matchedSectionKinds = [];
  let lineMatched = false;
  let score = 0;
  for (const kind of kinds) {
    const secRe = SECTION_STATE_TERMS[kind];
    if (entry.section && secRe && secRe.test(entry.section) && !lineStartsWithOtherStateLabel(entry.text, [kind], activeKindsSet)) {
      matchedSectionKinds.push(kind);
      score += 30;
    }
    const re = map[kind];
    if (re && re.test(entry.text) && !lineStartsWithOtherStateLabel(entry.text, [kind], activeKindsSet)) {
      const words = (entry.text.match(new RegExp(re.source, "gi")) || []).length;
      score += 10 * Math.min(3, words);
      lineMatched = true;
    }
  }
  return { hit: matchedSectionKinds.length > 0 || lineMatched, matchedSectionKinds, score };
}

export function protocolHasStateLine(records, kind) {
  if (!kind || !SECTION_STATE_TERMS[kind]) return false;
  const active = new Set([kind]);
  for (const rec of (Array.isArray(records) ? records : [])) {
    const entries = recordLineEntries(rec);
    if (entries.some((e) => entryMatchesState(e, [kind], active, false).hit)) return true;
  }
  return false;
}

export function sisterStateCandidates(index, pickedIds, question, opts) {
  const list = Array.isArray(index) ? index : [];
  const pickedSet = new Set((Array.isArray(pickedIds) ? pickedIds : []).map((x) => String(x || "")).filter(Boolean));
  if (!list.length || !pickedSet.size) return [];
  const pickedEntries = list.filter((p) => p && pickedSet.has(String(p.id)));
  if (!pickedEntries.length) return [];
  const seedWords = new Set();
  const seedSubjects = new Set();
  pickedEntries.forEach((p) => {
    protocolFamilyWordSet(p).all.forEach((w) => seedWords.add(w));
    if (p.subject) seedSubjects.add(String(p.subject));
  });
  if (!seedWords.size) return [];
  const qWords = diseaseFamilyWords(question || "");
  const limit = (opts && opts.limit > 0) ? opts.limit : 6;
  return list
    .filter((p) => p && !pickedSet.has(String(p.id)))
    .map((p) => {
      const pw = protocolFamilyWordSet(p);
      const shared = [...seedWords].filter((w) => pw.all.has(w));
      if (!shared.length) return null;
      const titleShared = shared.filter((w) => pw.tw.has(w)).length;
      const sameSub = p.subject && seedSubjects.has(String(p.subject)) ? 1 : 0;
      const qHit = [...qWords].filter((w) => pw.all.has(w)).length;
      return { entry: p, id: String(p.id), shared, score: shared.length * 10 + titleShared * 2 + sameSub * 3 + qHit * 4 };
    })
    .filter(Boolean)
    .sort((a, b) => (b.score - a.score) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export async function loadSisterStateSource(env, modifiers, pickedSources, pickedIds, question, opts) {
  opts = opts || {};
  const mods = (Array.isArray(modifiers) ? modifiers : []).filter((m) => m && m.kind && m.kind !== "age" && m.kind !== "allergy" && SECTION_STATE_TERMS[m.kind]);
  if (!mods.length) return { source: null, coveredKinds: [] };
  const missingKinds = mods.map((m) => m.kind).filter((k) => !protocolHasStateLine(pickedSources, k));
  if (!missingKinds.length) return { source: null, coveredKinds: [] };
  try {
    const index = Array.isArray(opts.index) ? opts.index : await loadProtocolIndex(env, opts);
    const cands = sisterStateCandidates(index, pickedIds, question, opts);
    if (!cands.length) return { source: null, coveredKinds: [] };
    const missingSet = new Set(missingKinds);
    const toks = questionTopicTokens(question || "");
    const loaded = await Promise.all(cands.map(async (c) => {
      try {
        const proto = await loadProtocolById(env, c.id, opts);
        return proto ? { cand: c, proto } : null;
      } catch (e) { return null; }
    }));
    let best = null;
    for (const item of loaded) {
      if (!item) continue;
      const entries = recordLineEntries(item.proto);
      const hits = [];
      entries.forEach((e, ord) => {
        const m = entryMatchesState(e, missingKinds, missingSet, true);
        if (!m.hit) return;
        const th = topicHits(e.section ? e.section + " " + e.text : e.text, toks);
        const startBoost = startsWithModifier(e.text, missingKinds) ? 25 : 0;
        const mistakePenalty = isMistakeLine(e.text) ? -30 : 0;
        const dedicated = startBoost > 0 || m.matchedSectionKinds.length > 0;
        const matchedKinds = missingKinds.filter((k) => entryMatchesState(e, [k], missingSet, true).hit);
        // For disease modifiers that have their own protocol (EXTRA_IDS), ignore passing mentions.
        if (!dedicated && matchedKinds.every((k) => !!EXTRA_IDS[k])) return;
        const lineScore = m.score + startBoost + th * 3 + mistakePenalty;
        hits.push({
          text: e.text,
          section: e.section,
          display: formatLineWithSection(e.text, e.section, m.matchedSectionKinds),
          score: lineScore,
          strong: dedicated || th > 0,
          matchedKinds,
          ord
        });
      });
      if (!hits.length) continue;
      hits.sort((a, b) => (b.score - a.score) || (b.display.length - a.display.length) || (a.ord - b.ord));
      const top = hits[0];
      const selected = [top];
      if (hits.length > 1 && hits[1].strong) selected.push(hits[1]);
      const rank = item.cand.score * 2 + top.score;
      if (!best || rank > best.rank || (rank === best.rank && top.display.length > best.topLen) || (rank === best.rank && top.display.length === best.topLen && item.cand.id.localeCompare(best.id) < 0)) {
        best = { rank, topLen: top.display.length, id: item.cand.id, cand: item.cand, proto: item.proto, selected };
      }
    }
    if (!best) return { source: null, coveredKinds: [] };
    const coveredKinds = [...new Set(best.selected.flatMap((h) => h.matchedKinds))];
    const parts = best.selected.map((h) => h.display);
    const partSections = best.selected.map((h) => h.section);
    const title = String(best.proto.title || best.cand.entry.title || best.id).slice(0, 140);
    return {
      source: {
        title,
        url: "", pmid: "", site: "", year: "", pubtype: "", pubTypes: [],
        kind: "protocol",
        protocolId: best.id,
        refs: [],
        population: String(best.cand.entry.population || best.proto.population || ""),
        aliases: [],
        sisterState: true,
        fullParts: parts,
        partSections,
        text: parts.join(" ").slice(0, 1500)
      },
      coveredKinds
    };
  } catch (e) { return { source: null, coveredKinds: [] }; }
}

/* Shared loader for /explain and /cite so extra/sister sources get the same [n]. */
export async function loadPatientExtraSources(env, modifiers, pickedSources, pickedIds, question, opts) {
  const mods = Array.isArray(modifiers) ? modifiers : [];
  if (!mods.length) return { extraSrc: null, sisterSrc: null };
  const sisterRes = await loadSisterStateSource(env, mods, pickedSources, pickedIds, question, opts);
  const sisterSrc = sisterRes && sisterRes.source ? sisterRes.source : null;
  const covered = new Set((sisterRes && Array.isArray(sisterRes.coveredKinds)) ? sisterRes.coveredKinds : []);
  const remainingMods = covered.size ? mods.filter((m) => !covered.has(m.kind)) : mods;
  const extraSrc = remainingMods.length ? await loadExtraProtocolSource(env, remainingMods, pickedIds, question, opts) : null;
  return { extraSrc, sisterSrc };
}

/* ---------- Job AA point 3: "not covered" protocol check (/cite, no AI) ----------
 * For any statement claiming something is not covered, not in our sources, or
 * to check locally, compare specific topic words against every line (with its
 * section title) of picked and sister protocols. */
// "Do not give magnesium" is an instruction: only a sentence about our sources counts.
const NOT_COVERED_CHECK_RE = /\b(?:not\s+(?:covered|addressed|specified|mentioned|stated)\b|not\s+(?:included|provided|available|given|found)\b[^.]{0,30}\b(?:sources?|protocols?|here)\b|\b(?:sources?|protocols?|guidelines?|pages?|notes?|they|it)\s+(?:do|does|did)\s+not\s+(?:cover|address|specify|mention|include|state|say|provide|give)\b|no\s+(?:source|sources|protocol|protocols|guideline|guidelines)\s+(?:covers?|states?|gives?|mentions?|addresses?|specifies?|says?)\b|no\s+(?:specific\s+)?(?:guidance|information|recommendation|details?|data)\s+(?:on|about|for|regarding)\b|not\s+in\s+(?:our|the|these|this)\s+(?:sources?|protocols?|guidelines?|context|references?)\b|outside\s+(?:our|the)\s+(?:sources?|protocols?)\b|(?:sources?|protocols?|guidelines?)\s+(?:do|does|did)\s+not\s+(?:cover|address|specify|mention|include|state|say|provide)\b|(?:check|consult|follow|refer\s+to|defer\s+to|verify|confirm)\s+(?:with\s+)?(?:your\s+|the\s+)?local(?:ly|\s+(?:protocol|protocols|guideline|guidelines|policy|policies|formulary|guidance|team|specialist))\b|local\s+(?:protocol|guideline|policy|guidance)\s+(?:should\s+be\s+|must\s+be\s+)?(?:checked|consulted|followed)\b)/i;

const NOT_COVERED_STOP = new Set((
  "about above across active acute address addressed adjust adjusted adjustment adult adults advice advised after against alone also always amount another answer any appropriate available avoid based before below best better between both called case cases cause caused causes certain change changes check checked choice chronic clear clinical clinic clinics common compare compared complete condition conditions confirm consider considered consult context continue control could course cover covered covers current daily data days decision defer depends detail details determine differ different disease diseases disorder disorders dose doses dosing drug drugs duration during each early either else enough episode especially evaluate even every evidence exact example expected first follow following form found from further general given gives giving guidance guide guideline guidelines have here high history home hour hours however include included includes including indicate indicated indication info information initial instead into just keep known less level levels likely limit limits line lines local locally long longer lower main make manage management many mean medication medications medicine mention mentioned mentions mild mode moderate monitor monitoring month months more most much must need needed needs neither never next none normal note noted notes often once only option options oral order other outcome outcomes outside over own part patient patients people perform period person plan policy policies possible preferred present primary prior protocol protocols provide provided provides question range rate rather recommend recommendation recommendations recommended refer reference references regard regarding regimen remain repeat report reported require required requires result results review right risk risks routine rule safe safety same says schedule score second section seek seen separate serious severe severity short should show shown shows side sign signs simple since single situation situations some source sources special specialist specific specified specify standard start starting state stated states stay step steps still stop strategy study studies such suitable support sure symptom symptoms syndrome take taken target team test testing tests than that their them then there these they thing things third this those though three through time times timing today total treat treated treating treatment true type typical under unit units unless unlikely until upon urgent usual usually value values verify very wait week weeks well were what when where whether which while whose will with within without woman women work workup would year years your alternative alternatives effect effects toxicity"
).split(/\s+/));

function stemTopicWord(w) {
  if (w.length >= 5 && /ies$/.test(w)) return w.slice(0, -3) + "y";
  if (w.length >= 5 && /s$/.test(w) && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function stateAliasToken(w) {
  if (/^pregnan|^gestation|^antenatal/.test(w)) return "state:pregnancy";
  if (/^breastfeed|^lactat/.test(w)) return "state:breastfeeding";
  if (/^liver$|^hepatic|^cirrho/.test(w)) return "state:liver";
  if (/^renal$|^kidney$|^dialysis$|^egfr$|^crcl$|^ckd$/.test(w)) return "state:renal";
  if (/^paediatric$|^pediatric$|^infant|^neonat|^toddler/.test(w)) return "state:child";
  if (/^elderly$|^geriatric$/.test(w)) return "state:older_adult";
  if (/^immunosuppress|^immunocomprom|^neutropen/.test(w)) return "state:immunosuppression";
  return "";
}

export function notCoveredTopicTokens(text) {
  const raw = String(text || "");
  const out = new Set();
  const folded = foldLineForMatch(raw);
  // Keep Child-Pugh as one compound token so "child" never splits off.
  if (/\bchild\s+pugh\b/.test(folded)) out.add("child-pugh");
  let drugWords = new Set();
  try {
    drugCanonsOf(raw).forEach((c) => {
      const nc = foldLineForMatch(c);
      if (nc) {
        out.add("drug:" + nc);
        nc.split(/\s+/).forEach((dw) => drugWords.add(dw));
      }
    });
  } catch (e) {}
  const cleaned = folded.replace(/\bchild\s+pugh\b/g, " ");
  cleaned.split(/\s+/).forEach((w) => {
    if (!w || w.length < 4 || /^\d+$/.test(w)) return;
    const st = stateAliasToken(w);
    if (st) { out.add(st); return; }
    if (NOT_COVERED_STOP.has(w)) return;
    if (drugWords.has(w)) return;
    // Skip raw spelling variants of drugs already canonicalised above (e.g. aciclovir vs acyclovir).
    try {
      const dc = drugCanonsOf(w);
      if (dc.length && dc.some((c) => out.has("drug:" + foldLineForMatch(c)))) return;
    } catch (e) {}
    const stemmed = stemTopicWord(w);
    if (!NOT_COVERED_STOP.has(stemmed)) out.add(stemmed);
  });
  return out;
}

export function applyNotCoveredProtocolCheck(units, verdicts, sources, opts) {
  const o = opts || {};
  const vs = Array.isArray(verdicts) ? verdicts.slice() : [];
  const list = Array.isArray(units) ? units : [];
  const srcs = Array.isArray(sources) ? sources : [];
  if (!list.length || !srcs.length) return vs;
  let mods = Array.isArray(o.modifiers) ? o.modifiers : null;
  if (!mods) { try { mods = patientModifiers(o.question || "", o.patientCase); } catch (e) { mods = []; } }
  const stateKinds = (mods || []).map((m) => m && m.kind).filter((k) => k && k !== "age" && k !== "allergy" && SECTION_STATE_TERMS[k]);
  const stateSet = new Set(stateKinds);
  let askedDrugs = [];
  try { askedDrugs = drugCanonsOf(String(o.question || "")).map((d) => String(d).trim()).filter(Boolean); } catch (e) { askedDrugs = []; }
  if (!stateKinds.length && !askedDrugs.length) return vs;

  const qTokens = notCoveredTopicTokens(o.question || "");
  const protoLines = [];
  srcs.forEach((src, si) => {
    if (!src || src.kind !== "protocol" || !(src.protocolId || src.sisterState)) return;
    const entries = recordLineEntries(src);
    entries.forEach((e) => {
      const stateMatch = stateKinds.length ? entryMatchesState(e, stateKinds, stateSet, true) : { hit: false, matchedSectionKinds: [] };
      const drugMatch = askedDrugs.length > 0 && askedDrugs.some((d) => textMentionsDrug(e.text, d));
      if (!stateMatch.hit && !drugMatch) return;
      const lineTokens = notCoveredTopicTokens(e.section ? e.section + " " + e.text : e.text);
      const display = formatLineWithSection(e.text, e.section, stateMatch.matchedSectionKinds);
      protoLines.push({ sourceNum: si + 1, rawLine: e.text, line: display, tokens: lineTokens, stateHit: stateMatch.hit });
    });
  });
  if (!protoLines.length) return vs;

  list.forEach((u, i) => {
    const v = vs[i];
    if (!v || v.warnReason) return;
    const text = String((u && (u.checkText || u.text)) || "");
    const inNotInSources = u && u.section === "Not in our sources";
    if (!text || (!inNotInSources && !NOT_COVERED_CHECK_RE.test(text))) return;
    const stmtTokens = notCoveredTopicTokens(text);
    if (stmtTokens.size < 2) return;
    let best = null;
    for (const pl of protoLines) {
      let shared = 0;
      stmtTokens.forEach((tok) => { if (pl.tokens.has(tok)) shared++; });
      if (shared < 2) continue;
      let qShared = 0;
      qTokens.forEach((tok) => { if (pl.tokens.has(tok)) qShared++; });
      const rank = shared * 10 + (pl.stateHit ? 2 : 0) + qShared;
      if (!best || rank > best.rank) best = { rank, shared, pl };
    }
    if (!best) return;
    const pl = best.pl;
    const baseStatus = v.status || "uncited";
    const pool = (Array.isArray(v.sources) && v.sources.length)
      ? v.sources.slice()
      : (v.source >= 1 ? [{ source: v.source, quote: v.quote || "", status: baseStatus }] : []);
    if (!pool.some((c) => c && c.source === pl.sourceNum)) {
      pool.unshift({ source: pl.sourceNum, quote: pl.rawLine, status: baseStatus });
    }
    vs[i] = Object.assign({}, v, {
      warn: true,
      warnReason: String("Our protocol does cover this: " + pl.line).replace(/\s+/g, " ").trim().slice(0, 500),
      source: pl.sourceNum,
      quote: pl.rawLine,
      sources: pool.slice(0, 3),
      notCoveredMatch: true
    });
  });
  return vs;
}

const PATIENT_FIT_RULE = "The first line of the answer must already fit this patient. If the general first choice does not suit them, say what to give instead. In shock or active major bleeding, resuscitate by haemodynamics and do not wait for a haemoglobin result; otherwise keep transfusion restrictive. Never offer an alternative drug that is unsuitable for this patient. If the sources do not say what is right for this patient, say so.";

/* Job V point 5: an exception line excludes a treatment for this case; the
 * writer must not offer it even conditionally, and must say briefly that it
 * does not treat this condition. */
export const EXCEPTION_TREATMENT_RULE = "A treatment that an exception line excludes here must not be offered, not even conditionally; say briefly that it does not treat this condition.";
export function buildPatientFitTail(modifiers, fitLines) {
  const mods = Array.isArray(modifiers) ? modifiers : [];
  const lines = (Array.isArray(fitLines) ? fitLines : []).filter((f) => f && f.line)
    .map((f) => (f.n != null ? "[" + f.n + "] " : "") + f.line).join(" ");
  if (!mods.length) {
    // Job U: exception lines with no patient modifier ride under THIS CASE.
    if (!lines) return "";
    return "\nTHIS CASE: These source lines name a condition picked or stated here. A line about the same decision overrides the general rule; ignore a line about another drug or condition: " + lines + " " + EXCEPTION_TREATMENT_RULE + "\nPATIENT-FIT RULE: " + PATIENT_FIT_RULE;
  }
  const who = mods.map((m) => m.label + (m.detail ? " (" + m.detail + ")" : "")).join(", ");
  const ageMod = mods.find((m) => m && m.kind === "age" && (m.ageText || m.label));
  const patientLine = (ageMod ? "\nPatient: " + String(ageMod.ageText || ageMod.label) : "") +
    (mods.some((m) => m && m.kind === "g6pd" && m.detail === G6PD_UNKNOWN) ? "\n" + G6PD_UNKNOWN_RULE : "") +
    (mods.some((m) => m && m.kind === "reaction") ? "\n" + REACTION_RULE : "") +
    (mods.some((m) => m && m.kind === "renal") ? "\n" + RENAL_RULE : "");
  return patientLine + "\nTHIS PATIENT: " + who + ". These source lines mention this kind of patient. A line about the same decision overrides the general rule; ignore a line about another drug or condition:" + (lines ? " " + lines + " " + EXCEPTION_TREATMENT_RULE : "") + "\nPATIENT-FIT RULE: " + PATIENT_FIT_RULE;
}

/* ---------- Job U point 3: child doses for adults (/cite gate) ----------
 * Real error: a pregnant adult was given "ceftriaxone 50-75 mg/kg/day" and
 * "amoxicillin 80-90 mg/kg/day" from a protocol for children. When the patient
 * is an adult and a cited mg/kg/day (or mg/kg/dose) dose comes from a source
 * line, section or protocol population that is about children only, the verdict
 * gains warn:true — the existing check-before-use mark — instead of a plain
 * citation. True adult mg/kg doses (amphotericin 3-5 mg/kg, heparin units/kg)
 * are untouched: the decision is by the words around the dose, never the unit. */
const CHILD_WORD_RE = /\b(?:child(?:ren)?|paediatric|pediatric|infant\w*|neonat\w*|baby|babies|toddler\w*|adolescen\w*)\b/i;
const ADULT_WORD_RE = /\b(?:adult\w*)\b/i;
function childrenOnly(text) {
  const t = String(text || "");
  return CHILD_WORD_RE.test(t) && !ADULT_WORD_RE.test(t);
}
const ADULT_STATED_RE = /\b(?:adults?|women|woman|men|male|female|ladies|gentleman)\b/i;
export function patientIsAdult(question, patientCase) {
  const mods = patientModifiers(question, patientCase);
  const parts = [String(question || "")].concat(flattenCase(patientCase));
  const text = expandPregnancyShorthand(parts.join(". ").toLowerCase().replace(/’/g, "'"));
  // Job Z: the shorthand reading decides first ("19m ... chemo" is 19 years;
  // "11m baby" and "18m child 10 kg" are months, never adults).
  const reading = patientAgeReading(text);
  if (reading.months != null) return false;
  if (reading.shorthand && reading.years != null) return reading.years >= 18;
  if (mods.some((m) => m.kind === "child")) return false;
  if (mods.some((m) => m.kind === "pregnancy")) return true;
  const age = ageFrom(text);
  if (age != null && age >= 18) return true;
  // No child modifier and the question itself states an adult.
  if (!mods.some((m) => m.kind === "child") && ADULT_STATED_RE.test(text)) return true;
  return false;
}
const MGKG_DAYDOSE_RE = /\d+(?:\.\d+)?(?:\s*(?:[-–—]|to)\s*\d+(?:\.\d+)?)?\s*mg\s*\/\s*kg\s*\/\s*(?:day|dose)\b/i;
function sectionTitleForQuote(source, quote) {
  const titles = source && Array.isArray(source.partSections) ? source.partSections : [];
  const parts = source && Array.isArray(source.fullParts) ? source.fullParts : null;
  if (!titles.length || !parts) return "";
  const q = String(quote || "").trim().toLowerCase();
  if (!q) return "";
  for (let i = 0; i < parts.length && i < titles.length; i++) {
    const p = String(parts[i] || "").toLowerCase();
    if (p.indexOf(q) >= 0 || q.indexOf(p.slice(0, 60)) >= 0) return String(titles[i] || "");
  }
  // Fall back to the dose-bearing part: the part carrying the same mg/kg figure.
  const m = /\d+(?:\.\d+)?(?:\s*(?:[-–—]|to)\s*\d+(?:\.\d+)?)?\s*mg\s*\/\s*kg/.exec(q);
  if (m) {
    for (let i = 0; i < parts.length && i < titles.length; i++) {
      if (String(parts[i] || "").toLowerCase().indexOf(m[0].replace(/\s+/g, " ")) >= 0) return String(titles[i] || "");
    }
  }
  return "";
}
function citedFromChildrenOnlySource(c, sources) {
  const src = sources[c.source - 1];
  if (!src) return false;
  const quote = String(c.quote || "");
  const passage = quote ? String(extractQuotePassage(String(src.text || ""), quote) || quote) : "";
  if (passage && childrenOnly(passage)) return true;
  if (quote && childrenOnly(quote)) return true;
  const section = sectionTitleForQuote(src, quote);
  if (section && childrenOnly(section)) return true;
  if (src.population && childrenOnly(String(src.population))) return true;
  return false;
}
/* units/verdicts/sources as in applyDoseCoverageGate; opts {question, patientCase}.
 * Returns a new verdicts array; only cited/partial verdicts can gain warn. */
export function applyChildDoseGate(units, verdicts, sources, opts) {
  const o = opts || {};
  const vs = Array.isArray(verdicts) ? verdicts.slice() : [];
  if (!patientIsAdult(o.question || "", o.patientCase)) return vs;
  const srcs = Array.isArray(sources) ? sources : [];
  (Array.isArray(units) ? units : []).forEach((u, i) => {
    const v = vs[i];
    if (!v || (v.status !== "cited" && v.status !== "partial")) return;
    const text = (u && (u.checkText || u.text)) || "";
    if (!MGKG_DAYDOSE_RE.test(String(text))) return;
    const pool = (Array.isArray(v.sources) && v.sources.length) ? v.sources : (v.source >= 1 ? [{ source: v.source, quote: v.quote }] : []);
    if (pool.some((c) => c && c.source >= 1 && citedFromChildrenOnlySource(c, srcs))) {
      vs[i] = Object.assign({}, v, { warn: true });
    }
  });
  return vs;
}
