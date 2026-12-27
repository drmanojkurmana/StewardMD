/* functions/_maik_cite.js — sentence splitting and evidence-type labelling for MaiK citations.
 *
 * Zero I/O (one pure predicate imported from _maik_monographs.js). Veto and polarity rules
 * were replaced by the second-pass judge in functions/_maik_judge.js.
 */
import { isOfficialLabelRefs } from "./_maik_monographs.js";
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const CITE_APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: null };
const CITE_RE = /\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\]/g;
const FOLLOWUP_LINE_RE = /@@\s*FOLLOWUP:\s*([\s\S]*?)(?:@@|$)/gi;
const CLOSING_LINE_NORM = "this is an evidence summary, not a substitute for clinical judgment.";
const ABBR_END_RE = /\b(?:e\.g|i\.e|vs|etc|approx|dr|mr|mrs|no|ca|fig|st|prof|al|sp|spp|dept|ref)$/i;

const GUIDELINE_ACRONYMS = /\b(?:WHO|NICE|IDSA|ATS|KDIGO|KDOQI|ADA|AHA|ACC|ESC|GOLD|GINA|AASLD|NCS|ACR|EULAR|ICMR|AMRSN|CDC|ECIL|NCCN|USPSTF|RCOG|ACOG|AAP|BTS|SIGN|ISCCM|API|FOGSI|IAP|NTEP|RNTCP|NACO|MOHFW|NVBDCP|ERC|ILCOR|SCCM|ESICM|ESH|ISH|EASD|AACE|CHEST|ASH|ISTH|ASCO|ESMO|EASL|AGA|ACG|BHS|BHIVA|EACS|DHHS|IAS)\b/;
const GUIDELINE_PHRASE_RE = /\b(?:surviving sepsis|world health organization|practice guideline|clinical practice guideline|consensus guideline|guidelines?\s+for|pocket book of hospital care|baveno\s+(?:vi|vii|viii|\d)|sanford guide)\b/i;

const CLAIM_VERB_RE = /\b(?:is|are|was|were|should|must|can|may|give|start|stop|avoid|use|consider|exclude|reduce|check|monitor|treat|offer|repeat|order|withhold|hold)\b/i;

const DOSE_UNIT_RE = /\d+(?:\.\d+)?\s*(?:mg|mcg|µg|ug|mmol|meq|iu|units?|ml|%)\b|\d+(?:\.\d+)?\s*(?:mg|mcg|g)\s*\/\s*kg\b/i;
// True when the text carries a dose figure (a number with a drug-amount unit).
// Used for the "Not in our sources" section (Job M point 2): statements there
// keep the amber mark only when they carry a dose.
export function textHasDose(text) {
  return DOSE_UNIT_RE.test(String(text || ""));
}

const TYPE_RANK = {
  "Drug label": 99,
  "Guideline": 1,
  "Meta-analysis": 2,
  "Systematic review": 3,
  "Randomised trial": 4,
  "Observational study": 5,
  "Review": 6,
  "Case report": 7,
  "StewardMD Knowledge Base": 99
};

function stripInlineMarkdown(s) {
  return String(s || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(^|\s)_([^_]+)_(\s|[.,;:!?]|$)/g, "$1$2$3")
    .trim();
}

function extractCiteIds(raw) {
  const seen = new Set();
  const out = [];
  CITE_RE.lastIndex = 0;
  let m;
  while ((m = CITE_RE.exec(String(raw || ""))) !== null) {
    const nums = m[0].match(/\d+/g) || [];
    for (let i = 0; i < nums.length; i++) {
      const n = parseInt(nums[i], 10);
      if (n > 0 && !seen.has(n)) { seen.add(n); out.push(n); }
    }
  }
  return out;
}

function isClosingLine(plain) {
  const norm = String(plain || "").toLowerCase().replace(/\s+/g, " ").trim();
  return norm === CLOSING_LINE_NORM || norm + "." === CLOSING_LINE_NORM;
}

function isHeadingOrLabelOnly(rawBody, plain) {
  if (!plain || !/:$/.test(plain)) return false;
  if (/\d/.test(plain)) return false;
  const trimmed = String(rawBody || "").trim();
  const isAllBold = /^(?:\*\*|__)[^*_]+(?:\*\*|__)$/.test(trimmed);
  if (isAllBold) return true;
  const words = plain.replace(/:$/, "").trim().split(/\s+/).filter(Boolean).length;
  if (words <= 6 && !CLAIM_VERB_RE.test(plain)) return true;
  if (!CLAIM_VERB_RE.test(plain)) return true;
  return false;
}

function splitTableCells(line) {
  return String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function isTableSeparator(cells) {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function formatTableRow(headers, cells) {
  const cites = [];
  const seen = new Set();
  const parts = [];
  for (let i = 0; i < cells.length; i++) {
    const ids = extractCiteIds(cells[i]);
    for (let j = 0; j < ids.length; j++) {
      if (!seen.has(ids[j])) { seen.add(ids[j]); cites.push(ids[j]); }
    }
    const cleanVal = stripInlineMarkdown(cells[i].replace(CITE_RE, " ").replace(/\s+/g, " ").trim());
    if (!cleanVal) continue;
    const h = headers && headers[i] ? stripInlineMarkdown(headers[i].replace(CITE_RE, " ").trim()) : "";
    parts.push(h ? (h + ": " + cleanVal) : cleanVal);
  }
  return { text: parts.join("; "), cites };
}

// A short list item with a figure but no verb ("Age >=80 years") is a fragment of the
// lead-in line above it, not a claim of its own: it is checked joined to that lead-in
// (checkText/checkCites) while `text` stays the fragment itself for on-page matching.
function isFragmentUnit(plain) {
  const words = String(plain || "").split(/\s+/).filter(Boolean);
  return words.length <= 6 && words.length >= 2 && /\d/.test(plain) && !CLAIM_VERB_RE.test(plain);
}

/* Not statements (Job R point 8): bare headline lines with no clinical
 * content, and lines that only restate the patient's own data from the
 * question, are neither counted nor marked. A line holding a dose, a drug
 * instruction or a threshold always stays counted. */
const THRESHOLD_RE = /(?:>=|<=|>|<|≥|≤|above|below|at least|at most|more than|less than)\s*\d|\bto\s+\d+(?:\.\d+)?\s*(?:g\/l|mg\/dl|mmol\/l|%|mmhg|bpm)\b|\btarget\b[^.]{0,24}\d/i;
function citeDrugCanons(t) {
  const out = new Set();
  try {
    if (FreeCheck && FreeCheck.extractFacts) {
      const fc = FreeCheck.extractFacts(String(t || ""), CITE_APP_INDEX.lex);
      (fc.drugs || []).forEach((d) => { if (d && d.canon) out.add(String(d.canon).toLowerCase()); });
    }
  } catch (e) {}
  return out;
}
function hasDrugInstruction(plain) {
  return CLAIM_VERB_RE.test(plain) && citeDrugCanons(plain).size > 0;
}
function isBareHeadline(plain) {
  if (!plain || /[\d]/.test(plain) || textHasDose(plain) || THRESHOLD_RE.test(plain)) return false;
  if (citeDrugCanons(plain).size) return false;
  const words = plain.split(/\s+/).filter(Boolean);
  if (words.length > 10) return false;
  if (/\btime-critical\b[^.]*\bemergency\b/i.test(plain) && words.length <= 8) return true;
  if (/^treat\b[^.]*\b(emergency|urgently|immediately)\b/i.test(plain) && words.length <= 8) return true;
  if (/^(?:use|using)\s+a\b[^.]*\balternative\b/i.test(plain)) return true;
  if (/^(?:escalate|refer|admit|transfer|seek)\b[^.]*\b(immediately|urgently|senior help)\b/i.test(plain) && words.length <= 10) return true;
  return false;
}
function isPatientRestatement(plain, questionWords) {
  if (!questionWords || !questionWords.size) return false;
  // Exceptions stay counted: a threshold (comparator or target) or a drug
  // instruction. A bare figure restated from the question is not one.
  if (THRESHOLD_RE.test(plain)) return false;
  if (citeDrugCanons(plain).size && /\b(?:give|start|stop|avoid|use|begin|continue|hold|withhold|prescribe|administer)\b/i.test(plain)) return false;
  const words = String(plain || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((w) => w.length >= 3);
  if (words.length < 3) return false;
  if (!/\d/.test(plain) && !/\b(patient|he|she|they)\b/i.test(plain)) return false;
  let hits = 0;
  const seen = new Set();
  words.forEach((w) => { if (!seen.has(w) && questionWords.has(w)) { seen.add(w); hits++; } });
  const distinct = seen.size + words.filter((w) => !questionWords.has(w)).length;
  return distinct > 0 && hits >= 3 && (hits / Math.max(1, hits + words.filter((w) => !questionWords.has(w)).length)) >= 0.7;
}
export function isNotStatement(plain, question) {
  if (isBareHeadline(plain)) return true;
  if (question) {
    const qw = new Set(String(question || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter(Boolean));
    if (isPatientRestatement(plain, qw)) return true;
  }
  return false;
}

export function splitCited(md, opts) {
  const cleaned = String(md == null ? "" : md)
    .replace(/\r/g, "")
    .replace(FOLLOWUP_LINE_RE, "")
    .replace(/@@REFINE:[\s\S]*$/i, "")
    .replace(/@@\s*MORE\s*@@/gi, "\n");
  const lines = cleaned.split("\n");
  const out = [];
  let inFence = false;
  let tableHeaders = null;
  let currentSection = null;
  let pendingLead = null; // dropped lead-in line ("... criteria:") awaiting its fragments

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (/^```/.test(trimmed)) { inFence = !inFence; tableHeaders = null; continue; }
    if (inFence) continue;
    if (!trimmed) { tableHeaders = null; pendingLead = null; continue; }

    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = splitTableCells(line);
      if (isTableSeparator(cells)) continue;
      if (!tableHeaders) {
        const nextLine = (li + 1 < lines.length) ? lines[li + 1] : "";
        if (/^\s*\|.*\|\s*$/.test(nextLine) && isTableSeparator(splitTableCells(nextLine))) {
          tableHeaders = cells;
          continue;
        }
      }
      const row = formatTableRow(tableHeaders, cells);
      if (row.text && /[a-z0-9]{2,}/i.test(row.text) && !isClosingLine(row.text)) {
        out.push({ text: row.text, cites: row.cites, kind: "row" });
      }
      continue;
    }
    tableHeaders = null;
    if (/^#{1,6}\s+/.test(trimmed)) {
      // Tag units with the clinical section they belong to (judge parts, Job L point 8).
      // Only the five known sections tag, so plain headings keep the unit shape unchanged.
      const hm = /^#{1,6}\s+(.+?)\s*$/.exec(trimmed);
      const hn = hm ? hm[1].replace(/\*\*|__/g, "").replace(/:\s*$/, "").trim().toLowerCase() : "";
      if (/^danger\s+signs?$/.test(hn)) currentSection = "Danger signs";
      else if (/^not\s+in\s+our\s+sources$/.test(hn)) currentSection = "Not in our sources";
      else if (/^(?:direct\s+)?answer$/.test(hn)) currentSection = "Answer";
      else if (/^check\s+first$/.test(hn)) currentSection = "Check first";
      else if (/^(?:(?:next|management)\s+)?steps$/.test(hn)) currentSection = "Steps";
      else if (/^(?:do\s+not(?:\s+do)?|avoid)$/.test(hn)) currentSection = "Do not";
      continue;
    }
    if (/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) continue;

    const mBullet = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line);
    const body = (mBullet ? line.slice(mBullet[1].length) : line).replace(/^#+\s*/, "").trim();
    if (!body) continue;

    const fullPlain = stripInlineMarkdown(body.replace(CITE_RE, " ").replace(/\s+/g, " ").trim());
    if (isHeadingOrLabelOnly(body, fullPlain)) {
      // A dropped lead-in that carries a figure heads the short list under it: remember it
      // so the fragments below are checked joined to it instead of alone.
      if (/:$/.test(fullPlain) && /\d/.test(fullPlain)) {
        pendingLead = { text: fullPlain.replace(/:$/, "").trim(), cites: extractCiteIds(body) };
      }
      continue;
    }

    const parts = [];
    let start = 0;
    for (let i = 1; i < body.length - 1; i++) {
      const decimalGap = body[i] === "." && /\d/.test(body[i - 1]) && body[i + 1] === " " && /\d/.test(body[i + 2] || "");
      if (!/[.!?]/.test(body[i]) || decimalGap) continue;
      if (ABBR_END_RE.test(body.slice(Math.max(0, i - 8), i))) continue;
      let j = i + 1;
      while (j < body.length) {
        const m = /^(\s*\[\s*\d+(?:\s*[,;&]\s*\d+)*\s*\])+/.exec(body.slice(j));
        if (m) j += m[0].length;
        else break;
      }
      if (j >= body.length || !/\s/.test(body[j])) continue;
      let k = j;
      while (k < body.length && /\s/.test(body[k])) k++;
      if (k < body.length && /[A-Z0-9"(]/.test(body[k])) {
        parts.push(body.slice(start, j));
        start = k;
        i = k - 1;
      }
    }
    parts.push(body.slice(start));

    for (let p = 0; p < parts.length; p++) {
      const s = parts[p].trim();
      if (!s) continue;
      const cites = extractCiteIds(s);
      const noCites = s.replace(CITE_RE, " ").replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
      const plain = stripInlineMarkdown(noCites);
      if (!plain || !/[a-z0-9]{2,}/i.test(plain) || isClosingLine(plain) || isHeadingOrLabelOnly(s, plain)) continue;
      // Not statements (Job M point 3): lead-ins ending in ":", "One of:" lines and the
      // closing question to the doctor are never judged, counted or marked. A skipped
      // lead-in still heads the short list under it (fragments join to it below).
      if (/:$/.test(plain) || /^one\s+of\s*:/i.test(plain)) {
        pendingLead = { text: plain.replace(/^one\s+of\s*:\s*/i, "").replace(/:$/, "").trim(), cites: extractCiteIds(s) };
        continue;
      }
      // Closing question to the doctor (Job Q point 5): any "Want the ... or ...?"
      // style sign-off is not a statement. A question carrying a dose figure is a
      // claim, not a sign-off, and stays counted.
      if (/\?\s*$/.test(plain) && !textHasDose(plain) &&
          /^(?:do you|would you|shall i|should i|can i|could i|may i|are you|want\b|is there anything)\b/i.test(plain)) continue;
      // Not statements (Job R point 8): bare headlines and lines restating
      // only the patient's own data from the question (opts.question).
      if (isNotStatement(plain, opts && opts.question)) continue;
      const unit = { text: plain, cites, kind: "sentence" };
      if (currentSection) unit.section = currentSection;
      if (isFragmentUnit(plain)) {
        const rawPrev = out.length && out[out.length - 1].kind === "sentence" ? out[out.length - 1] : null;
        // Join only to a lead-in unit (ends ":") or to a fragment already joined to one;
        // a fragment after an ordinary sentence stays its own unit.
        const prev = rawPrev && (rawPrev.checkText || /:$/.test(rawPrev.text)) ? rawPrev : null;
        const leadText = prev ? (prev.checkText || prev.text) : (pendingLead && pendingLead.text);
        if (leadText) {
          unit.checkText = leadText + " " + plain;
          const leadCites = prev ? (prev.checkCites || prev.cites) : pendingLead.cites;
          unit.checkCites = [...new Set([].concat(leadCites || [], cites))];
        }
      } else {
        pendingLead = null;
      }
      out.push(unit);
    }
  }
  return out;
}

// Guideline bodies named CAPITALS-only in a KB/protocol passage or its own reference list
// (Job L point 6): "NICE", "JBDS", "ADA"... A lowercase "nice" never counts. The year rides
// along only when the text or the record's refs actually state it; nothing is invented.
const GUIDELINE_BODIES = ["NICE", "JBDS", "ADA", "ESC", "GINA", "WHO", "FOGSI", "ICMR", "SSC", "IDSA", "ATS", "KDIGO", "AHA", "ACC", "GOLD", "AASLD", "BTS", "SIGN", "CDC", "USPSTF", "RCOG", "ACOG", "AAP", "SCCM", "ESICM", "CHEST", "ASH", "ISTH", "ASCO", "ESMO", "EASL", "AGA", "ACG", "EULAR", "ACR", "KDOQI", "NTEP", "NVBDCP", "MOHFW", "ERC", "ILCOR"];
const GUIDELINE_BODY_RE = new RegExp("\\b(" + GUIDELINE_BODIES.join("|") + ")\\b");
const GUIDELINE_YEAR_AFTER_RE = new RegExp("\\b(" + GUIDELINE_BODIES.join("|") + ")\\b[^.;]{0,40}?\\b((?:19|20)\\d{2})\\b");
const GUIDELINE_YEAR_BEFORE_RE = new RegExp("\\b((?:19|20)\\d{2})\\b[^.;]{0,30}?\\b(" + GUIDELINE_BODIES.join("|") + ")\\b");
function guidelineDetailInText(text) {
  const t = String(text || "");
  if (!t) return null;
  let m = GUIDELINE_YEAR_AFTER_RE.exec(t);
  if (m) return m[1] + " " + m[2];
  m = GUIDELINE_YEAR_BEFORE_RE.exec(t);
  if (m) return m[2] + " " + m[1];
  const ssc = /\bSurviving Sepsis Campaign\b([^.;]{0,40}?)\b((?:19|20)\d{2})\b/.exec(t);
  if (ssc) return "SSC " + ssc[2];
  if (/\bSurviving Sepsis Campaign\b/.test(t)) return "SSC";
  m = GUIDELINE_BODY_RE.exec(t);
  return m ? m[1] : null;
}
function sourceRefTexts(source) {
  const out = [];
  const push = (v) => { if (Array.isArray(v)) v.forEach(push); else if (v && String(v).trim()) out.push(String(v)); };
  push(source.refs); push(source.ref); push(source.refList);
  if (Array.isArray(source.passages)) source.passages.forEach((p) => { if (p) { push(p.ref); push(p.text); } });
  return out;
}

export function evidenceStrength(source) {
  if (!source || typeof source !== "object") return null;
  const title = String(source.title || "");
  const isStewardTitle = /\bstewardmd\b/i.test(title);
  const isKbLike = isStewardTitle || source.kind === "kb" || source.kind === "protocol" || /^(?:stewardmd|clinical reference|standard internal)/i.test(title.trim());
  const ptList = []
    .concat(Array.isArray(source.pubTypes) ? source.pubTypes : (source.pubTypes ? [source.pubTypes] : []))
    .concat(Array.isArray(source.pubtype) ? source.pubtype : (source.pubtype ? [source.pubtype] : []));
  const ptJoined = ptList.map((x) => String(x || "").trim()).filter(Boolean).join(" | ");
  if (ptJoined) {
    if (/\b(?:practice guideline|guideline)\b/i.test(ptJoined)) return { level: 1, label: "Guideline" };
    if (/\bmeta-analysis\b/i.test(ptJoined)) return { level: 1, label: "Meta-analysis" };
    if (/\bsystematic review\b/i.test(ptJoined)) return { level: 1, label: "Systematic review" };
    if (/\b(?:randomi[sz]ed controlled trial|controlled clinical trial|pragmatic clinical trial|equivalence trial|clinical trial)\b/i.test(ptJoined)) return { level: 2, label: "Randomised trial" };
    if (/\b(?:observational study|cohort stud(?:y|ies)|case-control stud(?:y|ies)|cross-sectional stud(?:y|ies)|multicenter study|comparative study)\b/i.test(ptJoined)) return { level: 3, label: "Observational study" };
    if (/\bcase reports?\b/i.test(ptJoined)) return { level: 5, label: "Case report" };
  }
  // A drug monograph is never a Guideline (Job M point 1): badge "Drug label" only
  // when its own refs name an official label, otherwise the plain KB label.
  if (source.kind === "monograph") {
    return { level: null, label: isOfficialLabelRefs(source.refs) ? "Drug label" : "StewardMD Knowledge Base" };
  }
  const _book = /textbook|principles of|handbook|recognizable patterns|clinical practice\b(?! guideline)|reference/i.test(title) || /^stewardmd page:/i.test(title);
  if (!_book && (GUIDELINE_ACRONYMS.test(title) || GUIDELINE_PHRASE_RE.test(title))) return { level: 1, label: "Guideline" };
  // A KB/protocol passage (or the record's own ref list) naming its guideline counts as
  // Guideline with that name/year, instead of the generic KB label (Job L point 6).
  if (isKbLike) {
    const hay = sourceRefTexts(source).concat([String(source.text || "")]).join(" ");
    const detail = guidelineDetailInText(hay);
    if (detail) return { level: 1, label: "Guideline", detail };
  }
  if (isStewardTitle) return { level: null, label: "StewardMD Knowledge Base" };
  if (/\breview\b/i.test(ptJoined)) return { level: 4, label: "Review" };
  return null;
}

export function answerStrength(result) {
  if (!result || !Array.isArray(result.sentences) || !Array.isArray(result.sources)) return null;
  const byId = new Map();
  for (let i = 0; i < result.sources.length; i++) {
    const s = result.sources[i];
    if (s) byId.set(s.id != null ? s.id : (s.n != null ? s.n : (i + 1)), s);
  }
  const supportingIds = new Set();
  for (let i = 0; i < result.sentences.length; i++) {
    const sent = result.sentences[i];
    if (sent && sent.supported && Array.isArray(sent.sources)) sent.sources.forEach((id) => supportingIds.add(id));
  }
  if (!supportingIds.size) return null;
  const counts = {};
  let bestLabel = null;
  let bestRank = Infinity;
  supportingIds.forEach((id) => {
    const st = evidenceStrength(byId.get(id));
    if (!st) return;
    counts[st.label] = (counts[st.label] || 0) + 1;
    const rank = TYPE_RANK[st.label] != null ? TYPE_RANK[st.label] : 50;
    if (rank < bestRank) { bestRank = rank; bestLabel = st.label; }
  });
  return bestLabel ? { label: bestLabel, counts } : null;
}

/* ---------- Job L point 2: same measure + same action + two limits = contradiction ---------- */
const THRESHOLD_MEASURES = [
  { key: "potassium", display: "potassium", re: /\bpotassium\b|\bk\s*(?:\+|⁺|\+)?(?=\s*(?:>|<|above|below|over|under|more|less|≥|≤))/i },
  { key: "sodium", display: "sodium", re: /\bsodium\b/i },
  { key: "glucose", display: "glucose", re: /\bglucose\b|blood sugar/i },
  { key: "bicarbonate", display: "bicarbonate", re: /\bbicarbonate\b|\bhco3\b/i },
  { key: "ph", display: "pH", re: /\bph\b/i },
  { key: "creatinine", display: "creatinine", re: /\bcreatinine\b/i },
  { key: "calcium", display: "calcium", re: /\bcalcium\b/i },
  { key: "magnesium", display: "magnesium", re: /\bmagnesium\b/i },
  { key: "phosphate", display: "phosphate", re: /\bphosphate\b/i },
  { key: "lactate", display: "lactate", re: /\blactate\b/i },
  { key: "ketones", display: "ketones", re: /\bketones?\b|beta-hydroxybutyrate|\bbohb\b/i },
  { key: "haemoglobin", display: "haemoglobin", re: /\bhaemoglobin\b|\bhemoglobin\b|\bhb\b/i }
];
const COMPARATOR_RE = /\s*(>=|<=|>|<|≥|≤|above|below|over|under|more\s+than|less\s+than|at\s+least|at\s+most)\s*(\d+(?:\.\d+)?)/i;
function comparatorDir(cmp) {
  const c = String(cmp || "").toLowerCase();
  if (c === ">" || c === ">=" || c === "≥" || c === "above" || c === "over" || c === "more than" || c === "at least") return "above";
  return "below";
}
const ACTION_WITHHOLD_RE = /\b(?:withhold|withholding|hold|holding|omit|avoid|defer|delay|suspend|pause|do\s+not|don't|never)\b/i;
const ACTION_GIVE_RE = /\b(give|giving|replace|replacement|replenish|add|adding|start|starting|infuse|supplement|administer)\b/i;
// The action of a clause is its earliest action word, so "Replace once K <5.5; withhold
// if K >5.5" reads as give/below and withhold/above, never a false clash between the two.
function clauseAction(clause, measureKey) {
  const c = String(clause || "");
  const w = ACTION_WITHHOLD_RE.exec(c);
  let wPos = w ? w.index : -1;
  const noMeasure = new RegExp("\\bno\\s+(?:more\\s+)?(?:" + measureKey + "|replacement)\\b", "i");
  const nm = noMeasure.exec(c);
  if (nm && (wPos < 0 || nm.index < wPos)) wPos = nm.index;
  const g = ACTION_GIVE_RE.exec(c);
  const gPos = g ? g.index : -1;
  if (wPos < 0 && gPos < 0) return null;
  if (gPos < 0 || (wPos >= 0 && wPos < gPos)) return "withhold";
  // Keep the give verb itself as the sub-action: "replace once K <5.5" and
  // "give 10-20 mmol/h if K <3.5" are complementary bands, not two limits for one act.
  const verb = String(g[1]).toLowerCase();
  return verb.startsWith("giv") ? "give" : (verb.startsWith("replac") || verb === "replacement" ? "replace" : verb.startsWith("add") ? "add" : verb.startsWith("start") ? "start" : verb.startsWith("infus") ? "infuse" : "give");
}
function clausesOf(text) {
  // Protect decimal points (5.5) from the sentence splitter, restore after.
  const protectedText = String(text || "").replace(/(\d)\.(\d)/g, "$1<DEC>$2");
  return protectedText.split(/[;.\n]+/).map((s) => s.trim().split("<DEC>").join(".")).filter(Boolean);
}
// Free check: same measure, same action, same direction, two different limits in one answer.
export function detectThresholdConflicts(units) {
  const texts = (Array.isArray(units) ? units : []).map((u) => (typeof u === "string" ? u : String((u && (u.checkText || u.text)) || "")));
  const groups = new Map();
  const order = [];
  texts.forEach((text) => {
    clausesOf(text).forEach((clause) => {
      for (let m = 0; m < THRESHOLD_MEASURES.length; m++) {
        const meas = THRESHOLD_MEASURES[m];
        const mm = meas.re.exec(clause);
        if (!mm) continue;
        const rest = clause.slice(mm.index + mm[0].length);
        const cm = COMPARATOR_RE.exec(rest.slice(0, 40));
        if (!cm) continue;
        const action = clauseAction(clause, meas.key === "potassium" ? "potassium" : meas.key);
        if (!action) continue;
        const dir = comparatorDir(cm[1]);
        const value = parseFloat(cm[2]);
        const key = meas.key + "|" + action + "|" + dir;
        let grp = groups.get(key);
        if (!grp) { grp = { measure: meas.display, action, dir, values: [] }; groups.set(key, grp); order.push(grp); }
        if (grp.values.indexOf(value) < 0) grp.values.push(value);
        break; // one measure per clause: the first named wins
      }
    });
  });
  return order.filter((g) => g.values.length > 1).map((g) => ({
    measure: g.measure,
    action: g.action,
    direction: g.dir,
    values: g.values,
    message: "Two different limits are given for " + g.measure + ". Check your local protocol."
  }));
}

/* ---------- Job L point 3: Danger signs present and first for emergency topics ---------- */
const EMERGENCY_TOPIC_RE = /\b(?:dka|diabetic ketoacidosis|anaphylaxis|myocardial infarction|heart attack|acute coronary|stemi|nstemi|stroke|sepsis|septic shock|status epilepticus|seizure|asthma|pulmonary embolism|eclampsia|pre-eclampsia|preeclampsia|haemorrhage|hemorrhage|bleeding|shock|cardiac arrest|respiratory failure|meningitis|encephalitis|acute abdomen|perforation|obstructed|ectopic|malaria|snakebite|poisoning|overdose|trauma|head injury|burns?|hyperkalaemia|hyperkalemia|hypokalaemia|hypokalemia|hyponatraemia|hypocalcaemia|acute kidney injury|aki|gi bleed|upper gi|lower gi|variceal|intracranial|subarachnoid|aortic dissection|tension pneumothorax|flail|crush|compartment|necrotising|necrotizing|cellulitis.*severe|toxic shock|meningococcal|rabies|tetanus)\b/i;
export function isEmergencyTopic(text) {
  return EMERGENCY_TOPIC_RE.test(String(text || ""));
}
const DANGER_INSERT = "### Danger signs\n- Escalate urgently and seek senior help immediately; do not leave the patient unattended while help is arranged.";
// Move an existing Danger signs section to the front (right after any Assumed line), or,
// for an emergency topic with none, insert one there. Non-emergency text with a Danger
// section still gets it moved first: the prompt order already puts it before Answer.
export function ensureDangerSignsFirst(md, opts) {
  const emergency = !!(opts && opts.emergency);
  const src = String(md == null ? "" : md);
  if (!src.trim()) return src;
  const lines = src.split("\n");
  let dangerStart = -1, dangerEnd = -1, answerStart = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (dangerStart < 0 && /^#{1,6}\s+danger\s+signs?\s*:?\s*$/i.test(t)) dangerStart = i;
    else if (dangerStart >= 0 && dangerEnd < 0 && /^#{1,6}\s+/.test(t)) dangerEnd = i;
    if (answerStart < 0 && /^#{1,6}\s+(?:direct\s+)?answer\s*:?\s*$/i.test(t)) answerStart = i;
  }
  if (dangerStart < 0) {
    if (!emergency) return src;
    const block = DANGER_INSERT.split("\n");
    let at = 0;
    for (let i = 0; i < lines.length; i++) {
      if (/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(lines[i].trim())) { at = i + 1; break; }
    }
    const out = lines.slice(0, at).concat(at && lines[at] && lines[at].trim() ? [""] : [], block, [""], lines.slice(at));
    return out.join("\n");
  }
  if (dangerEnd < 0) dangerEnd = lines.length;
  // Already first among sections (only an Assumed line / blanks before it)?
  let firstSection = -1;
  for (let i = 0; i < lines.length; i++) { if (/^#{1,6}\s+/.test(lines[i].trim())) { firstSection = i; break; } }
  if (firstSection === dangerStart) return src;
  const dangerBlock = lines.slice(dangerStart, dangerEnd);
  const rest = lines.slice(0, dangerStart).concat(lines.slice(dangerEnd));
  let at = 0;
  for (let i = 0; i < rest.length; i++) {
    if (/^(?:\*\*|__)?Assumed:(?:\*\*|__)?\s/i.test(rest[i].trim())) { at = i + 1; break; }
  }
  const head = rest.slice(0, at);
  const tail = rest.slice(at);
  const joiner = head.length && tail.length && tail[0].trim() ? [""] : [];
  return head.concat(joiner, dangerBlock, tail.length && tail[0].trim() ? [""] : [], tail).join("\n");
}

/* ---------- Job L follow-up: section splitting + danger-first streaming filter ---------- */
function sectionKindOfHeading(line) {
  const m = /^#{1,6}\s+(.+?)\s*$/.exec(String(line || "").trim());
  if (!m) return null;
  const hn = m[1].replace(/\*\*|__/g, "").replace(/:\s*$/, "").trim().toLowerCase();
  if (/^danger\s+signs?$/.test(hn)) return "danger";
  if (/^not\s+in\s+our\s+sources$/.test(hn)) return "general";
  if (/^(?:direct\s+)?answer$/.test(hn)) return "answer";
  if (/^check\s+first$/.test(hn)) return "check";
  if (/^(?:(?:next|management)\s+)?steps$/.test(hn)) return "steps";
  if (/^(?:do\s+not(?:\s+do)?|avoid)$/.test(hn)) return "donot";
  return "other";
}
// Split an answer into preamble + heading sections, each keeping its heading line.
export function splitAnswerSections(md) {
  const lines = String(md == null ? "" : md).replace(/\r/g, "").split("\n");
  const secs = [{ kind: "preamble", heading: "", text: "" }];
  let cur = secs[0];
  const buf = [];
  const flush = () => { cur.text = buf.join("\n"); };
  for (let i = 0; i < lines.length; i++) {
    const kind = sectionKindOfHeading(lines[i]);
    if (kind) {
      flush();
      cur = { kind, heading: lines[i].trim(), text: "" };
      secs.push(cur);
      buf.length = 0;
      buf.push(lines[i]);
    } else buf.push(lines[i]);
  }
  flush();
  return secs;
}
function parsePendingSections(text) {
  return splitAnswerSections(text).map((s) => ({ kind: s.kind, heading: s.heading, lines: s.text.split("\n") }));
}
// Streaming filter (composed AFTER metaTalkStream): holds each section until the next
// heading arrives (one-section delay), swaps a late Danger signs section ahead of a
// held Answer, and inserts the generic Danger block before Answer for emergency topics
// once a later section proves none is coming. flush() reorders the remainder as a whole.
